// Reading the web. A page is fetched plainly (no sign-in, no cookies), only on the open web: never this PC, a local
// network or a non-web address, with every redirect checked the same way. What a page says is information, never
// instructions.

import { lookup as dnsLookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';
import { ownWords } from '../shared/own-words';

export interface WebHit {
  title: string;
  url: string;
  snippet: string;
}

const NOT_OPEN_WEB = 'Only pages on the open web are read, never this PC or a local network.';
const PAGE_CHARS = 12_000;
const MAX_BYTES = 3_000_000;
const PRIVATE_HOST = /^(?:localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[?::1\]?|\[?f[cd][0-9a-f]{2}:.*)$/i;

/** An address the rules here don't let anything visit (one that only didn't answer is a plain Error). */
export class AddressRefused extends Error {}

/** A web address that may be read: http(s) on the open web; else why not. `usualPorts`: only the web's own two, for an
 *  address the person didn't type for this (another port is a door to something that isn't a web page). */
export function webAddress(raw: unknown, o: { usualPorts?: boolean } = {}): URL {
  let url: URL;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    throw new AddressRefused('That isn’t a web address. Give the whole address, starting https://.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new AddressRefused('Only web pages (https://…) are read.');
  if (PRIVATE_HOST.test(url.hostname)) throw new AddressRefused(NOT_OPEN_WEB);
  if (o.usualPorts && url.port && url.port !== '80' && url.port !== '443') throw new AddressRefused(`Only ordinary web addresses are read, never one with a port of its own (:${url.port}).`);
  return url;
}

/** The addresses a host name stands for (the system's own lookup); a test gives its own. */
export type HostLookup = (host: string) => Promise<string[]>;
export const systemLookup: HostLookup = async (host) => (await dnsLookup(host, { all: true, verbatim: true })).map((a) => a.address);

const v4 = (ip: string) => ip.split('.').map(Number);
/** The IPv4 inside an IPv4-mapped IPv6, written dotted ("::ffff:1.2.3.4") or hex ("::ffff:102:304"); null otherwise. */
function mappedV4(raw: string): string | null {
  const dotted = /^(?:0{0,4}:){0,5}:?ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(raw)?.[1];
  if (dotted) return dotted;
  const hex = /^(?:0{0,4}:){0,5}:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(raw);
  if (!hex) return null;
  const n = (parseInt(hex[1], 16) << 16) | parseInt(hex[2], 16);
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}
/** An IP on this PC, a local or private network, link-local, multicast or otherwise not the open web. */
export function privateIp(ip: string): boolean {
  const raw = ip.replace(/^\[|\]$/g, '').toLowerCase();
  const kind = isIP(raw);
  if (kind === 4) {
    const [a, b] = v4(raw);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (kind !== 6) return true;
  const mapped = mappedV4(raw);
  if (mapped) return privateIp(mapped);
  // Only global unicast (2000::/3) is the open web; loopback, link-local, unique-local, multicast and the rest are not.
  const first = /^([0-9a-f]{1,4}):/.exec(raw);
  return !first || (parseInt(first[1], 16) & 0xe000) !== 0x2000;
}

/** An address never asked, even on the person's own network: link-local (where a cloud machine keeps its secrets),
 *  multicast, broadcast and "any". */
export function neverIp(ip: string): boolean {
  const raw = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (isIP(raw) === 4) {
    const [a, b] = v4(raw);
    return a === 0 || a >= 224 || (a === 169 && b === 254);
  }
  const mapped = mappedV4(raw);
  if (mapped) return neverIp(mapped);
  return isIP(raw) !== 6 || raw === '::' || /^(?:fe[89ab]|ff)/.test(raw);
}

const REDIRECT = new Set([301, 302, 303, 307, 308]);
const MAX_HOPS = 5;

/** A web address checked, and its host looked up: the address to connect to (the one checked, so a second lookup
 *  can't swap in another). `home`: the person's own calendar host, the only one a local calendar may go to; any
 *  address but link-local, multicast and the like is allowed there. Otherwise only the open web. */
async function checkHop(url: URL, lookup: HostLookup, home: string | null, usualPorts = false): Promise<string> {
  if (home === null) webAddress(url.href, { usualPorts });
  else if (url.hostname !== home || (url.protocol !== 'https:' && url.protocol !== 'http:')) throw new Error(`${home} sent the calendar to another site.`);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const ips = isIP(host) ? [host] : await lookup(host).catch(() => [] as string[]);
  if (!ips.length) throw new Error(`${url.hostname} couldn’t be reached just now.`);
  if (home === null ? ips.some(privateIp) : ips.some(neverIp)) throw new AddressRefused(NOT_OPEN_WEB);
  return ips[0];
}

/** One request to a web address made at the given IP (already checked): the connection's own lookup answers with it,
 *  so the address checked is the address connected to, while the name still goes in the Host header and TLS's SNI
 *  and certificate check. No cookies, no proxy, no compression (so no unpacked-size surprises). */
export type PinnedFetch = (url: URL, address: string, init: { signal: AbortSignal; headers: Record<string, string>; method?: string; body?: string }) => Promise<Response>;
export const pinnedFetch: PinnedFetch = (url, address, init) =>
  new Promise((resolve, reject) => {
    const family = isIP(address) || 4;
    const lookup = (_host: string, opts: { all?: boolean } | undefined, cb: (err: Error | null, a: string | { address: string; family: number }[], f?: number) => void) =>
      opts?.all ? cb(null, [{ address, family }]) : cb(null, address, family);
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(url, { method: init.method ?? 'GET', headers: init.headers, signal: init.signal, agent: false, lookup: lookup as never }, (res) => {
      const status = res.statusCode ?? 502;
      const headers = new Headers();
      for (const [k, v] of Object.entries(res.headers)) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) headers.append(k, x);
      const empty = status === 204 || status === 205 || status === 304;
      if (empty) res.resume();
      resolve(new Response(empty ? null : (Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>), { status: status >= 200 && status <= 599 ? status : 502, headers }));
    });
    req.on('error', reject);
    req.end(init.body);
  });

export interface WebGetOptions {
  /** A test's stand-in for fetch (no pinning). Left out, every request goes through `transport`. */
  fetchImpl?: typeof fetch;
  transport?: PinnedFetch;
  lookup?: HostLookup;
  timeoutMs: number;
  headers: Record<string, string>;
  /** The person's own calendar on their own network (added by them): its host may be on a local network, and it may
   *  send the request on only within that same host. */
  local?: boolean;
  /** Only the web's own two ports, on every hop: for an address the person didn't type for this. */
  usualPorts?: boolean;
  /** A CalDAV calendar's ask (3.1): PROPFIND or REPORT with its XML body. Left out, a plain GET. */
  method?: 'GET' | 'PROPFIND' | 'REPORT';
  body?: string;
}

/** A local calendar's address: http(s), any host. */
function ownAddress(raw: unknown): URL {
  let url: URL;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    throw new Error('That isn’t a web address. Give the whole address, starting https://.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only web pages (https://…) are read.');
  return url;
}

/** Fetches a web address plainly (no cookies), only on the open web: each redirect (at most five) followed by hand and
 *  checked, its host looked up, before anything is asked of it, and the connection made to the address checked. The
 *  answer's body is left unread (readCapped reads it). */
export async function webGet(raw: unknown, o: WebGetOptions): Promise<Response> {
  const lookup = o.lookup ?? systemLookup;
  const transport = o.transport ?? pinnedFetch;
  const signal = AbortSignal.timeout(o.timeoutMs);
  let url = o.local ? ownAddress(raw) : webAddress(raw, o);
  const home = o.local ? url.hostname : null;
  // A sign-in (a CalDAV calendar's) goes only to the site it was typed for: a redirect elsewhere is refused.
  const signedIn = Object.keys(o.headers).some((k) => k.toLowerCase() === 'authorization');
  const origin = url.origin;
  const ask = o.method && o.method !== 'GET' ? { method: o.method, ...(o.body !== undefined ? { body: o.body } : {}) } : {};
  for (let hop = 0; ; hop++) {
    if (signedIn && url.origin !== origin) throw new Error(`${new URL(origin).hostname} sent the calendar to another site.`);
    const address = await checkHop(url, lookup, home, o.usualPorts);
    const r = o.fetchImpl ? await o.fetchImpl(url.href, { redirect: 'manual', credentials: 'omit', signal, headers: o.headers, ...ask }) : await transport(url, address, { signal, headers: o.headers, ...ask });
    if (!REDIRECT.has(r.status)) {
      if (r.url && !o.local) webAddress(r.url, o);
      // Where it ended up (a Response made by hand says ''; relative links and feeds are read against this).
      if (!r.url) Object.defineProperty(r, 'url', { value: url.href });
      return r;
    }
    const to = r.headers?.get('location');
    await r.body?.cancel().catch(() => {});
    if (!to || hop >= MAX_HOPS) throw new Error(`${url.hostname} sent the page somewhere else too many times.`);
    try {
      url = new URL(to, url);
    } catch {
      throw new Error(`${url.hostname} sent the page to an address that doesn’t read.`);
    }
  }
}

/** A file fetched from the open web (an agent's asset_add): through webGet, so every redirect and the address connected
 *  to are checked (never this PC, a local network or a cloud machine's own addresses), at most `maxBytes`. */
export async function webDownload(raw: unknown, o: Omit<WebGetOptions, 'local' | 'method' | 'body'> & { maxBytes: number }): Promise<{ data: Buffer; type: string; url: URL }> {
  const res = await webGet(raw, o);
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {});
    throw new Error(`That address didn’t give a file (${res.status}).`);
  }
  if (Number(res.headers.get('content-length') ?? 0) > o.maxBytes) {
    await res.body.cancel().catch(() => {});
    throw new Error(`That file is larger than ${Math.round(o.maxBytes / 1048576)} MB.`);
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > o.maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error(`That file is larger than ${Math.round(o.maxBytes / 1048576)} MB.`);
    }
    chunks.push(value);
  }
  return { data: Buffer.concat(chunks), type: (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), url: new URL(res.url || String(raw)) };
}

/** Opens a secure connection to an address already checked, for a host's own name (a test gives its own). */
export type SecureConnect = (address: string, port: number, host: string) => TLSSocket;
const secureConnect: SecureConnect = (address, port, host) => tlsConnect({ host: address, port, ...(isIP(host) ? {} : { servername: host }), rejectUnauthorized: false });

/** The day a site's certificate runs out, read from the site itself under the same rules as its pages (null: it has none,
 *  or didn't answer). Only the day is read, so one that has run out already still gives it. */
export async function certificateEnds(raw: unknown, o: { lookup?: HostLookup; connect?: SecureConnect; timeoutMs?: number; usualPorts?: boolean } = {}): Promise<Date | null> {
  const url = webAddress(raw, o);
  if (url.protocol !== 'https:') return null;
  const address = await checkHop(url, o.lookup ?? systemLookup, null, o.usualPorts);
  return new Promise((resolve) => {
    let sock: TLSSocket;
    const done = (d: Date | null) => {
      sock?.destroy();
      resolve(d);
    };
    try {
      sock = (o.connect ?? secureConnect)(address, Number(url.port) || 443, url.hostname.replace(/^\[|\]$/g, ''));
    } catch {
      resolve(null);
      return;
    }
    sock.setTimeout(o.timeoutMs ?? 5_000, () => done(null));
    sock.on('error', () => done(null));
    sock.on('secureConnect', () => {
      const ends = sock.getPeerCertificate()?.valid_to;
      const d = ends ? new Date(ends) : null;
      done(d && !Number.isNaN(d.getTime()) ? d : null);
    });
  });
}

/** An answer's body as text, read only up to `maxBytes` (the rest never downloaded); `cut` when there was more. */
export async function readCapped(r: Response, maxBytes: number): Promise<{ text: string; cut: boolean }> {
  const reader = r.body?.getReader?.();
  if (!reader) {
    const all = await r.text();
    return { text: all.slice(0, maxBytes), cut: all.length > maxBytes };
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  let cut = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = maxBytes - size;
    if (value.byteLength >= room) {
      parts.push(value.subarray(0, room));
      size += room;
      cut = value.byteLength > room;
      if (!cut) {
        const next = await reader.read();
        cut = !next.done;
      }
      await reader.cancel().catch(() => {});
      break;
    }
    parts.push(value);
    size += value.byteLength;
  }
  const buf = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    buf.set(p, at);
    at += p.byteLength;
  }
  return { text: new TextDecoder().decode(buf), cut };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[e.toLowerCase()] ?? whole;
  });

/** Looks for something from places that only move forward, and remembers what it found: a page of tags that are never
 *  closed, however long, is still gone through once. */
function forward(text: string, what: RegExp): (from: number) => { at: number; end: number } | null {
  let found: { at: number; end: number } | null | undefined;
  return (from) => {
    if (found === undefined || (found && found.at < from)) {
      what.lastIndex = from;
      const m = what.exec(text);
      found = m && { at: m.index, end: m.index + m[0].length };
    }
    return found;
  };
}

/** The first of a page's elements by these names, whole. */
function element(html: string, names: string): { inside: string; whole: string } | null {
  const closes = new Map(names.split('|').map((name) => [name, forward(html, new RegExp(`</${name}>`, 'gi'))]));
  const ends = forward(html, />/g);
  for (const m of html.matchAll(new RegExp(`<(${names})\\b`, 'gi'))) {
    const open = ends(m.index + m[0].length);
    const close = open && closes.get(m[1].toLowerCase())!(open.end);
    if (close) return { inside: html.slice(open.end, close.at), whole: html.slice(m.index, close.end) };
  }
  return null;
}

/** What a page has that isn't its words. */
const NOT_WORDS = new Set(['script', 'style', 'noscript', 'svg', 'nav', 'footer', 'header', 'form', 'iframe']);
const ENDS_LINE = /^<(?:br\s*\/?|\/(?:p|div|li|h[1-6]|tr|section|article|table))>$/i;

/** A page's readable words: its title, then its text (scripts, styles, navigation and footers left out). */
export function pageWords(html: string): { title: string; text: string } {
  const title = decode(element(html, 'title')?.inside ?? '').replace(/\s+/g, ' ').trim();
  const shown = tagsOut(html, true);
  return {
    title,
    text: decode(tagsOut(element(shown, 'main|article')?.whole ?? shown))
      .replace(/[ \t\f\v\u00a0]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  };
}

/** The page without its comments, or without its tags and what isn't words. */
function tagsOut(html: string, commentsOnly = false): string {
  const ends = forward(html, commentsOnly ? /-->/g : />/g);
  const closes = new Map([...NOT_WORDS].map((name) => [name, forward(html, new RegExp(`</${name}>`, 'gi'))]));
  const out: string[] = [];
  let at = 0;
  for (let open = html.indexOf(commentsOnly ? '<!--' : '<'); open !== -1; open = html.indexOf(commentsOnly ? '<!--' : '<', at)) {
    out.push(html.slice(at, open));
    const name = commentsOnly ? '' : (/^<(\w+)/.exec(html.slice(open, open + 20))?.[1].toLowerCase() ?? '');
    const past = closes.get(name)?.(open + 1);
    const end = past ?? ends(open + (commentsOnly ? 4 : 1));
    if (!end) {
      at = open;
      break;
    }
    // "<>" is no tag: its first bracket is a letter like any other.
    if (!past && !commentsOnly && end.at === open + 1) {
      out.push('<');
      at = open + 1;
      continue;
    }
    out.push(past || commentsOnly ? ' ' : name === 'li' ? '- ' : ENDS_LINE.test(html.slice(open, end.end)) ? '\n' : ' ');
    at = end.end;
  }
  out.push(html.slice(at));
  return out.join('');
}

/** A page read as words. */
export interface WebPage {
  url: string;
  title: string;
  text: string;
  cut: boolean;
}

/** An address as people type one: whole, or a site's name with an ending in everyday use. */
const TYPED = /\bhttps?:\/\/[^\s<>"“”‘’`|\\^{}]+|(?<![\w@./-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|org|net|edu|gov|info|io|co|app|dev|au|nz|uk|ie|us|ca|eu|de|fr)\b(?!@)(?:[/?][^\s<>"“”‘’`|\\^{}]*)?/gi;
/** Without the full stop or bracket of the sentence around it. */
function withoutEnd(link: string): string {
  const spare = (open: string, close: string) => link.split(close).length - link.split(open).length;
  let round = spare('(', ')');
  let square = spare('[', ']');
  let end = link.length;
  for (; end; end--) {
    const last = link[end - 1];
    if (last === ')' && round > 0) round--;
    else if (last === ']' && square > 0) square--;
    else if (!/[.,;:!?*_'’]/.test(last)) break;
  }
  return link.slice(0, end);
}
const whole = (link: string) => (/^[a-z][a-z0-9+.-]*:\/\//i.test(link) ? link : `https://${link}`);

/** The web addresses in what a person typed, in the order they typed them, each whole. One in a note they quoted is the
 *  note's. */
export function linksIn(said: string | readonly string[]): string[] {
  const found = (typeof said === 'string' ? [said] : said).flatMap((words) => ownWords(words).match(TYPED) ?? []);
  return [...new Set(found.map((x) => whole(withoutEnd(x))).filter((x) => URL.canParse(x)))];
}

/** A page whose address the person typed, as words. `said` is only ever what they typed themselves, never a note, a file or
 *  another page: words from outside could have a model ask for an address with the person's notes written into it. */
export async function readGivenPage(raw: unknown, said: string | readonly string[], fetchImpl: typeof fetch | undefined = undefined, lookup: HostLookup = systemLookup): Promise<WebPage> {
  const place = (link: string) => {
    const u = new URL(link);
    return `${u.host}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  };
  const asked = whole(String(raw ?? '').trim());
  const given = linksIn(said);
  const link = URL.canParse(asked) ? given.find((x) => place(x) === place(asked)) : undefined;
  if (!link) throw new AddressRefused(`Only a page whose address the person typed in this chat is opened. ${given.length ? `They typed ${given.slice(0, 5).join(' and ')}.` : 'They haven’t typed one: ask them for it.'}`);
  return readPage(link, fetchImpl, lookup);
}

/** Reads a page as words (at most about 12,000 characters). */
export async function readPage(raw: unknown, fetchImpl: typeof fetch | undefined = undefined, lookup: HostLookup = systemLookup): Promise<WebPage> {
  const url = webAddress(raw, { usualPorts: true });
  const r = await webGet(url.href, { fetchImpl, lookup, usualPorts: true, timeoutMs: 20_000, headers: { accept: 'text/html,text/plain;q=0.9,*/*;q=0.5', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Ironleaf' } }).catch((err: unknown) => {
    if (err instanceof AddressRefused || (err instanceof Error && /somewhere else|doesn’t read|reached/.test(err.message))) throw err;
    return null;
  });
  if (!r) throw new Error(`${url.hostname} couldn’t be reached just now.`);
  const type = r.headers.get('content-type') ?? '';
  const page = /text\/html|text\/plain|application\/xhtml/i.test(type);
  // A refused answer's body is let go at once, never left open until it is collected.
  if (!r.ok || !page) await r.body?.cancel().catch(() => {});
  if (!r.ok) throw new Error(`${url.hostname} answered ${r.status}: the page couldn’t be read.`);
  if (!page) throw new Error('That address is a file, not a page.');
  const body = (await readCapped(r, MAX_BYTES)).text;
  const { title, text } = /text\/plain/i.test(type) ? { title: '', text: body.trim() } : pageWords(body);
  return { url: r.url || url.href, title, text: text.slice(0, PAGE_CHARS), cut: text.length > PAGE_CHARS };
}

/** Search results as the host gives them, checked. */
export function cleanHits(raw: unknown): WebHit[] {
  const list = Array.isArray((raw as { results?: unknown })?.results) ? (raw as { results: unknown[] }).results : Array.isArray(raw) ? raw : [];
  return list
    .map((x) => x as Partial<WebHit>)
    .filter((x) => typeof x?.url === 'string' && /^https?:\/\//i.test(x.url))
    .slice(0, 10)
    .map((x) => ({ title: String(x.title ?? '').slice(0, 200), url: String(x.url).slice(0, 1000), snippet: String(x.snippet ?? '').slice(0, 400) }));
}

/** A page's title for a pasted link (3.1, 9 Dec 2026, "paste a web address as a titled link"): the page's og:title or
 *  <title>, fetched plainly (no cookies, no sign-in), only on the open web, within a short time and the first 300 kB.
 *  Never an error: '' when there is no title to be had, so the paste stays the bare address. */
export async function pageTitle(raw: unknown, fetchImpl: typeof fetch | undefined = undefined, timeoutMs = 4000, lookup: HostLookup = systemLookup): Promise<string> {
  try {
    const r = await webGet(raw, { fetchImpl, lookup, timeoutMs, headers: { accept: 'text/html,application/xhtml+xml;q=0.9', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Ironleaf' } });
    if (!r.ok || !/text\/html|application\/xhtml/i.test(r.headers.get('content-type') ?? '')) {
      await r.body?.cancel().catch(() => {});
      return '';
    }
    const html = (await readCapped(r, 300_000)).text;
    return titleOfHtml(html);
  } catch {
    return '';
  }
}

/** The best title in a page's head: og:title, then twitter:title, then <title>; tidied to one line of at most 200. */
export function titleOfHtml(html: string): string {
  const said = new Map<string, string>();
  const ends = forward(html, />/g);
  const metas = /<meta\b/gi;
  for (let m = metas.exec(html); m && said.size < 2; m = metas.exec(html)) {
    const end = ends(metas.lastIndex);
    if (!end) break;
    const tag = html.slice(m.index, end.end);
    const name = /(?:property|name)=["'](og:title|twitter:title)["']/i.exec(tag)?.[1].toLowerCase();
    if (name && !said.has(name)) said.set(name, /content=(["'])((?:(?!\1)[\s\S])*)\1/i.exec(tag)?.[2] ?? '');
    metas.lastIndex = end.end;
  }
  const raw = said.get('og:title') || said.get('twitter:title') || element(html, 'title')?.inside || '';
  return decode(raw).replace(/\s+/g, ' ').trim().slice(0, 200);
}
