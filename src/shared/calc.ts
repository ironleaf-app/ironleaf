// Calculations in notes (3.1, 9 Dec 2026): a ```calc block whose lines are worked out in order, each line's
// answer shown beside it. A small arithmetic language read by hand here and never handed to eval or Function, so a
// note someone sent can only ever work out a number: no loops, nothing reaching outside the block, nothing written.
// What it reads:
//   numbers with thousands separators and decimals: 1,450 · 4.5 · .5
//   + - * / ^ (right-associative) · % (remainder between two numbers, percent after one) · ( )
//   percentages: 15% of 200 · 200 + 10% (10% of 200) · 200 - 10% · a lone 10% is 0.1
//   currency carried through: $ € £ before or after a number, USD AUD before or after ($1,200 + 300 is $1,500)
//   variables: rent = 1450, then rent * 12 · earlier answers: sum (or total) adds the lines above it
//   what this doesn't read is asked of shared/expression.ts (10.0): sum(…), if(a > b, …), 3 kg + 500 g, days until 24 Dec
// Anything else — words that aren't variables, a line left unfinished, dividing by zero, a very long line — is not
// a calculation, and reads as null (the line stays as written, with no answer beside it). Pure: the block runner
// keeps the variables and the running answers; the editor and the reading view only draw what it returns.
// Tests: tests/calc.test.mjs.

import { isWork, readSum, Trouble, work } from './expression';
import { sayAmount } from './number-look';

/** One line's answer: its number and the words beside the line. */
export interface CalcLineResult {
  value: number;
  text: string;
}

/** One block line and its answer (null when the line isn't a calculation). */
export interface CalcRow {
  line: string;
  result: CalcLineResult | null;
}

/** What earlier lines in the same block leave behind: named variables and each answer so far. */
export interface CalcScope {
  vars: Map<string, number>;
  history: number[];
}

/** A fresh block: no variables, no answers yet. */
export function createCalcScope(): CalcScope {
  return { vars: new Map(), history: [] };
}

const MAX_LINE = 1000;
const MAX_TOKENS = 400;
const MAX_DEPTH = 50;

type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string } | { k: 'cur'; v: string };

class Fault extends Error {}

/** Names a line can never assign or read as a variable (they already mean something). */
function isReserved(name: string): boolean {
  return name === 'sum' || name === 'total' || name === 'of' || name === 'usd' || name === 'aud';
}

function tokens(src: string): Tok[] {
  if (src.length > MAX_LINE) throw new Fault('too long');
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t') {
      i++;
      continue;
    }
    if (c === '$' || c === '€' || c === '£') {
      out.push({ k: 'cur', v: c });
      i++;
      continue;
    }
    if (c >= '0' && c <= '9') {
      const m = /^(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)/.exec(src.slice(i));
      if (!m) throw new Fault('bad number');
      const raw = m[0];
      const next = src[i + raw.length];
      if (next === ',' || next === '.' || (next >= '0' && next <= '9')) throw new Fault('bad number');
      const v = Number(raw.replace(/,/g, ''));
      if (!Number.isFinite(v)) throw new Fault('bad number');
      out.push({ k: 'num', v });
      i += raw.length;
      continue;
    }
    if (c === '.' && i + 1 < src.length && src[i + 1] >= '0' && src[i + 1] <= '9') {
      const m = /^\.\d+/.exec(src.slice(i));
      if (!m) throw new Fault('bad number');
      out.push({ k: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_') {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      if (!m) throw new Fault('bad word');
      const word = m[0].toLowerCase();
      if (word === 'usd' || word === 'aud') {
        const currencyCode = word;
        out.push({ k: 'cur', v: currencyCode.toUpperCase() });
      }
      else if (word === 'of') out.push({ k: 'op', v: 'of' });
      else out.push({ k: 'id', v: word });
      i += m[0].length;
      continue;
    }
    if (c === '+' || c === '-' || c === '*' || c === '/' || c === '^' || c === '%' || c === '(' || c === ')' || c === '=') {
      out.push({ k: 'op', v: c });
      i++;
      continue;
    }
    throw new Fault(`bad mark ${c}`);
  }
  if (out.length > MAX_TOKENS) throw new Fault('too long');
  return out;
}

/** A number with its thousands separators, without binary noise (0.1 + 0.2 reads 0.3). */
export function formatCalcNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Fault('not a number');
  const rounded = Math.round(value * 1e9) / 1e9;
  const clean = rounded === 0 ? 0 : rounded;
  const abs = Math.abs(clean);
  if (abs !== 0 && (abs >= 1e15 || abs < 1e-6)) return String(clean);
  const neg = clean < 0 ? '-' : '';
  const parts = String(Math.abs(clean)).split('.');
  const int = (parts[0] ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.length > 1 && parts[1] ? `${neg}${int}.${parts[1]}` : `${neg}${int}`;
}

function formatCalc(value: number, currency: string | null): string {
  const words = formatCalcNumber(value);
  if (currency === '$' || currency === '€' || currency === '£') return `${currency}${words}`;
  if (currency === 'USD' || currency === 'AUD') return `${words} ${currency}`;
  return words;
}

interface Val {
  v: number;
  /** From a trailing % (10% is 0.1): a + or - beside it takes that share of its other side. */
  pct: boolean;
}

class Reader {
  pos = 0;
  depth = 0;
  constructor(readonly toks: Tok[], readonly scope: CalcScope) {}

  peek(): Tok | null {
    return this.pos < this.toks.length ? this.toks[this.pos] : null;
  }

  next(): Tok {
    const t = this.peek();
    if (!t) throw new Fault('unfinished');
    this.pos++;
    return t;
  }

  /** Whether a % here is a percent (10% + 5) rather than a remainder (10 % 3): one applies when no number,
   *  bracket or word (other than "of") follows it. */
  percentFollows(): boolean {
    // Look past the % itself to what follows it.
    const t = this.pos + 1 < this.toks.length ? this.toks[this.pos + 1] : null;
    if (!t) return true;
    if (t.k === 'num') return false;
    if (t.k === 'id') return false;
    if (t.k === 'cur') return false;
    if (t.k === 'op') {
      if (t.v === '(') return false;
      if (t.v === 'of') return true;
      return true;
    }
    return true;
  }

  /** An expression: additions and subtractions, where a percent beside + or - takes its share of the other side
   *  (200 + 10% is 220, 200 - 10% is 180). */
  expr(): Val {
    let left = this.term();
    for (;;) {
      const t = this.peek();
      if (!t || t.k !== 'op' || (t.v !== '+' && t.v !== '-')) return left;
      this.next();
      const right = this.term();
      if (right.pct) right.v = left.v * right.v;
      left = { v: t.v === '+' ? left.v + right.v : left.v - right.v, pct: false };
      if (!Number.isFinite(left.v)) throw new Fault('too big');
    }
  }

  /** Multiplications, divisions, remainders; "of" multiplies (15% of 200 is 30). */
  term(): Val {
    let left = this.unary();
    for (;;) {
      const t = this.peek();
      if (!t || t.k !== 'op' || (t.v !== '*' && t.v !== '/' && t.v !== '%' && t.v !== 'of')) return left;
      this.next();
      const right = this.unary();
      if (t.v === '*' || t.v === 'of') left = { v: left.v * right.v, pct: false };
      else if (t.v === '/') {
        if (right.v === 0) throw new Fault('divides by zero');
        left = { v: left.v / right.v, pct: false };
      } else {
        if (right.v === 0) throw new Fault('divides by zero');
        left = { v: left.v % right.v, pct: false };
      }
      if (!Number.isFinite(left.v)) throw new Fault('too big');
    }
  }

  unary(): Val {
    const t = this.peek();
    if (t && t.k === 'op' && (t.v === '+' || t.v === '-')) {
      this.next();
      const inner = this.unary();
      return { v: t.v === '+' ? inner.v : -inner.v, pct: inner.pct };
    }
    return this.power();
  }

  /** Powers read to the right (2^3^2 is 2^(3^2)), and a negative power is allowed (2^-3). */
  power(): Val {
    const left = this.postfix();
    const t = this.peek();
    if (!t || t.k !== 'op' || t.v !== '^') return left;
    this.next();
    const right = this.unary();
    const v = Math.pow(left.v, right.v);
    if (!Number.isFinite(v)) throw new Fault('too big');
    return { v, pct: false };
  }

  /** A trailing % divides by a hundred (a lone 10% is 0.1). */
  postfix(): Val {
    let out = this.primary();
    for (;;) {
      const t = this.peek();
      if (!t || t.k !== 'op' || t.v !== '%' || !this.percentFollows()) return out;
      this.next();
      out = { v: out.v / 100, pct: true };
    }
  }

  primary(): Val {
    const t = this.next();
    if (t.k === 'num') return { v: t.v, pct: false };
    if (t.k === 'id') {
      if (t.v === 'sum' || t.v === 'total') return { v: this.scope.history.reduce((a, b) => a + b, 0), pct: false };
      const v = this.scope.vars.get(t.v);
      if (v === undefined) throw new Fault(`nothing called ${t.v}`);
      return { v, pct: false };
    }
    if (t.k === 'op' && t.v === '(') {
      if (++this.depth > MAX_DEPTH) throw new Fault('too deep');
      const inner = this.expr();
      const close = this.next();
      this.depth--;
      if (close.k !== 'op' || close.v !== ')') throw new Fault(') is missing');
      // A bracketed percent is still a share: 200 + (10%) is 220, as 200 + 10% is.
      return { v: inner.v, pct: inner.pct };
    }
    throw new Fault('not a calculation');
  }
}

const ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([\s\S]+)$/;

/** One line worked out against the block's variables and answers so far; null when it isn't a calculation.
 *  Never throws: anything it can't work out reads as null, and an assignment stores nothing then. */
export function evaluateCalcLine(line: string, scope: CalcScope): CalcLineResult | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) return null;
  const assign = ASSIGN.exec(trimmed);
  const name = assign?.[1].toLowerCase();
  if (name && isReserved(name)) return null;
  const body = assign ? assign[2] : trimmed;
  const value = plainly(body, scope) ?? richly(body, scope);
  if (value === null) return null;
  if (name) scope.vars.set(name, value.value);
  scope.history.push(value.value);
  return value;
}

function plainly(body: string, scope: CalcScope): CalcLineResult | null {
  try {
    return evaluateBody(body, scope);
  } catch {
    return null;
  }
}

/** Functions, comparisons, measures and days. */
function richly(body: string, scope: CalcScope): CalcLineResult | null {
  try {
    const tree = readSum(body);
    if (!isWork(tree)) return null;
    const a = work(tree, {
      name: (n, note) => {
        const v = note === undefined ? scope.vars.get(n.toLowerCase()) : undefined;
        if (v === undefined) throw new Trouble(n);
        return { v, places: 0 };
      },
      above: () => scope.history.map((v) => ({ v, places: 0 })),
    });
    return { value: a.v, text: sayAmount(a) };
  } catch {
    return null;
  }
}

function evaluateBody(body: string, scope: CalcScope): CalcLineResult | null {
  const raw = tokens(body);
  let currency: string | null = null;
  const kept: Tok[] = [];
  for (const t of raw) {
    if (t.k !== 'cur') {
      kept.push(t);
      continue;
    }
    if (currency !== null && currency !== t.v) throw new Fault('mixed money');
    currency = t.v;
  }
  if (!kept.length) return null;
  const reader = new Reader(kept, scope);
  const out = reader.expr();
  if (reader.peek()) return null;
  if (!Number.isFinite(out.v)) return null;
  // Settle binary noise (0.1 + 0.2) to nine places, the same rounding the shown text uses.
  const value = Math.round(out.v * 1e9) / 1e9 || 0;
  return { value, text: formatCalc(value, currency) };
}

const FENCE = /^\s*(```|~~~)/;

/** A ```calc block's body worked out line by line: variables and sum/total carry down, and every line keeps its
 *  place (a fence marker of its own is left out; a line that isn't a calculation keeps a null answer). */
export function runCalcBlock(source: string): CalcRow[] {
  const scope = createCalcScope();
  const lines = source.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1].trim() === '' && source.endsWith('\n')) lines.pop();
  const rows: CalcRow[] = [];
  for (const line of lines) {
    if (FENCE.test(line)) continue;
    rows.push({ line, result: evaluateCalcLine(line, scope) });
  }
  return rows;
}
