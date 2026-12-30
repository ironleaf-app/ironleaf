// A note read as a page somebody else could fill in: its lines, tables and tick-boxes, the gaps in it, and what of it
// stays behind. Every part knows which line it came from. Pure; the page that is sent (send-page.ts) and what comes back
// (send-lay.ts) both work from this, so an answer always finds the place it was asked.

import { isBoxLine } from './free-page';
import { frontOf } from './page-back';
import { trackFence } from './markdown';
import { isContents, isPageBreak } from './page-parts';
import { blanksIn, marksIn, type GapKind } from './send-gaps';
import { GAP, piecesOf, plainOf, wikiWords, type Piece } from './send-pieces';
import { hasTotals, isRule, isTableNote, readGrid, type ColumnAlign } from './table-edit';
import { barsOf } from './table-row';
import { idAt } from './text-style';

/** A run of words with a place of its own: a line, or a cell. */
export interface Unit {
  /** "l12", or "l12c3" for a cell. */
  id: string;
  line: number;
  from: number;
  to: number;
  tick?: { id: string; at: number; on: boolean };
  /** Its row (0 is the heading) and column, for a cell. */
  cell?: { row: number; col: number };
}

export type Block = { quote: number; joined?: boolean } & (
  | { kind: 'head'; level: number; unit: Unit }
  | { kind: 'para'; unit: Unit; title?: boolean }
  | { kind: 'item'; depth: number; number: string; unit: Unit }
  | { kind: 'under'; depth: number; unit: Unit }
  | { kind: 'table'; line: number; last: number; rows: Unit[][]; align: ColumnAlign[]; widths: number[] | null; totals: boolean }
  | { kind: 'code'; words: string }
  | { kind: 'embed'; target: string }
  | { kind: 'rule' }
);

export type GapHow = 'mark' | 'blank' | 'cell' | 'colon';

export interface Gap {
  id: string;
  kind: GapKind;
  label: string;
  choices: string[];
  how: GapHow;
  line: number;
  from: number;
  to: number;
  unit: string;
  /** In a row of a table nobody has written in yet. */
  fresh?: boolean;
}

/** Which of the places that could be a gap are one. Marks always are. */
export interface GapsAsked {
  blanks: boolean;
  cells: boolean;
  colons: boolean;
}

export interface LeftOut {
  details: boolean;
  hidden: number;
  embeds: number;
  /** Blocks that only do something in Ironleaf, by name. */
  live: string[];
}

export interface SentNote {
  text: string;
  blocks: Block[];
  gaps: Gap[];
  units: Unit[];
  hidden: [number, number][];
  left: LeftOut;
  /** How many of each kind of gap there could be, whether asked for or not. */
  could: Record<GapHow, number>;
}

export interface ReadOpts {
  gaps?: Partial<GapsAsked>;
  isPrivate?(target: string): boolean;
  /** The words after ``` that make a block do something. */
  live?: readonly string[];
}

const LIVE = ['tasks', 'query', 'journal', 'button', 'buttons', 'chart', 'mermaid', 'figure', 'calc', 'dataview', 'dataviewjs', 'sketch', 'drawing', 'math', 'base'];
const DETAILS = /^\uFEFF?---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?:\n|$)/;
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])(?:\s+|$)/;
const TICK = /^\[([^\]\n])\](?=\s|$)\s*/;
const LONE_EMBED = /^!\[\[([^[\]\n]{1,600})\]\]$/;
/** A table wider than this is a page of data, not something to fill in. */
const MOST_COLUMNS = 40;
const IS_FILE = /\.(?!md$)[a-z0-9]{1,8}$/i;

/** A line of nothing but underscores, to be written on. */
const isBlank = (line: string): boolean => line.includes('____') && /^[\s_]*$/.test(line);

export const lf = (text: string): string => (text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text);

/** What is hidden in the note: %%between these%% and comments. One with no end hides the rest, as every copy has it. */
function hiddenIn(text: string, fences: Uint8Array, starts: number[]): [number, number][] {
  const out: [number, number][] = [];
  const re = /%%|<!--/g;
  let line = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    while (line + 1 < starts.length && starts[line + 1] <= m.index) line++;
    if (fences[line]) continue;
    const note = m[0] === '<!--';
    const end = text.indexOf(note ? '-->' : '%%', m.index + 2);
    if (end < 0) {
      if (!note) break;
      out.push([m.index, text.length]);
      break;
    }
    re.lastIndex = end + (note ? 3 : 2);
    out.push([m.index, re.lastIndex]);
  }
  return out;
}

export function readNote(source: string, o: ReadOpts = {}): SentNote {
  const text = lf(frontOf(source));
  const lines = text.split('\n');
  const starts: number[] = [];
  let at = 0;
  for (const l of lines) starts.push(at), (at += l.length + 1);
  const details = DETAILS.exec(text)?.[0] ?? '';
  let first = details ? details.split('\n').length - (details.endsWith('\n') ? 1 : 0) : 0;
  const fences = new Uint8Array(lines.length);
  for (let i = first, f: ReturnType<typeof trackFence>['fence'] = null; i < lines.length; i++) {
    const r = trackFence(lines[i].replace(/^\s{0,3}(?:>\s?)+/, ''), f);
    f = r.fence;
    fences[i] = r.skip ? 1 : 0;
  }
  const hidden = hiddenIn(text, fences, starts).filter(([a]) => a >= details.length);
  const left: LeftOut = { details: !!details.replace(/[-.\s]/g, ''), hidden: 0, embeds: 0, live: [] };
  const live = new Set([...LIVE, ...(o.live ?? [])]);
  const blocks: Block[] = [];
  const units: Unit[] = [];
  const found: Omit<Gap, 'id' | 'label'>[] = [];
  const could: SentNote['could'] = { mark: 0, blank: 0, cell: 0, colon: 0 };
  const asked: Record<GapHow, boolean> = { mark: true, blank: o.gaps?.blanks ?? true, cell: o.gaps?.cells ?? true, colon: o.gaps?.colons ?? false };

  const offer = (g: Omit<Gap, 'id' | 'label'> & { label?: string }): void => {
    could[g.how]++;
    if (asked[g.how]) found.push(g);
  };
  const unitAt = (line: number, from: number, to: number, id = `l${line}`): Unit => {
    const t = TICK.exec(text.slice(from, Math.min(to, from + 40)));
    const u: Unit = { id, line, from: t ? from + t[0].length : from, to: Math.max(to, t ? from + t[0].length : from), ...(t ? { tick: { id: `t${id.slice(1)}`, at: from + 1, on: /[xX]/.test(t[1]) } } : {}) };
    units.push(u);
    return u;
  };
  let hide = 0;
  /** Marks and blanks to write on, but not in code or in words nobody sees. */
  const gapsIn = (u: Unit): void => {
    const s = text.slice(u.from, u.to);
    if (!s.includes('[ ') && !s.includes('___')) return;
    while (hide < hidden.length && hidden[hide][1] <= u.from) hide++;
    const near = hidden.slice(hide, hide + 200).filter(([a]) => a < u.to);
    const code = piecesOf(text, u.from, u.to, { hidden: near }).filter((p) => p.look.code);
    const free = (a: number, b: number): boolean => !near.some(([x, y]) => a < y && b > x) && !code.some((c) => a < c.to && b > c.from);
    const all = [...marksIn(s).map((m) => ({ ...m, how: 'mark' as const })), ...blanksIn(s).map((b) => ({ ...b, kind: 'words' as const, choices: [], label: '', how: 'blank' as const }))].sort((a, b) => a.from - b.from);
    for (const g of all) if (free(u.from + g.from, u.from + g.to)) offer({ kind: g.kind, choices: g.choices, how: g.how, line: u.line, from: u.from + g.from, to: u.from + g.to, unit: u.id, label: g.label });
  };

  let blank = true;
  let stack: number[] = [];
  let hid = 0;
  for (let i = first; i < lines.length; i++) {
    const line = lines[i];
    const start = starts[i];
    // A line that is hidden, all of it, isn't there.
    while (hid < hidden.length && hidden[hid][1] <= start) hid++;
    const h = hidden[hid];
    if (line.trim() && h && h[0] <= start + line.search(/\S/) && h[1] >= start + line.trimEnd().length) {
      continue;
    }
    const quoteMark = /^\s{0,3}(?:>\s?)+/.exec(line)?.[0] ?? '';
    const quote = quoteMark.split('>').length - 1;
    const said = line.slice(quoteMark.length);
    const joined = !blank;
    const base = { quote, ...(joined ? { joined } : {}) };
    if (!said.trim()) {
      blank = true;
      continue;
    }
    blank = false;
    if (fences[i]) {
      const mark = /^\s*(?:`{3,}|~{3,})\s*([\w-]*)/.exec(said);
      const words: string[] = [];
      let j = i + 1;
      while (j < lines.length && fences[j] && !/^\s*(?:`{3,}|~{3,})\s*$/.test(lines[j].slice(quoteMark.length))) words.push(lines[j++].slice(quoteMark.length));
      const lang = mark?.[1].toLowerCase() ?? '';
      if (live.has(lang)) left.live.push(lang);
      else blocks.push({ ...base, kind: 'code', words: words.join('\n') });
      i = j;
      blank = true;
      continue;
    }
    const trimmed = said.trim();
    if (isPageBreak(trimmed) || isContents(trimmed) || isTableNote(trimmed)) continue;
    const embed = LONE_EMBED.exec(trimmed);
    if (embed && !IS_FILE.test(wikiWords(embed[1]).target)) {
      const { target } = wikiWords(embed[1]);
      left.embeds++;
      if (!o.isPrivate?.(target)) blocks.push({ ...base, kind: 'embed', target });
      continue;
    }
    // A table: its heading, the line under it, and every row after.
    if (!quote && said.includes('|') && lines[i + 1]?.includes('-') && isTable(said, lines[i + 1])) {
      let last = i + 1;
      while (last + 1 < lines.length && lines[last + 1].includes('|') && lines[last + 1].trim() && !fences[last + 1]) last++;
      const above = i > 0 && isTableNote(lines[i - 1]) ? `${lines[i - 1]}\n` : '';
      const grid = readGrid(above + lines.slice(i, last + 1).join('\n'));
      if (grid) {
        const totals = hasTotals(grid);
        const rows: Unit[][] = [];
        for (let r = i; r <= last; r++) {
          if (r === i + 1) continue;
          const cells = cellsAt(lines[r], starts[r], grid.align.length).map(([a, b], c) => Object.assign(unitAt(r, a, b, `l${r}c${c}`), { cell: { row: rows.length, col: c } }));
          rows.push(cells);
          const isBody = r > i && !(totals && r === last);
          const empty = cells.map((u) => !u.tick && !text.slice(u.from, u.to).trim());
          cells.forEach((u, c) => {
            if (isBody && empty[c]) offer({ kind: 'words', choices: [], how: 'cell', line: r, from: u.from, to: u.to, unit: u.id, ...(empty.every(Boolean) ? { fresh: true } : {}) });
            else gapsIn(u);
          });
        }
        blocks.push({ ...base, kind: 'table', line: i, last, rows, align: grid.align, widths: grid.widths, totals });
        i = last;
        blank = true;
        stack = [];
        continue;
      }
    }
    if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(said) && !blanksIn(said).length) {
      const above = blocks.at(-1);
      // Words with a line of dashes right under them are a heading.
      if (/^\s{0,3}-+\s*$/.test(said) && joined && above?.kind === 'para' && !above.title) blocks[blocks.length - 1] = { quote: above.quote, ...(above.joined ? { joined: true } : {}), kind: 'head', level: 2, unit: above.unit };
      else blocks.push({ ...base, kind: 'rule' });
      blank = true;
      stack = [];
      continue;
    }
    if (/^\s{0,3}=+\s*$/.test(said) && joined && blocks.at(-1)?.kind === 'para') {
      const above = blocks.at(-1) as Extract<Block, { kind: 'para' }>;
      blocks[blocks.length - 1] = { quote: above.quote, kind: 'head', level: 1, unit: above.unit };
      blank = true;
      continue;
    }
    const from = start + quoteMark.length;
    const to = start + idAt(line.trimEnd());
    const head = /^\s{0,3}(#{1,6})\s+/.exec(said);
    if (head) {
      const shut = /\s#+$/.exec(text.slice(from, to));
      const u = unitAt(i, from + head[0].length, Math.max(from + head[0].length, to - (shut?.[0].length ?? 0)));
      blocks.push({ ...base, kind: 'head', level: head[1].length, unit: u });
      gapsIn(u);
      stack = [];
      continue;
    }
    const box = quote ? /^\[!([\w-]+)\][+-]?\s*/.exec(said) : null;
    if (box) {
      const title = from + box[0].length;
      if (title < to) blocks.push({ quote, kind: 'para', title: true, unit: unitAt(i, title, to) });
      else blocks.push({ quote, kind: 'para', title: true, unit: { id: `l${i}`, line: i, from: from + 2, to: from + 2 + box[1].length } });
      continue;
    }
    const list = LIST.exec(said);
    if (list && from + list[0].length <= Math.max(to, from + list[0].length)) {
      const indent = list[1].replace(/\t/g, '    ').length;
      while (stack.length && stack[stack.length - 1] >= indent + (stack.length > 1 ? 0 : 1)) stack.pop();
      if (!stack.length || indent > stack[stack.length - 1]) stack.push(indent);
      const u = unitAt(i, Math.min(to, from + list[0].length), to);
      blocks.push({ ...base, kind: 'item', depth: Math.min(6, stack.length - 1), number: /\d/.test(list[2]) ? list[2] : '', unit: u });
      gapsIn(u);
      colon(u);
      continue;
    }
    const inset = /^\s*/.exec(said)![0].replace(/\t/g, '    ').length;
    const begins = from + /^\s*/.exec(said)![0].length;
    // Lines of underscores one under another are one place to write.
    let last = i;
    const blankLine = isBlank(said);
    while (blankLine && last + 1 < lines.length && isBlank(lines[last + 1])) last++;
    const u = unitAt(i, begins, last > i ? starts[last] + lines[last].trimEnd().length : to);
    if (stack.length && inset >= 2) blocks.push({ ...base, kind: 'under', depth: Math.min(6, stack.length - 1), unit: u });
    else {
      stack = [];
      blocks.push({ ...base, kind: 'para', unit: u });
    }
    if (blankLine) {
      offer({ kind: last > i ? 'lines' : 'words', choices: [], how: 'blank', line: i, from: u.from, to: u.to, unit: u.id });
      i = last;
    } else {
      gapsIn(u);
      colon(u);
    }
  }

  /** "Name:" with nothing after it, unless what comes next is what it introduces. */
  function colon(u: Unit): void {
    const s = text.slice(u.from, u.to).trimEnd();
    if (!/:(?:\*\*|__|\*)?$/.test(s) || s.length > 80) return;
    const next = lines.slice(u.line + 1, u.line + 3).find((l) => l.trim()) ?? '';
    if (LIST.test(next) || next.includes('|') || /^\s*(?:>|`{3}|~{3}|_{4}|!\[)/.test(next)) return;
    offer({ kind: 'words', choices: [], how: 'colon', line: u.line, from: u.from + s.length, to: u.from + s.length, unit: u.id });
  }

  left.hidden = hidden.filter(([a, b]) => !isTableNote(text.slice(a, b)) && !isBoxLine(text.slice(a, b)) && !/^<!--\s*(?:columns|column|end columns)\b/i.test(text.slice(a, Math.min(b, a + 40)))).length;
  const note: SentNote = { text, blocks, gaps: [], units, hidden, left, could };
  note.gaps = named(note, found);
  return note;
}

const isTable = (head: string, rule: string): boolean => {
  const cols = barsOf(head).length;
  return cols > 0 && cols <= MOST_COLUMNS && barsOf(rule).length <= MOST_COLUMNS && isRule(rule);
};

/** Where each cell of a row stands: its words, or, when it has none, all the room between its bars. */
export function cellsAt(line: string, start: number, cols: number): [number, number][] {
  const lead = /^\s*/.exec(line)![0].length;
  const end = line.trimEnd().length;
  const bars = barsOf(line);
  const cuts = bars[0] === lead ? bars : [lead - 1, ...bars];
  if (cuts.at(-1)! < end - 1) cuts.push(end);
  const out: [number, number][] = [];
  for (let c = 0; c + 1 < cuts.length && c < cols; c++) {
    let [a, b] = [cuts[c] + 1, cuts[c + 1]];
    if (line.slice(a, b).trim()) {
      while (/\s/.test(line[a])) a++;
      while (/\s/.test(line[b - 1])) b--;
    }
    out.push([start + a, start + b]);
  }
  return out;
}

/** The words of a unit with its gaps in their places. */
export function unitPieces(note: SentNote, u: Unit, o: { isPrivate?(target: string): boolean } = {}): Piece[] {
  const gaps = gapsOf(note, u.id);
  const pieces = u.to > u.from ? piecesOf(note.text, u.from, u.to, { gaps, hidden: hiddenFrom(note, u), ...o }) : [];
  const end = gaps.find((g) => g.from === g.to);
  return end ? [...pieces, { text: '', gap: end.id, from: end.from, to: end.to, look: {} }] : pieces;
}

function hiddenFrom(note: SentNote, u: Unit): [number, number][] {
  let [lo, hi] = [0, note.hidden.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (note.hidden[mid][1] <= u.from) lo = mid + 1;
    else hi = mid;
  }
  const out: [number, number][] = [];
  for (; lo < note.hidden.length && note.hidden[lo][0] < u.to; lo++) out.push(note.hidden[lo]);
  return out;
}

const byUnit = new WeakMap<Gap[], Map<string, Gap[]>>();
/** The gaps in one unit, in order. */
export function gapsOf(note: Pick<SentNote, 'gaps'>, unit: string): Gap[] {
  let map = byUnit.get(note.gaps);
  if (!map) {
    map = new Map();
    for (const g of note.gaps) map.set(g.unit, [...(map.get(g.unit) ?? []), g]);
    byUnit.set(note.gaps, map);
  }
  return map.get(unit) ?? [];
}

const tidy = (s: string): string => s.replaceAll(GAP, ' ').replace(/\s+/g, ' ').replace(/^[\s,;.–—-]+|[\s:;,–—-]+$/g, '').trim();
/** What a place is called: its first words when it has very many, and never half of one. */
const short = (s: string): string => (s.length <= 140 ? s : s.slice(0, 140).replace(/[\s,;:]+\S*$/, ''));

const plainUnit = (note: SentNote, u: Unit | undefined): string => (u ? plainOf(piecesOf(note.text, u.from, u.to, { hidden: hiddenFrom(note, u) })) : '');

/** What a cell is, by its row and its column: "Tiles, Cost". */
function cellName(note: SentNote, rows: Unit[][], u: Unit, own: string, fresh?: boolean): string {
  const { row, col } = u.cell!;
  const head = tidy(plainUnit(note, rows[0][col]));
  if (fresh) return `${head || 'Row'} ${row}`;
  const others = rows[row].filter((x) => x !== u).map((x) => tidy(plainUnit(note, x))).filter(Boolean);
  // A row that starts with its number is known by its name.
  return [others.find((s) => /\p{L}/u.test(s)) ?? others[0], own || head].filter(Boolean).join(', ');
}

const tablesOf = (note: SentNote): Map<number, Unit[][]> => {
  const out = new Map<number, Unit[][]>();
  for (const b of note.blocks) if (b.kind === 'table') for (const row of b.rows) if (row[0]) out.set(row[0].line, b.rows);
  return out;
};

/** Each gap with an id and the words that say what it is: what stands before it, its row and column, or the line above. */
function named(note: SentNote, found: (Omit<Gap, 'id' | 'label'> & { label?: string })[]): Gap[] {
  const units = new Map(note.units.map((u) => [u.id, u]));
  const tables = tablesOf(note);
  const asked = new Set(found.map((f) => f.unit));
  const lines = note.blocks.flatMap((b) => ('unit' in b && !asked.has(b.unit.id) ? [b.unit] : []));
  const seen = new Map<string, number>();
  let next = 0;
  return found.map((g, i) => {
    while (next < lines.length && lines[next].line < g.line) next++;
    const u = units.get(g.unit)!;
    const rows = tables.get(g.line);
    let label: string;
    if (rows) label = cellName(note, rows, u, g.how === 'cell' ? '' : tidy(g.label || plainUnit(note, u)), g.fresh);
    else {
      const last = found[i - 1]?.unit === g.unit ? found[i - 1].to : u.from;
      const lead = plainOf(piecesOf(note.text, last, Math.max(last, g.from), { hidden: hiddenFrom(note, u) })).trim();
      const before = tidy(lead.split(/[.?!]\s+/).at(-1) ?? '').replace(/^(?:and|or|then|but|so)\s+/i, '').replace(/^./u, (c) => c.toUpperCase());
      label = before && before.length <= 60 ? before : g.label || before || tidy(plainOf(piecesOf(note.text, g.to, Math.min(u.to, g.to + 200)))) || tidy(plainUnit(note, lines[next - 1]));
    }
    label = short(label || 'Answer');
    const n = (seen.get(label) ?? 0) + 1;
    seen.set(label, n);
    return { ...g, id: `g${i + 1}`, label: n > 1 ? `${label} (${n})` : label };
  });
}

/** Every tick-box in the note, with its words. */
export function ticksIn(note: SentNote): { id: string; unit: Unit; at: number; on: boolean; label: string }[] {
  const tables = tablesOf(note);
  return note.units.flatMap((u) => {
    if (!u.tick) return [];
    const words = tidy(plainOf(unitPieces(note, u)));
    const rows = u.cell && tables.get(u.line);
    return [{ ...u.tick, unit: u, label: short((rows ? cellName(note, rows, u, words) : words) || 'Tick') }];
  });
}
