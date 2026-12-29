// That number looks wrong: 1,200 in March, where every other month is about 120. Only in a run of one thing over time (a
// column by month, a list of the same named amounts), only when one stands out and the rest are steady, and only when a
// slip of the keys explains it: a nought too many or too few, a missing point, two figures swapped.

import { amountOf } from '../../table-edit';
import { readNumber, sayNumber, type Dress } from '../../number-look';
import { rootsOf } from '../../usual';
import { joinNames, quote } from '../say';
import { tablesIn, TOTALS } from '../money/tables';
import { others, whenOf, type Beat, type When } from '../money/when';
import type { Finder, SeenNote } from '../types';

interface One {
  line: number;
  raw: string;
  from: number;
  to: number;
  /** As written, with its unit. */
  said: string;
  v: number;
  /** "$1,200", without its unit. */
  num: string;
  unit: string;
  dress: Dress;
  when: When;
  /** Worked out by the note itself: never changed, and never the one that is wrong. */
  sum: boolean;
}
export interface Odd {
  name: string;
  one: One;
  beat: Beat;
  /** What the others say, in their order. */
  rest: string[];
  /** All the others are the same. */
  same: boolean;
  about: string;
  /** What it was likely meant to say, written the way it is. */
  likely: string;
}

const LEAST = 5;
/** Columns of numbers that name something, not count it. */
const NAMES = /^(?:#|no\.?|nr|id|ref(?:erence)?|code|phone|mobile|order|invoice|receipt|room|year|week|day|month|postcode|page|time|when|date|account|card)s?$/i;
/** A column that says what each row is about: rows about different things are no run. */
const THING = /^(?:what|item|items|description|details?|payee|category|product|job|task|for|name|supplier|type|kind|bill|service|merchant|part|material|session|exercise)$/i;
const NUM = /(?:(?:A|AU|NZ|US)?\$|£|€)?\s?\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?:(?:A|AU|NZ|US)?\$|£|€)?\s?\d+(?:\.\d+)?/;

function read(words: string, raw: string, from: number, to: number, line: number, when: When): One | null {
  const sum = /<!--/.test(words) || /^=/.test(words);
  const bare = words.replace(/<!--.*?-->/g, '').replace(/[*_`]+/g, '').trim();
  if (!amountOf(bare)) return null;
  const at = raw.slice(from, to).search(NUM);
  const num = NUM.exec(raw.slice(from, to))?.[0];
  const n = num && readNumber(num.trim());
  if (at < 0 || !num || !n || n.a.v <= 0) return null;
  const start = from + at + (num.length - num.trimStart().length);
  return { line, raw, from: start, to: start + num.trim().length, said: bare, num: num.trim(), v: n.a.v, dress: n.dress, unit: bare.replace(num.trim(), '').trim().toLowerCase(), when, sum };
}

/** "3 March power: $120" as when, what and how much; null for a line that says more than that. */
const LISTED = /^(\s*(?:[-*+]\s+(?!\[)|\d{1,3}[.)]\s+)?)([^|:]{2,60}?)(\s*:\s+|\s+[–—-]\s+|\s*,\s+)(\S.{0,30})$/;
function listed(raw: string, today: string): { name: string; when: When; from: number } | null {
  const m = LISTED.exec(raw);
  if (!m || !/\d/.test(m[4])) return null;
  const label = m[2].replace(/[*_`]+/g, '');
  const parts = label.split(/,\s*|\s+(?:in|for|on)\s+/);
  for (const [i, p] of parts.entries()) {
    const when = whenOf(p, today);
    if (when) return { name: parts.filter((_, k) => k !== i).join(' ').trim(), when, from: m[1].length + m[2].length + m[3].length };
  }
  const words = label.split(/\s+/);
  for (const n of [2, 1]) for (const end of [true, false]) {
    const when = words.length > n ? whenOf((end ? words.slice(-n) : words.slice(0, n)).join(' '), today) : null;
    if (when) return { name: (end ? words.slice(0, -n) : words.slice(n)).join(' '), when, from: m[1].length + m[2].length + m[3].length };
  }
  return null;
}

/** Every run of one thing over time in a note, each a list of its amounts. */
export function runsIn(text: string, today: string): { name: string; of: One[] }[] {
  const out = new Map<string, { name: string; of: One[] }>();
  const put = (key: string, name: string, n: One) => {
    const k = `${key}\n${n.dress.money}\n${n.unit}\n${n.when.beat}`;
    const was = out.get(k);
    if (was) was.of.push(n);
    else out.set(k, { name, of: [n] });
  };
  tablesIn(text).forEach((t, i) => {
    if (t.rows.length < LEAST) return;
    const wide = t.head.length;
    const times = Array.from({ length: wide }, (_, c) => t.rows.filter((r) => whenOf(r.cells[c]?.words ?? '', today)).length);
    const by = times.findIndex((n) => n >= Math.max(LEAST, t.rows.length * 0.7));
    if (by < 0) return;
    const thing = t.head.findIndex((h, c) => c !== by && THING.test(h.trim()));
    for (const r of t.rows) {
      const when = whenOf(r.cells[by]?.words ?? '', today);
      if (!when || TOTALS.test(r.cells[0]?.words ?? '')) continue;
      const what = thing < 0 ? '' : r.cells[thing]?.words.trim() ?? '';
      r.cells.forEach((c, k) => {
        if (k === by || k === thing || !/\d/.test(c.words) || NAMES.test(t.head[k]?.trim() ?? '')) return;
        const n = read(c.words, r.raw, c.from, c.to, r.line, when);
        if (n) put(`t${i}:${k}:${rootsOf(what).join(' ')}`, [what, t.head[k]?.trim()].filter(Boolean).join(', '), n);
      });
    }
  });
  let under = '';
  let code = false;
  text.split(/\r?\n/).forEach((raw, line) => {
    if (/^\s*(?:```|~~~)/.test(raw)) code = !code;
    const h = /^#{1,6}\s+(.*)$/.exec(raw);
    if (h) under = h[1];
    if (code || h || !/\d/.test(raw) || raw.length > 120 || /^\s*\|/.test(raw)) return;
    const l = listed(raw, today);
    const n = l && read(raw.slice(l.from), raw, l.from, raw.length, line, l.when);
    if (l && n) put(`l${under}:${rootsOf(l.name).join(' ')}`, l.name || under, n);
  });
  return [...out.values()].filter((r) => r.of.length >= LEAST);
}

const middle = (of: readonly number[]): number => { const s = [...of].sort((a, b) => a - b); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
/** To two figures, as somebody says "about": 57,430 is about 57,000. */
const roughly = (v: number): number => { const p = 10 ** (Math.floor(Math.log10(v)) - 1); return Number((Math.round(v / p) * p).toPrecision(12)); };
const say = (v: number, like: One): string => `${sayNumber(v, like.dress, Math.min(like.dress.places, Number.isInteger(v) ? like.dress.places : 2))}`;

/** The number with two figures that stand next to each other changed over, each way there is. */
function swaps(num: string): string[] {
  const out: string[] = [];
  const at = [...num].flatMap((c, i) => (/\d/.test(c) ? [i] : []));
  for (let i = 1; i < at.length; i++) {
    const c = [...num];
    if (c[at[i - 1]] === c[at[i]]) continue;
    [c[at[i - 1]], c[at[i]]] = [c[at[i]], c[at[i - 1]]];
    if (c[at[0]] !== '0') out.push(c.join(''));
  }
  return out;
}

/** The one that stands out of a steady run, and what it was likely meant to say. */
export function oddOne(of: readonly One[]): { at: number; likely: string } | null {
  let found: { at: number; likely: string } | null = null;
  for (const [at, one] of of.entries()) {
    const rest = of.filter((_, i) => i !== at).map((o) => o.v);
    const [lo, hi] = [Math.min(...rest), Math.max(...rest)];
    if (one.sum || rest.length < LEAST - 1 || hi / lo > 3) continue;
    let likely = '';
    if (one.v / hi >= 4 || lo / one.v >= 4) {
      for (const by of [0.1, 0.01, 10, 100]) {
        const v = Number((one.v * by).toPrecision(12));
        if (v < lo * 0.8 || v > hi * 1.25) continue;
        // A figure lost off the end leaves the rest unsaid, so it is only offered when it comes out as the others are written.
        const places = Math.max(...of.map((o) => o.dress.places));
        const p = (String(v).split('.')[1] ?? '').length;
        // Thousands are set apart, or not, as the others do.
        const big = of.find((o, i) => i !== at && o.v >= 1000) ?? one;
        likely = p <= places ? say(v, { ...one, dress: { ...one.dress, commas: big.dress.commas } }) : '';
        found = { at, likely };
        break;
      }
      if (found?.at === at) return found;
    }
    // Two figures swapped: only where the rest hardly move.
    if (rest.length >= LEAST && hi / lo <= 1.25 && (one.v > hi * 1.12 || one.v < lo / 1.12)) {
      const back = swaps(one.num).find((s) => { const v = readNumber(s)?.a.v; return v !== undefined && v >= lo && v <= hi; });
      if (back) return { at, likely: back };
    }
  }
  return null;
}

export function oddIn(n: Pick<SeenNote, 'text'>, today: string): Odd[] {
  return runsIn(n.text, today).flatMap(({ name, of }): Odd[] => {
    const odd = oddOne(of);
    if (!odd) return [];
    const one = of[odd.at];
    const rest = of.filter((_, i) => i !== odd.at);
    const same = rest.every((r) => r.v === rest[0].v);
    const about = same ? rest[0].said : `${say(roughly(middle(rest.map((r) => r.v))), rest[0]).replace(/\.0+$/, '')}${one.unit ? ` ${rest[0].said.replace(rest[0].num, '').trim()}` : ''}`;
    return [{ name, one, beat: one.when.beat, rest: rest.map((r) => r.said), same, about, likely: odd.likely }];
  });
}

export const oddNumber: Finder = {
  id: 'odd-number',
  name: 'Numbers that look wrong',
  find(all) {
    return all.notes.flatMap((n) => {
      if (!/\d{2}/.test(n.text) || (!n.text.includes('|') && !/^.{2,62}[:–—,-]\s.{0,8}\d/m.test(n.text))) return [];
      return all.kept(n, (x) => oddIn(x, all.today)).map(({ name, one, beat, rest, same, about, likely }) => ({
        key: `${n.path}\n${name}\n${one.when.words}\n${one.said}`,
        words: `${one.said} ${one.when.words}, where ${others(beat)} is ${same ? '' : 'about '}${about}`,
        say: `${name ? `${name} in ` : 'In '}${quote(n.title, 44)}. The others say ${rest.length > 5 ? `${rest.slice(0, 4).join(', ')} and so on` : joinNames(rest)}.`,
        rank: 0.4,
        // One written long ago can wait until its note is open.
        on: n.changed === all.today ? ['today', 'note'] as const : ['note'] as const,
        about: [n.path],
        from: [{ path: n.path, line: one.line, title: n.title, words: one.said }],
        acts: [
          likely
            ? { is: 'put' as const, label: `Make it ${likely}`, changes: [{ path: n.path, line: one.line, text: one.raw, next: `${one.raw.slice(0, one.from)}${likely}${one.raw.slice(one.to)}` }], did: `It says ${likely} now.` }
            : { is: 'open' as const, label: 'Look at it', path: n.path, line: one.line },
          { is: 'not' as const, label: 'It is right' },
        ],
      }));
    });
  },
};
