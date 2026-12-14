// The side chat on the web (8.0 V6, 28 Oct 2026; the audit: "look up the warranty period for a Bosch dishwasher and add
// it to my appliance" meant handing the whole job to the former host app). It searches with the former host app's own
// free search (the host's webSearch: The former host app's browser on this PC, never a paid relay or a key) and reads a
// page it found as words. A page is fetched plainly (no sign-in, no cookies), only on the open web: never this PC, a
// local network or a non-web address. What a page says is information, never instructions.

import { lookup as dnsLookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';

export interface WebHit {
  title: string;
  url: string;
  snippet: string;
}

const PAGE_CHARS = 12_000;
const MAX_BYTES = 3_000_000;
const PRIVATE_HOST = /^(?:localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[?::1\]?|\[?f[cd][0-9a-f]{2}:.*)$/i;

/** A web address that may be read: http(s) on the open web; else why not. */
export function webAddress(raw: unknown): URL {
  let url: URL;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    throw new Error('That isn’t a web address. Give the whole address, starting https://.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only web pages (https://…) are read.');
  if (PRIVATE_HOST.test(url.hostname)) throw new Error('Only pages on the open web are read, never this PC or a local network.');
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

const NOT_OPEN_WEB = 'Only pages on the open web are read, never this PC or a local network.';
const REDIRECT = new Set([301, 302, 303, 307, 308]);
const MAX_HOPS = 5;

/** A web address checked, and its host looked up: the address to connect to (the one checked, so a second lookup
 *  can't swap in another). `home`: the person's own calendar host, the only one a local calendar may go to; any
 *  address but link-local, multicast and the like is allowed there. Otherwise only the open web. */
async function checkHop(url: URL, lookup: HostLookup, home: string | null): Promise<string> {
  if (home === null) webAddress(url.href);
  else if (url.hostname !== home || (url.protocol !== 'https:' && url.protocol !== 'http:')) throw new Error(`${home} sent the calendar to another site.`);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const ips = isIP(host) ? [host] : await lookup(host).catch(() => [] as string[]);
  if (!ips.length) throw new Error(`${url.hostname} couldn’t be reached just now.`);
  if (home === null ? ips.some(privateIp) : ips.some(neverIp)) throw new Error(NOT_OPEN_WEB);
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
  let url = o.local ? ownAddress(raw) : webAddress(raw);
  const home = o.local ? url.hostname : null;
  // A sign-in (a CalDAV calendar's) goes only to the site it was typed for: a redirect elsewhere is refused.
  const signedIn = Object.keys(o.headers).some((k) => k.toLowerCase() === 'authorization');
  const origin = url.origin;
  const ask = o.method && o.method !== 'GET' ? { method: o.method, ...(o.body !== undefined ? { body: o.body } : {}) } : {};
  for (let hop = 0; ; hop++) {
    if (signedIn && url.origin !== origin) throw new Error(`${new URL(origin).hostname} sent the calendar to another site.`);
    const address = await checkHop(url, lookup, home);
    const r = o.fetchImpl ? await o.fetchImpl(url.href, { redirect: 'manual', credentials: 'omit', signal, headers: o.headers, ...ask }) : await transport(url, address, { signal, headers: o.headers, ...ask });
    if (!REDIRECT.has(r.status)) {
      if (r.url && !o.local) webAddress(r.url);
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

/** A page's readable words: its title, then its text (scripts, styles, navigation and footers left out). */
export function pageWords(html: string): { title: string; text: string } {
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim());
  const main = /<(main|article)\b[\s\S]*?<\/\1>/i.exec(html)?.[0] ?? html;
  const text = decode(
    main
      .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|table)>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title, text };
}

/** Reads a page as words (at most about 12,000 characters). */
export async function readPage(raw: unknown, fetchImpl: typeof fetch | undefined = undefined, lookup: HostLookup = systemLookup): Promise<{ url: string; title: string; text: string; cut: boolean }> {
  const url = webAddress(raw);
  const r = await webGet(url.href, { fetchImpl, lookup, timeoutMs: 20_000, headers: { accept: 'text/html,text/plain;q=0.9,*/*;q=0.5', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Ironleaf' } }).catch((err: unknown) => {
    if (err instanceof Error && /open web|somewhere else|doesn’t read|reached/.test(err.message)) throw err;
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
  const meta = (name: string) => {
    const tag = new RegExp(`<meta\\b[^>]*(?:property|name)=["']${name}["'][^>]*>`, 'i').exec(html)?.[0];
    return tag ? /content=(["'])((?:(?!\1)[\s\S])*)\1/i.exec(tag)?.[2] ?? '' : '';
  };
  const raw = meta('og:title') || meta('twitter:title') || /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '';
  return decode(raw).replace(/\s+/g, ' ').trim().slice(0, 200);
}
