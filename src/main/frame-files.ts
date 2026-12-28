// Pages the app shows in a frame (the site's preview, an edition's pages) come through their own address, nv-frame:,
// never file:. The window itself is a file: page, so a file: page in a frame would be the same origin and its script
// could reach the window's bridge. A sandboxed frame from nv-frame: cannot, and (unlike a sandboxed file: frame, which
// Chromium lets load nothing) it still gets its stylesheet, pictures, fonts and links.
//
// Only what such a page needs is served: anything in a folder staged for a frame, and pictures, fonts and stylesheets
// from the vault and the app's own type. Never a note, never a file outside those places. Electron is wired in
// src/main/index.ts (the scheme, before the app is ready) and src/main/app.ts (the handler).

import { promises as fsp } from 'node:fs';
import { fileUrlPath, fileRequestAllowed } from './file-url-guard';

export const FRAME_SCHEME = 'nv-frame';
/** Standard and secure so pages, links and relative addresses work as on the web; CORS so the frame's fonts load. */
export const FRAME_PRIVILEGES = { standard: true, secure: true, corsEnabled: true, stream: true } as const;

const FONT = /\.(ttf|otf|woff2?)$/i;
const MEDIA = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|ttf|otf|woff2?|css)$/i;
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json',
  txt: 'text/plain; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  pdf: 'application/pdf',
};

/** A local file: address as the frame's own (file:///a/b.png → nv-frame://local/a/b.png). Anything else unchanged. */
export function toFrameUrl(url: string): string {
  return /^file:\/\/\//i.test(url) ? `${FRAME_SCHEME}://local/${url.slice('file:///'.length)}` : url;
}

/** Every local file: address in a page made the frame's own (its pictures, fonts and base). */
export function framePage(html: string): string {
  return html.replace(/file:\/\/\/[^"'()<>\s\\]+/gi, toFrameUrl);
}

export interface FramePlaces {
  /** Folders staged for a frame: everything in them is served. */
  whole: readonly string[];
  /** Folders whose pictures, fonts and stylesheets are served (the vault, the app's own type). */
  media: readonly string[];
  platform: NodeJS.Platform;
  realpath?(p: string): Promise<string>;
}

/** The local file a frame address names when a frame may have it; null for anything else. */
export async function frameFile(url: string, o: FramePlaces): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== `${FRAME_SCHEME}:` || u.hostname !== 'local') return null;
  const file = `file://${u.pathname}`;
  const p = fileUrlPath(file, o.platform);
  if (!p) return null;
  if (o.whole.length && (await fileRequestAllowed(file, { roots: o.whole, platform: o.platform, realpath: o.realpath }))) return p;
  if (MEDIA.test(p) && o.media.length && (await fileRequestAllowed(file, { roots: o.media, platform: o.platform, realpath: o.realpath }))) return p;
  return null;
}

/** The answer to a frame's request: the file, or a plain not-found. Fonts carry CORS so a sandboxed frame can use them. */
export async function frameResponse(url: string, o: FramePlaces & { read?(p: string): Promise<Uint8Array> }): Promise<Response> {
  const p = await frameFile(url, o);
  const missing = () => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  if (!p) return missing();
  let data: Uint8Array;
  try {
    data = await (o.read ?? fsp.readFile)(p);
  } catch {
    return missing();
  }
  const ext = /\.([a-z0-9]+)$/i.exec(p)?.[1]?.toLowerCase() ?? '';
  const headers: Record<string, string> = { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-store' };
  if (FONT.test(p)) headers['access-control-allow-origin'] = '*';
  // A drawing opened as a page of its own runs nothing and asks for nothing.
  if (ext === 'svg') headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
  return new Response(data as BodyInit, { status: 200, headers });
}
