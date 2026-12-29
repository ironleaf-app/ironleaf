// SPDX-License-Identifier: AGPL-3.0-or-later
// Two notes laid side by side with only what differs showing: the lines both say fold away, a line said another way stands
// beside the other, and what only one of them says is there to look at. Works on two notes that began as one and on two that
// were never the same, whichever order they say things in. Pure; tests/meetings-more.test.mjs.

import { diffSeq } from '../note-diff';
import { bareWords } from '../plain-text';
import { factsIn, type Fact } from '../two-answers';
import { rootsOf } from '../usual';

export interface BesideLine {
  line: number;
  /** As it is written, and as it reads. */
  raw: string;
  words: string;
  head: boolean;
}
/** A run of a line's words, and whether the other one lacks it. */
export interface Bit {
  words: string;
  off: boolean;
}
export type BesideRow =
  | { kind: 'same'; lines: [BesideLine, BesideLine][] }
  | { kind: 'other'; key: string; a: BesideLine; b: BesideLine; saysA: Bit[]; saysB: Bit[]; /** Only this one value differs: the rest of each line is its own. */ value?: { a: Fact; b: Fact } }
  | { kind: 'only'; key: string; side: 'a' | 'b'; line: BesideLine; /** The line of the other note it would stand after; -1: at its top. */ after: number };
export interface Beside {
  /** The two are one note told twice, so what one lacks belongs in the other. */
  alike: boolean;
  rows: BesideRow[];
  same: number;
  other: number;
  onlyA: number;
  onlyB: number;
}

const START = /^(\s*(?:(?:[-*+]|\d+[.)])\s+(?:\[[^\]]\]\s+)?|#{1,6}\s+|(?:>\s?)+)?)([\s\S]*?)(\s*(?:\s\^[\w-]+)?\s*)$/;
const partsOf = (raw: string): { start: string; words: string; end: string } => { const m = START.exec(raw)!; return { start: m[1], words: m[2], end: m[3] }; };
const WORD = /\s+|[^\s]+/g;

/** The lines that say something, without the note's fields and its own name at the top. */
export function linesFor(text: string): BesideLine[] {
  const lines = text.split(/\r?\n/);
  let i = 0;
  if (lines[0]?.trim() === '---') { const end = lines.findIndex((l, x) => x > 0 && /^(?:---|\.\.\.)\s*$/.test(l)); if (end > 0) i = end + 1; }
  const out: BesideLine[] = [];
  let first = true;
  for (; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim() || /^\s*(?:-{3,}|\*{3,}|_{3,}|\|[\s:|-]+\||<!--.*-->)\s*$/.test(raw)) continue;
    const name = first && /^#\s/.test(raw);
    first = false;
    if (name) continue;
    const { start, words } = partsOf(raw);
    if (!words.trim()) continue;
    out.push({ line: i, raw, words: bareWords(words).replace(/^\|\s*|\s*\|$/g, '').replace(/\s*\|\s*/g, ', ').trim(), head: /^\s*#/.test(start) });
  }
  return out;
}

const keyOf = (l: BesideLine): string => `${l.head ? '#' : ''}${l.words.toLowerCase().replace(/[^\p{L}\p{N}$£€%]+/gu, ' ').trim()}`;
const rootsFor = new WeakMap<BesideLine, Set<string>>();
const roots = (l: BesideLine): Set<string> => { let r = rootsFor.get(l); if (!r) rootsFor.set(l, (r = new Set([...rootsOf(l.words), ...(l.words.match(/\d[\d,.:]*/g) ?? [])]))); return r; };
/** How much two lines have in common, from nothing to all. */
function alike(a: BesideLine, b: BesideLine): number {
  if (a.head !== b.head) return 0;
  const [x, y] = [roots(a), roots(b)];
  let both = 0;
  for (const r of x) if (y.has(r)) both++;
  return both < 2 && Math.min(x.size, y.size) > 2 ? 0 : x.size + y.size ? (2 * both) / (x.size + y.size) : 0;
}
const bits = (a: string, b: string): [Bit[], Bit[]] => {
  const [x, y]: [Bit[], Bit[]] = [[], []];
  const put = (to: Bit[], words: string, off: boolean) => { const last = to.at(-1); if (last && (last.off === off || !words.trim())) last.words += words; else to.push({ words, off }); };
  for (const [op, w] of diffSeq(a.match(WORD) ?? [], b.match(WORD) ?? [])) {
    if (op !== 'add') put(x, w, op === 'del');
    if (op !== 'del') put(y, w, op === 'add');
  }
  return [x, y];
};
const around = (words: string, said: string): Bit[] => { const at = words.toLowerCase().indexOf(said.toLowerCase()); return at < 0 ? [{ words, off: true }] : [{ words: words.slice(0, at), off: false }, { words: words.slice(at, at + said.length), off: true }, { words: words.slice(at + said.length), off: false }].filter((b) => b.words); };

const ENOUGH = 0.5;
export function beside(one: { path: string; text: string; day: string }, two: { path: string; text: string; day: string }): Beside {
  const [a, b] = [linesFor(one.text), linesFor(two.text)];
  // What both say, in step first and then wherever else it stands.
  const mate = new Map<BesideLine, BesideLine>();
  const [ka, kb] = [a.map(keyOf), b.map(keyOf)];
  let [i, j] = [0, 0];
  for (const [op] of diffSeq(ka, kb)) {
    if (op === 'same') { mate.set(a[i], b[j]); mate.set(b[j], a[i]); }
    if (op !== 'add') i++;
    if (op !== 'del') j++;
  }
  const free = new Map<string, BesideLine[]>();
  b.forEach((l, n) => { if (!mate.has(l)) free.set(kb[n], [...(free.get(kb[n]) ?? []), l]); });
  a.forEach((l, n) => { if (mate.has(l)) return; const m = free.get(ka[n])?.shift(); if (m) { mate.set(l, m); mate.set(m, l); } });
  const same = a.filter((l) => mate.has(l)).length;

  // One thing said two ways: by the fact in it first, then by its words.
  const values = new Map<BesideLine, { a: Fact; b: Fact }>();
  const put = (x: BesideLine, y: BesideLine) => { mate.set(x, y); mate.set(y, x); };
  const [fa, fb] = [factsIn(one), factsIn(two)];
  for (const f of fa) {
    const x = a.find((l) => l.line === f.line);
    const g = fb.filter((v) => v.key === f.key);
    if (!x || mate.has(x) || g.length !== 1 || g[0].is === f.is || fa.filter((v) => v.key === f.key).length !== 1) continue;
    const y = b.find((l) => l.line === g[0].line);
    if (!y || mate.has(y)) continue;
    put(x, y);
    if (alike(x, y) < 0.6) values.set(x, { a: f, b: g[0] });
  }
  const pairs = a.flatMap((x) => (mate.has(x) ? [] : b.flatMap((y) => { if (mate.has(y)) return []; const score = alike(x, y); return score >= ENOUGH ? [{ x, y, score }] : []; })));
  for (const { x, y } of pairs.sort((p, q) => q.score - p.score || p.x.line - q.x.line || p.y.line - q.y.line)) if (!mate.has(x) && !mate.has(y)) put(x, y);

  const least = Math.min(a.length, b.length);
  const told = least > 0 && a.filter((l) => mate.has(l) && !values.has(l)).length >= Math.max(2, least * 0.4);
  const rows: BesideRow[] = [];
  const known = new Set(a.flatMap((l, n) => (mate.has(l) && keyOf(mate.get(l)!) === ka[n] ? [l] : [])));
  // In the order of the first note, each line only the second has after the one it stands after there.
  const afterIn = (list: readonly BesideLine[], at: number): BesideLine | null => { for (let n = at - 1; n >= 0; n--) if (mate.has(list[n])) return list[n]; return null; };
  const onlyB = new Map<BesideLine | null, BesideLine[]>();
  b.forEach((l, n) => { if (mate.has(l)) return; const at = afterIn(b, n); const key = at && mate.get(at)!; onlyB.set(key, [...(onlyB.get(key) ?? []), l]); });
  const key = (side: string, l: BesideLine) => `${side}${l.line}:${l.words.slice(0, 60)}`;
  const theirs = (at: BesideLine | null) => { for (const l of onlyB.get(at) ?? []) rows.push({ kind: 'only', key: key('b', l), side: 'b', line: l, after: at ? at.line : -1 }); };
  theirs(null);
  a.forEach((l, n) => {
    const m = mate.get(l);
    if (!m) { const at = afterIn(a, n); rows.push({ kind: 'only', key: key('a', l), side: 'a', line: l, after: at ? mate.get(at)!.line : -1 }); return; }
    if (known.has(l)) {
      const last = rows.at(-1);
      if (last?.kind === 'same') last.lines.push([l, m]);
      else rows.push({ kind: 'same', lines: [[l, m]] });
    } else {
      const value = values.get(l);
      const [saysA, saysB] = value ? [around(l.words, value.a.said), around(m.words, value.b.said)] : bits(l.words, m.words);
      rows.push({ kind: 'other', key: `${key('a', l)}|${key('b', m)}`, a: l, b: m, saysA, saysB, ...(value && { value }) });
    }
    theirs(l);
  });
  return { alike: told, rows, same, other: rows.filter((r) => r.kind === 'other').length, onlyA: rows.filter((r) => r.kind === 'only' && r.side === 'a').length, onlyB: rows.filter((r) => r.kind === 'only' && r.side === 'b').length };
}

/** A note's text with one line of it changed or put in, only while the line it goes by still stands. Null: it has changed. */
function swap(text: string, line: number, raw: string | null, change: (was: string) => string | [string, string]): string | null {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const at = raw === null ? line : lines[line] === raw ? line : lines.indexOf(raw);
  if (at < 0 || (raw !== null && raw !== lines[at])) return null;
  const next = change(lines[at]);
  lines.splice(at, 1, ...(typeof next === 'string' ? [next] : next));
  return lines.join(eol);
}
/** "This one": the other note says it so too. Its list mark, its tick and its place stay its own. */
export function thisOne(row: Extract<BesideRow, { kind: 'other' }>, side: 'a' | 'b', other: string): string | null {
  const [from, to] = side === 'a' ? [row.a, row.b] : [row.b, row.a];
  if (row.value) {
    const [is, was] = side === 'a' ? [row.value.a, row.value.b] : [row.value.b, row.value.a];
    return swap(other, to.line, to.raw, (raw) => raw.slice(0, was.from) + is.said + raw.slice(was.to));
  }
  const p = partsOf(to.raw);
  return swap(other, to.line, to.raw, () => `${p.start}${partsOf(from.raw).words}${p.end}`);
}
/** A line only one of them has, put in the other after the one it follows. `stands`: that line there, as it is written. */
export function putIn(row: Extract<BesideRow, { kind: 'only' }>, other: string, stands: string | null): string | null {
  const add = row.line.raw.replace(/\s\^[\w-]+\s*$/, '');
  if (stands !== null) return swap(other, row.after, stands, (raw) => [raw, add]);
  const lines = other.split(/\r?\n/);
  let at = 0;
  if (lines[0]?.trim() === '---') { const end = lines.findIndex((l, x) => x > 0 && /^(?:---|\.\.\.)\s*$/.test(l)); if (end > 0) at = end + 1; }
  while (at < lines.length && !lines[at].trim()) at++;
  if (/^#\s/.test(lines[at] ?? '')) at++;
  lines.splice(at, 0, '', add, ...(lines[at]?.trim() ? [''] : []));
  return lines.join(other.includes('\r\n') ? '\r\n' : '\n');
}
/** What a line of the other note is like, for `putIn`. */
export const lineAt = (text: string, line: number): string | null => (line < 0 ? null : (text.split(/\r?\n/)[line] ?? null));
