// SPDX-License-Identifier: AGPL-3.0-or-later
// Words in filed scans (3.1, 10 Dec 2026, plan row #6): after the scanner files a page as a PDF (src/main/scan.ts), the
// same pages are read for their words by Tesseract (tesseract.js, Apache-2.0) on every system, Linux too, with the
// English language data shipped inside the app (resources/models/tesseract/, nothing is ever downloaded). Reading runs
// in Tesseract's own worker thread, off the main thread, one scan at a time; the worker is let go after a quiet spell.
// What was read is kept the way every picture's words are (src/main/ocr.ts OcrStore, in Ironleaf's own data, never in
// the notes and never changing the PDF), so the scan is found by its words in search and its text can be copied.
// tesseract.js is loaded at run time from the app's own folder (never bundled: its worker is a file of its own).

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, promises as fsp } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { OCR_LIMITS, type OcrLanguage } from '../shared/ocr';
import { jpegInfo } from '../shared/scan';
import type { OcrAvailability, OcrEngine, OcrPxLine, OcrRead } from './ocr';

/** The language data's folder, and the language shipped. */
export const TESSERACT_DIR = path.join('resources', 'models', 'tesseract');
export const TESSERACT_LANG = 'eng';
/** The worker is let go after this long with nothing to read. */
const IDLE_MS = 90_000;
/** One page gets this long; a page that takes longer is let go (with its worker) and tried once more (3.1 round 5). */
const PAGE_MS = 120_000;
/** A kept scan is tried on this many starts before it is given up. */
const JOB_TRIES = 3;

interface TBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface TWord {
  text: string;
  bbox?: TBox | null;
}
interface TLine {
  text: string;
  bbox?: TBox | null;
  words?: TWord[];
}
interface TBlock {
  paragraphs?: { lines?: TLine[] }[];
}
interface TWorker {
  recognize(image: Buffer, options?: object, output?: object): Promise<{ data: { text?: string; blocks?: TBlock[] | null } }>;
  terminate(): Promise<unknown>;
}
interface TModule {
  createWorker(langs: string, oem: number, options: object): Promise<TWorker>;
}

const box = (b: TBox): [number, number, number, number] => [b.x0, b.y0, Math.max(0, b.x1 - b.x0), Math.max(0, b.y1 - b.y0)];

/** Tesseract's blocks as the recogniser seam's lines (src/main/ocr.ts OcrRead), in pixels. A word with no box is left
 *  out, and a line with none is placed around its words: one odd line never costs the page its words (round 5). */
export function tesseractLines(blocks: TBlock[] | null | undefined): OcrPxLine[] {
  const out: OcrPxLine[] = [];
  for (const b of blocks ?? [])
    for (const p of b?.paragraphs ?? [])
      for (const l of p?.lines ?? []) {
        if (!l) continue;
        const text = String(l.text ?? '')
          .replace(/\s+/g, ' ')
          .trim();
        if (!text) continue;
        const words = (l.words ?? []).filter((w) => w && w.bbox && String(w.text ?? '').trim()).map((w) => ({ text: String(w.text).trim(), box: box(w.bbox!) }));
        const around = (): TBox | null => {
          const bs = (l.words ?? []).map((w) => w?.bbox).filter((x): x is TBox => !!x);
          return bs.length ? { x0: Math.min(...bs.map((x) => x.x0)), y0: Math.min(...bs.map((x) => x.y0)), x1: Math.max(...bs.map((x) => x.x1)), y1: Math.max(...bs.map((x) => x.y1)) } : null;
        };
        out.push({ text, box: box(l.bbox ?? around() ?? { x0: 0, y0: 0, x1: 0, y1: 0 }), words });
      }
  return out;
}

export interface ScanReaderOptions {
  /** The folder holding package.json and node_modules (unpacked in the installed app), and resources/. */
  base: string;
  log?(message: string): void;
  /** How long one page may take (tests shorten it). */
  pageMs?: number;
}

/** Pixel dimensions of a JPEG, PNG, GIF, BMP or WebP image from its header; null when unknown. */
export function imageDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const jpg = jpegInfo(bytes);
  if (jpg) return { width: jpg.width, height: jpg.height };
  // PNG: 8-byte signature + IHDR chunk (width at 16..19, height at 20..23, big-endian).
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    const width = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
    const height = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  // GIF: "GIF87a" / "GIF89a", width at 6..7, height at 8..9 (little-endian).
  if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    const width = bytes[6] | (bytes[7] << 8);
    const height = bytes[8] | (bytes[9] << 8);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  // BMP: "BM", DIB header width at 18..21, signed height at 22..25 (little-endian).
  if (bytes.length >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    const width = (bytes[18] | (bytes[19] << 8) | (bytes[20] << 16) | (bytes[21] << 24)) | 0;
    const height = Math.abs((bytes[22] | (bytes[23] << 8) | (bytes[24] << 16) | (bytes[25] << 24)) | 0);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  // WebP: RIFF....WEBP followed by VP8X, VP8L or VP8 chunk.
  if (bytes.length >= 30 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    const tag = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (tag === 'VP8X') {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (tag === 'VP8L' && bytes[20] === 0x2f) {
      const bits = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)) >>> 0;
      const width = 1 + (bits & 0x3fff);
      const height = 1 + ((bits >>> 14) & 0x3fff);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (tag === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
      const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
  }
  return null;
}

/** Extracts the embedded JPEG stream for 1-based `page` from a scanned PDF (e.g. scanner output or flatbed JPEG PDFs). */
export function extractPdfPageJpeg(pdf: Uint8Array, page: number): Uint8Array | null {
  if (page < 1 || pdf.length < 32) return null;
  const latin = Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength).toString('latin1');
  const found: Uint8Array[] = [];
  const re = /\/Filter\s*(?:\[\s*)?\/DCTDecode\b[\s\S]{0,400}?stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(latin)) !== null) {
    const start = m.index + m[0].length;
    const endIdx = latin.indexOf('endstream', start);
    if (endIdx < 0) continue;
    let end = endIdx;
    while (end > start && (pdf[end - 1] === 0x0a || pdf[end - 1] === 0x0d)) end--;
    if (end - start < 4 || pdf[start] !== 0xff || pdf[start + 1] !== 0xd8) continue;
    const slice = pdf.subarray(start, end);
    if (jpegInfo(slice)) found.push(slice);
    if (found.length >= page) return found[page - 1];
  }
  return null;
}

/** Renders one PDF page (1-based) to PNG bytes using Poppler's `pdftoppm` when installed on Linux/macOS. */
async function renderPdfPagePoppler(abs: string, page: number): Promise<Uint8Array | null> {
  const dir = await fsp.mkdtemp(path.join(tmpdir(), 'ironleaf-ocr-pdf-'));
  const prefix = path.join(dir, 'page');
  try {
    await new Promise<void>((resolve, reject) => {
      execFile('pdftoppm', ['-png', '-r', '200', '-f', String(page), '-l', String(page), '-singlefile', abs, prefix], { timeout: 60_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err) => (err ? reject(err) : resolve()));
    });
    const png = await fsp.readFile(`${prefix}.png`);
    return new Uint8Array(png.buffer, png.byteOffset, png.byteLength);
  } catch {
    return null;
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

class PageTimeout extends Error {}

/** Reads finished scan pages (JPEG bytes) for their words, one page after another, in Tesseract's worker thread. */
export class ScanReader {
  private worker: Promise<TWorker> | null = null;
  private idle: NodeJS.Timeout | undefined;
  private line: Promise<unknown> = Promise.resolve();

  constructor(private readonly o: ScanReaderOptions) {}

  private start(): Promise<TWorker> {
    if (!this.worker) {
      const req = createRequire(path.join(this.o.base, 'package.json'));
      const T = req('tesseract.js') as TModule;
      const workerPath = req.resolve('tesseract.js/src/worker-script/node/index.js');
      this.worker = T.createWorker(TESSERACT_LANG, 1 /* LSTM only: the shipped data and cores */, {
        workerPath,
        langPath: path.join(this.o.base, TESSERACT_DIR),
        gzip: true,
        // Read from the app's own copy every time; never written anywhere, never fetched.
        cacheMethod: 'none',
        errorHandler: (e: unknown) => this.o.log?.(`Scan words: ${e instanceof Error ? e.message : String(e)}`),
      });
      this.worker.catch(() => {
        this.worker = null;
      });
    }
    return this.worker;
  }

  private rest(): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => void this.stop(), IDLE_MS);
    this.idle.unref?.();
  }

  /** A worker that stopped answering is let go (its thread ended) so the next page starts a fresh one. */
  private drop(): void {
    const w = this.worker;
    this.worker = null;
    void w?.then((x) => x.terminate()).catch(() => {});
  }

  /** One page's words: tried once more on a fresh worker when it takes too long (a page that never finished held
   *  every later scan behind it for good: round 5), and empty when it still can't be read. */
  private async page(p: Uint8Array): Promise<OcrRead> {
    const size = imageDimensions(p);
    const ms = this.o.pageMs ?? PAGE_MS;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const worker = await this.start();
      let timer: NodeJS.Timeout | undefined;
      try {
        const late = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new PageTimeout()), ms);
        });
        const { data } = await Promise.race([worker.recognize(Buffer.from(p), {}, { blocks: true, text: false }), late]);
        return { width: size?.width ?? 0, height: size?.height ?? 0, lines: tesseractLines(data.blocks), lang: TESSERACT_LANG };
      } catch (e) {
        if (e instanceof PageTimeout) {
          this.o.log?.(`Scan words: a page took longer than ${Math.round(ms / 1000)} s${attempt === 1 ? ', trying it once more' : ', left without words'}`);
          this.drop();
          continue;
        }
        this.o.log?.(`Scan words: a page could not be read (${e instanceof Error ? e.message : String(e)})`);
        break;
      } finally {
        clearTimeout(timer);
      }
    }
    return { width: 0, height: 0, lines: [] };
  }

  /** Each page's words (pages that can't be read come back empty). */
  read(pages: Uint8Array[]): Promise<OcrRead[]> {
    const run = this.line
      .catch(() => undefined)
      .then(async () => {
        clearTimeout(this.idle);
        const out: OcrRead[] = [];
        try {
          for (const p of pages) out.push(await this.page(p));
        } finally {
          this.rest();
        }
        return out;
      });
    this.line = run;
    return run;
  }

  async stop(): Promise<void> {
    clearTimeout(this.idle);
    const w = this.worker;
    this.worker = null;
    if (w) await (await w.catch(() => null))?.terminate().catch(() => {});
  }
}

/** A filed scan waiting for its words, as kept on disk. */
interface ScanJob {
  vault: string;
  rel: string;
  pages: number;
  tries: number;
}

/**
 * Filed scans whose words aren't kept yet (3.1 round 5): the pages exist only in the scanner's hands, so a scan cut
 * short (Ironleaf closed, the reader failed to start) was wordless for good. Each is kept in Ironleaf's own data
 * (one folder per scan: job.json and its pages) until its words are, read again on the next start of the same vault,
 * and given up after a few tries.
 */
export class ScanWordsJobs {
  constructor(private readonly dir: string) {}

  async add(vault: string, rel: string, pages: Uint8Array[]): Promise<string> {
    const id = randomUUID();
    const at = path.join(this.dir, id);
    await fsp.mkdir(at, { recursive: true });
    for (let i = 0; i < pages.length; i++) await fsp.writeFile(path.join(at, `page-${i + 1}.jpg`), pages[i]);
    const job: ScanJob = { vault, rel, pages: pages.length, tries: 0 };
    await fsp.writeFile(path.join(at, 'job.json'), JSON.stringify(job));
    return id;
  }

  /** This vault's waiting scans, each counted as one more try (a job past its tries is given up here). */
  async pending(vault: string): Promise<{ id: string; rel: string; pages: Uint8Array[] }[]> {
    const ids = await fsp.readdir(this.dir).catch(() => [] as string[]);
    const out: { id: string; rel: string; pages: Uint8Array[] }[] = [];
    for (const id of ids) {
      if (!/^[\w-]{8,64}$/.test(id)) continue;
      const at = path.join(this.dir, id);
      const job = await fsp
        .readFile(path.join(at, 'job.json'), 'utf8')
        .then((t) => JSON.parse(t) as ScanJob)
        .catch(() => null);
      if (!job || typeof job.rel !== 'string' || !Number.isInteger(job.pages) || job.pages < 1 || job.pages > 30) {
        await this.done(id);
        continue;
      }
      if (job.vault !== vault) continue;
      if ((job.tries ?? 0) >= JOB_TRIES) {
        await this.done(id);
        continue;
      }
      const pages: Uint8Array[] = [];
      for (let i = 1; i <= job.pages; i++) {
        const b = await fsp.readFile(path.join(at, `page-${i}.jpg`)).catch(() => null);
        if (b) pages.push(b);
      }
      if (pages.length !== job.pages) {
        await this.done(id);
        continue;
      }
      await fsp.writeFile(path.join(at, 'job.json'), JSON.stringify({ ...job, tries: (job.tries ?? 0) + 1 })).catch(() => {});
      out.push({ id, rel: job.rel, pages });
    }
    return out;
  }

  async done(id: string): Promise<void> {
    if (!/^[\w-]{8,64}$/.test(id)) return;
    await fsp.rm(path.join(this.dir, id), { recursive: true, force: true }).catch(() => {});
  }
}

export interface TesseractOcrOptions {
  /** The folder holding package.json, node_modules/tesseract.js and resources/models/tesseract/. */
  base: string;
  /** Optional custom PDF page rasteriser (returns PNG/JPEG bytes for 1-based page, or null). */
  renderPdfPage?: (abs: string, page: number) => Promise<Uint8Array | null>;
  log?(message: string): void;
}

/**
 * Vault-wide OcrEngine backed by the bundled Tesseract worker (ScanReader) and resources/models/tesseract/.
 * Enables background image and scanned-PDF OCR on Linux, macOS, and Windows copies without Windows.Media.Ocr.
 */
export class TesseractOcrEngine implements OcrEngine {
  constructor(
    private readonly reader: Pick<ScanReader, 'read'>,
    private readonly o: TesseractOcrOptions,
  ) {}

  private hasModel(): boolean {
    const dir = path.join(this.o.base, TESSERACT_DIR);
    return existsSync(path.join(dir, `${TESSERACT_LANG}.traineddata.gz`)) || existsSync(path.join(dir, `${TESSERACT_LANG}.traineddata`));
  }

  private hasPackage(): boolean {
    try {
      const req = createRequire(path.join(this.o.base, 'package.json'));
      req.resolve('tesseract.js');
      return true;
    } catch {
      return false;
    }
  }

  async available(): Promise<OcrAvailability> {
    if (!this.hasModel() || !this.hasPackage()) return { ok: false, reason: 'no-ocr' };
    return { ok: true };
  }

  async languages(): Promise<OcrLanguage[]> {
    return (await this.available()).ok ? [{ tag: 'en', name: 'English' }] : [];
  }

  async readImage(abs: string, _lang: string): Promise<OcrRead> {
    const st = await fsp.stat(abs);
    if (st.size > OCR_LIMITS.imageBytes) throw new Error('too-big');
    const buf = await fsp.readFile(abs);
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    if (!imageDimensions(bytes)) throw new Error('unsupported-image');
    const [read] = await this.reader.read([bytes]);
    return read ?? { width: 0, height: 0, lines: [] };
  }

  async readPdfPage(abs: string, page: number, _lang: string): Promise<OcrRead> {
    if (page < 1) throw new Error('no-such-page');
    let img = this.o.renderPdfPage ? await this.o.renderPdfPage(abs, page) : await renderPdfPagePoppler(abs, page);
    if (!img) {
      const buf = await fsp.readFile(abs);
      img = extractPdfPageJpeg(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), page);
    }
    if (!img) throw new Error('no-pdf-renderer');
    const [read] = await this.reader.read([img]);
    return read ?? { width: 0, height: 0, lines: [] };
  }
}
