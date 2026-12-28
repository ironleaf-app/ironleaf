// SPDX-License-Identifier: AGPL-3.0-or-later
// Bold, slanted, struck out and highlighted, put on or taken off any words of a line (9.0). Taking bold off one word in
// the middle of a bold sentence leaves two bold parts; a mark never stands beside a space or across another mark, where
// Markdown would show it as stars. Pure: the note's editor, a table's cell and the tests share it.

import { LINE_LEAD, marksInLine, type Pair, type StyledLine } from './text-style';

export type MarkKind = 'bold' | 'italic' | 'strike' | 'highlight';
/** On, or for a highlight its colour. */
export type MarkValue = string | undefined;

const OPEN_MARK = /^<mark class="nv-([a-z]+)">$/;
/** What a pair of marks means for a kind, or undefined when it is another kind's. */
const valueOf = (kind: MarkKind, open: string): MarkValue => {
  if (kind === 'bold') return open === '**' || open === '__' ? 'on' : undefined;
  if (kind === 'italic') return open === '*' || open === '_' ? 'on' : undefined;
  if (kind === 'strike') return open === '~~' ? 'on' : undefined;
  return open === '==' ? 'yellow' : (OPEN_MARK.exec(open)?.[1] ?? (/^<mark>$/i.test(open) ? 'yellow' : undefined));
};
const marksFor = (kind: MarkKind, value: string): [string, string] =>
  kind === 'bold' ? ['**', '**'] : kind === 'italic' ? ['*', '*'] : kind === 'strike' ? ['~~', '~~'] : value === 'yellow' ? ['==', '=='] : [`<mark class="nv-${value}">`, '</mark>'];

interface Flat {
  flat: string;
  values: MarkValue[];
  at: number[];
}

/** The line without one kind of mark, and which of its characters had it. */
function without(text: string, kind: MarkKind): Flat {
  const own = marksInLine(text).pairs.filter((p) => valueOf(kind, text.slice(...p.open)) !== undefined);
  const gone = new Set<number>();
  for (const p of own) for (const [a, b] of [p.open, p.shut]) for (let i = a; i < b; i++) gone.add(i);
  let flat = '';
  const values: MarkValue[] = [];
  const at: number[] = [];
  for (let i = 0; i <= text.length; i++) {
    at.push(flat.length);
    if (i === text.length || gone.has(i)) continue;
    // The innermost pair says it.
    let value: MarkValue;
    let from = -1;
    for (const p of own) if (p.open[1] <= i && i < p.shut[0] && p.open[0] > from) [value, from] = [valueOf(kind, text.slice(...p.open)), p.open[0]];
    flat += text[i];
    values.push(value);
  }
  return { flat, values, at };
}

/** The parts of a..b a mark can stand round: not across another mark, not round a tag, not beside a space. */
function parts(flat: string, a: number, b: number, pairs: Pair[], whole: [number, number][]): [number, number][] {
  for (const w of whole) {
    if (a > w[0] && a < w[1]) a = w[0];
    if (b > w[0] && b < w[1]) b = w[1];
  }
  for (const p of pairs) {
    const [o, s] = [p.open[0] < b && p.open[1] > a, p.shut[0] < b && p.shut[1] > a];
    if (o && s && p.tag) return [...parts(flat, a, p.open[0], pairs, whole), ...parts(flat, p.open[1], p.shut[0], pairs, whole), ...parts(flat, p.shut[1], b, pairs, whole)];
    if (o && !s) return [...parts(flat, a, p.open[0], pairs, whole), ...parts(flat, p.open[1], b, pairs, whole)];
    if (s && !o) return [...parts(flat, a, p.shut[0], pairs, whole), ...parts(flat, p.shut[1], b, pairs, whole)];
  }
  // A mark opens against a word: not before a space, nor before a comma that follows a letter; and it shuts the same way.
  const letter = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  const point = (c: string) => /[\p{P}\p{S}]/u.test(c);
  const [a0, b0] = [a, b];
  while (a < b && (/\s/.test(flat[a]) || (point(flat[a]) && letter(flat[a - 1])))) a++;
  while (b > a && (/\s/.test(flat[b - 1]) || (point(flat[b - 1]) && letter(flat[b])))) b--;
  if (a >= b) return [];
  return a === a0 && b === b0 ? [[a, b]] : parts(flat, a, b, pairs, whole);
}

/** One kind of mark set on the words from..to (undefined takes it off). The words stay chosen. */
export function markLine(text: string, from: number, to: number, kind: MarkKind, value: MarkValue): StyledLine {
  const f = without(text, kind);
  const lead = LINE_LEAD.exec(f.flat)![0].length;
  const a = Math.max(f.at[from], Math.min(lead, f.flat.length));
  const b = Math.max(f.at[to], a);
  for (let i = a; i < b; i++) f.values[i] = value;
  // The space between two words that both have it has it too: one mark, not two side by side.
  for (const m of f.flat.matchAll(/\s+/g)) {
    const [x, y] = [m.index, m.index + m[0].length];
    if (x > lead && y < f.flat.length && f.values[x - 1] && f.values[x - 1] === f.values[y]) for (let i = x; i < y; i++) f.values[i] = f.values[y];
  }
  const { pairs, whole } = marksInLine(f.flat);
  const put = new Map<number, [string, string]>();
  const note = (at: number, shut: string, open: string) => {
    const had = put.get(at) ?? ['', ''];
    put.set(at, [shut + had[0], had[1] + open]);
  };
  for (let i = lead; i < f.flat.length; ) {
    let j = i + 1;
    while (j < f.flat.length && f.values[j] === f.values[i]) j++;
    const v = f.values[i];
    if (v)
      for (const [x, y] of parts(f.flat, i, j, pairs, whole)) {
        const [open, shut] = marksFor(kind, v);
        note(x, '', open);
        note(y, shut, '');
      }
    i = j;
  }
  let out = '';
  const before: number[] = [];
  const after: number[] = [];
  for (let i = 0; i <= f.flat.length; i++) {
    const [shut, open] = put.get(i) ?? ['', ''];
    before.push(out.length);
    out += shut + open;
    after.push(out.length);
    if (i < f.flat.length) out += f.flat[i];
  }
  // Chosen again without the spaces at their ends, where the marks stand.
  return { text: out, from: b > a ? after[a] : before[a], to: before[b] };
}

/** Whether all of the words from..to have a mark (and, for a highlight, which colour). At a caret, the word before it. */
export function markOver(text: string, from: number, to: number, kind: MarkKind): MarkValue {
  const f = without(text, kind);
  let [a, b] = [f.at[from], f.at[to]];
  // A caret goes on in the words it stands in: just inside a mark, or at its end.
  if (a === b) {
    const inside = marksInLine(text).pairs.find((p) => valueOf(kind, text.slice(...p.open)) !== undefined && p.open[1] <= from && from <= p.shut[0]);
    return inside ? valueOf(kind, text.slice(...inside.open)) : undefined;
  }
  while (a < b && /\s/.test(f.flat[a])) a++;
  while (b > a && /\s/.test(f.flat[b - 1])) b--;
  if (a === b) return undefined;
  const { pairs } = marksInLine(f.flat);
  const isMark = (i: number) => pairs.some((p) => (i >= p.open[0] && i < p.open[1]) || (i >= p.shut[0] && i < p.shut[1]));
  let value: MarkValue;
  for (let i = a, first = true; i < b; i++) {
    if (/\s/.test(f.flat[i]) || isMark(i)) continue;
    if (first) value = f.values[i];
    else if (f.values[i] !== value) return undefined;
    first = false;
  }
  return value;
}

/** The words from..to with no look and no mark on them; links, code and pictures stay what they are. */
export function plainWords(text: string, from: number, to: number, style: (t: string, a: number, b: number) => StyledLine): StyledLine {
  let line = style(text, from, to);
  for (const kind of ['bold', 'italic', 'strike', 'highlight'] as const) line = markLine(line.text, line.from, line.to, kind, undefined);
  return line;
}
