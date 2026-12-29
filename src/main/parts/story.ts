// Where a line came from, and Rewind: the side of it that reads and writes files.

import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import type { NoteTold, PasteSeen, PutBack, Undone } from '../../shared/story-told';
import type { Library } from '../../shared/rewind';
import { isPrivatePath } from '../../shared/private';
import type { VaultIndex } from '../indexer';
import { projectOfNote } from '../one-task';
import type { PartHandle, PartHost } from './host';
import { CopyIndex, type NowNote } from './story-copies';
import { LineStories, Pastes } from './story-lines';
import { creditAi, StoodOn } from './stood';
import { linesOf } from '../../shared/line-story';

/** The clipboard's own forms for the page something was copied on: Windows', and Chromium's on each system. */
const PAGE_FORMS = ['chromium/x-source-url', 'org.chromium.source-url', 'Chromium internal source URL'];
const HTML_FORM = 'HTML Format';
/** Several notes put back can be undone for this many goes. */
const UNDOS = 20;

/** Where Recovery keeps a note's copies (src/main/recovery.ts). */
const folderOf = (rel: string) => createHash('sha1').update(rel.toLowerCase()).digest('hex').slice(0, 24);

function theNotes(index: VaultIndex): NowNote[] {
  return index
    .allMeta()
    .filter((m) => !isPrivatePath(m.path) && !index.isExcluded(m.path))
    .map((m) => {
      const of = projectOfNote(index, m.path);
      return { path: m.path, title: m.label || m.title, mtime: m.mtime, ...(m.born && { born: m.born }), ...(of && { of }), text: () => index.content(m.path) };
    });
}

async function readClipboard(): Promise<{ html: string; page: string }> {
  const { clipboard } = await import('electron');
  const [item] = await clipboard.read().catch(() => []);
  // Asked for by name whether it is listed or not: a system lists its own forms in its own way.
  const read = (type: string): Promise<string> => item.getType(type).then((b) => (b instanceof Blob ? b.text() : ''), () => '');
  if (!item) return { html: '', page: '' };
  const own = (form: string) => read(`electron application/osclipboard;format="${form}"`);
  const html = (await own(HTML_FORM)) || (await read('text/html'));
  let page = '';
  for (const form of PAGE_FORMS) page ||= (await read(form)) || (await own(form));
  return { html: html.slice(0, 8000), page };
}

export function registerStory(handle: PartHandle, host: PartHost): void {
  let open: { key: string; copies?: CopyIndex; pastes: Pastes; lines: LineStories } | null = null;
  const stood = new StoodOn(host);
  host.hearAi((q) => stood.answered(q));
  host.index.changed = (rel, was, now) => stood.written(rel, was, now);
  const undos = new Map<string, { path: string; was: string | null; now: string }[]>();

  /** What is kept for the notes that are open; begun the first time it is needed. */
  const library = () => {
    if (!host.root()) return null;
    const key = host.libraryKey();
    if (open?.key !== key) {
      void open?.copies?.close();
      const dir = path.join(host.dataDir, 'story', key);
      open = {
        key,
        pastes: new Pastes(path.join(dir, 'pastes.json')),
        lines: new LineStories(host.recovery),
      };
    }
    return open;
  };
  /** The index of every copy, for Rewind: a line's story doesn't need it, so it is begun by Rewind or by a new name. */
  const indexed = (it: NonNullable<typeof open>): CopyIndex =>
    (it.copies ??= new CopyIndex(path.join(host.dataDir, 'recovery', it.key), path.join(host.dataDir, 'story', it.key, 'copies.json'), () => host.send('story:changed')));
  const note = (rel: unknown): string => {
    const p = typeof rel === 'string' ? rel.replace(/\\/g, '/') : '';
    if (!p || isPrivatePath(p) || p.split('/').includes('..')) throw new Error('There is no story kept for that note.');
    return p;
  };
  const readThen = (rel: string, at: unknown): Promise<string> =>
    host.recovery.read(rel, String(at)).catch(() => {
      throw new Error('That copy isn’t kept any more.');
    });

  host.recovery.onKept = (rel) => open?.copies?.kept(folderOf(rel));
  host.recovery.onRenamed = (from, to) => {
    const it = library();
    if (!it) return;
    indexed(it).renamed(from, folderOf(from), folderOf(to));
    it.lines.forget(from);
    it.lines.forget(to);
    void it.pastes.renamed(from, to);
    void stood.renamed(from, to);
  };

  handle('story:note', async (rel, text): Promise<NoteTold> => {
    const p = note(rel);
    const it = library();
    const disk = host.index.content(p);
    if (!it || typeof text !== 'string') return { oldest: null, copies: 0, changed: null, of: [], pasted: [] };
    const told = await it.lines.of(p, text, disk === undefined ? null : { text: disk, at: host.index.get(p)?.mtime ?? 0 });
    return { ...told, of: creditAi(told.of, linesOf(text), await stood.in(p)), pasted: await it.pastes.in(p) };
  });

  handle('story:stands', (rel, wordings) => stood.of(note(rel), (Array.isArray(wordings) ? wordings : []).map(String).slice(0, 80)));

  handle('story:pasted', async (rel, seen) => {
    const p = note(rel);
    const s = seen as PasteSeen | undefined;
    if (!Array.isArray(s?.lines)) return;
    await library()?.pastes.add(p, { lines: s.lines.map(String), ...(typeof s.note === 'string' && !isPrivatePath(s.note) && { note: s.note }) }, s.note ? { html: '', page: '' } : await readClipboard());
  });

  handle('story:library', async (): Promise<Library | null> => {
    const it = library();
    if (!it) return null;
    const copies = indexed(it);
    await copies.opened;
    // Most are in before anybody could read that they are being read.
    await Promise.race([copies.ready(), new Promise((r) => setTimeout(r, 300))]);
    const { minutes, days } = host.recovery.keeps();
    const notes = theNotes(host.index);
    await copies.findGone(notes);
    return copies.library(notes, { days, minutes });
  });

  handle('story:read', (rel, at) => readThen(note(rel), at));

  handle('story:put-back', async (items): Promise<PutBack> => {
    await host.mayWrite();
    const done: { path: string; was: string | null; now: string }[] = [];
    const failed: PutBack['failed'] = [];
    for (const i of (Array.isArray(items) ? items : []) as { path: unknown; at: unknown }[]) {
      try {
        const p = note(i.path);
        const text = await readThen(p, i.at);
        const was = host.index.content(p) ?? null;
        if (was === text) continue;
        await host.write(p, text, 'restored');
        done.push({ path: p, was, now: text });
      } catch (e) {
        failed.push({ path: String(i.path), why: e instanceof Error ? e.message : String(e) });
      }
    }
    if (!done.length) return { id: null, done: [], failed };
    const id = randomUUID();
    undos.set(id, done);
    while (undos.size > UNDOS) undos.delete(undos.keys().next().value!);
    return { id, done: done.map((d) => d.path), failed };
  });

  handle('story:undo', async (id): Promise<Undone> => {
    const out: Undone = { made: [], kept: [] };
    const list = undos.get(String(id)) ?? [];
    undos.delete(String(id));
    for (const { path: p, was, now } of list) {
      if (host.index.content(p) !== now) out.kept.push(p);
      else if (was === null) out.made.push(p);
      else await host.write(p, was, 'restored');
    }
    return out;
  });

  handle('story:copy-out', async (rel, at, name): Promise<string> => {
    const p = note(rel);
    const text = await readThen(p, at);
    const folder = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
    const to = await host.freePath(folder, String(name).slice(0, 180));
    // A second page that says it is the project would be a second project.
    await host.write(to, text.replace(/^(---\r?\n(?:(?!---)[^\n]*\n)*?)type:[ \t]*["']?(?:\[\[)?project(?:\]\])?["']?[ \t]*\r?\n/i, '$1'), 'you');
    return to;
  });
}
