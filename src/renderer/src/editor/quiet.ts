// Writing with no Markdown marks on the page (9.0): "**", "##" and the tags of a look are out of sight for good, not only
// until the caret comes near, so the keys have to treat them as not being there. The arrows step over them, Backspace takes
// the letter before them, a mark never loses its partner, bold goes on across a space, and Enter in the middle of a bold
// or centred line leaves two. Settings › Writing › Show the Markdown marks turns all of this off.

import { completionStatus } from '@codemirror/autocomplete';
import { insertNewlineAndIndent } from '@codemirror/commands';
import { insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Annotation, ChangeSet, EditorSelection, EditorState, Facet, Prec, RangeSet, StateEffect, StateField, Transaction, type ChangeSpec, type Extension, type Line, type SelectionRange, type TransactionSpec } from '@codemirror/state';
import { EditorView, keymap, type DecorationSet } from '@codemirror/view';
import { markLine, type MarkKind, type MarkValue } from '../../../shared/line-marks';
import { LINE_LEAD, styleLine, type RunStyle } from '../../../shared/text-style';

/** Whether the marks stay out of sight wherever the caret is. */
export const quietMarks = Facet.define<boolean, boolean>({ combine: (v) => v.some(Boolean) });
/** What the caret steps over in one: hidden marks ("mark") and things that are one piece ("thing"). */
export const quietAtoms = Facet.define<(view: EditorView) => DecorationSet | null>();

/** A change this file has already put right. */
export const settled = Annotation.define<boolean>();

interface Span {
  from: number;
  to: number;
}
interface MarkPair {
  open: Span;
  shut: Span;
  /** Shows as stars beside a space, so its words' own spaces stand outside it. */
  kind: MarkKind | null;
  /** The whole line's look: it stays when the words go. */
  line: boolean;
  link?: boolean;
}

const KIND: Record<string, [string, MarkKind | null]> = {
  StrongEmphasis: ['EmphasisMark', 'bold'],
  Emphasis: ['EmphasisMark', 'italic'],
  Strikethrough: ['StrikethroughMark', 'strike'],
  Highlight: ['HighlightMark', 'highlight'],
  ColourHighlight: ['ColourHighlightMark', null],
  NvLook: ['NvLookMark', null],
  NvUnder: ['NvUnderMark', null],
  InlineCode: ['CodeMark', null],
};

/** The pairs of marks on the lines from..to, outermost first. */
export function pairsOn(state: EditorState, from: number, to: number): MarkPair[] {
  const a = state.doc.lineAt(from).from;
  const b = state.doc.lineAt(to).to;
  const out: MarkPair[] = [];
  (ensureSyntaxTree(state, b, 40) ?? syntaxTree(state)).iterate({
    from: a,
    to: b,
    enter(node) {
      if (node.name === 'Link') {
        const marks = node.node.getChildren('LinkMark');
        if (marks.length >= 2 && node.node.getChild('URL')) out.push({ open: { from: marks[0].from, to: marks[0].to }, shut: { from: marks[1].from, to: node.to }, kind: null, line: false, link: true });
        return;
      }
      const kind = KIND[node.name];
      if (!kind) return;
      const marks = node.node.getChildren(kind[0]);
      const shut = marks[marks.length - 1];
      if (marks.length < 2 || !shut) return;
      const open = marks[0];
      out.push({ open: { from: open.from, to: open.to }, shut: { from: shut.from, to: shut.to }, kind: kind[1], line: node.name === 'NvLook' && /display:block/.test(state.sliceDoc(open.from, open.to)) });
    },
  });
  return out;
}

const NO_LEAD = /^(?:FencedCode|CodeBlock|HTMLBlock|BlockMath|NvCommentBlock|CommentBlock|Frontmatter|FrontMatter|Table|HorizontalRule)$/;
/** Where a line's words start: after its bullet, tick-box, heading or quote marks. */
export function leadEnd(state: EditorState, line: Line): number {
  const lead = LINE_LEAD.exec(line.text)?.[0] ?? '';
  if (!lead.trim()) return line.from;
  const at = line.from + /^\s*/.exec(lead)![0].length;
  for (let n = syntaxTree(state).resolveInner(at, 1) as { name: string; parent: unknown } | null; n; n = n.parent as typeof n) if (NO_LEAD.test(n.name)) return line.from;
  return line.from + lead.length;
}

// ── What the next letters typed will be ──

export interface Pending {
  marks: Partial<Record<MarkKind, MarkValue>>;
  look: { [K in keyof RunStyle]?: RunStyle[K] | undefined };
}
export const setPending = StateEffect.define<Pending | null>();
/** Bold pressed with nothing chosen, a colour picked before the word: worn by what is typed next. */
export const pendingField = StateField.define<Pending | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setPending)) return e.value;
    return value && (tr.docChanged || tr.selection) ? null : value;
  },
});

/** The smallest change that makes one line read as another. */
export function lineChange(line: { from: number; text: string }, next: string): ChangeSpec | null {
  if (line.text === next) return null;
  let a = 0;
  while (a < line.text.length && a < next.length && line.text[a] === next[a]) a++;
  let [x, y] = [line.text.length, next.length];
  while (x > a && y > a && line.text[x - 1] === next[y - 1]) {
    x--;
    y--;
  }
  return { from: line.from + a, to: line.from + x, insert: next.slice(a, y) };
}

const wearPending = EditorView.inputHandler.of((view, from, to, text) => {
  const pending = view.state.field(pendingField, false);
  const sel = view.state.selection;
  if (!pending || from !== to || sel.ranges.length > 1 || from !== sel.main.head || !text || text.includes('\n')) return false;
  const line = view.state.doc.lineAt(from);
  const at = from - line.from;
  const typed = line.text.slice(0, at) + text + line.text.slice(at);
  // A space alone wears nothing: the look waits for the next letter.
  const words = /\S/.test(text);
  let r = { text: typed, from: at, to: at + text.length };
  if (words) {
    for (const [kind, value] of Object.entries(pending.marks) as [MarkKind, MarkValue][]) r = markLine(r.text, r.from, r.to, kind, value);
    if (Object.keys(pending.look).length) r = styleLine(r.text, r.from, r.to, pending.look);
  }
  const change = lineChange(line, r.text);
  view.dispatch({ ...(change ? { changes: change } : {}), selection: EditorSelection.cursor(line.from + r.to), effects: setPending.of(words ? null : pending), annotations: settled.of(true), userEvent: 'input.type', scrollIntoView: true });
  return true;
});

// ── A mark never loses its partner ──

const TYPED = /^(?:delete|input\.(?:type|paste|drop|complete))/;

const inside = (r: Span, a: number, b: number) => a <= r.from && b >= r.to;

/** The words taken out, without half a pair of marks: the other half stays where it is; marks with no words left go too. */
function kept(state: EditorState, from: number, to: number, insert: string): { from: number; to: number; keep: Span[] } {
  const pairs = pairsOn(state, from, to);
  for (let grown = true; grown && !insert; ) {
    grown = false;
    for (const p of pairs) {
      if (p.line || (inside(p.open, from, to) && inside(p.shut, from, to))) continue;
      if (from <= p.open.to && to >= p.shut.from) {
        [from, to] = [Math.min(from, p.open.from), Math.max(to, p.shut.to)];
        grown = true;
      }
    }
  }
  const keep: Span[] = [];
  for (const p of pairs) {
    const [o, s] = [inside(p.open, from, to), inside(p.shut, from, to)];
    if (o !== s) keep.push(o ? p.open : p.shut);
  }
  return { from, to, keep: keep.sort((a, b) => a.from - b.from) };
}

const partners = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.annotation(settled) || !tr.startState.facet(quietMarks)) return tr;
  const event = tr.annotation(Transaction.userEvent) ?? '';
  if (!TYPED.test(event) || tr.annotation(Transaction.remote)) return tr;
  const start = tr.startState;
  const changes: ChangeSpec[] = [];
  const carets: number[] = [];
  let changed = false;
  let crossed = false;
  let moved = 0;
  const touched: [number, number][] = [];
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, ins) => {
    const insert = ins.toString();
    touched.push([fromA, toA]);
    if (toA > fromA && start.doc.lineAt(fromA).number !== start.doc.lineAt(toA).number) crossed = true;
    const k = toA > fromA ? kept(start, fromA, toA, insert) : { from: fromA, to: toA, keep: [] };
    if (k.keep.length || k.from !== fromA || k.to !== toA) changed = true;
    carets.push(k.from + moved + insert.length);
    let at = k.from;
    let first = insert;
    for (const s of [...k.keep, { from: k.to, to: k.to }]) {
      if (s.from > at || first) changes.push({ from: at, to: s.from, insert: first });
      moved += first.length - (s.from - at);
      first = '';
      at = s.to;
    }
  });
  const base: TransactionSpec | Transaction = changed
    ? {
        changes,
        selection: EditorSelection.create(carets.map((c) => EditorSelection.cursor(c)), Math.min(start.selection.mainIndex, carets.length - 1)),
        effects: tr.effects,
        scrollIntoView: tr.scrollIntoView,
        annotations: [Transaction.userEvent.of(event)],
      }
    : tr;
  const mid = changed ? start.update({ ...(base as TransactionSpec), filter: false }) : tr;
  // One place at a time from here: several carets are left with their marks whole.
  if (touched.length !== 1) return base;
  const state = mid.state;
  const set = mid.changes;
  const line = state.doc.lineAt(state.selection.main.head);
  const head = state.selection.main.head - line.from;
  // Two lines made one: their looks made one too, standing where the first line stood.
  if (crossed && /<(?:span|u)\b/i.test(line.text)) {
    const tidy = styleLine(line.text, head, head, {});
    const change = lineChange(line, tidy.text);
    if (change) return [base, { changes: change, selection: EditorSelection.cursor(line.from + tidy.from), sequential: true }];
  }
  // The space at the end of bold words stands outside the marks, and the next letter is bold again.
  const [a, b] = touched[0];
  for (const p of pairsOn(start, a, b).reverse()) {
    if (!p.kind || (a <= p.open.from && b >= p.shut.to)) continue;
    const from = set.mapPos(p.open.to, -1);
    const to = set.mapPos(p.shut.from, 1);
    if (from >= to || state.doc.lineAt(from).number !== state.doc.lineAt(to).number) continue;
    const words = state.sliceDoc(from, to);
    const end = /\s+$/.exec(words)?.[0].length ?? 0;
    const lead = /^\s+/.exec(words)?.[0].length ?? 0;
    if ((!end && !lead) || end === words.length) continue;
    const wear: Pending = { marks: {}, look: {} };
    const at = state.selection.main.head;
    if (end) {
      // Every mark that shuts here is stepped over at once ("***both***").
      let stop = to;
      for (let more = true; more; ) {
        more = false;
        for (const q of pairsOn(start, a, b)) {
          const s = { from: set.mapPos(q.shut.from, 1), to: set.mapPos(q.shut.to, 1) };
          if (s.from !== stop || s.to <= stop) continue;
          if (q.kind) wear.marks[q.kind] = q.kind === 'highlight' ? 'yellow' : 'on';
          stop = s.to;
          more = true;
        }
      }
      const space = state.sliceDoc(to - end, to);
      const marks = state.sliceDoc(to, stop);
      return [base, { changes: { from: to - end, to: stop, insert: marks + space }, ...(at === to ? { selection: EditorSelection.cursor(stop), effects: setPending.of(wear) } : {}), sequential: true }];
    }
    let stop = from;
    for (let more = true; more; ) {
      more = false;
      for (const q of pairsOn(start, a, b)) {
        const o = { from: set.mapPos(q.open.from, -1), to: set.mapPos(q.open.to, -1) };
        if (o.to !== stop || o.from >= stop) continue;
        stop = o.from;
        more = true;
      }
    }
    return [base, { changes: { from: stop, to: from + lead, insert: state.sliceDoc(from, from + lead) + state.sliceDoc(stop, from) }, sequential: true }];
  }
  return base;
});

// ── The keys ──

type AtomKind = 'mark' | 'thing';
/** What ends (or starts) exactly here that the caret steps over. */
function atomAt(view: EditorView, pos: number, side: -1 | 1): { from: number; to: number; kind: AtomKind } | null {
  let found: { from: number; to: number; kind: AtomKind } | null = null;
  for (const get of view.state.facet(quietAtoms))
    get(view)?.between(pos, pos, (from, to, deco) => {
      if (from < to && (side < 0 ? to === pos : from === pos) && (!found || to - from > found.to - found.from)) found = { from, to, kind: (deco.spec as { quiet?: AtomKind }).quiet ?? 'thing' };
    });
  return found;
}
/** Past every hidden mark that ends here. */
function pastMarks(view: EditorView, pos: number, side: -1 | 1): number {
  for (let a = atomAt(view, pos, side); a && a.kind === 'mark'; a = atomAt(view, pos, side)) pos = side < 0 ? a.from : a.to;
  return pos;
}

const on = (view: EditorView) => view.state.facet(quietMarks) && completionStatus(view.state) !== 'active';

function arrow(view: EditorView, forward: boolean, extend: boolean): boolean {
  if (!on(view)) return false;
  const { state } = view;
  const step = (r: SelectionRange): SelectionRange => {
    if (!r.empty && !extend) return EditorSelection.cursor(forward ? r.to : r.from);
    const line = state.doc.lineAt(r.head);
    const start = leadEnd(state, line);
    let head: number;
    if (!forward && pastMarks(view, r.head, -1) <= start && start > line.from) head = Math.max(0, line.from - 1);
    else {
      const past = pastMarks(view, r.head, forward ? 1 : -1);
      head = view.moveByChar(EditorSelection.cursor(past), forward).head;
    }
    return extend ? EditorSelection.range(r.anchor, head) : EditorSelection.cursor(head);
  };
  // Right to left the arrows mean the other way; CodeMirror's own keys know how.
  if (view.textDirectionAt(state.selection.main.head) !== view.textDirection) return false;
  const next = EditorSelection.create(state.selection.ranges.map(step), state.selection.mainIndex);
  if (next.eq(state.selection)) return false;
  view.dispatch({ selection: next, scrollIntoView: true, userEvent: 'select' });
  return true;
}

/** What opens a line, taken off a step at a time: a callout's kind, a heading, a list's mark, a quote's bar. */
const LEAD_PARTS = /^(\s*)((?:>\s?)*)((?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?(#{1,6}\s+)?(\[![\w-]+\][+-]?\s*)?$/;
function plainer(view: EditorView, line: Line, end: number): boolean {
  const m = LEAD_PARTS.exec(line.text.slice(0, end - line.from));
  if (!m) return false;
  const [, indent, quote, list = '', heading = '', callout = ''] = m;
  const cut = (from: number, length: number) => {
    view.dispatch({ changes: { from, to: from + length }, selection: EditorSelection.cursor(end - length), annotations: settled.of(true), userEvent: 'delete.backward', scrollIntoView: true });
    return true;
  };
  if (callout) return cut(end - callout.length, callout.length);
  if (heading) return cut(end - heading.length, heading.length);
  // A step in comes out a step before it stops being an item.
  if (list && indent && !quote) return cut(line.from, indent.startsWith('\t') ? 1 : Math.min(indent.length, view.state.tabSize));
  if (list) return cut(end - list.length, list.length);
  if (quote) {
    const last = /(?:>\s?)$/.exec(quote)![0].length;
    return cut(end - last, last);
  }
  return false;
}

function backspace(view: EditorView): boolean {
  if (!on(view)) return false;
  const { state } = view;
  const sel = state.selection;
  if (state.readOnly || sel.ranges.length > 1 || !sel.main.empty) return false;
  const head = sel.main.head;
  const line = state.doc.lineAt(head);
  const at = pastMarks(view, head, -1);
  const start = leadEnd(state, line);
  const go = (from: number, to: number, caret = from) => {
    view.dispatch({ changes: { from, to }, selection: EditorSelection.cursor(caret), userEvent: 'delete.backward', scrollIntoView: true });
    return true;
  };
  if (at <= start && start > line.from) return plainer(view, line, start);
  if (at <= line.from) {
    if (line.from === 0) return at !== head;
    return at === head ? false : go(line.from - 1, line.from);
  }
  const thing = atomAt(view, at, -1);
  if (thing) return go(thing.from, thing.to);
  if (at === head) return false;
  const before = view.moveByChar(EditorSelection.cursor(at), false).head;
  return go(Math.min(before, at - 1), at);
}

function del(view: EditorView): boolean {
  if (!on(view)) return false;
  const { state } = view;
  const sel = state.selection;
  if (state.readOnly || sel.ranges.length > 1 || !sel.main.empty) return false;
  const head = sel.main.head;
  const line = state.doc.lineAt(head);
  const at = pastMarks(view, head, 1);
  const go = (from: number, to: number) => {
    view.dispatch({ changes: { from, to }, selection: EditorSelection.cursor(head), userEvent: 'delete.forward', scrollIntoView: true });
    return true;
  };
  if (at >= line.to) {
    if (line.to >= state.doc.length) return at !== head;
    // The next line comes up without what opened it.
    const next = state.doc.line(line.number + 1);
    const lead = leadEnd(state, next);
    return at === head && lead === next.from ? false : go(line.to, lead);
  }
  const thing = atomAt(view, at, 1);
  if (thing) return go(thing.from, thing.to);
  if (at === head) return false;
  return go(at, Math.max(at + 1, view.moveByChar(EditorSelection.cursor(at), true).head));
}

/** Enter inside marks: they shut before the new line and open again after it; at the end of a centred line, the next is centred. */
function enter(view: EditorView): boolean {
  if (!on(view) || view.state.readOnly || view.state.selection.ranges.length > 1) return false;
  if (!view.state.selection.main.empty) view.dispatch(view.state.replaceSelection(''), { userEvent: 'delete.selection' });
  const { state } = view;
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  const round = pairsOn(state, head, head).filter((p) => p.open.to <= head && head <= p.shut.from);
  if (!round.length) return false;
  const atEnd = pastMarks(view, head, 1) >= line.to;
  const atStart = !atEnd && pastMarks(view, head, -1) <= leadEnd(state, line);
  let [at, shut, open, after] = [head, '', '', ''];
  if (atEnd) {
    at = line.to;
    const own = round.find((p) => p.line);
    // The next line stands where this one does, with the same room; a colour behind a line is that line's own.
    if (own) {
      const look = state.sliceDoc(own.open.from, own.open.to).replace(/;?background:[^;"]+/, '');
      [open, after] = [look, '</span>'];
    }
  } else if (atStart) {
    at = Math.min(...round.filter((p) => pastMarks(view, p.open.to, -1) <= leadEnd(state, line)).map((p) => p.open.from), head);
  } else {
    shut = round.toReversed().map((p) => state.sliceDoc(p.shut.from, p.shut.to)).join('');
    open = round.map((p) => state.sliceDoc(p.open.from, p.open.to)).join('');
  }
  const one = state.update({ changes: { from: at, insert: shut }, selection: EditorSelection.cursor(at + shut.length), filter: false });
  let two: Transaction | null = null;
  const run = { state: one.state, dispatch: (tr: Transaction) => void (two = tr) };
  if (!insertNewlineContinueMarkupCommand({ nonTightLists: false })(run)) insertNewlineAndIndent(run);
  if (!two) return false;
  const next = two as Transaction;
  const caret = next.state.selection.main.head;
  const all = one.changes.compose(next.changes).compose(ChangeSet.of([{ from: caret, insert: open + after }], next.state.doc.length));
  view.dispatch({ changes: all, selection: EditorSelection.cursor(caret + open.length), annotations: settled.of(true), userEvent: 'input', scrollIntoView: true });
  return true;
}

/** Two places look the same where a hidden mark is. A caret put there goes on in the words before it, as in any word
 *  processor (at the start of a line, in the words after it); after a link, it is out of the link. */
function sameSide(state: EditorState, pos: number, start: number): number {
  const pairs = pairsOn(state, pos, pos);
  if (!pairs.length) return pos;
  const go = (at: number, side: -1 | 1): number => {
    for (let more = true; more; ) {
      more = false;
      for (const p of pairs) {
        for (const m of [p.open, p.shut])
          if (side < 0 ? m.to === at && m.from < at : m.from === at && m.to > at) {
            at = side < 0 ? m.from : m.to;
            more = true;
          }
      }
    }
    return at;
  };
  const back = go(pos, -1);
  if (back <= start) return go(Math.max(start, back), 1);
  const link = pairs.find((p) => p.link && p.shut.from === back);
  return link ? link.shut.to : back;
}

/** A caret on its own never stands before a line's bullet, tick-box or heading marks: it stands where the words start. */
const pastLead = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.annotation(settled) || !tr.startState.facet(quietMarks)) return tr;
  let moved = false;
  const ranges = tr.newSelection.ranges.map((r) => {
    if (!r.empty) return r;
    const line = tr.newDoc.lineAt(r.head);
    const end = /^\s*(?:[-*+>#]|\d)/.test(line.text) ? leadEnd(tr.state, line) : line.from;
    const at = tr.isUserEvent('select') && !tr.docChanged ? sameSide(tr.state, Math.max(r.head, end), end) : Math.max(r.head, end);
    if (at === r.head) return r;
    moved = true;
    return EditorSelection.cursor(at, r.assoc, undefined, r.goalColumn);
  });
  return moved ? [tr, { selection: EditorSelection.create(ranges, tr.newSelection.mainIndex), sequential: true }] : tr;
});

export const quietWriting: Extension = [
  quietMarks.of(true),
  EditorView.atomicRanges.of((view) => view.state.facet(quietAtoms).map((get) => get(view)).find((x) => !!x) ?? RangeSet.empty),
  partners,
  pastLead,
  Prec.high(wearPending),
  Prec.high(
    keymap.of([
      { key: 'ArrowLeft', run: (v) => arrow(v, false, false), shift: (v) => arrow(v, false, true) },
      { key: 'ArrowRight', run: (v) => arrow(v, true, false), shift: (v) => arrow(v, true, true) },
      { key: 'Backspace', run: backspace, shift: backspace },
      { key: 'Delete', run: del },
      { key: 'Enter', run: enter },
    ]),
  ),
];
