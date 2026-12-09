// SPDX-License-Identifier: AGPL-3.0-or-later
// The least IMAP that "Mail to Ironleaf" needs (3.1, 9 Dec 2026; src/main/mail-in.ts): sign in to a mailbox the person
// owns, look in one folder for mail not yet read, fetch each message whole, then mark it read or move it. TLS only (port
// 993 style, the certificate checked as any browser would), short time limits on every step, nothing else. No library:
// none ships with Ironleaf, and this is small enough to read in one sitting (RFC 3501, plus MOVE from RFC 6851).
//
// What it never does: send the password anywhere but the mailbox's own sign-in, write the password or a message into a
// log, follow a link, or load anything a message points at. A reply line longer than a megabyte or a message larger
// than MAX_LITERAL ends the connection.
//
// Tested against a made-up server (tests/mail-in.test.mjs): greeting, sign-in, literals split across packets, a folder
// with a non-English name, MOVE and the COPY fallback, and a server that stops answering.

import net from 'node:net';
import tls from 'node:tls';
import type { Duplex } from 'node:stream';

/** One whole reply from the server: its line(s) with literals as {n} placeholders, and the literals' bytes. */
export interface ImapReply {
  text: string;
  literals: Buffer[];
}

export interface ImapDone {
  status: 'OK' | 'NO' | 'BAD';
  text: string;
  untagged: ImapReply[];
}

/** The longest reply line read (literals apart), and the largest literal (one message). */
export const MAX_LINE = 1024 * 1024;
export const MAX_LITERAL = 40 * 1024 * 1024;

/**
 * Splits the server's bytes into whole replies. A line ending "{n}" is followed by n bytes (a literal) and then more of
 * the same reply, so a FETCH with a message in it is one reply however the packets fell.
 */
export class ReplyReader {
  private buf: Buffer = Buffer.alloc(0);
  private text = '';
  private literals: Buffer[] = [];
  /** Bytes still owed to the literal being read. */
  private owed = -1;

  push(chunk: Buffer): ImapReply[] {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    const out: ImapReply[] = [];
    for (;;) {
      if (this.owed >= 0) {
        if (this.buf.length < this.owed) break;
        this.literals.push(Buffer.from(this.buf.subarray(0, this.owed)));
        this.buf = this.buf.subarray(this.owed);
        this.owed = -1;
        continue;
      }
      const at = this.buf.indexOf('\r\n');
      if (at < 0) {
        if (this.buf.length > MAX_LINE) throw new Error('The mail server sent a reply too long to read.');
        break;
      }
      const line = this.buf.subarray(0, at).toString('utf8');
      this.buf = this.buf.subarray(at + 2);
      this.text += line;
      if (this.text.length > MAX_LINE) throw new Error('The mail server sent a reply too long to read.');
      const lit = /\{(\d{1,10})\+?\}$/.exec(line);
      if (lit) {
        const n = Number(lit[1]);
        if (n > MAX_LITERAL) throw new Error('A message is too large to fetch.');
        this.owed = n;
        continue;
      }
      out.push({ text: this.text, literals: this.literals });
      this.text = '';
      this.literals = [];
    }
    return out;
  }
}

/** A string as IMAP's quoted form ("…" with \ and " escaped); null when it can't be quoted (line breaks, NUL, 8-bit). */
export function quoted(s: string): string | null {
  if (/[\r\n\u0000]/.test(s) || /[^\u0001-\u007f]/.test(s)) return null;
  return `"${s.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

/** A folder name in IMAP's modified UTF-7 (RFC 3501 5.1.3): "Entwürfe" → "Entw&APw-rfe". */
export function folderName(name: string): string {
  let out = '';
  let run = '';
  const flush = () => {
    if (!run) return;
    const bytes = Buffer.alloc(run.length * 2);
    for (let i = 0; i < run.length; i++) bytes.writeUInt16BE(run.charCodeAt(i), i * 2);
    out += `&${bytes.toString('base64').replace(/=+$/, '').replace(/\//g, ',')}-`;
    run = '';
  };
  for (const ch of name) {
    const c = ch.charCodeAt(0);
    if (c >= 0x20 && c <= 0x7e) {
      flush();
      out += ch === '&' ? '&-' : ch;
    } else run += ch;
  }
  flush();
  return out;
}

/** The numbers a "* SEARCH 4 7 9" reply lists. */
export function searchUids(untagged: ImapReply[]): number[] {
  const out: number[] = [];
  for (const r of untagged) {
    const m = /^\* SEARCH\b(.*)$/i.exec(r.text);
    if (m) for (const n of m[1].trim().split(/\s+/)) if (/^\d+$/.test(n)) out.push(Number(n));
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

/** From FETCH replies: each message's UID, size and (when fetched) its whole bytes. */
export function fetched(untagged: ImapReply[]): { uid: number; size?: number; body?: Buffer }[] {
  const out: { uid: number; size?: number; body?: Buffer }[] = [];
  for (const r of untagged) {
    if (!/^\* \d+ FETCH /i.test(r.text)) continue;
    const uid = /\bUID (\d+)/i.exec(r.text);
    if (!uid) continue;
    const size = /\bRFC822\.SIZE (\d+)/i.exec(r.text);
    const hasBody = /BODY\[\] \{\d+\+?\}/i.test(r.text);
    out.push({ uid: Number(uid[1]), ...(size ? { size: Number(size[1]) } : {}), ...(hasBody && r.literals[0] ? { body: r.literals[0] } : {}) });
  }
  return out;
}

/** A server's words made safe to show: one line, no more than 200 letters. */
export const serverWords = (s: string): string => String(s ?? '').replace(/[\u0000-\u001f]+/g, ' ').replace(/^\[[^\]]*\]\s*/, '').trim().slice(0, 200);

export interface ImapOptions {
  host: string;
  port: number;
  user: string;
  pass: string;
  /** Each step's time limit (ms). */
  timeout?: number;
  /** Tests only: a ready socket instead of TLS to the host. */
  connect?: () => Duplex;
  /** Tests only: the certificate the made-up server signs with. */
  ca?: string;
}

export class ImapClient {
  private reader = new ReplyReader();
  private n = 0;
  private waiting: { tag: string; untagged: ImapReply[]; resolve(d: ImapDone): void; reject(e: Error): void } | null = null;
  private more: (() => void) | null = null;
  private greeted: ((r: ImapReply) => void) | null = null;
  private failed: Error | null = null;
  private timer: NodeJS.Timeout | undefined;
  capabilities = new Set<string>();

  private constructor(
    private sock: Duplex,
    private limit: number,
  ) {
    sock.on('data', (chunk: Buffer) => {
      try {
        for (const r of this.reader.push(chunk)) this.take(r);
      } catch (e) {
        this.fail(e instanceof Error ? e : new Error(String(e)));
      }
    });
    sock.on('error', (e: Error) => this.fail(new Error(friendly(e))));
    sock.on('close', () => this.fail(new Error('The mail server closed the connection.')));
  }

  /** Connects, reads the greeting and signs in. */
  static async open(o: ImapOptions): Promise<ImapClient> {
    const limit = o.timeout ?? 20_000;
    const sock = o.connect
      ? o.connect()
      : tls.connect({ host: o.host, port: o.port, servername: net.isIP(o.host) ? undefined : o.host, minVersion: 'TLSv1.2', rejectUnauthorized: true, ...(o.ca ? { ca: o.ca } : {}) });
    const c = new ImapClient(sock, limit);
    try {
      const hello = await c.arm(
        new Promise<ImapReply>((resolve, reject) => {
          c.greeted = resolve;
          c.waiting = { tag: '', untagged: [], resolve: () => {}, reject };
        }),
        'The mail server didn’t answer.',
      );
      c.waiting = null;
      if (/^\* BYE/i.test(hello.text)) throw new Error(`The mail server turned the connection away: ${serverWords(hello.text.slice(5))}`);
      if (!/^\* (OK|PREAUTH)/i.test(hello.text)) throw new Error('That doesn’t look like a mail (IMAP) server.');
      c.readCaps(hello.text);
      if (!/^\* PREAUTH/i.test(hello.text)) {
        const user = quoted(o.user);
        const pass = quoted(o.pass);
        const done = user && pass ? await c.command(`LOGIN ${user} ${pass}`) : await c.command('LOGIN', [Buffer.from(o.user, 'utf8'), Buffer.from(o.pass, 'utf8')]);
        if (done.status !== 'OK') throw new Error(`The mailbox didn’t accept that sign-in${done.text ? `: ${serverWords(done.text)}` : '.'}`);
        c.readCaps(done.text);
      }
      if (!c.capabilities.size) {
        const caps = await c.command('CAPABILITY');
        for (const r of caps.untagged) c.readCaps(r.text);
      }
      return c;
    } catch (e) {
      c.close();
      throw e;
    }
  }

  private readCaps(text: string): void {
    const m = /\bCAPABILITY ([^\]]*)/i.exec(text);
    if (m) this.capabilities = new Set(m[1].trim().toUpperCase().split(/\s+/));
  }

  private take(r: ImapReply): void {
    if (this.greeted) {
      const g = this.greeted;
      this.greeted = null;
      return g(r);
    }
    if (r.text.startsWith('+')) {
      const m = this.more;
      this.more = null;
      m?.();
      return;
    }
    const w = this.waiting;
    if (!w) return;
    if (r.text.startsWith('* ')) {
      w.untagged.push(r);
      return;
    }
    const m = /^(\S+) (OK|NO|BAD)\b ?(.*)$/i.exec(r.text);
    if (m && m[1] === w.tag) {
      this.waiting = null;
      w.resolve({ status: m[2].toUpperCase() as ImapDone['status'], text: m[3], untagged: w.untagged });
    }
  }

  private fail(e: Error): void {
    if (this.failed) return;
    this.failed = e;
    clearTimeout(this.timer);
    const w = this.waiting;
    this.waiting = null;
    w?.reject(e);
    this.sock.destroy();
  }

  private arm<T>(p: Promise<T>, words: string): Promise<T> {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.fail(new Error(words)), this.limit);
    return p.finally(() => clearTimeout(this.timer));
  }

  /** One command (literals, when given, are sent after the server says go on), and its tagged answer. */
  command(line: string, literals: Buffer[] = []): Promise<ImapDone> {
    if (this.failed) return Promise.reject(this.failed);
    if (this.waiting) return Promise.reject(new Error('One step at a time.'));
    const tag = `N${++this.n}`;
    const p = new Promise<ImapDone>((resolve, reject) => {
      this.waiting = { tag, untagged: [], resolve, reject };
    });
    void (async () => {
      if (!literals.length) {
        this.sock.write(`${tag} ${line}\r\n`);
        return;
      }
      this.sock.write(`${tag} ${line} {${literals[0].length}}\r\n`);
      for (let i = 0; i < literals.length; i++) {
        await new Promise<void>((go) => (this.more = go));
        this.sock.write(literals[i]);
        this.sock.write(i + 1 < literals.length ? ` {${literals[i + 1].length}}\r\n` : '\r\n');
      }
    })();
    return this.arm(p, 'The mail server stopped answering.');
  }

  /** A command that must succeed. */
  async ok(line: string, what: string): Promise<ImapDone> {
    const done = await this.command(line);
    if (done.status !== 'OK') throw new Error(`${what}${done.text ? `: ${serverWords(done.text)}` : '.'}`);
    return done;
  }

  /** Opens a folder; its UIDVALIDITY (the folder's numbering, which changes when the folder is made again). */
  async select(folder: string): Promise<string> {
    const name = quoted(folderName(folder)) ?? '"INBOX"';
    const done = await this.command(`SELECT ${name}`);
    if (done.status !== 'OK') throw new Error(`There is no folder or label called “${folder}” in that mailbox.`);
    for (const r of done.untagged) {
      const m = /\[UIDVALIDITY (\d+)\]/i.exec(r.text);
      if (m) return m[1];
    }
    return '0';
  }

  async unseen(): Promise<number[]> {
    return searchUids((await this.ok('UID SEARCH UNSEEN', 'The folder couldn’t be searched')).untagged);
  }

  async sizes(uids: number[]): Promise<Map<number, number>> {
    const out = new Map<number, number>();
    if (!uids.length) return out;
    const done = await this.ok(`UID FETCH ${uids.join(',')} (UID RFC822.SIZE)`, 'The messages couldn’t be listed');
    for (const f of fetched(done.untagged)) if (f.size !== undefined) out.set(f.uid, f.size);
    return out;
  }

  /** A message's whole bytes, without marking it read (BODY.PEEK). */
  async message(uid: number): Promise<Buffer | null> {
    const done = await this.ok(`UID FETCH ${uid} (UID BODY.PEEK[])`, 'A message couldn’t be fetched');
    return fetched(done.untagged).find((f) => f.uid === uid)?.body ?? null;
  }

  async markRead(uid: number): Promise<void> {
    await this.ok(`UID STORE ${uid} +FLAGS.SILENT (\\Seen)`, 'A message couldn’t be marked read');
  }

  /** Moves a message (MOVE when the server has it; else copy, then mark the original read and deleted). */
  async move(uid: number, to: string): Promise<void> {
    const dest = quoted(folderName(to));
    if (!dest) throw new Error('That folder name can’t be used.');
    if (this.capabilities.has('MOVE')) {
      await this.ok(`UID MOVE ${uid} ${dest}`, `The message couldn’t be moved to “${to}”`);
      return;
    }
    await this.ok(`UID COPY ${uid} ${dest}`, `The message couldn’t be copied to “${to}”`);
    await this.ok(`UID STORE ${uid} +FLAGS.SILENT (\\Seen \\Deleted)`, 'The message couldn’t be marked moved');
    if (this.capabilities.has('UIDPLUS')) await this.command(`UID EXPUNGE ${uid}`).catch(() => undefined);
  }

  async logout(): Promise<void> {
    if (!this.failed) await this.command('LOGOUT').catch(() => undefined);
    this.close();
  }

  close(): void {
    clearTimeout(this.timer);
    this.failed ??= new Error('Closed.');
    this.sock.destroy();
  }
}

/** A connection error in plain words (never the password, never a stack). */
export function friendly(e: Error & { code?: string }): string {
  switch (e.code) {
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return 'That mail server’s name can’t be found. Check the server name, and that this PC is online.';
    case 'ECONNREFUSED':
      return 'The mail server refused the connection. Check the server name and port (usually 993).';
    case 'ETIMEDOUT':
    case 'ECONNRESET':
      return 'The mail server didn’t answer in time.';
    case 'CERT_HAS_EXPIRED':
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'SELF_SIGNED_CERT_IN_CHAIN':
    case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
    case 'ERR_TLS_CERT_ALTNAME_INVALID':
      return 'The mail server’s certificate couldn’t be trusted, so Ironleaf didn’t sign in.';
    default:
      return /EPROTO|wrong version|SSL/i.test(e.message) ? 'The mail server didn’t speak TLS on that port. Use its secure IMAP port (usually 993).' : 'The mail server couldn’t be reached.';
  }
}
