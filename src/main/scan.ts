// SPDX-License-Identifier: AGPL-3.0-or-later
// The document scanner's main side (3.1 wave D, 9 Dec 2026, item #6). A page photographed on the phone in "Scan a page"
// mode waits here (in Ironleaf's own data, never among the notes) until it is squared up and filed from the window;
// the window does the picture work and hands back finished JPEG pages, which go into the chosen folder as a PDF (written
// by src/shared/scan.ts, no library) or a picture. Then its words are read in the background (3.1, src/main/ocr-scan.ts)
// so the scan is found by them, and the window can copy them (scan:words).

import { randomBytes } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { cleanScanFolder, jpegInfo, jpegsToPdf, scanName } from '../shared/scan';
import { isPrivatePath } from '../shared/private';

export interface ScanDeps {
  handle(channel: string, fn: (...args: any[]) => unknown): void;
  dataDir: string;
  requireCreate(): Promise<void>;
  /** A free name for a new file in a folder of the notes. */
  freeName(folder: string, base: string, ext: string): Promise<string>;
  writeBinary(rel: string, bytes: Uint8Array): Promise<void>;
  /** Tells the window something changed (a scan arrived). */
  send(channel: string, payload: unknown): void;
  /** A scan was filed: its pages are read for their words in the background (3.1, row #6). */
  filed?(rel: string, pages: Uint8Array[]): void;
  /** What was read of a filed scan: 'reading' while it is, its text when done, 'none' when there are no words. */
  words?(rel: string): { state: 'reading' | 'done' | 'none'; text: string };
}

export interface WaitingScan {
  id: string;
  ext: string;
  words: string;
  at: number;
  size: number;
}

const PAGE_MAX = 20 * 1024 * 1024;
const PAGES_MAX = 30;
/** All the pages of one scan together (30 pages at the most each could be was 600 MB in one call; 3.1 review). */
const SCAN_MAX = 120 * 1024 * 1024;
const WAITING_MAX = 50;

export function registerScan(d: ScanDeps): { arrive(bytes: Buffer, ext: string, words: string): Promise<string> } {
  const dir = path.join(d.dataDir, 'scans');
  const listFile = path.join(dir, 'waiting.json');

  async function waiting(): Promise<WaitingScan[]> {
    const text = await fsp.readFile(listFile, 'utf8').catch(() => '[]');
    try {
      const list = JSON.parse(text) as WaitingScan[];
      return Array.isArray(list) ? list.filter((s) => /^[a-z0-9]{8,40}$/.test(s.id) && /^(jpg|png|gif|webp)$/.test(s.ext)) : [];
    } catch {
      return [];
    }
  }
  async function keepList(list: WaitingScan[]): Promise<void> {
    await fsp.mkdir(dir, { recursive: true });
    const tmp = `${listFile}.${randomBytes(6).toString('hex')}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(list), 'utf8');
    await fsp.rename(tmp, listFile);
  }
  /** The waiting list changed one change at a time (pages arriving together each read and wrote it, and some were lost;
   *  3.1 review). Pages that fall off the end go from disk too. */
  let listing: Promise<unknown> = Promise.resolve();
  function changeList<T>(fn: (list: WaitingScan[]) => { list: WaitingScan[]; out: T }): Promise<T> {
    const run = listing
      .catch(() => undefined)
      .then(async () => {
        const before = await waiting();
        const { list, out } = fn(before);
        const kept = list.slice(-WAITING_MAX);
        await keepList(kept);
        const left = new Set(kept.map((s) => s.id));
        for (const s of before.concat(list)) if (!left.has(s.id)) await fsp.rm(path.join(dir, `${s.id}.${s.ext}`), { force: true });
        return out;
      });
    listing = run;
    return run;
  }

  async function arrive(bytes: Buffer, ext: string, words: string): Promise<string> {
    const id = randomBytes(10).toString('hex');
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, `${id}.${ext}`), bytes);
    await changeList((list) => ({ list: [...list, { id, ext, words: words.slice(0, 200), at: Date.now(), size: bytes.length }], out: null }));
    d.send('scan:arrived', { id });
    return 'Page in the scanner on your PC. Square it up and file it there.';
  }

  const find = async (id: unknown) => {
    const s = (await waiting()).find((x) => x.id === id);
    if (!s) throw new Error('That scan isn’t waiting any more.');
    return s;
  };

  d.handle('scan:waiting', () => waiting());
  d.handle('scan:read', async (id: unknown) => {
    const s = await find(id);
    return new Uint8Array(await fsp.readFile(path.join(dir, `${s.id}.${s.ext}`)));
  });
  d.handle('scan:drop', async (id: unknown) => {
    const s = await find(id);
    await changeList((list) => ({ list: list.filter((x) => x.id !== s.id), out: null }));
    await fsp.rm(path.join(dir, `${s.id}.${s.ext}`), { force: true });
    return true;
  });

  d.handle('scan:words', (rel: unknown) => (typeof rel === 'string' && d.words ? d.words(rel) : { state: 'none', text: '' }));

  d.handle('scan:file', async (raw: unknown) => {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const pages = (Array.isArray(r.pages) ? r.pages : []).filter((p): p is Uint8Array => p instanceof Uint8Array);
    if (!pages.length) throw new Error('There is no page to file.');
    if (pages.length > PAGES_MAX) throw new Error(`At most ${PAGES_MAX} pages go in one scan.`);
    if (pages.some((p) => p.length > PAGE_MAX || !jpegInfo(p))) throw new Error('A page didn’t come through. Try again.');
    if (pages.reduce((n, p) => n + p.length, 0) > SCAN_MAX) throw new Error('That scan is too big to file in one go. File the pages in two parts.');
    const folder = cleanScanFolder(r.folder);
    if (folder && isPrivatePath(`${folder}/x.md`)) throw new Error('Scans can’t be filed into a locked place from here.');
    await d.requireCreate();
    const name = scanName(typeof r.name === 'string' ? r.name : '', new Date());
    const asPdf = r.format !== 'jpg' || pages.length > 1;
    const rel = await d.freeName(folder, name, asPdf ? 'pdf' : 'jpg');
    await d.writeBinary(rel, asPdf ? jpegsToPdf(pages, name) : pages[0]);
    // The phone's pictures it was made from are done with.
    const from = (Array.isArray(r.from) ? r.from : []).filter((x): x is string => typeof x === 'string');
    if (from.length) await changeList((list) => ({ list: list.filter((x) => !from.includes(x.id)), out: null }));
    d.filed?.(rel, pages);
    return { path: rel, words: `Filed as ${path.posix.basename(rel)}${folder ? ` in ${folder}` : ''}.` };
  });

  return { arrive };
}
