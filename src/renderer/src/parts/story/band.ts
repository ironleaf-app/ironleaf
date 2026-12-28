// The band of who wrote what while a note is written: a mark down the left of each line, moving with the lines as they
// are typed. Drawn only for the lines in sight.

import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { BlockType, type EditorView, layer, type LayerMarker } from '@codemirror/view';
import { bandRoom } from './editor';

/** How one line is marked. */
export interface Mark {
  hand: string;
  /** Whose hand changed it since, when another's. */
  also?: string;
  /** 1 newest, 3 oldest. */
  age: 1 | 2 | 3;
  says: string;
}

const setMarks = StateEffect.define<readonly (Mark | null)[]>();

/** Each marked line by where it starts, carried along by every change. */
const marks = StateField.define<{ at: number; mark: Mark }[]>({
  create: () => [],
  update(was, tr) {
    for (const e of tr.effects) if (e.is(setMarks)) return e.value.flatMap((mark, i) => (mark && i < tr.state.doc.lines ? [{ at: tr.state.doc.line(i + 1).from, mark }] : []));
    if (!tr.docChanged) return was;
    const now = new Map(was.map(({ at, mark }) => [tr.state.doc.lineAt(tr.changes.mapPos(at, 1)).from, mark]));
    return [...now].map(([at, mark]) => ({ at, mark }));
  },
});

/** How far left of the words the band stands, past the handles. */
const OUT = 60;

class Drawn implements LayerMarker {
  constructor(private readonly left: number, private readonly top: number, private readonly height: number, private readonly line: number, private readonly mark: Mark) {}
  eq(o: LayerMarker): boolean {
    return o instanceof Drawn && o.left === this.left && o.top === this.top && o.height === this.height && o.line === this.line && o.mark === this.mark;
  }
  draw(): HTMLElement {
    const el = document.createElement('div');
    this.update(el);
    return el;
  }
  update(el: HTMLElement): boolean {
    dress(el, this.mark, this.line);
    el.style.cssText = `left:${this.left}px;top:${this.top}px;height:${this.height}px`;
    return true;
  }
}

export function dress(el: HTMLElement, mark: Mark, line: number): void {
  el.className = 'x-story-mark';
  el.title = mark.says;
  el.dataset.hand = mark.hand;
  el.dataset.age = String(mark.age);
  el.dataset.line = String(line);
  if (mark.also) el.dataset.also = mark.also;
  else delete el.dataset.also;
}

function draw(view: EditorView): Drawn[] {
  const all = view.state.field(marks);
  if (!all.length) return [];
  const box = view.scrollDOM.getBoundingClientRect();
  const left = Math.max(2, view.contentDOM.getBoundingClientRect().left - box.left - OUT);
  const down = view.documentTop - box.top + view.scrollDOM.scrollTop;
  const out: Drawn[] = [];
  let n = 0;
  for (const block of view.viewportLineBlocks) {
    while (n < all.length && all[n].at < block.from) n++;
    const from = n;
    while (n < all.length && all[n].at <= block.to) n++;
    // Without what stands over the line in the same block (the note's name, over its first).
    const own = Array.isArray(block.type) ? (block.type.find((b) => b.type === BlockType.Text) ?? block) : block;
    // A table is one block of many lines: each has its share of the height.
    const tall = own.height / Math.max(1, n - from);
    if (tall < 4) continue;
    for (let i = from; i < n; i++) out.push(new Drawn(left, down + own.top + (i - from) * tall, tall, view.state.doc.lineAt(all[i].at).number - 1, all[i].mark));
  }
  return out;
}

/** Marks the lines of an editor, putting the band in first when it isn't there. */
export function mark(view: EditorView, of: readonly (Mark | null)[]): void {
  view.dispatch({ effects: view.state.field(marks, false) ? setMarks.of(of) : bandRoom.reconfigure(band(of)) });
}

const band = (first: readonly (Mark | null)[]): Extension => [
  marks.init((state) => first.flatMap((mark, i) => (mark && i < state.doc.lines ? [{ at: state.doc.line(i + 1).from, mark }] : []))),
  layer({ above: true, class: 'x-story-band', update: (u) => u.docChanged || u.viewportChanged || u.geometryChanged || u.transactions.some((t) => t.effects.some((e) => e.is(setMarks))), markers: draw }),
];
