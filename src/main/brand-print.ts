// A note's branded document printed (5 Nov 2026, brand documents): the finished HTML (src/shared/brand-document.ts)
// opened in a window nobody sees, laid out by its own script, then printed by Chromium to a PDF — the way an edition's
// pages print (src/main/edition-print.ts). Export to PDF, Save as PDF and Email it all print through here, so one
// document, one path.
//
// The window runs only that document's own script: no preload, sandboxed, no way out to other pages; it is closed as
// soon as the pages are printed, and the document's file (in Ironleaf's own data folder, never the vault) goes with it.

import { BrowserWindow, nativeImage, session } from 'electron';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { withLetters, type BrandLaidOut, type DesignFonts } from '../shared/brand-document';
import { fileUrlPath } from './file-url-guard';

export interface BrandPrinter {
  /** The document laid out and printed to a PDF: its bytes and how the pages laid out. */
  pdf(html: string): Promise<{ pdf: Buffer; laidOut: BrandLaidOut }>;
  /** The document laid out and looked at (the Design studio, 22 Nov 2026): what its own script measured, and its pages
   *  as pictures (JPEG), from the boxes the script reported, at most `max` of them. The window is the page's width. */
  look(html: string, o: { width: number; height: number; max: number; start?: number; png?: boolean }): Promise<{ report: BrandLaidOut & Record<string, unknown>; shots: Buffer[] }>;
  /** The first `width` by `height` of a document as one picture (PNG), `scale` times as fine, however small the screen is.
   *  `clear`: what the document leaves unpainted is see-through, not white. */
  picture(html: string, o: { width: number; height: number; scale: number; clear?: boolean }): Promise<Buffer>;
}

const LAYOUT_MS = 45_000;

/** A print file's name, with the process that made it: `brand-<pid>-<ms>-<n>.html`. */
const PRINT_FILE = /^brand-(\d+)-\d+-\d+\.html$/;

/** Stale print files swept (Nov 2026 review: the app dying mid-print left its html file in the data folder):
 *  a print file whose process is gone is removed, so the folder never fills with them. The next print sweeps;
 *  files of live processes (this run's, a print still going in another) are kept, as is anything else in the
 *  folder. Returns how many went. A missing folder sweeps to nothing, never throwing. */
export async function sweepBrandDir(dir: string, pid = process.pid): Promise<number> {
  const files = await fsp.readdir(dir).catch(() => [] as string[]);
  let swept = 0;
  for (const f of files) {
    const m = PRINT_FILE.exec(f);
    if (!m) continue;
    const maker = Number(m[1]);
    if (maker === pid) continue;
    let alive = true;
    try {
      process.kill(maker, 0);
    } catch (e) {
      alive = (e as NodeJS.ErrnoException)?.code !== 'ESRCH';
    }
    if (alive) continue;
    await fsp.rm(path.join(dir, f), { force: true }).catch(() => {});
    swept++;
  }
  return swept;
}

export function createBrandPrinter(o: { dir: string; fonts?: () => Promise<DesignFonts>; log?: (m: string) => void }): BrandPrinter {
  let n = 0;
  // The print window's own session, sealed once: the document is laid out from its own bytes and the vault's own
  // files, so nothing remote is ever fetched (a tracking pixel in a note phones nobody home) and no permission is
  // ever granted. Its own partition, so the block touches only printing, never the app's window.
  let sealed = false;
  const seal = () => {
    if (sealed) return;
    sealed = true;
    const ses = session.fromPartition('brand-print');
    ses.webRequest.onBeforeRequest((d, cb) => {
      const u = d.url;
      // A file: address naming another computer (file://host/…, a UNC path) is refused like anything remote: on
      // Windows it would send this PC's sign-in to that host (src/main/file-url-guard.ts).
      if ((u.startsWith('file:') && fileUrlPath(u, process.platform) !== null) || u.startsWith('data:') || u === 'about:blank') cb({});
      else cb({ cancel: true });
    });
    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  };
  /** The document opened in a sealed window nobody sees, laid out by its own script; `use` runs once its report is in. */
  const open = async <T>(html: string, size: { width: number; height: number; zoom?: number; clear?: boolean }, use: (w: BrowserWindow, r: BrandLaidOut & Record<string, unknown>) => Promise<T>): Promise<T> => {
    await fsp.mkdir(o.dir, { recursive: true });
    await sweepBrandDir(o.dir).catch(() => {});
    seal();
    const file = path.join(o.dir, `brand-${process.pid}-${Date.now()}-${++n}.html`);
    await fsp.writeFile(file, html, 'utf8');
    const w = new BrowserWindow({ show: false, width: size.width, height: size.height, useContentSize: true, ...(size.clear ? { transparent: true, frame: false, backgroundColor: '#00000000' } : {}), webPreferences: { ...(size.zoom ? { offscreen: { deviceScaleFactor: 1 }, zoomFactor: size.zoom } : {}), partition: 'brand-print', sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true, backgroundThrottling: false, spellcheck: false, webviewTag: false } });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    try {
      await w.loadFile(file);
      const started = Date.now();
      for (;;) {
        const r = (await w.webContents.executeJavaScript('window.__report || null', true)) as (BrandLaidOut & Record<string, unknown>) | null;
        if (r) {
          if (r.cut?.length) o.log?.(`brand print: ${r.cut.length} block${r.cut.length === 1 ? ' is' : 's are'} taller than a page and kept whole (${r.cut.slice(0, 3).join('; ')})`);
          return await use(w, r);
        }
        if (Date.now() - started > LAYOUT_MS) throw new Error('The document took too long to lay out (a picture or font in it may not open).');
        await new Promise((res) => setTimeout(res, 120));
      }
    } finally {
      if (!w.isDestroyed()) w.destroy();
      await fsp.rm(file, { force: true }).catch(() => {});
    }
  };
  return {
    pdf: async (html) =>
      open(withLetters(html, (await o.fonts?.()) ?? {}), { width: 1000, height: 1300 }, async (w, r) => {
        const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 }, generateTaggedPDF: true, generateDocumentOutline: true });
        return { pdf, laidOut: r };
      }),
    look: (html, size) =>
      open(html, { width: Math.max(200, Math.min(2400, Math.ceil(size.width))), height: Math.max(200, Math.min(2400, Math.ceil(size.height))) }, async (w, r) => {
        const boxes = (Array.isArray(r.boxes) ? r.boxes : []) as { x: number; y: number; w: number; h: number }[];
        const shots: Buffer[] = [];
        const start = size.start ?? 0;
        for (const b of boxes.slice(start, start + Math.max(0, size.max))) {
          if (![b.x, b.y, b.w, b.h].every((v) => typeof v === 'number' && Number.isFinite(v)) || b.w < 10 || b.h < 10) continue;
          const sy = Number(await w.webContents.executeJavaScript(`(window.scrollTo(0, ${Math.max(0, Math.floor(b.y))}), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(window.scrollY)))))`, true)) || 0;
          const img = await w.webContents.capturePage({ x: Math.max(0, Math.round(b.x)), y: Math.max(0, Math.round(b.y - sy)), width: Math.round(b.w), height: Math.round(Math.min(b.h, size.height)) });
          if (!img.isEmpty()) shots.push(size.png ? img.toPNG() : img.toJPEG(78));
        }
        return { report: r, shots };
      }),
    // A window can be no larger than the screen it is on, so a large page is taken a piece at a time and put together.
    picture: (html, o2) => {
      const zoom = Math.max(1, Math.round(o2.scale * 4) / 4);
      const step = Math.floor(600 / zoom / 4) * 4;
      return open(html, { width: 600, height: 600, zoom, clear: o2.clear }, async (w, r) => {
        const own = Array.isArray(r.boxes) ? (r.boxes[0] as { w: number; h: number } | undefined) : undefined;
        const side = (given: number, is?: number) => Math.max(1, Math.round(Math.min(given, is ?? given) * zoom));
        const [width, height] = [side(o2.width, own?.w), side(o2.height, own?.h)];
        await w.webContents.executeJavaScript(`(() => { const s = document.documentElement.style; s.overflow = 'hidden'; s.width = '${width + 1200}px'; s.height = '${height + 1200}px'; })()`, true);
        const all = Buffer.alloc(width * height * 4);
        const t = step * zoom;
        for (let y = 0; y < height; y += t)
          for (let x = 0; x < width; x += t) {
            await w.webContents.executeJavaScript(`(window.scrollTo(${x / zoom}, ${y / zoom}), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0)))))`, true);
            const piece = await w.webContents.capturePage({ x: 0, y: 0, width: t, height: t });
            const got = piece.getSize();
            if (got.width < t || got.height < t) throw new Error('That page couldn’t be drawn as a picture.');
            const bits = piece.toBitmap();
            for (let row = 0; row < Math.min(t, height - y); row++) bits.copy(all, ((y + row) * width + x) * 4, row * got.width * 4, (row * got.width + Math.min(t, width - x)) * 4);
          }
        return nativeImage.createFromBitmap(all, { width, height }).toPNG();
      });
    },
  };
}
