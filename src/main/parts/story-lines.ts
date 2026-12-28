// The stories of a note's lines, read from its copies (src/shared/line-story.ts), and where pasted words were copied.
// A paste is remembered in Ironleaf's own folder on this PC, never in the note: the address or note it came from, and
// marks its lines can be known again by. Private notes never come here.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { clipboardAddress, pastedBy, type Pasted } from '../../shared/line-source';
import { noStories, tell, type Stories } from '../../shared/line-story';
import type { NoteTold, PasteSeen } from '../../shared/story-told';
import { cleanAuthor } from '../../shared/versions';
import type { Recovery } from '../recovery';
import { writeFileAtomic } from '../save-guard';
import { readInLots } from './story-copies';

interface Remembered extends Pasted {
  path: string;
}
/** Pastes remembered for one library, and lines of one paste. */
const PASTES = 4000;
const LINES = 3000;
/** Notes whose stories are kept ready. */
const READY = 20;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const isPaste = (v: unknown): v is Remembered => obj(v) && typeof v.at === 'number' && typeof v.path === 'string' && Array.isArray(v.lines) && v.lines.every((l) => typeof l === 'string');

/** What a clipboard says it was copied from, short of an address. */
export function clipboardKind(html: string): string | undefined {
  const head = html.slice(0, 4000);
  if (/office:excel|ProgId content=["']?Excel/i.test(head)) return 'a spreadsheet';
  if (/office:word|ProgId content=["']?Word/i.test(head)) return 'a Word document';
  return undefined;
}

/** Pastes and where they were copied, kept in one small file. */
export class Pastes {
  private kept: Promise<Remembered[]>;
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {
    this.kept = fsp
      .readFile(file, 'utf8')
      .then((s) => (JSON.parse(s) as unknown[]).filter(isPaste))
      .catch(() => []);
  }

  async in(rel: string): Promise<Pasted[]> {
    const lower = rel.toLowerCase();
    return (await this.kept).filter((p) => p.path.toLowerCase() === lower).map(({ path: _, ...p }) => p);
  }

  async add(rel: string, seen: PasteSeen, clip: { html: string; page: string }, at = Date.now()): Promise<void> {
    const lines = seen.lines.filter((l) => /^[0-9a-z]{4,20}$/.test(l)).slice(0, LINES);
    if (!lines.length) return;
    const list = await this.kept;
    const note = seen.note && seen.note.toLowerCase() !== rel.toLowerCase() ? seen.note : undefined;
    // Copied out of a note of yours they had been pasted into: they are still from the page.
    const first = note ? pastedBy(await this.in(note)).get(lines[0]) : undefined;
    const url = note ? first?.url : clipboardAddress(clip);
    const from = !url && !note ? clipboardKind(clip.html) : undefined;
    list.push({ at, path: rel, lines, ...(url && { url }), ...(note && { note }), ...(from && { from }) });
    if (list.length > PASTES) list.splice(0, list.length - PASTES);
    this.save(list);
  }

  async renamed(from: string, to: string): Promise<void> {
    const list = await this.kept;
    const lower = from.toLowerCase();
    let any = false;
    for (const p of list) {
      if (p.path.toLowerCase() === lower) (p.path = to), (any = true);
      if (p.note?.toLowerCase() === lower) (p.note = to), (any = true);
    }
    if (any) this.save(list);
  }

  private save(list: readonly Remembered[]): void {
    this.writing = this.writing
      .then(async () => {
        await fsp.mkdir(path.dirname(this.file), { recursive: true });
        await writeFileAtomic(this.file, JSON.stringify(list));
      })
      .catch(() => undefined);
  }
  written(): Promise<void> {
    return this.writing;
  }
}

/** The stories of notes' lines, each new copy taken in once. */
export class LineStories {
  private ready = new Map<string, { upTo: number; stories: Stories }>();

  constructor(private readonly recovery: Pick<Recovery, 'versions' | 'read' | 'last' | 'madeWith'>) {}

  forget(rel: string): void {
    this.ready.delete(rel.toLowerCase());
  }

  /** The stories of a note as it stands in the window. `disk` is what its file says and when that was saved. */
  async of(rel: string, text: string, disk: { text: string; at: number } | null, now = Date.now()): Promise<Omit<NoteTold, 'pasted'>> {
    const key = rel.toLowerCase();
    const copies = (await this.recovery.versions(rel)).toReversed();
    let had = this.ready.get(key);
    const next = copies.filter((c) => c.time > (had?.upTo ?? 0));
    // Copies that came from somewhere else, older than what was read: from the start again.
    if (had && copies.length - next.length > had.stories.copies) had = undefined;
    let stories = had?.stories ?? noStories();
    let upTo = had?.upTo ?? 0;
    const made = stories.oldest === null ? await this.recovery.madeWith(rel) : undefined;
    await readInLots(had ? next : copies, (c) => this.recovery.read(rel, c.id).catch(() => null), (c, words) => {
      const by = cleanAuthor(c.by);
      stories = tell(stories, { at: c.time, ...(by && { by }), text: words, begins: c.id === made });
      upTo = c.time;
    });
    this.ready.delete(key);
    this.ready.set(key, { upTo, stories });
    while (this.ready.size > READY) this.ready.delete(this.ready.keys().next().value!);

    const { oldest, copies: count } = stories;
    // What was saved since the last copy, and whose it was; then what is on the page and not saved yet.
    const last = this.recovery.last(rel);
    if (disk && (stories.oldest === null || disk.text !== stories.lines.join('\n'))) stories = tell(stories, { at: Math.max(disk.at, stories.last.at), ...(last?.text === disk.text && last.by && { by: last.by }), text: disk.text });
    if (text !== disk?.text) stories = tell(stories, { at: now, by: 'you', text });
    return { oldest, copies: count, changed: disk?.at ?? null, of: stories.of };
  }
}
