// SPDX-License-Identifier: AGPL-3.0-or-later
// Outlook (Microsoft 365) and Google Calendar connections, start to end (4.0): sign in (oauth.ts, through the
// account's loopback), keep the sign-in sealed (store.ts), renew it quietly, read the calendars and their events into
// the one calendar shape (convert.ts), put a task or a meeting on a calendar, keep dated tasks and Microsoft To Do in
// step (todo-sync.ts), and find recent Outlook mail to file. No Electron here: src/main/app.ts hands it the browser,
// the protected store and the network, and the checks hand it stand-in servers.
//
// What is kept where (Ironleaf's data folder, never the vault):
//   connect-<provider>.sealed  the tokens and who is signed in, sealed by the OS (store.ts); gone at sign-out
//   connections.json           which calendars show, which one things go on, the To Do switch, an own client ID
//   connect-todo.json          the To Do pairs (ids and the last values they agreed on), nothing secret
//   connect-events.json        which calendar event each task was put on, so a second time updates it

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { CalendarEvent, CalendarWrite, ExternalCalendar } from '../../shared/calendar';
import { sortEvents } from '../../shared/calendar';
import type { EventDraft } from '../../shared/calendar-sync';
import { localIso } from '../../shared/ics';
import { openLoopback, type Loopback } from '../account/loopback';
import { SignInError } from '../account/oidc';
import {
  googleAccount,
  googleCalendarList,
  googleDelete,
  googleEvents,
  googleInsert,
  googlePatch,
  graphCalendarList,
  graphCreateDraft,
  graphCreateEvent,
  graphDeleteEvent,
  graphEvents,
  graphMailRaw,
  graphMailSearch,
  graphMe,
  graphTodoCreate,
  graphTodoLink,
  graphTodoList,
  graphTodoTasks,
  graphTodoUpdate,
  graphUpdateEvent,
  type Call,
  type MailHit,
  type RemoteTask,
} from './apis';
import { CALENDAR_NAME, cleanClientId, cleanClientSecret, notSetUpWords, PROVIDER_NAME, PROVIDERS, providerConfig, type Endpoints, type Provider, type ProviderConfig } from './config';
import { asExternal, CAL_PREFIX, draftToGoogle, draftToGraph, googleToEvent, graphToEvent, splitCalendarId, type ProviderCalendar } from './convert';
import { beginAuth, exchangeCode, refreshAuth, revokeAuth, type ConnectFetch } from './oauth';
import { ConnectionStore, type Connection, type Sealer } from './store';
import { planTodoSync, type LocalTask, type Patch, type Snapshot, type TodoState } from './todo-sync';

export type { Provider } from './config';

export interface ConnectDeps {
  dataDir: string;
  /** The operating system's protected store (src/main/os-protect.ts). */
  protect: Sealer;
  fetch: ConnectFetch;
  /** Opens an address in the person's own browser (shell.openExternal). */
  openBrowser(url: string): Promise<void>;
  /** Brings Ironleaf's window forward after the browser had the focus. */
  focusApp?(): void;
  /** The window is told something changed (Settings redraws; Today reads the calendar again). */
  changed?(): void;
  log?(message: string): void;
  now?(): number;
  /** The checks: stand-in servers in place of Microsoft's and Google's. */
  endpoints?: Partial<Record<Provider, Endpoints>>;
  /** The checks: the browser's way back, made for them. */
  loopback?(o: { timeoutMs?: number; done?: { title: string; words: string } }): Promise<Loopback>;
  signInTimeoutMs?: number;
}

/** A calendar as Settings lists it. */
export interface ConnectCalendarView {
  id: string;
  name: string;
  primary: boolean;
  canWrite: boolean;
  on: boolean;
  color?: string;
}

/** What Settings shows of one connection: never a token. */
export interface ConnectView {
  provider: Provider;
  name: string;
  /** This build (or the person's own app) can sign in. */
  configured: boolean;
  status: 'unconfigured' | 'signed-out' | 'signing-in' | 'connected';
  /** The plain words under the connection. */
  words: string;
  account?: { name: string; email: string };
  calendars: ConnectCalendarView[];
  /** The calendar tasks and meetings are put on (an id from calendars). */
  chosen: string;
  /** Microsoft only: the To Do switch and how the last sync went. */
  todo?: { on: boolean; at: number | null; words: string; ok: boolean };
  /** The person's own app (Settings › Today and calendars): its client ID, and whether a secret is kept (Google). */
  own: { clientId: string; hasSecret: boolean };
  /** A sign-in can outlast this run (the protected store is there). */
  persistent: boolean;
  problem?: string;
}

interface ProviderSettings {
  ownClientId: string;
  ownClientSecret: string;
  /** Calendars switched off (shown nowhere). */
  hidden: string[];
  /** The calendar things are put on ('' = the main one). */
  chosen: string;
  todo: boolean;
}

interface TodoFile extends TodoState {
  listId: string;
  /** A To Do task given its Ironleaf id whose line is not written yet (rule 5). */
  pending: { remoteId: string; localId: string }[];
  at: number | null;
  words: string;
  ok: boolean;
}

/** A task in the notes as the To Do sync needs it (src/main/app.ts reads them and writes them). */
export interface TodoHost {
  tasks(): LocalTask[];
  /** Gives the task its 🆔 on its line; returns the id. */
  giveId(ref: string): Promise<string>;
  /** Changes the task found by its id (ticked, new words, new day). */
  apply(id: string, ref: string, patch: Patch): Promise<void>;
  /** A task from To Do written into the Inbox note, with its id. */
  add(t: { title: string; due: string | null; done: boolean; id: string }): Promise<void>;
}

export class ConnectError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

const EMPTY_SETTINGS = (): ProviderSettings => ({ ownClientId: '', ownClientSecret: '', hidden: [], chosen: '', todo: false });
const EMPTY_TODO = (): TodoFile => ({ listId: '', links: [], releasedRemote: [], releasedLocal: [], pending: [], at: null, words: '', ok: true });
const EVENTS_KEPT_MS = 5 * 60_000;
const CALENDARS_KEPT_MS = 6 * 60 * 60_000;
const RENEW_MARGIN_MS = 60_000;
const CALL_TIMEOUT_MS = 20_000;
/** Calendars read per connection at most (the main one first). */
const MAX_CALENDARS = 12;
/** One message filed at most this big (as Mail to Ironleaf takes). */
export const MAX_MAIL_BYTES = 25 * 1024 * 1024;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const newTaskId = () => Math.random().toString(36).slice(2, 8);

export class ConnectService {
  readonly store: ConnectionStore;
  private settings: Record<Provider, ProviderSettings> = { microsoft: EMPTY_SETTINGS(), google: EMPTY_SETTINGS() };
  private todo: TodoFile = EMPTY_TODO();
  /** Which event each task was put on (its 🆔 → where). */
  private taskEvents: Record<string, { calendarId: string; eventId: string }> = {};
  private loaded: Promise<void> | null = null;
  private signingIn = new Map<Provider, Loopback>();
  private renewing = new Map<Provider, Promise<Connection>>();
  private calendars = new Map<Provider, { at: number; list: ProviderCalendar[] }>();
  private events = new Map<string, { at: number; events: CalendarEvent[] }>();
  private problems = new Map<Provider, string>();
  private syncing: Promise<void> | null = null;

  constructor(private d: ConnectDeps) {
    this.store = new ConnectionStore(d.dataDir, d.protect);
  }

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }
  private log(m: string): void {
    this.d.log?.(`Calendar connections: ${m}`);
  }
  private file(name: string): string {
    return path.join(this.d.dataDir, name);
  }

  // ── Kept settings ──────────────────────────────────────────────────────────────────────────────────────────────

  load(): Promise<void> {
    this.loaded ??= this.read();
    return this.loaded;
  }

  private async readJson(name: string): Promise<Record<string, unknown>> {
    try {
      const v = JSON.parse(await fsp.readFile(this.file(name), 'utf8')) as unknown;
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  private async read(): Promise<void> {
    const s = await this.readJson('connections.json');
    const strs = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 400)).slice(0, max) : []);
    for (const p of PROVIDERS) {
      const r = (s[p] && typeof s[p] === 'object' ? s[p] : {}) as Record<string, unknown>;
      this.settings[p] = { ownClientId: cleanClientId(r.ownClientId), ownClientSecret: cleanClientSecret(r.ownClientSecret), hidden: strs(r.hidden, 100), chosen: typeof r.chosen === 'string' ? r.chosen.slice(0, 400) : '', todo: p === 'microsoft' && r.todo === true };
    }
    const t = await this.readJson('connect-todo.json');
    const links = Array.isArray(t.links)
      ? t.links.flatMap((l) => {
          const x = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
          if (typeof x.localId !== 'string' || typeof x.remoteId !== 'string') return [];
          const a = x.agreed && typeof x.agreed === 'object' ? (x.agreed as Record<string, unknown>) : null;
          const agreed: Snapshot | null = a && typeof a.title === 'string' ? { title: a.title, due: typeof a.due === 'string' ? a.due : null, done: a.done === true } : null;
          return [{ localId: x.localId, remoteId: x.remoteId, agreed }];
        })
      : [];
    const pending = Array.isArray(t.pending) ? t.pending.flatMap((x) => (x && typeof x === 'object' && typeof (x as Record<string, unknown>).remoteId === 'string' && typeof (x as Record<string, unknown>).localId === 'string' ? [{ remoteId: (x as Record<string, string>).remoteId, localId: (x as Record<string, string>).localId }] : [])) : [];
    this.todo = { listId: typeof t.listId === 'string' ? t.listId : '', links, releasedRemote: strs(t.releasedRemote, 5000), releasedLocal: strs(t.releasedLocal, 5000), pending, at: typeof t.at === 'number' ? t.at : null, words: typeof t.words === 'string' ? t.words.slice(0, 300) : '', ok: t.ok !== false };
    const e = await this.readJson('connect-events.json');
    for (const [k, v] of Object.entries(e)) {
      const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
      if (typeof x.calendarId === 'string' && typeof x.eventId === 'string') this.taskEvents[k.slice(0, 80)] = { calendarId: x.calendarId, eventId: x.eventId };
    }
    for (const p of PROVIDERS) await this.store.load(p);
  }

  private async writeJson(name: string, value: unknown): Promise<void> {
    await fsp.mkdir(this.d.dataDir, { recursive: true });
    const file = this.file(name);
    const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 6)}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(value), { mode: 0o600 });
    await fsp.rename(tmp, file);
  }
  private saveSettings = () => this.writeJson('connections.json', this.settings);
  private saveTodo = () => this.writeJson('connect-todo.json', this.todo);
  private saveTaskEvents = () => this.writeJson('connect-events.json', this.taskEvents);

  config(provider: Provider): ProviderConfig {
    const s = this.settings[provider];
    return providerConfig(provider, { ownClientId: s.ownClientId, ownClientSecret: s.ownClientSecret, ...(this.d.endpoints?.[provider] ? { endpoints: this.d.endpoints[provider] } : {}) });
  }

  connected(provider: Provider): boolean {
    return !!this.store.get(provider);
  }

  // ── What Settings shows ────────────────────────────────────────────────────────────────────────────────────────

  async views(): Promise<ConnectView[]> {
    await this.load();
    return PROVIDERS.map((p) => this.view(p));
  }

  view(provider: Provider): ConnectView {
    const cfg = this.config(provider);
    const s = this.settings[provider];
    const c = this.store.get(provider);
    const cals = this.calendars.get(provider)?.list ?? [];
    const problem = this.problems.get(provider);
    const status: ConnectView['status'] = !cfg.configured ? 'unconfigured' : this.signingIn.has(provider) ? 'signing-in' : c ? 'connected' : 'signed-out';
    const words =
      status === 'unconfigured'
        ? notSetUpWords(provider)
        : status === 'signing-in'
          ? 'Finish signing in in your browser. Ironleaf is waiting for it.'
          : status === 'connected'
            ? provider === 'microsoft'
              ? 'Your Outlook calendar shows on Today and in Meetings. Tasks and meetings can go on it, and emails can go in a client’s file.'
              : 'Your Google calendar shows on Today and in Meetings. Tasks and meetings can go on it.'
            : provider === 'microsoft'
              ? 'Sign in with your work or school Microsoft account to see your Outlook calendar here, put tasks and meetings on it, and file emails.'
              : 'Sign in with Google to see your calendar here and put tasks and meetings on it.';
    return {
      provider,
      name: PROVIDER_NAME[provider],
      configured: cfg.configured,
      status,
      words,
      ...(c ? { account: { name: c.account.name, email: c.account.email } } : {}),
      calendars: c ? cals.map((x) => ({ id: x.id, name: x.name, primary: x.primary, canWrite: x.canWrite, on: !s.hidden.includes(x.id), ...(x.color ? { color: x.color } : {}) })) : [],
      chosen: c ? this.chosenCalendar(provider)?.id ?? '' : '',
      ...(provider === 'microsoft' ? { todo: { on: s.todo, at: this.todo.at, words: this.todo.words, ok: this.todo.ok } } : {}),
      own: { clientId: s.ownClientId, hasSecret: !!s.ownClientSecret },
      persistent: this.store.persistent,
      ...(problem ? { problem } : {}),
    };
  }

  private changed(): void {
    this.d.changed?.();
  }

  // ── Signing in and out ─────────────────────────────────────────────────────────────────────────────────────────

  async signIn(provider: Provider): Promise<ConnectView[]> {
    await this.load();
    const cfg = this.config(provider);
    if (!cfg.configured) throw new Error(notSetUpWords(provider));
    if (this.signingIn.has(provider)) throw new Error('A sign-in is already waiting in your browser.');
    const open = this.d.loopback ?? openLoopback;
    const loop = await open({ timeoutMs: this.d.signInTimeoutMs ?? 5 * 60_000, done: { title: `Ironleaf is connected to ${provider === 'microsoft' ? 'Microsoft 365' : 'Google'}`, words: 'You can close this tab and go back to Ironleaf.' } });
    this.signingIn.set(provider, loop);
    this.problems.delete(provider);
    this.changed();
    try {
      const pending = beginAuth(cfg, loop.redirectUri);
      const answer = loop.wait(pending.state);
      await this.d.openBrowser(pending.url);
      const code = await answer;
      this.d.focusApp?.();
      const tokens = await exchangeCode({ cfg, pending, code, fetch: this.d.fetch, now: this.now() });
      // Saved first so the reads below sign with it; who it is comes from the API itself.
      await this.store.save({ provider, tokens, account: { name: '', email: '' }, clientId: cfg.clientId, at: this.now() });
      try {
        let account: { name: string; email: string };
        if (provider === 'microsoft') {
          account = await graphMe(this.caller(provider));
          await this.calendarsOf(provider, true);
        } else {
          account = googleAccount(await this.calendarsOf(provider, true));
        }
        const now = this.store.get(provider);
        if (now) await this.store.save({ ...now, account });
      } catch (err) {
        await this.store.clear(provider);
        throw err;
      }
      this.events.clear();
      this.log(`${PROVIDER_NAME[provider]} connected.`);
      return this.views();
    } catch (err) {
      const words = err instanceof Error ? err.message : String(err);
      if (!(err instanceof SignInError && err.code === 'cancelled')) this.problems.set(provider, words);
      throw err;
    } finally {
      loop.close();
      this.signingIn.delete(provider);
      this.changed();
    }
  }

  /** Stops a sign-in waiting in the browser. */
  async cancel(provider: Provider): Promise<ConnectView[]> {
    this.signingIn.get(provider)?.close();
    return this.views();
  }

  /** Signs out: the tokens are removed from this PC (and revoked at Google), the events go from every view. */
  async signOut(provider: Provider): Promise<ConnectView[]> {
    await this.load();
    const c = this.store.get(provider);
    await this.store.clear(provider);
    this.calendars.delete(provider);
    this.events.clear();
    this.problems.delete(provider);
    if (c) void revokeAuth({ cfg: this.config(provider), tokens: c.tokens, fetch: this.d.fetch });
    this.log(`${PROVIDER_NAME[provider]} signed out.`);
    this.changed();
    return this.views();
  }

  /** The person's own app (Settings › Today and calendars). '' puts back the built-in one. A change of app signs out. */
  async setOwnClient(provider: Provider, clientId: unknown, clientSecret?: unknown): Promise<ConnectView[]> {
    await this.load();
    const raw = typeof clientId === 'string' ? clientId.trim() : '';
    const id = cleanClientId(raw);
    if (raw && !id) throw new Error('That doesn’t look like a client ID. Paste the Application (client) ID exactly as it is shown.');
    const secretRaw = typeof clientSecret === 'string' ? clientSecret.trim() : '';
    const secret = provider === 'google' ? cleanClientSecret(secretRaw) : '';
    if (provider === 'google' && secretRaw && !secret) throw new Error('That doesn’t look like a client secret. Paste it exactly as Google shows it.');
    const s = this.settings[provider];
    const before = this.config(provider).clientId;
    this.settings[provider] = { ...s, ownClientId: id, ownClientSecret: id ? secret || (s.ownClientId === id ? s.ownClientSecret : '') : '' };
    await this.saveSettings();
    if (this.config(provider).clientId !== before && this.store.get(provider)) await this.signOut(provider);
    this.changed();
    return this.views();
  }

  // ── Signed-in calls ────────────────────────────────────────────────────────────────────────────────────────────

  /** A current access token, renewed quietly when it is about to run out (one renewal at a time). */
  private async token(provider: Provider, force = false): Promise<string> {
    const c = this.store.get(provider);
    if (!c) throw new ConnectError(`${PROVIDER_NAME[provider]} isn’t connected.`, 401);
    if (!force && c.tokens.expiresAt - RENEW_MARGIN_MS > this.now()) return c.tokens.accessToken;
    let going = this.renewing.get(provider);
    if (!going) {
      going = (async () => {
        const cfg = this.config(provider);
        if (cfg.clientId !== c.clientId) throw new SignInError('The app changed: sign in again.', 'denied');
        const tokens = await refreshAuth({ cfg, tokens: c.tokens, fetch: this.d.fetch, now: this.now() });
        const next = { ...c, tokens };
        await this.store.save(next);
        return next;
      })().finally(() => this.renewing.delete(provider));
      this.renewing.set(provider, going);
    }
    try {
      return (await going).tokens.accessToken;
    } catch (err) {
      if (err instanceof SignInError && err.code === 'denied') {
        await this.store.clear(provider);
        this.calendars.delete(provider);
        this.events.clear();
        this.problems.set(provider, `${err.message}`);
        this.log(`${PROVIDER_NAME[provider]}: the sign-in ended.`);
        this.changed();
      }
      throw err;
    }
  }

  /** The signed-in call for one provider (apis.ts): its token added, renewed and tried once more on a 401, and a busy
   *  answer (429, 503) waited out once. Only addresses under the provider's own API are ever called. */
  caller(provider: Provider): Call {
    return async <T,>(method: string, pathOrLink: string, opts: { body?: unknown; headers?: Record<string, string>; raw?: boolean } = {}): Promise<T> => {
      const base = this.config(provider).endpoints.api;
      const url = pathOrLink.startsWith('/') ? base + pathOrLink : pathOrLink;
      if (!url.startsWith(`${base}/`)) throw new ConnectError('That answer pointed somewhere else, so it wasn’t followed.');
      const name = provider === 'microsoft' ? 'Microsoft 365' : 'Google Calendar';
      for (let attempt = 0; ; attempt++) {
        const token = await this.token(provider, attempt > 0);
        const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: opts.raw ? '*/*' : 'application/json', ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(opts.headers ?? {}) };
        let res: Awaited<ReturnType<ConnectFetch>>;
        try {
          res = await this.d.fetch(url, { method, headers, ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}), signal: AbortSignal.timeout(CALL_TIMEOUT_MS) });
        } catch {
          throw new ConnectError(`${name} couldn’t be reached. Check the connection and try again.`);
        }
        if (res.status === 401 && attempt === 0) {
          await res.text().catch(() => '');
          continue;
        }
        if ((res.status === 429 || res.status === 503) && attempt === 0) {
          await res.text().catch(() => '');
          const after = Number(res.headers?.get('retry-after') ?? '1');
          await sleep(Math.min(3000, Math.max(200, (Number.isFinite(after) ? after : 1) * 1000)));
          continue;
        }
        if (!res.ok) {
          await res.text().catch(() => '');
          const words =
            res.status === 403
              ? `${name} didn’t allow that. Sign out and in again to give Ironleaf the permission it asks for.`
              : res.status === 404
                ? `${name} couldn’t find that. It may have been removed.`
                : res.status === 401
                  ? `${name} turned the sign-in down. Sign in again.`
                  : `${name} answered ${res.status}. Try again in a bit.`;
          throw new ConnectError(words, res.status);
        }
        if (opts.raw) return new Uint8Array(await res.arrayBuffer()) as T;
        const text = await res.text();
        if (!text) return {} as T;
        try {
          return JSON.parse(text) as T;
        } catch {
          throw new ConnectError(`${name} answered with something Ironleaf couldn’t read.`);
        }
      }
    };
  }

  // ── Calendars and events in ────────────────────────────────────────────────────────────────────────────────────

  private async calendarsOf(provider: Provider, fresh = false): Promise<ProviderCalendar[]> {
    const kept = this.calendars.get(provider);
    if (!fresh && kept && this.now() - kept.at < CALENDARS_KEPT_MS) return kept.list;
    const call = this.caller(provider);
    const list = provider === 'microsoft' ? await graphCalendarList(call) : await googleCalendarList(call);
    list.sort((a, b) => Number(b.primary) - Number(a.primary));
    this.calendars.set(provider, { at: this.now(), list });
    return list;
  }

  private chosenCalendar(provider: Provider): ProviderCalendar | undefined {
    const list = this.calendars.get(provider)?.list ?? [];
    const want = this.settings[provider].chosen;
    return list.find((c) => c.id === want && c.canWrite) ?? list.find((c) => c.primary && c.canWrite) ?? list.find((c) => c.canWrite);
  }

  /** Whether any connection is signed in (so the calendar pipeline asks it). */
  async has(): Promise<boolean> {
    await this.load();
    return PROVIDERS.some((p) => this.connected(p));
  }

  /** The events between two days (YYYY-MM-DD, both kept) from every connected calendar switched on; each connection's
   *  last good copy is kept a few minutes, and kept on when a read fails, so a dropped connection never empties Today. */
  async between(from: string, to: string): Promise<CalendarEvent[]> {
    await this.load();
    const out: CalendarEvent[] = [];
    await Promise.all(
      PROVIDERS.filter((p) => this.connected(p)).map(async (p) => {
        const key = `${p}|${from}|${to}`;
        const kept = this.events.get(key);
        if (kept && this.now() - kept.at < EVENTS_KEPT_MS) {
          out.push(...kept.events);
          return;
        }
        try {
          const evs = await this.readEvents(p, from, to);
          this.events.set(key, { at: this.now(), events: evs });
          if (this.events.size > 40) this.events.delete(this.events.keys().next().value as string);
          if (this.problems.has(p)) {
            this.problems.delete(p);
            this.changed();
          }
          out.push(...evs);
        } catch (err) {
          const words = err instanceof Error ? err.message : String(err);
          this.problems.set(p, words);
          this.log(`${PROVIDER_NAME[p]} events couldn’t be read: ${words}`);
          if (kept) out.push(...kept.events);
        }
      }),
    );
    return sortEvents(out);
  }

  private async readEvents(provider: Provider, from: string, to: string): Promise<CalendarEvent[]> {
    const [fy, fm, fd] = from.split('-').map(Number);
    const [ty, tm, td] = to.split('-').map(Number);
    const start = localIso(new Date(fy, fm - 1, fd).getTime());
    const end = localIso(new Date(ty, tm - 1, td + 1).getTime());
    const hidden = new Set(this.settings[provider].hidden);
    const cals = (await this.calendarsOf(provider)).filter((c) => !hidden.has(c.id)).slice(0, MAX_CALENDARS);
    const call = this.caller(provider);
    const lists = await Promise.all(
      cals.map(async (c) => {
        const raw = provider === 'microsoft' ? await graphEvents(call, c.id, start, end) : await googleEvents(call, c.id, start, end);
        return raw.map((r) => (provider === 'microsoft' ? graphToEvent(r, c) : googleToEvent(r, c))).filter((e): e is CalendarEvent => !!e);
      }),
    );
    return lists.flat();
  }

  /** Every writable calendar across the connections (the calendar list two-way sync offers). */
  async list(): Promise<ExternalCalendar[]> {
    await this.load();
    const out: ExternalCalendar[] = [];
    for (const p of PROVIDERS) {
      if (!this.connected(p)) continue;
      try {
        for (const c of await this.calendarsOf(p)) if (c.canWrite) out.push(asExternal(p, c));
      } catch (err) {
        this.problems.set(p, err instanceof Error ? err.message : String(err));
      }
    }
    return out;
  }

  /** A calendar switched on or off (Settings), or chosen as the one things are put on. */
  async setCalendar(provider: Provider, calendarId: unknown, patch: unknown): Promise<ConnectView[]> {
    await this.load();
    const id = typeof calendarId === 'string' ? calendarId.slice(0, 400) : '';
    const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>;
    const s = this.settings[provider];
    if (id && typeof p.on === 'boolean') s.hidden = p.on ? s.hidden.filter((x) => x !== id) : [...new Set([...s.hidden, id])];
    if (id && p.chosen === true) s.chosen = id;
    await this.saveSettings();
    this.events.clear();
    this.changed();
    return this.views();
  }

  /** Reads the calendars again now (Settings' Read again). */
  async refresh(provider: Provider): Promise<ConnectView[]> {
    await this.load();
    this.events.clear();
    try {
      await this.calendarsOf(provider, true);
      this.problems.delete(provider);
    } catch (err) {
      this.problems.set(provider, err instanceof Error ? err.message : String(err));
    }
    this.changed();
    return this.views();
  }

  // ── Calendar out ───────────────────────────────────────────────────────────────────────────────────────────────

  /** A create, change or removal on a connected calendar (the calendar pipeline's write), in plain words. */
  async write(op: 'create' | 'update' | 'delete', calendarId: string, eventId: string, event?: EventDraft): Promise<CalendarWrite> {
    await this.load();
    const at = splitCalendarId(calendarId);
    if (!at || !this.connected(at.provider)) return { ok: false, words: 'That calendar isn’t connected to Ironleaf.' };
    const call = this.caller(at.provider);
    try {
      if (op === 'delete') {
        if (at.provider === 'microsoft') await graphDeleteEvent(call, eventId);
        else await googleDelete(call, at.id, eventId);
        this.events.clear();
        return { ok: true };
      }
      if (!event) return { ok: false, words: 'That change was missing its details. Try again.' };
      const body = at.provider === 'microsoft' ? draftToGraph(event) : draftToGoogle(event);
      if (op === 'update') {
        if (at.provider === 'microsoft') await graphUpdateEvent(call, eventId, body);
        else await googlePatch(call, at.id, eventId, body);
        this.events.clear();
        return { ok: true, id: eventId };
      }
      const id = at.provider === 'microsoft' ? await graphCreateEvent(call, at.id, body) : await googleInsert(call, at.id, body);
      this.events.clear();
      return { ok: true, id };
    } catch (err) {
      return { ok: false, words: err instanceof Error ? err.message : String(err) };
    }
  }

  /** One thing (a task, a meeting) put on a connected calendar: the chosen calendar, or the one it is already on. Once
   *  on, the same thing put on again changes that event, never makes a second. */
  async put(provider: Provider, draft: EventDraft, existing?: { calendarId: string; eventId: string }): Promise<{ calendarId: string; eventId: string; words: string }> {
    await this.load();
    if (!this.connected(provider)) throw new Error(`${PROVIDER_NAME[provider]} isn’t connected. Sign in from Settings first.`);
    if (!draft.start) throw new Error('Give it a day first, then put it on the calendar.');
    const was = existing ? splitCalendarId(existing.calendarId) : null;
    if (was && was.provider === provider && existing) {
      const r = await this.write('update', existing.calendarId, existing.eventId, draft);
      if (r.ok) return { calendarId: existing.calendarId, eventId: existing.eventId, words: `Changed on your ${CALENDAR_NAME[provider]} calendar.` };
      // Removed from the calendar since: made again below.
      if (!/couldn’t find/.test(r.words)) throw new Error(r.words);
    }
    await this.calendarsOf(provider);
    const cal = this.chosenCalendar(provider);
    if (!cal) throw new Error(`None of your ${CALENDAR_NAME[provider]} calendars can be written to.`);
    const calendarId = CAL_PREFIX[provider] + cal.id;
    const r = await this.write('create', calendarId, '', draft);
    if (!r.ok) throw new Error(r.words);
    return { calendarId, eventId: r.id ?? '', words: `Put on your ${CALENDAR_NAME[provider]} calendar${cal.primary ? '' : ` (${cal.name})`}.` };
  }

  /** Where a task (by its 🆔) was put, and remembering where it is now. */
  taskEvent(id: string): { calendarId: string; eventId: string } | undefined {
    return this.taskEvents[id];
  }
  async rememberTaskEvent(id: string, where: { calendarId: string; eventId: string }): Promise<void> {
    this.taskEvents[id] = where;
    await this.saveTaskEvents();
  }

  // ── Microsoft To Do, both ways ─────────────────────────────────────────────────────────────────────────────────

  async setTodo(on: unknown): Promise<ConnectView[]> {
    await this.load();
    this.settings.microsoft.todo = on === true;
    await this.saveSettings();
    this.changed();
    return this.views();
  }

  todoOn(): boolean {
    return this.settings.microsoft.todo && this.connected('microsoft');
  }

  /** One sync with To Do (or joins the one going). Never throws: how it went is in the view. */
  syncTodo(host: TodoHost): Promise<void> {
    this.syncing ??= this.runTodo(host).finally(() => {
      this.syncing = null;
      this.changed();
    });
    return this.syncing;
  }

  private async runTodo(host: TodoHost): Promise<void> {
    await this.load();
    if (!this.todoOn()) return;
    const call = this.caller('microsoft');
    const counts = { up: 0, down: 0, changed: 0, failed: 0 };
    try {
      const listId = await graphTodoList(call);
      // A list made anew (the old one deleted in To Do): its pairs start again; ids still pair by rule 1.
      if (this.todo.listId !== listId) this.todo = { ...EMPTY_TODO(), listId };
      const remotes = await graphTodoTasks(call, listId);
      let locals = host.tasks();
      // Rule 5's pending steps: a To Do task given its id whose line was never written.
      for (const p of [...this.todo.pending]) {
        const remote = remotes.find((r) => r.id === p.remoteId);
        if (!locals.some((l) => l.id === p.localId) && remote) {
          await host.add({ title: remote.title, due: remote.due, done: remote.done, id: p.localId });
          counts.down++;
        }
        this.todo.pending = this.todo.pending.filter((x) => x !== p);
        if (remote) this.upsertLink(p.localId, remote.id, remote ? { title: remote.title, due: remote.due, done: remote.done } : null);
        await this.saveTodo();
      }
      if (counts.down) locals = host.tasks();
      const actions = planTodoSync({ locals, remotes, state: this.todo });
      for (const a of actions) {
        try {
          if (a.kind === 'push') {
            const id = a.local.id || (await host.giveId(a.local.ref));
            const remoteId = await graphTodoCreate(call, listId, { title: a.local.title, due: a.local.due, done: false, externalId: id });
            this.upsertLink(id, remoteId, { title: a.local.title, due: a.local.due, done: false });
            counts.up++;
          } else if (a.kind === 'pull') {
            const id = newTaskId();
            this.todo.pending.push({ remoteId: a.remote.id, localId: id });
            await this.saveTodo();
            await graphTodoLink(call, listId, a.remote.id, id);
            await host.add({ title: a.remote.title, due: a.remote.due, done: a.remote.done, id });
            this.todo.pending = this.todo.pending.filter((x) => x.remoteId !== a.remote.id);
            this.upsertLink(id, a.remote.id, { title: a.remote.title, due: a.remote.due, done: a.remote.done });
            counts.down++;
          } else if (a.kind === 'pair') {
            if (Object.keys(a.toRemote).length) await graphTodoUpdate(call, listId, a.remoteId, a.toRemote);
            if (Object.keys(a.toLocal).length) await host.apply(a.localId, a.local.ref, a.toLocal);
            if (Object.keys(a.toRemote).length || Object.keys(a.toLocal).length) counts.changed++;
            this.upsertLink(a.localId, a.remoteId, a.agreed);
          } else if (a.kind === 'release-remote') {
            this.todo.links = this.todo.links.filter((l) => l.remoteId !== a.remoteId);
            this.todo.releasedRemote = [...new Set([...this.todo.releasedRemote, a.remoteId])].slice(-5000);
          } else {
            this.todo.links = this.todo.links.filter((l) => l.localId !== a.localId);
            this.todo.releasedLocal = [...new Set([...this.todo.releasedLocal, a.localId])].slice(-5000);
          }
          await this.saveTodo();
        } catch (err) {
          counts.failed++;
          this.log(`To Do: one step didn’t work (${err instanceof Error ? err.message : String(err)}).`);
          if (err instanceof SignInError || (err instanceof ConnectError && err.status === 401)) throw err;
        }
      }
      // Numbers lead, so each line starts as a sentence should without changing any capitals.
      const said = [counts.up ? `${counts.up} sent to To Do` : '', counts.down ? `${counts.down} brought in from To Do` : '', counts.changed ? `${counts.changed} brought up to date` : ''].filter(Boolean).join(', ');
      this.todo.words = counts.failed ? `${said ? `${said}. ` : ''}${counts.failed} couldn’t be done just now; they’re tried again next time.` : said ? `${said}.` : 'Everything is in step.';
      this.todo.ok = counts.failed === 0;
    } catch (err) {
      this.todo.words = err instanceof Error ? err.message : String(err);
      this.todo.ok = false;
    }
    this.todo.at = this.now();
    await this.saveTodo().catch(() => undefined);
  }

  private upsertLink(localId: string, remoteId: string, agreed: Snapshot | null): void {
    this.todo.links = [...this.todo.links.filter((l) => l.localId !== localId && l.remoteId !== remoteId), { localId, remoteId, agreed }];
  }

  /** The To Do pairs as kept (the checks read them). */
  todoState(): Readonly<TodoFile> {
    return this.todo;
  }

  // ── Outlook mail ───────────────────────────────────────────────────────────────────────────────────────────────

  async searchMail(words: unknown): Promise<MailHit[]> {
    await this.load();
    if (!this.connected('microsoft')) throw new Error('Microsoft 365 isn’t connected. Sign in from Settings first.');
    return graphMailSearch(this.caller('microsoft'), typeof words === 'string' ? words : '');
  }

  /** One message as it was sent (attachments inside), at most MAX_MAIL_BYTES. */
  async mailBytes(id: unknown): Promise<Uint8Array> {
    await this.load();
    if (typeof id !== 'string' || !id || id.length > 400) throw new Error('Which email?');
    if (!this.connected('microsoft')) throw new Error('Microsoft 365 isn’t connected. Sign in from Settings first.');
    const bytes = await graphMailRaw(this.caller('microsoft'), id);
    if (bytes.byteLength > MAX_MAIL_BYTES) throw new Error('That email is over 25 MB, so it wasn’t saved. Save its attachments from Outlook instead.');
    return bytes;
  }

  /** Creates a Draft only in Outlook (`POST /me/messages` — never sends). Falls back cleanly to copy when
   *  Microsoft 365 isn't connected or only holds read-only `Mail.Read` access. */
  async createMailDraft(input: {
    to?: unknown;
    subject?: unknown;
    body?: unknown;
  }): Promise<{ ok: true; id: string; webLink?: string; words: string } | { ok: false; fallback: 'copy'; words: string }> {
    await this.load();
    const subject = typeof input.subject === 'string' ? input.subject.trim().slice(0, 250) : '';
    const body = typeof input.body === 'string' ? input.body.slice(0, 60_000) : '';
    const to = Array.isArray(input.to)
      ? input.to.filter((x): x is string => typeof x === 'string' && x.includes('@')).map((x) => x.trim())
      : typeof input.to === 'string' && input.to.includes('@')
        ? input.to.split(/[,;\s]+/).filter((x) => x.includes('@'))
        : [];
    if (!subject && !body.trim()) {
      return { ok: false, fallback: 'copy', words: 'Add a subject or message first.' };
    }
    if (!this.connected('microsoft')) {
      return {
        ok: false,
        fallback: 'copy',
        words: 'Microsoft 365 isn’t connected. Use Copy to paste this email into Outlook.',
      };
    }
    try {
      const created = await graphCreateDraft(this.caller('microsoft'), { to, subject, body });
      return {
        ok: true,
        id: created.id,
        ...(created.webLink ? { webLink: created.webLink } : {}),
        words: 'Saved to your Outlook Drafts folder. Nothing was sent.',
      };
    } catch (err) {
      const status = err instanceof ConnectError ? err.status : 0;
      const msg = err instanceof Error ? err.message : String(err);
      if (status === 401 || status === 403 || /access|permission|scope|denied|forbidden|mail\.read/i.test(msg)) {
        return {
          ok: false,
          fallback: 'copy',
          words: 'Your Microsoft 365 connection has read-only mail access (Mail.Read), so it can’t save drafts yet. Use Copy to paste this email instead.',
        };
      }
      return {
        ok: false,
        fallback: 'copy',
        words: `${msg} Use Copy to paste this email instead.`,
      };
    }
  }
}

export type { MailHit, RemoteTask };
