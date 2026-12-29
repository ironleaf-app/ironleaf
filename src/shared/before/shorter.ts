// SPDX-License-Identifier: AGPL-3.0-or-later
// A page made about half as long, with every fact that would go set out. An AI says which numbered lines to keep, drop,
// shorten or join; what a line loses is worked out here, not by it, and a line it changed the meaning of stays as it was.
// Any one of them can be put back. Pure; tests/before-it-goes.test.mjs.

import { strangers } from '../facts-said';
import { isPromise } from './asks';
import { changed, type Changing } from './change';
import { weigh } from './hard';
import { readPage, spoken, type Page, type Said } from './read';

export const shorterSystem = `You make a page about half as long and lose nothing its reader needs. Every sentence you may touch has a number. Lines with no number stay as they are and are there to be read.
Begin with one line: "The point: " and what the reader has to know or do.
Then give one line for every number, from the first to the last, none left out, each in one of these ways:
1| drop
2| keep
3| fewer words for sentence 3
4+5| one short sentence that says what 4 and 5 say
A page gets short by dropping whole sentences, so go to "drop" first: what is said twice, what only leads up to something, news the reader does nothing with, small talk, how a thing came about when only how it turned out matters, thanks and hopes. A sentence with a number in it is dropped like any other when the reader can do without it.
Keep every request, promise, decision, warning, price they pay and deadline.
Put a sentence in fewer words only when it loses a third of them or more; otherwise "keep". Use the page's own words and sound like its writer: "we" stays "we". Copy every number, day, time and name exactly. Change no meaning, give no reason that isn't there and add nothing. A sentence that says "not" still says it.
Aim for half the words. When the page is short already, keep more.`;

/** One lot of numbered lines: as many as an AI can go through with care. */
export const LOT = 120;
/** What it may touch: the page's own sentences. "Hi Mia," and the name at the end are neither long nor told twice. */
export const linesToCut = (page: Page): Said[] => page.says.filter((s) => spoken(s) && !(s.is === 'words' && s.words.split(/\s+/).length < 4 && page.says.every((x) => x === s || x.block !== s.block)));
/** Said to the reader and wanted of somebody: never dropped, whatever it is told. */
const stays = (s: Said): boolean => /^(?:ask|no|late)$/.test(weigh(s.words, '0000-01-01')?.is ?? '') || isPromise(s.words);
export function shorterAsks(page: Page, { title, reader }: { title: string; reader: string | null }): string[] {
  const of = linesToCut(page);
  const at = new Map(of.map((s, i) => [s, i]));
  const lots: string[][] = [[]];
  let block = -1;
  let n = 0;
  for (const s of page.says) {
    // A new lot begins at a heading or a paragraph, never inside one.
    if (n >= LOT && s.block !== block) (lots.push([]), (n = 0));
    const lines = lots.at(-1)!;
    if (s.block !== block && lines.length && s.is !== 'row' && s.is !== 'item' && s.is !== 'task') lines.push('');
    block = s.block;
    const i = at.get(s);
    if (i !== undefined) n++;
    lines.push(i === undefined ? (s.is === 'heading' ? `# ${s.words}` : s.words) : `${i + 1}| ${s.words}`);
  }
  const head = `“${title}”${reader ? `, for ${reader}` : ''}`;
  return lots.filter((l) => l.some((x) => /^\d+\| /.test(x))).map((l, i, all) => {
    const ns = l.flatMap((x) => /^(\d+)\| /.exec(x)?.[1] ?? []);
    return `${head}${all.length > 1 ? `, part ${i + 1} of ${all.length}` : ''}. Its numbers go from ${ns[0]} to ${ns.at(-1)}.\n\n${l.join('\n').trim()}`;
  });
}

export interface Cut {
  /** The sentences it is of, by their keys. */
  of: string[];
  /** What stands in their place; null: nothing. */
  now: string | null;
}
const NOT = /\b(?:not|never|no|none|nobody|nothing|cannot|unable|without|neither|nor)\b|n['’]t\b/gi;
const TIED = new Set('the and for with from that this they them then than when what will would have has had been were was are our your you its his her their there here into onto over under about after before also just only very much many some more most each both'.split(' '));
const carries = (t: string): string[] => [...new Set((t.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !TIED.has(w)).map((w) => w.slice(0, 5)))];
const WHO = /\b(?:i|we|you|they|he|she)\b/gi;
/** Fewer words for the same thing: no number, day, name or "not" that wasn't there, none turned round, and hardly a new word. */
function fair(now: string, was: string): boolean {
  const [n, w] = [now.split(/\s+/).length, was.split(/\s+/).length];
  // A word or two less is only another way of saying it.
  if (n > w * 0.8 || strangers(now, was).length) return false;
  const who = new Set((was.match(WHO) ?? []).map((x) => x.toLowerCase()));
  if ((now.match(WHO) ?? []).some((x) => !who.has(x.toLowerCase()))) return false;
  const had = new Set(was.match(/\d+(?:[.,:/]\d+)*/g) ?? []);
  if ((now.match(/\d+(?:[.,:/]\d+)*/g) ?? []).some((d) => !had.has(d))) return false;
  if (!(now.match(NOT) ?? []).length !== !(was.match(NOT) ?? []).length) return false;
  if (was.includes('?') !== now.includes('?')) return false;
  const own = new Set(carries(was));
  return carries(now).filter((w) => !own.has(w)).length <= 1;
}
/** What it said, line by line, each held to the sentence it is of. A number it left out, or answered badly, is kept. */
export function readShorter(said: string, page: Page): Cut[] {
  const of = linesToCut(page);
  const seen = new Set<number>();
  const out: Cut[] = [];
  for (const m of said.matchAll(/^\s*\[?(\d{1,4}(?:\s*\+\s*\d{1,4})*)\]?\s*\|\s*(.*?)\s*$/gm)) {
    const ns = m[1].split('+').map((x) => Number(x) - 1);
    if (ns.some((n) => !of[n] || seen.has(n))) continue;
    const put = m[2].replace(/^(?:[-*+]|\d+[.)])\s+/, '').trim();
    const word = put.replace(/[^\p{L}]/gu, '').toLowerCase();
    if (!put || word === 'keep') { if (put) ns.forEach((n) => seen.add(n)); continue; }
    // Something hangs under a list's item: without it, what is under it says nothing.
    const says = ns.map((n) => of[n]);
    if (word === 'drop') {
      ns.forEach((n) => seen.add(n));
      for (const s of says) if (!s.holds && !stays(s)) out.push({ of: [s.key], now: null });
      continue;
    }
    const was = says.map((s) => s.words).join(' ');
    // Joined over a gap would move words about: only neighbours are.
    if (put === was || ns.some((n, i) => i && n !== ns[i - 1] + 1) || says.some((s, i) => i && (s.holds || s.block !== says[0].block)) || !fair(put, was)) continue;
    ns.forEach((n) => seen.add(n));
    out.push({ of: says.map((s) => s.key), now: put });
  }
  return out;
}

// ── What would go ──
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const FACT = new RegExp([
  `\\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,? )?(?:the )?\\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH}\\b(?: \\d{4})?`,
  '[$£€]\\s?\\d+(?:,\\d{3})*(?:\\.\\d+)?(?:\\s?k\\b)?',
  '\\b\\d{1,2}(?:[:.]\\d{2})?\\s?(?:am|pm)\\b',
  '\\S+@\\S+\\.\\w+|https?://\\S+',
  '\\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\\b|\\b(?:today|tonight|tomorrow|yesterday)\\b',
  '\\b\\d+(?:,\\d{3})*(?:[.:/-]\\d+)*(?:\\s?(?:%|percent|metres?|m2?|cm|mm|kg|km|hours?|minutes?|days?|weeks?|months?|years?|people|boxes|bags|litres?|dollars))?',
  '\\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|dozen|hundred|thousand|half|twice)\\b',
].join('|'), 'giu');
/** What a sentence names that can be checked: sums, days, times, counts and names. */
export function factsOf(words: string): string[] {
  const out = [...words.matchAll(FACT)].map((m) => ({ at: m.index, is: m[0].replace(/[,.:;]+$/, '').trim() }));
  // A name: a capital inside a sentence, or two of them one after the other wherever they stand.
  for (const m of words.matchAll(/(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{N}'’&-]*(?:\s+\p{Lu}[\p{L}\p{N}'’&-]*)*/gu)) {
    const opens = !words.slice(0, m.index).trim() || /[.!?:“"]\s*$/.test(words.slice(0, m.index));
    const is = m[0].replace(/['’]s$/, '');
    if (/^(?:I|I['’]\w+|OK|GST)$/.test(is) || (opens && !/\s/.test(is))) continue;
    if (out.some((f) => m.index >= f.at && m.index < f.at + f.is.length)) continue;
    out.push({ at: m.index, is: opens && /^(?:The|A|An|We|Our|My|If|When|On|In|At|For|And|But|So|This|That)\s/.test(is) ? is.replace(/^\S+\s+/, '') : is });
  }
  return [...new Set(out.toSorted((a, b) => a.at - b.at).map((f) => f.is).filter(Boolean))];
}
const calm = (s: string): string => s.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').replace(/\s+/g, ' ');
const holds = (text: string, fact: string): boolean => {
  const f = calm(fact).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${f}(?![\\p{L}\\p{N}])`, 'u').test(calm(text));
};

export interface Gone {
  cut: Cut;
  /** What it said before. */
  was: string;
  /** What it named that the shorter page names nowhere. */
  lost: string[];
}
const cutKey = (c: Cut): string => c.of.join('\n\n');
export { cutKey };
/** The cuts that still fit a page: every sentence they are of is still in it. */
export const fits = (page: Page, cuts: readonly Cut[]): Cut[] => {
  const here = new Set(linesToCut(page).map((s) => s.key));
  return cuts.filter((c) => c.of.every((k) => here.has(k)));
};

/** The page with those cuts made. */
export function shorten(page: Page, cuts: readonly Cut[]): string {
  const at = new Map(page.says.map((s) => [s.key, s]));
  const { text } = page;
  const gone = new Set<Said>();
  const put = new Map<Said, string>();
  for (const c of cuts) {
    const says = c.of.map((k) => at.get(k)).filter((s): s is Said => !!s);
    if (says.length !== c.of.length) continue;
    if (c.now !== null) put.set(says[0], c.now);
    for (const s of c.now === null ? says : says.slice(1)) gone.add(s);
  }
  const changes: Changing[] = [...put].map(([s, words]) => {
    // Bold all the way through stays bold.
    const raw = text.slice(s.from, s.to);
    const mark = /^(\*\*|__|==)[\s\S]*\1$/.exec(raw)?.[1] ?? '';
    return { from: s.from, to: s.to, words: `${mark}${words}${mark}` };
  });
  const blocks = new Map<number, Said[]>();
  for (const s of page.says) blocks.set(s.block, [...(blocks.get(s.block) ?? []), s]);
  for (const says of blocks.values()) {
    const out = says.filter((s) => gone.has(s));
    if (!out.length) continue;
    if (out.length === says.length) {
      // All of it: its lines go, and the space under them when it stood by itself.
      const from = text.lastIndexOf('\n', says[0].from - 1) + 1;
      const end = text.indexOf('\n', says.at(-1)!.to);
      let to = end < 0 ? text.length : end + 1;
      if (/(?:^|\n)[ \t]*\r?\n$/.test(text.slice(0, from)) || !from) to += /^(?:[ \t]*\r?\n)*/.exec(text.slice(to))![0].length;
      changes.push({ from, to, words: '' });
      continue;
    }
    for (const s of out) {
      const after = /^[ \t]*(?:\r?\n(?![ \t]*\r?\n)[ \t]*)?/.exec(text.slice(s.to))![0].length;
      const last = !text.slice(s.to + after).replace(/^[ \t]*/, '') || /^[ \t]*\r?\n/.test(text.slice(s.to));
      // The last of its lines gives back the space before it instead.
      if (last && says.indexOf(s) === says.length - 1) changes.push({ from: s.from - /[ \t]*(?:\r?\n[ \t]*)?$/.exec(text.slice(0, s.from))![0].length, to: s.to, words: '' });
      else changes.push({ from: s.from, to: s.to + after, words: '' });
    }
  }
  // Two in a row meet at the space between them.
  const sorted = changes.toSorted((a, b) => a.from - b.from || a.to - b.to);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].from < sorted[i - 1].to) sorted[i] = { ...sorted[i], from: Math.min(sorted[i - 1].to, sorted[i].to) };
  return bareHeads(changed(text, ...sorted), text);
}
/** A heading with nothing left under it goes too, unless it had nothing before. */
function bareHeads(now: string, was: string): string {
  const empty = (text: string): { line: number; words: string }[] => {
    const lines = text.split('\n');
    const heads = lines.flatMap((l, line) => { const m = /^(#{1,6})\s+(\S.*)$/.exec(l.trimEnd()); return m ? [{ line, level: m[1].length, words: m[2] }] : []; });
    return heads.filter((h, i) => {
      const next = heads.slice(i + 1).find((x) => x.level <= h.level)?.line ?? lines.length;
      return h.level > 1 && !lines.slice(h.line + 1, next).some((l) => l.trim() && !/^#{1,6}\s/.test(l));
    });
  };
  const before = new Set(empty(was).map((h) => h.words));
  const go = empty(now).filter((h) => !before.has(h.words)).map((h) => h.line);
  if (!go.length) return now;
  const lines = now.split('\n');
  for (const l of go.toReversed()) {
    let n = 1;
    while (l + n < lines.length && !lines[l + n].trim()) n++;
    lines.splice(l, n);
  }
  return `${lines.join('\n').trimEnd()}${/\n$/.test(now) ? '\n' : ''}`;
}

/** What goes, line by line in the page's order: the ones that take a fact with them, and the ones that don't. */
export function goesWith(page: Page, cuts: readonly Cut[]): { shorter: string; gone: Gone[]; words: number } {
  const shorter = shorten(page, cuts);
  const at = new Map(page.says.map((s) => [s.key, s]));
  const next = readPage(shorter);
  const left = next.says.map((s) => s.words).join('\n');
  const gone = fits(page, cuts).map((cut): Gone => {
    const was = cut.of.map((k) => at.get(k)!.words).join(' ');
    return { cut, was, lost: factsOf(was).filter((f) => !holds(left, f)) };
  });
  return { shorter, words: next.words, gone: gone.toSorted((a, b) => at.get(a.cut.of[0])!.from - at.get(b.cut.of[0])!.from) };
}
