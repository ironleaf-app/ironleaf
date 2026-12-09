// Outline mode (3.1 wave A, #2): in a note set to outline, every list item is a block. Tab and Shift+Tab move an item
// with everything under it, Alt+Up and Alt+Down move it among its neighbours, the chevron beside a bullet folds what
// is under it, Alt+. zooms in to one item (a breadcrumb leads back out) and Ctrl+Enter makes it a task or ticks it.
// The file stays a plain Markdown list (src/shared/outline.ts does the line work). Which notes are outlines is kept
// on this PC, per notes folder, so nothing is written into the note to say so.

import { completionStatus } from '@codemirror/autocomplete';
import { foldEffect, foldedRanges, foldService, indentUnit, unfoldEffect } from '@codemirror/language';
import { EditorSelection, Prec, RangeSet, RangeSetBuilder, StateEffect, StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, gutterLineClass, keymap, WidgetType, type DecorationSet } from '@codemirror/view';
import { ancestry, blockEnd, listIndentUnit, hasChildren, isListItem, itemOf, itemWords, LIST_ITEM, moveBlock, shiftBlock, toggleTaskLine } from '../../../shared/outline';

const STORE = 'nv-outline-notes';

function readSet(): Set<string> {
  try {
    const raw = localStorage.getItem(STORE);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

/** Whether a note is set to outline on this PC. */
export function isOutlineNote(path: string): boolean {
  return readSet().has(path);
}

function remember(path: string, on: boolean): void {
  const set = readSet();
  if (on) set.add(path);
  else set.delete(path);
  try {
    localStorage.setItem(STORE, JSON.stringify([...set].slice(-2000)));
  } catch {
    // Kept for this session only when the PC's storage is unavailable.
  }
}

interface Outline {
  on: boolean;
  /** The zoomed item's line start (mapped through edits), or null for the whole note. */
  zoom: number | null;
}

const setOutline = StateEffect.define<boolean>();
const setZoom = StateEffect.define<number | null>();

const outlineField = StateField.define<Outline>({
  create: () => ({ on: false, zoom: null }),
  update(value, tr) {
    let next = value;
    if (next.zoom !== null && tr.docChanged) next = { ...next, zoom: tr.changes.mapPos(next.zoom, -1) };
    for (const e of tr.effects) {
      if (e.is(setOutline)) next = { on: e.value, zoom: e.value ? next.zoom : null };
      if (e.is(setZoom)) next = { ...next, zoom: e.value };
    }
    // A zoomed item whose line stopped being a list item (deleted, unlisted) lets the whole note show again.
    if (next.zoom !== null && !isListItem(tr.state.doc.lineAt(Math.min(next.zoom, tr.state.doc.length)).text)) next = { ...next, zoom: null };
    return next;
  },
});

const linesOf = (state: EditorState) => state.doc.toString().split('\n');
const tabOf = (state: EditorState) => state.tabSize;

export function outlineOn(state: EditorState): boolean {
  return state.field(outlineField, false)?.on ?? false;
}

/** Outline mode on or off for this note (the command and Ctrl+Alt+O). */
export function toggleOutline(view: EditorView, path: string): boolean {
  const on = !outlineOn(view.state);
  remember(path, on);
  view.dispatch({ effects: setOutline.of(on) });
  return on;
}

/** The lines of the selection's list items, outermost first (each block once). */
function selectedItems(state: EditorState): number[] {
  const lines = linesOf(state);
  const sel = state.selection.main;
  const first = state.doc.lineAt(sel.from).number - 1;
  const last = state.doc.lineAt(sel.to).number - 1;
  const out: number[] = [];
  for (let i = first; i <= last; i++) {
    const item = itemOf(lines, i, tabOf(state));
    if (item < 0 || out.includes(item)) continue;
    if (out.some((o) => item > o && item <= blockEnd(lines, o, tabOf(state)))) continue;
    out.push(item);
  }
  return out;
}

/** Puts changed lines back into the editor as one step, keeping the cursor on the same words. */
function applyLines(view: EditorView, before: string[], after: string[], from: number, to: number, cursorLineShift: number, cursorColShift: number): void {
  const { state } = view;
  const start = state.doc.line(from + 1).from;
  const end = state.doc.line(to + 1).to;
  const insert = after.slice(from, to + 1).join('\n');
  const head = state.selection.main.head;
  const headLine = state.doc.lineAt(head);
  const newLineIdx = Math.max(0, Math.min(after.length - 1, headLine.number - 1 + cursorLineShift));
  // Counted from the top of the note: the cursor's line may sit above the changed lines (a backwards selection whose
  // first item couldn't move), where counting from the change went past the end (3.1 review, 9 Dec 2026).
  let offset = 0;
  for (let i = 0; i < newLineIdx; i++) offset += after[i].length + 1;
  const col = Math.max(0, Math.min(after[newLineIdx]?.length ?? 0, head - headLine.from + cursorColShift));
  const length = state.doc.length - (end - start) + insert.length;
  view.dispatch({ changes: { from: start, to: end, insert }, selection: EditorSelection.cursor(Math.min(length, offset + col)), userEvent: 'input.outline', scrollIntoView: true });
  void before;
}

function shift(view: EditorView, back: boolean): boolean {
  // A suggestion open takes Tab first (setup.ts), as it does outside an outline.
  if (!outlineOn(view.state) || completionStatus(view.state) === 'active') return false;
  const items = selectedItems(view.state);
  if (!items.length) return false;
  let lines = linesOf(view.state);
  const before = lines;
  const unit = listIndentUnit(lines, tabOf(view.state), view.state.facet(indentUnit));
  let changed = false;
  let lo = Infinity;
  let hi = -1;
  for (const i of items) {
    const end = blockEnd(lines, i, tabOf(view.state));
    const edit = shiftBlock(lines, i, back, unit, tabOf(view.state));
    if (!edit) continue;
    lines = edit.lines;
    changed = true;
    lo = Math.min(lo, i);
    hi = Math.max(hi, end);
  }
  // Nothing could move (the first item can't go deeper): the key is still taken, so no stray tab lands in the words.
  if (!changed) return true;
  const headLine = view.state.doc.lineAt(view.state.selection.main.head).number - 1;
  const colShift = lines[headLine].length - before[headLine].length;
  applyLines(view, before, lines, lo, hi, 0, colShift);
  return true;
}

/** Alt+Up and Alt+Down in an outline: the item moves with everything under it (false outside an outline). */
export function outlineMove(view: EditorView, dir: -1 | 1): boolean {
  return move(view, dir);
}

function move(view: EditorView, dir: -1 | 1): boolean {
  if (!outlineOn(view.state)) return false;
  const lines = linesOf(view.state);
  const head = view.state.doc.lineAt(view.state.selection.main.head).number - 1;
  const item = itemOf(lines, head, tabOf(view.state));
  if (item < 0) return false;
  const edit = moveBlock(lines, item, dir, tabOf(view.state));
  if (!edit) return true;
  const lo = Math.min(item, edit.at);
  const hi = Math.max(blockEnd(lines, item, tabOf(view.state)), blockEnd(edit.lines, edit.at, tabOf(view.state)));
  applyLines(view, lines, edit.lines, lo, hi, edit.at - item, 0);
  return true;
}

function task(view: EditorView): boolean {
  if (!outlineOn(view.state)) return false;
  const { state } = view;
  const line = state.doc.lineAt(state.selection.main.head);
  const next = toggleTaskLine(line.text);
  const head = state.selection.main.head;
  // Never before the line's start: "- [ ]  two spaces" comes back a character shorter (3.1 review, 9 Dec 2026).
  const at = Math.max(line.from, Math.min(line.from + next.length, head + (next.length - line.text.length)));
  view.dispatch({ changes: { from: line.from, to: line.to, insert: next }, selection: EditorSelection.cursor(at), userEvent: 'input.toggle' });
  return true;
}

/** Zooms in to the list item the cursor is in. */
export function zoomIn(view: EditorView): boolean {
  if (!outlineOn(view.state)) return false;
  const lines = linesOf(view.state);
  const head = view.state.doc.lineAt(view.state.selection.main.head).number - 1;
  const item = itemOf(lines, head, tabOf(view.state));
  if (item < 0) return false;
  view.dispatch({ effects: setZoom.of(view.state.doc.line(item + 1).from), scrollIntoView: true });
  return true;
}

/** One level back out (to the item's parent, else the whole note). */
export function zoomOut(view: EditorView): boolean {
  const o = view.state.field(outlineField, false);
  if (!o?.on || o.zoom === null) return false;
  const lines = linesOf(view.state);
  const at = view.state.doc.lineAt(o.zoom).number - 1;
  const chain = ancestry(lines, at, tabOf(view.state));
  const up = chain.length ? view.state.doc.line(chain[chain.length - 1] + 1).from : null;
  view.dispatch({ effects: setZoom.of(up), selection: EditorSelection.cursor(o.zoom), scrollIntoView: true });
  return true;
}

/** A list item's fold: from the end of its line to the end of the last line under it. */
const listFold = foldService.of((state, lineStart) => {
  if (!outlineOn(state)) return null;
  const line = state.doc.lineAt(lineStart);
  if (!isListItem(line.text)) return null;
  const lines = linesOf(state);
  const end = blockEnd(lines, line.number - 1, tabOf(state));
  if (end <= line.number - 1) return null;
  return { from: line.to, to: state.doc.line(end + 1).to };
});

function foldedAt(state: EditorState, lineTo: number): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  foldedRanges(state).between(lineTo, lineTo, (from, to) => {
    if (from === lineTo) found = { from, to };
  });
  return found;
}

/** The chevron left of a bullet with children: open or folded. */
class Chevron extends WidgetType {
  constructor(readonly folded: boolean) {
    super();
  }
  eq(other: Chevron) {
    return other.folded === this.folded;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement('span');
    wrap.className = 'cm-nv-ol-chev-wrap';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `cm-nv-ol-chev${this.folded ? ' is-folded' : ''}`;
    b.setAttribute('aria-label', this.folded ? 'Show what is under this' : 'Fold what is under this');
    b.title = this.folded ? 'Unfold' : 'Fold';
    b.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
    b.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const line = view.state.doc.lineAt(view.posAtDOM(wrap));
      const open = foldedAt(view.state, line.to);
      if (open) view.dispatch({ effects: unfoldEffect.of(open) });
      else {
        const lines = linesOf(view.state);
        const end = blockEnd(lines, line.number - 1, tabOf(view.state));
        if (end > line.number - 1) view.dispatch({ effects: foldEffect.of({ from: line.to, to: view.state.doc.line(end + 1).to }) });
      }
    });
    wrap.appendChild(b);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

/** The way back out of a zoomed item: the note, then each item above it, then the item itself. */
class Crumbs extends WidgetType {
  constructor(
    readonly title: string,
    readonly trail: { label: string; at: number }[],
    readonly here: string,
  ) {
    super();
  }
  eq(other: Crumbs) {
    return other.title === this.title && other.here === this.here && JSON.stringify(other.trail) === JSON.stringify(this.trail);
  }
  toDOM(view: EditorView) {
    const nav = document.createElement('nav');
    nav.className = 'cm-nv-ol-crumbs';
    nav.setAttribute('aria-label', 'Zoomed in: the way back out');
    const add = (label: string, at: number | null, cls = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `cm-nv-ol-crumb${cls}`;
      b.textContent = label;
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        view.dispatch({ effects: setZoom.of(at) });
        view.focus();
      });
      nav.appendChild(b);
      const sep = document.createElement('span');
      sep.className = 'cm-nv-ol-sep';
      sep.setAttribute('aria-hidden', 'true');
      nav.appendChild(sep);
    };
    add(this.title || 'Whole note', null, ' is-home');
    for (const t of this.trail) add(t.label, t.at);
    const here = document.createElement('span');
    here.className = 'cm-nv-ol-here';
    here.textContent = this.here;
    nav.appendChild(here);
    const hint = document.createElement('span');
    hint.className = 'cm-nv-ol-hint';
    hint.textContent = 'Esc goes back out';
    nav.appendChild(hint);
    return nav;
  }
  ignoreEvent() {
    return true;
  }
  get estimatedHeight() {
    return 40;
  }
}

class Nothing extends WidgetType {
  toDOM() {
    const el = document.createElement('div');
    el.className = 'cm-nv-ol-rest';
    return el;
  }
  eq() {
    return true;
  }
}

function crumbsFor(state: EditorState, at: number, title: string): Crumbs {
  const lines = linesOf(state);
  const i = state.doc.lineAt(at).number - 1;
  const trail = ancestry(lines, i, tabOf(state)).map((j) => ({ label: itemWords(lines[j]).slice(0, 48) || 'Item', at: state.doc.line(j + 1).from }));
  return new Crumbs(title, trail, itemWords(lines[i]).slice(0, 80) || 'Item');
}

/** What zooming hides: everything before the item (shown as the breadcrumb) and everything after its block. */
function zoomRanges(state: EditorState, title: string): { decos: DecorationSet; atomic: DecorationSet } {
  const o = state.field(outlineField, false);
  if (!o?.on || o.zoom === null) return { decos: Decoration.none, atomic: Decoration.none };
  const doc = state.doc;
  const line = doc.lineAt(o.zoom);
  const lines = linesOf(state);
  const end = blockEnd(lines, line.number - 1, tabOf(state)) + 1;
  const crumbs = crumbsFor(state, o.zoom, title);
  const out: Range<Decoration>[] = [];
  // The breadcrumb sits right above the item (Live Preview's own hidden blocks at the top may cover the rest).
  if (line.number > 1) out.push(Decoration.replace({ widget: new Nothing(), block: true }).range(0, doc.line(line.number - 1).to));
  out.push(Decoration.widget({ widget: crumbs, block: true, side: -1 }).range(line.from));
  if (end < doc.lines) out.push(Decoration.replace({ widget: new Nothing(), block: true }).range(doc.line(end + 1).from, doc.length));
  const set = Decoration.set(out, true);
  return { decos: set, atomic: set };
}

/** The outline's look: a chevron beside bullets that hold others, and each item line marked by its depth. */
function outlineDecos(state: EditorState): DecorationSet {
  if (!outlineOn(state)) return Decoration.none;
  const builder = new RangeSetBuilder<Decoration>();
  const lines = linesOf(state);
  let pos = 0;
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    const m = LIST_ITEM.exec(text);
    if (m) {
      const folded = hasChildren(lines, i, state.tabSize) && !!foldedAt(state, pos + text.length);
      builder.add(pos, pos, Decoration.line({ class: `cm-nv-ol-item${folded ? ' is-folded' : ''}` }));
      if (hasChildren(lines, i, state.tabSize)) builder.add(pos + m[1].length, pos + m[1].length, Decoration.widget({ widget: new Chevron(folded), side: -1 }));
    }
    pos += text.length + 1;
  }
  return builder.finish();
}

/** A bullet's line in the gutters (polish 2, 9 Dec 2026): the chevron beside the bullet folds it, so the editor's own
 *  fold arrow in the gutter stays hidden on these lines (premium-31-waveA.css); headings keep theirs. */
class ItemLine extends GutterMarker {
  elementClass = 'cm-nv-ol-gutline';
}
const itemLine = new ItemLine();
const itemGutterLines = gutterLineClass.compute([outlineField, 'doc'], (state) => {
  if (!outlineOn(state)) return RangeSet.empty;
  const builder = new RangeSetBuilder<GutterMarker>();
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    if (isListItem(line.text)) builder.add(line.from, line.from, itemLine);
  }
  return builder.finish();
});

/** Outline mode for one note: off unless the note was set to outline on this PC. */
export function outliner(path: string, title: () => string): Extension {
  const startOn = isOutlineNote(path);
  const zoomField = StateField.define<{ decos: DecorationSet; atomic: DecorationSet }>({
    create: (state) => zoomRanges(state, title()),
    update: (value, tr) => (tr.docChanged || tr.effects.some((e) => e.is(setZoom) || e.is(setOutline)) ? zoomRanges(tr.state, title()) : value),
    provide: (f) => [EditorView.decorations.from(f, (v) => v.decos), EditorView.atomicRanges.of((view) => view.state.field(f).atomic)],
  });
  const lookField = StateField.define<DecorationSet>({
    create: (state) => outlineDecos(state),
    update: (value, tr) => (tr.docChanged || tr.effects.some((e) => e.is(setOutline) || e.is(foldEffect) || e.is(unfoldEffect)) ? outlineDecos(tr.state) : value),
    provide: (f) => EditorView.decorations.from(f),
  });
  return [
    outlineField.init(() => ({ on: startOn, zoom: null })),
    zoomField,
    lookField,
    listFold,
    itemGutterLines,
    EditorView.editorAttributes.compute([outlineField], (state): Record<string, string> => (outlineOn(state) ? { class: 'cm-nv-outline' } : {})),
    Prec.highest(
      keymap.of([
        { key: 'Tab', run: (v) => shift(v, false), shift: (v) => shift(v, true) },
        { key: 'Alt-ArrowUp', run: (v) => move(v, -1) },
        { key: 'Alt-ArrowDown', run: (v) => move(v, 1) },
        { key: 'Mod-Enter', run: task },
        { key: 'Alt-.', run: zoomIn },
        { key: 'Alt-,', run: zoomOut },
        { key: 'Escape', run: zoomOut },
      ]),
    ),
  ];
}

/** Whether the editor is zoomed in to one item (for the command list). */
export function isZoomed(state: EditorState): boolean {
  return state.field(outlineField, false)?.zoom != null;
}
