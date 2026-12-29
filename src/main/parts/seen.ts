// What the AI has read (src/shared/ai-seen.ts), written down as it happens and kept for this PC only.

import path from 'node:path';
import { changeProps } from '../../shared/frontmatter';
import { addSeen, cleanSeen, movedSeen, type SeenBy, type SeenLog, type SeenRow } from '../../shared/ai-seen';
import { isPrivatePath } from '../../shared/private';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

/** An answer reads many notes at once: they are written down together. */
const SOON = 400;

export function registerSeen(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const log = new KeptFile<SeenLog>(() => path.join(host.dataDir, 'ai-seen', `${host.libraryKey()}.json`), (v) => cleanSeen(v, Date.now()));
  let waiting: { s: SeenBy; at: number }[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const settle = async (): Promise<void> => {
    if (timer) clearTimeout(timer);
    timer = null;
    const mine = waiting;
    waiting = [];
    if (!mine.length) return;
    await log.change((was) => mine.reduce((l, { s, at }) => addSeen(l, s, at), was)).catch((err: unknown) => host.log(`What the AI has read: it couldn’t be written down (${err instanceof Error ? err.message : String(err)})`));
    host.send('seen:changed');
  };
  host.onSeen((s) => {
    if (!host.root()) return;
    const rels = s.rels.filter((r) => r && !isPrivatePath(r));
    if (!rels.length) return;
    waiting.push({ s: { ...s, rels }, at: Date.now() });
    timer ??= setTimeout(() => void settle(), SOON);
  });

  handle('seen:all', async (): Promise<{ since: number; rows: SeenRow[] }> => {
    await settle();
    const { since, items } = await log.read();
    const row = (p: string, i: Omit<SeenRow, 'path' | 'title' | 'never' | 'note' | 'gone'>): SeenRow => {
      const meta = index.get(p);
      const note = /\.md$/i.test(p);
      return { ...i, path: p, title: meta?.label || meta?.title || (p.split('/').pop() ?? p).replace(/\.md$/i, ''), never: host.neverAi(p), note, gone: note && !meta };
    };
    const rows = Object.entries(items).map(([p, i]) => row(p, i));
    // Those kept from every AI are on the page even when none has ever read them.
    for (const m of index.allMeta()) if (!items[m.path] && !isPrivatePath(m.path) && host.neverAi(m.path)) rows.push(row(m.path, { first: 0, times: 0, by: [] }));
    return { since, rows: rows.sort((a, b) => (b.by[0]?.at ?? 0) - (a.by[0]?.at ?? 0) || a.title.localeCompare(b.title)) };
  });
  /** What one note was read for, for the note's own page. */
  handle('seen:one', async (rel) => {
    await settle();
    return (await log.read()).items[String(rel)] ?? null;
  });
  handle('seen:never', async (rel, on) => {
    const p = String(rel);
    const text = index.content(p);
    if (!/\.md$/i.test(p) || isPrivatePath(p) || text === undefined) throw new Error('That note isn’t there any more.');
    await host.mayWrite();
    const next = changeProps(text, (doc) => (on === true ? doc.set('ai', 'never') : doc.delete('ai')));
    if (next !== text) await host.write(p, next);
  });
  handle('seen:moved', async (from, to) => {
    await settle();
    await log.change((was) => movedSeen(was, String(from), String(to)));
  });
  /** What was written down, forgotten; what is kept from the AI stays kept. */
  handle('seen:forget', async () => {
    await settle();
    await log.change(() => cleanSeen(null, Date.now()));
    host.send('seen:changed');
  });
}
