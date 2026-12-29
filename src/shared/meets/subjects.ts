// SPDX-License-Identifier: AGPL-3.0-or-later
// A note that has become three subjects: long, and in stretches that hardly share a word. Which they are, and the steps
// that would make each a note of its own, for the Arrange page to lay out. Pure; tests/meetings-more.test.mjs.

import { STOP_WORDS } from '../stop-words';
import { stem } from '../answers';
import { bitsOf, boldHeads, startDraft, take, wordsIn, type Around, type Draft, type Part, type Step } from '../mould';
import { plainText } from '../plain-text';

/** Shorter than this, it is quicker to read than to divide. */
const LONG = 1200;
/** Longer than this it is a book, and was meant to be. */
const BOOK = 80_000;
/** A subject has this much said about it. */
const ENOUGH = 180;
/** More than this many and it is a collection, kept together on purpose. */
const MOST = 6;
const APART = 0.13;

export interface Subject {
  title: string;
  /** Where it begins in the note. */
  line: number;
  words: number;
  /** The parts it is made of, by their headings. */
  parts: string[];
  /** It is what the note is called, so it stays. */
  stays: boolean;
}
type Bag = Map<string, number>;
const COMMON = new Set('thing things one two need needs want wants look looks good better new old way time times day days week month year back still really bit lot much many first last next get gets got put keep kept take took make made come came goes going say says said tell told ask asked think know people work job jobs list note notes'.split(' ').map(stem));
export const bagOf = (lines: readonly string[]): Bag => {
  const out: Bag = new Map();
  for (const w of lines.map((l) => plainText(l)).join('\n').match(/\p{L}[\p{L}'’]+/gu) ?? []) {
    if (w.length < 3 || STOP_WORDS.has(w.toLowerCase())) continue;
    const r = stem(w);
    if (r.length > 2 && !COMMON.has(r)) out.set(r, (out.get(r) ?? 0) + 1);
  }
  return out;
};
const both = (a: Bag, b: Bag): Bag => { const out = new Map(a); for (const [w, n] of b) out.set(w, (out.get(w) ?? 0) + n); return out; };
/** How alike two stretches are, 0 to 1, by the words said more than once. */
export function alike(a: Bag, b: Bag): number {
  let dot = 0;
  let [x, y] = [0, 0];
  for (const [w, n] of a) { x += n; const m = b.get(w); if (m && n + m > 2) dot += Math.sqrt(n * m); }
  for (const n of b.values()) y += n;
  return x && y ? dot / Math.sqrt(x * y) : 0;
}
/** Parts every kind of note has: they belong to whatever it is about. */
const USUAL = /^(?:(?:my |the |other |more |general |quick |some )?(?:notes?|actions?|action items|next steps?|to[- ]?dos?|tasks?|jobs|decisions?|decided|agreed|questions?|open questions|links?|references?|sources?|attendees|people|who|background|summary|in short|overview|introduction|intro|conclusions?|contents|appendix|agenda|odds and ends|misc(?:ellaneous)?|other|history|log|updates?|timeline|dates|risks?|scope|goals?|method|results?|discussion|costs?|budget|money|see also))$/i;
/** Parts that follow one another are one piece of writing, or a diary. */
const RUN = /^(?:(?:step|part|chapter|section|day|week|stage|phase|act|scene|lesson|module|version|v)\s*[\divx]+\b|\d+(?:\.\d+)*[.):]?\s|\d{1,4}[-/. ]\d{1,2}[-/. ]\d{1,4}|(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\b)/i;

const lineOf = (text: string, title: string): number => {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => /^ {0,3}#{1,6}\s/.test(l) && plainText(l.replace(/^\s*#+\s+/, '')).trim() === plainText(title).trim());
  return at < 0 ? Math.max(0, lines.findIndex((l) => l.includes(title))) : at;
};

/** A stretch's own name, from the two words said most in it and hardly anywhere else. */
function named(own: Bag, rest: Bag, text: string): string | null {
  const top = [...own].filter(([w, n]) => n >= 3 && (rest.get(w) ?? 0) * 6 <= n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 2);
  if (!top.length) return null;
  const says = top.map(([root]) => {
    const all = new Map<string, number>();
    for (const w of text.match(/\p{L}[\p{L}'’]+/gu) ?? []) if (stem(w) === root) all.set(w, (all.get(w) ?? 0) + 1);
    return [...all].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? root;
  });
  const s = says.join(' and ');
  return s.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU'));
}

/** Where a page with no headings turns to something else: its bits in runs, each with a name. */
function runsOf(d: Draft): Step | null {
  const bits = bitsOf(d.page);
  const paras: { ns: number[]; lines: string[] }[] = [];
  let at = -1;
  for (const b of bits) {
    // A list goes with the paragraph over it.
    if (b.para !== at && !(b.kind === 'item' && paras.length)) paras.push({ ns: [], lines: [] });
    at = b.para;
    paras.at(-1)!.ns.push(b.n);
    paras.at(-1)!.lines.push(...b.lines);
  }
  let runs = paras.map((p) => ({ ns: p.ns, lines: p.lines, words: wordsIn(p.lines), bag: bagOf(p.lines) }));
  // The two neighbours most alike are one, until what is left is long enough and unlike.
  while (runs.length > 1) {
    const near = runs.slice(1).map((r, i) => ({ i, like: alike(runs[i].bag, r.bag), short: Math.min(r.words, runs[i].words) < ENOUGH }));
    const next = near.filter((n) => n.short || n.like >= APART).sort((a, b) => b.like - a.like || a.i - b.i)[0];
    if (!next) break;
    const [a, b] = [runs[next.i], runs[next.i + 1]];
    runs = [...runs.slice(0, next.i), { ns: [...a.ns, ...b.ns], lines: [...a.lines, '', ...b.lines], words: a.words + b.words, bag: both(a.bag, b.bag) }, ...runs.slice(next.i + 2)];
  }
  if (runs.length < 3 || runs.length > MOST) return null;
  const into = runs.map((r) => ({ take: r.ns, title: named(r.bag, runs.filter((x) => x !== r).reduce<Bag>((all, x) => both(all, x.bag), new Map()), r.lines.join('\n')) }));
  return into.every((p) => p.title) ? { op: 'sort', into: into as { take: number[]; title: string }[] } : null;
}

export interface Split {
  subjects: Subject[];
  /** What the Arrange page does to show it. */
  steps: Step[];
}
/** The subjects a note has become, three or more, and the steps that would part them; null when it is about one thing. */
export function subjectsOf(path: string, text: string, on: Around): Split | null {
  if (text.length < LONG * 4 || text.length > BOOK) return null;
  let d = startDraft(path, text);
  if (wordsIn([...d.page.top, ...d.page.parts.flatMap((p) => p.body)]) < LONG) return null;
  const steps: Step[] = [];
  if (d.page.parts.length < 3) {
    // A lone heading over everything, or none: what is in bold, and then where the words turn.
    if (d.page.parts.length) return null;
    const first: Step | null = boldHeads(d.page.top).length >= 3 ? { op: 'heads', id: 'top' } : runsOf(d);
    const next = first && take(d, first, on);
    if (!next) return null;
    steps.push(first);
    d = next;
  }
  const parts = d.page.parts.map((p) => ({ p, words: wordsIn(p.body), bag: both(bagOf(p.body), bagOf([p.title, p.title])) }));
  if (parts.filter(({ p }) => RUN.test(plainText(p.title))).length >= 2) return null;
  const real = parts.filter(({ p, words }) => words >= 40 && !USUAL.test(plainText(p.title).replace(/[:.]$/, '')));
  // Alike ones are one subject, however they are spread through the note.
  let groups = real.map((x) => ({ of: [x], bag: x.bag }));
  for (;;) {
    let best: { a: number; b: number; like: number } | null = null;
    for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) {
      const like = alike(groups[a].bag, groups[b].bag);
      if (like >= APART && (!best || like > best.like)) best = { a, b, like };
    }
    if (!best) break;
    const { a, b } = best;
    groups = [...groups.filter((_, i) => i !== a && i !== b), { of: [...groups[a].of, ...groups[b].of], bag: both(groups[a].bag, groups[b].bag) }];
  }
  const total = (g: (typeof groups)[number]): number => g.of.reduce((n, x) => n + x.words, 0);
  const big = groups.filter((g) => total(g) >= ENOUGH);
  // Three that stand apart, and little that is none of them.
  if (big.length < 3 || big.length > MOST || groups.length > MOST + 2) return null;
  if (big.reduce((n, g) => n + total(g), 0) < 0.7 * parts.reduce((n, x) => n + x.words, wordsIn(d.page.top))) return null;
  // One word all of them keep coming back to is what the note is about, however each part goes its own way.
  for (const [w, n] of big[0].bag) if (n >= 3 && big.every((g) => (g.bag.get(w) ?? 0) >= 3)) return null;
  const at = (p: Part): number => d.page.parts.indexOf(p);
  for (const g of big) g.of.sort((a, b) => at(a.p) - at(b.p));
  big.sort((a, b) => at(a.of[0].p) - at(b.of[0].p));
  const name = bagOf([d.title, d.page.name ?? '']);
  const fits = big.map((g) => [...name.keys()].filter((w) => (g.bag.get(w) ?? 0) >= 3).length);
  const home = Math.max(...fits) > 0 && fits.filter((n) => n === Math.max(...fits)).length === 1 ? fits.indexOf(Math.max(...fits)) : -1;
  const subjects = big.map((g, i): Subject => ({ title: plainText(g.of[0].p.title), line: steps[0]?.op === 'sort' ? Math.max(0, text.split(/\r?\n/).findIndex((l) => l.includes(bitsOf(d.page).find((b) => b.part === g.of[0].p.id)?.lines[0].slice(0, 60) ?? '\0'))) : lineOf(text, g.of[0].p.title), words: total(g), parts: g.of.map((x) => plainText(x.p.title)), stays: i === home }));
  big.forEach((g, i) => {
    if (i === home) return;
    const [lead, ...more] = g.of;
    // Its later parts go in under it, in the order they were written, and then it goes as one.
    for (const m of more.toReversed()) {
      const ids = (): string[] => d.page.parts.map((p) => p.id);
      const after = ids()[ids().indexOf(lead.p.id) + 1] ?? null;
      for (const s of [...(after === m.p.id ? [] : [{ op: 'move' as const, id: m.p.id, before: after }]), { op: 'under' as const, id: m.p.id }]) {
        const next = take(d, s, on);
        if (next) { steps.push(s); d = next; }
      }
    }
    const s: Step = { op: 'own', id: lead.p.id };
    const next = take(d, s, on);
    if (next) { steps.push(s); d = next; }
  });
  return { subjects, steps };
}
