// An equation in x solved the way it is taught: each step in words with what the line becomes. Straight lines and
// quadratics have steps; anything else is found by looking, and says so. Pure. Tests: tests/plot.test.mjs.

import { quick, type Node } from './expression';
import { say, zeros, type Letters } from './plot';

export interface Solved {
  /** "x = 2 or x = 3", or why there is none. */
  answer: string;
  roots: number[];
  steps: { words: string; line?: string }[];
}

/** A side as a polynomial in x, lowest power first; null when it isn't one. */
export function poly(n: Node, letters: Letters): number[] | null {
  const trim = (p: number[]) => {
    while (p.length > 1 && Math.abs(p.at(-1)!) < 1e-12) p.pop();
    return p.every(Number.isFinite) && p.length <= 9 ? p : null;
  };
  switch (n.k) {
    case 'num':
      return [n.a.v];
    case 'name':
      return n.name === 'x' ? [0, 1] : Object.hasOwn(letters, n.name) ? [letters[n.name]] : n.name === 'e' ? [Math.E] : null;
    case 'neg':
      return poly(n.a, letters)?.map((c) => -c) ?? null;
    case 'call': {
      const v = quick(n, (name) => (Object.hasOwn(letters, name) ? letters[name] : NaN));
      return Number.isFinite(v) ? [v] : null;
    }
    case 'bin': {
      const [a, b] = [poly(n.a, letters), poly(n.b, letters)];
      if (!a || !b) return null;
      if (n.op === '+' || n.op === '-') return trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (n.op === '+' ? 1 : -1) * (b[i] ?? 0)));
      const times = (p: number[], q: number[]) => {
        const out = Array<number>(p.length + q.length - 1).fill(0);
        p.forEach((c, i) => q.forEach((d, j) => (out[i + j] += c * d)));
        return out;
      };
      if (n.op === '*') return trim(times(a, b));
      if (n.op === '/') return b.length === 1 && b[0] ? trim(a.map((c) => c / b[0])) : null;
      if (n.op === '^' && b.length === 1 && Number.isInteger(b[0]) && b[0] >= 0 && b[0] <= 6) {
        let out = [1];
        for (let i = 0; i < b[0]; i++) out = times(out, a);
        return trim(out);
      }
      return null;
    }
    default:
      return null;
  }
}

/** "x² − 5x + 6". */
function sayPoly(p: readonly number[]): string {
  const bits: string[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i];
    if (Math.abs(c) < 1e-12) continue;
    const size = Math.abs(c);
    const x = i === 0 ? '' : i === 1 ? 'x' : `x${String(i).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)])}`;
    const n = i && Math.abs(size - 1) < 1e-12 ? '' : say(size);
    bits.push(`${bits.length ? (c < 0 ? ' − ' : ' + ') : c < 0 ? '−' : ''}${n}${x}`);
  }
  return bits.join('') || '0';
}
const either = (roots: readonly number[]) => roots.map((r) => `x = ${say(r)}`).join(roots.length === 2 ? ' or ' : ', ').replace(/, (x = [^,]*)$/, ' or $1');
const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-9;
const signed = (n: number) => (n < 0 ? `− ${say(-n)}` : `+ ${say(n)}`);

export function solve(eq: { left: Node; right: Node }, letters: Letters, room: [number, number]): Solved {
  const [l, r] = [poly(eq.left, letters), poly(eq.right, letters)];
  if (l && r) {
    const all = Array.from({ length: Math.max(l.length, r.length) }, (_, i) => (l[i] ?? 0) - (r[i] ?? 0));
    while (all.length > 1 && Math.abs(all.at(-1)!) < 1e-12) all.pop();
    if (all.length === 1) return Math.abs(all[0]) < 1e-12 ? { answer: 'True for every x.', roots: [], steps: [] } : { answer: 'No x makes this true.', roots: [], steps: [{ words: 'The x’s cancel out, and what is left isn’t true', line: `${say(l[0] ?? 0)} = ${say(r[0] ?? 0)}` }] };
    if (all.length === 2) return straight(l, r);
    if (all.length === 3) return quadratic(all, r);
  }
  const f = (x: number) => {
    const at = (name: string) => (name === 'x' ? x : Object.hasOwn(letters, name) ? letters[name] : name === 'e' ? Math.E : NaN);
    return quick(eq.left, at) - quick(eq.right, at);
  };
  const roots = zeros(f, room[0], room[1]);
  const where = `between ${say(room[0])} and ${say(room[1])}`;
  return roots.length
    ? { answer: either(roots), roots, steps: [{ words: `Found by trying numbers ${where}. There may be others outside that.` }] }
    : { answer: `No answer ${where}.`, roots, steps: [{ words: 'Looked for by trying numbers. Show more of x to look further.' }] };
}

function straight(l: number[], r: number[]): Solved {
  const steps: Solved['steps'] = [];
  let [a, b, c, d] = [l[1] ?? 0, l[0] ?? 0, r[1] ?? 0, r[0] ?? 0];
  const now = () => `${sayPoly([b, a])} = ${sayPoly([d, c])}`;
  const move = (n: number, x: string) => `${n > 0 ? 'Take' : 'Add'} ${x ? `${Math.abs(n) === 1 ? '' : say(Math.abs(n))}${x}` : say(Math.abs(n))} ${n > 0 ? 'from' : 'to'} both sides`;
  if (Math.abs(c) > 1e-12) {
    const gone = c;
    [a, c] = [a - c, 0];
    steps.push({ words: move(gone, 'x'), line: now() });
  }
  if (Math.abs(b) > 1e-12) {
    const gone = b;
    [d, b] = [d - b, 0];
    steps.push({ words: move(gone, ''), line: now() });
  }
  const x = d / a || 0;
  if (Math.abs(a - 1) > 1e-12) steps.push({ words: Math.abs(a + 1) < 1e-12 ? 'Change the sign of both sides' : `Divide both sides by ${say(a)}`, line: `x = ${say(x)}` });
  return { answer: `x = ${say(x)}`, roots: [x], steps };
}

function quadratic(p: number[], right: number[]): Solved {
  const [c, b, a] = p;
  const steps: Solved['steps'] = [];
  if (right.some((k) => Math.abs(k) > 1e-12)) steps.push({ words: 'Bring everything to the left', line: `${sayPoly(p)} = 0` });
  const disc = b * b - 4 * a * c;
  const small = Math.abs(disc) < 1e-9 * Math.max(1, b * b, Math.abs(4 * a * c));
  const roots = small ? [-b / (2 * a) || 0] : disc < 0 ? [] : [(-b - Math.sqrt(disc)) / (2 * a) || 0, (-b + Math.sqrt(disc)) / (2 * a) || 0].sort((x, y) => x - y);
  if (Math.abs(a - 1) < 1e-12 && roots.length && roots.every(whole) && whole(b) && whole(c)) {
    const [m, n] = [roots[0], roots.at(-1)!].map((x) => -Math.round(x) || 0);
    const side = (k: number) => (k ? `(x ${signed(k)})` : 'x');
    steps.push({ words: `Two numbers that multiply to ${say(c)} and add to ${say(b)}`, line: `${say(m)} and ${say(n)}` }, { words: 'So it comes apart as', line: `${m === n ? `${side(m)}²` : `${side(m)}${side(n)}`} = 0` }, { words: roots.length === 1 ? 'A bracket has to be 0' : 'One of the two has to be 0', line: either(roots) });
    return { answer: either(roots), roots, steps };
  }
  steps.push({ words: 'With a, b and c the numbers in front', line: `a = ${say(a)}, b = ${say(b)}, c = ${say(c)}` }, { words: 'Work out b² − 4ac', line: `${say(b * b)} − ${4 * a * c < 0 ? `(${say(4 * a * c)})` : say(4 * a * c)} = ${say(small ? 0 : disc)}` });
  if (!roots.length) {
    steps.push({ words: 'That is below 0, and no number times itself is, so the curve never meets the line' });
    return { answer: 'No x makes this true.', roots, steps };
  }
  steps.push({ words: 'x = (−b ± √(b² − 4ac)) ÷ 2a', line: small ? `x = ${say(-b || 0)} ÷ ${say(2 * a)}` : `x = (${say(-b || 0)} ± ${say(Math.sqrt(disc))}) ÷ ${say(2 * a)}` }, { words: roots.length === 1 ? 'There is one answer' : 'The two answers', line: either(roots) });
  return { answer: either(roots), roots, steps };
}
