// A note laid out as real pages (9.0). The note is drawn once, out of sight, as wide as the words of its paper; the pages end
// where src/shared/paper.ts says; and each page is a copy of what stands between two ends. The page view, print, PDF and the
// ends drawn in the editor all come from here, so what is seen is what comes out.

import { lookColours, lookShape, partsOf, type LookPrefs } from '../../../shared/looks';
import { fillPage, pageStarts, paperBox, wordsOn, type Paper, type PaperBox, type Unit } from '../../../shared/paper';
import type { PaperLines } from '../../../shared/paper-lines';
import { readProps } from '../../../shared/frontmatter';
import { isFreePage } from '../../../shared/notebooks';
import { stripOf } from './freeSheet';
import { hydrate } from './hydrate';
import { renderMarkdown } from './markdownRender';

export interface PageOf {
  /** The note's words, without its details. */
  text: string;
  path: string;
  /** The name at the top; null for a note that shows none. */
  title: string | null;
  paper: Paper;
  /** The size and letters the note is written in. */
  size: number;
  face: string | null;
  /** The paper is ruled: every line of words takes a whole number of rules. */
  lines?: PaperLines;
  /** Drawn in the look's inks by day on white, whatever the window is wearing: for paper and for files. */
  ink?: LookPrefs;
}
export interface PageStart {
  /** The line of the text a page starts in. */
  line: number;
  /** What stands before the start inside that line's own block; '' when the page starts with the block. */
  said: string;
  /** The room left at the foot of the page before it. */
  rest: number;
}
export interface Laid {
  box: PaperBox;
  pages: HTMLElement[];
  /** How many there are. */
  count: number;
  starts: PageStart[];
  /** The room left at the foot of the last page. */
  rest: number;
  /** The space above each block, by the line of the text it starts in. */
  above: [number, number][];
}

interface Spot {
  node: Node;
  offset: number;
}
interface Piece extends Unit {
  at(): Spot;
  el: Element;
}

const before = (el: Element): Spot => ({ node: el.parentNode!, offset: [...el.parentNode!.childNodes].indexOf(el) });
const BLOCK = 'p, ul, ol, li, table, blockquote, pre, div, h1, h2, h3, h4, h5, h6, hr, figure, section, nav, details';
/** A name goes with what it is the name of: never by itself at the foot of a page. */
const isName = (el: Element) => el.matches('h1, h2, h3, h4, h5, h6, .x-make-tabname, .x-make-name');
const isWhole = (el: Element) => isName(el) || el.matches('hr, img, figure, .nv-columns, .math-block, .nv-mermaid, .nv-chart, .nv-query, .nv-tasks, .nv-embed, iframe, video, audio');

/** The lines a run of words is drawn on, as the tops and bottoms of their boxes. */
function linesOf(nodes: Node[], box: { top: number; bottom: number }): { top: number; bottom: number }[] {
  const range = document.createRange();
  range.setStartBefore(nodes[0]);
  range.setEndAfter(nodes.at(-1)!);
  const lines: { top: number; bottom: number }[] = [];
  for (const r of [...range.getClientRects()].filter((r) => r.height > 0).toSorted((a, b) => a.top - b.top || a.left - b.left)) {
    const last = lines.at(-1);
    const middle = (r.top + r.bottom) / 2;
    if (last && middle < last.bottom && middle > last.top - 1) {
      last.bottom = Math.max(last.bottom, r.bottom);
      last.top = Math.min(last.top, r.top);
    } else lines.push({ top: r.top, bottom: r.bottom });
  }
  if (!lines.length) return [box];
  return lines.map((l, i) => ({ top: i ? (lines[i - 1].bottom + l.top) / 2 : box.top, bottom: i === lines.length - 1 ? box.bottom : (l.bottom + lines[i + 1].top) / 2 }));
}

/** The first letter drawn below `y` among these nodes. */
function spotBelow(nodes: Node[], y: number): Spot {
  const range = document.createRange();
  const middle = (r: DOMRect) => (r.top + r.bottom) / 2;
  let last: Spot = { node: nodes.at(-1)!, offset: 0 };
  for (const root of nodes) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = root.nodeType === Node.TEXT_NODE ? root : walk.nextNode(); t; t = root.nodeType === Node.TEXT_NODE ? null : walk.nextNode()) {
      const long = t.textContent!.length;
      range.selectNodeContents(t);
      const rects = range.getClientRects();
      if (!rects.length) continue;
      last = { node: t, offset: long };
      if (middle(rects[rects.length - 1]) < y) continue;
      const below = (i: number): boolean => {
        for (let k = i; k < long; k++) {
          range.setStart(t!, k);
          range.setEnd(t!, k + 1);
          const r = range.getClientRects();
          if (r.length) return middle(r[r.length - 1]) >= y;
        }
        return true;
      };
      let [low, high] = [0, long - 1];
      while (low < high) {
        const mid = (low + high) >> 1;
        if (below(mid)) high = mid;
        else low = mid + 1;
      }
      return { node: t, offset: low };
    }
  }
  return last;
}

/** Everything a page can end between, from the top of the note to the bottom. */
function piecesOf(flow: HTMLElement): Piece[] {
  const out: Piece[] = [];
  const edge = flow.getBoundingClientRect().top;
  let fresh = false;
  let held = false;
  const add = (el: Element, r: { top: number; bottom: number }, at: () => Spot, more: Partial<Unit> = {}) => {
    if (r.bottom - r.top <= 0) return;
    out.push({ top: r.top - edge, bottom: r.bottom - edge, at, el, held: held || more.held, again: more.again, fresh: fresh || undefined });
    [fresh, held] = [false, false];
  };
  const words = (el: Element, nodes: Node[], box: { top: number; bottom: number }, first: Element | null) => {
    const lines = linesOf(nodes, box);
    lines.forEach((l, i) => {
      // Never one line of a paragraph by itself at the foot of a page or the top of the next.
      const alone = i === 1 || (i > 0 && i === lines.length - 1);
      add(el, l, i || !first ? () => spotBelow(nodes, l.top) : () => before(first), { held: alone });
    });
  };
  const walk = (el: Element) => {
    if (el.matches('.nv-page-break')) return void (fresh = true);
    const box = el.getBoundingClientRect();
    if (!box.height) return;
    if (el.matches('table')) {
      const rows = [...el.querySelectorAll(':scope > * > tr, :scope > tr')];
      const names = el.querySelector(':scope > thead')?.getBoundingClientRect().height ?? 0;
      rows.forEach((row, i) => {
        const r = row.getBoundingClientRect();
        add(row, { top: i ? r.top : box.top, bottom: i === rows.length - 1 ? box.bottom : r.bottom }, () => before(i ? row : el), { held: i > 0 && !!rows[i - 1].closest('thead'), again: names && !row.closest('thead') ? names : undefined });
      });
      return;
    }
    if (isWhole(el)) {
      add(el, box, () => before(el));
      if (isName(el)) held = true;
      return;
    }
    const kids = [...el.childNodes].filter((n) => n.nodeType === Node.ELEMENT_NODE || n.textContent!.trim());
    const blocks = kids.filter((n): n is Element => n instanceof Element && n.matches(BLOCK));
    if (!blocks.length) return kids.length ? words(el, kids, box, el) : add(el, box, () => before(el));
    // Words, then blocks inside (a list line with a list under it, a callout and its title).
    let run: Node[] = [];
    let opened = false;
    const say = (until: number) => {
      if (!run.length) return;
      const range = document.createRange();
      range.setStartBefore(run[0]);
      range.setEndAfter(run.at(-1)!);
      const r = range.getBoundingClientRect();
      if (r.height) words(el, run, { top: opened ? r.top : box.top, bottom: Math.max(r.bottom, Math.min(until, r.bottom + 12)) }, opened ? null : el);
      opened = true;
      run = [];
    };
    for (const k of kids) {
      if (k instanceof Element && k.matches(BLOCK)) {
        say(k.getBoundingClientRect().top);
        const from = out.length;
        walk(k);
        // The box round the first of them starts with it.
        if (!opened && out.length > from) out[from] = { ...out[from], top: box.top - edge, at: () => before(el) };
        opened = true;
      } else run.push(k);
    }
    say(box.bottom);
  };
  for (const el of flow.children) walk(el);
  return out;
}

/** A copy of what stands between two spots, inside copies of everything round it. */
function between(flow: HTMLElement, from: Spot, to: Spot | null): DocumentFragment {
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  if (to) range.setEnd(to.node, to.offset);
  else range.setEnd(flow, flow.childNodes.length);
  let part = range.cloneContents();
  let round: Node | null = range.commonAncestorContainer;
  if (round.nodeType === Node.TEXT_NODE) round = round.parentNode;
  for (; round && round !== flow; round = round.parentNode) {
    const shell = round.cloneNode(false);
    shell.appendChild(part);
    part = document.createDocumentFragment();
    part.appendChild(shell);
  }
  // What goes on from the page before says so: a list keeps its count, a line its place, a table its headings.
  const chain: Element[] = [];
  for (let n: Node | null = from.node; n && n !== flow; n = n.parentNode) if (n instanceof Element) chain.unshift(n);
  let copy: Element | null = part.firstElementChild;
  chain.forEach((el, i) => {
    if (!copy) return;
    const next: Node | undefined = chain[i + 1] ?? (from.node === el ? el.childNodes[from.offset] : undefined);
    if (el instanceof HTMLOListElement) {
      const items = [...el.children].filter((x) => x.localName === 'li');
      const inside = items.findIndex((x) => x === next || x.contains(from.node));
      copy.setAttribute('start', String((el.start || 1) + Math.max(0, inside)));
    }
    if (el instanceof HTMLTableElement && el.tHead && !el.tHead.contains(from.node)) {
      const widths = el.querySelector(':scope > colgroup');
      copy.prepend(...[widths, el.tHead].filter((x): x is HTMLElement => !!x).map((x) => x.cloneNode(true)));
    }
    if (el.localName === 'li' || el.matches('p, blockquote, .callout, pre, table')) copy.setAttribute('data-goes-on', '');
    copy = copy.firstElementChild;
  });
  if (to && to.node.nodeType === Node.TEXT_NODE && to.offset > 0) {
    let last: Element | null = part.lastElementChild;
    while (last?.lastElementChild && last.lastChild === last.lastElementChild && !last.matches('p, li')) last = last.lastElementChild;
    last?.setAttribute('data-more', '');
  }
  return part;
}

const ruled = () => import('../parts/pen/drawnRules');
const pictures = (el: HTMLElement) => Promise.all([...el.querySelectorAll('img')].map((img) => img.decode().catch(() => undefined)));

/** Every column of a table kept as wide as it was measured. Left to itself a table is laid out afresh on each page from
 *  the rows that are on it, so a row can come out taller than the room it was given and fall off the foot of the paper. */
function steadyTables(flow: HTMLElement): void {
  for (const table of flow.querySelectorAll<HTMLTableElement>('table')) {
    const look = getComputedStyle(table);
    if (look.display !== 'table' || table.parentElement?.closest('table')) continue;
    // Its columns need more than the paper has: all of it is drawn smaller, so no word is broken in half.
    const need = parseFloat(look.getPropertyValue('--least')) || 0;
    const small = Math.max(0.6, Math.min(1, flow.clientWidth / Math.max(1, need)));
    if (small < 1) table.style.zoom = String(small);
    const rows = [...table.rows];
    const most = Math.max(0, ...rows.map((r) => r.cells.length));
    const whole = rows.find((r) => r.cells.length === most && [...r.cells].every((c) => c.colSpan === 1));
    if (!whole || most < 2) continue;
    const wide = [...whole.cells].map((c) => c.getBoundingClientRect().width / small);
    const all = wide.reduce((n, w) => n + w, 0);
    const cols = document.createElement('colgroup');
    cols.append(...wide.map((w) => Object.assign(document.createElement('col'), { style: `width:${w}px` })));
    table.querySelector(':scope > colgroup')?.remove();
    table.prepend(cols);
    Object.assign(table.style, { tableLayout: 'fixed', width: `${all}px`, minWidth: '0' });
  }
}

/** The note drawn once, as wide as its paper's words, beside the window and out of sight. */
export async function drawFlow(o: PageOf, free = false): Promise<HTMLElement> {
  const box = paperBox(o.paper);
  const flow = document.createElement('div');
  flow.className = 'markdown paper-words paper-bench';
  dressPaper(flow, o);
  flow.style.width = `${box.w - 2 * box.x}px`;
  flow.style.setProperty('--room', `${box.h - 2 * box.y}px`);
  flow.innerHTML = renderMarkdown(o.text, { from: o.path, free });
  if (o.title) {
    const h = document.createElement('h1');
    h.className = 'paper-title';
    h.textContent = o.title;
    flow.prepend(h);
  }
  document.body.append(flow);
  try {
    // A part that never comes must not hold the pages up.
    await Promise.race([hydrate(flow).then(() => pictures(flow)), new Promise((r) => setTimeout(r, 6000))]);
    await document.fonts.ready;
    if (o.lines) (await ruled()).sizeRules(flow, o.lines);
    // A copy of a canvas is an empty one: each is a picture of itself from here on.
    for (const c of flow.querySelectorAll('canvas')) {
      const img = new Image();
      img.src = c.toDataURL('image/png');
      img.style.cssText = `width:${c.clientWidth}px;height:${c.clientHeight}px`;
      await img.decode().catch(() => undefined);
      c.replaceWith(img);
    }
    return flow;
  } catch (err) {
    flow.remove();
    throw err;
  }
}

export function dressPaper(el: HTMLElement, o: Pick<PageOf, 'size' | 'face' | 'ink'>): void {
  if (o.ink) {
    const parts = partsOf(o.ink);
    el.classList.add('paper-ink');
    for (const [name, value] of Object.entries({ ...lookColours(parts, false), ...lookShape(parts), '--sheet': '#ffffff' })) el.style.setProperty(name, value);
  }
  el.style.setProperty('--note-size', `${o.size}px`);
  if (o.face) el.style.setProperty('--prose', o.face);
}

const today = () => new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

/** The three places along the top or the bottom of a page, filled in. */
export function edgeWords(where: 'top' | 'bottom', words: readonly string[], page: number, pages: number, title: string): HTMLElement {
  const el = document.createElement('div');
  el.className = `paper-${where}`;
  for (const w of words) el.append(Object.assign(document.createElement('span'), { textContent: fillPage(w, { page, pages, title, date: today() }) }));
  return el;
}

/** One sheet, with what is said along its top and its foot. */
function sheetOf(o: PageOf, box: PaperBox, i: number, count: number, body: HTMLElement): HTMLElement {
  const sheet = document.createElement('section');
  sheet.className = 'paper-sheet';
  sheet.setAttribute('aria-label', `Page ${i + 1} of ${count}`);
  for (const [k, v] of [['w', box.w], ['h', box.h], ['x', box.x], ['y', box.y]]) sheet.style.setProperty(`--paper-${k}`, `${v}px`);
  if (o.ink) dressPaper(sheet, o);
  body.className = 'markdown paper-words paper-body';
  dressPaper(body, o);
  const said = wordsOn(o.paper, i + 1);
  if (said.top) sheet.append(edgeWords('top', said.top, i + 1, count, o.title ?? ''));
  sheet.append(body);
  if (said.bottom) sheet.append(edgeWords('bottom', said.bottom, i + 1, count, o.title ?? ''));
  return sheet;
}

/** A page laid out freely, on sheets of its paper. */
async function layFree(o: PageOf, box: PaperBox): Promise<Laid> {
  const flow = await drawFlow(o, true);
  try {
    const { inkOver } = await import('../parts/pen/onSheets');
    const strip = stripOf(flow, box, (b) => piecesOf(b).map((p) => ({ top: p.top + b.getBoundingClientRect().top, bottom: p.bottom + b.getBoundingClientRect().top })), await inkOver(flow, o.path, o.text));
    const pages = strip.cuts.map((_, i) => {
      const body = document.createElement('div');
      body.append(strip.sheet(i));
      return sheetOf(o, box, i, strip.cuts.length, body);
    });
    return { box, pages, count: pages.length, starts: [], above: [], rest: 0 };
  } finally {
    flow.remove();
  }
}

/** The note as its pages; `only` where they start, for the page being written on. */
export async function layPages(o: PageOf, only?: 'starts'): Promise<Laid> {
  const box = paperBox(o.paper);
  const room = box.h - 2 * box.y;
  if (isFreePage(readProps(o.text) as Record<string, unknown>)) return layFree(o, box);
  const flow = await drawFlow(o);
  const rules = o.lines ? await ruled() : null;
  try {
    // A drawing or a block taller than a whole page is drawn smaller, so none of it is lost.
    for (const el of flow.querySelectorAll<HTMLElement>('.nv-columns, .nv-mermaid, .nv-chart, .nv-query, .nv-tasks, .math-block, .nv-embed-view')) {
      const tall = el.getBoundingClientRect().height;
      if (tall > room) el.style.zoom = String(Math.max(0.3, (room - 4) / tall));
    }
    steadyTables(flow);
    const pieces = piecesOf(flow);
    const at = pageStarts(pieces, room);
    const spots = at.map((i) => (i ? pieces[i].at() : { node: flow, offset: 0 }));
    const count = Math.max(1, at.length);
    const pages = Array.from({ length: only ? 0 : count }, (_, i) => {
      const body = document.createElement('div');
      if (spots.length) body.append(between(flow, spots[i], spots[i + 1] ?? null));
      const sheet = sheetOf(o, box, i, count, body);
      rules?.sameRules(flow, body);
      return sheet;
    });
    const rests = at.map((i, p) => room - (pieces[(at[p + 1] ?? pieces.length) - 1].bottom - pieces[i].top));
    const starts = at.slice(1).map((i, p): PageStart => {
      const spot = spots[p + 1];
      const el = (spot.node instanceof Element ? (spot.node.childNodes[spot.offset] as Element) : spot.node.parentElement)!;
      const block = pieces[i].el.closest<HTMLElement>('[data-line]') ?? el?.closest?.<HTMLElement>('[data-line]');
      const inside = document.createRange();
      let said = '';
      if (block && spot.node.nodeType === Node.TEXT_NODE && block.contains(spot.node)) {
        inside.setStart(block, 0);
        inside.setEnd(spot.node, spot.offset);
        said = inside.toString();
      }
      return { line: Number(block?.dataset.line ?? -1), said, rest: Math.max(0, rests[p]) };
    });
    const above: [number, number][] = [];
    let under: number | null = null;
    for (const el of flow.children) {
      const r = el.getBoundingClientRect();
      if (!r.height) continue;
      const at = el.matches('[data-line]') ? el : el.querySelector('[data-line]');
      const line = at ? Number((at as HTMLElement).dataset.line) : NaN;
      if (under !== null && line >= 0) above.push([line, Math.max(0, Math.round((r.top - under) * 10) / 10)]);
      under = r.bottom;
    }
    return { box, pages, count, above, starts, rest: Math.max(0, rests.at(-1) ?? room) };
  } finally {
    flow.remove();
  }
}
