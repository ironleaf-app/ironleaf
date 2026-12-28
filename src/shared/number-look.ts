// How a number is written, taken apart and put back: $18,500, NZ$4.2k, 12.5%, −40. A new value is written the way the old
// one was, so a working number never changes its clothes when it changes. Pure. Tests: tests/sums.test.mjs.

import { dayFrom, roundTo, unitWords, type Amount } from './expression';
import { MONTHS } from './days';

export interface Dress {
  money: string;
  /** Thousands set apart by commas. */
  commas: boolean;
  places: number;
  tail: '' | '%' | 'k' | 'K' | 'm' | 'M' | 'bn';
  /** A space before the tail, or after the money sign. */
  tailGap: boolean;
  moneyGap: boolean;
  minus: '-' | '−';
}
export interface Written {
  a: Amount;
  dress: Dress;
}

const TIMES: Record<string, number> = { '': 1, '%': 0.01, k: 1e3, K: 1e3, m: 1e6, M: 1e6, bn: 1e9 };
const NUMBER = /^([-−])?((?:[A-Z]{1,3})?[$£€¥])?(\s?)([-−])?(\d{1,3}(?:,\d{3})+|\d+)?(\.\d+)?(?:(\s?)(%|bn|[kKmM]))?$/;

/** A number as it is written, whole; null when these words aren't one. */
export function readNumber(text: string): Written | null {
  const s = text.trim();
  if (s.length > 40) return null;
  const m = NUMBER.exec(s);
  if (!m || (!m[5] && !m[6]) || (m[1] && m[4])) return null;
  const [, minus, money = '', gap, under, whole = '', part = '', tailGap = '', tail = ''] = m;
  // "5 m" is metres and "3 k" nothing; only $5m is five million.
  if ((/^m$/i.test(tail) && !money) || (tailGap && tail !== '%')) return null;
  const size = Number(`${whole.replace(/,/g, '') || '0'}${part}`) * TIMES[tail];
  const v = minus || under ? -size : size;
  if (!Number.isFinite(v)) return null;
  const places = part ? part.length - 1 : 0;
  return {
    a: { v: Number(v.toPrecision(15)), ...(money ? { money } : {}), ...(tail === '%' ? { pct: true as const } : {}), places: TIMES[tail] >= 1000 ? 0 : places },
    dress: { money, commas: whole.includes(',') || whole.length < 4, places, tail: tail as Dress['tail'], tailGap: !!tailGap, moneyGap: !!money && !!gap, minus: (minus ?? under) === '−' ? '−' : '-' },
  };
}

/** The clothes an answer gets when it is new: those of the numbers it came from. */
export const dressOf = (a: Amount): Dress => ({ money: a.money ?? '', commas: true, places: 0, tail: a.pct ? '%' : '', tailGap: false, moneyGap: false, minus: '-' });

const inTail = (v: number, d: Dress) => v / TIMES[d.tail];

/** So many places after the point, for this number in these clothes. */
function placesFor(n: number, least: number, d: Dress): number {
  const whole = (p: number) => Math.abs(n - roundTo(n, p)) <= 1e-9 * Math.max(1, Math.abs(n));
  if (whole(least)) return least;
  // Cents come in twos.
  if (d.money && !(d.tail in { k: 1, K: 1, m: 1, M: 1, bn: 1 })) return Math.max(2, least);
  const most = Math.max(least, d.tail === '%' ? 1 : d.tail ? 2 : Math.abs(n) >= 100 ? 1 : Math.abs(n) >= 1 ? 2 : 4);
  for (let p = least; p < most; p++) if (whole(p)) return p;
  // Nothing after the point that says nothing: 0.50 kg is 0.5 kg.
  let p = most;
  while (p > least && roundTo(n, p) === roundTo(n, p - 1)) p--;
  return p;
}

/** A value in these clothes. `places`, when it is given, is exactly how many stand after the point. */
export function sayNumber(v: number, d: Dress, least = d.places, places?: number): string {
  const n = inTail(v, d);
  const p = Math.min(9, places ?? placesFor(n, d.tail && d.tail !== '%' ? 0 : least, d));
  const size = roundTo(Math.abs(n), p);
  const [whole, part] = (size >= 1e21 ? size.toLocaleString('en-AU', { useGrouping: false, maximumFractionDigits: 0 }) : size.toFixed(p)).split('.');
  const said = `${d.commas ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole}${part ? `.${part}` : ''}`;
  return `${v < 0 && size ? d.minus : ''}${d.money}${d.moneyGap ? ' ' : ''}${said}${d.tailGap ? ' ' : ''}${d.tail}`;
}

/** An answer, written as its place writes numbers. Cents stay where they are written; whole dollars stay whole while there
 *  are a hundred or more of them. Other noughts after the point stay only while the sum has them. `fresh` is one that
 *  stands nowhere yet: all of it is said. */
export function sayAnswer(a: Amount, d: Dress, fresh = false): string {
  if (d.money && !d.tail && !fresh) return sayNumber(a.v, d, d.places, d.places || Math.abs(a.v) >= 100 ? d.places : undefined);
  return sayNumber(a.v, d, Math.min(d.places, a.places));
}

/** An amount with its measure, for words of its own: "$22,700", "7 kg", "Sun 27 Dec". */
export function sayAmount(a: Amount, now: Date = new Date()): string {
  if (a.day) {
    const d = dayFrom(a.v);
    const day = `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    return d.getFullYear() === now.getFullYear() ? day : `${day} ${d.getFullYear()}`;
  }
  const said = sayAnswer(a, dressOf(a), true);
  return a.unit ? `${said} ${unitWords(a.unit, a.v)}` : said;
}

/** The change beside a number: "+$1,200", "−3". */
export function sayChange(from: number, to: number, d: Dress): string {
  const by = to - from;
  const words = sayNumber(Math.abs(by), d, Math.min(d.places, 2));
  return /[1-9]/.test(words) ? `${by < 0 ? '−' : '+'}${words}` : '';
}

/** One step for a number of this size as it is dragged or stepped: 100 on $18,500, 1 on 42, 0.1 on 4.5. */
export function stepFor(v: number, d: Dress, range?: { min: number; max: number }): number {
  const n = Math.abs(inTail(range ? Math.max(Math.abs(range.min), Math.abs(range.max)) : v, d));
  const small = 10 ** -d.places;
  const step = n ? 10 ** Math.floor(Math.log10(n) + 1e-9 - 2) : small;
  return Math.max(small, step) * TIMES[d.tail];
}
/** To the nearest step, without a tail of binary noise. */
export function toStep(v: number, step: number): number {
  return Number((Math.round(v / step) * step).toPrecision(12));
}
