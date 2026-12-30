// Working numbers, answers typed with =, graphs and solving: what the page needs while it is written.

import { invertedEffects } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { EditorState, Prec, Transaction, type Extension } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { Trouble } from '../../../../shared/expression';
import { napkin } from '../../../../shared/napkin';
import { followUp, keyOf, withoutNotes, type Mark } from '../../../../shared/sums';
import { quietMarks } from '../../editor/quiet';
import { within } from '../../editor/within';
import { prefs } from '../../state/store';
import type { EditorPlace } from '../types';
import { book, find, follow, join, lastIn, reached, sheetIn, viewHolding, worked } from './book';

/** The hand on them comes with the first one there is to touch. */
const wake = () => void import('./hands').then((m) => m.hands());

// ── Drawn on the page ──

class NumberWidget extends WidgetType {
  /** `i` is its place among the note's numbers; in a table's cell, or a box on a free page, where it stands says which one it is. */
  constructor(readonly mark: Mark, readonly path: string, readonly i: number | null) {
    super();
  }
  eq(o: NumberWidget) {
    return o.mark.written === this.mark.written && o.mark.note === this.mark.note && o.path === this.path && o.i === this.i;
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'x-sums-n';
    this.updateDOM(el);
    return el;
  }
  updateDOM(el: HTMLElement) {
    el.textContent = this.mark.written;
    el.dataset.note = this.mark.note;
    el.dataset.from = this.path;
    el.dataset.kind = this.mark.sum === undefined ? 'number' : 'answer';
    if (this.i !== null) el.dataset.i = String(this.i);
    wake();
    return true;
  }
  ignoreEvent() {
    return true;
  }
}
const hidden = Decoration.replace({});

function draw(view: EditorView, path: string): { all: DecorationSet; atoms: DecorationSet } {
  const { state } = view;
  const { marks } = sheetIn(state.doc);
  if (!marks.length) return { all: Decoration.none, atoms: Decoration.none };
  const quiet = state.facet(quietMarks);
  const inCell = !!state.facet(within) || !!view.dom.closest('.cm-nv-table') || !viewHolding(view.contentDOM);
  const out = marks.flatMap((m, i) => {
    if (!view.visibleRanges.some((r) => m.from <= r.to && m.end >= r.from)) return [];
    // With the marks shown, a number the caret is in is its own words.
    if (!quiet && view.hasFocus && state.selection.ranges.some((r) => r.from <= m.end && r.to >= m.from)) return [];
    const number = Decoration.replace({ widget: new NumberWidget(m, path, inCell ? null : i) });
    const open = state.sliceDoc(m.to, m.end).indexOf('<!--') + m.to;
    return open === m.to ? [number.range(m.from, m.end)] : [number.range(m.from, m.to), hidden.range(open, m.end)];
  });
  const all = Decoration.set(out);
  return { all, atoms: quiet ? all : Decoration.none };
}

const drawn = (path: string) =>
  ViewPlugin.fromClass(
    class {
      all: DecorationSet;
      atoms: DecorationSet;
      constructor(view: EditorView) {
        ({ all: this.all, atoms: this.atoms } = draw(view, path));
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged || (!u.state.facet(quietMarks) && (u.selectionSet || u.focusChanged))) ({ all: this.all, atoms: this.atoms } = draw(u.view, path));
      }
    },
    { decorations: (p) => p.all, provide: (p) => EditorView.atomicRanges.of((v) => v.plugin(p)?.atoms ?? Decoration.none) },
  );

/** Backspace just after a working number, or a figure typed there, changes the number and not the words round it. */
const besideNumber = (path: string) => {
  const at = (view: EditorView): HTMLElement | null => {
    const { main } = view.state.selection;
    if (!main.empty || view.state.readOnly) return null;
    const m = sheetIn(view.state.doc).marks.find((x) => x.end === main.head);
    if (!m) return null;
    return [...view.contentDOM.querySelectorAll<HTMLElement>('.x-sums-n')].find((el) => el.dataset.note === m.note && view.posAtDOM(el) === m.from) ?? null;
  };
  const type = (view: EditorView, change: (said: string) => string): boolean => {
    const el = at(view);
    if (!el) return false;
    void Promise.all([import('./slips'), import('./paint')]).then(([s, p]) => {
      const ref = p.refOf(el);
      if (ref?.path === path) s.openType(el, ref, change(el.textContent ?? ''));
    });
    return true;
  };
  return [
    Prec.highest(keymap.of([{ key: 'Backspace', run: (v) => type(v, (s) => s.slice(0, -1)) }])),
    EditorView.inputHandler.of((view, from, to, text) => from === to && /^\d$/.test(text) && type(view, (s) => s + text)),
  ];
};

// ── Copied and pasted ──

/** What was last copied here: the words given to other apps, and the words with their numbers' names. */
let copied = { plain: '', whole: '' };
const clipboard = [
  EditorView.clipboardOutputFilter.of((text) => {
    const plain = withoutNotes(text);
    copied = plain === text ? { plain: '', whole: '' } : { plain, whole: text };
    return plain;
  }),
  EditorView.clipboardInputFilter.of((text, state) => {
    if (!text || text.replace(/\r\n/g, '\n') !== copied.plain) return text;
    // A name is used once in a note: words copied within it come as plain numbers, words moved come whole.
    const here = new Set(sheetIn(state.doc).marks.flatMap((m) => (m.name ? [keyOf(m.name)] : [])));
    return sheetIn(state.toText(copied.whole)).marks.some((m) => m.name && here.has(keyOf(m.name))) ? text : copied.whole;
  }),
];

// ── Answers as you type ──

const NOT_HERE = /Code|HTML|Frontmatter|FrontMatter|Comment|Math|URL|Link|Wiki|Image/;
class Ghost extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(o: Ghost) {
    return o.text === this.text;
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'x-sums-ghost';
    el.setAttribute('aria-hidden', 'true');
    el.textContent = this.text;
    const key = document.createElement('kbd');
    key.textContent = 'Tab';
    el.append(key);
    return el;
  }
}

/** The answer to the sum the caret stands after. */
function offerAt(view: EditorView, path: string): { shown: string; write: string } | null {
  const { state } = view;
  const { main } = state.selection;
  if (!prefs().offerAnswers || !main.empty || state.readOnly || !view.hasFocus || view.composing) return null;
  const line = state.doc.lineAt(main.head);
  const at = main.head - line.from;
  if (!/=\s?$/.test(line.text.slice(Math.max(0, at - 2), at)) || /^[\p{L}\p{N}=]/u.test(line.text.slice(at))) return null;
  for (let n: { name: string; parent: unknown } | null = syntaxTree(state).resolveInner(main.head, -1); n; n = n.parent as typeof n) if (NOT_HERE.test(n.name)) return null;
  const words = line.text.slice(Math.max(0, at - 400), at);
  const got = napkin(words, {
    name: (name, note) => {
      const b = book();
      if (note === undefined) {
        const marks = b.sheets.get(path)?.marks ?? [];
        const i = marks.findIndex((m) => m.name && keyOf(m.name) === keyOf(name));
        if (i >= 0) return b.amount({ path, i });
      }
      throw new Trouble(name);
    },
  });
  if (!got) return null;
  const gap = /\s$/.test(words) ? '' : ' ';
  return { shown: gap + got.text, write: gap + got.write };
}

const napkins = (path: string) => {
  const plugin = ViewPlugin.fromClass(
    class {
      offer: ReturnType<typeof offerAt> = null;
      all: DecorationSet = Decoration.none;
      update(u: ViewUpdate) {
        if (!u.docChanged && !u.selectionSet && !u.focusChanged) return;
        // Only for a sum just typed: an old line the caret passes stays quiet.
        this.offer = u.docChanged && u.transactions.some((t) => t.isUserEvent('input') || t.isUserEvent('delete')) ? offerAt(u.view, path) : null;
        this.all = this.offer ? Decoration.set([Decoration.widget({ widget: new Ghost(this.offer.shown), side: 1 }).range(u.state.selection.main.head)]) : Decoration.none;
      }
    },
    { decorations: (p) => p.all },
  );
  const take = (view: EditorView): boolean => {
    const offer = view.plugin(plugin)?.offer;
    if (!offer) return false;
    const at = view.state.selection.main.head;
    view.dispatch({ changes: { from: at, insert: offer.write }, selection: { anchor: at + offer.write.length }, userEvent: 'input.complete' });
    return true;
  };
  return [plugin, Prec.highest(keymap.of([{ key: 'Tab', run: take }, { key: 'Space', run: take }]))];
};

/** The page with its numbers drawn, and a table's cell being typed in. Not the note as its file has it. */
export const drawnNumbers = (path: string): Extension => [drawn(path), besideNumber(path), clipboard, napkins(path)];

// ── The note itself ──

/** Typing over a number by hand, in a cell or in the file's own words, brings the answers in the note with it. */
const follows = (path: string) =>
  EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || tr.annotation(worked) || tr.annotation(Transaction.remote) || tr.isUserEvent('undo') || tr.isUserEvent('redo')) return tr;
    const before = sheetIn(tr.startState.doc);
    if (!before.marks.some((m) => m.sum !== undefined)) return tr;
    const others = new Map([...book().sheets].filter(([p]) => p !== path));
    const edits = followUp({ ...before, path }, tr.newDoc.toString(), find, others);
    return edits.length ? [tr, { changes: edits, sequential: true, annotations: worked.of(true) }] : tr;
  });

const joined = (path: string) =>
  ViewPlugin.define((view) => {
    const leave = join(path, view);
    return {
      update(u) {
        for (const t of u.transactions) {
          if (!t.docChanged) continue;
          const r = t.effects.find((e) => e.is(reached))?.value;
          const again = t.isUserEvent('undo') || t.isUserEvent('redo');
          if (r && !again) lastIn.set(view, r.id);
          else lastIn.delete(view);
          if (r && again) queueMicrotask(() => void follow(r.id, r.on, path));
        }
      },
      destroy: leave,
    };
  });

export const sumsEditor = ({ path }: EditorPlace): Extension => [
  follows(path),
  joined(path),
  invertedEffects.of((tr) => tr.effects.filter((e) => e.is(reached)).map((e) => reached.of({ id: e.value.id, on: !e.value.on }))),
];
