// What the AI's lines in the notes stand on. What an AI was given and what it answered are held in memory for a while;
// when a line it wrote turns up in a note, the lines of yours it stands on are found then and kept, as marks only, in
// Ironleaf's own folder on this PC. Private notes never come here.

import path from 'node:path';
import { lineMark } from '../../shared/line-source';
import { linesOf, type LineStory } from '../../shared/line-story';
import { plainLine } from '../../shared/line-said';
import { footnotesOf, saidLines, standsOn, type Standing, type Stood } from '../../shared/stood';
import type { VaultIndex } from '../indexer';
import type { PartHost } from './host';
import { KeptFile } from './kept-file';

/** Answers held, and the characters of what they were given. */
const ANSWERS = 60;
const ROOM = 4_000_000;
/** Lines remembered for one library. */
const KEPT = 6000;

interface Answer {
  at: number;
  /** The folder of notes that was open. */
  root: string | null;
  of?: string;
  /** What it was asked and shown, and the app's own rules for it. */
  given: { words: string }[];
  rules: { words: string }[];
  size: number;
  said: Map<string, string>;
}
interface Remembered extends Stood {
  path: string;
}
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const isKept = (v: unknown): v is Remembered => obj(v) && typeof v.path === 'string' && typeof v.line === 'string' && typeof v.at === 'number' && Array.isArray(v.on) && v.on.every((o) => obj(o) && typeof o.path === 'string' && typeof o.line === 'string');

/** The longest run of a line with no marks of its own in it: what to look for in the notes. */
const needle = (words: string): string => words.replace(/^\s*(?:[-*+>|]|\d{1,5}[:.)|]|\[.\]|#+|\s)+/, '').split(/\[\[|\]\]|\*\*|__|==|~~|`|\||\[\^|\]\(/).map((x) => x.trim()).toSorted((a, b) => b.length - a.length)[0] ?? '';

export class StoodOn {
  private answers: Answer[] = [];
  private kept: KeptFile<Remembered[]>;

  constructor(private readonly host: Pick<PartHost, 'index' | 'dataDir' | 'libraryKey' | 'log' | 'root'>) {
    this.kept = new KeptFile(() => path.join(host.dataDir, 'story', host.libraryKey(), 'stood.json'), (v) => (Array.isArray(v) ? v.filter(isKept) : []));
  }

  /** One question and its answer. The steps of one conversation are one answer, given all of what went before. */
  answered(q: { rules: string; given: readonly string[]; said: string; of?: string }, at = Date.now()): void {
    const had = q.of ? this.answers.find((a) => a.of === q.of) : undefined;
    const said = saidLines(q.said);
    if (!said.size && !had) return;
    const cut = (text: string) => text.split(/\r?\n/).filter((l) => l.trim().length > 7).map((words) => ({ words }));
    const given = q.given.flatMap(cut);
    // A line it was given and only said over again is not its own.
    if (said.size) for (const g of given) said.delete(lineMark(g.words.replace(/^\s*\d{1,5}\s*[:.)|]\s*/, '')));
    const next: Answer = { at, root: this.host.root(), ...(q.of && { of: q.of }), size: q.given.reduce((n, g) => n + g.length, q.rules.length), given, rules: cut(q.rules), said: new Map([...(had?.said ?? []), ...said]) };
    this.answers = [next, ...this.answers.filter((a) => a !== had)].slice(0, ANSWERS);
    let left = ROOM;
    this.answers = this.answers.filter((a, i) => (left -= a.size) > 0 || i === 0);
  }

  /** A note was written: what is new in it that an AI said. */
  written(rel: string, was: string | undefined, now: string): void {
    if (!this.answers.length || was === now) return;
    const root = this.host.root();
    const before = new Set(linesOf(was ?? '').map(lineMark));
    const fresh = linesOf(now).flatMap((words) => {
      const mark = lineMark(words);
      if (!mark || before.has(mark)) return [];
      const a = this.answers.find((x) => x.root === root && x.said.has(mark));
      return a ? [{ words, mark, a }] : [];
    });
    if (!fresh.length) return;
    // The note has to be saved first: what its lines stand on can take a moment longer.
    setImmediate(() => {
      const on = fresh.map(({ words, mark, a }) => this.look(rel, words, mark, a, was ?? '', now));
      void this.kept.change((list) => [...list.filter((k) => k.path.toLowerCase() !== rel.toLowerCase() || !on.some((o) => o.line === k.line)), ...on].slice(-KEPT)).catch(() => this.host.log('What an AI’s lines stand on couldn’t be kept.'));
    });
  }

  private look(rel: string, words: string, mark: string, a: Answer, was: string, now: string): Remembered {
    const out: Remembered = { path: rel, line: mark, at: a.at, on: [] };
    // It may have been given a line of this note after a few words of its own: "Make it plainer: …".
    const gone = was.split(/\r?\n/).map(needle).filter((n) => n.length > 11 && !now.includes(n));
    for (const { words: from } of standsOn(words, a.given)) {
      const here = this.whereIs(from, rel, now);
      if (here) out.on.push(here);
      else if (gone.some((n) => from.includes(n)) || (needle(from).length > 7 && was.includes(needle(from)))) out.own = true;
      else out.given = true;
    }
    if (!out.on.length && !out.own && !out.given) for (const { words: from } of standsOn(words, a.rules)) { const here = this.whereIs(from, rel, now); if (here) out.on.push(here); }
    return out;
  }

  /** The note a line it was given is in. */
  private whereIs(words: string, rel: string, now: string): { path: string; line: string } | null {
    const want = needle(words);
    if (want.length < 8) return null;
    const { index } = this.host;
    for (const p of [rel, ...index.allMeta().map((m) => m.path).filter((x) => x !== rel && !index.isExcluded(x)).sort()]) {
      const text = p === rel ? now : (index.content(p) ?? '');
      const at = text.indexOf(want);
      if (at < 0) continue;
      const line = lineMark(text.slice(text.lastIndexOf('\n', at) + 1, text.indexOf('\n', at) < 0 ? undefined : text.indexOf('\n', at)));
      if (line) return { path: p, line };
    }
    return null;
  }

  /** The lines of a note an AI wrote, by mark. */
  async in(rel: string): Promise<Map<string, Remembered>> {
    const lower = rel.toLowerCase();
    return new Map((await this.kept.read()).filter((k) => k.path.toLowerCase() === lower).map((k) => [k.line, k]));
  }

  /** What a line stands on, looked up as the notes are now; with nothing kept of it, the lines that say the same. */
  async of(rel: string, wordings: readonly string[]): Promise<Standing> {
    const kept = await this.in(rel);
    const { index } = this.host;
    const of = wordings.findIndex((w) => kept.has(lineMark(w)));
    const it = of < 0 ? undefined : kept.get(lineMark(wordings[of]));
    // What its own footnotes point at comes first: they are on the page for anybody to follow.
    const on = this.cited(rel, wordings[Math.max(0, of)] ?? '');
    if (!it) return on.length ? { of: 0, on, changed: [] } : { of: 0, on: nearest(index, rel, wordings[0] ?? ''), changed: [], found: true };
    const out: Standing = { of, on, changed: [], ...(it.given && { given: true }), ...(it.own && { own: true }) };
    for (const o of it.on) {
      const lines = index.isExcluded(o.path) ? undefined : index.content(o.path)?.split(/\r?\n/);
      if (!lines) continue;
      const line = lines.findIndex((l) => lineMark(l) === o.line);
      const title = titleOf(index, o.path);
      if (line < 0) out.changed.push({ path: o.path, title });
      else if (!on.some((c) => c.path === o.path && c.line === line)) out.on.push({ path: o.path, title, line, words: lines[line] });
    }
    return out;
  }

  /** The lines its footnotes link to. */
  private cited(rel: string, words: string): Standing['on'] {
    const { index } = this.host;
    return footnotesOf(words, index.content(rel) ?? '').flatMap(({ target, quote }) => {
      const p = index.resolve(target, rel);
      const lines = p && /\.md$/i.test(p) && !index.isExcluded(p) ? index.content(p)?.split(/\r?\n/) : undefined;
      const want = quote.slice(0, 60);
      const line = lines && want ? lines.findIndex((l) => plainLine(l).includes(want)) : -1;
      return p && lines && line >= 0 ? [{ path: p, title: titleOf(index, p), line, words: lines[line] }] : [];
    }).slice(0, 4);
  }

  async renamed(from: string, to: string): Promise<void> {
    const lower = from.toLowerCase();
    const move = (p: string) => (p.toLowerCase() === lower ? to : p);
    const list = await this.kept.read();
    if (!list.some((k) => k.path.toLowerCase() === lower || k.on.some((o) => o.path.toLowerCase() === lower))) return;
    await this.kept.change((l) => l.map((k) => ({ ...k, path: move(k.path), on: k.on.map((o) => ({ ...o, path: move(o.path) })) })));
  }
}

const titleOf = (index: VaultIndex, p: string): string => { const m = index.get(p); return m ? m.label || m.title : p.replace(/^.*\//, '').replace(/\.md$/i, ''); };

/** Lines of other notes that say what a line says. */
function nearest(index: VaultIndex, rel: string, words: string): Standing['on'] {
  const notes = [...new Set(index.retrieve(words, 24, 60_000).map((c) => c.path))].filter((p) => p !== rel);
  const lines = notes.flatMap((p) => (index.content(p) ?? '').split(/\r?\n/).map((l, line) => ({ path: p, title: titleOf(index, p), line, words: l })));
  return standsOn(words, lines);
}

/** The stories with the AI's words said to be its own, though it was a person who put them in. */
export function creditAi(of: readonly (LineStory | null)[], lines: readonly string[], ai: ReadonlyMap<string, Stood>): (LineStory | null)[] {
  if (!ai.size) return [...of];
  const its = (words: string) => ai.has(lineMark(words));
  return of.map((s, i) => {
    if (!s) return s;
    const yours = (by: LineStory['by']) => !by || by === 'you';
    const after = s.changes.map((_, n) => s.changes.slice(n + 1).find((x) => x.kind === 'words')?.was ?? lines[i]);
    return {
      ...s,
      // Known to be the AI's, it has a writer and a day even when no copy goes back to before it.
      ...(yours(s.by) && its(s.first) ? { by: 'assistant' as const, ...(s.before ? { before: false, since: ai.get(lineMark(s.first))!.at } : {}) } : {}),
      changes: s.changes.map((c, n) => (c.kind === 'words' && yours(c.by) && its(after[n]) ? { ...c, by: 'assistant' as const } : c)),
    };
  });
}
