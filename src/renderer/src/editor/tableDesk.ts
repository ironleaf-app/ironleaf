// SPDX-License-Identifier: AGPL-3.0-or-later
// A table in a note, worked on by hand (9.0). It stays drawn: a press on a cell puts the caret in that cell, in a small
// editor of its own with the same tools as the page round it. What is typed goes straight into the note's Markdown, one cell
// at a time, so undo, saving and other windows see an ordinary change to an ordinary note. Rows and columns are dragged by
// their grips, widths by the line between two columns, and the menus on the grips hold the rest.
// src/shared/table-edit.ts does the working out; the editor of a cell is made in setup.ts.

import { completionStatus } from '@codemirror/autocomplete';
import { redo, undo } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { Annotation, EditorSelection, EditorState, Facet, Prec, Transaction, type Extension, type Text, type TransactionSpec } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type DecorationSet } from '@codemirror/view';
import { figureBlock, figureKind, waysToShow } from '../../../shared/figure';
import { FILL_COLOURS } from '../../../shared/text-style';
import {
  addColumn, addRow, alignColumn, cellParts, cellPlace, cellsTabbed, cellWords, dropColumn, dropRows, gridOf, hasTotals, isTableNote, lastRow,
  moveColumn, moveRow, putCells, readGrid, recount, setCells, setTotal, shadeCell, sortRows, tabbedCells, tickBox, tickCell, TOTALS, wordsCell, writeGrid,
  type Grid, type Spot,
} from '../../../shared/table-edit';
import { cellSays, plainText } from '../../../shared/plain-text';
import { inCards, leastRoom, longColumns, roomStep, SHORT_CELL } from '../../../shared/table-room';
import { iconMarkup } from '../components/Icon';
import { openMenu, type MenuItem } from '../components/Menu';
import type { Asking } from '../parts/make/asking';
import { anyAsked, askedOf } from '../parts/make/asked';
import { htmlCells } from '../lib/htmlPaste';
import { hydrate } from '../lib/hydrate';
import { lookAttrs } from '../lib/look';
import { renderInline, sayCell } from '../lib/markdownRender';
import { cellGone } from './nowEditing';
import { settled } from './quiet';
import { stepBack, within } from './within';
import { CheckboxWidget } from './widgets';

/** What a table needs from the note it is in. */
export interface TableHost {
  tab?: string;
  /** What the editor of a cell is made of. */
  inCell(note: EditorView): Extension;
  openLink(target: string, newTab: boolean): void;
  openUrl(url: string): void;
  hover(target: string, anchor: HTMLElement, held?: boolean): void;
  /** Each row a note, the table put in place of this one's lines. */
  /** What `done` gives back puts the table where it was. */
  toNotes(cells: string[][], done: (view: string) => (() => void) | null): void;
}
export const tableHost = Facet.define<TableHost, TableHost | null>({ combine: (v) => v[0] ?? null });
/** The lines themselves show where the caret is: Vim's keys work on them. */
export const rawTables = Facet.define<boolean, boolean>({ combine: (v) => v.some(Boolean) });

/** A change that came from the note, on its way into a cell. */
const fromNote = Annotation.define<boolean>();

// ── Where a table is ──

/** The lines of a table: its hidden line above and the id under it are part of it. */
export function tableSpan(doc: Text, from: number, to: number): { from: number; to: number } {
  let first = doc.lineAt(from);
  if (first.number > 1 && isTableNote(doc.line(first.number - 1).text)) first = doc.line(first.number - 1);
  return { from: first.from, to: doc.lineAt(to).to };
}
/** The table a place of the note is in. */
export function tableOver(state: EditorState, pos: number): { from: number; to: number } | null {
  const { doc } = state;
  let line = doc.lineAt(pos);
  if (isTableNote(line.text) && line.number < doc.lines) line = doc.line(line.number + 1);
  if (!line.text.includes('|') && !/^\s*\^/.test(line.text)) return null;
  for (const [at, side] of [[line.from, 1], [line.to, -1]] as const)
    for (let n: ReturnType<ReturnType<typeof syntaxTree>['resolveInner']> | null = syntaxTree(state).resolveInner(at, side); n; n = n.parent)
      if (n.name === 'Table') return n.parent?.name === 'Document' ? tableSpan(doc, n.from, n.to) : null;
  return null;
}
/** The cell a place of the note is in. */
function spotOver(source: string, at: number): Spot {
  const g = readGrid(source);
  let best: Spot = { row: 0, col: 0 };
  if (g) for (let row = 0; row < g.rows.length; row++) for (let col = 0; col < g.align.length; col++) {
    const place = cellPlace(source, row, col);
    if (place && place.from <= at) best = { row, col };
  }
  return best;
}

const desks = new WeakMap<Element, TableDesk>();
const onPage = new WeakMap<EditorView, Set<TableDesk>>();
const deskFrom = (view: EditorView, from: number): TableDesk | undefined => [...(onPage.get(view) ?? [])].find((d) => d.dom.isConnected && d.place()?.from === from);
export const deskOf = (el: Element | null | undefined): TableDesk | undefined => {
  const at = el?.closest('.cm-nv-table');
  return at ? desks.get(at) : undefined;
};
/** The table whose cell has the caret. */
export const deskIn = (view: EditorView): TableDesk | undefined => [...(onPage.get(view) ?? [])].find((d) => d.busy);
/** The first table in sight with rows enough to filter. */
export const deskNear = (view: EditorView): TableDesk | undefined => {
  const { top, bottom } = view.scrollDOM.getBoundingClientRect();
  return [...(onPage.get(view) ?? [])]
    .filter((d) => d.dom.isConnected && d.long)
    .map((d) => ({ d, box: d.dom.getBoundingClientRect() }))
    .filter(({ box }) => box.bottom > top + 80 && box.top < bottom - 40)
    .sort((a, b) => a.box.top - b.box.top)[0]?.d;
};

type Put = 'start' | 'end' | 'all' | { x: number; y: number } | { x: number } | { type: string };
const same = (a: Spot | null | undefined, b: Spot | null | undefined) => !!a && !!b && a.row === b.row && a.col === b.col;
const make = (tag: string, cls: string): HTMLElement => {
  const el = document.createElement(tag);
  el.className = cls;
  return el;
};
/** The smallest change that turns one text into another. */
function diff(from: string, to: string): { from: number; to: number; insert: string } | null {
  if (from === to) return null;
  let a = 0;
  const most = Math.min(from.length, to.length);
  while (a < most && from[a] === to[a]) a++;
  let [x, y] = [from.length, to.length];
  while (x > a && y > a && from[x - 1] === to[y - 1]) x--, y--;
  return { from: a, to: x, insert: to.slice(a, y) };
}

export class TableWidget extends WidgetType {
  constructor(readonly source: string, readonly path: string) {
    super();
  }
  eq(other: TableWidget) {
    return other.source === this.source && other.path === this.path;
  }
  get estimatedHeight() {
    return Math.max(this.source.split('\n').length * 38, this.source.length / 3);
  }
  toDOM(view: EditorView) {
    return new TableDesk(view, this.source, this.path).dom;
  }
  updateDOM(dom: HTMLElement) {
    const desk = desks.get(dom);
    if (!desk || desk.path !== this.path || !desk.alike(this.source)) return false;
    desk.take(this.source);
    return true;
  }
  destroy(dom: HTMLElement) {
    desks.get(dom)?.gone();
  }
  ignoreEvent() {
    return true;
  }
}

export class TableDesk {
  readonly dom = make('div', 'cm-nv-table');
  private readonly room = make('div', 'cm-nv-table-room');
  private table = document.createElement('table');
  private grid: Grid;
  private wordy = false;
  private cell: (Spot & { td: HTMLElement; view: EditorView }) | null = null;
  /** Cells chosen together: from the one it began at to the one it reaches. */
  private chosen: { from: Spot; to: Spot } | null = null;
  /** The cell under the pointer: the grips stand by it. */
  private over: Spot | null = null;
  private grips: Record<'row' | 'col' | 'addRow' | 'addCol' | 'width' | 'gap' | 'ask', HTMLElement> | null = null;
  /** Filtered (parts/make/asking.ts): the bar over it, and the rows that show, from the top, the heading first. Only a
   *  way of looking: the rows of the note are what they were. */
  private asking: Asking | null = null;
  private shown: number[] | null = null;

  constructor(private readonly note: EditorView, private source: string, readonly path: string) {
    this.grid = readGrid(source)!;
    desks.set(this.dom, this);
    (onPage.get(note) ?? onPage.set(note, new Set()).get(note)!).add(this);
    this.room.append(this.table);
    this.dom.append(this.room);
    this.dom.tabIndex = -1;
    this.draw();
    this.dom.addEventListener('mousedown', (e) => this.press(e));
    this.dom.addEventListener('mouseover', (e) => this.hoverLink(e));
    this.dom.addEventListener('pointermove', (e) => this.aim(e));
    this.dom.addEventListener('pointerleave', () => ((this.over = null), this.stand()));
    this.dom.addEventListener('keydown', (e) => this.keyOnCells(e));
    for (const kind of ['copy', 'cut', 'paste'] as const) this.dom.addEventListener(kind, (e) => this.clip(kind, e));
    this.dom.addEventListener('focusout', (e) => {
      if (!this.dom.contains(e.relatedTarget as Node | null) && e.target === this.dom) this.choose(null);
    });
    // Scrolled away and drawn again: filtered as it was, before it is painted.
    queueMicrotask(() => this.dom.isConnected && anyAsked(this.dom, this.path) && askedOf(this.dom, this.path).has(this.name()) && void this.ask(false));
  }

  private get host(): TableHost | null {
    return this.note.state.facet(tableHost);
  }
  get busy(): boolean {
    return !!this.cell || !!this.chosen;
  }
  /** The editor of the cell being typed in. */
  get typing(): EditorView | null {
    return this.cell?.view ?? null;
  }
  get side(): Grid['align'][number] {
    const at = this.cell ?? this.chosen?.to;
    return at ? this.grid.align[at.col] : '';
  }
  private get fixed(): boolean {
    return this.note.state.readOnly;
  }
  /** Where the table stands in the note now. */
  place(): { from: number; to: number } | null {
    if (!this.dom.isConnected) return null;
    const from = this.note.posAtDOM(this.dom);
    return this.note.state.sliceDoc(from, from + this.source.length) === this.source ? { from, to: from + this.source.length } : null;
  }

  // ── Filtered ──

  /** Which of the note's tables it is, for what it was asked: its heading, and how many before it have the same. */
  private name(): string {
    const place = this.place();
    const head = (this.source.split('\n').find((l) => !isTableNote(l)) ?? '').trim();
    let alike = 0;
    if (place) for (let n = this.note.state.doc.lineAt(place.from).number - 1; n > 0; n--) if (this.note.state.doc.line(n).text.trim() === head) alike++;
    return `${this.grid.rows[0].map((c) => plainText(cellParts(c).words).trim()).join('|')}\n${alike}`;
  }
  /** Whether it has rows enough to be worth filtering. */
  get long(): boolean {
    return lastRow(this.grid) > 2;
  }
  /** The bar over it: words, a column's values, least and most, and an order to look at. */
  async ask(fresh = true): Promise<void> {
    if (this.asking) return this.asking.focus();
    const { Asking } = await import('../parts/make/asking');
    if (this.asking || !this.dom.isConnected) return;
    this.asking = new Asking({
      path: this.path,
      key: this.name(),
      under: this.room,
      table: () => this.table,
      rows: () => this.grid.rows.slice(0, lastRow(this.grid)),
      totals: () => Object.entries(this.grid.totals).filter(([, kind]) => kind === 'total').map(([col]) => Number(col)),
      laid: (rows) => {
        this.shown = rows && [0, ...rows];
        this.choose(null);
        if (this.cell && !this.rows.includes(this.cell.row)) this.shut();
      },
      drawn: () => (this.stand(), this.note.requestMeasure()),
      busy: () => (this.cell?.view.hasFocus ? this.cell.row : null),
      sort: this.fixed ? undefined : (col, down) => this.put(sortRows(this.grid, col, down)),
      shut: () => ((this.asking = null), this.note.requestMeasure(), !this.fixed && this.open({ row: this.cards ? 1 : 0, col: 0 })),
    }, fresh);
  }
  /** The rows that can be seen, from the top. */
  private get rows(): readonly number[] {
    return this.shown ?? this.grid.rows.map((_r, i) => i);
  }
  /** The row that shows so many places further down (or up); null past the ends. */
  private near(row: number, by: number): number | null {
    const at = this.rows.indexOf(row) + by;
    return this.rows[at] ?? null;
  }
  /** Cells changed together: the ones of rows that show, and no row that is put away. */
  private change(what: (cell: string) => string, from: Spot, to: Spot): Grid {
    const rows = new Set(this.between(from, to));
    return setCells(this.grid, (c, row) => (rows.has(row) ? what(c) : c), { row: 0, col: Math.min(from.col, to.col) }, { row: this.grid.rows.length - 1, col: Math.max(from.col, to.col) });
  }
  /** The rows that show from one to another, as they stand. */
  private between(from: Spot, to: Spot): number[] {
    const at = (row: number) => {
      const nth = this.rows.indexOf(row);
      return nth >= 0 ? nth : row <= 0 ? 0 : this.rows.length - 1;
    };
    const [a, b] = [at(from.row), at(to.row)];
    return this.rows.slice(Math.min(a, b), Math.max(a, b) + 1);
  }

  // ── Drawing ──

  private draw(): void {
    const g = this.grid;
    const names = g.rows[0].map((c) => plainText(cellParts(c).words));
    const said = g.rows.slice(1).map((r) => r.map(cellSays));
    this.wordy = inCards(names, said);
    const table = document.createElement('table');
    if (g.widths) table.style.setProperty('--least', `${leastRoom(names, said, g.widths)}px`);
    const head = table.createTHead().insertRow();
    const body = table.createTBody();
    g.rows.forEach((r, row) => {
      const tr = row ? body.insertRow() : head;
      tr.dataset.row = String(row);
      r.forEach((_c, col) => {
        const td = document.createElement(row ? 'td' : 'th');
        td.dataset.row = String(row);
        td.dataset.col = String(col);
        if (!row) (td as HTMLTableCellElement).scope = 'col';
        tr.append(td);
        this.paint(td, { row, col });
      });
    });
    if (hasTotals(g)) table.dataset.totals = '';
    // A table with more to say than the page is wide: each cell says what it is, for when its row is a thing with facts.
    this.room.classList.toggle('nv-wordy', this.wordy);
    if (this.wordy) {
      this.room.dataset.needs = roomStep(names, said, g.widths);
      const long = longColumns(said);
      table.querySelectorAll('td').forEach((td) => {
        const col = Number(td.dataset.col);
        if (col) td.dataset.name = names[col] ?? '';
        // What is empty stands after what is said, so a thing's facts have no holes in them.
        if (col && !(said[Number(td.dataset.row) - 1]?.[col] ?? '')) td.dataset.none = '';
        if (long[col]) td.dataset.long = '';
        else if ((said[Number(td.dataset.row) - 1]?.[col] ?? '').length <= SHORT_CELL) td.dataset.short = '';
      });
    }
    this.widen(table, g.widths);
    this.table.replaceWith(table);
    this.table = table;
    this.fill(table);
  }
  /** Pictures and the like inside cells arrive after their words. */
  private fill(el: HTMLElement): void {
    if (el.querySelector('.nv-embed-note, img, .nv-math, .nv-embed')) void hydrate(el).then(() => this.note.requestMeasure());
  }
  private widen(table: HTMLTableElement, widths: number[] | null): void {
    table.querySelector('colgroup')?.remove();
    table.classList.toggle('has-widths', !!widths);
    if (!widths) return;
    const cols = document.createElement('colgroup');
    for (const w of widths) {
      const c = document.createElement('col');
      c.style.width = `${w}%`;
      cols.append(c);
    }
    table.prepend(cols);
  }
  private paint(td: HTMLElement, { row, col }: Spot): void {
    const { tick, words } = this.dress(td, { row, col });
    const said = words.replace(/\\\|/g, '|');
    td.classList.toggle('is-whole', !!row && this.grid.align.length <= 5 && said.length <= 12);
    td.innerHTML = renderInline(sayCell(said), { from: this.path });
    if (tick !== null) td.prepend(new CheckboxWidget(tick ? 'x' : ' ').toDOM());
    if (this.over || row) this.fill(td);
  }
  /** What belongs to the cell and not to its words: its colour and its side. */
  private dress(td: HTMLElement, { row, col }: Spot) {
    const parts = cellParts(this.grid.rows[row][col] ?? '');
    const look = parts.shade ? lookAttrs({ shade: parts.shade }) : null;
    td.classList.remove('nv-fill', 'is-own-fill');
    td.style.cssText = look?.style ?? '';
    if (look) td.classList.add(...look.class.split(' '));
    td.style.textAlign = this.grid.align[col];
    return parts;
  }
  private td(at: Spot): HTMLElement | null {
    return this.table.querySelector(`[data-row="${at.row}"][data-col="${at.col}"]`);
  }

  /** Whether this may be the same table, changed: another table's place on the page is never lent to it. */
  alike(source: string): boolean {
    if (source === this.source) return true;
    const g = readGrid(source);
    return !!g && (g.align.length === this.grid.align.length || Math.abs(g.align.length - this.grid.align.length) === 1) && (g.rows[0].some((c) => this.grid.rows[0].includes(c)) || g.rows.length === this.grid.rows.length);
  }
  /** The note's words for this table have changed: only what is different is drawn again. */
  take(source: string): void {
    if (source === this.source) return;
    const was = this.grid;
    const g = readGrid(source)!;
    this.source = source;
    this.grid = g;
    const shape = (x: Grid) => JSON.stringify([x.rows.length, x.align, x.widths, x.totals]);
    if (shape(was) !== shape(g)) {
      const at = this.cell;
      const keys = at?.view.hasFocus;
      this.draw();
      const td = at && this.td(at);
      if (at && td) {
        at.td = td;
        this.hold(at);
        if (keys) at.view.focus();
      } else if (at) this.shut();
      this.asking?.again([], true);
      this.choose(null);
      this.stand();
    } else {
      g.rows.forEach((r, row) => r.forEach((c, col) => {
        if (c === was.rows[row][col]) return;
        const td = this.td({ row, col });
        if (!td) return;
        if (same(this.cell, { row, col })) this.dress(td, { row, col });
        else this.paint(td, { row, col });
      }));
      this.asking?.again(g.rows.flatMap((r, row) => (row && r.some((c, col) => c !== was.rows[row][col]) && this.rows.includes(row) ? [row] : [])));
    }
    if (!this.cell) return;
    // The cell being typed in, when the change came from somewhere else (undo, another window).
    const { view, row, col } = this.cell;
    const now = g.rows[row][col];
    if (wordsCell(view.state.doc.toString()) === now) return;
    const change = diff(view.state.doc.toString(), cellWords(now));
    if (change) view.dispatch({ changes: change, selection: { anchor: change.from + change.insert.length }, annotations: [fromNote.of(true), settled.of(true)] });
  }
  gone(): void {
    onPage.get(this.note)?.delete(this);
    this.asking?.gone();
    this.asking = null;
    this.shut();
  }

  // ── The cell being typed in ──

  private hold(at: NonNullable<TableDesk['cell']>): void {
    at.td.classList.add('is-editing');
    at.td.classList.remove('is-whole');
    at.td.replaceChildren(at.view.dom);
  }
  open(at: Spot, put: Put = 'end'): void {
    if (this.fixed || !this.host) return;
    const spot = { row: Math.min(Math.max(0, at.row), this.grid.rows.length - 1), col: Math.min(Math.max(0, at.col), this.grid.align.length - 1) };
    if (!this.rows.includes(spot.row)) this.asking?.keep(spot.row);
    const td = this.td(spot);
    if (!td) return;
    this.choose(null);
    if (!same(this.cell, spot)) {
      this.shut();
      for (const other of onPage.get(this.note) ?? []) if (other !== this) other.shut();
      // The note's own caret stands in the same cell, for the tools that work on the note.
      const place = this.place();
      const inside = place && cellPlace(this.source, spot.row, spot.col);
      const head = place ? place.from + (inside?.from ?? 0) : 0;
      if (place && this.note.state.selection.main.head !== head) this.note.dispatch({ selection: { anchor: head }, annotations: settled.of(true) });
      const view = new EditorView({
        state: EditorState.create({ doc: cellWords(this.grid.rows[spot.row][spot.col]), extensions: [Prec.highest(this.cellKeys()), cellTick, this.host.inCell(this.note)] }),
      });
      view.contentDOM.setAttribute('aria-label', `${spot.row ? `Row ${spot.row}` : 'Heading'}, ${plainText(this.grid.rows[0][spot.col]) || `column ${spot.col + 1}`}`);
      this.cell = { ...spot, td, view };
      this.hold(this.cell);
    }
    const { view } = this.cell!;
    const length = view.state.doc.length;
    view.focus();
    if (put === 'start' || put === 'end') view.dispatch({ selection: { anchor: put === 'start' ? 0 : length }, scrollIntoView: true });
    else if (put === 'all') view.dispatch({ selection: { anchor: 0, head: length }, scrollIntoView: true });
    else if ('type' in put) view.dispatch({ changes: { from: 0, to: length, insert: put.type }, selection: { anchor: put.type.length }, userEvent: 'input.type' });
    else if (!('y' in put)) {
      const top = view.coordsAtPos(0);
      view.dispatch({ selection: { anchor: view.posAtCoords({ x: put.x, y: (top?.top ?? 0) + 5 }, false) } });
    } else view.contentDOM.dispatchEvent(new MouseEvent('mousedown', { clientX: put.x, clientY: put.y, button: 0, buttons: 1, detail: 1, bubbles: true, cancelable: true, view: window }));
    this.stand();
  }
  shut(): void {
    if (!this.cell) return;
    const { view, td, row, col } = this.cell;
    this.cell = null;
    td.classList.remove('is-editing');
    if (this.host?.tab) cellGone(this.host.tab, view);
    view.destroy();
    if (this.grid.rows[row]?.[col] !== undefined) this.paint(td, { row, col });
    this.stand();
  }
  /** What was typed in the cell, into the note. */
  private type(words: string, userEvent: string): void {
    const place = this.place();
    if (!this.cell || !place) return;
    const { row, col } = this.cell;
    const cell = wordsCell(words);
    if (cell === this.grid.rows[row][col]) return;
    const next = recount({ ...this.grid, rows: this.grid.rows.map((r, i) => (i === row ? r.map((c, j) => (j === col ? cell : c)) : r)) });
    const changes: { from: number; to: number; insert: string }[] = [];
    for (let r = 0; r < next.rows.length; r++) for (let c = 0; c < next.align.length; c++) {
      if (next.rows[r][c] === this.grid.rows[r][c]) continue;
      const at = cellPlace(this.source, r, c);
      if (!at) return this.put(next);
      const d = diff(this.source.slice(at.from, at.to), next.rows[r][c]);
      if (d) changes.push({ from: place.from + at.from + d.from, to: place.from + at.from + d.to, insert: d.insert });
    }
    const at = cellPlace(this.source, row, col);
    if (changes.length) this.note.dispatch({ changes, selection: { anchor: place.from + (at?.from ?? 0) }, userEvent, annotations: settled.of(true) });
  }
  /** The whole table written again, and where the caret goes after. */
  put(next: Grid, go?: Spot, how: Put = 'end'): void {
    const place = this.place();
    if (!place || this.fixed) return;
    const text = writeGrid(next);
    const d = diff(this.source, text);
    const at = go && cellPlace(text, go.row, go.col);
    const { note } = this;
    if (d) note.dispatch({ changes: { from: place.from + d.from, to: place.from + d.to, insert: d.insert }, ...(at ? { selection: { anchor: place.from + at.from } } : {}), userEvent: 'input.table', annotations: settled.of(true) });
    if (go) deskFrom(note, place.from)?.open(go, how);
    else deskFrom(note, place.from)?.stand();
  }

  // ── Keys ──

  private cellKeys(): Extension {
    const free = (v: EditorView) => completionStatus(v.state) !== 'active';
    const line = (v: EditorView, end: boolean): boolean => {
      const [now, edge] = [v.coordsAtPos(v.state.selection.main.head), v.coordsAtPos(end ? v.state.doc.length : 0)];
      return !now || !edge || Math.abs(now.top - edge.top) < 5;
    };
    const edge = (v: EditorView, end: boolean): boolean => {
      const { head, empty } = v.state.selection.main;
      if (!empty) return false;
      const [now, last] = [v.coordsAtPos(head), v.coordsAtPos(end ? v.state.doc.length : 0)];
      return head === (end ? v.state.doc.length : 0) || (!!now && !!last && Math.abs(now.left - last.left) < 1 && Math.abs(now.top - last.top) < 5);
    };
    const x = (v: EditorView) => v.coordsAtPos(v.state.selection.main.head)?.left ?? 0;
    const go = (fn: (v: EditorView) => unknown) => (v: EditorView) => (free(v) ? (fn(v), true) : false);
    return [
      keymap.of([
        { key: 'Tab', run: go(() => this.step(1)), shift: go(() => this.step(-1)) },
        { key: 'Enter', run: go(() => this.down()), shift: (v) => (v.dispatch(v.state.replaceSelection('\n'), { scrollIntoView: true, userEvent: 'input' }), true) },
        { key: 'Escape', run: go(() => this.cell && this.choose({ from: this.cell, to: this.cell }, true)) },
        { key: 'ArrowUp', run: (v) => free(v) && line(v, false) && (this.go(-1, x(v)), true) },
        { key: 'ArrowDown', run: (v) => free(v) && line(v, true) && (this.go(1, x(v)), true) },
        { key: 'ArrowLeft', run: (v) => edge(v, false) && (this.step(-1, 'end'), true) },
        { key: 'ArrowRight', run: (v) => edge(v, true) && (this.step(1, 'start', false), true) },
        { key: 'Shift-ArrowUp', run: (v) => line(v, false) && this.reach(-1, 0) },
        { key: 'Shift-ArrowDown', run: (v) => line(v, true) && this.reach(1, 0) },
        { key: 'Alt-ArrowUp', run: () => (this.carry(-1), true) },
        { key: 'Alt-ArrowDown', run: () => (this.carry(1), true) },
        { key: 'Mod-Home', run: () => this.far(false) },
        { key: 'Mod-End', run: () => this.far(true) },
        { key: 'Mod-z', run: () => this.back(undo), preventDefault: true },
        { key: 'Mod-y', run: () => this.back(redo), preventDefault: true },
        { key: 'Mod-Shift-z', run: () => this.back(redo), preventDefault: true },
        { key: 'Mod-a', run: (v) => v.state.selection.main.from === 0 && v.state.selection.main.to === v.state.doc.length && (this.all(), true) },
      ]),
      EditorView.updateListener.of((u) => {
        if (!u.docChanged || u.transactions.some((tr) => tr.annotation(fromNote))) return;
        const event = u.transactions.map((tr) => tr.annotation(Transaction.userEvent)).find(Boolean) ?? 'input';
        this.type(u.state.doc.toString(), event);
      }),
      EditorView.domEventHandlers({
        paste: (e) => {
          const cells = clipCells(e.clipboardData);
          if (!cells || !this.cell) return false;
          e.preventDefault();
          e.stopPropagation();
          this.put(putCells(this.grid, this.cell, cells), this.cell);
          return true;
        },
      }),
    ];
  }
  /** Undone or put back in the note: the caret goes where that was. */
  private back(what: typeof undo): boolean {
    const { note } = this;
    // On a free page the note says where the caret goes, which may be another box.
    if (note.state.facet(within)) return stepBack(note, what);
    if (!what(note)) return true;
    const at = tableOver(note.state, note.state.selection.main.head);
    if (at) enterAt(note);
    else {
      this.shut();
      note.focus();
    }
    return true;
  }
  /** To the next cell, or the one before; past the last, a new row. */
  private step(by: 1 | -1, put: Put = 'all', grow = true): void {
    if (!this.cell) return;
    const cols = this.grid.align.length;
    const n = this.cell.col + by;
    const row = this.near(this.cell.row, Math.floor(n / cols));
    if (row === null && by < 0) return this.leave(-1);
    // The totals work themselves out: Tab goes from the last cell above them to a new row, not into them.
    if (grow && by > 0 && (row === null || row >= lastRow(this.grid))) return this.put(addRow(this.grid, lastRow(this.grid)), { row: lastRow(this.grid), col: 0 });
    if (row === null) return this.leave(1);
    this.open({ row, col: (n + cols) % cols }, put);
  }
  /** Enter: the cell below. At the foot of the table, a new row; and from an empty new row, out of the table. */
  private down(): void {
    if (!this.cell) return;
    const { row, col } = this.cell;
    const last = lastRow(this.grid) - 1;
    if (row > last) return this.leave(1);
    const next = this.near(row, 1);
    if (next !== null && next <= last) return this.open({ row: next, col });
    if (row > 1 && this.grid.rows[row].every((c) => !c)) {
      const { note } = this;
      this.shut();
      this.put(dropRows(this.grid, row));
      const d = deskIn(note) ?? this;
      return d.leave(1);
    }
    this.put(addRow(this.grid, last + 1), { row: last + 1, col });
  }
  private go(by: 1 | -1, x: number): void {
    if (!this.cell) return;
    const row = this.near(this.cell.row, by);
    if (row === null) this.leave(by, x);
    else this.open({ row, col: this.cell.col }, { x });
  }
  /** Out of the table, to the line above or below; when there is none to write on, one is made. */
  leave(by: 1 | -1, x?: number): void {
    const place = this.place();
    const { note } = this;
    if (!place) return;
    this.choose(null);
    this.shut();
    const { doc } = note.state;
    const last = doc.lineAt(place.to);
    const first = doc.lineAt(place.from);
    let spec: TransactionSpec;
    if (by > 0) {
      const next = last.number < doc.lines ? doc.line(last.number + 1) : null;
      if (!next) spec = { changes: { from: place.to, insert: '\n\n' }, selection: { anchor: place.to + 2 }, annotations: settled.of(true) };
      else if (next.text.trim()) spec = { changes: { from: place.to, insert: '\n' }, selection: { anchor: place.to + 1 }, annotations: settled.of(true) };
      else {
        // The empty line that ends a table belongs to it; the one after it, when that is empty too, is where words go.
        const after = next.number < doc.lines ? doc.line(next.number + 1) : null;
        spec = { selection: { anchor: after ? after.from : next.from } };
      }
    } else {
      const before = first.number > 1 ? doc.line(first.number - 1) : null;
      const shut = before && /^(?:---|\.\.\.)\s*$/.test(before.text) && /^---\s*$/.test(doc.line(1).text);
      if (!before || shut) spec = { changes: { from: place.from, insert: '\n\n' }, selection: { anchor: place.from }, annotations: settled.of(true) };
      else spec = { selection: { anchor: before.to } };
    }
    note.dispatch({ ...spec, scrollIntoView: true });
    if (x !== undefined && !spec.changes) {
      const row = note.coordsAtPos(note.state.selection.main.head);
      const at = row && note.posAtCoords({ x, y: (row.top + row.bottom) / 2 });
      if (at !== null && at !== undefined && !tableOver(note.state, at)) note.dispatch({ selection: { anchor: at } });
    }
    note.focus();
  }
  /** Ctrl+Home and Ctrl+End are the note's own, from inside a cell too. Where the table is the last thing, a line is made. */
  private far(end: boolean): boolean {
    const place = this.place();
    const { note } = this;
    if (!place) return false;
    if (end && !/\S/.test(note.state.doc.sliceString(place.to))) return this.leave(1), true;
    this.choose(null);
    this.shut();
    note.dispatch({ selection: { anchor: end ? note.state.doc.length : 0 }, scrollIntoView: true });
    note.focus();
    return true;
  }
  private carry(by: 1 | -1): void {
    // Up and down mean nothing while some rows are put away or in another order.
    if (!this.cell || this.shown) return;
    const { row, col } = this.cell;
    const next = moveRow(this.grid, row, row + by);
    if (next !== this.grid && row + by >= 1 && row + by < lastRow(this.grid)) this.put(next, { row: row + by, col });
  }

  // ── Several cells at once ──

  private choose(cells: TableDesk['chosen'], keys = false): void {
    if (!cells && !this.chosen) return;
    this.chosen = cells;
    if (cells) {
      const { from, to } = cells;
      this.shut();
      this.chosen = { from: { row: from.row, col: from.col }, to: { row: to.row, col: to.col } };
      if (keys) this.dom.focus({ preventScroll: true });
    }
    const box = this.box();
    const rows = new Set(box?.rows);
    this.table.querySelectorAll<HTMLElement>('td, th').forEach((td) => {
      const col = Number(td.dataset.col);
      td.classList.toggle('is-chosen', !!box && rows.has(Number(td.dataset.row)) && col >= box.from.col && col <= box.to.col);
    });
    this.stand();
  }
  /** The cells chosen: the first and the last of them as they stand, and the rows from one to the other. */
  private box(): { from: Spot; to: Spot; rows: number[] } | null {
    if (!this.chosen) return null;
    const { from: a, to: b } = this.chosen;
    const rows = this.between(a, b);
    return { from: { row: rows[0], col: Math.min(a.col, b.col) }, to: { row: rows.at(-1)!, col: Math.max(a.col, b.col) }, rows };
  }
  private reach(rows: number, cols: number): boolean {
    const from = this.chosen?.from ?? this.cell;
    const to = this.chosen?.to ?? this.cell;
    if (!from || !to) return false;
    const next = { row: this.near(to.row, rows) ?? to.row, col: Math.min(Math.max(0, to.col + cols), this.grid.align.length - 1) };
    this.choose({ from: { row: from.row, col: from.col }, to: next }, true);
    this.td(next)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }
  private all(): void {
    this.choose({ from: { row: 0, col: 0 }, to: { row: this.rows.at(-1)!, col: this.grid.align.length - 1 } }, true);
  }
  private keyOnCells(e: KeyboardEvent): void {
    if (e.target !== this.dom || !this.chosen) return;
    const at = this.chosen.to;
    const mod = e.ctrlKey || e.metaKey;
    const move = (rows: number, cols: number) => {
      if (e.shiftKey) return void this.reach(rows, cols);
      const row = this.near(at.row, rows);
      if (row === null) return this.leave(rows < 0 ? -1 : 1);
      const next = { row, col: Math.min(Math.max(0, at.col + cols), this.grid.align.length - 1) };
      this.choose({ from: next, to: next }, true);
      this.td(next)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    if (e.key === 'ArrowUp') move(-1, 0);
    else if (e.key === 'ArrowDown') move(1, 0);
    else if (e.key === 'ArrowLeft') move(0, -1);
    else if (e.key === 'ArrowRight') move(0, 1);
    else if (e.key === 'Escape') this.leave(1);
    else if (e.key === 'Enter' || e.key === 'F2') this.open(at);
    else if (e.key === 'Tab') this.open(at), this.step(e.shiftKey ? -1 : 1);
    else if (e.key === 'Delete' || e.key === 'Backspace') this.clear();
    else if (mod && (e.key === 'Home' || e.key === 'End')) this.far(e.key === 'End');
    else if (mod && e.key.toLowerCase() === 'a') this.all();
    else if (mod && e.key.toLowerCase() === 'z') this.back(e.shiftKey ? redo : undo);
    else if (mod && e.key.toLowerCase() === 'y') this.back(redo);
    else if (e.key.length === 1 && !mod && !e.altKey) this.open(at, { type: e.key });
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  private clear(): void {
    const box = this.box();
    if (!box) return;
    const kept = this.chosen;
    // The colour of a cell stays when its words go, as in a spreadsheet.
    this.put(this.change((c) => shadeCell('', cellParts(c).shade), box.from, box.to));
    this.choose(kept, true);
  }
  private clip(kind: 'copy' | 'cut' | 'paste', e: ClipboardEvent): void {
    const box = this.box();
    if (e.target !== this.dom || !box || !e.clipboardData) return;
    e.preventDefault();
    e.stopPropagation();
    if (kind === 'paste') {
      const cells = clipCells(e.clipboardData) ?? [[wordsCell(e.clipboardData.getData('text/plain'))]];
      const many = cells.length === 1 && cells[0].length === 1;
      return this.put(many ? this.change(() => cells[0][0], box.from, box.to) : this.shown ? this.pasted(box, cells) : putCells(this.grid, box.from, cells), box.from);
    }
    e.clipboardData.setData('text/plain', cellsTabbed({ ...this.grid, rows: box.rows.map((r) => this.grid.rows[r]) }, { row: 0, col: box.from.col }, { row: box.rows.length - 1, col: box.to.col }));
    const rows = box.rows.map((row) => `<tr>${this.grid.align.slice(box.from.col, box.to.col + 1).map((_a, i) => `<td>${this.td({ row, col: box.from.col + i })?.innerHTML ?? ''}</td>`).join('')}</tr>`);
    e.clipboardData.setData('text/html', `<table>${rows.join('')}</table>`);
    if (kind === 'cut') this.clear();
  }

  /** Cells pasted while it is filtered: each into the next row that shows, and what is past the last left out. */
  private pasted(box: { from: Spot }, cells: readonly (readonly string[])[]): Grid {
    const start = this.rows.indexOf(box.from.row);
    return cells.reduce<Grid>((g, line, i) => {
      const row = this.rows[start + i];
      return row === undefined ? g : line.reduce<Grid>((h, cell, c) => (box.from.col + c < h.align.length ? setCells(h, () => cell, { row, col: box.from.col + c }, { row, col: box.from.col + c }) : h), g);
    }, this.grid);
  }

  // ── The pointer ──

  private spotAt(target: EventTarget | null): Spot | null {
    const td = (target as HTMLElement | null)?.closest?.<HTMLElement>('td, th');
    return td && this.table.contains(td) && td.dataset.row ? { row: Number(td.dataset.row), col: Number(td.dataset.col) } : null;
  }
  private press(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const at = this.spotAt(target);
    if (this.cell?.view.dom.contains(target)) {
      if (e.button === 0 && !(e.target as HTMLElement).closest('.cm-nv-checkbox')) this.sweep(this.cell);
      return;
    }
    if (!at || target.closest('.nv-tb')) return;
    if (e.button === 2) {
      const box = this.box();
      if (!(box?.rows.includes(at.row) && at.col >= box.from.col && at.col <= box.to.col)) this.open(at);
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();
    const link = target.closest<HTMLAnchorElement>('a');
    const newTab = e.ctrlKey || e.metaKey;
    if (link) {
      if (link.classList.contains('internal-link')) this.host?.openLink(link.dataset.href ?? '', newTab);
      else if (/^(?:https?:|mailto:)/i.test(link.getAttribute('href') ?? '')) this.host?.openUrl(link.getAttribute('href')!);
      return;
    }
    if (target.closest('.cm-nv-checkbox')) {
      if (!this.fixed) this.put(setCells(this.grid, tickCell, at, at));
      return;
    }
    const from = this.chosen?.from ?? this.cell;
    if (e.shiftKey && from) return this.choose({ from, to: at }, true);
    // Filtered, a column's name asks for its values; Enter on it, or a second press, still writes in it.
    if (this.asking && !at.row && e.detail < 2) return void this.dom.addEventListener('click', () => this.asking?.column(at.col, this.td(at)!), { once: true });
    this.open(at, { x: e.clientX, y: e.clientY });
    this.sweep(at);
  }
  /** Dragged from one cell into another: every cell between them is chosen. */
  private sweep(start: Spot): void {
    const from = { row: start.row, col: start.col };
    const move = (e: MouseEvent) => {
      const at = this.spotAt(document.elementFromPoint(e.clientX, e.clientY));
      if (!at || (same(at, from) && !this.chosen) || same(at, this.chosen?.to)) return;
      this.choose({ from, to: at }, true);
      getSelection()?.removeAllRanges();
    };
    const up = () => (window.removeEventListener('mousemove', move, true), window.removeEventListener('mouseup', up, true));
    window.addEventListener('mousemove', move, true);
    window.addEventListener('mouseup', up, true);
  }
  private hoverLink(e: MouseEvent): void {
    const link = (e.target as HTMLElement).closest<HTMLElement>('a.internal-link');
    if (link && !this.cell?.view.dom.contains(link)) this.host?.hover(link.dataset.href ?? '', link, e.ctrlKey || e.metaKey);
  }

  // ── The grips ──

  private hands() {
    if (this.grips) return this.grips;
    const grip = (kind: string, name: string, icon: 'grip' | 'more' | 'plus' | 'filter' | null, down: (e: PointerEvent) => void) => {
      const el = make(icon ? 'button' : 'div', 'nv-tb');
      el.dataset.for = kind;
      if (icon) {
        (el as HTMLButtonElement).type = 'button';
        el.innerHTML = iconMarkup(icon, icon === 'plus' ? 12 : 15);
        el.tabIndex = -1;
        el.title = name;
        el.setAttribute('aria-label', name);
      }
      el.addEventListener('mousedown', (e) => (e.preventDefault(), e.stopPropagation()));
      el.addEventListener('pointerdown', (e) => e.button === 0 && down(e));
      this.dom.append(el);
      return el;
    };
    this.grips = {
      row: grip('row', 'Drag to move the row, press for more', 'grip', (e) => this.grab(e, 'row')),
      col: grip('col', 'Drag to move the column, press for more', 'more', (e) => this.grab(e, 'col')),
      addRow: grip('add-row', 'Add a row', 'plus', () => this.put(addRow(this.grid, lastRow(this.grid)), { row: lastRow(this.grid), col: 0 })),
      addCol: grip('add-col', 'Add a column', 'plus', () => this.put(addColumn(this.grid, this.grid.align.length), { row: 0, col: this.grid.align.length })),
      width: grip('width', '', null, (e) => this.pull(e)),
      gap: grip('gap', '', null, () => undefined),
      ask: grip('ask', 'Filter the table', 'filter', () => void this.ask()),
    };
    return this.grips;
  }
  private get cards(): boolean {
    return this.wordy && getComputedStyle(this.table).display === 'block';
  }
  private aim(e: PointerEvent): void {
    if (this.fixed || this.dom.dataset.moving) return;
    const at = this.spotAt(e.target);
    if (at) this.over = at;
    this.stand(e.clientX);
  }
  /** The grips by the cell the pointer (or the caret) is in. */
  private stand(x?: number): void {
    const at = this.over ?? this.cell ?? this.chosen?.to ?? null;
    if (!at || this.fixed) {
      delete this.dom.dataset.hands;
      return;
    }
    const td = this.td(at);
    if (!td) return;
    const g = this.hands();
    this.dom.dataset.hands = '';
    const box = this.dom.getBoundingClientRect();
    const [cell, table] = [td.getBoundingClientRect(), this.table.getBoundingClientRect()];
    const room = this.room.getBoundingClientRect();
    const put = (el: HTMLElement, left: number, top: number, size: { width?: number; height?: number } = {}) => {
      el.style.left = `${Math.round(left - box.left)}px`;
      el.style.top = `${Math.round(top - box.top)}px`;
      if (size.width !== undefined) el.style.width = `${Math.round(size.width)}px`;
      if (size.height !== undefined) el.style.height = `${Math.round(size.height)}px`;
    };
    const { cards } = this;
    const rowBox = td.parentElement!.getBoundingClientRect();
    put(g.row, room.left - 26, cards ? rowBox.top + 12 : cell.top + Math.min(cell.height, 40) / 2 - 12);
    g.row.hidden = at.row >= lastRow(this.grid);
    if (cards) put(g.col, cell.right - 22, cell.top - 2);
    else put(g.col, Math.min(Math.max(cell.left + cell.width / 2, room.left + 14), room.right - 14) - 14, table.top - 10);
    put(g.addRow, room.left, table.bottom + 3, { width: Math.min(table.width, room.width) });
    put(g.addCol, Math.min(table.right, room.right) + 4, table.top, { height: table.height });
    g.ask.hidden = !!this.asking || !this.long;
    put(g.ask, Math.min(table.right, room.right) - 26, table.top - 26);
    // The line between two columns, when the pointer is on it.
    const cells = [...(this.table.rows[0]?.cells ?? [])];
    const near = cards || x === undefined ? -1 : cells.slice(0, -1).findIndex((c) => Math.abs(c.getBoundingClientRect().right - x) < 6);
    g.width.hidden = near < 0 && !this.dom.dataset.moving;
    if (near >= 0) {
      put(g.width, cells[near].getBoundingClientRect().right - 5, table.top, { height: table.height });
      g.width.dataset.col = String(near);
    }
    g.gap.hidden = !this.dom.dataset.moving;
  }

  private grab(e: PointerEvent, kind: 'row' | 'col'): void {
    const at = this.over ?? this.cell ?? this.chosen?.to;
    if (!at) return;
    const grip = e.currentTarget as HTMLElement;
    const { row, col } = at;
    const start = kind === 'row' ? e.clientY : e.clientX;
    const lines = kind === 'row' ? [...this.table.rows].slice(1, lastRow(this.grid)).map((r) => r.getBoundingClientRect()) : [...this.table.rows[0].cells].map((c) => c.getBoundingClientRect());
    const table = this.table.getBoundingClientRect();
    const box = this.dom.getBoundingClientRect();
    const canMove = kind === 'row' ? row > 0 && !this.shown : !this.cards;
    let gap: number | null = null;
    grip.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const now = kind === 'row' ? m.clientY : m.clientX;
      if (!canMove || (gap === null && Math.abs(now - start) < 5)) return;
      gap = lines.findIndex((r) => now < (kind === 'row' ? r.top + r.height / 2 : r.left + r.width / 2));
      if (gap < 0) gap = lines.length;
      this.dom.dataset.moving = kind;
      const { gap: line } = this.hands();
      line.hidden = false;
      const edge = gap < lines.length ? lines[gap] : lines.at(-1)!;
      const to = kind === 'row' ? (gap < lines.length ? edge.top : edge.bottom) : gap < lines.length ? edge.left : edge.right;
      Object.assign(line.style, kind === 'row' ? { left: `${table.left - box.left}px`, top: `${to - box.top - 1}px`, width: `${table.width}px`, height: '2px' } : { left: `${to - box.left - 1}px`, top: `${table.top - box.top}px`, width: '2px', height: `${table.height}px` });
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      delete this.dom.dataset.moving;
      if (gap === null) return this.menu(kind, { row, col }, grip);
      const from = kind === 'row' ? row - 1 : col;
      const to = gap > from ? gap - 1 : gap;
      this.over = null;
      if (to !== from) this.put(kind === 'row' ? moveRow(this.grid, row, to + 1) : moveColumn(this.grid, col, to), kind === 'row' ? { row: to + 1, col } : { row, col: to });
      else this.stand();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  }
  /** A column made wider or narrower: the one beside it gives or takes the room. */
  private pull(e: PointerEvent): void {
    const line = e.currentTarget as HTMLElement;
    const col = Number(line.dataset.col);
    const cells = [...this.table.rows[0].cells].map((c) => c.getBoundingClientRect().width);
    const all = cells.reduce((a, b) => a + b, 0);
    const least = Math.min(48, cells[col], cells[col + 1]);
    let widths: number[] | null = null;
    const left = line.offsetLeft;
    line.setPointerCapture(e.pointerId);
    this.dom.dataset.moving = 'width';
    const move = (m: PointerEvent) => {
      const by = Math.min(Math.max(m.clientX - e.clientX, least - cells[col]), cells[col + 1] - least);
      const px = cells.map((w, i) => (i === col ? w + by : i === col + 1 ? w - by : w));
      widths = px.map((w) => Math.round((w / all) * 1000) / 10);
      this.widen(this.table, widths);
      line.style.left = `${left + by}px`;
    };
    const up = () => {
      line.removeEventListener('pointermove', move);
      line.removeEventListener('pointerup', up);
      line.removeEventListener('pointercancel', up);
      delete this.dom.dataset.moving;
      if (widths) this.put({ ...this.grid, widths });
      this.stand();
    };
    line.addEventListener('pointermove', move);
    line.addEventListener('pointerup', up);
    line.addEventListener('pointercancel', up);
  }

  // ── Menus ──

  private colours(from: Spot, to: Spot, after?: Spot): MenuItem[] {
    const put = (hex?: string) => this.put(this.change((c) => shadeCell(c, hex), from, to), after);
    return [...FILL_COLOURS.map((c): MenuItem => ({ label: c.label, swatch: c.id === 'yellow' ? 'var(--hi)' : `var(--hi-${c.id})`, run: () => put(c.hex) })), { separator: true }, { label: 'No colour', run: () => put() }];
  }
  private rowItems(at: Spot): MenuItem[] {
    const g = this.grid;
    const last = lastRow(g);
    const { row, col } = at;
    const own = row > 0 && row < last;
    return [
      { label: 'Add a row above', icon: 'plus', disabled: !row, run: () => this.put(addRow(g, row), { row, col }) },
      { label: 'Add a row below', icon: 'plus', run: () => this.put(addRow(g, row + 1), { row: Math.min(row + 1, last), col }) },
      { label: 'Another row like this', icon: 'copy', disabled: !own, run: () => this.put(addRow(g, row + 1, g.rows[row]), { row: row + 1, col }) },
      { separator: true },
      { label: 'Move it up', icon: 'chevronUp', hotkey: 'Alt+Up', disabled: !own || row < 2 || !!this.shown, run: () => this.put(moveRow(g, row, row - 1), { row: row - 1, col }) },
      { label: 'Move it down', icon: 'chevronDown', hotkey: 'Alt+Down', disabled: !own || row > last - 2 || !!this.shown, run: () => this.put(moveRow(g, row, row + 1), { row: row + 1, col }) },
      { label: 'Colour the row', icon: 'highlight', submenu: this.colours({ row, col: 0 }, { row, col: g.align.length - 1 }, at) },
      { separator: true },
      { label: 'Delete the row', icon: 'trash', danger: true, disabled: !own, run: () => this.put(dropRows(g, row), { row: Math.min(row, Math.max(0, lastRow(g) - 2)), col }) },
    ];
  }
  private colItems(at: Spot): MenuItem[] {
    const g = this.grid;
    const { row, col } = at;
    const cols = g.align.length;
    const side = (a: Grid['align'][number]) => () => this.put(alignColumn(g, col, a), at);
    return [
      { label: 'Filter by this column', icon: 'filter', run: () => void this.ask(false).then(() => this.asking?.column(col, this.cards ? this.dom : this.td({ row: 0, col })!)) },
      { label: 'Sort by this column', icon: 'sort', submenu: [
        { label: 'Smallest, earliest or A first', run: () => this.put(sortRows(g, col), at) },
        { label: 'Largest, latest or Z first', run: () => this.put(sortRows(g, col, true), at) },
      ] },
      { label: 'Work it out at the foot', icon: 'sum', submenu: [
        ...TOTALS.map((t): MenuItem => ({ label: t.name, checked: g.totals[col] === t.id, run: () => this.put(setTotal(g, col, t.id), at) })),
        { separator: true },
        { label: 'Nothing', disabled: !g.totals[col], run: () => this.put(setTotal(g, col, null), { row: Math.min(row, lastRow(g) - 1), col }) },
      ] },
      { label: 'Line up', icon: 'alignLeft', submenu: [
        { label: 'Left', icon: 'alignLeft', checked: g.align[col] === 'left', run: side('left') },
        { label: 'Centre', icon: 'alignCenter', checked: g.align[col] === 'center', run: side('center') },
        { label: 'Right', icon: 'alignRight', checked: g.align[col] === 'right', run: side('right') },
      ] },
      { label: 'Colour the column', icon: 'highlight', submenu: this.colours({ row: 0, col }, { row: g.rows.length - 1, col }, at) },
      { label: 'Tick-boxes in this column', icon: 'task', run: () => {
        const rows = this.rows.filter((r) => r && r < lastRow(g));
        const on = rows.some((r) => cellParts(g.rows[r][col]).tick === null);
        if (rows.length) this.put(this.change((c) => tickBox(c, on), { row: rows[0], col }, { row: rows.at(-1)!, col }), at);
      } },
      { separator: true },
      { label: 'Add a column to the left', icon: 'plus', run: () => this.put(addColumn(g, col), { row, col }) },
      { label: 'Add a column to the right', icon: 'plus', run: () => this.put(addColumn(g, col + 1), { row, col: col + 1 }) },
      { label: 'Move it left', icon: 'back', disabled: !col, run: () => this.put(moveColumn(g, col, col - 1), { row, col: col - 1 }) },
      { label: 'Move it right', icon: 'forward', disabled: col >= cols - 1, run: () => this.put(moveColumn(g, col, col + 1), { row, col: col + 1 }) },
      { label: 'Widths that suit the words', icon: 'table', disabled: !g.widths, run: () => this.put({ ...g, widths: null }, at) },
      { separator: true },
      { label: 'Delete the column', icon: 'trash', danger: true, disabled: cols < 2, run: () => this.put(dropColumn(g, col), { row: Math.min(row, lastRow(dropColumn(g, col)) - 1), col: Math.max(0, Math.min(col, cols - 2)) }) },
    ];
  }
  private menu(kind: 'row' | 'col', at: Spot, by: HTMLElement): void {
    this.choose(kind === 'row' ? { from: { row: at.row, col: 0 }, to: { row: at.row, col: this.grid.align.length - 1 } } : { from: { row: 0, col: at.col }, to: { row: this.rows.at(-1)!, col: at.col } }, true);
    openMenu(by, kind === 'row' ? this.rowItems(at) : this.colItems(at));
  }
  /** The whole table's own choices, for a right click in it. */
  items(): MenuItem[] {
    const box = this.box();
    const at = this.cell ?? box?.from ?? this.over;
    if (this.fixed) return this.long ? [{ label: 'Filter the table', icon: 'filter', run: () => void this.ask() }] : [];
    if (!at) return [];
    const spot = { row: at.row, col: at.col };
    const g = this.grid;
    return [
      { label: box && !same(box.from, box.to) ? 'Colour these cells' : 'Colour the cell', icon: 'highlight', submenu: this.colours(box?.from ?? spot, box?.to ?? spot, box ? undefined : spot) },
      { label: 'Tick-box in the cell', icon: 'task', checked: cellParts(g.rows[spot.row][spot.col]).tick !== null, run: () => this.put(setCells(g, (c) => tickBox(c), spot, spot), spot) },
      { label: 'Row', icon: 'grip', submenu: this.rowItems(spot) },
      { label: 'Column', icon: 'table', submenu: this.colItems(spot) },
      { separator: true },
      { label: 'Filter the table', icon: 'filter', disabled: !this.long, run: () => void this.ask() },
      ...this.ways(),
      { label: 'Turn it into a table of notes', icon: 'notes', disabled: lastRow(g) < 2, run: () => this.toNotes() },
      { label: 'Delete the table', icon: 'trash', danger: true, run: () => this.drop() },
    ];
  }
  /** The drawings this table can be shown as. Its rows go into the drawing as they stand, and come back the same way. */
  private ways(): MenuItem[] {
    const place = this.place();
    if (!place) return [];
    const { note } = this;
    const source = note.state.sliceDoc(place.from, place.to);
    const kinds = waysToShow(source);
    return kinds.length ? [{ label: 'Show it as a drawing', icon: 'chart', submenu: kinds.map((k): MenuItem => ({ label: figureKind(k).name, run: () => {
      const at = this.place();
      if (at && note.state.sliceDoc(at.from, at.to) === source) note.dispatch({ changes: { from: at.from, to: at.to, insert: figureBlock(k, source) }, userEvent: 'input', annotations: settled.of(true) });
    } })) }] : [];
  }
  private toNotes(): void {
    const { note } = this;
    const from = this.place()?.from;
    const cells = this.grid.rows.slice(0, lastRow(this.grid)).map((r) => r.map((c) => {
      const { tick, words } = cellParts(c);
      return tick === null || plainText(words) ? cellWords(words).split('\n').map(plainText).join('\n') : tick ? 'true' : 'false';
    }));
    this.host?.toNotes(cells, (view) => {
      // Still there and the same: the notes stand where the table was. The table itself is one undo away.
      const place = this.place();
      if (!place || place.from !== from) return null;
      const was = note.state.sliceDoc(place.from, place.to);
      note.dispatch({ changes: { from: place.from, to: place.to, insert: view }, userEvent: 'input', annotations: settled.of(true) });
      return () => {
        const at = note.state.doc.toString().indexOf(view);
        if (at >= 0) note.dispatch({ changes: { from: at, to: at + view.length, insert: was }, userEvent: 'input', annotations: settled.of(true) });
      };
    });
  }
  drop(): void {
    const place = this.place();
    const { note } = this;
    if (!place || this.fixed) return;
    this.shut();
    note.dispatch({ changes: { from: place.from, to: place.to }, selection: { anchor: place.from }, userEvent: 'delete', annotations: settled.of(true) });
    note.focus();
  }

  /** What the keys and the find box ask for by name (commands.ts). */
  act(what: string): boolean {
    const at = this.cell ?? this.chosen?.to;
    if (!at || this.fixed) return false;
    const g = this.grid;
    const { row, col } = at;
    if (what === 'format') return this.put(g, { row, col }), true;
    if (what.startsWith('align-')) return this.put(alignColumn(g, col, what.slice(6) as Grid['align'][number]), { row, col }), true;
    if (what === 'sort-up' || what === 'sort-down') return this.put(sortRows(g, col, what === 'sort-down'), { row, col }), true;
    if (what === 'total') return this.put(setTotal(g, col, g.totals[col] ? null : 'total'), { row: Math.min(row, lastRow(g) - 1), col }), true;
    if (what === 'tick') return this.put(setCells(g, (c) => tickBox(c), at, at), { row, col }), true;
    if (what === 'to-notes') return this.toNotes(), true;
    if (what === 'delete') return this.drop(), true;
    const named: Record<string, [MenuItem[], string]> = {
      'row-below': [this.rowItems({ row, col }), 'Add a row below'],
      'row-above': [this.rowItems({ row, col }), 'Add a row above'],
      'delete-row': [this.rowItems({ row, col }), 'Delete the row'],
      'col-right': [this.colItems({ row, col }), 'Add a column to the right'],
      'col-left': [this.colItems({ row, col }), 'Add a column to the left'],
      'delete-col': [this.colItems({ row, col }), 'Delete the column'],
    };
    const [items, label] = named[what] ?? [[], ''];
    const item = items.find((i) => 'label' in i && i.label === label);
    if (!item || !('run' in item) || item.disabled) return false;
    item.run?.();
    return true;
  }
  /** The last row that shows. */
  get foot(): number {
    return this.rows.at(-1)!;
  }
  /** The column nearest a place across the page. */
  columnAt(x: number): number {
    const at = [...(this.table.rows[0]?.cells ?? [])].findIndex((c) => x < c.getBoundingClientRect().right);
    return this.cards || at < 0 ? 0 : at;
  }
  /** Shown where a search found something. */
  show(at: number): void {
    const spot = spotOver(this.source, at);
    if (!this.rows.includes(spot.row)) this.asking?.keep(spot.row);
    const td = this.td(spot);
    if (!td || td.classList.contains('is-found')) return;
    this.table.querySelectorAll('.is-found').forEach((x) => x.classList.remove('is-found'));
    td.classList.add('is-found');
    td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  unshow(): void {
    this.table.querySelectorAll('.is-found').forEach((x) => x.classList.remove('is-found'));
  }
}

/** Cells on the clipboard: a spreadsheet's or a page's table, or words with tabs between them. */
export function clipCells(data: DataTransfer | null): string[][] | null {
  const html = data?.getData('text/html') ?? '';
  if (/<table[\s>]/i.test(html)) {
    const cells = htmlCells(html);
    if (cells) return cells.map((r) => r.map(wordsCell));
  }
  return html && !/<table[\s>]/i.test(html) ? null : tabbedCells(data?.getData('text/plain') ?? '');
}

// ── The note's own caret, and the table's place among its lines ──

/** A tick-box at the start of a cell. */
class CellTick {
  box: DecorationSet;
  constructor(view: EditorView) {
    this.box = CellTick.of(view.state);
  }
  update(u: { docChanged: boolean; state: EditorState }): void {
    if (u.docChanged) this.box = CellTick.of(u.state);
  }
  static of(state: EditorState): DecorationSet {
    const m = /^\[([ xX])\](?=\s|$) ?/.exec(state.doc.line(1).text);
    return m ? Decoration.set([Decoration.replace({ widget: new CheckboxWidget(m[1] === ' ' ? ' ' : 'x') }).range(0, m[0].length)]) : Decoration.none;
  }
}
const cellTick = ViewPlugin.fromClass(CellTick, { decorations: (p) => p.box, provide: (p) => EditorView.atomicRanges.of((view) => view.plugin(p)?.box ?? Decoration.none) });

/** The note's caret is in a table: the cell there has the keys. */
export function enterAt(view: EditorView, put: Put = 'end'): boolean {
  const { head } = view.state.selection.main;
  const at = tableOver(view.state, head);
  const desk = at && deskFrom(view, at.from);
  if (!desk) return false;
  desk.open(spotOver(view.state.sliceDoc(at.from, at.to), head - at.from), put);
  return true;
}

const follows = ViewPlugin.fromClass(
  class {
    waiting = false;
    constructor(readonly view: EditorView) {}
    update(u: { selectionSet: boolean; docChanged: boolean; focusChanged: boolean; state: EditorState }): void {
      if (!u.selectionSet && !u.docChanged && !u.focusChanged) return;
      const { main } = u.state.selection;
      if (this.waiting || u.state.facet(rawTables)) return;
      const at = tableOver(u.state, main.from);
      if (!at && !deskIn(this.view)) return;
      this.waiting = true;
      requestAnimationFrame(() => {
        this.waiting = false;
        if (!this.view.dom.isConnected) return;
        const { main: now } = this.view.state.selection;
        const over = tableOver(this.view.state, now.from);
        for (const d of onPage.get(this.view) ?? []) d.unshow();
        if (!now.empty) {
          // Something found in a cell: the cell is lit, and stays as it is drawn.
          const desk = over && now.to <= over.to && deskFrom(this.view, over.from);
          if (desk) desk.show(now.from - over.from);
          return;
        }
        if (!this.view.hasFocus) return;
        if (over) enterAt(this.view);
        else deskIn(this.view)?.shut();
      });
    }
  },
);

/** The arrows go into a table and Backspace never joins a line to it. */
const intoTables = keymap.of(
  (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Delete'] as const).map((key) => ({
    key,
    run: (view: EditorView): boolean => {
      const { state } = view;
      const { main } = state.selection;
      if (!main.empty || state.selection.ranges.length > 1 || state.facet(rawTables)) return false;
      const line = state.doc.lineAt(main.head);
      const on = key === 'ArrowDown' || key === 'ArrowRight' || key === 'Delete';
      const beside = on ? line.number + 1 : line.number - 1;
      if (beside < 1 || beside > state.doc.lines) return false;
      let at = tableOver(state, state.doc.line(beside).from);
      let gap = false;
      if (!at && (key === 'Backspace' || key === 'Delete') && line.text.trim() && !state.doc.line(beside).text.trim()) {
        // The one empty line between a table and these words keeps them apart.
        const past = on ? beside + 1 : beside - 1;
        at = past >= 1 && past <= state.doc.lines ? tableOver(state, state.doc.line(past).from) : null;
        gap = true;
      }
      if (!at || (on ? at.from < line.to : at.to > line.from)) return false;
      const x = view.coordsAtPos(main.head)?.left ?? 0;
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        const next = view.moveVertically(main, on);
        if (state.doc.lineAt(next.head).number === line.number && next.head !== main.head && next.head !== (on ? line.to : line.from)) return false;
      } else if (main.head !== (on ? line.to : line.from)) return false;
      const desk = deskFrom(view, at.from);
      const g = readGrid(state.sliceDoc(at.from, at.to));
      if (!desk || !g) return false;
      // An empty line right after a table: Backspace takes the line away on its way in.
      if (key === 'Backspace' && !gap && !line.text.trim() && line.number === state.doc.lines && line.number > 1) view.dispatch({ changes: { from: line.from - 1, to: line.to }, userEvent: 'delete', annotations: settled.of(true) });
      const row = on ? 0 : desk.foot;
      const col = key === 'ArrowUp' || key === 'ArrowDown' ? desk.columnAt(x) : on ? 0 : g.align.length - 1;
      desk.open({ row, col }, key === 'ArrowUp' || key === 'ArrowDown' ? { x } : on ? 'start' : 'end');
      return true;
    },
  })),
);

/** A line written straight after a table would be one more of its rows, and one straight before it would undo it: an empty
 *  line stays between them. */
const apart = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.annotation(settled) || !tr.annotation(Transaction.userEvent) || tr.isUserEvent('undo') || tr.isUserEvent('redo') || tr.startState.facet(rawTables)) return tr;
  const { startState } = tr;
  const spans = new Map<number, { from: number; to: number }>();
  tr.changes.iterChangedRanges((fromA, toA) => {
    const [a, b] = [startState.doc.lineAt(fromA).number, startState.doc.lineAt(toA).number];
    for (let n = Math.max(1, a - 2); n <= Math.min(startState.doc.lines, b + 2); n++) {
      const at = startState.doc.line(n).text.includes('|') ? tableOver(startState, startState.doc.line(n).from) : null;
      if (at && (at.to < fromA || at.from > toA)) spans.set(at.from, at);
    }
  });
  if (!spans.size) return tr;
  const doc = tr.newDoc;
  const add: { from: number; insert: string }[] = [];
  for (const { from, to } of spans.values()) {
    const [first, last] = [doc.lineAt(tr.changes.mapPos(from, 1)), doc.lineAt(tr.changes.mapPos(to, -1))];
    if (last.number < doc.lines && doc.line(last.number + 1).text.trim()) add.push({ from: last.to, insert: '\n' });
    if (first.number > 1 && doc.line(first.number - 1).text.trim() && !/^(?:---|\.\.\.)\s*$/.test(doc.line(first.number - 1).text)) add.push({ from: first.from - 1, insert: '\n' });
  }
  return add.length ? [tr, { changes: add, sequential: true }] : tr;
});

/** Below a table that ends the note: a press there makes a line to write on. */
const belowTables = EditorView.domEventHandlers({
  mousedown(e, view) {
    if (e.button !== 0 || view.state.readOnly || view.state.facet(rawTables) || (e.target as HTMLElement).closest('.cm-nv-table, .cm-line, .cm-nv-foot, .note-foot')) return false;
    const end = view.state.doc.length;
    const at = tableOver(view.state, end);
    const desk = at && deskFrom(view, at.from);
    if (!desk || e.clientY < desk.dom.getBoundingClientRect().bottom) return false;
    e.preventDefault();
    desk.leave(1);
    return true;
  },
});

export const tablesByHand: Extension = [follows, Prec.high(intoTables), apart, belowTables];

/** The cells of a table that has just been asked for. */
export const newTable = (cols = 3, rows = 2): string[][] => [Array.from({ length: cols }, (_, i) => `Column ${i + 1}`), ...Array.from({ length: rows }, () => Array.from({ length: cols }, () => ''))];

/** A new table where the caret is, with a line after it, and the caret in its first cell. */
export function putTable(view: EditorView, cells: readonly (readonly string[])[], at = { row: 0, col: 0 }): boolean {
  const { state } = view;
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  const empty = !line.text.trim();
  const from = empty ? line.from : line.to;
  const above = empty ? (line.number > 1 ? state.doc.line(line.number - 1).text : '') : line.text;
  const lead = (empty ? '' : '\n') + (above.trim() && !/^(?:---|\.\.\.)\s*$/.test(above) ? '\n' : '');
  const next = line.number < state.doc.lines ? state.doc.line(line.number + 1) : null;
  const text = writeGrid(gridOf(cells));
  const tail = !next ? '\n\n' : next.text.trim() ? '\n' : '';
  const place = cellPlace(text, at.row, at.col)!;
  const start = from + lead.length;
  view.dispatch({
    changes: { from, to: empty ? line.to : from, insert: lead + text + tail },
    selection: EditorSelection.cursor(start + place.from),
    scrollIntoView: true,
    userEvent: 'input',
    annotations: settled.of(true),
  });
  if (!view.state.facet(tableHost) || view.state.facet(rawTables)) return view.focus(), true;
  if (!enterAt(view, 'all')) {
    view.focus();
    requestAnimationFrame(() => enterAt(view, 'all'));
  }
  return true;
}

