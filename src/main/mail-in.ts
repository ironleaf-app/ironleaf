// SPDX-License-Identifier: AGPL-3.0-or-later
// Mail to Ironleaf (3.1, 9 Dec 2026; Settings › Capture): the person gives Ironleaf a mailbox of their own (a spare
// address, or a folder or label in their usual one) and anything that arrives there lands in the Inbox as an email
// note: subject, sender, date, the words as plain text, and the attachments saved beside it. Then the message is
// marked read, or moved to another folder, as they chose. Forward a message to that address from any phone or mail
// app, and it is in the Inbox the next time Ironleaf looks.
//
//   - The password (an app password, for Gmail, Outlook and iCloud) is sealed by the operating system's protected
//     store in Ironleaf's own data (mail-in-key.bin), never in the notes, never shown again, never in a log.
//   - The rest (server, port, user name, folder, what to do after) is in mail-in.json beside it.
//   - Only TLS (src/main/imap.ts), short time limits, at most PER_CHECK messages a look, each at most MAX_MESSAGE.
//   - Only mail not yet read is taken, and each message's UID is remembered, so nothing lands twice even when the
//     server couldn't mark it.
//   - Nothing in a message is followed or loaded: links stay words, pictures stay files.
//
// The filing itself is the Inbox's own front door for emails (src/main/life.ts landEmail): one email, one note.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { ImapClient, type ImapOptions } from './imap';

export type MailAfter = 'read' | 'move';

export interface MailInConfig {
  on: boolean;
  host: string;
  port: number;
  user: string;
  /** The folder or label to watch. */
  folder: string;
  after: MailAfter;
  /** Where a filed message is moved to (after: 'move'). */
  moveTo: string;
  /** Minutes between looks. */
  every: number;
}

export interface MailInView extends MailInConfig {
  hasPassword: boolean;
  /** This PC's protected store is there (the password can be kept). */
  canKeep: boolean;
  checking: boolean;
  lastChecked: number | null;
  /** What the last look did, in words. */
  words: string;
  ok: boolean;
  landed: number;
}

export const MAIL_EVERY = [5, 15, 30, 60];
export const PER_CHECK = 25;
export const MAX_MESSAGE = 25 * 1024 * 1024;
const SEEN_KEPT = 2000;

export const DEFAULT_MAIL_IN: MailInConfig = { on: false, host: '', port: 993, user: '', folder: 'INBOX', after: 'read', moveTo: 'Ironleaf', every: 15 };

const line = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '');

/** A server name as typed: letters, digits, dots and dashes only (no scheme, no path, no spaces). */
export function cleanHost(v: unknown): string {
  const h = line(v, 253)
    .replace(/^[a-z]+:\/\//i, '')
    .replace(/[/:].*$/, '')
    .toLowerCase();
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(h) ? h : '';
}

/** The settings as the window sent them, made safe (anything odd falls back to the default). */
export function cleanMailConfig(raw: unknown, prior: MailInConfig = DEFAULT_MAIL_IN): MailInConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const port = Number(r.port ?? prior.port);
  const every = Number(r.every ?? prior.every);
  return {
    on: typeof r.on === 'boolean' ? r.on : prior.on,
    host: 'host' in r ? cleanHost(r.host) : prior.host,
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 993,
    user: 'user' in r ? line(r.user, 320) : prior.user,
    folder: ('folder' in r ? line(r.folder, 200) : prior.folder) || 'INBOX',
    after: r.after === 'move' || r.after === 'read' ? r.after : prior.after,
    moveTo: ('moveTo' in r ? line(r.moveTo, 200) : prior.moveTo) || 'Ironleaf',
    every: MAIL_EVERY.includes(every) ? every : prior.every,
  };
}

interface MailState {
  lastChecked: number | null;
  words: string;
  ok: boolean;
  landed: number;
  validity: string;
  seen: number[];
}

export interface MailInHost {
  dataDir: string;
  /** The operating system's protected store (src/main/os-protect.ts). */
  protect: { available(): boolean; ready(): Promise<boolean>; seal(plain: string): Promise<Buffer>; open(sealed: Buffer): Promise<string> };
  /** One message's bytes filed in the Inbox (src/main/life.ts landEmail); its note's path. */
  land(raw: Uint8Array): Promise<string>;
  /** The window told something changed. */
  changed(view: MailInView): void;
  log(message: string): void;
  now?(): number;
  /** Tests only: how the client connects. */
  connect?: ImapOptions['connect'];
  ca?: string;
  timeout?: number;
}

export class MailIn {
  private config: MailInConfig = { ...DEFAULT_MAIL_IN };
  private state: MailState = { lastChecked: null, words: '', ok: true, landed: 0, validity: '', seen: [] };
  private hasKey = false;
  private checking: Promise<MailInView> | null = null;
  private timer: NodeJS.Timeout | undefined;
  private loaded = false;

  constructor(private host: MailInHost) {}

  private get file(): string {
    return path.join(this.host.dataDir, 'mail-in.json');
  }
  private get keyFile(): string {
    return path.join(this.host.dataDir, 'mail-in-key.bin');
  }
  private now(): number {
    return this.host.now?.() ?? Date.now();
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const kept = JSON.parse(await fsp.readFile(this.file, 'utf8')) as { config?: unknown; state?: Partial<MailState> };
      this.config = cleanMailConfig(kept.config, DEFAULT_MAIL_IN);
      const s = kept.state ?? {};
      this.state = {
        lastChecked: typeof s.lastChecked === 'number' ? s.lastChecked : null,
        words: typeof s.words === 'string' ? s.words.slice(0, 300) : '',
        ok: s.ok !== false,
        landed: typeof s.landed === 'number' ? s.landed : 0,
        validity: typeof s.validity === 'string' ? s.validity : '',
        seen: Array.isArray(s.seen) ? s.seen.filter((n): n is number => Number.isInteger(n)).slice(-SEEN_KEPT) : [],
      };
    } catch {
      // Nothing kept yet.
    }
    this.hasKey = !!(await fsp.stat(this.keyFile).catch(() => null))?.isFile();
  }

  private async save(): Promise<void> {
    await fsp.mkdir(this.host.dataDir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify({ config: this.config, state: this.state }), { mode: 0o600 });
    await fsp.rename(tmp, this.file);
  }

  view(): MailInView {
    return { ...this.config, hasPassword: this.hasKey, canKeep: this.host.protect.available(), checking: !!this.checking, lastChecked: this.state.lastChecked, words: this.state.words, ok: this.state.ok, landed: this.state.landed };
  }

  async status(): Promise<MailInView> {
    await this.load();
    await this.host.protect.ready();
    return this.view();
  }

  /** New settings (and a new password when one was typed; '' keeps the kept one). */
  async set(raw: unknown, password?: unknown): Promise<MailInView> {
    await this.load();
    const before = this.config;
    this.config = cleanMailConfig(raw, this.config);
    const pass = typeof password === 'string' ? password.replace(/[\r\n\u0000]/g, '') : '';
    if (pass) {
      if (!(await this.host.protect.ready())) throw new Error('This PC can’t protect a saved password, so it wasn’t kept. Mail to Ironleaf needs it.');
      await fsp.mkdir(this.host.dataDir, { recursive: true });
      await fsp.writeFile(this.keyFile, await this.host.protect.seal(pass), { mode: 0o600 });
      this.hasKey = true;
    }
    // Another mailbox or folder: its numbering is its own.
    if (before.host !== this.config.host || before.user !== this.config.user || before.folder !== this.config.folder) this.state = { ...this.state, validity: '', seen: [] };
    await this.save();
    this.schedule();
    return this.view();
  }

  /** The mailbox forgotten: settings off, the password removed. */
  async forget(): Promise<MailInView> {
    await this.load();
    await fsp.rm(this.keyFile, { force: true });
    this.hasKey = false;
    this.config = { ...DEFAULT_MAIL_IN };
    this.state = { lastChecked: null, words: '', ok: true, landed: 0, validity: '', seen: [] };
    await this.save();
    this.schedule();
    return this.view();
  }

  /** Looks now (or joins the look already going). */
  check(): Promise<MailInView> {
    this.checking ??= this.run().finally(() => {
      this.checking = null;
      this.host.changed(this.view());
    });
    this.host.changed(this.view());
    return this.checking;
  }

  private async password(): Promise<string> {
    if (!this.hasKey) throw new Error('Type the mailbox’s app password first.');
    const sealed = await fsp.readFile(this.keyFile);
    return this.host.protect.open(sealed);
  }

  private async run(): Promise<MailInView> {
    await this.load();
    const c = this.config;
    let landed = 0;
    let client: ImapClient | null = null;
    try {
      if (!c.host || !c.user) throw new Error('Fill in the mail server and user name first.');
      client = await ImapClient.open({ host: c.host, port: c.port, user: c.user, pass: await this.password(), timeout: this.host.timeout ?? 20_000, ...(this.host.connect ? { connect: this.host.connect } : {}), ...(this.host.ca ? { ca: this.host.ca } : {}) });
      const validity = await client.select(c.folder);
      if (validity !== this.state.validity) this.state = { ...this.state, validity, seen: [] };
      const seen = new Set(this.state.seen);
      const fresh = (await client.unseen()).filter((u) => !seen.has(u));
      const take = fresh.slice(0, PER_CHECK);
      const sizes = await client.sizes(take);
      let skipped = 0;
      for (const uid of take) {
        if ((sizes.get(uid) ?? 0) > MAX_MESSAGE) {
          skipped++;
          seen.add(uid);
          continue;
        }
        const raw = await client.message(uid);
        if (!raw) continue;
        await this.host.land(new Uint8Array(raw));
        landed++;
        seen.add(uid);
        this.state.seen = [...seen].slice(-SEEN_KEPT);
        await this.save();
        if (c.after === 'move') await client.move(uid, c.moveTo);
        else await client.markRead(uid);
      }
      await client.logout();
      const more = fresh.length - take.length;
      const words = [landed ? `${landed} new message${landed === 1 ? '' : 's'} put in your Inbox.` : 'No new mail.', skipped ? `${skipped} too large to fetch (over 25 MB), left in the mailbox.` : '', more > 0 ? `${more} more next time.` : ''].filter(Boolean).join(' ');
      this.state = { ...this.state, lastChecked: this.now(), words, ok: true, landed: this.state.landed + landed, seen: [...seen].slice(-SEEN_KEPT) };
    } catch (e) {
      client?.close();
      const why = e instanceof Error ? e.message : 'Something went wrong.';
      this.state = { ...this.state, lastChecked: this.now(), words: landed ? `${landed} put in your Inbox, then: ${why}` : why, ok: false, landed: this.state.landed + landed };
      // The reason only: never the password, never a message.
      this.host.log(`Mail to Ironleaf: ${why}`);
    }
    await this.save().catch(() => undefined);
    return this.view();
  }

  /** Looks on its schedule while switched on (first look a little after the app starts). */
  schedule(first = 60_000): void {
    clearTimeout(this.timer);
    if (!this.config.on || !this.config.host || !this.hasKey) return;
    const every = this.config.every * 60_000;
    const since = this.state.lastChecked ? this.now() - this.state.lastChecked : Infinity;
    const wait = Math.max(first, Math.min(every, every - since));
    this.timer = setTimeout(() => {
      void this.check().finally(() => this.schedule(every));
    }, wait);
    this.timer.unref?.();
  }

  async start(): Promise<void> {
    await this.load();
    this.schedule();
  }

  stop(): void {
    clearTimeout(this.timer);
  }
}
