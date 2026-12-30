// The page while it is written, as the pen sees it.

import { BlockType, type BlockInfo, type EditorView } from '@codemirror/view';
import type { Box, Stand } from '../../../../shared/ink-layout';
import { tieTo } from '../../../../shared/ink-tie';
import type { InkOn, Tie } from '../../../../shared/note-ink';
import { wordsFrom } from '../../editor/propsGuard';
import { DAY, oldCorner, rowsOf, wordsIn, type Page, type PageWord, type Place } from './page';

/** Pictures ink can lie on, whole. */
const PICTURES = '.x-pen-pdf, .cm-content img, .cm-content canvas';

export class EditorPage implements Page {
  constructor(readonly view: EditorView) {}
  get scroller(): HTMLElement {
    return this.view.scrollDOM;
  }
  sheet(): HTMLElement {
    return this.view.scrollDOM;
  }

  private get lines(): string[] {
    return this.view.state.doc.toString().split('\n');
  }
  private framed: Pick<Stand, 'column' | 'edge'> | null = null;
  /** Looked up once for all that is asked in one go. */
  private frame(): Pick<Stand, 'column' | 'edge'> {
    if (!this.framed) {
      this.framed = this.measured();
      queueMicrotask(() => (this.framed = null));
    }
    return this.framed;
  }
  private measured(): Pick<Stand, 'column' | 'edge'> {
    const words = this.view.contentDOM.getBoundingClientRect();
    const page = this.scroller.getBoundingClientRect();
    const css = getComputedStyle(this.view.contentDOM);
    const [left, right] = [parseFloat(css.paddingLeft) || 0, parseFloat(css.paddingRight) || 0];
    // Shown as pages of paper, the words' box is the paper itself, with its margins inside it.
    const edge = left > 20 ? { left: words.left, right: words.right } : { left: page.left, right: page.left + this.scroller.clientWidth };
    return { column: { left: words.left + left, right: words.right - right }, edge: { left: edge.left + 6, right: edge.right - 6 } };
  }
  /** What stands in for whole lines: a table, a drawing, a picture on a line of its own. */
  private whole(pos: number): BlockInfo | null {
    const block = this.view.lineBlockAt(pos);
    const one = Array.isArray(block.type) ? block.type.find((b) => b.type !== BlockType.Text && b.from <= pos && b.to >= pos && b.to > b.from) : block;
    return one && one.type !== BlockType.Text && one.to > one.from ? one : null;
  }
  private pictureOn(line: number): { box: Box; day: boolean } | null {
    const { doc } = this.view.state;
    if (line >= doc.lines) return null;
    const at = doc.line(line + 1);
    if (at.to < this.view.viewport.from || at.from > this.view.viewport.to) return null;
    for (const el of this.view.contentDOM.querySelectorAll<HTMLElement>(PICTURES)) {
      const pos = this.view.posAtDOM(el);
      if (pos >= at.from && pos <= at.to && el.offsetWidth > 60) return { box: el.getBoundingClientRect(), day: el.matches(DAY) };
    }
    const whole = this.whole(at.from);
    if (!whole) return null;
    const { column } = this.frame();
    return { box: { ...column, top: this.view.documentTop + whole.top, bottom: this.view.documentTop + whole.bottom }, day: false };
  }
  private rows(from: number, to: number): Box[] {
    if (to > from) {
      const [a, b] = [this.view.domAtPos(from, 1), this.view.domAtPos(to, -1)];
      const range = document.createRange();
      try {
        range.setStart(a.node, a.offset);
        range.setEnd(b.node, b.offset);
        const rows = rowsOf(range.getClientRects());
        if (rows.length) return rows;
      } catch {
        // Letters hidden behind a mark: they stand where it does.
      }
    }
    const at = this.view.coordsAtPos(from, 1) ?? this.view.coordsAtPos(from, -1);
    return at ? [{ left: at.left, right: at.left, top: at.top, bottom: at.bottom }] : [];
  }
  private em(pos: number): number {
    const { node } = this.view.domAtPos(pos);
    const line = (node instanceof Element ? node : node.parentElement)?.closest('.cm-line') ?? this.view.contentDOM;
    return parseFloat(getComputedStyle(line).fontSize) || 16;
  }

  stand(tie: Tie): Stand | null {
    const { doc } = this.view.state;
    if (tie.on === 'page') return oldCorner(this.frame().column, this.view.documentTop + this.view.lineBlockAt(wordsFrom(this.view.state)).top);
    if (tie.line >= doc.lines) return null;
    const line = doc.line(tie.line + 1);
    const { viewport } = this.view;
    if (line.to < viewport.from || line.from > viewport.to) return null;
    if (tie.on === 'picture') {
      const on = this.pictureOn(tie.line);
      return on && { rows: [on.box], em: this.em(line.from), ...this.frame(), day: on.day };
    }
    const from = Math.max(viewport.from, line.from + Math.min(tie.from, line.length));
    const to = Math.max(from, Math.min(viewport.to, line.from + Math.min(tie.to, line.length)));
    const rows = this.rows(from, to);
    if (!rows.length) return null;
    return { rows, em: this.em(from), ...this.frame(), ...(tie.lines > 1 || tie.on !== 'words' ? { foot: this.foot(tie.line + tie.lines) } : {}) };
  }
  /** The foot of the letters of a line, counted from 1. */
  private foot(n: number): number {
    const { doc } = this.view.state;
    const line = doc.line(Math.max(1, Math.min(doc.lines, n)));
    const at = this.view.coordsAtPos(line.to, -1);
    return at ? at.bottom : this.view.documentTop + this.view.lineBlockAt(line.from).bottom;
  }

  /** The letter nearest a place, on a line that has some. */
  private near(x: number, y: number): { line: number; at: number } | null {
    const { doc } = this.view.state;
    const { column } = this.frame();
    const pos = this.view.posAtCoords({ x: Math.max(column.left + 1, Math.min(column.right - 1, x)), y }, false);
    const line = doc.lineAt(pos);
    if (line.text.trim()) return { line: line.number, at: pos - line.from };
    for (let by = 1; by < 60; by++) {
      for (const n of [line.number - by, line.number + by]) {
        if (n < 1 || n > doc.lines || !doc.line(n).text.trim()) continue;
        const other = doc.line(n);
        const row = n < line.number ? other.to : other.from;
        const box = this.view.coordsAtPos(row, n < line.number ? -1 : 1);
        const there = box && this.view.posAtCoords({ x: Math.max(column.left + 1, Math.min(column.right - 1, x)), y: (box.top + box.bottom) / 2 }, false);
        return { line: n, at: there && there >= other.from && there <= other.to ? there - other.from : row - other.from };
      }
    }
    return { line: line.number, at: 0 };
  }

  tie(over: Box, on?: InkOn): Place | null {
    const [x, y] = [(over.left + over.right) / 2, (over.top + over.bottom) / 2];
    const { column } = this.frame();
    const mid = this.near(x, y);
    if (!mid) return null;
    const pic = this.pictureUnder(x, y);
    if (pic !== null) return this.made(tieTo(this.lines, pic, 0, 0, 'picture'));
    const start = this.view.state.doc.line(mid.line).from;
    const em = this.em(start);
    const side = on === 'left' || on === 'right' ? on : over.right < column.left + em * 0.4 ? 'left' : over.left > column.right - em * 0.4 ? 'right' : null;
    const row = this.view.coordsAtPos(start + mid.at);
    const tall = row ? (over.bottom - over.top) / (row.bottom - row.top) : 1;
    if (side) {
      const first = tall > 2.6 ? this.near(column.left, over.top + em * 0.5) : this.near(column.left + 1, y);
      return first && this.made(tieTo(this.lines, first.line - 1, first.at, first.at, side));
    }
    if (tall > 2.6) {
      const first = this.near(over.left, over.top + em * 0.5);
      return first && this.made(tieTo(this.lines, first.line - 1, first.at, first.at, 'lines'));
    }
    const [a, b] = [this.near(over.left, y), this.near(over.right, y)];
    if (!a || !b) return null;
    // Words end before the space the ink runs over.
    const [from, to] = a.line === mid.line && b.line === mid.line && b.at > a.at ? [a.at, b.at] : [mid.at, mid.at];
    return this.made(tieTo(this.lines, mid.line - 1, from, to, 'words'));
  }
  private made(tie: Tie): Place | null {
    const stand = this.stand(tie);
    return stand && { tie, stand };
  }
  /** The words chosen, as far as the end of their line. */
  chosen(): Place | null {
    const { doc, selection } = this.view.state;
    const { from, to, empty } = selection.main;
    const line = doc.lineAt(from);
    return empty ? null : this.made(tieTo(this.lines, line.number - 1, from - line.from, Math.min(to, line.to) - line.from, 'words'));
  }
  private pictureUnder(x: number, y: number): number | null {
    const { doc } = this.view.state;
    for (const el of this.view.contentDOM.querySelectorAll<HTMLElement>(PICTURES)) {
      const b = el.getBoundingClientRect();
      if (b.width > 60 && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return doc.lineAt(this.view.posAtDOM(el)).number - 1;
    }
    const block = this.view.lineBlockAtHeight(y - this.view.documentTop);
    const whole = y - this.view.documentTop < block.bottom ? this.whole(block.from) : null;
    return whole ? doc.lineAt(whole.from).number - 1 : null;
  }

  words(over: Box): PageWord[] {
    const { doc } = this.view.state;
    const out: PageWord[] = [];
    const seen = new Set<number>();
    const em = parseFloat(getComputedStyle(this.view.contentDOM).fontSize) || 16;
    for (const y of [(over.top + over.bottom) / 2, over.top - em * 0.5]) {
      const [a, b] = [this.near(over.left - em, y), this.near(over.right + em, y)];
      if (!a || !b || a.line !== b.line) continue;
      const line = doc.line(a.line);
      for (const [from, to] of wordsIn(line.text, Math.min(a.at, b.at), Math.max(a.at, b.at))) {
        if (seen.has(line.from + from)) continue;
        seen.add(line.from + from);
        const rows = this.rows(line.from + from, line.from + to);
        if (rows.length && rows[0].right > rows[0].left) out.push({ ...rows[0], line: a.line - 1, from, to });
      }
    }
    return out.sort((p, q) => p.line - q.line || p.from - q.from);
  }
  tieWords(first: PageWord, last: PageWord): Place | null {
    return first.line === last.line ? this.made(tieTo(this.lines, first.line, first.from, last.to, 'words')) : null;
  }
  tieLines(over: Box, side: 'left' | 'right'): Place | null {
    const { doc } = this.view.state;
    const { column } = this.frame();
    const em = this.em(this.view.viewport.from);
    const [a, b] = [this.near(column.left + 1, over.top + em * 0.6), this.near(column.left + 1, over.bottom - em * 0.6)];
    if (!a || !b || b.line < a.line) return null;
    const [first, foot] = [this.view.coordsAtPos(doc.line(a.line).from, 1), this.foot(b.line)];
    // Beside whole lines, or it is only a shape.
    if (!first || Math.abs(first.top - over.top) > em * 1.1 || Math.abs(foot - over.bottom) > em * 1.1) return null;
    return this.made(tieTo(this.lines, a.line - 1, 0, 0, side, b.line - a.line + 1));
  }
}
