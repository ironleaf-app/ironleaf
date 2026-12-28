// The story of every line of a note: when it was first there, what it said before, and who changed it, read from the
// copies Earlier versions keeps (src/main/recovery.ts). Copies are taken in one at a time, oldest first, so a new copy
// costs only itself and the answer is kept. A line that moved is the same line; one that was reworded is followed while
// it still reads alike; one cut in two, or made of two, keeps the day of the words in it and nothing is made up.
// Pure: no files, no window.

import { taskWords } from './day-story';
import type { VersionAuthor } from './versions';

export type ChangeKind = 'words' | 'tick' | 'untick' | 'split' | 'join';

/** One change to a line: what it said until then. */
export interface LineChange {
  at: number;
  by?: VersionAuthor;
  was: string;
  kind: ChangeKind;
}

export interface LineStory {
  /** The copy it was first in. */
  since: number;
  by?: VersionAuthor;
  /** It was in the oldest copy already, so it is at least that old and nobody can say who wrote it. */
  before?: boolean;
  /** What it said to begin with. */
  first: string;
  /** Oldest first. */
  changes: LineChange[];
}

export interface Stories {
  /** The oldest copy taken in (null: none yet), and how many. */
  oldest: number | null;
  copies: number;
  last: { at: number; by?: VersionAuthor };
  lines: string[];
  /** The story of each line; null for an empty one. */
  of: (LineStory | null)[];
  /** Lines that went, by their words: one that comes back goes on with its story. */
  gone: Map<string, LineStory>;
}

/** The most changes kept for one line, and lines kept that went. */
const CHANGES = 60;
const GONE = 1000;
/** A line still being written: the same person adding to it within this long hasn't changed it. */
const WRITING = 20 * 60_000;
/** Pairs compared for one copy, at most. */
const PAIRS = 6000;
/** Alike enough to be the same line where it stood, and anywhere in the note. */
const HERE = 0.4;
const FAR = 0.72;

const MARK = /^[\s>]*(?:(?:[-*+]|\d{1,9}[.)])\s+)?(?:\[.\]\s+)?(?:#{1,6}\s+)?/;
const BOX = /^[\s>]*(?:[-*+]|\d{1,9}[.)])\s+\[(.)\]\s/;

/** The lines of a note, however its lines end. */
export const linesOf = (text: string): string[] => {
  const lines = text.split('\n');
  return text.includes('\r') ? lines.map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l)) : lines;
};

/** A line without the mark it opens with, a footnote's number, and what a tick adds. */
export const bareLine = (line: string): string => {
  const words = line.replace(MARK, '');
  const rest = words.includes('[^') ? words.replace(/\[\^[\w-]{1,20}\](?!:)/g, '') : words;
  return BOX.test(line) ? taskWords(rest) : rest.trim();
};
const boxOf = (line: string): string | null => BOX.exec(line)?.[1] ?? null;
const ticked = (mark: string | null) => mark === 'x' || mark === 'X';

interface Read {
  /** Its letters and digits run together: what two lines have in common whatever stands round them. */
  run: string;
  words: Map<string, number>;
  n: number;
  /** What stands before its colon: "Counter and joinery" of "Counter and joinery: $18,400". */
  label?: string;
}
const reads = new Map<string, Read>();
function read(line: string): Read {
  const had = reads.get(line);
  if (had) return had;
  const low = bareLine(line).toLowerCase();
  const said = low.match(/[\p{L}\p{N}]+/gu) ?? [];
  const words = new Map<string, number>();
  for (const w of said) words.set(w, (words.get(w) ?? 0) + 1);
  const label = /^([^:]{4,60}):\s/.exec(low)?.[1];
  const r: Read = { run: said.join(''), words, n: said.length, ...(label && { label }) };
  if (reads.size > 4000) reads.clear();
  reads.set(line, r);
  return r;
}

/** How much of the smaller of two lines is in the other, and how alike they are, 0 to 1. */
function alike(a: Read, b: Read): { like: number; within: number } {
  if (!a.n || !b.n) return { like: 0, within: 0 };
  let same = 0;
  const [few, many] = a.words.size <= b.words.size ? [a.words, b.words] : [b.words, a.words];
  for (const [w, n] of few) same += Math.min(n, many.get(w) ?? 0);
  let like = (2 * same) / (a.n + b.n);
  // A word or two says little by whole words: a letter put right is the same line.
  if (Math.min(a.n, b.n) <= 3 && a.run.length < 80 && b.run.length < 80) like = Math.max(like, pairsAlike(a.run, b.run) * 0.9);
  return { like, within: same / Math.min(a.n, b.n) };
}
function pairsAlike(a: string, b: string): number {
  if (a.length < 3 || b.length < 3) return a === b ? 1 : 0;
  const has = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) has.set(a.slice(i, i + 2), (has.get(a.slice(i, i + 2)) ?? 0) + 1);
  let same = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const n = has.get(b.slice(i, i + 2)) ?? 0;
    if (n) (same++, has.set(b.slice(i, i + 2), n - 1));
  }
  return (2 * same) / (a.length + b.length - 2);
}

export const noStories = (): Stories => ({ oldest: null, copies: 0, last: { at: 0 }, lines: [], of: [], gone: new Map() });

const isEmpty = (line: string) => !line.trim();
const numbers = (line: string): string[] => bareLine(line).match(/\d+/g) ?? [];
/** The same line with more of it written: what it said is still its start, a slip of the keys put right aside, and no
 *  figure in it has gone. */
function goneOn(was: string, now: string): boolean {
  const [a, b] = [read(was).run, read(now).run];
  const has = numbers(now);
  return b.startsWith(a.slice(0, Math.max(Math.ceil(a.length / 2), a.length - 12))) && numbers(was).every((n) => has.some((m) => m.startsWith(n)));
}
const by = (who: VersionAuthor | undefined) => (who ? { by: who } : {});

/** A line that now says something else, its story carried on. */
function carried(s: LineStory, was: string, now: string, at: number, who: VersionAuthor | undefined, kind?: ChangeKind): LineStory {
  const [from, to] = [boxOf(was), boxOf(now)];
  const words = read(was).run !== read(now).run;
  const what: ChangeKind | null = kind ?? (words ? 'words' : ticked(from) !== ticked(to) ? (ticked(to) ? 'tick' : 'untick') : null);
  if (!what) return s;
  const last = s.changes.at(-1);
  const writer = last ? last.by : s.by;
  const when = last ? last.at : s.since;
  // Still being written by whoever began it: more of the same line, not a change to it.
  const writing = what === 'words' && !!writer && writer === who && at - when < WRITING && (last ? last.kind === 'words' : !s.before);
  if (writing && goneOn(was, now)) return last ? s : { ...s, first: now };
  return { ...s, changes: [...s.changes, { at, ...by(who), was, kind: what }].slice(-CHANGES) };
}

export interface Copy {
  at: number;
  by?: VersionAuthor;
  text: string;
  /** The note was made with this copy, so whoever made it wrote what is in it. */
  begins?: boolean;
}

/** The stories with one more copy taken in. */
export function tell(was: Stories, copy: Copy): Stories {
  const now = linesOf(copy.text);
  const { at } = copy;
  const who = copy.by;
  const start = was.oldest === null;
  const fresh = (line: string): LineStory | null => (isEmpty(line) ? null : (was.gone.get(line) ?? { since: at, ...by(who), ...(start && !copy.begins ? { before: true } : {}), first: line, changes: [] }));
  const next: Stories = { oldest: was.oldest ?? at, copies: was.copies + 1, last: { at, ...by(who) }, lines: now, of: [], gone: was.gone };
  if (start) return { ...next, of: now.map(fresh) };

  const A = was.lines;
  const B = now;
  const of = new Array<LineStory | null>(B.length).fill(null);
  let top = 0;
  while (top < A.length && top < B.length && A[top] === B[top]) of[top] = was.of[top++];
  let endA = A.length;
  let endB = B.length;
  while (endA > top && endB > top && A[endA - 1] === B[endB - 1]) of[--endB] = was.of[--endA];
  if (top === endA && top === endB) return { ...next, of };

  // Where each line of now was: the same words first, wherever they stand, then the same words under other marks.
  const from = new Int32Array(B.length).fill(-1);
  const used = new Uint8Array(A.length);
  const match = (key: (line: string) => string) => {
    const places = new Map<string, number[]>();
    for (let i = top; i < endA; i++) {
      const k = used[i] || isEmpty(A[i]) ? '' : key(A[i]);
      if (k) places.get(k)?.push(i) ?? places.set(k, [i]);
    }
    let after = top;
    for (let j = top; j < endB; j++) {
      if (from[j] >= 0 || isEmpty(B[j])) continue;
      const list = places.get(key(B[j]));
      if (!list?.length) continue;
      // Of several the same, the next one on from the last found.
      const n = Math.max(0, list.findIndex((i) => i >= after));
      const [i] = list.splice(n, 1);
      from[j] = i;
      used[i] = 1;
      after = i;
    }
  };
  match((l) => l);
  if (B.some((l, j) => j >= top && j < endB && from[j] < 0 && !isEmpty(l))) match((l) => read(l).run);

  const kinds = new Map<number, { kind: ChangeKind; was: string; story: LineStory }>();
  let leftA: number[] = [];
  for (let i = top; i < endA; i++) if (!used[i] && !isEmpty(A[i])) leftA.push(i);
  let leftB: number[] = [];
  for (let j = top; j < endB; j++) if (from[j] < 0 && !isEmpty(B[j])) leftB.push(j);

  if (leftA.length && leftB.length) {
    cut(A, B, leftA, leftB, was.of, kinds, used);
    leftB = leftB.filter((j) => !kinds.has(j));
    leftA = leftA.filter((i) => !used[i]);
    reword(A, B, leftA, leftB, from, used, top, endA, endB);
    // What is left over of a line that was cut in two and changed as well: its words were there before.
    for (const j of leftB) {
      if (from[j] >= 0 || read(B[j]).n < 4) continue;
      const near = [j - 1, j + 1].map((k) => (k >= 0 && k < B.length ? from[k] : -1)).find((i) => i >= 0 && read(A[i]).n > read(B[j]).n && alike(read(A[i]), read(B[j])).within >= 0.85);
      const story = near === undefined ? null : was.of[near];
      if (near !== undefined && story) kinds.set(j, { kind: 'split', was: A[near], story });
    }
  }

  for (let j = top; j < endB; j++) {
    const k = kinds.get(j);
    const s = from[j] >= 0 ? was.of[from[j]] : null;
    of[j] = k ? carried(k.story, k.was, B[j], at, who, k.kind) : s ? carried(s, A[from[j]], B[j], at, who) : fresh(B[j]);
  }
  let gone = was.gone;
  for (let i = top; i < endA; i++) {
    const s = was.of[i];
    if (used[i] || !s || read(A[i]).n < 2) continue;
    if (gone === was.gone) gone = new Map(gone);
    gone.delete(A[i]);
    gone.set(A[i], s);
  }
  while (gone.size > GONE) gone.delete(gone.keys().next().value!);
  return { ...next, of, gone };
}

/** One line made two, and two made one: the same letters in the same order, only the break between them moved. */
function cut(A: string[], B: string[], leftA: readonly number[], leftB: readonly number[], of: Stories['of'], kinds: Map<number, { kind: ChangeKind; was: string; story: LineStory }>, used: Uint8Array): void {
  if (leftA.length * leftB.length > PAIRS) return;
  /** The run of `list` starting at n whose letters together are exactly `whole`; its length, or 0. */
  const run = (lines: string[], list: readonly number[], n: number, whole: string): number => {
    let at = 0;
    for (let k = n; k < list.length && (k === n || list[k] - list[k - 1] <= 2); k++) {
      const part = read(lines[list[k]]).run;
      if (!whole.startsWith(part, at)) return 0;
      at += part.length;
      if (at === whole.length) return k - n + 1;
    }
    return 0;
  };
  for (const i of leftA) {
    const story = of[i];
    const whole = read(A[i]).run;
    if (!story || whole.length < 6) continue;
    for (let n = 0; n < leftB.length; n++) {
      const many = kinds.has(leftB[n]) ? 0 : run(B, leftB, n, whole);
      if (many < 2) continue;
      for (let k = n; k < n + many; k++) kinds.set(leftB[k], { kind: 'split', was: A[i], story });
      used[i] = 1;
      break;
    }
  }
  for (const j of leftB) {
    const whole = read(B[j]).run;
    if (kinds.has(j) || whole.length < 6) continue;
    for (let n = 0; n < leftA.length; n++) {
      const many = used[leftA[n]] ? 0 : run(A, leftA, n, whole);
      if (many < 2) continue;
      const parts = leftA.slice(n, n + many);
      // It goes on as the longer of the two; the slip says it was more than one line.
      const main = parts.filter((i) => of[i]).toSorted((a, b) => read(A[b]).run.length - read(A[a]).run.length)[0];
      const story = main === undefined ? null : of[main];
      if (!story) continue;
      kinds.set(j, { kind: 'join', was: parts.map((i) => A[i]).join('\n'), story });
      for (const i of parts) used[i] = 1;
      break;
    }
  }
}

/** Whether only one line begins with that label. Two lines both said by "Sam:" are no more alike for that. */
const only = (lines: string[], label: string): boolean => {
  let n = 0;
  for (const l of lines) if (l.includes(':') && read(l).label === label && ++n > 1) return false;
  return true;
};

/** Lines whose words changed, found by likeness: easily where they stood, and only when much alike anywhere else. */
function reword(A: string[], B: string[], leftA: readonly number[], leftB: readonly number[], from: Int32Array, used: Uint8Array, top: number, endA: number, endB: number): void {
  if (!leftA.length || !leftB.length) return;
  // The stretch each new line stands in: between the nearest lines round it that were there before.
  const lo = new Int32Array(B.length);
  const hi = new Int32Array(B.length);
  let edge = top - 1;
  for (let j = top; j < endB; j++) (lo[j] = edge, from[j] >= 0 && (edge = from[j]));
  edge = endA;
  for (let j = endB - 1; j >= top; j--) (hi[j] = edge, from[j] >= 0 && (edge = from[j]));
  const pairs: { i: number; j: number; score: number }[] = [];
  const many = leftA.length * leftB.length > PAIRS;
  for (const j of leftB) {
    for (const i of leftA) {
      const here = i > lo[j] && i < hi[j];
      if (many && !here) continue;
      const [a, b] = [read(A[i]), read(B[j])];
      const { like, within } = alike(a, b);
      // More written on the end of it, or its end taken off.
      const more = here && Math.min(a.run.length, b.run.length) > 3 && ((within >= 0.8 && b.run.startsWith(a.run.slice(0, 12))) || b.run.startsWith(a.run) || a.run.startsWith(b.run)) ? 0.5 : 0;
      const label = here && like < 0.5 && a.label && a.label === b.label && only(A, a.label) && only(B, a.label) ? 0.5 : 0;
      const score = Math.max(like, more, label);
      if (score >= (here ? HERE : FAR) && (here || Math.min(a.n, b.n) >= 4)) pairs.push({ i, j, score: here ? score + 0.2 : score });
    }
    if (pairs.length > PAIRS) break;
  }
  pairs.sort((x, y) => y.score - x.score || Math.abs(x.i - x.j) - Math.abs(y.i - y.j));
  for (const { i, j } of pairs) {
    if (used[i] || from[j] >= 0) continue;
    from[j] = i;
    used[i] = 1;
  }
}

/** Every copy taken in, oldest first, then the note as it stands. */
export function storiesOf(copies: readonly Copy[], from: Stories = noStories()): Stories {
  let s = from;
  for (const c of copies) s = tell(s, c);
  return s;
}

/** Everything a line said, the oldest first and what it says now last. */
export const wordings = (s: LineStory, now: string): string[] => [...s.changes.filter((c) => c.kind === 'words').map((c) => c.was), now];
