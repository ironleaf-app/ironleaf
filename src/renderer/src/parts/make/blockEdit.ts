// A ```block while the note is written: running where it stands, one thing to the caret. Its words open when they are asked
// for and close when the caret leaves them. What a block changes goes in as an ordinary edit, so Undo takes it back.

import { EditorSelection, EditorState, Facet, Prec, StateEffect, StateField, type Extension, type Range, type Text } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, keymap, type DecorationSet } from '@codemirror/view';
import type { BlockChange } from '../../../../shared/block-frame';
import { blocksIn, changeLines, type BlockPlace } from '../../../../shared/block-note';
import { lineChange } from '../../../../shared/page-tabs';
import { focusField } from '../../editor/live-preview';
import type { BlockBox } from './box';

const setWords = StateEffect.define<number | null>({ map: (at, change) => (at === null ? null : change.mapPos(at)) });

interface Slot {
  name: string;
  source: string;
  box?: BlockBox;
}
const slots = new WeakMap<HTMLElement, Slot>();

class BlockWidget extends WidgetType {
  constructor(readonly name: string, readonly source: string, readonly path: string, readonly canEdit: boolean, readonly chosen: boolean) {
    super();
  }
  eq(o: BlockWidget) {
    return o.name === this.name && o.source === this.source && o.canEdit === this.canEdit && o.chosen === this.chosen;
  }
  get estimatedHeight() {
    return 240;
  }
  toDOM(view: EditorView) {
    const dom = document.createElement('div');
    dom.className = 'x-make-slot';
    dom.toggleAttribute('data-chosen', this.chosen);
    const slot: Slot = { name: this.name, source: this.source };
    slots.set(dom, slot);
    const host = { name: this.name, path: this.path, canEdit: this.canEdit, change: (c: BlockChange[]) => write(view, dom, c), words: () => openWords(view, dom), remove: () => remove(view, dom), grew: () => view.requestMeasure(), out: () => choose(view, dom) };
    void import('./box').then((m) => {
      if (slots.get(dom) !== slot) return;
      slot.box = new m.BlockBox(host, slot.source);
      dom.append(slot.box.dom);
      view.requestMeasure();
    });
    return dom;
  }
  updateDOM(dom: HTMLElement) {
    const slot = slots.get(dom);
    if (!slot || slot.name !== this.name || (slot.box && slot.box.host.canEdit !== this.canEdit)) return false;
    slot.source = this.source;
    slot.box?.take(this.source);
    dom.toggleAttribute('data-chosen', this.chosen);
    return true;
  }
  destroy(dom: HTMLElement) {
    slots.get(dom)?.box?.gone();
    slots.delete(dom);
  }
  ignoreEvent() {
    return true;
  }
}

interface Drawn {
  /** From the start of each one's first line to the end of its last. */
  at: { from: number; to: number; block: BlockPlace }[];
  /** The one whose words are open, by where it starts. */
  words: number | null;
  deco: DecorationSet;
}

const FENCE = /^\s{0,3}(?:```|~~~)/;
const fenceNear = (doc: Text, from: number, to: number): boolean => {
  for (let n = doc.lineAt(from).number, last = doc.lineAt(to).number; n <= last; n++) if (FENCE.test(doc.line(n).text)) return true;
  return false;
};

/** The caret on a block is the block chosen: it rests at its start, and nothing of the text is selected. */
const caretOn = (state: EditorState, b: { from: number }) => state.selection.main.empty && state.selection.main.head === b.from;
/** Shown once somebody is at work in the note, never because it has just been opened. */
const atWork = (state: EditorState) => {
  const f = state.field(focusField, false);
  return !!f?.focused && f.working;
};

const blockField = (path: string): StateField<Drawn> => {
  const build = (state: EditorState, places: Drawn['at'], words: number | null): Drawn => {
    if (!state.field(focusField, false)) return { at: [], words: null, deco: Decoration.none };
    const list: Range<Decoration>[] = places.map(({ from, to, block }) => {
      const widget = new BlockWidget(block.name, block.source, path, !state.readOnly, from !== words && atWork(state) && caretOn(state, { from }));
      // Its words open: they stand above it, and it changes as they are typed.
      return from === words ? Decoration.widget({ widget, block: true, side: 1 }).range(to) : Decoration.replace({ widget, block: true }).range(from, to);
    });
    return { at: places, words, deco: Decoration.set(list) };
  };
  const read = (state: EditorState): Drawn['at'] => {
    const { doc } = state;
    return blocksIn(doc.toString()).map((block) => ({ from: doc.line(block.start + 1).from, to: doc.line(block.end + 1).to, block }));
  };
  return StateField.define<Drawn>({
    create: (state) => build(state, read(state), null),
    update(value, tr) {
      let { words } = value;
      if (words !== null) words = tr.changes.mapPos(words, -1);
      for (const e of tr.effects) if (e.is(setWords)) words = e.value;
      let at = value.at;
      if (tr.docChanged || tr.reconfigured) {
        let again = !!tr.reconfigured;
        tr.changes.iterChangedRanges((a, b, c, d) => {
          again ||= fenceNear(tr.startState.doc, a, b) || fenceNear(tr.newDoc, c, d) || value.at.some((x) => x.from <= b && x.to >= a);
        });
        at = again ? read(tr.state) : at.map((x) => ({ ...x, from: tr.changes.mapPos(x.from, 1), to: tr.changes.mapPos(x.to, -1) }));
      }
      if (words !== null) {
        const open = at.find((x) => x.from === words);
        const { main } = tr.state.selection;
        if (!open || main.to < open.from || main.from > open.to) words = null;
      }
      if (at === value.at && words === value.words && !tr.reconfigured && !tr.selection && atWork(tr.state) === atWork(tr.startState)) return value;
      return build(tr.state, at, words);
    },
    provide: (f) => [
      Prec.high(EditorView.decorations.from(f, (v) => v.deco)),
      EditorView.atomicRanges.of((view) => view.state.field(f).deco),
      EditorView.editorAttributes.compute([f, 'selection'], (state) => ({ class: chosen(state, f) ? 'x-make-holds' : '' })),
    ],
  });
};
type Field = StateField<Drawn>;
const drawn = Facet.define<Field>();

const placeOf = (view: EditorView, dom: HTMLElement) => {
  const pos = view.posAtDOM(dom);
  return view.state.field(view.state.facet(drawn)[0]).at.find((b) => b.from <= pos && b.to >= pos);
};

/** A block's own change to its lines: only those that are different, and nothing outside its ``` marks. */
function write(view: EditorView, dom: HTMLElement, changes: BlockChange[]): void {
  const place = placeOf(view, dom);
  if (!place || view.state.readOnly) return;
  const { doc } = view.state;
  const { start, end, source, indent } = place.block;
  const next = changeLines(source, changes, indent);
  if (next === source) return;
  const lines = (words: string) => (words ? words.split('\n') : []);
  const edit = lineChange(lines(source), lines(next));
  if (!edit) return;
  // Whole lines, each with the line break after it; the first line inside is start + 2, as lines count from 1.
  const from = doc.line(start + 2 + edit.from).from;
  const to = doc.line(Math.min(end + 1, start + 2 + edit.to)).from;
  view.dispatch({ changes: { from, to, insert: edit.insert.map((l) => `${l}\n`).join('') }, userEvent: 'input.block' });
}

function openWords(view: EditorView, dom: HTMLElement): void {
  const place = placeOf(view, dom);
  if (!place) return;
  const { doc } = view.state;
  const line = doc.line(Math.min(place.block.end + 1, place.block.start + 2));
  view.dispatch({ effects: setWords.of(place.from), selection: EditorSelection.cursor(place.block.end > place.block.start + 1 ? line.to : line.from), scrollIntoView: true });
  view.focus();
}
function remove(view: EditorView, dom: HTMLElement): void {
  const place = placeOf(view, dom);
  if (!place) return;
  view.dispatch({ changes: { from: place.from, to: Math.min(view.state.doc.length, place.to + 1) }, selection: EditorSelection.cursor(place.from), userEvent: 'delete' });
  view.focus();
}
function choose(view: EditorView, dom: HTMLElement): void {
  const place = placeOf(view, dom);
  if (!place) return;
  view.dispatch({ selection: EditorSelection.cursor(place.from), userEvent: 'select' });
  view.focus();
}

/** The caret never rests on a hidden ``` line, where a letter typed would undo the block: it goes to the block's start. */
const whole = (field: Field) =>
  EditorState.transactionFilter.of((tr) => {
    if (!tr.selection && !tr.docChanged) return tr;
    const { main, ranges } = tr.newSelection;
    if (ranges.length > 1 || !main.empty) return tr;
    const now = tr.docChanged ? tr.state.field(field) : tr.startState.field(field);
    const words = tr.effects.find((e) => e.is(setWords))?.value ?? now.words;
    const on = now.at.find((b) => b.from !== words && b.from < main.head && b.to >= main.head);
    return on ? [tr, { selection: EditorSelection.cursor(on.from), sequential: true }] : tr;
  });

const chosen = (state: EditorState, field: Field) => {
  const { at, words } = state.field(field);
  return at.find((b) => b.from !== words && caretOn(state, b));
};
/** A line of its own to write on, after a block that is chosen. */
function lineAfter(view: EditorView, field: Field): boolean {
  const at = !view.state.readOnly && chosen(view.state, field);
  if (!at) return false;
  view.dispatch({ changes: { from: at.to, insert: '\n' }, selection: EditorSelection.cursor(at.to + 1), userEvent: 'input' });
  return true;
}

/** Keys while a block is chosen, and Backspace and Delete beside one. */
function keys(field: Field): Extension {
  const slotOf = (view: EditorView, from: number) => [...view.contentDOM.querySelectorAll<HTMLElement>('.x-make-slot')].find((d) => placeOf(view, d)?.from === from);
  /** Up and Down go to the next line of words, over anything drawn between: a block there is chosen on the way. */
  const onto = (view: EditorView, down: boolean): boolean => {
    const { main } = view.state.selection;
    const { at, words } = view.state.field(field);
    if (!main.empty || !at.length) return false;
    const to = view.moveVertically(main, down).head;
    const stuck = to === main.head;
    const line = view.state.doc.lineAt(main.head);
    const over = at.filter((b) => b.from !== words && (stuck ? (down ? b.from === line.to + 1 : b.to === line.from - 1) : down ? b.from > main.head && b.to <= to : b.to < main.head && b.from >= to));
    const next = (down ? over : over.reverse()).find((b) => slotOf(view, b.from));
    if (!next) return false;
    view.dispatch({ selection: EditorSelection.cursor(next.from), scrollIntoView: true, userEvent: 'select' });
    return true;
  };
  const off = (view: EditorView, down: boolean): boolean => {
    const at = chosen(view.state, field);
    if (!at) return false;
    const { doc } = view.state;
    const beside = down ? at.to + 1 : at.from - 1;
    if (beside >= 0 && beside <= doc.length) view.dispatch({ selection: EditorSelection.cursor(beside), scrollIntoView: true, userEvent: 'select' });
    else if (down) lineAfter(view, field);
    else if (!view.state.readOnly) view.dispatch({ changes: { from: 0, insert: '\n' }, selection: EditorSelection.cursor(0), scrollIntoView: true, userEvent: 'input' });
    return true;
  };
  const cut = (view: EditorView): boolean => {
    const at = chosen(view.state, field);
    if (!at || view.state.readOnly) return false;
    view.dispatch({ changes: { from: at.from, to: Math.min(view.state.doc.length, at.to + 1) }, userEvent: 'delete' });
    return true;
  };
  /** Joining a line to a block would break it: the block is chosen instead, and an empty line between goes. */
  const beside = (view: EditorView, on: boolean): boolean => {
    const { state } = view;
    const { main } = state.selection;
    const { at, words } = state.field(field);
    const b = main.empty && at.find((x) => (on ? x.from === main.head + 1 : x.to === main.head - 1));
    if (!b || b.from === words) return false;
    const line = state.doc.lineAt(main.head);
    const gone = line.length || state.readOnly ? undefined : on ? { from: line.from, to: line.to + 1 } : { from: line.from - 1, to: line.to };
    view.dispatch({ changes: gone, selection: EditorSelection.cursor(b.from - (gone && on ? 1 : 0)), userEvent: gone ? 'delete' : 'select' });
    return true;
  };
  const into = (view: EditorView): boolean => {
    const at = chosen(view.state, field);
    if (!at) return false;
    const dom = slotOf(view, at.from);
    if (dom) slots.get(dom)?.box?.focus();
    return true;
  };
  const shut = (view: EditorView): boolean => {
    if (view.state.field(field).words === null) return false;
    view.dispatch({ effects: setWords.of(null), selection: EditorSelection.cursor(view.state.field(field).words!) });
    return true;
  };
  const copy = (e: ClipboardEvent, view: EditorView, take: boolean): boolean => {
    const at = chosen(view.state, field);
    if (!at || !e.clipboardData) return false;
    e.clipboardData.setData('text/plain', view.state.sliceDoc(at.from, at.to));
    e.preventDefault();
    if (take) cut(view);
    return true;
  };
  return Prec.highest([
    keymap.of([
      { key: 'ArrowDown', run: (v) => off(v, true) || onto(v, true) },
      { key: 'ArrowRight', run: (v) => off(v, true) },
      { key: 'ArrowUp', run: (v) => off(v, false) || onto(v, false) },
      { key: 'ArrowLeft', run: (v) => off(v, false) },
      { key: 'Backspace', run: (v) => cut(v) || beside(v, false) },
      { key: 'Delete', run: (v) => cut(v) || beside(v, true) },
      { key: 'Enter', run: into },
      { key: 'Escape', run: shut },
    ]),
    // What is typed or pasted with a block chosen goes on a line after it.
    EditorView.inputHandler.of((view, _from, _to, text) => {
      if (!lineAfter(view, field)) return false;
      view.dispatch({ ...view.state.replaceSelection(text), userEvent: 'input.type', scrollIntoView: true });
      return true;
    }),
    EditorView.domEventHandlers({
      paste: (_e, view) => (lineAfter(view, field), false),
      copy: (e, view) => copy(e, view, false),
      cut: (e, view) => copy(e, view, true),
    }),
  ]);
}

export function blocksEditor(path: string): Extension {
  const field = blockField(path);
  return [field, drawn.of(field), whole(field), keys(field)];
}
