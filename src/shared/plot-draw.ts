// A graph as SVG, drawn from the numbers alone so that a page, a print and a preview all show the same picture. Colours and
// letters are the page's own (desk/css/part-sums.css); every word from the note is escaped here. Pure.

import { heightFor, lettersOf, say, ticks, zeros, type Curve, type Graph, type Letters } from './plot';

export interface View {
  x: [number, number];
  y: [number, number];
}
export interface Frame {
  width: number;
  height: number;
}
const FRAME: Frame = { width: 640, height: 340 };
export const EDGE = 14;
/** Inks, and a pattern of its own for each, so two curves are told apart without the colour. */
export const INKS = 4;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = (n: number) => Math.round(n * 10) / 10;

export const viewOf = (g: Graph, letters: Letters = lettersOf(g), x = g.xSaid ? g.x : aboutAnswers(g, letters)): View => ({ x, y: g.y ?? heightFor(g, letters, x) });
/** An equation is drawn round its answers, near or far, unless it says from where to where. */
function aboutAnswers(g: Graph, letters: Letters): [number, number] {
  const c = g.curves.length === 1 && g.curves[0].solve ? g.curves[0] : null;
  for (const far of c ? [5, 50, 1000] : []) {
    const at = zeros((t) => c!.at(t, letters), -far, far, 9);
    if (!at.length || at.length > 4) continue;
    const [lo, hi] = [Math.min(...at), Math.max(...at)];
    const room = Math.max(hi - lo, Math.abs(hi) * 0.4, 1) * 0.9;
    return [lo - room, hi + room];
  }
  return g.x;
}
export const toPx = (v: View, f: Frame) => ({
  x: (x: number) => ((x - v.x[0]) / (v.x[1] - v.x[0])) * f.width,
  y: (y: number) => f.height - ((y - v.y[0]) / (v.y[1] - v.y[0])) * f.height,
});

/** The line itself, broken where it has no height or jumps. */
function curvePath(c: Curve, letters: Letters, v: View, f: Frame): string {
  const px = toPx(v, f);
  const far = f.height * 4;
  let d = '';
  let pen = false;
  let last = NaN;
  for (let i = 0; i <= f.width; i += 2) {
    const y = px.y(c.at(v.x[0] + ((v.x[1] - v.x[0]) * i) / f.width, letters));
    // Off the top one moment and off the foot the next is a break in the curve, not a line.
    if (!Number.isFinite(y) || (Math.abs(y - last) > f.height && (y < 0 || y > f.height) && (last < 0 || last > f.height))) pen = false;
    if (Number.isFinite(y)) {
      d += `${pen ? 'L' : 'M'}${i} ${r1(Math.max(-far, Math.min(far, y)))}`;
      pen = true;
    }
    last = y;
  }
  return d;
}

export interface Spot {
  x: number;
  y: number;
  words: string;
}
/** Where curves meet each other and the line y = 0, the ones on show. */
export function spotsOf(g: Graph, letters: Letters, v: View): Spot[] {
  const out: Spot[] = [];
  const add = (x: number, y: number, kind: string) => {
    if (y < v.y[0] || y > v.y[1] || out.some((s) => Math.abs(s.x - x) < (v.x[1] - v.x[0]) / 400 && Math.abs(s.y - y) < (v.y[1] - v.y[0]) / 400)) return;
    out.push({ x, y, words: `${kind} ${say(x, 2)}, ${say(y, 2)}` });
  };
  g.curves.forEach((c, i) => {
    const flat = Math.abs(c.at(v.x[0], letters)) < 1e-12 && Math.abs(c.at((v.x[0] + v.x[1]) / 2 + 0.123, letters)) < 1e-12;
    if (!flat) for (const x of zeros((t) => c.at(t, letters), v.x[0], v.x[1], 8)) add(x, 0, 'Crosses 0 at');
    for (const o of g.curves.slice(i + 1)) for (const x of zeros((t) => c.at(t, letters) - o.at(t, letters), v.x[0], v.x[1], 8)) add(x, c.at(x, letters), 'They meet at');
  });
  return out.slice(0, 24);
}

/** Everything inside the svg element: ruled lines, axes, curves, and the points that matter. */
export function drawInside(g: Graph, letters: Letters, v: View, f: Frame): string {
  const px = toPx(v, f);
  const [x0, y0] = [Math.min(f.width, Math.max(0, px.x(0))), Math.min(f.height, Math.max(0, px.y(0)))];
  const [tx, ty] = [ticks(v.x[0], v.x[1], f.width, 72), ticks(v.y[0], v.y[1], f.height, 52)];
  const rules = [...tx.map((t) => `<path d="M${r1(px.x(t))} 0V${f.height}"/>`), ...ty.map((t) => `<path d="M0 ${r1(px.y(t))}H${f.width}"/>`)].join('');
  // The figures keep beside their axis, and stay in sight when it is off the edge.
  const under = y0 > f.height - 18 ? y0 - 6 : y0 + 15;
  const left = x0 < 40;
  const names = [
    ...tx.filter((t) => t !== 0 && px.x(t) > 12 && px.x(t) < f.width - 12).map((t) => `<text x="${r1(px.x(t))}" y="${r1(under)}" text-anchor="middle">${esc(say(t))}</text>`),
    ...ty.filter((t) => t !== 0 && px.y(t) > 10 && px.y(t) < f.height - 6).map((t) => `<text x="${r1(left ? x0 + 6 : x0 - 6)}" y="${r1(px.y(t) + 4)}" text-anchor="${left ? 'start' : 'end'}">${esc(say(t))}</text>`),
  ].join('');
  const curves = g.curves.map((c, i) => `<path class="x-sums-curve" data-ink="${i % INKS}" fill="none" stroke="currentColor" d="${curvePath(c, letters, v, f)}"/>`).join('');
  const taken: { x: number; y: number }[] = [];
  /** How much of a curve runs through where words would stand. */
  const crossed = (x: number, foot: number, wide: number): number => {
    let n = 0;
    for (const c of g.curves) for (let i = -2, was = NaN; i <= wide + 2; i += 4) {
      const y = px.y(c.at(v.x[0] + ((v.x[1] - v.x[0]) * (x + i)) / f.width, letters));
      // From the last place to this one, so a steep curve isn't stepped over.
      if (Math.max(y, Number.isNaN(was) ? y : was) > foot - 14 && Math.min(y, Number.isNaN(was) ? y : was) < foot + 5) n++;
      was = y;
    }
    return n;
  };
  const spots = spotsOf(g, letters, v)
    .map((s) => {
      const [x, y] = [px.x(s.x), px.y(s.y)];
      const said = s.y === 0 ? say(s.x, 2) : `${say(s.x, 2)}, ${say(s.y, 2)}`;
      const wide = said.length * 7.2;
      // Beside the point, whichever corner has least line through it, and off the axis's own figures. A little further
      // off when every corner has a line in it.
      const near = [[x + 8, y - 9], [x + 8, y + 19], [x - wide - 8, y - 9], [x - wide - 8, y + 19]];
      const further = [[x + 14, y + 5], [x - wide / 2, y - 22], [x - wide / 2, y + 34], [x - wide, y + 38], [x, y - 28]];
      const at = [...near.map((p) => [...p, 0]), ...further.map((p) => [...p, 1])]
        .filter(([ax, ay]) => ax > 2 && ax + wide < f.width - 2 && ay > 14 && ay < f.height - 4)
        .map(([ax, ay, off]) => ({ x: ax, y: ay, over: crossed(ax, ay, wide) + off + (ay > y && Math.abs(y - y0) < 2 ? 6 : 0) }))
        .sort((a, b) => a.over - b.over)[0];
      const clear = at && !taken.some((t) => Math.abs(t.x - at.x) < 46 && Math.abs(t.y - at.y) < 16);
      if (clear) taken.push(at);
      return `<g class="x-sums-spot"><circle cx="${r1(x)}" cy="${r1(y)}" r="3.5"/>${clear ? `<text x="${r1(at.x)}" y="${r1(at.y)}">${esc(said)}</text>` : ''}<title>${esc(s.words)}</title></g>`;
    })
    .join('');
  return `<g class="x-sums-rules" stroke="currentColor" stroke-opacity=".12">${rules}</g><g class="x-sums-axes" stroke="currentColor"><path d="M0 ${r1(y0)}H${f.width}M${r1(x0)} 0V${f.height}"/></g><g class="x-sums-figs">${names}</g>${curves}${spots}`;
}

/** What the picture says, for someone who can't see it. */
export const graphWords = (g: Graph, letters: Letters, v: View): string => {
  const spots = spotsOf(g, letters, v);
  return `Graph of ${g.curves.map((c) => c.said).join(' and ') || 'nothing yet'}, x from ${say(v.x[0], 2)} to ${say(v.x[1], 2)}.${spots.length ? ` ${spots.slice(0, 6).map((s) => s.words).join('. ')}.` : ''}`;
};
export const svgOf = (g: Graph, letters = lettersOf(g), v = viewOf(g, letters), f = FRAME): string =>
  `<svg class="x-sums-plot" viewBox="0 0 ${f.width} ${f.height}" role="img" aria-label="${esc(graphWords(g, letters, v))}">${drawInside(g, letters, v, f)}</svg>`;

/** x^2 as people write it. */
export const prettySum = (s: string): string => s.replace(/\*/g, '·').replace(/\^2(?!\d)/g, '²').replace(/\^3(?!\d)/g, '³').replace(/-/g, '−');

/** The curves by name, each with a piece of its own line. */
export const keyOfCurves = (g: Graph): string =>
  g.curves.map((c, i) => `<span class="x-sums-key"><svg viewBox="0 0 26 8" aria-hidden="true"><path class="x-sums-curve" data-ink="${i % INKS}" fill="none" stroke="currentColor" d="M0 4H26"/></svg>${esc(prettySum(c.said))}</span>`).join('');
