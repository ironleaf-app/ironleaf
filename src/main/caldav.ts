// CalDAV calendars, read only (3.1, 10 Dec 2026; wave 3 plan row #15, the read half: writing back waits for the
// a later release). The person's own calendar account (iCloud, Fastmail, Nextcloud, a self-hosted server): its address, user
// name and an app password. Ironleaf finds the calendars (PROPFIND: the signed-in user, their calendar home, the
// calendars in it), the person picks which to show, and each is read with one REPORT calendar-query for a window of days
// and parsed with the same iCal reader as calendar links (src/shared/ics.ts), so its events land wherever those do:
// Today, the week and month views, the day's story.
//
// Kept on this PC only (Ironleaf's data folder, never the vault). The app password is sealed by the operating system's
// protected store (src/main/os-protect.ts), one file per account, and never reaches a log, Settings or the window again.
// Every request goes through webGet (src/main/web-read.ts): short waits, capped sizes, the host looked up once and the
// connection made to the address checked; the open web only, unless the person typed an address on their own network,
// which is then read there and only there. A sign-in never follows a redirect to another site.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { isIP } from 'node:net';
import { icsEventsBetween, parseIcs, type IcsEvent } from '../shared/ics';
import { sortEvents, type CalendarEvent } from '../shared/calendar';
import { neverIp, privateIp, readCapped, systemLookup, webAddress, webGet, type HostLookup, type PinnedFetch } from './web-read';

export interface CalDavCalendar {
  href: string;
  name: string;
  color?: string;
  on: boolean;
}

export interface CalDavAccount {
  id: string;
  /** The address the person typed (tidied), where the calendars were found from. */
  server: string;
  user: string;
  /** On the person's own network: read there, and only there. */
  local?: boolean;
  calendars: CalDavCalendar[];
}

/** A calendar found on the server, before it is chosen. */
export interface CalDavFound {
  href: string;
  name: string;
  color?: string;
}

/** What Settings shows of an account: never the password. */
export interface CalDavAccountView {
  id: string;
  where: string;
  user: string;
  local: boolean;
  calendars: { href: string; name: string; color?: string; on: boolean; events: number }[];
  read: number | null;
  problem: string | null;
}

export interface CalDavHost {
  protect: { ready(): Promise<boolean>; seal(plain: string): Promise<Buffer>; open(sealed: Buffer): Promise<string> };
  /** A test's stand-in for fetch (no pinning); left out, the pinned transport. */
  fetchImpl?: typeof fetch;
  transport?: PinnedFetch;
  lookup?: HostLookup;
  log?(message: string): void;
  now?(): number;
}

export const CALDAV_REFRESH_MS = 15 * 60_000;
export const CALDAV_TIMEOUT_MS = 15_000;
const MAX_BYTES = 8_000_000;
const MAX_ACCOUNTS = 6;
const MAX_CALENDARS = 30;
const PENDING_MS = 10 * 60_000;
/** The window read: two months back, a little over a year ahead. */
const BACK_DAYS = 62;
const AHEAD_DAYS = 400;

// ── The server's XML, read plainly ─────────────────────────────────────────────────────────────────────────────
// A multistatus answer is read by its element names whatever prefix the server gives them (d:, D:, none); only
// properties under a 200 status count. Nothing here runs or fetches what the XML names.

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function xmlText(raw: string): string {
  const s = String(raw ?? '');
  const cdata = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
  if (cdata.test(s)) return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
  return s
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
      }
      return ENTITY[e.toLowerCase()] ?? whole;
    })
    .trim();
}

const tag = (name: string) => `<(?:[\\w.-]+:)?${name}(?=[\\s/>])[^>]*?`;
/** Every element of a name in a block: its inner XML ('' for an empty element). */
function elements(block: string, name: string): string[] {
  const re = new RegExp(`${tag(name)}(?:/>|>([\\s\\S]*?)</(?:[\\w.-]+:)?${name}\\s*>)`, 'gi');
  const out: string[] = [];
  for (const m of block.matchAll(re)) out.push(m[1] ?? '');
  return out;
}
const first = (block: string, name: string): string | null => elements(block, name)[0] ?? null;
const has = (block: string, name: string): boolean => new RegExp(tag(name), 'i').test(block);

export interface DavResponse {
  href: string;
  /** The properties the server answered 200 for, as their inner XML. */
  ok: string;
}

/** The responses in a multistatus answer. */
export function davResponses(xml: string): DavResponse[] {
  return elements(String(xml ?? ''), 'response').map((r) => {
    const href = xmlText(first(r, 'href') ?? '');
    const ok = elements(r, 'propstat')
      .filter((ps) => /\s2\d\d\b/.test(xmlText(first(ps, 'status') ?? '')) || !has(ps, 'status'))
      .map((ps) => first(ps, 'prop') ?? '')
      .join('\n');
    return { href, ok };
  });
}

/** An href inside a property (current-user-principal, calendar-home-set). */
export function propHref(props: string, name: string): string | null {
  const p = first(props, name);
  if (p === null) return null;
  const h = first(p, 'href');
  return h === null ? null : xmlText(h) || null;
}

/** A calendar's address's last part, as a name: as it is when it doesn't decode (a "100%" folder). */
const lastPart = (href: string): string => {
  const raw = new URL(href).pathname.replace(/\/+$/, '').split('/').pop() || 'Calendar';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
};

/** The calendars in a calendar home's Depth 1 listing: collections marked calendar that hold events. */
export function calendarsIn(xml: string, base: URL): CalDavFound[] {
  const out: CalDavFound[] = [];
  for (const r of davResponses(xml)) {
    const type = first(r.ok, 'resourcetype') ?? '';
    if (!has(type, 'calendar')) continue;
    const comps = first(r.ok, 'supported-calendar-component-set');
    if (comps !== null && comps.trim() && !/name\s*=\s*["']VEVENT["']/i.test(comps)) continue;
    let href: string;
    try {
      href = new URL(r.href, base).href;
    } catch {
      continue;
    }
    const name = xmlText(first(r.ok, 'displayname') ?? '').replace(/\s+/g, ' ').slice(0, 120);
    const colour = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.exec(xmlText(first(r.ok, 'calendar-color') ?? ''))?.[0];
    out.push({ href, name: name || lastPart(href), ...(colour ? { color: colour.slice(0, 7) } : {}) });
    if (out.length >= MAX_CALENDARS) break;
  }
  return out;
}

/** The iCal objects in a calendar-query answer. */
export function calendarDataIn(xml: string): string[] {
  return davResponses(xml)
    .map((r) => first(r.ok, 'calendar-data'))
    .filter((d): d is string => d !== null)
    .map(xmlText)
    .filter((t) => /BEGIN:VCALENDAR/i.test(t));
}

const two = (n: number) => String(n).padStart(2, '0');
const utcStamp = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}T000000Z`;
};

export const PROPFIND_START = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:current-user-principal/><c:calendar-home-set/><d:resourcetype/><d:displayname/></d:prop></d:propfind>';
export const PROPFIND_HOME = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>';
export const PROPFIND_CALENDARS = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:prop><d:resourcetype/><d:displayname/><c:supported-calendar-component-set/><a:calendar-color/></d:prop></d:propfind>';
export function calendarQuery(fromMs: number, toMs: number): string {
  return `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${utcStamp(fromMs)}" end="${utcStamp(toMs)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
}

/** The server's address as typed, tidied: https:// added when no scheme is given; only http(s). */
export function cleanServer(raw: unknown): URL | null {
  let s = String(raw ?? '').trim();
  if (!s || s.length > 500) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    u.hash = '';
    return u;
  } catch {
    return null;
  }
}

/** The site a host belongs to (its last two labels, three under a country's com/net/org/co…): a calendar's own servers
 *  (caldav.icloud.com and p42-caldav.icloud.com) share it. */
export function siteOf(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (isIP(h.replace(/^\[|\]$/g, ''))) return h;
  const parts = h.split('.');
  const n = parts.length >= 3 && /^[a-z]{2}$/.test(parts[parts.length - 1]) && /^(?:com|net|org|co|ac|gov|edu|ne|or|id)$/.test(parts[parts.length - 2]) ? 3 : 2;
  return parts.slice(-n).join('.');
}

/** Calendar services that spread one account over numbered servers of their own (caldav.icloud.com hands out
 *  p42-caldav.icloud.com). Anywhere else a sign-in stays on the one address it was given (3.1, 10 Dec 2026: a shared
 *  hosting name like github.io puts strangers' sites under one "site"). */
const SPREAD_SITES = new Set(['icloud.com']);

/** Whether an address the server named may be asked with the person's sign-in: the very same scheme, host and port;
 *  over https only, another of a known calendar service's own servers. */
export function mayFollow(to: URL, account: URL, local: boolean): boolean {
  if (to.protocol !== 'https:' && to.protocol !== 'http:') return false;
  if (to.username || to.password) return false;
  if (to.origin === account.origin) return true;
  if (local) return false;
  const site = siteOf(account.hostname);
  return to.protocol === 'https:' && account.protocol === 'https:' && to.port === account.port && SPREAD_SITES.has(site) && siteOf(to.hostname) === site;
}

/** Where an account is, without anything private: the host's name. */
export const whereOf = (server: string): string => {
  try {
    return new URL(server).hostname;
  } catch {
    return 'a calendar server';
  }
};

/** A message cut down to host names: no paths (they can carry user names), never a password. */
export function redactDav(message: string, secrets: string[] = []): string {
  let out = String(message ?? '');
  for (const s of secrets) if (s) out = out.split(s).join('•••');
  return out
    .replace(/(?:https?):\/\/[^\s"'<>)]*/gi, (u) => {
      try {
        return new URL(u).hostname || 'a web address';
      } catch {
        return 'a web address';
      }
    })
    .slice(0, 300);
}

class DavError extends Error {}

const authOf = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`, 'utf8').toString('base64')}`;

interface Pending {
  at: number;
  server: string;
  user: string;
  pass: string;
  local: boolean;
  found: CalDavFound[];
}

export class CalDavCalendars {
  private list: CalDavAccount[] = [];
  private loading: Promise<void> | null = null;
  private got = new Map<string, { at: number; events: IcsEvent[] }>();
  private read = new Map<string, number>();
  private problems = new Map<string, string>();
  private inFlight = new Map<string, Promise<void>>();
  private pending = new Map<string, Pending>();
  private saving: Promise<void> = Promise.resolve();
  private saves = 0;

  constructor(
    private dir: string,
    private host: CalDavHost,
  ) {}

  private get file() {
    return path.join(this.dir, 'accounts.json');
  }
  private keyFile(id: string) {
    return path.join(this.dir, `${id.replace(/[^a-z0-9]/gi, '')}.key`);
  }
  private now() {
    return this.host.now?.() ?? Date.now();
  }

  private load(): Promise<void> {
    this.loading ??= this.readList();
    return this.loading;
  }

  private async readList(): Promise<void> {
    try {
      const raw = JSON.parse(await fsp.readFile(this.file, 'utf8')) as unknown;
      this.list = (Array.isArray(raw) ? raw : []).slice(0, MAX_ACCOUNTS).flatMap((x) => {
        const r = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
        const server = cleanServer(r.server);
        if (!server || typeof r.id !== 'string' || typeof r.user !== 'string') return [];
        const cals = (Array.isArray(r.calendars) ? r.calendars : []).slice(0, MAX_CALENDARS).flatMap((c) => {
          const o = c && typeof c === 'object' ? (c as Record<string, unknown>) : {};
          const href = cleanServer(o.href);
          if (!href || !mayFollow(href, server, r.local === true)) return [];
          return [{ href: href.href, name: typeof o.name === 'string' ? o.name.slice(0, 120) : 'Calendar', ...(typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? { color: o.color } : {}), on: o.on !== false }];
        });
        return [{ id: r.id.slice(0, 40), server: server.href, user: r.user.slice(0, 200), ...(r.local === true ? { local: true } : {}), calendars: cals }];
      });
    } catch {
      this.list = [];
    }
  }

  /** One save at a time, each its own temp file (two quick changes once raced on one and lost a rename). */
  private save(): Promise<void> {
    const run = async () => {
      await fsp.mkdir(this.dir, { recursive: true });
      const temp = `${this.file}.${process.pid}.${++this.saves}.tmp`;
      await fsp.writeFile(temp, JSON.stringify(this.list, null, 2), { encoding: 'utf8', mode: 0o600 });
      await fsp.rename(temp, this.file);
    };
    const next = this.saving.then(run, run);
    this.saving = next.catch(() => {});
    return next;
  }

  async has(): Promise<boolean> {
    await this.load();
    return this.list.some((a) => a.calendars.some((c) => c.on));
  }

  async views(): Promise<CalDavAccountView[]> {
    await this.load();
    return this.list.map((a) => ({
      id: a.id,
      where: whereOf(a.server),
      user: a.user,
      local: !!a.local,
      calendars: a.calendars.map((c) => ({ href: c.href, name: c.name, ...(c.color ? { color: c.color } : {}), on: c.on, events: this.got.get(`${a.id}\n${c.href}`)?.events.length ?? 0 })),
      read: this.read.get(a.id) ?? null,
      problem: this.problems.get(a.id) ?? null,
    }));
  }

  /** Whether a typed server is on the person's own network; throws for an address never read. */
  private async onOwnNetwork(server: URL): Promise<boolean> {
    const host = server.hostname.replace(/^\[|\]$/g, '');
    let named = false;
    try {
      webAddress(server.href);
    } catch {
      named = true;
    }
    const lookup = this.host.lookup ?? systemLookup;
    const ips = isIP(host) ? [host] : await lookup(host).catch(() => [] as string[]);
    if (ips.some(neverIp)) throw new Error('That address can’t be read as a calendar server.');
    return named || ips.some(privateIp);
  }

  /** One ask of the server, signed in: its answer's words (at most the cap), and where it ended up. */
  private async ask(url: URL, method: 'PROPFIND' | 'REPORT', depth: '0' | '1', body: string, auth: string, local: boolean): Promise<{ text: string; at: URL }> {
    // A password over plain http only on the person's own network (3.1, 10 Dec 2026): on the internet anyone between
    // could read it.
    if (url.protocol !== 'https:' && !local) throw new DavError('A calendar on the internet needs a secure address (one starting https), so the password is sent safely.');
    const r = await webGet(url.href, {
      ...(this.host.fetchImpl ? { fetchImpl: this.host.fetchImpl } : {}),
      ...(this.host.transport ? { transport: this.host.transport } : {}),
      lookup: this.host.lookup ?? systemLookup,
      local,
      timeoutMs: CALDAV_TIMEOUT_MS,
      method,
      body,
      headers: { authorization: auth, depth, 'content-type': 'application/xml; charset=utf-8', 'content-length': String(Buffer.byteLength(body)), accept: 'application/xml,text/xml;q=0.9', 'user-agent': 'Ironleaf calendar' },
    });
    if (r.status === 401 || r.status === 403) {
      await r.body?.cancel().catch(() => {});
      throw new DavError('The user name or app password wasn’t accepted.');
    }
    if (r.status !== 207 && !r.ok) {
      await r.body?.cancel().catch(() => {});
      throw new DavError(`The calendar server answered ${r.status}.`);
    }
    const got = await readCapped(r, MAX_BYTES);
    if (got.cut) throw new DavError('The calendar is too big to read.');
    let at = url;
    try {
      at = new URL(r.url || url.href);
    } catch {
      at = url;
    }
    return { text: got.text, at };
  }

  /** Finds the calendars on a server: the signed-in user, their calendar home, the calendars there. Nothing is kept
   *  yet; the answer's `token` stands for the sign-in for ten minutes, until the person picks. */
  async discover(serverRaw: unknown, userRaw: unknown, passRaw: unknown): Promise<{ token: string; where: string; found: CalDavFound[] }> {
    await this.load();
    const server = cleanServer(serverRaw);
    const user = typeof userRaw === 'string' ? userRaw.trim().slice(0, 200) : '';
    const pass = typeof passRaw === 'string' ? passRaw.replace(/[\r\n\u0000]/g, '') : '';
    if (!server) throw new Error('That isn’t a calendar server’s address. Give the whole address, starting https://.');
    if (!user || !pass) throw new Error('Give the user name and an app password.');
    if (this.list.length >= MAX_ACCOUNTS) throw new Error(`Up to ${MAX_ACCOUNTS} calendar accounts can be added.`);
    if (this.list.some((a) => whereOf(a.server) === server.hostname && a.user === user)) throw new Error('That calendar account is already added.');
    const local = await this.onOwnNetwork(server);
    const auth = authOf(user, pass);
    try {
      const found = await this.find(server, auth, local);
      if (!found.length) throw new DavError('No calendars with events were found there.');
      const token = `p${this.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      for (const [k, p] of this.pending) if (this.now() - p.at > PENDING_MS) this.pending.delete(k);
      while (this.pending.size >= 4) this.pending.delete(this.pending.keys().next().value!);
      this.pending.set(token, { at: this.now(), server: server.href, user, pass, local, found });
      return { token, where: server.hostname, found };
    } catch (err) {
      const said = err instanceof Error ? err.message : String(err);
      this.host.log?.(`A CalDAV server (${server.hostname}) could not be read: ${redactDav(said, [pass, user, auth])}`);
      throw new Error(err instanceof DavError || /open web|another site|somewhere else/.test(said) ? redactDav(said, [pass, user, auth]) : `${server.hostname} couldn’t be reached just now.`);
    }
  }

  private async find(server: URL, auth: string, local: boolean): Promise<CalDavFound[]> {
    const bare = server.pathname === '/' || server.pathname === '';
    let start = server;
    let first: { text: string; at: URL } | null = null;
    if (bare) {
      // The well-known address first (RFC 6764), else the address as typed.
      try {
        first = await this.ask(new URL('/.well-known/caldav', server), 'PROPFIND', '0', PROPFIND_START, auth, local);
        start = first.at;
      } catch (err) {
        if (err instanceof DavError && /wasn’t accepted/.test(err.message)) throw err;
        first = null;
      }
    }
    first ??= await this.ask(start, 'PROPFIND', '0', PROPFIND_START, auth, local);
    const follow = (href: string | null, base: URL): URL | null => {
      if (!href) return null;
      try {
        const u = new URL(href, base);
        if (!mayFollow(u, server, local)) throw new DavError('The server named an address on another site.');
        return u;
      } catch (err) {
        if (err instanceof DavError) throw err;
        return null;
      }
    };
    const props = davResponses(first.text)[0]?.ok ?? '';
    // The address is itself a calendar (and names no home): just that one.
    const self = calendarsIn(first.text, first.at).filter((c) => mayFollow(new URL(c.href), server, local));
    if (self.length && !propHref(props, 'calendar-home-set')) return self;
    let home = follow(propHref(props, 'calendar-home-set'), first.at);
    if (!home) {
      const principal = follow(propHref(props, 'current-user-principal'), first.at);
      if (principal) {
        const p = await this.ask(principal, 'PROPFIND', '0', PROPFIND_HOME, auth, local);
        home = follow(propHref(davResponses(p.text)[0]?.ok ?? '', 'calendar-home-set'), p.at);
      }
    }
    const listing = await this.ask(home ?? first.at, 'PROPFIND', '1', PROPFIND_CALENDARS, auth, local);
    return calendarsIn(listing.text, listing.at).filter((c) => mayFollow(new URL(c.href), server, local));
  }

  /** The calendars picked from a discovery kept: the account saved, its app password sealed. */
  async add(token: unknown, hrefs: unknown): Promise<CalDavAccountView[]> {
    await this.load();
    const p = typeof token === 'string' ? this.pending.get(token) : undefined;
    if (!p || this.now() - p.at > PENDING_MS) throw new Error('That took a while. Find the calendars again.');
    const picked = new Set(Array.isArray(hrefs) ? hrefs.filter((h): h is string => typeof h === 'string') : []);
    const calendars = p.found.map((f) => ({ ...f, on: picked.has(f.href) }));
    if (!calendars.some((c) => c.on)) throw new Error('Pick at least one calendar to show.');
    if (this.list.length >= MAX_ACCOUNTS) throw new Error(`Up to ${MAX_ACCOUNTS} calendar accounts can be added.`);
    // Claimed before anything waits (a double click adds it once); handed back if it can't be kept.
    this.pending.delete(token as string);
    const a: CalDavAccount = { id: `d${this.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, server: p.server, user: p.user, ...(p.local ? { local: true } : {}), calendars };
    try {
      if (!(await this.host.protect.ready())) throw new Error('This PC can’t protect a saved password, so the calendar wasn’t added.');
      await fsp.mkdir(this.dir, { recursive: true });
      await fsp.writeFile(this.keyFile(a.id), await this.host.protect.seal(p.pass), { mode: 0o600 });
    } catch (err) {
      this.pending.set(token as string, p);
      throw err;
    }
    this.list.push(a);
    await this.save();
    await this.refresh(a, true);
    return this.views();
  }

  async remove(id: unknown): Promise<CalDavAccountView[]> {
    await this.load();
    const a = this.list.find((x) => x.id === id);
    if (a) {
      this.list = this.list.filter((x) => x !== a);
      for (const c of a.calendars) this.got.delete(`${a.id}\n${c.href}`);
      this.problems.delete(a.id);
      this.read.delete(a.id);
      await fsp.rm(this.keyFile(a.id), { force: true }).catch(() => {});
      await this.save();
    }
    return this.views();
  }

  /** One calendar shown or hidden. */
  async set(id: unknown, href: unknown, patch: unknown): Promise<CalDavAccountView[]> {
    await this.load();
    const p = patch && typeof patch === 'object' ? (patch as Record<string, unknown>) : {};
    const a = this.list.find((x) => x.id === id);
    const c = a?.calendars.find((x) => x.href === href);
    if (a && c && typeof p.on === 'boolean') {
      c.on = p.on;
      await this.save();
      if (c.on) await this.refresh(a, true);
    }
    return this.views();
  }

  async refreshAll(): Promise<CalDavAccountView[]> {
    await this.load();
    await Promise.all(this.list.map((a) => this.refresh(a, true)));
    return this.views();
  }

  private refresh(a: CalDavAccount, force = false): Promise<void> {
    const at = this.read.get(a.id);
    if (!force && at && this.now() - at < CALDAV_REFRESH_MS) return Promise.resolve();
    const going = this.inFlight.get(a.id);
    if (going) return going;
    const job = (async () => {
      let pass = '';
      let auth = '';
      try {
        pass = await this.host.protect.open(await fsp.readFile(this.keyFile(a.id)));
        auth = authOf(a.user, pass);
        const server = new URL(a.server);
        const now = this.now();
        const body = calendarQuery(now - BACK_DAYS * 86_400_000, now + AHEAD_DAYS * 86_400_000);
        for (const c of a.calendars.filter((x) => x.on)) {
          const url = new URL(c.href);
          if (!mayFollow(url, server, !!a.local)) continue;
          const r = await this.ask(url, 'REPORT', '1', body, auth, !!a.local);
          const events = calendarDataIn(r.text).flatMap((t) => parseIcs(t).events);
          this.got.set(`${a.id}\n${c.href}`, { at: this.now(), events });
        }
        this.read.set(a.id, this.now());
        this.problems.delete(a.id);
      } catch (err) {
        const said = err instanceof Error ? err.message : String(err);
        this.problems.set(a.id, err instanceof DavError ? said : /protected store/.test(said) ? 'This PC’s protected store isn’t open, so the password can’t be read.' : 'It couldn’t be reached just now; the last copy is kept.');
        // A failed read waits its turn too, so a server that is down is not asked on every look at Today.
        this.read.set(a.id, this.now());
        this.host.log?.(`A CalDAV calendar (${whereOf(a.server)}) could not be read: ${redactDav(said, [pass, a.user, auth])}`);
      } finally {
        this.inFlight.delete(a.id);
      }
    })();
    this.inFlight.set(a.id, job);
    return job;
  }

  /** The events between two days from every calendar shown (each account read again when its copy is old). */
  async between(from: string, to: string): Promise<CalendarEvent[]> {
    await this.load();
    const live = this.list.filter((a) => a.calendars.some((c) => c.on));
    await Promise.all(live.map((a) => this.refresh(a)));
    const out: CalendarEvent[] = [];
    for (const a of live)
      for (const c of a.calendars) {
        const g = c.on ? this.got.get(`${a.id}\n${c.href}`) : undefined;
        if (g) out.push(...icsEventsBetween(g.events, from, to, c.name).map((e) => ({ ...e, calendarId: `${a.id}:${a.calendars.indexOf(c)}` })));
      }
    return sortEvents(out);
  }
}
