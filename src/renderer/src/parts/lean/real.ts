// The note's own page, under the one that folds: where each of its lines stands now, so the first moment of leaning back
// and the last of leaning in can't be told from it.

import { EditorView } from '@codemirror/view';
import type { Lean } from '../../../../shared/lean';
import type { Unit } from './draw';
import { leadOf } from './fold';
import type { At } from './state';

export interface RealPage {
  /** What scrolls. */
  box: HTMLElement;
  /** What stands over the words: the note's name and what is known about it. */
  head: HTMLElement | null;
  /** What the words stand in: its width, and on paper its edges, are taken from here. */
  words: HTMLElement;
  foot: HTMLElement | null;
  lead(unit: Unit): At | null;
  /** Where one piece begins, for what is on the page. */
  leadOfPiece(piece: number): At | null;
  pieceAt(x: number, y: number): number;
  /** Scrolls until a piece stands at a height in the window, or as near to it as the page goes. */
  bring(piece: number, y: number): Promise<void>;
}

const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/** The piece that begins last at or before a line and a letter of it. */
function pieceOf(note: Lean, line: number, col: number): number {
  const block = note.blocks.findLast((b) => b.line <= line && b.last > b.first);
  if (!block) return 0;
  if (block.kind === 'row') return Math.min(block.last - 1, block.first + Math.max(0, line - block.line - 1));
  const starts = lineStarts(note);
  const at = (starts[line] ?? 0) + col;
  let piece = block.first;
  block.spans.forEach(([from], i) => from <= at && (piece = block.first + i));
  return Math.min(piece, block.last - 1);
}
const STARTS = new WeakMap<Lean, number[]>();
function lineStarts(note: Lean): number[] {
  let at = STARTS.get(note);
  if (!at) {
    at = [0];
    for (let i = note.text.indexOf('\n'); i >= 0; i = note.text.indexOf('\n', i + 1)) at.push(i + 1);
    STARTS.set(note, at);
  }
  return at;
}
/** A piece's place in the file, as a line and a letter of it. */
export function placeOf(note: Lean, piece: number, end = false): { line: number; col: number } {
  const p = note.pieces[piece];
  const b = note.blocks[p.block];
  if (b.kind === 'row') return { line: b.line + (piece - b.first ? piece - b.first + 1 : 0), col: 0 };
  const span = b.spans[piece - b.first];
  if (!span) return { line: b.line, col: 0 };
  const starts = lineStarts(note);
  const at = end ? span[1] : span[0];
  let line = b.line;
  while (line + 1 < starts.length && starts[line + 1] <= at) line++;
  return { line, col: at - starts[line] };
}

/** The page being written on. */
export function writing(view: EditorView, note: Lean, head: HTMLElement | null): RealPage {
  const box = view.scrollDOM;
  const doc = () => view.state.doc;
  const posOf = (piece: number, end = false) => {
    const { line, col } = placeOf(note, piece, end);
    const at = doc().line(Math.min(doc().lines, line + 1));
    return Math.min(at.to, at.from + col);
  };
  const rows = (unit: Unit): At | null => {
    const line = note.blocks[note.pieces[unit.first].block].line + 1;
    for (const table of view.contentDOM.querySelectorAll('table')) {
      if (doc().lineAt(view.posAtDOM(table)).number !== line) continue;
      const row = table.rows[unit.first - note.blocks[note.pieces[unit.first].block].first];
      return row ? leadOf(row) : null;
    }
    return null;
  };
  const leadOfPiece = (piece: number): At | null => {
    const at = posOf(piece);
    if (at < view.viewport.from || at > view.viewport.to) return null;
    const r = view.coordsAtPos(at, 1);
    return r && { x: r.left, y: r.top };
  };
  return {
    box,
    head,
    words: view.contentDOM,
    foot: view.contentDOM.querySelector<HTMLElement>('.n-foot'),
    lead: (u) => (u.kind === 'row' ? rows(u) : u.kind === 'code' || u.kind === 'picture' || u.kind === 'embed' ? null : leadOfPiece(u.first)),
    leadOfPiece,
    pieceAt: (x, y) => {
      const at = doc().lineAt(view.posAtCoords({ x, y }, false));
      return pieceOf(note, at.number - 1, view.posAtCoords({ x, y }, false) - at.from);
    },
    async bring(piece, y) {
      view.dispatch({ effects: EditorView.scrollIntoView(posOf(piece), { y: 'start', yMargin: Math.max(0, y - box.getBoundingClientRect().top) }) });
      await frame();
      await frame();
      const at = leadOfPiece(piece);
      if (at && Math.abs(at.y - y) > 0.5) {
        box.scrollTop += at.y - y;
        await frame();
        await frame();
      }
    },
  };
}

/** The page being read, on paper or off. */
export function reading(box: HTMLElement, note: Lean): RealPage {
  const byLine = new Map<number, HTMLElement[]>();
  for (const el of box.querySelectorAll<HTMLElement>('[data-line]:not(input)')) {
    const line = Number(el.dataset.line);
    byLine.set(line, [...(byLine.get(line) ?? []), el]);
  }
  const lead = (u: Unit): At | null => {
    const b = note.blocks[note.pieces[u.first].block];
    const all = byLine.get(b.line);
    if (b.kind === 'row') {
      const row = (all?.find((el) => el.tagName === 'TABLE') as HTMLTableElement | undefined)?.rows[u.first - b.first];
      return row ? leadOf(row) : null;
    }
    const el = all?.find((x) => x.tagName === u.el.tagName) ?? all?.[0];
    return el ? leadOf(el) : null;
  };
  const leadOfPiece = (piece: number): At | null => {
    const el = byLine.get(note.blocks[note.pieces[piece].block].line)?.[0];
    return el ? leadOf(el) : null;
  };
  return {
    box,
    head: box.querySelector<HTMLElement>('.reading-page > .n-head'),
    words: box.querySelector<HTMLElement>('.paper-sheet') ?? box.querySelector<HTMLElement>('.reading-body') ?? box,
    foot: box.querySelector<HTMLElement>('.n-foot'),
    lead,
    leadOfPiece,
    pieceAt: (x, y) => {
      let line = -1;
      for (const [at, els] of byLine) for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.top <= y + 1 && r.left <= x + 400 && at > line) line = at;
      }
      return pieceOf(note, Math.max(0, line), 0);
    },
    async bring(piece, y) {
      const at = leadOfPiece(piece);
      if (at) box.scrollTop += at.y - y;
      await frame();
    },
  };
}
