// The lines on the paper, drawn where the words really stand: each row's own baseline is measured and the rule goes
// exactly under it, whatever the size of the letters or the room between lines. The space around is ruled to match.

import { rulesAt, type PaperLines } from '../../../../shared/paper-lines';

const SVG = 'http://www.w3.org/2000/svg';
/** What stands on the page as a thing of its own, with no line under its words. */
const APART = 'table, pre, .callout, .cm-nv-callout, .cm-nv-codeblock, .cm-nv-table, .cm-nv-widget, .nv-embed, .nv-toc, .katex-display, .n-head, sup, sub, .cm-nv-footref, .footnote-ref, button, svg, .x-pen-layer, .x-pen-hand, .note-foot-host, .cm-nv-room, .paper-gap, .sr-only';

let pencil: CanvasRenderingContext2D | null = null;
const measured = new Map<string, { up: number; down: number }>();
/** How far the letters of a font reach above and below their line, as the page rounds it. */
export function reachOf(css: CSSStyleDeclaration): { up: number; down: number } {
  const font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
  let has = measured.get(font);
  if (!has) {
    pencil ??= document.createElement('canvas').getContext('2d')!;
    pencil.font = font;
    const m = pencil.measureText('x');
    if (measured.size > 400) measured.clear();
    measured.set(font, (has = { up: Math.round(m.fontBoundingBoxAscent), down: Math.round(m.fontBoundingBoxDescent) }));
  }
  return has;
}

/** The baselines of the words in part of a page, in the window's pixels, top to bottom. */
export function baselines(roots: Iterable<Element>): number[] {
  const all: number[] = [];
  const range = document.createRange();
  for (const root of roots) {
    const zoom = root.currentCSSZoom || 1;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => (n instanceof Element ? (n.matches(APART) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : n.nodeValue?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const { up } = reachOf(getComputedStyle(n.parentElement!));
      range.selectNodeContents(n);
      let was = NaN;
      for (const b of range.getClientRects()) {
        if (b.width < 0.5 || b.top === was) continue;
        was = b.top;
        all.push(b.top + up * zoom);
      }
    }
  }
  all.sort((a, b) => a - b);
  return all.filter((y, i) => !i || y - all[i - 1] > 3);
}

export interface Ruled {
  lines: PaperLines;
  /** All lengths below are in the layer's own pixels. */
  rows: readonly number[];
  pitch: number;
  top: number;
  bottom: number;
  width: number;
  /** Where the words begin: squares are counted from there. */
  left: number;
  /** Where there is no paper: between one page and the next. */
  bare?: readonly { top: number; bottom: number }[];
  /** The paper itself, when it has no ground of its own for the lines to lie on. */
  ground?: { top: number; bottom: number };
}

/** Draws them into a layer that lies under the words. */
export function drawRules(layer: HTMLElement, r: Ruled): void {
  const grid = r.lines === 'squared' || r.lines === 'dotted';
  const cell = grid ? r.pitch / 2 : r.pitch;
  const ys = rulesAt(r.rows, r.pitch, r.top, r.bottom).flatMap((y, i, all) => (grid && i ? [(all[i - 1] + y) / 2, y] : [y])).map((y) => Math.round(y) + 0.5).filter((y) => !r.bare?.some((b) => y > b.top - 1 && y < b.bottom + 1));
  const start = r.left % cell;
  let d = ys.map((y) => `M${r.lines === 'dotted' ? start : 0} ${y}H${r.width}`).join('');
  if (r.lines === 'squared') for (let x = start; x < r.width; x += cell) d += `M${Math.round(x) + 0.5} ${ys[0] ?? r.top}V${ys[ys.length - 1] ?? r.bottom}`;
  let svg = layer.firstElementChild as SVGSVGElement | null;
  if (!svg) {
    svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    const ground = document.createElementNS(SVG, 'path');
    ground.setAttribute('class', 'x-pen-ground');
    svg.append(ground, document.createElementNS(SVG, 'path'));
    layer.append(svg);
  }
  const [ground, path] = svg.children;
  ground.setAttribute('d', r.ground ? `M0 ${r.ground.top}H${r.width}V${r.ground.bottom}H0Z` : '');
  path.setAttribute('d', d);
  path.setAttribute('stroke-dasharray', r.lines === 'dotted' ? `0 ${cell}` : '');
  layer.dataset.lines = r.lines;
}

/** The size a line of a heading takes on ruled paper, and the room over and under it that puts its words on a rule. */
export function headingLines(body: { size: number; css: CSSStyleDeclaration }, head: CSSStyleDeclaration, pitch: number): Record<string, string> {
  const out: Record<string, string> = { '--x-pen-pitch': `${pitch}px` };
  const rise = (r: { up: number; down: number }) => (r.up - r.down) / 2;
  const at = pitch / 2 + rise(reachOf(body.css));
  [1.6, 1.3, 1.1, 1, 1, 1].forEach((by, i) => {
    const size = body.size * by;
    const r = reachOf({ fontStyle: 'normal', fontWeight: head.fontWeight || '650', fontSize: `${size}px`, fontFamily: head.fontFamily } as CSSStyleDeclaration);
    const tall = Math.max(1, Math.ceil((size * 1.12) / pitch)) * pitch;
    const up = (((at - tall / 2 - rise(r)) % pitch) + pitch) % pitch;
    out[`--x-pen-l${i + 1}`] = `${tall}px`;
    out[`--x-pen-t${i + 1}`] = `${up}px`;
    out[`--x-pen-b${i + 1}`] = `${(pitch - up) % pitch}px`;
  });
  return out;
}

/** The room between two rules for words this large: whole pixels, and an even number where it is halved into squares. */
export function pitchOf(lines: PaperLines, size: number): number {
  const by = size * (lines === 'narrow' ? 1.34 : 1.64);
  return lines === 'squared' || lines === 'dotted' ? Math.round(by / 2) * 2 : Math.round(by);
}
