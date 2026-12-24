// Calendar links in the standalone app (3.1, 9 Dec 2026; src/shared/ics.ts): the person's iCal links and .ics files,
// kept on this PC (Ironleaf's data folder, never the vault: a private calendar link is as good as a password), each
// fetched by this process every 15 minutes with a short wait and no cookies, its last good copy kept so a dropped
// connection never empties Today. Read only. Settings › Today and calendars › Calendars adds and removes them.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { cleanIcsAddress, icsEventsBetween, parseIcs, type IcsEvent } from '../shared/ics';
import { sortEvents, type CalendarEvent } from '../shared/calendar';
import { neverIp, privateIp, readCapped, systemLookup, webAddress, webGet, type HostLookup } from './web-read';
import { isIP } from 'node:net';

export interface IcsCalendar {
  id: string;
  name: string;
  kind: 'url' | 'file';
  address: string;
  on: boolean;
  /** On the person's own network (a self-hosted calendar they typed in): read there, and only there. */
  local?: boolean;
}

/** What Settings shows of a calendar: never the whole private address, only where it is from. */
export interface IcsCalendarView {
  id: string;
  name: string;
  kind: 'url' | 'file';
  where: string;
  on: boolean;
  /** On the person's own network (Settings says so under it). */
  local: boolean;
  events: number;
  /** When it was last read (ms), and why the last try failed, in plain words. */
  read: number | null;
  problem: string | null;
}

export const ICS_REFRESH_MS = 15 * 60_000;
export const ICS_TIMEOUT_MS = 10_000;
const MAX_BYTES = 8_000_000;
const MAX_CALENDARS = 12;

/** Where a calendar is from, without its secret: the site's name, or the file's name. */
export function icsWhere(c: Pick<IcsCalendar, 'kind' | 'address'>): string {
  if (c.kind === 'file') return path.basename(c.address);
  try {
    return new URL(c.address).hostname;
  } catch {
    return 'a web address';
  }
}

/** A message with the calendar's private address (or full file path), and any other web address in it, cut to where
 *  it is from: a calendar link is as good as a password, so it never reaches the log. */
export function redact(message: string, c: Pick<IcsCalendar, 'kind' | 'address'>): string {
  const where = icsWhere(c);
  const raw = c.kind === 'url' ? c.address.replace(/^https:\/\//i, '') : '';
  let out = message.split(c.address).join(where);
  if (raw) out = out.split(raw).join(where);
  return out.replace(/(?:https?|webcals?):\/\/[^\s"'<>)]*/gi, (u) => {
    try {
      return new URL(u.replace(/^webcals?:/i, 'https:')).hostname || 'a web address';
    } catch {
      return 'a web address';
    }
  }).slice(0, 300);
}

export class IcsCalendars {
  private list: IcsCalendar[] = [];
  private loading: Promise<void> | null = null;
  private got = new Map<string, { at: number; name: string; events: IcsEvent[] }>();
  private problems = new Map<string, string>();
  private inFlight = new Map<string, Promise<void>>();

  constructor(
    private file: string,
    private fetchImpl: typeof fetch | undefined = undefined,
    private log?: (m: string) => void,
    private lookup: HostLookup = systemLookup,
  ) {}

  /** The saved list, read once: every caller waits on the same read, so none sees (or saves over) an empty list. */
  private load(): Promise<void> {
    this.loading ??= this.read();
    return this.loading;
  }

  private async read(): Promise<void> {
    try {
      const raw = JSON.parse(await fsp.readFile(this.file, 'utf8')) as unknown;
      const items = Array.isArray(raw) ? raw : [];
      this.list = items.slice(0, MAX_CALENDARS).flatMap((x) => {
        const r = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
        const a = cleanIcsAddress(r.address);
        if (!a || typeof r.id !== 'string') return [];
        return [{ id: r.id.slice(0, 40), name: typeof r.name === 'string' ? r.name.slice(0, 120) : '', kind: a.kind, address: a.address, on: r.on !== false, ...(a.kind === 'url' && r.local === true ? { local: true } : {}) }];
      });
    } catch {
      this.list = [];
    }
  }

  private async save(): Promise<void> {
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    await fsp.writeFile(this.file, JSON.stringify(this.list, null, 2), 'utf8');
  }

  async has(): Promise<boolean> {
    await this.load();
    return this.list.some((c) => c.on);
  }

  async views(): Promise<IcsCalendarView[]> {
    await this.load();
    // A calendar not read since Ironleaf started is read now, so Settings never says "0 events" for one that has some.
    await Promise.all(this.list.filter((c) => c.on && !this.got.has(c.id) && !this.problems.has(c.id)).map((c) => this.refresh(c)));
    return this.list.map((c) => {
      const g = this.got.get(c.id);
      return { id: c.id, name: c.name || g?.name || icsWhere(c), kind: c.kind, where: icsWhere(c), on: c.on, local: !!c.local, events: g?.events.length ?? 0, read: g?.at ?? null, problem: this.problems.get(c.id) ?? null };
    });
  }

  /** Adds a calendar. From the window only a web address (`from` 'link'); a file only as the main process's own file
   *  picker chose it ('file'). */
  async add(address: unknown, name: unknown, from: 'link' | 'file' = 'link'): Promise<IcsCalendarView[]> {
    await this.load();
    const a = cleanIcsAddress(address);
    if (!a || a.kind !== (from === 'file' ? 'file' : 'url')) throw new Error('That isn’t a calendar link. Paste the address that ends in .ics (or starts webcal://), or choose an .ics file.');
    // A link the person typed may be on their own network (a self-hosted calendar): kept as local, read only there.
    // Never link-local, multicast and the like. Paste-link titles and the assistant's web reads stay on the open web.
    const local = a.kind === 'url' ? await this.onOwnNetwork(a.address) : false;
    if (this.list.length >= MAX_CALENDARS) throw new Error(`Up to ${MAX_CALENDARS} calendars can be added.`);
    if (this.list.some((c) => c.address === a.address)) throw new Error('That calendar is already added.');
    const c: IcsCalendar = { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: typeof name === 'string' ? name.trim().slice(0, 120) : '', kind: a.kind, address: a.address, on: true, ...(local ? { local: true } : {}) };
    this.list.push(c);
    await this.save();
    await this.refresh(c, true);
    return this.views();
  }

  /** Whether a calendar address is on the person's own network (its host private, or looked up to a private
   *  address); throws when it is somewhere never read. */
  private async onOwnNetwork(address: string): Promise<boolean> {
    const host = new URL(address).hostname.replace(/^\[|\]$/g, '');
    let named = false;
    try {
      webAddress(address);
    } catch {
      named = true;
    }
    const ips = isIP(host) ? [host] : await this.lookup(host).catch(() => [] as string[]);
    if (ips.some(neverIp)) throw new Error('That address can’t be read as a calendar.');
    return named || ips.some(privateIp);
  }

  async remove(id: unknown): Promise<IcsCalendarView[]> {
    await this.load();
    this.list = this.list.filter((c) => c.id !== id);
    this.got.delete(String(id));
    this.problems.delete(String(id));
    await this.save();
    return this.views();
  }

  async set(id: unknown, patch: unknown): Promise<IcsCalendarView[]> {
    await this.load();
    const p = patch && typeof patch === 'object' ? (patch as Record<string, unknown>) : {};
    const c = this.list.find((x) => x.id === id);
    if (c) {
      if (typeof p.on === 'boolean') c.on = p.on;
      if (typeof p.name === 'string') c.name = p.name.trim().slice(0, 120);
      await this.save();
    }
    return this.views();
  }

  /** Reads every calendar again now (Settings' Refresh). */
  async refreshAll(): Promise<IcsCalendarView[]> {
    await this.load();
    await Promise.all(this.list.filter((c) => c.on).map((c) => this.refresh(c, true)));
    return this.views();
  }

  private refresh(c: IcsCalendar, force = false): Promise<void> {
    const g = this.got.get(c.id);
    if (!force && g && Date.now() - g.at < ICS_REFRESH_MS) return Promise.resolve();
    const going = this.inFlight.get(c.id);
    if (going) return going;
    const job = (async () => {
      try {
        let text: string;
        if (c.kind === 'file') {
          // Read through one handle, never more than the cap (a file that grows after a size check can't slip past).
          const fh = await fsp.open(c.address, 'r');
          try {
            const buf = Buffer.alloc(MAX_BYTES + 1);
            let got = 0;
            for (;;) {
              const { bytesRead } = await fh.read(buf, got, buf.length - got, null);
              if (!bytesRead) break;
              got += bytesRead;
              if (got > MAX_BYTES) throw new Error('The file is too big to read.');
            }
            text = buf.subarray(0, got).toString('utf8');
          } finally {
            await fh.close();
          }
        } else {
          const r = await webGet(c.address, { fetchImpl: this.fetchImpl, lookup: this.lookup, local: !!c.local, timeoutMs: ICS_TIMEOUT_MS, headers: { accept: 'text/calendar,*/*;q=0.5', 'user-agent': 'Ironleaf calendar' } });
          if (!r.ok) {
            await r.body?.cancel().catch(() => {});
            throw new Error(`The calendar’s site answered ${r.status}.`);
          }
          text = (await readCapped(r, MAX_BYTES)).text;
        }
        if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That address isn’t a calendar.');
        const parsed = parseIcs(text);
        this.got.set(c.id, { at: Date.now(), name: parsed.name, events: parsed.events });
        this.problems.delete(c.id);
      } catch (err) {
        const said = err instanceof Error ? err.message : String(err);
        const words = /answered|isn’t a calendar|too big|open web|somewhere else/.test(said) ? said : 'It couldn’t be reached just now; the last copy is kept.';
        this.problems.set(c.id, words);
        this.log?.(`A calendar link (${icsWhere(c)}) could not be read: ${redact(said, c)}`);
      } finally {
        this.inFlight.delete(c.id);
      }
    })();
    this.inFlight.set(c.id, job);
    return job;
  }

  /** The events between two days from every calendar switched on (each read again when its copy is old). */
  async between(from: string, to: string): Promise<CalendarEvent[]> {
    await this.load();
    const on = this.list.filter((c) => c.on);
    await Promise.all(on.map((c) => this.refresh(c)));
    const out: CalendarEvent[] = [];
    for (const c of on) {
      const g = this.got.get(c.id);
      if (g) out.push(...icsEventsBetween(g.events, from, to, c.name || g.name || icsWhere(c)).map((e) => ({ ...e, calendarId: c.id })));
    }
    return sortEvents(out);
  }
}
