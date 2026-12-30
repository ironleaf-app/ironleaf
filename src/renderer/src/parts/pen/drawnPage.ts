// A drawn page as the pen sees it: a note being read, its pages on paper, the pages on their way to the printer, a
// preview. Every block on it says which line of the note it came from.

import { TOP } from '../../../../shared/free-page';
import type { Box, Stand } from '../../../../shared/ink-layout';
import { lettersOf, writtenAt } from '../../../../shared/ink-letters';
import { tieTo } from '../../../../shared/ink-tie';
import { ON_PAGE, type InkOn, type Tie } from '../../../../shared/note-ink';
import { cornerStand, DAY, mostlyOn, oldCorner, rowsOf, wordsIn, type Page, type PageWord, type Place } from './page';

const PICTURES = 'img, .x-pen-pdf, canvas';
const NOT_WORDS = '.katex-html, .x-pen-layer, script, style, button, .sr-only';

interface Block {
  el: HTMLElement;
  line: number;
}
interface Said {
  nodes: { node: Text; from: number }[];
  shown: string;
  letters: Int32Array;
  /** Where each line of the block begins in what was written. */
  starts: number[];
  written: string;
}

export class DrawnPage implements Page {
  private blocks: Block[] = [];
  private said = new Map<HTMLElement, Said>();

  constructor(
    readonly scroller: HTMLElement,
    /** What holds the words: the page read, or all the sheets of paper. */
    private body: HTMLElement,
    private text: () => string,
  ) {
    this.again();
  }
  get wide(): boolean {
    return !!this.paper();
  }
  /** The page has been drawn anew. */
  again(): void {
    this.said.clear();
    this.blocks = [...this.body.querySelectorAll<HTMLElement>('[data-line]')].filter((el) => !el.matches('input, button, .task-checkbox')).map((el) => ({ el, line: Number(el.dataset.line) })).filter((b) => b.line >= 0);
  }

  sheet(stand: Stand & { el?: HTMLElement }): HTMLElement {
    return stand.el ?? this.scroller;
  }
  private get lines(): string[] {
    return this.text().replace(/\r\n?/g, '\n').split('\n');
  }
  /** The sheet of paper something is on, or the page itself. */
  private over(el: Element): HTMLElement {
    return el.closest<HTMLElement>('.fp-cut, .paper-sheet, .reading-page') ?? this.body;
  }
  private frame(el: Element): Pick<Stand, 'column' | 'edge'> & { el: HTMLElement } {
    const sheet = this.over(el);
    const words = (el.closest('.fp-box, .reading-body, .paper-body') ?? this.body).getBoundingClientRect();
    const page = sheet.classList.contains('paper-sheet') ? sheet.getBoundingClientRect() : this.scroller.getBoundingClientRect();
    // There is paper all round a box.
    if (el.closest('.fp-box')) return { column: { left: words.left, right: words.right }, edge: { left: -1e6, right: 1e6 }, el: sheet };
    return { column: { left: words.left, right: words.right }, edge: { left: page.left + 6, right: page.left + (sheet.classList.contains('paper-sheet') ? page.width : this.scroller.clientWidth) - 6 }, el: sheet };
  }
  private em(el: Element): number {
    return (parseFloat(getComputedStyle(el).fontSize) || 16) * (el.currentCSSZoom || 1);
  }

  /** The block a line is drawn in: the innermost that begins at it, or the last to begin before it. */
  private block(line: number): Block | null {
    let best: Block | null = null;
    for (const b of this.blocks) {
      if (b.line > line) continue;
      if (!best || b.line > best.line || (b.line === best.line && best.el.contains(b.el))) best = b;
    }
    return best;
  }
  /** The parts of one block, when a page ended in the middle of it. */
  private parts(b: Block): HTMLElement[] {
    return this.blocks.filter((o) => o.line === b.line && o.el.tagName === b.el.tagName && !o.el.contains(b.el) || o.el === b.el).map((o) => o.el);
  }
  private wordsOf(b: Block): Said {
    let has = this.said.get(b.el);
    if (has) return has;
    const nodes: Said['nodes'] = [];
    let shown = '';
    for (const el of this.parts(b)) {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => (n instanceof Element ? (n.matches(NOT_WORDS) || (n !== el && n.matches('[data-line]:not(input)')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT));
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        nodes.push({ node: n as Text, from: shown.length });
        shown += n.nodeValue ?? '';
      }
    }
    const { lines } = this;
    const next = this.blocks.reduce((n, o) => (o.line > b.line && o.line < n ? o.line : n), lines.length);
    const starts: number[] = [];
    let written = '';
    for (let i = b.line; i < Math.min(next, b.line + 400); i++) starts.push(written.length), (written += `${lines[i] ?? ''}\n`);
    has = { nodes, shown, starts, written, letters: lettersOf(written, shown) };
    this.said.set(b.el, has);
    return has;
  }
  private rows(s: Said, from: number, to: number): { boxes: Box[]; el: Element } | null {
    const at = (pos: number, end: boolean) => {
      const i = s.nodes.findLastIndex((n) => (end ? n.from < pos : n.from <= pos));
      const one = s.nodes[Math.max(0, i)];
      return one && { node: one.node, offset: Math.max(0, Math.min(one.node.length, pos - one.from)) };
    };
    const [a, b] = [at(from, false), at(Math.max(from, to), to > from)];
    if (!a || !b) return null;
    const range = document.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    let boxes = to > from ? rowsOf(range.getClientRects()) : [];
    if (!boxes.length) {
      // A place between two letters: the edge of the one beside it.
      const before = a.offset > 0;
      range.setStart(a.node, before ? a.offset - 1 : 0);
      range.setEnd(a.node, before ? a.offset : Math.min(1, a.node.length));
      const box = [...range.getClientRects()].at(before ? -1 : 0);
      if (!box) return null;
      const x = before ? box.right : box.left;
      boxes = [{ left: x, right: x, top: box.top, bottom: box.bottom }];
    }
    return boxes.length ? { boxes, el: a.node.parentElement! } : null;
  }

  /** The paper of a page laid out freely, when that is what is drawn. */
  private paper(): HTMLElement | null {
    return this.body.querySelector<HTMLElement>('.fp-paper');
  }
  private corner(): Stand & { el: HTMLElement } {
    const paper = this.paper();
    const zoom = (paper ?? this.body).currentCSSZoom || 1;
    if (paper) {
      const at = paper.getBoundingClientRect();
      return { ...cornerStand(at.left, at.top - TOP * zoom, zoom), el: this.over(paper) };
    }
    const first = this.blocks[0]?.el ?? this.body;
    const { column, el } = this.frame(first);
    return { ...oldCorner(column, first.getBoundingClientRect().top, zoom), el };
  }

  stand(tie: Tie): (Stand & { el: HTMLElement }) | null {
    if (tie.on === 'page') return this.corner();
    const b = this.block(tie.line);
    if (!b) return null;
    if (tie.on === 'picture') {
      const el = [b.el, ...b.el.querySelectorAll<HTMLElement>(PICTURES)].find((e) => e.matches(PICTURES) && e.offsetWidth > 60) ?? b.el;
      return { rows: [el.getBoundingClientRect()], em: this.em(b.el), ...this.frame(b.el), day: el.matches(DAY) };
    }
    const s = this.wordsOf(b);
    const start = s.starts[tie.line - b.line];
    const got = start === undefined ? null : this.rows(s, s.letters[Math.min(s.letters.length - 1, start + tie.from)], s.letters[Math.min(s.letters.length - 1, start + tie.to)]);
    if (!got) {
      const box = b.el.getBoundingClientRect();
      return { rows: [{ left: box.left, right: box.left, top: box.top, bottom: box.top + this.em(b.el) * 1.2 }], em: this.em(b.el), ...this.frame(b.el) };
    }
    const own = got.el.closest('[data-line]') ?? b.el;
    // On paper the letters may run on to the next sheet: what is on this one is drawn here.
    const sheet = this.over(got.el);
    const edge = sheet.getBoundingClientRect();
    const rows = got.boxes.filter((r) => r.top < edge.bottom && r.bottom > edge.top);
    return { rows: rows.length ? rows : got.boxes, em: this.em(own), ...this.frame(got.el), ...(tie.lines > 1 || tie.on !== 'words' ? { foot: this.foot(tie.line + tie.lines - 1) } : {}) };
  }
  private foot(line: number): number {
    const b = this.block(line);
    if (!b) return 0;
    const s = this.wordsOf(b);
    return (this.rows(s, s.shown.trimEnd().length, s.shown.trimEnd().length)?.boxes[0] ?? b.el.getBoundingClientRect()).bottom;
  }

  /** The letter nearest a place, in the nearest block with words of its own. */
  private near(x: number, y: number): { line: number; at: number } | null {
    let best: { b: Block; far: number } | null = null;
    for (const b of this.blocks) {
      const r = b.el.getBoundingClientRect();
      if (!r.height) continue;
      const up = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const across = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const far = up * 4 + across;
      if (best && (far > best.far || (far === best.far && !best.b.el.contains(b.el)))) continue;
      if (this.wordsOf(b).shown.trim()) best = { b, far };
    }
    if (!best) return null;
    const { b } = best;
    const s = this.wordsOf(b);
    const range = document.createRange();
    let near: { node: Text; from: number; box: DOMRect; far: number } | null = null;
    for (const { node, from } of s.nodes) {
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) {
        const far = (y < box.top ? box.top - y : y > box.bottom ? y - box.bottom : 0) * 20 + (x < box.left ? box.left - x : x > box.right ? x - box.right : 0);
        if (box.width && (!near || far < near.far)) near = { node, from, box, far };
      }
    }
    if (!near) return { line: b.line, at: 0 };
    // Between the letters of that run, on that row.
    let [lo, hi] = [0, near.node.length];
    const before = (n: number) => {
      range.setStart(near.node, n);
      range.setEnd(near.node, Math.min(near.node.length, n + 1));
      const r = [...range.getClientRects()].at(-1);
      return !!r && (r.bottom < near.box.top + 2 || (r.top < near.box.bottom - 2 && (r.left + r.right) / 2 < x));
    };
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (before(mid)) lo = mid + 1;
      else hi = mid;
    }
    const at = writtenAt(s.letters, near.from + lo);
    const n = Math.max(0, s.starts.findLastIndex((f) => f <= at));
    return { line: b.line + n, at: at - s.starts[n] };
  }

  tie(over: Box, on?: InkOn): Place | null {
    const paper = this.paper();
    if (paper && ![...paper.querySelectorAll('.fp-box')].some((b) => mostlyOn(over, b.getBoundingClientRect()))) return { tie: ON_PAGE, stand: this.corner() };
    const [x, y] = [(over.left + over.right) / 2, (over.top + over.bottom) / 2];
    for (const el of this.body.querySelectorAll<HTMLElement>(PICTURES)) {
      const r = el.getBoundingClientRect();
      if (r.width > 60 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        const b = this.blocks.findLast((o) => o.el.contains(el));
        if (b) return this.made(tieTo(this.lines, b.line, 0, 0, 'picture'));
      }
    }
    const mid = this.near(x, y);
    if (!mid) return null;
    const { lines } = this;
    const row = this.stand(tieTo(lines, mid.line, mid.at, mid.at, 'words'));
    if (!row) return null;
    const { em, column } = row;
    const tall = (over.bottom - over.top) / (row.rows[0].bottom - row.rows[0].top);
    const side = on === 'left' || on === 'right' ? on : over.right < column.left + em * 0.4 ? 'left' : over.left > column.right - em * 0.4 ? 'right' : null;
    if (side || tall > 2.6) {
      const first = this.near(side ? column.left + 1 : over.left, tall > 2.6 ? over.top + em * 0.5 : y);
      return first && this.made(tieTo(lines, first.line, first.at, first.at, side ?? 'lines'));
    }
    const [a, b] = [this.near(over.left, y), this.near(over.right, y)];
    const [from, to] = a && b && a.line === mid.line && b.line === mid.line && b.at > a.at ? [a.at, b.at] : [mid.at, mid.at];
    return this.made(tieTo(lines, mid.line, from, to, 'words'));
  }
  private made(tie: Tie): Place | null {
    const stand = this.stand(tie);
    return stand && { tie, stand };
  }

  words(over: Box): PageWord[] {
    const out: PageWord[] = [];
    const { lines } = this;
    const mid = this.near((over.left + over.right) / 2, (over.top + over.bottom) / 2);
    const em = mid ? (this.stand(tieTo(lines, mid.line, mid.at, mid.at, 'words'))?.em ?? 16) : 16;
    const seen = new Set<string>();
    for (const y of [(over.top + over.bottom) / 2, over.top - em * 0.5]) {
      const [a, b] = [this.near(over.left - em, y), this.near(over.right + em, y)];
      if (!a || !b || a.line !== b.line) continue;
      for (const [from, to] of wordsIn(lines[a.line] ?? '', Math.min(a.at, b.at), Math.max(a.at, b.at))) {
        const key = `${a.line} ${from}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const row = this.stand(tieTo(lines, a.line, from, to, 'words'))?.rows[0];
        if (row && row.right > row.left) out.push({ ...row, line: a.line, from, to });
      }
    }
    return out.sort((p, q) => p.line - q.line || p.from - q.from);
  }
  tieWords(first: PageWord, last: PageWord): Place | null {
    return first.line === last.line ? this.made(tieTo(this.lines, first.line, first.from, last.to, 'words')) : null;
  }
  tieLines(over: Box, side: 'left' | 'right'): Place | null {
    const x = (over.left + over.right) / 2;
    const some = this.near(x, over.top);
    const { lines } = this;
    const frame = some && this.stand(tieTo(lines, some.line, some.at, some.at, 'words'));
    if (!frame) return null;
    const [a, b] = [this.near(frame.column.left + 1, over.top + frame.em * 0.6), this.near(frame.column.left + 1, over.bottom - frame.em * 0.6)];
    if (!a || !b || b.line < a.line) return null;
    const place = this.made(tieTo(lines, a.line, 0, 0, side, b.line - a.line + 1));
    if (!place || Math.abs(place.stand.rows[0].top - over.top) > frame.em * 1.1 || Math.abs((place.stand.foot ?? 0) - over.bottom) > frame.em * 1.1) return null;
    return place;
  }
}
