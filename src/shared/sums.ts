// Working numbers in a note (10.0). A number in a sentence has a name in a comment straight after it, which no Markdown
// reader shows, and an answer has the sum it comes from:
//   The van is $18,500<!-- van -->, the fit-out $4,200<!-- fit-out 2000..8000 -->, so we need $22,700<!-- = van + fit-out -->.
// The words in the file are always the last answer, so the note reads right anywhere. docs/FORMAT.md says it for people.
// Pure: a note's words in, its numbers, answers and changes out. Tests: tests/sums.test.mjs.

import { inUnit, namesIn, readSum, roundTo, Trouble, unitOf, unitWords, usesAbove, work, type Amount, type Node } from './expression';
import { maskCode } from './markdown';
import { dressOf, readNumber, sayAnswer, sayNumber, type Dress } from './number-look';
import { amountOf } from './table-edit';
import { barsOf, splitRow } from './table-row';

export interface Mark {
  /** Where the number stands in the note, and where its comment ends. */
  from: number;
  to: number;
  end: number;
  line: number;
  /** Its comment's words, spaces evened out. */
  note: string;
  /** The number as it is written, and what it is. */
  written: string;
  a: Amount;
  dress: Dress;
  name?: string;
  min?: number;
  max?: number;
  /** For an answer: its sum, as written. */
  sum?: string;
  /** The sum read, or why it can't be. */
  tree?: Node;
  wrong?: string;
  /** For a sum of the numbers above it in a table: each amount there, or the working number it is. */
  above?: (Amount | { mark: number })[];
}
export interface Sheet {
  path: string;
  marks: Mark[];
}
/** One working number, in one note. */
export interface Ref {
  path: string;
  i: number;
}

// ── What a comment says ──

const NAME = /^\p{L}[\p{L}\p{N}_'’]*(?:[-&]\p{L}[\p{L}\p{N}_'’]*)*(?: (?:\p{L}[\p{L}\p{N}_'’]*(?:[-&]\p{L}[\p{L}\p{N}_'’]*)*|\d{1,6}))*$/u;
/** Words other marks use, and words a sum already reads as something else. */
const TAKEN = /^(?:columns?|end columns?|table|of|x|per|and|to|above|today|tomorrow|now)$/i;
const RANGE = /^(.*\S)\s+(-?[\d,]*\.?\d+)\s*\.\.\s*(-?[\d,]*\.?\d+)$/;
export const MOST_NAME = 40;

const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');
/** The inside of a comment with its spaces evened out: how a drawn number says which one it is. */
export const tidyNote = tidy;
export const keyOf = (name: string): string => tidy(name).toLowerCase().replace(/’/g, "'");

/** Whether a number can be called this. */
export function isName(words: string): boolean {
  const s = tidy(words);
  if (!s || s.length > MOST_NAME || s.split(' ').length > 6 || TAKEN.test(s) || !NAME.test(s)) return false;
  try {
    const n = readSum(s);
    return n.k === 'name' && keyOf(n.name) === keyOf(s);
  } catch {
    return false;
  }
}

export type Said = Pick<Mark, 'name' | 'min' | 'max' | 'sum'>;
/** What the inside of a comment says of the number before it; null when it is some other remark. */
export function readNote(inner: string): Said | null {
  const s = tidy(inner);
  if (!s || s.length > 300) return null;
  // The first = that isn't part of <= or >=.
  const at = s.search(/(?<![<>!])=/);
  if (at >= 0) {
    const name = s.slice(0, at).trim();
    const sum = s.slice(at + 1).trim();
    return sum && (!name || isName(name)) ? { ...(name ? { name } : {}), sum } : null;
  }
  const m = RANGE.exec(s);
  if (m) {
    const [min, max] = [m[2], m[3]].map((n) => Number(n.replace(/,/g, '')));
    return isName(m[1]) && min < max ? { name: m[1], min, max } : null;
  }
  return isName(s) ? { name: s } : null;
}
/** And back: the comment as the file holds it. */
export const noteWords = (s: Said): string => [s.name, s.sum !== undefined ? `= ${s.sum}` : s.min !== undefined && s.max !== undefined ? `${s.min}..${s.max}` : ''].filter(Boolean).join(' ');
export const writeNote = (s: Said): string => `<!-- ${noteWords(s)} -->`;

// ── A note's working numbers ──

/** Marks that may shut between a number and its comment: **$22,700**<!-- … --> */
const SHUTS = /(?:\*{1,3}|_{1,3}|==|~~|<\/(?:span|u|mark)>)+$/;
const ENDS_IN_NUMBER = /(?:[-−]\s?)?(?:(?:[A-Z]{1,3})?[$£€¥]\s?)?(?:\d[\d,]*(?:\.\d+)?|\.\d+)(?:\s?%|bn|[kKmM])?$/;

/** The number that ends exactly here, and where it starts; null when what ends here isn't one. */
export function numberBefore(line: string, at: number): { from: number; to: number } | null {
  const near = line.slice(Math.max(0, at - 80), at);
  const base = at - near.length;
  const shut = SHUTS.exec(near)?.[0].length ?? 0;
  const said = near.slice(0, near.length - shut);
  const m = ENDS_IN_NUMBER.exec(said.slice(-40));
  if (!m) return null;
  let from = said.length - m[0].length;
  let words = m[0];
  const before = () => said[from - 1] ?? (base + from > 0 ? 'a' : '');
  // The minus of a range or a date (5-10, 2026-12-10) isn't a number's own.
  if (/^[-−]/.test(words) && /[\p{L}\p{N})]/u.test(before())) return null;
  if (/^[-−]\s/.test(words)) {
    const own = /^[-−]\s/.exec(words)![0].length;
    from += own;
    words = words.slice(own);
  }
  if (/[\p{L}\p{N}.,/:]/u.test(before()) && !(/[.,:]/.test(before()) && !/\d/.test(said[from - 2] ?? ''))) return null;
  return readNumber(words) ? { from: base + from, to: base + said.length } : null;
}

const FOLLOWS = /^(?:\*{1,3}|_{1,3}|==|~~|<\/(?:span|u|mark)>)*\s?(\p{L}[\p{L}²]{0,8})(?![\p{L}\p{N}])/u;

/** Every working number in a note, in order. Code and the note's details are left alone. */
export function readSheet(text: string, path = ''): Sheet {
  const marks: Mark[] = [];
  let mask: string | null = null;
  let line = 0;
  let counted = 0;
  let end = -1;
  for (let at = text.indexOf('<!--'); at >= 0; at = text.indexOf('<!--', at + 4)) {
    if (end < at + 4) end = text.indexOf('-->', at + 4);
    if (end < 0) break;
    if (end - at > 320) continue;
    const inner = text.slice(at + 4, end);
    if (inner.includes('\n')) continue;
    const said = readNote(inner);
    if (!said) continue;
    const start = text.lastIndexOf('\n', at - 1) + 1;
    const near = Math.max(start, at - 80);
    const num = numberBefore(text.slice(near, at), at - near);
    if (!num) continue;
    mask ??= maskCode(text);
    if (mask[at] !== '<') continue;
    for (; counted < at; counted++) if (text.charCodeAt(counted) === 10) line++;
    const [from, to] = [near + num.from, near + num.to];
    const { a, dress } = readNumber(text.slice(from, to))!;
    const after = FOLLOWS.exec(text.slice(end + 3, end + 24));
    const unit = !a.money && !a.pct && after ? unitOf(after[1]) : undefined;
    const mark: Mark = { from, to, end: end + 3, line, note: tidy(inner), written: text.slice(from, to), a: unit ? { ...a, unit } : a, dress, ...said };
    if (said.sum !== undefined)
      try {
        mark.tree = readSum(said.sum);
      } catch (e) {
        mark.wrong = e instanceof Trouble ? e.message : 'This sum can’t be read.';
      }
    marks.push(mark);
  }
  if (marks.some((m) => m.tree && usesAbove(m.tree))) placeAbove(text, marks);
  return { path, marks };
}

/** Whether a note may have any: a quick look, for a library of thousands. */
export const mayWork = (text: string): boolean => /\d[^\n]{0,24}<!--/.test(text) && readSheet(text).marks.length > 0;

/** The amounts over a cell in its table. Another sum of what is above it isn't counted twice. */
function amountsAbove(text: string, at: number, marks: readonly Mark[]): (Amount | { mark: number })[] {
  let start = text.lastIndexOf('\n', at - 1) + 1;
  const stop = text.indexOf('\n', at);
  const row = text.slice(start, stop < 0 ? text.length : stop);
  const lead = (l: string) => (barsOf(l)[0] === /^\s*/.exec(l)![0].length ? 1 : 0);
  // No table a person made has a row this long.
  if (!row.includes('|') || row.length > 5000) return [];
  const col = barsOf(row).filter((b) => b < at - start).length - lead(row);
  const out: (Amount | { mark: number })[] = [];
  while (start > 0) {
    const end = start - 1;
    start = text.lastIndexOf('\n', end - 1) + 1;
    const line = text.slice(start, end).replace(/\r$/, '');
    if (!line.includes('|')) return [];
    const cells = splitRow(line);
    // The rule under the headings: everything over the cell has been read.
    if (cells.every((c) => /^:?-+:?$/.test(c))) return out.reverse();
    const bars = barsOf(line);
    const cuts = lead(line) ? bars : [-1, ...bars];
    const [a, b] = [start + (cuts[col] ?? line.length) + 1, start + (cuts[col + 1] ?? line.length)];
    const i = marks.findIndex((m) => m.from >= a && m.end <= b);
    if (i >= 0) {
      if (!(marks[i].tree && usesAbove(marks[i].tree!))) out.push({ mark: i });
      continue;
    }
    const n = amountOf(cells[col] ?? '');
    if (!n) continue;
    const [money, tail] = [n.before.trim(), n.after.trim()];
    const unit = tail && tail !== '%' ? unitOf(tail) : undefined;
    out.push({ v: tail === '%' ? n.n / 100 : n.n, places: n.places, ...(money ? { money } : {}), ...(tail === '%' ? { pct: true as const } : {}), ...(unit ? { unit } : {}) });
  }
  return [];
}
function placeAbove(text: string, marks: Mark[]): void {
  for (const m of marks) if (m.tree && usesAbove(m.tree)) m.above = amountsAbove(text, m.from, marks);
}

// ── Working them out ──

export interface Answer {
  value: number;
  /** The number as it should now be written. */
  text: string;
  trouble?: string;
}
export type Find = (target: string, from: string) => string | null;
const refKey = (r: Ref) => `${r.path}\n${r.i}`;
export const sameRef = (a: Ref | null | undefined, b: Ref | null | undefined): boolean => !!a && !!b && a.path === b.path && a.i === b.i;

/** Notes' working numbers together, each able to stand on the others. */
export class Book {
  private readonly named = new Map<string, Map<string, number[]>>();
  private over = new Map<string, number>();
  private done = new Map<string, Amount | Trouble>();
  private readonly trail: Ref[] = [];
  private usedBy: Map<string, Ref[]> | null = null;

  constructor(readonly sheets: ReadonlyMap<string, Sheet>, private readonly find: Find = () => null) {
    for (const [path, s] of sheets) {
      const names = new Map<string, number[]>();
      s.marks.forEach((m, i) => m.name && names.set(keyOf(m.name), [...(names.get(keyOf(m.name)) ?? []), i]));
      this.named.set(path, names);
    }
  }
  mark(r: Ref): Mark | undefined {
    return this.sheets.get(r.path)?.marks[r.i];
  }
  /** Numbers as they would be: everything that stands on them follows. */
  suppose(values: ReadonlyMap<Ref, number> | readonly (readonly [Ref, number])[]): void {
    this.over = new Map([...values].map(([r, v]) => [refKey(r), v]));
    this.done.clear();
  }

  /** The number a name means in a note; throws Trouble, in words, when there isn't one. */
  private meant(name: string, note: string | undefined, from: string): Ref {
    const path = note === undefined ? from : this.find(note, from);
    if (path === null) throw new Trouble(`There is no note called “${note}”.`);
    const all = this.named.get(path)?.get(keyOf(name)) ?? [];
    if (!all.length) throw new Trouble(note === undefined ? `Nothing in this note is called “${name}”.` : `Nothing in “${note}” is called “${name}”.`);
    if (all.length > 1) throw new Trouble(`${all.length} numbers ${note === undefined ? 'here' : `in “${note}”`} are called “${name}”. Give each its own name.`);
    return { path, i: all[0] };
  }
  /** What a working number is worth. Throws Trouble. */
  amount(r: Ref): Amount {
    const key = refKey(r);
    const had = this.done.get(key);
    if (had) {
      if (had instanceof Trouble) throw had;
      return had;
    }
    const m = this.mark(r);
    if (!m) throw new Trouble('That number has gone.');
    const own = this.over.get(key);
    if (own !== undefined) return this.keep(key, { ...m.a, v: own });
    if (m.sum === undefined) return this.keep(key, m.a);
    const loop = this.trail.findIndex((t) => sameRef(t, r));
    if (loop >= 0) throw new Trouble(`This goes round in a circle: ${[...this.trail.slice(loop), r].map((t) => this.mark(t)?.name ?? 'this answer').join(', then ')}.`);
    if (this.trail.length > 200) throw new Trouble('Too many sums stand on one another here.');
    this.trail.push(r);
    try {
      if (!m.tree) throw new Trouble(m.wrong ?? 'This sum can’t be read.');
      const a = work(m.tree, {
        name: (name, note) => this.amount(this.meant(name, note, r.path)),
        above: () => (m.above ?? []).map((x) => ('mark' in x ? this.amount({ path: r.path, i: x.mark }) : x)),
      });
      if (a.day) throw new Trouble('The answer is a day, and only a number can keep itself up to date.');
      return this.keep(key, a);
    } catch (e) {
      if (!(e instanceof Trouble)) throw e;
      this.done.set(key, e);
      throw e;
    } finally {
      this.trail.pop();
    }
  }
  private keep(key: string, a: Amount): Amount {
    this.done.set(key, a);
    return a;
  }

  /** What stands at a mark now: the answer in its own clothes, or the trouble with it and the words left as they were. */
  answer(r: Ref): Answer {
    const m = this.mark(r)!;
    try {
      if (m.name && (this.named.get(r.path)?.get(keyOf(m.name))?.length ?? 0) > 1) this.meant(m.name, undefined, r.path);
      const a = this.amount(r);
      if (m.sum === undefined) return { value: a.v, text: a === m.a ? m.written : sayNumber(a.v, m.dress) };
      return { value: a.v, text: sayAnswer(inUnit(a, m.a.unit), m.dress) };
    } catch (e) {
      if (!(e instanceof Trouble)) throw e;
      return { value: m.a.v, text: m.written, trouble: e.message };
    }
  }
  /** The numbers a sum is made of, one step down. Names that can't be found are left out. */
  under(r: Ref): Ref[] {
    const m = this.mark(r);
    if (!m?.tree) return [];
    const out: Ref[] = [];
    const add = (x: Ref) => out.some((o) => sameRef(o, x)) || out.push(x);
    for (const n of namesIn(m.tree))
      try {
        add(this.meant(n.name, n.note, r.path));
      } catch {
        // Said at the answer itself.
      }
    for (const x of m.above ?? []) if ('mark' in x) add({ path: r.path, i: x.mark });
    return out;
  }
  /** The numbers a person wrote that an answer stands on in the end. */
  roots(r: Ref): Ref[] {
    const seen = new Set<string>();
    const out: Ref[] = [];
    const go = (x: Ref) => {
      if (seen.has(refKey(x))) return;
      seen.add(refKey(x));
      const m = this.mark(x);
      if (m && m.sum === undefined) out.push(x);
      else this.under(x).forEach(go);
    };
    this.under(r).forEach(go);
    return out;
  }
  /** The answers that use a number, one step up. */
  users(r: Ref): Ref[] {
    if (!this.usedBy) {
      this.usedBy = new Map();
      for (const [path, s] of this.sheets)
        s.marks.forEach((m, i) => {
          if (m.tree) for (const u of this.under({ path, i })) this.usedBy!.set(refKey(u), [...(this.usedBy!.get(refKey(u)) ?? []), { path, i }]);
        });
    }
    return this.usedBy.get(refKey(r)) ?? [];
  }
  /** Every answer that moves when these do. */
  reached(from: readonly Ref[]): Ref[] {
    const seen = new Set(from.map(refKey));
    const out: Ref[] = [];
    const go = (r: Ref) => {
      for (const u of this.users(r)) {
        if (seen.has(refKey(u))) continue;
        seen.add(refKey(u));
        out.push(u);
        go(u);
      }
    };
    from.forEach(go);
    return out;
  }

  /** What one number would have to be for an answer to come to `want`. */
  give(answer: Ref, want: number, by: Ref): { value: number; text: string } | { no: string } {
    const m = this.mark(by)!;
    const before = this.over;
    const at = (x: number): number => {
      this.suppose([[by, x]]);
      try {
        return this.amount(answer).v;
      } catch {
        return NaN;
      }
    };
    try {
      const least = m.min ?? -Infinity;
      const most = m.max ?? Infinity;
      const goal = this.mark(answer)!;
      const close = (x: number) => sayNumber(at(x), goal.dress) === sayNumber(want, goal.dress) || Math.abs(at(x) - want) <= 1e-9 * Math.max(1, Math.abs(want));
      const x = root((v) => at(v) - want, m.a.v, least, most);
      if (x === null) {
        if (Number.isFinite(least) && Number.isFinite(most)) {
          const [a, b] = [at(least), at(most)];
          if (a === b) return { no: 'It makes no difference to this answer.' };
          const [end, got] = (want > Math.max(a, b)) === (b > a) ? [most, b] : [least, a];
          return { no: `Even at ${sayNumber(end, m.dress)} it comes to ${sayNumber(got, goal.dress)}.` };
        }
        const moved = at(m.a.v + Math.max(1, Math.abs(m.a.v) / 2));
        return { no: Math.abs(moved - at(m.a.v)) < 1e-12 ? 'It makes no difference to this answer.' : 'No number here gets there.' };
      }
      // As round a number as gets there.
      const unitOfDress = { '': 0, '%': 2, k: -3, K: -3, m: -6, M: -6, bn: -9 }[m.dress.tail];
      for (let p = m.dress.places; p <= Math.max(m.dress.places, 2) + (m.dress.tail === '%' ? 1 : 0); p++) {
        const v = Math.min(most, Math.max(least, roundTo(x, p + unitOfDress)));
        if (close(v)) return { value: v, text: sayNumber(v, m.dress, p) };
      }
      const v = roundTo(x, Math.max(m.dress.places, 2) + unitOfDress);
      return { value: v, text: sayNumber(v, m.dress, Math.max(m.dress.places, 2)) };
    } finally {
      this.over = before;
      this.done.clear();
    }
  }
}

/** Where a smooth-enough line crosses zero, starting from where it stands now; null when it never does in the room given. */
function root(f: (x: number) => number, x0: number, least: number, most: number): number | null {
  const near = (y: number, size: number) => Math.abs(y) <= 1e-10 * Math.max(1, size);
  const y0 = f(x0);
  if (y0 === 0) return x0;
  const inside = (x: number) => Math.min(most, Math.max(least, x));
  // A straight line is found in one step.
  const h = Math.max(1, Math.abs(x0)) * 1e-3;
  const y1 = f(inside(x0 + h));
  const dx = inside(x0 + h) - x0 || h;
  if (Number.isFinite(y1) && y1 !== y0) {
    const x = x0 - (y0 * dx) / (y1 - y0);
    if (x >= least && x <= most && near(f(x), Math.abs(y0))) return x;
  }
  // Otherwise look further and further out each way for the two sides of zero, then close in.
  const far = Math.max(1, Math.abs(x0));
  let prev: [number, number][] = [[x0, y0], [x0, y0]];
  for (let k = -6; k <= 14; k++) {
    const next: [number, number][] = [];
    for (const way of [0, 1]) {
      const x = inside(x0 + (way ? 1 : -1) * far * 2 ** k);
      const y = f(x);
      const [a, ya] = prev[way];
      if (Number.isFinite(y) && Number.isFinite(ya) && (y === 0 || y > 0 !== ya > 0)) {
        let [lo, ylo, hi] = [a, ya, x];
        for (let n = 0; n < 200; n++) {
          const mid = (lo + hi) / 2;
          const ym = f(mid);
          if (ym === 0 || mid === lo || mid === hi) return Math.abs(f(mid)) <= Math.abs(f(hi)) ? mid : hi;
          if (ym > 0 === ylo > 0) (lo = mid), (ylo = ym);
          else hi = mid;
        }
        return hi;
      }
      next.push([x, y]);
    }
    prev = next;
  }
  return null;
}

// ── Changing them ──

export interface Edit {
  from: number;
  to: number;
  insert: string;
}
/** A number as it stands or is to stand: its letters, and the inside of its comment when that changes too. */
export interface NumberText {
  text: string;
  note?: string;
}
const opens = (text: string, m: Mark) => text.lastIndexOf('<!--', m.end - 3);
/** Whether a number is still as it was seen. */
export const standsAs = (m: Mark | undefined, was: NumberText): boolean => m?.written === was.text && (was.note === undefined || m.note === was.note);
/** What a note's words become when these of its numbers are written anew. */
export function numberEdits(text: string, s: Sheet, to: ReadonlyMap<number, NumberText>): Edit[] {
  const out: Edit[] = [];
  for (const [i, t] of to) {
    const m = s.marks[i];
    if (!m) continue;
    if (t.text !== m.written) out.push({ from: m.from, to: m.to, insert: t.text });
    if (t.note !== undefined && t.note !== m.note) out.push({ from: opens(text, m), to: m.end, insert: `<!-- ${t.note} -->` });
  }
  return out.sort((a, b) => a.from - b.from);
}
export function withEdits(text: string, edits: readonly Edit[]): string {
  let out = '';
  let at = 0;
  for (const e of edits) {
    out += text.slice(at, e.from) + e.insert;
    at = e.to;
  }
  return out + text.slice(at);
}

/** After a person has typed in a note: the answers that stand on what they changed, brought up to date. */
export function followUp(before: Sheet, text: string, find?: Find, others: ReadonlyMap<string, Sheet> = new Map()): Edit[] {
  const now = readSheet(text, before.path);
  if (!now.marks.some((m) => m.sum !== undefined)) return [];
  const book = new Book(new Map([...others, [before.path, now]]), find);
  const said = (m: Mark) => `${m.name ? keyOf(m.name) : ''}|${m.sum ?? ''}`;
  const worth = (m: Mark) => JSON.stringify([m.sum === undefined ? m.written : '', m.a.unit, m.above?.map((x) => ('mark' in x ? null : x.v))]);
  const was = new Map(before.marks.map((m) => [said(m), worth(m)]));
  const changed = now.marks.flatMap((m, i) => (was.get(said(m)) === worth(m) ? [] : [{ path: before.path, i }]));
  if (!changed.length) return [];
  const texts = new Map<number, NumberText>();
  for (const r of [...changed, ...book.reached(changed)]) {
    if (r.path !== before.path || now.marks[r.i].sum === undefined) continue;
    const a = book.answer(r);
    if (!a.trouble && a.text !== now.marks[r.i].written) texts.set(r.i, { text: a.text });
  }
  return numberEdits(text, now, texts);
}

/** A sum with one of its names changed, here or as it is asked for from another note. */
export function renameIn(sum: string, from: string, to: string, note?: (target: string) => boolean): string {
  const safe = tidy(from).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return sum.replace(new RegExp(`(\\[\\[([^\\]]*)\\]\\]\\.)?(?<![\\p{L}\\p{N}_'’-])${safe}(?![\\p{L}\\p{N}_'’]|-\\p{L})`, 'giu'), (all, ref: string | undefined, target: string | undefined) => (ref ? (note?.(target!.split('|')[0].trim()) ? ref + to : all) : note ? all : to));
}

/** The words that make a new answer: its number in the clothes of what it came from, its sum, and its measure after. */
export function newAnswer(a: Amount, sum: string, name?: string): string {
  return `${sayAnswer(a, dressOf(a), true)}${writeNote({ ...(name ? { name } : {}), sum })}${a.unit ? ` ${unitWords(a.unit, a.v)}` : ''}`;
}
/** Every comment that belongs to a working number taken out, for a copy or a search. */
export function withoutNotes(text: string): string {
  if (!text.includes('<!--')) return text;
  let out = '';
  let at = 0;
  for (const m of readSheet(text).marks) {
    out += text.slice(at, opens(text, m));
    at = m.end;
  }
  return out + text.slice(at);
}
