// What came back, laid on the note as it is now: three-way, between the words that were sent, theirs, and what the note
// says today. Nothing here changes a note. It says where each answer goes, which are in already, where the note says
// something else by now, and which have lost their place; all of it worked out afresh each time, so Undo needs no help.

import { diffSeq } from './note-diff';
import { answerWords } from './send-gaps';
import type { Answers } from './send-answers';
import { cellsAt, gapsOf, lf, ticksIn, type Gap, type SentNote, type Unit } from './send-note';
import { wordsForNote } from './send-safe';
import { editsOf, lineWords } from './send-words';

/** waiting: to keep or rub out. in: the note says it already. clash: the note says something else there now.
 *  gone: the place it was asked in isn't there any more. */
export type PencilState = 'waiting' | 'in' | 'clash' | 'gone';

export interface Pencil {
  /** The same each time this answer is laid. */
  key: string;
  what: 'gap' | 'tick' | 'words' | 'row';
  label: string;
  state: PencilState;
  from: number;
  to: number;
  /** What stands there now. */
  now: string;
  insert: string;
  /** Their answer, as they typed it. */
  says: string;
  /** In a table, which the page draws whole: where the table ends. */
  after?: number;
}

export interface Remark {
  key: string;
  words: string;
  /** The line it is about, as it was sent. */
  about: string;
  at: { from: number; to: number } | null;
}

export interface Laid {
  pencils: Pencil[];
  remarks: Remark[];
  /** Answers to things that were never asked. */
  strange: number;
}

/** A place in a line that may say one of several things by now. */
interface Hole {
  key: string;
  from: number;
  to: number;
  values: string[];
}
type Found = Map<string, [number, number]>;

const tidyLine = (l: string): string => (l.includes('|') ? l.split('|').map((c) => c.trim()).join('|') : l.trimEnd());
const letters = (s: string): number => (s.match(/[\p{L}\p{N}]/gu) ?? []).length;

interface Lines {
  text: string;
  lines: string[];
  starts: number[];
}
function linesOf(text: string): Lines {
  const lines = text.split('\n');
  const starts: number[] = [];
  let at = 0;
  for (const l of lines) starts.push(at), (at += l.length + 1);
  return { text, lines, starts };
}

/** The words between holes set against `said`: where each hole stands in it, or null. */
function fit(parts: string[], holes: Hole[], said: string): [number, number][] | null {
  if (!said.startsWith(parts[0])) return null;
  const out: [number, number][] = [];
  let pos = parts[0].length;
  for (let i = 0; i < holes.length; i++) {
    const next = parts[i + 1];
    const last = i === holes.length - 1;
    const known = holes[i].values.find((v) => said.startsWith(v + next, pos) && (!last || pos + v.length + next.length === said.length));
    const end = known !== undefined ? pos + known.length : last ? (said.endsWith(next) ? said.length - next.length : -1) : next ? said.indexOf(next, pos) : pos;
    if (end < pos) return null;
    out.push([pos, end]);
    pos = end + next.length;
  }
  return pos === said.length ? out : null;
}

const partsOf = (text: string, from: number, to: number, holes: Hole[]): string[] => {
  const cuts = [from, ...holes.flatMap((h) => [h.from, h.to]), to];
  return Array.from({ length: holes.length + 1 }, (_, i) => text.slice(cuts[i * 2], cuts[i * 2 + 1]));
};

/** Finds, in the note as it is, the lines it was sent with. */
class Places {
  private readonly was: Lines;
  readonly is: Lines;
  /** The line each sent line is on now, or -1. */
  private readonly to: Int32Array;
  private readonly free: Uint8Array;

  constructor(private readonly note: SentNote, now: string) {
    this.was = linesOf(note.text);
    this.is = linesOf(now);
    this.to = new Int32Array(this.was.lines.length).fill(-1);
    this.free = new Uint8Array(this.is.lines.length).fill(1);
    let [a, b] = [0, 0];
    for (const [op] of diffSeq(this.was.lines.map(tidyLine), this.is.lines.map(tidyLine))) {
      if (op === 'same') {
        this.to[a++] = b;
        this.free[b++] = 0;
      } else if (op === 'del') a++;
      else b++;
    }
  }

  /** Lines nobody has claimed: first those that stand where this one was, then the rest of the note. */
  private near(line: number): { here: number[]; far: number[] } {
    let lo = line;
    while (lo >= 0 && this.to[lo] < 0) lo--;
    let hi = line;
    while (hi < this.to.length && this.to[hi] < 0) hi++;
    const from = lo < 0 ? 0 : this.to[lo] + 1;
    const until = hi < this.to.length ? this.to[hi] : this.is.lines.length;
    const here: number[] = [];
    const far: number[] = [];
    this.is.lines.forEach((l, j) => {
      if (this.free[j] && l.trim()) (j >= from && j < until ? here : far).push(j);
    });
    return { here, far };
  }

  private claim(first: number, count = 1): void {
    this.free.fill(0, first, first + count);
  }

  /** Where the holes of an ordinary line are now. */
  line(u: Unit, holes: Hole[]): { found: Found; line: number } {
    const { was, is } = this;
    const from = was.starts[u.line];
    const count = this.note.text.slice(u.from, u.to).split('\n').length;
    const lastLine = u.line + count - 1;
    const to = was.starts[lastLine] + was.lines[lastLine].trimEnd().length;
    const j = this.to[u.line];
    if (j >= 0 && Array.from({ length: count }, (_, k) => this.to[u.line + k] === j + k).every(Boolean)) {
      const shift = is.starts[j] - from;
      return { found: new Map(holes.map((h) => [h.key, [h.from + shift, h.to + shift]])), line: j };
    }
    const parts = partsOf(this.note.text, from, to, holes);
    const strong = letters(parts.join('')) >= 2;
    const turns = (s: string): number => s.split('\n').length - 1;
    const sizes = new Set([count, 1, ...holes.flatMap((h) => h.values.map((v) => count + turns(v) - turns(this.note.text.slice(h.from, h.to))))].filter((n) => n > 0));
    const { here, far } = this.near(u.line);
    for (const at of strong ? [...here, ...far] : here) {
      for (const size of [...sizes].sort((a, b) => b - a)) {
        const said = is.lines.slice(at, at + size).join('\n').trimEnd();
        const got = fit(parts, holes, said);
        // Words nobody wrote round a gap prove nothing, so what is in it has to be known.
        if (!got || (!strong && !got.every(([a, b], i) => holes[i].values.includes(said.slice(a, b))))) continue;
        this.claim(at, size);
        return { found: new Map(got.map(([a, b], i) => [holes[i].key, [is.starts[at] + a, is.starts[at] + b]])), line: at };
      }
    }
    return this.like(u, holes, here);
  }

  /** The line has been written again round its gaps: the one most like it, and the gaps still to be seen in it. */
  private like(u: Unit, holes: Hole[], here: number[]): { found: Found; line: number } {
    const words = (s: string): Set<string> => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
    const mine = words(this.was.lines[u.line]);
    let best = -1;
    let most = 0.5;
    for (const j of here) {
      const theirs = words(this.is.lines[j]);
      const both = [...mine].filter((w) => theirs.has(w)).length;
      const alike = (2 * both) / (mine.size + theirs.size || 1);
      if (alike > most) [best, most] = [j, alike];
    }
    const found: Found = new Map();
    if (best < 0) return { found, line: -1 };
    const said = this.is.lines[best];
    for (const h of holes) {
      const old = this.note.text.slice(h.from, h.to);
      for (const v of [old, ...h.values]) {
        const at = v.trim().length > 1 ? said.indexOf(v) : -1;
        if (at < 0 || said.indexOf(v, at + 1) >= 0) continue;
        found.set(h.key, [this.is.starts[best] + at, this.is.starts[best] + at + v.length]);
        break;
      }
    }
    return { found, line: best };
  }

  /** Where the holes of a table's row are now, cell by cell. */
  row(cells: Unit[], holes: Map<string, Hole[]>): { found: Found; line: number } {
    const { is } = this;
    const line = cells[0].line;
    const same = this.to[line];
    const { here, far } = same >= 0 ? { here: [same], far: [] } : this.near(line);
    let best: { found: Found; line: number; score: number } = { found: new Map(), line: -1, score: 0 };
    for (const j of [...here, ...far]) {
      if (!is.lines[j].includes('|')) continue;
      const now = cellsAt(is.lines[j], is.starts[j], cells.length);
      const found: Found = new Map();
      let fits = 0;
      let words = 0;
      cells.forEach((u, c) => {
        const mine = holes.get(u.id) ?? [];
        const from = u.tick ? u.tick.at - 1 : u.from;
        const blank = mine.length === 1 && !this.note.text.slice(from, u.to).trim();
        const parts = blank ? ['', ''] : partsOf(this.note.text, from, u.to, mine);
        const solid = letters(parts.join('')) > 0;
        if (solid) words++;
        if (!now[c]) return;
        const said = is.text.slice(now[c][0], now[c][1]);
        const got = fit(parts, mine, said);
        if (!got) return;
        if (solid) fits++;
        got.forEach(([a, b], i) => found.set(mine[i].key, [now[c][0] + a, now[c][0] + b]));
      });
      const score = words ? fits / words : 0;
      if (score > best.score && score >= 0.5) best = { found, line: j, score };
      if (score === 1) break;
    }
    if (best.line >= 0) this.claim(best.line);
    return best;
  }

  /** The table as it is now: its heading's line and its last. */
  table(head: number): { head: number; last: number } | null {
    const wanted = tidyLine(this.was.lines[head]);
    const j = this.to[head] >= 0 ? this.to[head] : this.is.lines.findIndex((l) => l.includes('|') && tidyLine(l) === wanted);
    if (j < 0) return null;
    let last = j;
    while (this.is.lines[last + 1]?.includes('|')) last++;
    return last > j ? { head: j, last } : null;
  }

  span(line: number): { from: number; to: number } | null {
    const j = this.to[line];
    return j < 0 ? null : { from: this.is.starts[j], to: this.is.starts[j] + this.is.lines[j].trimEnd().length };
  }
}

/** An answer as it is written in its gap. */
function written(note: SentNote, g: Gap, u: Unit, value: string | string[]): { insert: string; says: string } {
  const says = answerWords(g.kind, value);
  const lineStart = note.text.lastIndexOf('\n', u.from - 1) + 1;
  const before = note.text.slice(lineStart, u.from);
  const marks = /^(\s*(?:>\s?)*)(\s*)([-*+]|\d{1,9}[.)])?/.exec(before)!;
  const under = marks[3] ? `${marks[1]}${marks[2]}${' '.repeat(marks[3].length + 1)}` : before;
  const head = /^\s*(?:>\s?)*#{1,6}\s/.test(before);
  const words = g.kind === 'lines' && !head ? says : says.replace(/\s*\n\s*/g, ' ');
  const insert = wordsForNote(words, { cell: !!u.cell, start: !u.cell && g.from === u.from, under });
  // "ABN:____" has no space to spare once the line it was written on is gone.
  const tight = g.how === 'colon' || (note.text[g.from - 1] === ':' && !!insert);
  return { insert: tight ? ` ${insert}` : insert, says };
}

const keysOf = (a: Answers): number => Object.keys(a.gaps).length + Object.keys(a.ticks).length + Object.keys(a.words).length + Object.keys(a.remarks).length;

/** @param others what else came back to the same note, so an answer already kept is known for what it is. */
export function lay(note: SentNote, a: Answers, current: string, others: readonly Answers[] = []): Laid {
  const now = lf(current);
  const units = new Map(note.units.map((u) => [u.id, u]));
  const gaps = new Map(note.gaps.map((g) => [g.id, g]));
  const ticks = new Map(ticksIn(note).map((t) => [t.id, t]));
  const holes = new Map<string, Hole[]>();
  const want = new Map<string, Pencil>();
  let used = 0;
  const add = (u: Unit, h: Hole): void => void holes.set(u.id, [...(holes.get(u.id) ?? []), h]);
  const known = (...values: string[]): string[] => [...new Set(values)].sort((x, y) => y.length - x.length);
  const pencil = (p: Pick<Pencil, 'key' | 'what' | 'label' | 'insert' | 'says'>): void => void want.set(p.key, { ...p, state: 'gone', from: 0, to: 0, now: '' });

  // Every line with something said about it, and all its gaps, filled in by now or not.
  const lines = new Set<number>();
  const fresh = new Map<number, Gap[]>();
  for (const id of Object.keys(a.gaps)) {
    const g = gaps.get(id);
    if (!g) continue;
    used++;
    if (g.fresh) fresh.set(g.line, [...(fresh.get(g.line) ?? []), g]);
    else lines.add(g.line);
  }
  for (const id of Object.keys(a.ticks)) if (ticks.has(id)) used++, lines.add(ticks.get(id)!.unit.line);
  const edits = new Map<string, ReturnType<typeof editsOf>>();
  for (const [id, theirs] of Object.entries(a.words)) {
    const u = units.get(id);
    if (!u) continue;
    used++;
    edits.set(id, editsOf(note, u, theirs));
    lines.add(u.line);
  }

  const busy = note.units.filter((u) => lines.has(u.line));
  for (const u of busy) {
    const tick = u.tick && ticks.get(u.tick.id);
    if (tick) {
      add(u, { key: tick.id, from: tick.at, to: tick.at + 1, values: [' ', 'x', 'X'] });
      const on = a.ticks[tick.id];
      if (on !== undefined) pencil({ key: tick.id, what: 'tick', label: tick.label, insert: on ? 'x' : ' ', says: on ? 'Ticked' : 'Not ticked' });
    }
    const inline: Hole[] = [];
    for (const g of gapsOf(note, u.id)) {
      if (g.fresh) continue;
      const all = [a, ...others].flatMap((o) => (o.gaps[g.id] === undefined ? [] : [written(note, g, u, o.gaps[g.id])]));
      if (a.gaps[g.id] !== undefined) pencil({ key: g.id, what: 'gap', label: g.label, ...all[0] });
      inline.push({ key: g.id, from: g.from, to: g.to, values: known(note.text.slice(g.from, g.to), ...all.map((x) => x.insert)) });
    }
    const words = edits.get(u.id);
    if (words === null) pencil({ key: `w${u.id}`, what: 'words', label: lineWords(note, u), insert: '', says: a.words[u.id].replace(/[\ufffc\n]/g, ' … ').trim() });
    words?.forEach((e, i) => {
      const key = `w${u.id}-${i}`;
      pencil({ key, what: 'words', label: lineWords(note, u), insert: e.insert, says: e.says });
      inline.push({ key, from: e.from, to: e.to, values: known(note.text.slice(e.from, e.to), e.insert) });
    });
    for (const h of inline.sort((x, y) => x.from - y.from || x.to - y.to)) add(u, h);
  }

  const holeOf = new Map([...holes.values()].flat().map((h) => [h.key, h]));
  const places = new Places(note, now);
  const rows = new Map<number, Unit[]>();
  for (const u of busy) if (u.cell) rows.set(u.line, [...(rows.get(u.line) ?? []), u]);
  const settle = (found: Found, after?: number): void => {
    for (const [key, [from, to]] of found) {
      const p = want.get(key);
      if (!p) continue;
      const says = now.slice(from, to);
      const h = holeOf.get(key)!;
      const was = note.text.slice(h.from, h.to);
      const isIn = p.what === 'tick' ? /x/i.test(says) === /x/i.test(p.insert) : says.trim() === p.insert.trim();
      // An empty cell is written in with a space at each side, as the others have it.
      const roomy = after !== undefined && p.what === 'gap' && !says.trim();
      Object.assign(p, { from, to, now: says.trim() ? says : '', state: isIn ? 'in' : says.trim() === was.trim() ? 'waiting' : 'clash', ...(roomy ? { insert: ` ${p.insert} ` } : {}), ...(after !== undefined ? { after } : {}) });
    }
  };
  const endOf = (line: number): number => {
    let last = line;
    while (places.is.lines[last + 1]?.includes('|')) last++;
    return places.is.starts[last] + places.is.lines[last].length;
  };
  const done = new Set<number>();
  for (const u of busy) {
    if (done.has(u.line)) continue;
    done.add(u.line);
    const row = rows.get(u.line);
    if (row) {
      const { found, line } = places.row(row, holes);
      if (line >= 0) settle(found, endOf(line));
    } else if (holes.has(u.id)) settle(places.line(u, holes.get(u.id)!).found);
  }

  const inRows = [...fresh.keys()].length ? sheetRows(note, a, fresh, places, now) : [];
  const remarks: Remark[] = [];
  const onLine = new Map<number, Unit[]>();
  for (const u of note.units) onLine.set(u.line, [...(onLine.get(u.line) ?? []), u]);
  for (const [key, words] of Object.entries(a.remarks)) {
    const n = Number(/^l(\d+)/.exec(key)?.[1]);
    const row = onLine.get(n);
    if (!row) continue;
    used++;
    const about = row.map((x) => lineWords(note, x)).filter(Boolean).join(', ');
    remarks.push({ key, words, about, at: places.span(n) ?? wherever(want, note, n, now) });
  }
  return { pencils: [...want.values(), ...inRows].sort((x, y) => Number(x.state === 'gone') - Number(y.state === 'gone') || x.from - y.from), remarks, strange: keysOf(a) - used };
}

/** The line a remark was on, when it only changed by an answer being kept in it. */
function wherever(want: Map<string, Pencil>, note: SentNote, line: number, now: string): Remark['at'] {
  const ids = new Set([...note.gaps.filter((g) => g.line === line).map((g) => g.id), ...note.units.flatMap((u) => (u.line === line ? [u.tick?.id ?? '', `w${u.id}-0`] : []))]);
  for (const p of want.values()) {
    if (!ids.has(p.key) || p.state === 'gone') continue;
    const from = now.lastIndexOf('\n', p.from - 1) + 1;
    const end = now.indexOf('\n', p.to);
    return { from, to: end < 0 ? now.length : end };
  }
  return null;
}

/** Rows of a table that were sent empty: each one filled in goes to the next row still empty, or under the last. */
function sheetRows(note: SentNote, a: Answers, fresh: Map<number, Gap[]>, places: Places, now: string): Pencil[] {
  const out: Pencil[] = [];
  const { is } = places;
  for (const b of note.blocks) {
    if (b.kind !== 'table') continue;
    const mine = b.rows.filter((r) => r[0] && fresh.has(r[0].line));
    if (!mine.length) continue;
    const table = places.table(b.line);
    const empty: number[] = [];
    const full = new Map<string, number[]>();
    const last = table ? table.last - (b.totals ? 1 : 0) : 0;
    if (table)
      for (let j = table.head + 2; j <= last; j++) {
        const said = tidyLine(is.lines[j]);
        if (!/[^|\s]/.test(said)) empty.push(j);
        else full.set(said, [...(full.get(said) ?? []), j]);
      }
    for (const row of mine) {
      const cells = b.align.map((_, c) => {
        const g = gapsOf(note, row[c]?.id ?? '')[0];
        return g && a.gaps[g.id] !== undefined ? written(note, g, row[c], a.gaps[g.id]) : { insert: '', says: '' };
      });
      const insert = `| ${cells.map((c) => c.insert).join(' | ')} |`;
      const p: Pencil = { key: `r${row[0].line}`, what: 'row', label: 'A row in the table', state: 'gone', from: 0, to: 0, now: '', insert, says: cells.map((c) => c.says).filter(Boolean).join(', ') };
      out.push(p);
      if (!table) continue;
      const after = is.starts[table.last] + is.lines[table.last].length;
      const there = full.get(tidyLine(insert))?.shift();
      const next = there ?? empty.shift();
      if (next !== undefined) Object.assign(p, { state: there === undefined ? 'waiting' : 'in', from: is.starts[next], to: is.starts[next] + is.lines[next].length, after });
      else {
        const end = is.starts[last] + is.lines[last].length;
        Object.assign(p, { state: 'waiting', from: end, to: end, insert: `\n${insert}`, after });
      }
      p.now = now.slice(p.from, p.to);
    }
  }
  return out;
}

/** The pencils kept, as changes to the note, in order. */
export const keeping = (pencils: readonly Pencil[]): { from: number; to: number; insert: string }[] =>
  pencils.filter((p) => p.state === 'waiting' || p.state === 'clash').map(({ from, to, insert }) => ({ from, to, insert })).sort((a, b) => a.from - b.from || a.to - b.to);

/** A note's words with those changes made. */
export function kept(text: string, pencils: readonly Pencil[]): string {
  let out = '';
  let at = 0;
  for (const c of keeping(pencils)) {
    if (c.from < at) continue;
    out += text.slice(at, c.from) + c.insert;
    at = c.to;
  }
  return out + text.slice(at);
}
