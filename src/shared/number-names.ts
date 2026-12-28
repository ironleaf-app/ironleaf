// What to call a number, guessed from the words round it: "The van is $18,500" is the van, "Rent: 450" the rent, and in a
// table the row and the column say it. A guess to type over, never written until it is kept. Pure. Tests: tests/sums.test.mjs.

import { plainText } from './plain-text';
import { isName, keyOf, MOST_NAME, numberBefore, readSheet } from './sums';
import { barsOf, splitRow } from './table-row';

const SMALL = new Set(
  ('the a an is are was were be been will would should could can may might must of for at about roughly around to by from with in on into over under up so then than and or but plus minus less if when that which this these those there it its he she they we you i our your my their his her us them ' +
    'need needs needed cost costs costing come comes came pay pays paid spend spent spending charge charges charged quote quoted quotes takes took take make makes made get gets got sold sell buy bought has have had do did does say says said just only nearly almost another each every per all total still now first about approximately approx circa ' +
    'aim aims want wants owe owes owed expect expects expected reckon hope hoping think').split(' '),
);
const NEAR = 400;
const clean = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** Up to three words that stand together at the end of these, without the small ones that only join things up. */
function lastThing(words: string): string {
  const all = words.split(/\s+/).map(clean).filter(Boolean);
  while (all.length && SMALL.has(all.at(-1)!.toLowerCase())) all.pop();
  const out: string[] = [];
  for (let w = all.pop(); w && out.length < 3; w = all.pop()) {
    if (SMALL.has(w.toLowerCase()) || !/^\p{L}/u.test(w)) break;
    out.unshift(w);
  }
  return out.join(' ');
}
const lower = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** A name nobody else in the note has. */
export function freeName(want: string, taken: ReadonlySet<string>): string {
  const base = want.slice(0, MOST_NAME - 3).trim();
  if (!taken.has(keyOf(base))) return base;
  for (let n = 2; ; n++) if (!taken.has(keyOf(`${base} ${n}`))) return `${base} ${n}`;
}

/** A name for the number at from..to of a note. */
export function guessName(text: string, from: number, to: number): string {
  const taken = new Set(readSheet(text).marks.flatMap((m) => (m.name ? [keyOf(m.name)] : [])));
  const start = text.lastIndexOf('\n', from - 1) + 1;
  const stop = text.indexOf('\n', to);
  const line = text.slice(start, stop < 0 ? text.length : stop);
  const pick = (...tries: string[]): string => {
    for (const t of tries) {
      const s = lower(t.replace(/[^\p{L}\p{N}\s'’&-]/gu, ' ').replace(/\s+/g, ' ').trim()).split(' ').slice(0, 5).join(' ').slice(0, MOST_NAME - 3).trim();
      if (isName(s)) return freeName(s, taken);
    }
    return freeName('number', taken);
  };
  if (/^\s*\|/.test(line)) {
    const [row, head] = tableWords(text, start, line, from - start);
    if (row) return pick(head && !/^(?:cost|amount|price|total|\$|value|number|how much)$/i.test(head) && isName(`${row} ${head}`) ? `${row} ${lower(head)}` : row, row, head);
    if (head) return pick(head);
  }
  // The words near it are enough, however long the line is.
  const before = plainText(line.slice(Math.max(0, from - start - NEAR), from - start).replace(/^\s*(?:[-*+>#]+|\d+[.)])\s+(?:\[.\]\s+)?/, ''));
  const after = plainText(line.slice(to - start, to - start + NEAR));
  // The clause it is in, and no further back.
  const clause = before.split(/[.;!?](?:\s|$)|[()]|,\s/).filter((s) => s.trim()).at(-1) ?? '';
  const colon = /([^:]+):\s*$/.exec(before);
  if (colon) return pick(lastThing(colon[1]), colon[1]);
  // "40 people", "12 kg of flour": what is counted says it, unless it is only a length of time.
  const of = /^\s*\p{L}+\s+of\s+(\p{L}[\p{L}'’-]*)/u.exec(after)?.[1] ?? '';
  const counted = /^\s*(\p{L}[\p{L}'’-]{2,})/u.exec(after)?.[1] ?? '';
  const thing = lastThing(clause);
  return pick(of, thing, SMALL.has(counted.toLowerCase()) ? '' : counted, lastThing(before));
}

/** The first words of a table's row, and the heading over the cell. */
function tableWords(text: string, start: number, line: string, at: number): [string, string] {
  const lead = barsOf(line)[0] === /^\s*/.exec(line)![0].length ? 1 : 0;
  const col = barsOf(line).filter((b) => b < at).length - lead;
  let first = start;
  let head = line;
  while (first > 0) {
    const prev = text.lastIndexOf('\n', first - 2) + 1;
    const l = text.slice(prev, first - 1);
    if (!/^\s*\|/.test(l)) break;
    [first, head] = [prev, l];
  }
  const cell = (l: string, c: number) => plainText(splitRow(l)[c] ?? '').trim();
  return [col > 0 ? cell(line, 0) : '', head === line ? '' : cell(head, col)];
}

/** The number the caret is on or next to, or that is chosen; null when there is none. */
export function numberAt(line: string, from: number, to = from): { from: number; to: number } | null {
  if (to - from > 40) return null;
  let end = to;
  while (end > from && /\s/.test(line[end - 1])) end--;
  while (end < line.length && /[\d.,%]/.test(line[end])) end++;
  // $18.5k, and the full stop that ends a sentence.
  if (/\d/.test(line[end - 1] ?? '') && /^(?:bn|[kKmM])(?![\p{L}\p{N}])/u.test(line.slice(end, end + 3))) end += line.startsWith('bn', end) ? 2 : 1;
  while (end > 0 && /[.,]/.test(line[end - 1])) end--;
  let got = numberBefore(line, end);
  // The caret just before the number, or on its money sign.
  if (!got && from === to) {
    const m = /^(?:[A-Z]{0,3}[$£€¥])?\s?\d[\d,]*(?:\.\d+)?(?:%|bn(?![\p{L}])|[kKmM](?![\p{L}\p{N}]))?/u.exec(line.slice(from));
    if (m) got = numberBefore(line, from + m[0].length);
  }
  return got && got.from <= to && got.to >= from ? got : null;
}
