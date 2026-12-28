// The properties at the top of a note are out of sight while it is written in, and edited in the panel over it. So the
// caret is never among them, and nothing written, pasted, cut or put in from elsewhere lands there: it goes on the first
// line of the note instead. Only what sets out to change them does (the panel, a template, a word's day, a suggestion).

import { EditorSelection, EditorState, Transaction, type Extension, type Text, type TransactionSpec } from '@codemirror/state';
import { ViewPlugin, type EditorView } from '@codemirror/view';
import { frontMatterRange, propsReadable } from '../../../shared/frontmatter';
import { propertiesHidden } from './suggestions';

const HEAD = 50000;
const known = new WeakMap<Text, number>();

/** Where a note's words start: after its properties, when those can be read. */
function propsEnd(doc: Text): number {
  const had = known.get(doc);
  if (had !== undefined) return had;
  let at = 0;
  if (/^---[ \t]*$/.test(doc.line(1).text)) {
    const head = doc.sliceString(0, Math.min(doc.length, HEAD));
    const fm = frontMatterRange(head);
    if (fm && propsReadable(head)) at = fm.to;
  }
  known.set(doc, at);
  return at;
}

/** The first place in this page a person can see and write: 0 unless its properties are hidden over it. */
export const wordsFrom = (state: EditorState): number => (state.facet(propertiesHidden) ? propsEnd(state.doc) : 0);

/** What may change the properties through the page: what was made to, and going back over it. */
const SETS_THEM = ['input.properties', 'input.template', 'input.days', 'input.suggestion', 'undo', 'redo'];

/** The same change with nothing of it above the first line: words go to the start of that line, and what would have been
 *  taken from the properties stays. null when it has no business there and can go through as it is. */
function under(tr: Transaction, start: number): TransactionSpec | null {
  const { doc } = tr.startState;
  // Properties that end the file have no line under them yet.
  const bare = start === doc.length && doc.line(doc.lines).length > 0;
  let over = false;
  tr.changes.iterChanges((from) => (over ||= from < start || (bare && from === start)));
  if (!over) return null;
  const parts: { from: number; to: number; insert: Text; atB: number; toB: number; lead: string }[] = [];
  tr.changes.iterChanges((from, to, atB, toB, insert) => {
    // Something found and changed among them (every "Friday" in the note, say) is left as it is, not moved.
    if (from < start && to <= start && to > from && insert.length && tr.isUserEvent('input.replace')) return;
    const at = Math.max(from, start);
    const end = Math.max(to, start);
    if (at === end && !insert.length) return;
    const lead = bare && at === start && !parts.length && insert.length && insert.line(1).length ? '\n' : '';
    parts.push({ from: at, to: end, insert, atB, toB, lead });
  }, true);
  const changes = tr.startState.changes(parts.map((p) => ({ from: p.from, to: p.to, insert: p.lead ? `${p.lead}${p.insert.toString()}` : p.insert })));
  const back = tr.changes.invertedDesc;
  const place = (pos: number): number => {
    let gone = 0;
    for (const p of parts) {
      const drift = p.lead.length + p.insert.length;
      if (pos >= p.atB && pos <= p.toB && p.toB > p.atB) return p.from + gone + p.lead.length + (pos - p.atB);
      gone += drift - (p.to - p.from);
    }
    return changes.mapPos(Math.max(start, back.mapPos(pos, 1)), 1);
  };
  const annotations = [];
  const by = tr.annotation(Transaction.userEvent);
  const kept = tr.annotation(Transaction.addToHistory);
  if (by) annotations.push(Transaction.userEvent.of(by));
  if (kept !== undefined) annotations.push(Transaction.addToHistory.of(kept));
  const { selection } = tr;
  return {
    changes,
    ...(selection ? { selection: EditorSelection.create(selection.ranges.map((r) => EditorSelection.range(place(r.anchor), place(r.head))), selection.mainIndex) } : {}),
    effects: tr.effects,
    annotations,
    scrollIntoView: tr.scrollIntoView,
  };
}

/** The carets and selections that reach over the first line, brought down to it. null when none does. */
function lowered(selection: EditorSelection, start: number): EditorSelection | null {
  if (!start || selection.ranges.every((r) => r.from >= start)) return null;
  return EditorSelection.create(selection.ranges.map((r) => (r.from >= start ? r : r.empty ? EditorSelection.cursor(start) : EditorSelection.range(Math.max(r.anchor, start), Math.max(r.head, start)))), selection.mainIndex);
}

const stays = EditorState.transactionFilter.of((tr) => {
  const start = wordsFrom(tr.startState);
  if (!tr.docChanged || !start || tr.annotation(Transaction.remote) || SETS_THEM.some((e) => tr.isUserEvent(e))) return tr;
  return under(tr, start) ?? tr;
});

const seen = EditorState.transactionFilter.of((tr) => {
  if ((!tr.docChanged && !tr.selection) || !tr.startState.facet(propertiesHidden)) return tr;
  const selection = lowered(tr.newSelection, propsEnd(tr.newDoc));
  return selection ? [tr, { selection, sequential: true }] : tr;
});

/** A page that opens, or comes back from Source mode, with its caret among them. */
const opened = ViewPlugin.fromClass(class {
  constructor(view: EditorView) {
    queueMicrotask(() => {
      if (!view.dom.isConnected) return;
      const selection = lowered(view.state.selection, wordsFrom(view.state));
      if (selection) view.dispatch({ selection });
    });
  }
});

export const propsGuard: Extension = [seen, stays, opened];

/** What changed between two readings of a note, its properties and its words apart: one of each at most, so a caret in
 *  words that stayed is still in them when a property changed at the same time. */
export function changesBetween(was: string, now: string): { from: number; to: number; insert: string }[] {
  const [a, b] = [frontMatterRange(was)?.to ?? 0, frontMatterRange(now)?.to ?? 0];
  const one = (x: string, y: string, at: number) => {
    let start = 0;
    const most = Math.min(x.length, y.length);
    while (start < most && x.charCodeAt(start) === y.charCodeAt(start)) start++;
    let [i, j] = [x.length, y.length];
    while (i > start && j > start && x.charCodeAt(i - 1) === y.charCodeAt(j - 1)) {
      i--;
      j--;
    }
    return i > start || j > start ? [{ from: at + start, to: at + i, insert: y.slice(start, j) }] : [];
  };
  return [...one(was.slice(0, a), now.slice(0, b), 0), ...one(was.slice(a), now.slice(b), a)];
}
