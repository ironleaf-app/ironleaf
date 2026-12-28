// Tabs in a note while it is written. The open one is the page itself: its lines are ordinary lines of the note, written
// on like any other. The names stand above them; the markers and the other tabs' lines are put away, and come back when
// their tab is opened, or when the caret, a link or Find goes to them.

import { EditorSelection, EditorState, Facet, Prec, StateEffect, StateField, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, keymap, type DecorationSet } from '@codemirror/view';
import { addTab, isTabLine, lineChange, moveTab, newTabs, plainTabs, removeTab, renameTab, tabSets, type TabSet } from '../../../../shared/page-tabs';
import { insertBlock } from '../../editor/commands';
import { revealShow } from '../../editor/flash';
import { focusField } from '../../editor/live-preview';
import { openTab, setOpenTab, Strip } from './strip';
import { button } from './tools';

const setTab = StateEffect.define<{ nth: number; tab: number }>();
const settled = StateEffect.define<null>();

interface Placed {
  set: TabSet;
  open: number;
  /** What is put away above the open tab's words, and below them. */
  above: { from: number; to: number };
  below: { from: number; to: number };
}
interface Drawn {
  sets: Placed[];
  deco: DecorationSet;
  /** A tab just opened: its words come in, once. */
  fresh: number;
}

const strips = new WeakMap<HTMLElement, Strip>();

class StripWidget extends WidgetType {
  constructor(readonly names: string[], readonly on: number, readonly nth: number, readonly canEdit: boolean) {
    super();
  }
  eq(o: StripWidget) {
    return o.on === this.on && o.nth === this.nth && o.canEdit === this.canEdit && o.names.join('\n') === this.names.join('\n');
  }
  get estimatedHeight() {
    return 52;
  }
  toDOM(view: EditorView) {
    const box = document.createElement('div');
    box.className = 'x-make-tabs';
    const { nth } = this;
    const strip = new Strip({
      open: (tab, keys) => show(view, nth, tab, !keys),
      edit: this.canEdit
        ? {
            add: (name) => change(view, nth, (l, s) => addTab(l, s, name), (s) => s.tabs.length),
            rename: (tab, name) => change(view, nth, (l, s) => renameTab(l, s, tab, name)),
            move: (tab, to) => change(view, nth, (l, s) => moveTab(l, s, tab, to), () => to),
            remove: (tab) => change(view, nth, (l, s) => removeTab(l, s, tab), (_s, on) => Math.max(0, tab <= on ? on - 1 : on)),
            plain: () => change(view, nth, plainTabs),
          }
        : undefined,
    });
    strips.set(box, strip);
    box.append(strip.dom);
    strip.draw(this.names, this.on);
    return box;
  }
  updateDOM(dom: HTMLElement, _view: EditorView, from: StripWidget) {
    if (from.nth !== this.nth || from.canEdit !== this.canEdit) return false;
    strips.get(dom)?.draw(this.names, this.on);
    return true;
  }
  ignoreEvent() {
    return true;
  }
}
/** Where the tabs end; and in a tab with no line yet, the way to write in it. */
class EndWidget extends WidgetType {
  constructor(readonly bare: boolean) {
    super();
  }
  eq(o: EndWidget) {
    return o.bare === this.bare;
  }
  toDOM(view: EditorView) {
    const end = document.createElement('div');
    end.className = 'x-make-end';
    if (this.bare) end.append(button('Write in this tab', 'quiet', () => writeIn(view, end)));
    return end;
  }
  ignoreEvent() {
    return true;
  }
}

/** Where an effect scrolls the page to (the contents, a link to a heading); null for any other. CodeMirror has no name
 *  for it that can be asked for. */
function scrollsTo(value: unknown): number | null {
  const v = value as { range?: { from?: unknown }; yMargin?: unknown; isSnapshot?: unknown } | null;
  return v && typeof v === 'object' && 'yMargin' in v && !v.isSnapshot && typeof v.range?.from === 'number' ? v.range.from : null;
}

const lineIn = Decoration.line({ class: 'x-make-in' });

const at = (state: EditorState, set: TabSet, open: number): Placed => {
  const { doc } = state;
  const tab = set.tabs[open];
  // The empty line that ends a tab's words in the file isn't one to write on, unless it is all there is.
  const to = tab.to > tab.from && !doc.line(tab.to + 1).text.trim() ? tab.to - 1 : tab.to;
  return { set, open, above: { from: doc.line(set.start + 1).from, to: doc.line(tab.head + 1).to }, below: { from: doc.line(to + 2).from, to: doc.line(set.end + 1).to } };
};
const bare = (p: Placed) => p.below.from === p.above.to + 1;

function build(state: EditorState, sets: Placed[], fresh: number): Drawn {
  const list: Range<Decoration>[] = [];
  sets.forEach((p, nth) => {
    list.push(Decoration.replace({ widget: new StripWidget(p.set.tabs.map((t) => t.name), p.open, nth, !state.readOnly), block: true }).range(p.above.from, p.above.to));
    if (nth === fresh) for (let l = state.doc.lineAt(p.above.to).number + 1; l < state.doc.lineAt(p.below.from).number && list.length < 200; l++) list.push(lineIn.range(state.doc.line(l).from));
    list.push(Decoration.replace({ widget: new EndWidget(bare(p) && !state.readOnly), block: true }).range(p.below.from, p.below.to));
  });
  return { sets, fresh, deco: Decoration.set(list, true) };
}

/** The tab whose own words (not its marker or its name) hold a line, from 0. */
const tabWith = (set: TabSet, line: number) => set.tabs.findIndex((t) => line >= t.from && line <= t.to);

const tabField = (path: string): StateField<Drawn> => {
  const none: Drawn = { sets: [], deco: Decoration.none, fresh: -1 };
  const read = (state: EditorState, was: Placed[]): Placed[] =>
    tabSets(state.doc.toString().split('\n')).map((set, nth) => at(state, set, Math.min(set.tabs.length - 1, was.length > nth ? was[nth].open : openTab(path, nth, set.tabs.length))));
  const field: StateField<Drawn> = StateField.define<Drawn>({
    create: (state) => (state.field(focusField, false) ? build(state, read(state, []), -1) : none),
    update(value, tr) {
      if (!tr.state.field(focusField, false)) return none;
      let { sets, fresh } = value;
      if (tr.reconfigured) sets = read(tr.state, sets);
      else if (tr.docChanged) {
        let marks = sets.length > 0;
        if (!marks) tr.changes.iterChangedRanges((_a, _b, from, to) => { for (let n = tr.newDoc.lineAt(from).number; n <= tr.newDoc.lineAt(to).number && !marks; n++) marks = isTabLine(tr.newDoc.line(n).text); });
        if (marks) sets = read(tr.state, sets);
      }
      if (!sets.length) return value.sets.length ? none : value;
      const want = new Map<number, number>();
      const goes = (line: number) => sets.forEach((p, nth) => {
        const tab = line > p.set.start && line < p.set.end ? tabWith(p.set, line) : -1;
        if (tab >= 0 && tab !== p.open) want.set(nth, tab);
      });
      const { main } = tr.state.selection;
      if (tr.selection || tr.docChanged) goes(tr.newDoc.lineAt(main.from).number - 1);
      for (const e of tr.effects) {
        if (e.is(revealShow) && e.value) goes(e.value.from);
        const to = scrollsTo(e.value);
        if (to !== null && to <= tr.newDoc.length) goes(tr.newDoc.lineAt(to).number - 1);
      }
      for (const e of tr.effects) if (e.is(setTab)) want.set(e.value.nth, e.value.tab);
      if (want.size) {
        sets = sets.map((p, nth) => (want.has(nth) ? at(tr.state, p.set, Math.min(p.set.tabs.length - 1, want.get(nth)!)) : p));
        fresh = tr.docChanged ? fresh : [...want.keys()][0];
        for (const [nth, tab] of want) setOpenTab(path, nth, tab);
      }
      if (tr.effects.some((e) => e.is(settled))) fresh = -1;
      return sets === value.sets && fresh === value.fresh ? value : build(tr.state, sets, fresh);
    },
    provide: (f) => [Prec.highest(EditorView.decorations.from(f, (v) => v.deco)), EditorView.atomicRanges.of((view) => view.state.field(f).deco)],
  });
  return field;
};
const drawn = Facet.define<StateField<Drawn>>();
const setsOf = (state: EditorState): Placed[] => {
  const field = state.facet(drawn)[0];
  return (field && state.field(field, false)?.sets) || [];
};

/** Opens a tab. The caret goes to its first words when it was in the one that is put away, or when `keys` says so. */
function show(view: EditorView, nth: number, tab: number, caret = false): void {
  const p = setsOf(view.state)[nth];
  if (!p || (tab === p.open && !caret)) return;
  const next = at(view.state, p.set, tab);
  const { main } = view.state.selection;
  const inside = main.head >= p.above.from && main.head <= p.below.to;
  const start = bare(next) ? null : next.above.to + 1;
  view.dispatch({ effects: setTab.of({ nth, tab }), ...(start !== null && (caret || inside) ? { selection: EditorSelection.cursor(start) } : inside ? { selection: EditorSelection.cursor(Math.min(view.state.doc.length, p.below.to + 1)) } : {}) });
  if (caret && start !== null) view.focus();
  window.setTimeout(() => view.dom.isConnected && view.dispatch({ effects: settled.of(null) }), 300);
}

function change(view: EditorView, nth: number, make: (lines: readonly string[], set: TabSet) => string[], open?: (set: TabSet, on: number) => number): void {
  const p = setsOf(view.state)[nth];
  if (!p || view.state.readOnly) return;
  const { doc } = view.state;
  const lines = doc.toString().split('\n');
  const edit = lineChange(lines.slice(p.set.start, p.set.end + 1), make(lines, p.set));
  if (!edit) return;
  const first = p.set.start + 1 + edit.from;
  const last = p.set.start + 1 + edit.to;
  // Whole lines go in before a line that stays, or at the end of the last when everything after them goes.
  const from = doc.line(first).from;
  const to = last <= doc.lines ? doc.line(last).from : doc.length;
  const insert = edit.insert.map((l) => `${l}\n`).join('');
  const tab = open?.(p.set, p.open) ?? p.open;
  view.dispatch({ changes: { from, to, insert: last <= doc.lines ? insert : insert.replace(/\n$/, '') }, effects: setTab.of({ nth, tab }), userEvent: 'input.tabs', filter: false });
}
/** A line in a tab that has none. */
function writeIn(view: EditorView, end: HTMLElement): void {
  const pos = view.posAtDOM(end);
  const p = setsOf(view.state).find((x) => x.below.from <= pos && x.below.to >= pos);
  if (!p || view.state.readOnly) return;
  view.dispatch({ changes: { from: p.above.to, insert: '\n\n' }, selection: EditorSelection.cursor(p.above.to + 1), userEvent: 'input.tabs', filter: false });
  view.focus();
}

/** The next tab, or the one before, of the set the caret is in, or else of the first one there is. */
export function stepTab(view: EditorView, by: 1 | -1): boolean {
  const sets = setsOf(view.state);
  const { head } = view.state.selection.main;
  const found = sets.findIndex((p) => head >= p.above.from && head <= p.below.to);
  const nth = Math.max(0, found);
  const p = sets[nth];
  if (!p) return false;
  show(view, nth, (p.open + by + p.set.tabs.length) % p.set.tabs.length, found >= 0);
  return true;
}
/** A new set where the caret is, the chosen words in its first tab. Tabs aren't put inside tabs: they go after. */
export function insertTabs(view: EditorView): void {
  const { main } = view.state.selection;
  const inside = tabSets(view.state.doc.toString().split('\n')).map((s) => ({ from: view.state.doc.line(s.start + 1).from, to: view.state.doc.line(s.end + 1).to })).find((s) => main.head >= s.from && main.head <= s.to);
  const words = inside ? '' : view.state.sliceDoc(main.from, main.to);
  const text = newTabs(['First', 'Second'], words);
  const at = text.indexOf('**First**') + '**First**\n\n'.length;
  if (!inside) return void insertBlock(view, text, at + words.length, !!words);
  view.dispatch({ changes: { from: inside.to, insert: `\n\n${text}` }, selection: EditorSelection.cursor(inside.to + 2 + at), userEvent: 'input.tabs', filter: false, scrollIntoView: true });
  view.focus();
}

/** The caret is never on a marker or on what is put away: it goes on to the nearest line that shows, the way it was going. */
const kept = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.docChanged || tr.effects.some((e) => e.is(setTab))) return tr;
  const { main, ranges } = tr.newSelection;
  if (ranges.length > 1 || !main.empty) return tr;
  const state = tr.startState;
  const p = setsOf(state).find((x) => (main.head >= x.above.from && main.head <= x.above.to) || (main.head >= x.below.from && main.head <= x.below.to));
  if (!p) return tr;
  const line = state.doc.lineAt(main.head).number - 1;
  const own = main.head !== p.above.from && main.head !== p.above.to && main.head !== p.below.from && main.head !== p.below.to;
  if (own && tabWith(p.set, line) >= 0 && tabWith(p.set, line) !== p.open) return tr;
  const was = state.selection.main.head;
  const [first, last] = [p.above.to + 1, p.below.from - 1];
  const up = main.head <= p.above.to;
  let to = up ? first : last;
  if (up && was > p.above.to && p.above.from > 0) to = p.above.from - 1;
  if (!up && was < p.below.from && p.below.to < state.doc.length) to = p.below.to + 1;
  if (bare(p) && to >= p.above.from && to <= p.below.to) to = was <= p.above.from ? Math.min(state.doc.length, p.below.to + 1) : Math.max(0, p.above.from - 1);
  return [tr, { selection: EditorSelection.cursor(to), sequential: true }];
});
/** Letters typed and words taken out leave the markers and the tabs that are put away as they are, unless the whole set goes. */
const guarded = EditorState.changeFilter.of((tr) => {
  if (!tr.isUserEvent('input') && !tr.isUserEvent('delete') && !tr.isUserEvent('move')) return true;
  const sets = setsOf(tr.startState);
  if (!sets.length) return true;
  const safe: number[] = [];
  for (const p of sets) {
    let all = false;
    tr.changes.iterChangedRanges((from, to) => (all ||= from <= p.above.from && to >= p.below.to));
    if (!all) safe.push(p.above.from, Math.min(p.above.to + 1, p.below.from), Math.max(p.below.from - 1, p.above.to), p.below.to);
  }
  return safe.length ? safe : true;
});

/** Backspace and Delete at an edge of the tabs, or of the words in the open one: nothing is joined to what is put away.
 *  An empty line right beside them goes, and the caret goes in. */
const beside = (by: 1 | -1) => (view: EditorView): boolean => {
  const { doc, selection } = view.state;
  const { head, empty } = selection.main;
  if (!empty || selection.ranges.length > 1) return false;
  const sets = setsOf(view.state);
  if (sets.some((p) => head === (by < 0 ? p.above.to + 1 : p.below.from - 1))) return true;
  const p = sets.find((x) => head === (by < 0 ? x.below.to + 1 : x.above.from - 1));
  if (!p) return false;
  if (doc.lineAt(head).length || bare(p) || view.state.readOnly) return true;
  const from = by < 0 ? head - 1 : head;
  view.dispatch({ changes: { from, to: from + 1 }, selection: EditorSelection.cursor(by < 0 ? p.below.from - 1 : p.above.to), userEvent: 'delete', scrollIntoView: true });
  return true;
};
/** Down past tabs that end the note makes a line to write on. */
const edges = keymap.of([
  { key: 'Backspace', run: beside(-1) },
  { key: 'Delete', run: beside(1) },
  {
    key: 'ArrowDown',
    run: (view) => {
      const { main } = view.state.selection;
      const p = setsOf(view.state).at(-1);
      if (!p || !main.empty || view.state.readOnly || p.below.to < view.state.doc.length || view.state.doc.lineAt(main.head).to !== p.below.from - 1) return false;
      const next = view.moveVertically(main, true).head;
      if (next < p.below.from && next !== main.head) return false;
      view.dispatch({ changes: { from: p.below.to, insert: '\n' }, selection: EditorSelection.cursor(p.below.to + 1), userEvent: 'input.tabs', filter: false, scrollIntoView: true });
      return true;
    },
  },
]);

export function tabsEditor(path: string): Extension {
  const field = tabField(path);
  return [field, drawn.of(field), kept, guarded, Prec.high(edges)];
}
