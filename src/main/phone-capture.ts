// SPDX-License-Identifier: AGPL-3.0-or-later
// Capture from your phone (3.1, 9 Dec 2026; Settings › Capture): a tiny web page this PC serves on the home network, so
// a phone on the same Wi-Fi can drop a note, a task or a photo into the Inbox, with no phone app and no cloud.
//
//   - Off until switched on; it listens only while on and while Ironleaf is open.
//   - The link carries a random token (24 bytes). Without it every path answers "not found"; "New link" makes a new
//     token, so a phone paired before can no longer send.
//   - Only addresses on the home network (src/shared/phone-capture.ts isLanAddress) are answered; others are dropped.
//   - Rate-limited per address; eight wrong links in ten minutes and that address is turned away.
//   - It can only add: nothing in the notes is ever read or listed through it.
//   - Plain HTTP on the home network (a phone won't trust a certificate this PC makes for itself): the words in
//     Settings say so.
//
// Tested with a made-up host (tests/phone-capture.test.mjs).

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { cleanPhoneNote, isLanAddress, phoneLink, rankLan, phonePage, PHONE_PHOTO_MAX, RateLimit, tokenValid, type PhoneDay, type PhoneNote } from '../shared/phone-capture';
import { sniffImage } from './clipper';

export interface PhoneHost {
  dataDir: string;
  /** A note or task into the Inbox; the words to show the phone. */
  add(note: PhoneNote): Promise<string>;
  /** A photo into the Inbox (saved beside it), with its words if any. */
  photo(bytes: Buffer, ext: string, note: string): Promise<string>;
  /* wave D */ /** A page photographed in "Scan a page" mode: it waits in the scanner on the PC (absent: kept as a photo). */
  scan?(bytes: Buffer, ext: string, note: string): Promise<string>;
  /* wave D */ /** Today's open tasks and agenda, for the phone's read-only Today (only asked while that is switched on). */
  today?(): Promise<PhoneDay>;
  vaultName(): string | null;
  log(message: string): void;
  /** Tests: the addresses to offer (else this PC's own). */
  addresses?(): string[];
  /** Tests: the address to listen on (else every address, answered only from the home network). */
  bind?: string;
}

export interface PhoneStatus {
  on: boolean;
  /** Listening now. */
  listening: boolean;
  /** The link to open on the phone (the first home-network address), or '' when there is none. */
  link: string;
  /** Every link this PC can be reached by (more than one network). */
  links: string[];
  words: string;
  /** Captures received since it was switched on. */
  received: number;
  /* wave D */ /** The phone page also shows today's tasks and agenda (read only; off unless switched on). */
  today: boolean;
  lastAt: number | null;
}

interface Kept {
  /* wave D */ today?: boolean;
  on: boolean;
  token: string;
  port: number;
}

const BODY_MAX = 32 * 1024;
const PREFERRED_PORT = 48_620;

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
};

/** This PC's addresses on its home networks (IPv4), Wi-Fi and wired first. */
export function lanAddresses(): string[] {
  const out: { name: string; address: string }[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) out.push({ name, address: a.address });
  return rankLan(out);
}

export class PhoneCapture {
  private kept: Kept = { on: false, token: '', port: 0 };
  private server: http.Server | null = null;
  private limit = new RateLimit(30, 8);
  private received = 0;
  private lastAt: number | null = null;
  private problem = '';
  private loaded = false;

  constructor(private host: PhoneHost) {}

  private get file(): string {
    return path.join(this.host.dataDir, 'phone-capture.json');
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const k = JSON.parse(await fsp.readFile(this.file, 'utf8')) as Partial<Kept>;
      this.kept = { /* wave D */ today: k.today === true, on: k.on === true, token: typeof k.token === 'string' && tokenValid(k.token) ? k.token : '', port: typeof k.port === 'number' ? k.port : 0 };
    } catch {
      // Never switched on.
    }
  }

  private async save(): Promise<void> {
    await fsp.mkdir(this.host.dataDir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(this.kept), { mode: 0o600 });
    await fsp.rename(tmp, this.file);
  }

  status(): PhoneStatus {
    const port = this.server ? (this.server.address() as { port: number } | null)?.port ?? 0 : 0;
    const links = port && this.kept.token ? (this.host.addresses?.() ?? lanAddresses()).map((a) => phoneLink(a, port, this.kept.token)) : [];
    const words = !this.kept.on ? 'Off. Nothing is listening.' : this.problem ? this.problem : !this.server ? 'Starting…' : links.length ? 'On. A phone on the same Wi-Fi can send to your Inbox.' : 'On, but this PC isn’t on a home network right now.';
    return { on: this.kept.on, listening: !!this.server, link: links[0] ?? '', links, words, received: this.received, lastAt: this.lastAt, /* wave D */ today: this.kept.today === true && !!this.host.today };
  }

  async start(): Promise<PhoneStatus> {
    await this.load();
    if (this.kept.on) await this.listen();
    return this.status();
  }

  async set(on: boolean): Promise<PhoneStatus> {
    await this.load();
    this.kept.on = on;
    if (on && !this.kept.token) this.kept.token = randomBytes(24).toString('base64url');
    await this.save();
    if (on) await this.listen();
    else await this.stop();
    return this.status();
  }

  /* wave D */
  /** Today on the phone: on, the page also shows today's open tasks and agenda (read only). */
  async setToday(on: boolean): Promise<PhoneStatus> {
    await this.load();
    this.kept.today = on;
    await this.save();
    return this.status();
  }

  /** A new link: phones paired before can no longer send. */
  async renew(): Promise<PhoneStatus> {
    await this.load();
    this.kept.token = randomBytes(24).toString('base64url');
    await this.save();
    return this.status();
  }

  private async listen(): Promise<void> {
    if (this.server) return;
    this.problem = '';
    const server = http.createServer((req, res) => void this.answer(req, res));
    server.headersTimeout = 15_000;
    server.requestTimeout = 60_000;
    server.keepAliveTimeout = 5_000;
    const tryPort = (port: number) =>
      new Promise<boolean>((resolve) => {
        const fail = () => resolve(false);
        server.once('error', fail);
        server.listen(port, this.host.bind ?? '0.0.0.0', () => {
          server.off('error', fail);
          resolve(true);
        });
      });
    const ok = (this.kept.port && (await tryPort(this.kept.port))) || (await tryPort(PREFERRED_PORT)) || (await tryPort(0));
    if (!ok) {
      this.problem = 'It couldn’t start: no free port on this PC.';
      return;
    }
    this.server = server;
    const port = (server.address() as { port: number }).port;
    if (port !== this.kept.port) {
      this.kept.port = port;
      await this.save().catch(() => undefined);
    }
  }

  async stop(): Promise<void> {
    const s = this.server;
    this.server = null;
    if (!s) return;
    s.closeAllConnections?.();
    await new Promise<void>((r) => s.close(() => r()));
  }

  private send(res: http.ServerResponse, status: number, body: string, type = 'application/json; charset=utf-8', extra: Record<string, string> = {}): void {
    res.writeHead(status, {
      'content-type': type,
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      ...extra,
    });
    res.end(body);
  }

  private json(res: http.ServerResponse, status: number, value: unknown): void {
    this.send(res, status, JSON.stringify(value));
  }

  private read(req: http.IncomingMessage, max: number): Promise<Buffer | null> {
    return new Promise((resolve) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > max) {
          resolve(null);
          req.destroy();
        } else chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', () => resolve(null));
    });
  }

  private async answer(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const who = req.socket.remoteAddress ?? '';
    // Only the home network: anything else is dropped without an answer.
    if (!isLanAddress(who)) {
      req.socket.destroy();
      return;
    }
    if (!this.limit.allow(who)) return this.json(res, 429, { error: 'Too many tries. Wait a few minutes.' });
    const url = new URL(req.url ?? '/', 'http://phone.invalid');
    const m = /^\/c\/([A-Za-z0-9_-]{1,80})(\/add|\/photo|\/today)?\/?$/.exec(url.pathname);
    if (!m || !this.kept.token || !same(m[1], this.kept.token)) {
      this.limit.wrong(who);
      return this.send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    }
    // Another site's page in the phone's browser can't post here (it would need the link anyway).
    const origin = req.headers.origin;
    if (req.method === 'POST' && origin && origin !== `http://${req.headers.host}`) return this.json(res, 403, { error: 'Not from this page.' });
    try {
      if (!m[2] && req.method === 'GET') {
        const nonce = randomBytes(16).toString('base64');
        return this.send(res, 200, phonePage({ vault: this.host.vaultName() ?? '', nonce, /* wave D */ today: this.kept.today === true && !!this.host.today }), 'text/html; charset=utf-8', {
          'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
        });
      }
      /* wave D */
      if (m[2] === '/today' && req.method === 'GET') {
        if (!this.kept.today || !this.host.today) return this.json(res, 404, { error: 'Not here.' });
        return this.json(res, 200, await this.host.today());
      }
      if (m[2] === '/add' && req.method === 'POST') {
        const body = await this.read(req, BODY_MAX);
        if (!body) return this.json(res, 413, { error: 'That is too long.' });
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(body.toString('utf8'));
        } catch {
          parsed = null;
        }
        const note = cleanPhoneNote(parsed);
        if (!note) return this.json(res, 400, { error: 'Type something first.' });
        const words = await this.host.add(note);
        this.received++;
        this.lastAt = Date.now();
        return this.json(res, 200, { words });
      }
      if (m[2] === '/photo' && req.method === 'POST') {
        const body = await this.read(req, PHONE_PHOTO_MAX);
        if (!body) return this.json(res, 413, { error: 'That photo is too large (over 15 MB).' });
        const ext = sniffImage(body);
        if (!ext) return this.json(res, 415, { error: 'That isn’t a photo Ironleaf can keep (JPEG, PNG, GIF or WebP).' });
        let note = '';
        try {
          note = decodeURIComponent(String(req.headers['x-note'] ?? '')).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 500);
        } catch {
          note = '';
        }
        /* wave D */ const words = req.headers['x-mode'] === 'document' && this.host.scan ? await this.host.scan(body, ext, note) : await this.host.photo(body, ext, note);
        this.received++;
        this.lastAt = Date.now();
        return this.json(res, 200, { words });
      }
      return this.json(res, 405, { error: 'Not here.' });
    } catch (e) {
      this.host.log(`Capture from your phone: ${e instanceof Error ? e.message : String(e)}`);
      return this.json(res, 500, { error: e instanceof Error ? e.message.slice(0, 200) : 'It wasn’t saved.' });
    }
  }
}
