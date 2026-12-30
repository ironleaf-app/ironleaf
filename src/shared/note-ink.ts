// SPDX-License-Identifier: AGPL-3.0-or-later
// Ink drawn on a note, kept beside it in "<Note> (ink).json". The note's own words are never touched: each group of
// strokes is tied to the line it was drawn on by the line's place, its words and the letters under the ink, so it finds
// them again after the words have moved (ink-tie.ts). docs/FORMAT.md says it for people.
//
// Lengths are in hundredths of the height of the line's own letters (its font size), so ink grows with the words. On a page
// laid out freely (free-page.ts), ink drawn on the bare paper is tied to the page itself, in tenths of the page's lengths.

import { isPrivatePath } from './private';

export const PEN_INKS = ['ink', 'grey', 'red', 'orange', 'green', 'blue', 'purple', 'pink'] as const;
export const MARKER_INKS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange', 'grey'] as const;

/** Marks that belong to words and are drawn from where the words stand now. */
export const WORD_MARKS = ['ring', 'underline', 'strike', 'mark', 'bracket'] as const;
export type WordMark = (typeof WORD_MARKS)[number];

/** x, y and how hard it was pressed (0 to 1). */
export type Dot = readonly [number, number, number];

export interface Stroke {
  tool: 'pen' | 'highlighter';
  ink: string;
  /** How wide the nib is. */
  wide: number;
  /** Milliseconds after the group was begun, and how long it took. */
  at: number;
  took: number;
  mark?: WordMark;
  dots: readonly Dot[];
}

/** What ink is measured from: letters of a line, the edge of the words (beside them), the line itself (ink over many), a picture, or a place on a free page. */
export type InkOn = 'words' | 'left' | 'right' | 'lines' | 'picture' | 'page';

export interface Tie {
  on: InkOn;
  /** Counted from 0. */
  line: number;
  /** How the line begins. */
  words: string;
  /** The lines with words on either side of it. */
  before: string;
  after: string;
  /** The letters of the line under the ink, as written in the file, and what they say. */
  from: number;
  to: number;
  said: string;
  /** How many lines a bracket stands beside. */
  lines: number;
}

/** Drawn while the note was being recorded: when that recording began, and how far into it the ink was begun. */
export interface Heard {
  began: number;
  second: number;
}

export interface InkGroup {
  id: string;
  tie: Tie;
  /** How wide the letters, or the picture, stood when it was drawn. */
  wide: number;
  /** When it was begun: milliseconds since 1970. */
  at: number;
  heard?: Heard;
  strokes: readonly Stroke[];
}

export interface NoteInk {
  groups: InkGroup[];
  /** Written by a later Ironleaf: shown, never written over. */
  later: boolean;
}

export const INK_VERSION = 2;
/** The tie of ink on the bare paper of a free page: to no words, so nothing done to the words moves it. */
export const ON_PAGE: Tie = { on: 'page', line: 0, words: '', before: '', after: '', from: 0, to: 0, said: '', lines: 1 };
const MOST_GROUPS = 6000;
const MOST_STROKES = 30_000;
const MOST_DOTS = 4000;
const FAR = 400_000;
export const LINE_KEPT = 120;
export const NEAR_KEPT = 60;

const INK_FILE = / \(ink\)\.json$/i;
export const isInkFile = (rel: string): boolean => INK_FILE.test(rel) && !/\.pdf \(ink\)\.json$/i.test(rel);

/** The file a note's ink is kept in; null for what isn't a note, and for a private one, which gets no copy of anything. */
export function inkFileOf(note: string): string | null {
  if (!/\.md$/i.test(note) || isPrivatePath(note)) return null;
  return note.replace(/\.md$/i, ' (ink).json');
}

let made = 0;
export const newGroupId = (): string => `g${++made}`;

const num = (v: unknown, least: number, most: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(least, v)) : or);
const word = (v: unknown, most: number): string => (typeof v === 'string' ? v.slice(0, most) : '');

function readStroke(v: unknown): Stroke | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const flat = o.points;
  if (!Array.isArray(flat)) return null;
  const dots: Dot[] = [];
  let [x, y, p] = [0, 0, 0];
  for (let i = 0; i + 2 < flat.length && dots.length < MOST_DOTS; i += 3) {
    // Each point is told from the one before it.
    x = num(x + num(flat[i], -FAR, FAR, 0), -FAR, FAR, 0);
    y = num(y + num(flat[i + 1], -FAR, FAR, 0), -FAR, FAR, 0);
    p = num(p + num(flat[i + 2], -100, 100, 0), 0, 100, 50);
    dots.push([x, y, p / 100]);
  }
  if (!dots.length) return null;
  const marker = typeof o.highlighter === 'string';
  const said = String(marker ? o.highlighter : o.pen);
  const known: readonly string[] = marker ? MARKER_INKS : PEN_INKS;
  const mark = WORD_MARKS.find((m) => m === o.mark);
  return { tool: marker ? 'highlighter' : 'pen', ink: known.includes(said) ? said : known[0], wide: num(o.wide, 1, 600, marker ? 100 : 11), at: num(o.at, 0, 1e9, 0), took: num(o.took, 0, 1e7, 0), ...(mark ? { mark } : {}), dots };
}

function readGroup(v: unknown): InkGroup | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const strokes = (Array.isArray(o.strokes) ? o.strokes : []).slice(0, MOST_STROKES).map(readStroke).filter((s): s is Stroke => s !== null);
  if (!strokes.length) return null;
  const from = Math.round(num(o.from, 0, 1e7, 0));
  const at = Date.parse(word(o.at, 40));
  const h = (o.heard && typeof o.heard === 'object' ? o.heard : {}) as Record<string, unknown>;
  const began = Date.parse(word(h.began, 40));
  return {
    id: newGroupId(),
    tie: o.on === 'page' ? ON_PAGE : {
      on: (['words', 'left', 'right', 'lines', 'picture'] as const).find((k) => k === o.on) ?? 'words',
      line: Math.round(num(o.line, 1, 1e7, 1)) - 1,
      words: word(o.words, LINE_KEPT),
      before: word(o.before, NEAR_KEPT),
      after: word(o.after, NEAR_KEPT),
      from,
      to: Math.max(from, Math.round(num(o.to, 0, 1e7, from))),
      said: word(o.said, NEAR_KEPT),
      lines: Math.round(num(o.lines, 1, 500, 1)),
    },
    wide: num(o.wide, 0, FAR, 0),
    at: Number.isFinite(at) ? at : 0,
    ...(Number.isFinite(began) ? { heard: { began, second: num(h.second, 0, 1e6, 0) } } : {}),
    strokes,
  };
}

/** Reads the file, leaving out whatever in it makes no sense. */
export function readInk(text: string): NoteInk {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { groups: [], later: false };
  }
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const groups: InkGroup[] = [];
  let strokes = 0;
  for (const one of (Array.isArray(o.groups) ? o.groups : []).slice(0, MOST_GROUPS)) {
    const group = readGroup(one);
    if (!group || (strokes += group.strokes.length) > MOST_STROKES) continue;
    groups.push(group);
  }
  return { groups, later: typeof o.version === 'number' && o.version > INK_VERSION };
}

const whole = (n: number): number => Math.round(n) || 0;

function writeStroke(s: Stroke): string {
  let was = [0, 0, 0];
  const points = s.dots.flatMap(([x, y, p]) => {
    const now = [whole(x), whole(y), whole(p * 100)];
    const by = now.map((n, i) => n - was[i]);
    was = now;
    return by;
  });
  return JSON.stringify({ [s.tool]: s.ink, wide: whole(s.wide), at: whole(s.at), took: whole(s.took), ...(s.mark ? { mark: s.mark } : {}), points });
}

/** The file's words: a group's tie on one line, then each stroke on a line of its own, so two versions compare well. */
export function writeInk(groups: readonly InkGroup[]): string {
  const said = groups.map((g) => {
    const t = g.tie;
    const head = JSON.stringify({
      ...(t.on === 'page' ? { on: t.on } : { line: t.line + 1, words: t.words, on: t.on, from: t.from, to: t.to, said: t.said, before: t.before, after: t.after, ...(t.lines > 1 ? { lines: t.lines } : {}), wide: whole(g.wide) }),
      at: new Date(g.at).toISOString(),
      ...(g.heard ? { heard: { began: new Date(g.heard.began).toISOString(), second: Math.round(g.heard.second * 10) / 10 } } : {}),
    });
    return `${head.slice(0, -1)},"strokes":[\n${g.strokes.map(writeStroke).join(',\n')}\n]}`;
  });
  // An Ironleaf from before there were free pages goes on writing the ink of every other note.
  const version = groups.some((g) => g.tie.on === 'page') ? INK_VERSION : 1;
  return `{"ironleaf":"ink","version":${version},"groups":[\n${said.join(',\n')}\n]}\n`;
}
