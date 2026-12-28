// A ```graph block (10.0): short lines that anybody can read, drawn as curves and solved.
//   y = a*x^2 - 4        a curve            a = 1            a letter, and what it is now
//   2x + 3y = 6          a line             b = 3 from 0 to 10    how far it may be dragged
//   x^2 - 5x + 6 = 0     solved, with the steps
//   x from -5 to 5       what is shown (y from … too)
// Pure: the drawing is src/shared/plot-draw.ts, the hands on it parts/sums/graph.ts. Tests: tests/plot.test.mjs.

import { namesIn, quick, readSum, roundTo, Trouble, type Node } from './expression';

export interface Curve {
  /** The line of the block it is on, and its words. */
  line: number;
  said: string;
  /** Its height at x; NaN where it has none. */
  at(x: number, letters: Letters): number;
  /** An equation: what it is drawn from is the left side less the right, and its zeros are the answers. */
  solve?: { left: Node; right: Node };
}
export type Letters = Readonly<Record<string, number>>;
export interface Letter {
  name: string;
  value: number;
  min: number;
  max: number;
  /** Its own line in the block; null while the block doesn't say what it is. */
  line: number | null;
  ranged: boolean;
}
export interface Graph {
  curves: Curve[];
  letters: Letter[];
  x: [number, number];
  /** The block says it, so it isn't chosen for it. */
  xSaid: boolean;
  y: [number, number] | null;
  wrong: { line: number; words: string }[];
}

const NUM = '-?(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
const RANGE = new RegExp(`^([xy])\\s+(?:from\\s+)?(${NUM})\\s*(?:to|\\.\\.)\\s*(${NUM})$`, 'i');
const LETTER = new RegExp(`^([a-z])\\s*=\\s*(${NUM})(?:\\s*,?\\s*from\\s+(${NUM})\\s+to\\s+(${NUM}))?$`, 'i');
const MOST_LINES = 40;
const MOST_CURVES = 8;
const real = (s: string) => Number(s.replace('−', '-'));

/** How far a letter can be dragged when the block doesn't say. */
export function roomFor(v: number): [number, number] {
  const far = Math.max(5, 10 ** Math.ceil(Math.log10(Math.abs(v) || 1)));
  return [-far, far];
}

export function readGraph(source: string): Graph {
  const g: Graph = { curves: [], letters: [], x: [-5, 5], xSaid: false, y: null, wrong: [] };
  const used = new Set<string>();
  source.split(/\r?\n/).slice(0, MOST_LINES).forEach((raw, line) => {
    const said = raw.trim().replace(/[−–]/g, '-');
    if (!said || said.startsWith('#') || said.startsWith('//')) return;
    const range = RANGE.exec(said);
    if (range) {
      const [a, b] = [real(range[2]), real(range[3])];
      const which = range[1].toLowerCase() as 'x' | 'y';
      if (a < b) {
        g[which] = [a, b];
        g.xSaid ||= which === 'x';
      } else g.wrong.push({ line, words: 'The first number has to be the smaller.' });
      return;
    }
    const letter = LETTER.exec(said);
    if (letter && !/^[xy]$/i.test(letter[1])) {
      const value = real(letter[2]);
      const ranged = letter[3] !== undefined && real(letter[3]) < real(letter[4]);
      const [min, max] = ranged ? [real(letter[3]), real(letter[4])] : roomFor(value);
      if (!g.letters.some((l) => l.name === letter[1])) g.letters.push({ name: letter[1], value, min, max, line, ranged });
      return;
    }
    if (g.curves.length >= MOST_CURVES) return void g.wrong.push({ line, words: `Only the first ${MOST_CURVES} curves are drawn.` });
    try {
      const curve = readCurve(said, line);
      g.curves.push(curve.curve);
      for (const n of curve.names) used.add(n);
    } catch (e) {
      g.wrong.push({ line, words: e instanceof Trouble ? e.message : 'This line can’t be read.' });
    }
  });
  for (const name of used) if (!g.letters.some((l) => l.name === name) && name !== 'e') g.letters.push({ name, value: 1, min: -5, max: 5, line: null, ranged: false });
  g.letters = g.letters.filter((l) => used.has(l.name) || l.line !== null).slice(0, 12);
  return g;
}

const env = (x: number, y: number, letters: Letters) => (name: string): number => (name === 'x' ? x : name === 'y' ? y : Object.hasOwn(letters, name) ? letters[name] : name === 'e' ? Math.E : NaN);

function readCurve(said: string, line: number): { curve: Curve; names: string[] } {
  const parts = said.split('=');
  if (parts.length > 2) throw new Trouble('One = to a line.');
  const [left, right] = parts.map((p) => readSum(p, { letters: true }));
  const all = [...namesIn(left), ...(right ? namesIn(right) : [])].map((n) => n.name);
  const names = [...new Set(all)].filter((n) => n !== 'x' && n !== 'y');
  const odd = names.find((n) => !/^[a-z]$/i.test(n));
  if (odd) throw new Trouble(`“${odd}” can’t be a letter here.`);
  if (!right) {
    if (all.includes('y')) throw new Trouble('There is no = in this line.');
    return { names, curve: { line, said: `y = ${said}`, at: (x, l) => quick(left, env(x, NaN, l)) } };
  }
  const isY = (n: Node) => n.k === 'name' && n.name.toLowerCase() === 'y';
  if (isY(left) && !namesIn(right).some((n) => n.name === 'y')) return { names, curve: { line, said, at: (x, l) => quick(right, env(x, NaN, l)) } };
  const less: Node = { k: 'bin', op: '-', a: left, b: right };
  if (!all.includes('y')) {
    if (!all.includes('x')) throw new Trouble('There is no x here to draw or solve.');
    return { names, curve: { line, said, at: (x, l) => quick(less, env(x, NaN, l)), solve: { left, right } } };
  }
  // y anywhere else: a straight line in y can be turned round at each x.
  return {
    names,
    curve: {
      line,
      said,
      at: (x, l) => {
        const [a, b, c] = [0, 1, 2].map((y) => quick(less, env(x, y, l)));
        return b !== a && Math.abs(c - b - (b - a)) < 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) ? -a / (b - a) : NaN;
      },
    },
  };
}

export const lettersOf = (g: Graph): Record<string, number> => Object.fromEntries(g.letters.map((l) => [l.name, l.value]));

// ── Points that matter ──

/** Where a curve is 0 between two places: crossings, and places it only touches. */
export function zeros(f: (x: number) => number, from: number, to: number, most = 24): number[] {
  const n = 480;
  const out: number[] = [];
  const step = (to - from) / n;
  const add = (x: number) => {
    const v = Math.abs(x) < step * 1e-6 ? 0 : x;
    if (v >= from - step * 1e-6 && v <= to + step * 1e-6 && !out.some((o) => Math.abs(o - v) < step * 1e-3)) out.push(v);
  };
  const close = (a: number, ya: number, b: number): number => {
    let [lo, hi] = [a, b];
    for (let k = 0; k < 80; k++) {
      const mid = (lo + hi) / 2;
      const y = f(mid);
      if (y === 0) return mid;
      if (y > 0 === ya > 0) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const xs = Array.from({ length: n + 1 }, (_, i) => from + i * step);
  const ys = xs.map(f);
  let size = 0;
  for (const y of ys) if (Number.isFinite(y)) size = Math.max(size, Math.abs(y));
  if (!size) return [];
  for (let i = 0; i <= n && out.length < most; i++) {
    if (ys[i] === 0) {
      add(xs[i]);
      continue;
    }
    if (i < n && ys[i] * ys[i + 1] < 0) {
      const x = close(xs[i], ys[i], xs[i + 1]);
      // A jump from one side to the other (1/x) isn't a crossing.
      if (Math.abs(f(x)) <= Math.min(Math.abs(ys[i]), Math.abs(ys[i + 1]))) add(x);
    }
    // A curve that comes down to 0 and goes back up.
    if (i > 0 && i < n && Math.abs(ys[i]) <= Math.abs(ys[i - 1]) && Math.abs(ys[i]) <= Math.abs(ys[i + 1]) && ys[i - 1] * ys[i + 1] > 0 && ys[i] * ys[i - 1] > 0) {
      let [a, b] = [xs[i - 1], xs[i + 1]];
      for (let k = 0; k < 90; k++) {
        const [p, q] = [a + (b - a) * 0.382, a + (b - a) * 0.618];
        if (Math.abs(f(p)) < Math.abs(f(q))) b = q;
        else a = p;
      }
      const x = (a + b) / 2;
      if (Math.abs(f(x)) < size * 1e-12 + 1e-12) add(x);
    }
  }
  return out.sort((a, b) => a - b).map((x) => (Math.abs(x - roundTo(x, 6)) < 1e-7 ? roundTo(x, 6) || 0 : x));
}

/** Two to nine marks for an axis, at 1, 2 or 5 of something. */
export function ticks(from: number, to: number, room: number, apart = 64): number[] {
  const span = to - from;
  if (!(span > 0) || !Number.isFinite(span)) return [];
  const want = Math.max(2, Math.min(10, room / apart));
  const raw = span / want;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw * 0.999)!;
  const out: number[] = [];
  for (let i = Math.ceil(from / step - 1e-9); i * step <= to + step * 1e-9 && out.length < 24; i++) out.push(Number((i * step).toPrecision(12)) || 0);
  return out;
}

/** How high to show, when the block doesn't say: what the curves do, without the ends that shoot away. */
export function heightFor(g: Graph, letters: Letters, x: [number, number]): [number, number] {
  const all: number[] = [];
  for (const c of g.curves) for (let i = 0; i <= 120; i++) {
    const y = c.at(x[0] + ((x[1] - x[0]) * i) / 120, letters);
    if (Number.isFinite(y)) all.push(y);
  }
  if (!all.length) return [-5, 5];
  all.sort((a, b) => a - b);
  const cut = (p: number) => all[Math.round((all.length - 1) * p)];
  const [q1, q3] = [cut(0.1), cut(0.9)];
  const room = Math.max(q3 - q1, 1e-9) * 1.2;
  let [lo, hi] = [Math.max(all[0], q1 - room), Math.min(all.at(-1)!, q3 + room)];
  // The axis itself is always in sight, unless the curve is a long way from it.
  if (lo > 0 && lo < (hi - lo) * 3) lo = 0;
  if (hi < 0 && -hi < (hi - lo) * 3) hi = 0;
  if (hi - lo < 1e-9) [lo, hi] = [lo - 1, hi + 1];
  const pad = (hi - lo) * 0.12;
  return [lo - pad, hi + pad];
}

/** A number as a graph says it: four places at most, a real minus. */
export function say(n: number, places = 4): string {
  const r = roundTo(n, places);
  const s = Math.abs(r) >= 1e6 || (Math.abs(r) > 0 && Math.abs(r) < 1e-4) ? r.toPrecision(4).replace(/\.?0+(?=e|$)/, '') : String(r);
  return s.replace('-', '−');
}

/** The letter's line written again; a new line at the end when it had none. */
export function setLetter(source: string, name: string, value: number): string {
  const g = readGraph(source);
  const l = g.letters.find((x) => x.name === name);
  const lines = source.replace(/\n$/, '').split('\n');
  const said = `${name} = ${value}${l?.ranged ? ` from ${l.min} to ${l.max}` : ''}`;
  if (l?.line !== null && l?.line !== undefined) {
    const cr = lines[l.line].endsWith('\r') ? '\r' : '';
    lines[l.line] = said + cr;
  } else lines.push(said);
  return lines.join('\n') + (source.endsWith('\n') ? '\n' : '');
}
