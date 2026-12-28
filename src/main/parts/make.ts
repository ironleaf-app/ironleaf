// Blocks of your own, tabs, and a table you can filter: the side of it that reads and writes files.
//
// A block is a note in a Blocks folder (shared/block-note.ts). It runs in a sealed frame (shared/block-frame.ts), and only
// when its code was made on this PC, came with Ironleaf, or was let in by the person: a print of each such code is kept in
// Ironleaf's own folder, never beside the notes, so a folder that comes from somebody else can't bring its own yes.

import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { BLOCK_HOST, BLOCK_LIMITS, BLOCK_PERMISSIONS, BLOCK_POLICY, blockPage } from '../../shared/block-frame';
import { BLOCKS_FOLDER, blockHomes, blockOfPath, blockTitle, codeWords, readBlockNote, writeBlockNote, type BlockCode, type BlockFound } from '../../shared/block-note';
import { readyBlock, READY_BLOCKS } from '../../shared/blocks-ready';
import { isPrivatePath } from '../../shared/private';
import { writeFileAtomic } from '../save-guard';
import type { PartHandle, PartHost } from './host';

export const isSealed = (url: string): boolean => url.startsWith(`nv-frame://${BLOCK_HOST}`);

/** The page of a sealed frame, at an address only a frame can have. Null for any other address. */
export function sealedPage(url: string): Response | null {
  if (!isSealed(url)) return null;
  return new Response(blockPage(), {
    headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': BLOCK_POLICY, 'permissions-policy': BLOCK_PERMISSIONS, 'referrer-policy': 'no-referrer', 'x-dns-prefetch-control': 'off', 'cache-control': 'no-store' },
  });
}

const print = (code: BlockCode): string => createHash('sha256').update(codeWords(code)).digest('hex');

/** The most prints kept: the oldest go first, and are asked about again. */
const MOST = 500;

export function registerMake(handle: PartHandle, host: PartHost): void {
  const file = path.join(host.dataDir, 'blocks-allowed.json');
  type Allowed = Record<string, { name: string; at: number }>;
  let allowed: Promise<Allowed> | null = null;
  const readAllowed = (): Promise<Allowed> =>
    (allowed ??= fsp.readFile(file, 'utf8').then(
      (s) => {
        const prints = (JSON.parse(s) as { prints?: unknown }).prints;
        return Object.fromEntries(Object.entries(prints && typeof prints === 'object' ? prints : {}).filter(([k, v]) => /^[0-9a-f]{64}$/.test(k) && typeof (v as { at?: unknown }).at === 'number')) as Allowed;
      },
    ).catch(() => ({})));
  const ready = new Set(READY_BLOCKS.map(print));

  async function allow(code: BlockCode, name: string): Promise<void> {
    const id = print(code);
    if (ready.has(id)) return;
    const next = Object.entries({ ...(await readAllowed()), [id]: { name, at: Date.now() } }).sort((a, b) => b[1].at - a[1].at).slice(0, MOST);
    allowed = Promise.resolve(Object.fromEntries(next));
    await writeFileAtomic(file, JSON.stringify({ version: 1, prints: Object.fromEntries(next) }));
  }

  /** A block's note, wherever it is kept, as the window needs it. */
  async function found(rel: string, name: string): Promise<BlockFound | null> {
    const text = host.index.content(rel);
    const note = text === undefined ? null : readBlockNote(text);
    if (!note) return null;
    const { about, starts, ...code } = note;
    const mine = await readAllowed();
    const id = print(code);
    return { name, path: rel, about, starts, code, may: ready.has(id) || !!mine[id], ready: ready.has(id), known: Object.values(mine).some((x) => x.name.toLowerCase() === name.toLowerCase()) };
  }
  const fromReady = (name: string): BlockFound | null => {
    const r = readyBlock(name);
    return r && { name: r.name, path: null, about: r.about, starts: r.starts, code: { html: r.html, css: r.css, js: r.js }, may: true, ready: true, known: true };
  };
  const kept = (): string[] => host.index.allMeta().map((n) => n.path).filter((p) => blockOfPath(p) && !isPrivatePath(p));

  handle('make:find', async (rawName: unknown, rawFrom: unknown) => {
    const name = blockTitle(String(rawName ?? ''));
    if (!name || !host.root()) return name ? fromReady(name) : null;
    const homes = blockHomes(String(rawFrom ?? ''), name);
    const here = homes.find((h) => host.index.has(h));
    const any = here ? null : kept();
    const at = here ?? homes.map((h) => any!.find((p) => p.toLowerCase() === h.toLowerCase())).find(Boolean);
    return (at ? await found(at, blockOfPath(at)!) : null) ?? fromReady(name);
  });

  handle('make:all', async () => {
    const mine = (await Promise.all(kept().map((p) => found(p, blockOfPath(p)!)))).filter((b): b is BlockFound => !!b);
    const used = new Set(mine.filter((b) => b.path === `${BLOCKS_FOLDER}/${b.name}.md`).map((b) => b.name.toLowerCase()));
    return { mine: mine.sort((a, b) => a.name.localeCompare(b.name)), ready: READY_BLOCKS.filter((r) => !used.has(r.name.toLowerCase())).map((r) => fromReady(r.name)!) };
  });

  const codeOf = (raw: unknown): BlockCode => {
    const c = (raw ?? {}) as Record<string, unknown>;
    const part = (k: keyof BlockCode): string => {
      if (typeof c[k] !== 'string') throw new Error('That block has no code.');
      if (c[k].length > BLOCK_LIMITS.code) throw new Error('That block is too long.');
      return c[k];
    };
    return { html: part('html'), css: part('css'), js: part('js') };
  };
  handle('make:allow', async (raw: unknown, name: unknown) => allow(codeOf(raw), blockTitle(String(name ?? ''))));

  /** A block written on this PC, so it may run here. `rel` is the note it is in already; a new one gets a free place. */
  handle('make:save', async (rel: unknown, rawName: unknown, raw: unknown) => {
    await host.mayWrite();
    const name = blockTitle(String(rawName ?? ''));
    if (!name) throw new Error('Give the block a name first.');
    const more = (raw ?? {}) as { about?: unknown; starts?: unknown };
    const code = codeOf(raw);
    const text = (at: string) => writeBlockNote(at, { ...code, about: String(more.about ?? '').slice(0, 400), starts: String(more.starts ?? '').slice(0, 20_000) });
    const own = typeof rel === 'string' && blockOfPath(rel) && host.index.has(rel) ? rel : null;
    const at = own ?? (await host.freePath(BLOCKS_FOLDER, name));
    await allow(code, blockOfPath(at) ?? name);
    await host.write(at, text(blockOfPath(at) ?? name));
    return at;
  });

  /** One that came with Ironleaf, written to Blocks the first time it is put in a note. */
  handle('make:keep', async (rawName: unknown) => {
    const r = readyBlock(String(rawName ?? ''));
    if (!r) return null;
    const at = `${BLOCKS_FOLDER}/${r.name}.md`;
    if (!host.index.has(at)) {
      await host.mayWrite();
      await host.write(at, writeBlockNote(r.name, r));
    }
    return at;
  });
}
