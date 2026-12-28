// The note being written, on its paper (9.0): the end of one page and the start of the next drawn between the lines, where
// lib/pages.ts found the printed page will turn. The words themselves never move: only the space between two pages is put in.

import { StateEffect, StateField, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { placeOf, wordsOn, type Paper } from '../../../shared/paper';
import { edgeWords, type Laid } from '../lib/pages';

export interface OnPaper {
  paper: Paper;
  title: string;
  laid: Laid;
  /** The words the pages were found in: a page of other words is found again. */
  of: string;
}

class PageGap extends WidgetType {
  readonly key: string;
  /** `page` ends here; the last one has no page after it. */
  constructor(readonly on: OnPaper, readonly page: number, readonly rest: number, readonly inline: boolean) {
    super();
    this.key = JSON.stringify([page, Math.round(rest), inline, on.laid.count, on.paper, on.title]);
  }
  eq(other: PageGap) {
    return other.key === this.key;
  }
  get estimatedHeight() {
    return this.inline ? -1 : this.height;
  }
  get lineBreaks() {
    return this.inline ? 1 : 0;
  }
  private get height() {
    const { y } = this.on.laid.box;
    return Math.round(this.rest) + y + (this.page < this.on.laid.count ? 24 + y : 0);
  }
  toDOM() {
    const { paper, title, laid } = this.on;
    const el = document.createElement(this.inline ? 'span' : 'div');
    el.className = 'paper-gap';
    el.contentEditable = 'false';
    el.style.height = `${this.height}px`;
    el.setAttribute('aria-hidden', 'true');
    const foot = wordsOn(paper, this.page).bottom;
    if (foot) el.append(edgeWords('bottom', foot, this.page, laid.count, title));
    if (this.page < laid.count) {
      el.append(Object.assign(document.createElement('i'), { className: 'paper-between' }));
      const head = wordsOn(paper, this.page + 1).top;
      if (head) el.append(edgeWords('top', head, this.page + 1, laid.count, title));
    } else el.dataset.last = '';
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

/** Parts drawn whole (a table, a picture, a diagram) can't be parted while they are written: the page turns after them. */
function wholeAt(view: EditorView, pos: number): number {
  let at = pos;
  for (const given of view.state.facet(EditorView.decorations)) {
    const set = typeof given === 'function' ? given(view) : given;
    set.between(pos, pos, (from, to, deco) => {
      if (from < pos && to > pos && deco.spec.widget) at = Math.max(at, Math.min(view.state.doc.length, to + 1));
    });
  }
  return at;
}

export function gapsFor(view: EditorView, on: OnPaper): DecorationSet {
  const { doc } = view.state;
  const out: Range<Decoration>[] = [];
  const taken = new Set<number>();
  on.laid.starts.forEach((s, i) => {
    if (s.line < 0 || s.line >= doc.lines) return;
    const line = doc.line(s.line + 1);
    // A paragraph written over several lines is one block: count on into the lines after it.
    let end = line;
    while (s.said && end.number < doc.lines && doc.line(end.number + 1).text.trim()) end = doc.line(end.number + 1);
    let pos = line.from + (s.said ? placeOf(doc.sliceString(line.from, end.to), s.said) : 0);
    const whole = wholeAt(view, pos);
    if (whole !== pos) {
      let next = doc.lineAt(whole);
      while (!next.length && next.number < doc.lines) next = doc.line(next.number + 1);
      pos = next.from;
    }
    const here = doc.lineAt(pos);
    const inline = pos > here.from && pos < here.to;
    if (!inline && pos > here.from) pos = Math.min(doc.length, here.to + 1);
    if (taken.has(pos)) return;
    taken.add(pos);
    const widget = new PageGap(on, i + 1, s.rest, inline);
    out.push(Decoration.widget({ widget, block: !inline, side: -5 }).range(pos));
  });
  out.push(Decoration.widget({ widget: new PageGap(on, on.laid.count, on.laid.rest, false), block: true, side: 9000 }).range(doc.length));
  return Decoration.set(out, true);
}

/** Blank lines as tall as the space between two paragraphs on paper, and a block with none above it given its own. */
function spacesFor(view: EditorView, on: OnPaper): DecorationSet {
  const { doc } = view.state;
  const out: Range<Decoration>[] = [];
  for (const [n, space] of on.laid.above) {
    if (n < 1 || n >= doc.lines) continue;
    const line = doc.line(n + 1);
    const over = doc.line(n);
    if (!over.text.trim()) out.push(Decoration.line({ class: 'paper-between-lines', attributes: { style: `height:${space}px` } }).range(over.from));
    else if (space > 1) out.push(Decoration.line({ attributes: { style: `padding-block-start:${space}px` } }).range(line.from));
  }
  return Decoration.set(out, true);
}

const putSpaces = StateEffect.define<DecorationSet>();
/** The blank line the caret is on stays a whole line to write on. */
const spaces = StateField.define<{ all: DecorationSet; shown: DecorationSet; at: number }>({
  create: () => ({ all: Decoration.none, shown: Decoration.none, at: -1 }),
  update(value, tr) {
    let { all } = value;
    if (tr.docChanged) all = all.map(tr.changes);
    let given = false;
    for (const e of tr.effects) if (e.is(putSpaces)) [all, given] = [e.value, true];
    const { from } = tr.state.doc.lineAt(tr.state.selection.main.head);
    if (!given && !tr.docChanged && from === value.at) return value;
    if (!all.size) return { all, shown: all, at: from };
    const here = tr.state.doc.lineAt(from);
    // A blank line written on is a line like any other from the first letter.
    return { all, at: from, shown: all.update({ filter: (at, _to, deco) => deco.spec.class !== 'paper-between-lines' || (at !== here.from && !tr.state.doc.lineAt(at).length) }) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.shown),
});

const put = StateEffect.define<DecorationSet>();
const pageGaps = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = tr.docChanged ? value.map(tr.changes) : value;
    for (const e of tr.effects) if (e.is(put)) next = e.value;
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const onPaperField = [pageGaps, spaces];

/** The pages found, drawn; null takes them away. Words typed since they were found wait for the next finding. */
export function drawPages(view: EditorView, on: OnPaper | null): void {
  if (on && view.state.doc.toString() !== on.of) return;
  if (!on && !view.state.field(pageGaps, false)?.size) return;
  view.dispatch({ effects: [put.of(on ? gapsFor(view, on) : Decoration.none), putSpaces.of(on ? spacesFor(view, on) : Decoration.none)] });
}
