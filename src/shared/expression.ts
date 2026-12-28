// A sum read as a person writes one: names with spaces in them, money, units, percentages and days. Used by the working
// numbers in a note (shared/sums.ts), the answers typed after an = (shared/napkin.ts), ```calc blocks and graphs. Read by
// hand into a small tree and worked out by walking it: never eval, no loops, nothing reached outside it, and short.
// Pure. Tests: tests/sums-expression.test.mjs.

import { MONTHS, readDay } from './days';

/** What a number is a number of. */
export interface Amount {
  v: number;
  /** "$", "NZ$", "£"… */
  money?: string;
  /** One of UNITS, by its short name. */
  unit?: string;
  /** A percentage: 15% is v 0.15. */
  pct?: true;
  /** A day, as whole days since 1 January 1970. */
  day?: true;
  /** Places after the point it was written with. */
  places: number;
}

export type Node =
  | { k: 'num'; a: Amount }
  | { k: 'name'; name: string; note?: string }
  | { k: 'neg'; a: Node }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^' | 'mod' | '<' | '>' | '<=' | '>=' | '=' | '<>'; a: Node; b: Node }
  | { k: 'call'; fn: string; args: Node[] }
  | { k: 'above'; fn: string }
  | { k: 'between'; a: Node; b: Node };

/** Something a person can put right, said to them in these words. */
export class Trouble extends Error {}

export interface ReadHow {
  /** Letters stand for numbers and sit side by side, as in y = 2x + b. */
  letters?: boolean;
  now?: Date;
}

const MOST = 300;
const DEEPEST = 40;
export const DAY_MS = 86_400_000;

// ── Units ──

interface Unit {
  id: string;
  kind: string;
  /** How many of the kind's smallest it is. */
  size: number;
  one: string;
  many: string;
}
const unit = (id: string, kind: string, size: number, one = id, many = one): Unit => ({ id, kind, size, one, many });
const UNITS: Unit[] = [
  unit('mg', 'weight', 0.001), unit('g', 'weight', 1), unit('kg', 'weight', 1000), unit('t', 'weight', 1e6, 'tonne', 'tonnes'),
  unit('mm', 'length', 1), unit('cm', 'length', 10), unit('m', 'length', 1000), unit('km', 'length', 1e6),
  unit('ml', 'room', 1, 'ml'), unit('L', 'room', 1000, 'L'),
  unit('m²', 'area', 1), unit('ha', 'area', 10000),
  unit('min', 'time', 1, 'minute', 'minutes'), unit('h', 'time', 60, 'hour', 'hours'), unit('day', 'time', 1440, 'day', 'days'), unit('week', 'time', 10080, 'week', 'weeks'),
  unit('month', 'months', 1, 'month', 'months'), unit('year', 'months', 12, 'year', 'years'),
  unit('person', 'people', 1, 'person', 'people'),
];
const UNIT_WORDS = new Map<string, Unit>();
for (const u of UNITS) for (const w of [u.id, u.one, u.many]) UNIT_WORDS.set(w.toLowerCase(), u);
for (const [w, id] of Object.entries({ kgs: 'kg', grams: 'g', gram: 'g', kilos: 'kg', kilo: 'kg', litre: 'L', litres: 'L', mins: 'min', hr: 'h', hrs: 'h', wk: 'week', wks: 'week', metre: 'm', metres: 'm', m2: 'm²', sqm: 'm²', yr: 'year', yrs: 'year' })) UNIT_WORDS.set(w, UNITS.find((u) => u.id === id)!);
export const unitOf = (word: string): string | undefined => UNIT_WORDS.get(word.toLowerCase())?.id;
const unitBy = (id: string | undefined) => UNITS.find((u) => u.id === id);
/** "3 days", "1 day", "12 kg". */
export const unitWords = (id: string, n: number): string => (Math.abs(n) === 1 ? unitBy(id)!.one : unitBy(id)!.many);

// ── Reading ──

type Tok =
  | { k: 'num'; a: Amount; at: number }
  | { k: 'word'; w: string; at: number; end: number }
  | { k: 'note'; note: string; at: number }
  | { k: 'op'; v: string; at: number };

const MONTH = new RegExp(`^(\\d{1,2})\\s+(${MONTHS.join('|')})[a-z]*(?:\\s+(\\d{4}))?(?![\\w])`, 'i');
const LETTER = /[\p{L}_]/u;
const LETTERS = /[\p{L}\p{N}_'’]/u;
export const MONEY = /^(?:[A-Z]{1,3})?[$£€¥]/;
const NUMBER = /^(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)?(?:\.\d+)?/;

const dayNumber = (d: Date): number => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
export const dayFrom = (n: number): Date => {
  const u = new Date(n * DAY_MS);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
};

function tokens(src: string, how: ReadHow): Tok[] {
  if (src.length > MOST) throw new Trouble('This sum is too long to read.');
  const out: Tok[] = [];
  const now = how.now ?? new Date();
  let i = 0;
  let money: { v: string; at: number } | null = null;
  const day = (text: string): Amount | null => {
    const d = readDay(text, now);
    return d && { v: dayNumber(d), day: true, places: 0 };
  };
  while (i < src.length) {
    const c = src[i];
    const rest = src.slice(i);
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const cash = how.letters ? null : MONEY.exec(rest);
    if (cash) {
      money = { v: cash[0], at: i };
      i += cash[0].length;
      continue;
    }
    if (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1] ?? ''))) {
      const date = !money && !how.letters && (/^\d{4}-\d{2}-\d{2}(?!\d)/.exec(rest) ?? /^\d{1,2}\/\d{1,2}\/\d{4}(?!\d)/.exec(rest) ?? MONTH.exec(rest));
      const read = date && day(date[0]);
      if (date && read) {
        out.push({ k: 'num', a: read, at: i });
        i += date[0].length;
        continue;
      }
      const m = NUMBER.exec(rest)![0];
      if (!m || (/^[.,]\d/.test(rest.slice(m.length)))) throw new Trouble(`“${rest.slice(0, 12)}” isn’t a number that can be read.`);
      const a: Amount = { v: Number(m.replace(/,/g, '')), places: m.includes('.') ? m.length - m.indexOf('.') - 1 : 0, ...(money ? { money: money.v } : {}) };
      i += m.length;
      if (!how.letters) {
        const big = /^(k|bn|m)(?![\p{L}\p{N}²])/iu.exec(src.slice(i));
        if (big && (big[1].toLowerCase() !== 'm' || money)) {
          a.v *= { k: 1e3, m: 1e6, bn: 1e9 }[big[1].toLowerCase() as 'k' | 'm' | 'bn'];
          a.places = 0;
          i += big[1].length;
        } else if (!money) {
          const word = /^\s?(\p{L}[\p{L}²2]*)(?![\p{N}'’-])/u.exec(src.slice(i));
          const id = word && unitOf(word[1]);
          if (word && id && !/^\s*\(/.test(src.slice(i + word[0].length))) {
            a.unit = id;
            i += word[0].length;
          }
        }
      }
      money = null;
      out.push({ k: 'num', a, at: i });
      continue;
    }
    if (money) throw new Trouble(`There is no number after the ${money.v}.`);
    if (c === '[' && src[i + 1] === '[') {
      const end = src.indexOf(']]', i);
      const inner = end < 0 ? '' : src.slice(i + 2, end).split('|')[0].trim();
      if (!inner || src[end + 2] !== '.') throw new Trouble('A number in another note is written [[Its note]].its name');
      out.push({ k: 'note', note: inner, at: i });
      i = end + 3;
      continue;
    }
    if (LETTER.test(c)) {
      let j = i + 1;
      if (how.letters) {
        const fn = /^[a-z]{2,}/i.exec(rest)?.[0].toLowerCase();
        const known = fn && [...PLOT_WORDS].sort((a, b) => b.length - a.length).find((w) => fn.startsWith(w));
        j = i + (known ? known.length : 1);
      } else while (j < src.length && (LETTERS.test(src[j]) || ((src[j] === '-' || src[j] === '&') && LETTER.test(src[j - 1]) && LETTERS.test(src[j + 1] ?? '')))) j++;
      out.push({ k: 'word', w: src.slice(i, j), at: i, end: j });
      i = j;
      continue;
    }
    const two = /^(?:<=|>=|<>|!=)/.exec(rest)?.[0];
    if (two) {
      out.push({ k: 'op', v: two === '!=' ? '<>' : two, at: i });
      i += 2;
      continue;
    }
    const same = ({ '×': '*', '·': '*', '÷': '/', '−': '-', '–': '-', '≤': '<=', '≥': '>=', '≠': '<>', '²': '^2', '³': '^3' } as Record<string, string>)[c] ?? c;
    if (same.length === 2 && same[0] === '^') {
      out.push({ k: 'op', v: '^', at: i }, { k: 'num', a: { v: Number(same[1]), places: 0 }, at: i });
      i++;
      continue;
    }
    if ('+-*/^%(),<>='.includes(same) || /^[<>]=$|^<>$/.test(same)) {
      out.push({ k: 'op', v: same, at: i });
      i++;
      continue;
    }
    throw new Trouble(`“${c}” can’t be part of a sum.`);
  }
  if (money) throw new Trouble(`There is no number after the ${money.v}.`);
  return out;
}

const FUNCTIONS: Record<string, [least: number, most: number]> = {
  sum: [1, 60], average: [1, 60], min: [1, 60], max: [1, 60], count: [1, 60], round: [1, 2], if: [3, 3], abs: [1, 1], sqrt: [1, 1],
  sin: [1, 1], cos: [1, 1], tan: [1, 1], ln: [1, 1], log: [1, 1], exp: [1, 1],
};
const ALSO: Record<string, string> = { total: 'sum', avg: 'average', mean: 'average', smallest: 'min', least: 'min', largest: 'max', most: 'max', root: 'sqrt' };
const PLOT_WORDS = new Set(['sqrt', 'sin', 'cos', 'tan', 'abs', 'exp', 'log', 'ln', 'pi', 'min', 'max']);
const fnOf = (w: string): string | undefined => {
  const s = w.toLowerCase();
  return Object.hasOwn(ALSO, s) ? ALSO[s] : Object.hasOwn(FUNCTIONS, s) ? s : undefined;
};
const ABOVE = new Set(['sum', 'average', 'min', 'max', 'count']);

class Reader {
  private pos = 0;
  private depth = 0;
  constructor(private readonly toks: Tok[], private readonly how: ReadHow) {}

  all(): Node {
    if (!this.toks.length) throw new Trouble('There is no sum here yet.');
    const out = this.compare();
    const left = this.peek();
    if (left) throw new Trouble(left.k === 'op' && left.v === ')' ? 'There is a ) with no ( before it.' : `It stops making sense at “${said(left)}”.`);
    return out;
  }
  private peek(by = 0): Tok | undefined {
    return this.toks[this.pos + by];
  }
  private op(...any: string[]): string | null {
    const t = this.peek();
    if (t?.k !== 'op' || !any.includes(t.v)) return null;
    this.pos++;
    return t.v;
  }
  private word(...any: string[]): string | null {
    const t = this.peek();
    const w = t?.k === 'word' ? t.w.toLowerCase() : null;
    if (!w || !any.includes(w)) return null;
    this.pos++;
    return w;
  }
  private deeper<T>(fn: () => T): T {
    if (++this.depth > DEEPEST) throw new Trouble('This sum has too many brackets.');
    const out = fn();
    this.depth--;
    return out;
  }
  private compare(): Node {
    const a = this.add();
    const op = this.op('<', '>', '<=', '>=', '=', '<>');
    return op ? { k: 'bin', op: op as '<', a, b: this.add() } : a;
  }
  private add(): Node {
    let a = this.times();
    for (let op = this.op('+', '-'); op; op = this.op('+', '-')) a = { k: 'bin', op: op as '+', a, b: this.times() };
    return a;
  }
  private times(): Node {
    let a = this.minus();
    for (;;) {
      const op = this.op('*', '/', '%') ?? this.word(...(this.how.letters ? [] : ['of', 'x', 'per']));
      if (op) a = { k: 'bin', op: op === '%' ? 'mod' : op === '/' || op === 'per' ? '/' : '*', a, b: this.minus() };
      else if (this.how.letters && this.starts()) a = { k: 'bin', op: '*', a, b: this.power() };
      else return a;
    }
  }
  /** Something that can stand right after a number and be multiplied by it: 2x, 3(x + 1). */
  private starts(): boolean {
    const t = this.peek();
    return !!t && (t.k === 'num' || t.k === 'word' || (t.k === 'op' && t.v === '('));
  }
  private minus(): Node {
    const op = this.op('-', '+');
    if (!op) return this.power();
    return this.deeper(() => (op === '-' ? { k: 'neg', a: this.minus() } : this.minus()));
  }
  private power(): Node {
    const a = this.percent();
    return this.op('^') ? this.deeper(() => ({ k: 'bin', op: '^', a, b: this.minus() })) : a;
  }
  private percent(): Node {
    let a = this.one();
    for (let t = this.peek(); t?.k === 'op' && t.v === '%'; t = this.peek()) {
      const next = this.peek(1);
      // Between two numbers it is what is left over; after one, a percentage.
      if (next && next.k !== 'op' && !(next.k === 'word' && ['of', 'x', 'per'].includes(next.w.toLowerCase()))) return a;
      if (next?.k === 'op' && next.v === '(') return a;
      this.pos++;
      a = a.k === 'num' ? { k: 'num', a: { ...a.a, v: a.a.v / 100, pct: true } } : { k: 'bin', op: '/', a, b: { k: 'num', a: { v: 100, places: 0 } } };
    }
    return a;
  }
  /** "3 days after 24 Dec", "2 weeks before 1 March". */
  private one(): Node {
    const a = this.atom();
    if (a.k !== 'num' || !a.a.unit) return a;
    const way = this.word('after', 'from', 'before');
    return way ? { k: 'bin', op: way === 'before' ? '-' : '+', a: this.day(way), b: a } : a;
  }
  private day(after: string): Node {
    const t = this.peek();
    if (t?.k === 'num' && t.a.day) return this.atom();
    if (t?.k === 'word') {
      const d = /^(?:today|now|tomorrow)$/i.test(t.w) ? readDay(t.w === 'now' ? 'today' : t.w, this.how.now) : null;
      if (d) {
        this.pos++;
        return { k: 'num', a: { v: dayNumber(d), day: true, places: 0 } };
      }
      return this.atom();
    }
    throw new Trouble(`There is no day after “${after}”.`);
  }
  private args(fn: string): Node[] {
    const [least, most] = FUNCTIONS[fn];
    const out: Node[] = [];
    return this.deeper(() => {
      do out.push(this.compare());
      while (this.op(','));
      if (!this.op(')')) throw new Trouble(`${fn}( has no ) to end it.`);
      if (out.length < least || out.length > most) throw new Trouble(fn === 'if' ? 'if needs three things: a test, then what it is when true, then when not.' : `${fn} needs ${least === most ? least : `${least} to ${most}`} number${most === 1 ? '' : 's'}.`);
      return out;
    });
  }
  private atom(): Node {
    const t = this.peek();
    if (!t) throw new Trouble('This sum isn’t finished.');
    this.pos++;
    if (t.k === 'num') return { k: 'num', a: t.a };
    if (t.k === 'op') {
      if (t.v !== '(') throw new Trouble(`There is no number before “${t.v}”.`);
      return this.deeper(() => {
        const a = this.compare();
        if (!this.op(')')) throw new Trouble('A ( has no ) to end it.');
        return a;
      });
    }
    if (t.k === 'note') {
      const name = this.name();
      if (!name) throw new Trouble(`Which number in “${t.note}”? Its name goes after the dot.`);
      return { k: 'name', name, note: t.note };
    }
    const w = t.w.toLowerCase();
    const next = this.peek();
    if (this.how.letters) {
      if (w === 'pi') return { k: 'num', a: { v: Math.PI, places: 9 } };
      if (PLOT_WORDS.has(w)) {
        if (this.op('(')) return { k: 'call', fn: w, args: this.args(w) };
        return { k: 'call', fn: w, args: [this.power()] };
      }
      return { k: 'name', name: t.w };
    }
    const fn = fnOf(w);
    if (fn && next?.k === 'op' && next.v === '(') {
      this.pos++;
      return { k: 'call', fn, args: this.args(fn) };
    }
    if (fn && ABOVE.has(fn) && this.word('above')) return { k: 'above', fn };
    if (/^days?$/.test(w)) {
      const how = this.word('between', 'from', 'until', 'to', 'since');
      if (how === 'between' || how === 'from') {
        const a = this.day(how);
        if (!this.word('and', 'to', 'until')) throw new Trouble('Days between which two days?');
        return { k: 'between', a, b: this.day('and') };
      }
      if (how) {
        const today: Node = { k: 'num', a: { v: dayNumber(this.how.now ?? new Date()), day: true, places: 0 } };
        const that = this.day(how);
        return how === 'since' ? { k: 'between', a: that, b: today } : { k: 'between', a: today, b: that };
      }
    }
    if (w === 'today' && !(next?.k === 'word')) return { k: 'num', a: { v: dayNumber(this.how.now ?? new Date()), day: true, places: 0 } };
    this.pos--;
    return { k: 'name', name: this.name()! };
  }
  /** A name is every word that stands together: "cost per head", "stage 2". */
  private name(): string | null {
    const words: string[] = [];
    for (let t = this.peek(); t; t = this.peek()) {
      if (t.k === 'word') words.push(t.w);
      else if (t.k === 'num' && words.length && !t.a.money && !t.a.unit && !t.a.day && Number.isInteger(t.a.v)) words.push(String(t.a.v));
      else break;
      this.pos++;
    }
    return words.length ? words.join(' ') : null;
  }
}
const said = (t: Tok): string => (t.k === 'op' ? t.v : t.k === 'word' ? t.w : t.k === 'note' ? `[[${t.note}]]` : String(t.a.v));

/** A sum as a tree. Throws Trouble, in words, when it can't be read. */
export const readSum = (src: string, how: ReadHow = {}): Node => new Reader(tokens(src, how), how).all();

/** Every name a sum asks for, once. */
export function namesIn(n: Node, out: { name: string; note?: string }[] = []): { name: string; note?: string }[] {
  if (n.k === 'name') {
    if (!out.some((x) => x.name.toLowerCase() === n.name.toLowerCase() && x.note === n.note)) out.push({ name: n.name, ...(n.note ? { note: n.note } : {}) });
  } else if (n.k === 'neg') namesIn(n.a, out);
  else if (n.k === 'bin' || n.k === 'between') namesIn(n.a, out), namesIn(n.b, out);
  else if (n.k === 'call') for (const a of n.args) namesIn(a, out);
  return out;
}
export const usesAbove = (n: Node): boolean => n.k === 'above' || (n.k === 'neg' ? usesAbove(n.a) : n.k === 'bin' || n.k === 'between' ? usesAbove(n.a) || usesAbove(n.b) : n.k === 'call' ? n.args.some(usesAbove) : false);

// ── Working it out ──

export interface Asks {
  /** What a name stands for; throws Trouble when there is no such number. */
  name(name: string, note?: string): Amount;
  /** The amounts above this one in its column. */
  above?(): Amount[];
}

const plain = (v: number, places = 0): Amount => ({ v, places });
const fits = (a: Amount): Amount => {
  if (!Number.isFinite(a.v)) throw new Trouble('The answer is too big to write.');
  return a;
};
/** Two amounts that are added, taken away or compared: in the first one's own measure. */
function alike(a: Amount, b: Amount): [Amount, Amount] {
  if (a.money && b.money && a.money !== b.money) throw new Trouble(`${a.money} and ${b.money} are different money, so they can’t go together.`);
  if ((a.money && b.unit) || (a.unit && b.money)) throw new Trouble('Money and a measure can’t be added together.');
  if (a.unit && b.unit && a.unit !== b.unit) {
    const [x, y] = [unitBy(a.unit)!, unitBy(b.unit)!];
    if (x.kind !== y.kind) throw new Trouble(`${x.many} and ${y.many} can’t be added together.`);
    return [a, { ...b, v: (b.v * y.size) / x.size, unit: a.unit, places: Math.max(b.places, x.size > y.size ? 3 : 0) }];
  }
  return [a, b];
}
/** The same amount in another measure of its kind; as it is when there is no such thing. */
export function inUnit(a: Amount, id: string | undefined): Amount {
  const [x, y] = [unitBy(id), unitBy(a.unit)];
  return x && y && x !== y && x.kind === y.kind ? { ...a, v: (a.v * y.size) / x.size, unit: x.id } : a;
}
const kindOf = (a: Amount, b: Amount): Pick<Amount, 'money' | 'unit'> => {
  const money = a.money ?? b.money;
  const unit = a.unit ?? b.unit;
  return money ? { money } : unit ? { unit } : {};
};
/** So many days after a day; months and years go by the calendar. */
function later(day: Amount, by: Amount, way: 1 | -1): Amount {
  const u = unitBy(by.unit ?? 'day')!;
  if (u.kind === 'months') {
    const d = dayFrom(day.v);
    const to = new Date(d.getFullYear(), d.getMonth() + way * by.v * u.size, 1);
    to.setDate(Math.min(d.getDate(), new Date(to.getFullYear(), to.getMonth() + 1, 0).getDate()));
    return { v: dayNumber(to), day: true, places: 0 };
  }
  if (u.kind !== 'time') throw new Trouble('Only days, weeks, months and years can be added to a day.');
  return { v: day.v + way * Math.round((by.v * u.size) / 1440), day: true, places: 0 };
}

function pair(op: Extract<Node, { k: 'bin' }>['op'], a: Amount, b: Amount): Amount {
  if (op === '+' || op === '-') {
    const way = op === '+' ? 1 : -1;
    if (a.day && b.day) {
      if (op === '+') throw new Trouble('Two days can’t be added together.');
      return { v: a.v - b.v, unit: 'day', places: 0 };
    }
    if (a.day) return later(a, b, way);
    if (b.day) {
      if (op === '-') throw new Trouble('A day can’t be taken away from a number.');
      return later(b, a, 1);
    }
    // 200 + 10% is 10% more of the 200.
    if (b.pct && !a.pct) return { ...a, v: a.v + way * a.v * b.v, places: a.places };
    const [x, y] = alike(a, b);
    return { v: x.v + way * y.v, ...kindOf(x, y), ...(x.pct && y.pct ? { pct: true as const } : {}), places: Math.max(x.places, y.places) };
  }
  if (a.day || b.day) {
    if (['<', '>', '<=', '>=', '=', '<>'].includes(op) && a.day && b.day) return plain(Number(test(op, a.v, b.v)));
    throw new Trouble('A day can only have days added to it or taken away.');
  }
  if (op === '*') {
    if (a.money && b.money) throw new Trouble('Money times money isn’t an amount of anything.');
    // $3 each for 4 kg is money.
    const money = a.money ?? b.money;
    const unit = a.unit && b.unit ? undefined : (a.unit ?? b.unit);
    const places = money ? Math.max(a.money ? a.places : 0, b.money ? b.places : 0) : a.pct || b.pct ? Math.max(a.pct ? 0 : a.places, b.pct ? 0 : b.places) : Math.min(6, a.places + b.places);
    return { v: a.v * b.v, ...(money ? { money } : unit ? { unit } : {}), ...(a.pct && b.pct ? { pct: true as const } : {}), places };
  }
  if (op === '/') {
    if (b.v === 0) throw new Trouble('Nothing can be divided by 0.');
    const [x, y] = a.unit && b.unit ? alike(a, b) : [a, b];
    const money = a.money && !b.money ? a.money : undefined;
    const unit = a.unit && !b.unit ? a.unit : undefined;
    return { v: x.v / y.v, ...(money ? { money } : unit ? { unit } : {}), places: a.places };
  }
  if (op === 'mod') {
    if (b.v === 0) throw new Trouble('Nothing can be divided by 0.');
    return { v: a.v % b.v, ...kindOf(a, b), places: Math.max(a.places, b.places) };
  }
  if (op === '^') return { v: Math.pow(a.v, b.v), places: Math.min(6, a.places * Math.max(1, Math.round(Math.abs(b.v)))) };
  const [x, y] = alike(a, b);
  return plain(Number(test(op, x.v, y.v)));
}
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
function test(op: string, a: number, b: number): boolean {
  if (op === '=') return near(a, b);
  if (op === '<>') return !near(a, b);
  if (op === '<=') return a < b || near(a, b);
  if (op === '>=') return a > b || near(a, b);
  return op === '<' ? a < b && !near(a, b) : a > b && !near(a, b);
}

function many(fn: string, list: Amount[]): Amount {
  if (fn === 'count') return plain(list.length);
  if (!list.length) throw new Trouble('There are no numbers to add up.');
  let all = list[0];
  if (fn === 'min' || fn === 'max') {
    for (const b of list.slice(1)) {
      const [x, y] = alike(all, b);
      all = fn === 'min' ? (y.v < x.v ? y : x) : y.v > x.v ? y : x;
    }
    return { ...all, places: Math.max(...list.map((a) => a.places)) };
  }
  for (const b of list.slice(1)) all = pair('+', all, b.pct && !all.pct ? { ...b, pct: undefined } : b);
  return fn === 'average' ? { ...all, v: all.v / list.length } : all;
}

/** A tree's answer. Throws Trouble, in words, when there isn't one. */
export function work(n: Node, asks: Asks): Amount {
  switch (n.k) {
    case 'num':
      return n.a;
    case 'name':
      return asks.name(n.name, n.note);
    case 'neg': {
      const a = work(n.a, asks);
      if (a.day) throw new Trouble('A day can’t be taken away from nothing.');
      return { ...a, v: -a.v };
    }
    case 'between': {
      const [a, b] = [work(n.a, asks), work(n.b, asks)];
      if (!a.day || !b.day) throw new Trouble('Days between which two days?');
      return { v: b.v - a.v, unit: 'day', places: 0 };
    }
    case 'above':
      return fits(many(n.fn, asks.above?.() ?? []));
    case 'bin':
      return fits(pair(n.op, work(n.a, asks), work(n.b, asks)));
    case 'call': {
      if (n.fn === 'if') return work(work(n.args[0], asks).v ? n.args[1] : n.args[2], asks);
      const args = n.args.map((a) => work(a, asks));
      const [a, b] = args;
      if (n.fn === 'round') {
        const places = Math.min(6, Math.max(-9, Math.round(b?.v ?? 0)));
        const to = a.pct ? places + 2 : places;
        return { ...a, v: roundTo(a.v, to), places: Math.max(0, places) };
      }
      if (n.fn === 'abs') return { ...a, v: Math.abs(a.v) };
      if (Object.hasOwn(CURVES, n.fn)) {
        const v = CURVES[n.fn](a.v);
        if (Number.isNaN(v)) throw new Trouble(n.fn === 'sqrt' ? 'A number below 0 has no square root.' : `${n.fn} has no answer for that number.`);
        return fits(plain(v, 6));
      }
      return fits(many(n.fn, args));
    }
  }
}
const CURVES: Record<string, (x: number) => number> = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, exp: Math.exp };

/** Rounded the way a person rounds: 1.005 to two places is 1.01. */
export function roundTo(v: number, places: number): number {
  const by = 10 ** places;
  const up = Math.round((Math.abs(v) + Number.EPSILON * Math.abs(v) * 2) * by) / by;
  return v < 0 ? (up ? -up : 0) : up;
}

/** Only the numbers, for a curve drawn from hundreds of points: NaN where there is no answer. */
export function quick(n: Node, at: (name: string) => number): number {
  switch (n.k) {
    case 'num':
      return n.a.v;
    case 'name':
      return at(n.name);
    case 'neg':
      return -quick(n.a, at);
    case 'bin': {
      const [a, b] = [quick(n.a, at), quick(n.b, at)];
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return b === 0 ? NaN : a / b;
        case '^': return a ** b;
        case 'mod': return b === 0 ? NaN : a % b;
        default: return Number(test(n.op, a, b));
      }
    }
    case 'call': {
      const args = n.args.map((a) => quick(a, at));
      if (Object.hasOwn(CURVES, n.fn)) return CURVES[n.fn](args[0]);
      if (n.fn === 'abs') return Math.abs(args[0]);
      if (n.fn === 'min') return Math.min(...args);
      if (n.fn === 'max') return Math.max(...args);
      return NaN;
    }
    default:
      return NaN;
  }
}

/** Something to work out: more than a number or a name by itself, and an amount rather than a yes or no. */
export const isWork = (n: Node): boolean => (n.k === 'neg' ? isWork(n.a) : n.k !== 'num' && n.k !== 'name' && !(n.k === 'bin' && ['=', '<', '>', '<=', '>=', '<>'].includes(n.op)));
