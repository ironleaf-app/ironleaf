// What a line an AI wrote stands on: the lines of yours it was shown that say the same. Worked out here from the words
// themselves, never taken from the AI's own say-so, so a line that stands on nothing is said to. Pure.

import { factsOf } from './before/shorter';
import { lineMark } from './line-source';
import { terms } from './notebook';
import { plainLine } from './line-said';

/** Kept in Ironleaf's own folder on this PC: marks no one can read back (`lineMark`), never the words. */
export interface Stood {
  line: string;
  at: number;
  /** The lines it stands on, the nearest first. */
  on: { path: string; line: string }[];
  /** It says something the AI was given that is in none of the notes: what was asked, a file, a web page. */
  given?: true;
  /** It was made of words of this note that it took the place of. */
  own?: true;
}

/** The same with the lines looked up, for the slip. */
export interface Standing {
  /** Which wording of the line this is of: 0 as it reads now, more for one it had before. */
  of: number;
  on: { path: string; title: string; line: number; words: string }[];
  /** Notes with a line it stood on that has changed since. */
  changed: { path: string; title: string }[];
  given?: true;
  own?: true;
  /** What it was given wasn't kept: these are lines that say the same, found just now. */
  found?: true;
}

/** The numbers a line has after what it proves, as `withFootnotes` writes them, and where each points. */
export function footnotesOf(line: string, note: string): { target: string; quote: string }[] {
  return [...line.matchAll(/\[\^(\d{1,3})\]/g)].flatMap((m) => {
    const said = new RegExp(`^\\[\\^${m[1]}\\]:\\s*\\[\\[([^\\]|\\n]+)(?:\\|[^\\]\\n]*)?\\]\\](?::\\s*“([^”\\n]+)”)?`, 'm').exec(note);
    return said ? [{ target: said[1].replace(/#.*$/, '').trim(), quote: (said[2] ?? '').replace(/[…\s.]+$/, '') }] : [];
  });
}

const IDS = /\s*\[{1,2}\s*n\d+(?:\s*[,;]\s*n?\d+)*[^\]\n]{0,90}\]{1,2}/gi;
const NUMBERED = /^\s*["'[{(]*(?:[A-Za-z]{1,9}\s?)?\d{1,4}\s*[:.|)\]]\s*/;

/** Every line an AI's answer could be put into a note as, by its mark: whole, without its number, and each part of one
 *  with bars. Answers in JSON give their strings. */
export function saidLines(answer: string): Map<string, string> {
  const out = new Map<string, string>();
  const add = (raw: string): void => {
    const line = raw.replace(IDS, '').trim();
    for (const words of [line, line.replace(NUMBERED, ''), line.replace(NUMBERED, '').replace(/^yes\s*:\s*/i, ''), ...(line.includes('|') ? line.split('|') : [])]) {
      const mark = lineMark(words);
      if (mark && !out.has(mark) && terms(words).length >= 3) out.set(mark, words.trim());
    }
  };
  for (const line of answer.split(/\r?\n/)) add(line);
  if (/^[\s`a-z]*[[{]/.test(answer))
    for (const m of answer.matchAll(/"((?:[^"\\]|\\.){8,20000})"/g))
      try {
        for (const line of (JSON.parse(`"${m[1]}"`) as string).split(/\r?\n/)) add(line);
      } catch { /* not a string after all */ }
  return out;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const COUNTS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** Words with their days, times, sums and counts written one way, so "12 Jan at 9am" and "2027-01-12 09:00" say the same. */
function level(words: string): Set<string> {
  const flat = words
    .toLowerCase()
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, y: string, m: string, d: string) => ` ${Number(d)} ${MONTHS[Number(m) - 1] ?? ''} ${y} ${DAYS[new Date(Number(y), Number(m) - 1, Number(d)).getDay()] ?? ''} `)
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/\b(\d{1,2})(?:[:.](\d{2}))?\s?([ap])m\b/g, (_, h: string, m: string | undefined, half: string) => `${(Number(h) % 12) + (half === 'p' ? 12 : 0)}:${m ?? '00'}`)
    .replace(/\b0(\d:\d{2})\b/g, '$1')
    .replace(/\b(\d+(?:\.\d+)?)\s?k\b/g, (_, n: string) => String(Math.round(Number(n) * 1000)))
    .replace(/\.00\b/g, '')
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/g, '$1')
    .replace(/\b(\d+)(?=[a-z])/g, '$1 ');
  return new Set((flat.match(/\d+(?:[.:]\d+)*|[\p{L}]+/gu) ?? []).map((w) => {
    const month = w.length >= 3 && w.length <= 4 && w !== 'may' ? MONTHS.find((m) => m.startsWith(w)) : undefined;
    const day = w.length >= 3 ? DAYS.find((d) => d === w || `${d}s` === w || (w.length <= 5 && d.startsWith(w))) : undefined;
    const n = COUNTS.indexOf(w);
    return month ?? day ?? (n > 0 ? String(n) : w);
  }));
}
const holds = (said: ReadonlySet<string>, fact: string): boolean => [...level(fact)].every((w) => said.has(w));

const read = new WeakMap<object, Set<string>>();
/** How well a line of yours says what a line of the AI's says; 0 when they only sound alike. */
function says(line: { words: string }, own: { has: ReadonlySet<string>; facts: readonly string[] }): number {
  // A long answer is held against the same few thousand lines again and again: each is read once.
  let theirs = read.get(line);
  if (!theirs) read.set(line, (theirs = new Set(terms(plainLine(line.words)))));
  const shared = [...theirs].filter((w) => own.has.has(w) && !/^\d+$/.test(w)).length;
  if (!shared) return 0;
  const all = level(plainLine(line.words));
  const facts = own.facts.filter((f) => holds(all, f));
  const numbers = facts.filter((f) => /\d/.test(f)).length;
  // The same figure about the same thing, or a good part of the same words.
  const part = shared / Math.max(3, own.has.size);
  if (!((numbers && shared >= 1) || (facts.length >= 1 && shared >= 3) || (shared >= 3 && part >= 0.4) || (shared >= 2 && part >= 0.6))) return 0;
  return numbers * 2 + facts.length + part * 4 + shared / Math.sqrt(Math.max(4, theirs.size));
}

/** The lines, three at most, that between them say what a line says, the nearest first. */
export function standsOn<T extends { words: string }>(line: string, lines: readonly T[]): T[] {
  const words = plainLine(line.replace(IDS, ''));
  const own = { has: new Set(terms(words)), facts: factsOf(words) };
  if (own.has.size < 2) return [];
  const seen = new Set<string>();
  const near = lines
    .map((l) => ({ l, s: says(l, own) }))
    .filter((x) => x.s > 0)
    .toSorted((a, b) => b.s - a.s)
    .filter(({ l }) => { const m = lineMark(l.words) || l.words; return !seen.has(m) && !!seen.add(m); });
  if (!near.length) return [];
  const out = [near[0]];
  // Another only when it brings something the ones before it don't say.
  for (const x of near.slice(1)) {
    if (out.length === 3) break;
    const had = out.map((o) => plainLine(o.l.words)).join('\n');
    const [said, theirs] = [level(had), level(plainLine(x.l.words))];
    const brings = own.facts.some((f) => !holds(said, f) && holds(theirs, f));
    const more = [...own.has].filter((w) => !terms(had).includes(w) && terms(x.l.words).includes(w)).length;
    if (brings || more >= 3) out.push(x);
  }
  return out.map((x) => x.l);
}

/** The figures and names a line gives that none of the lines it stands on do. A day said from today ("tomorrow") is left
 *  aside: those lines would say it another way. */
export function unsaid(line: string, on: readonly string[]): string[] {
  const all = level(on.map(plainLine).join('\n'));
  const own = plainLine(line);
  return factsOf(own)
    // "Ring Priya Shah" opens with what to do, not with a name of three.
    .map((f) => (own.startsWith(f) && /^\p{L}+(?: \p{Lu}\S*){2,}$/u.test(f) ? f.slice(f.indexOf(' ') + 1) : f))
    .filter((f) => !/^(?:today|tonight|tomorrow|yesterday|half|twice|dozen|hundred|thousand)$/i.test(f))
    .filter((f) => (/\d/.test(f) || /^\p{Lu}/u.test(f) ? (/\d/.test(f) ? !holds(all, f) : ![...level(f)].some((w) => all.has(w))) : false))
    .slice(0, 4);
}

const LISTED = /^\s*(?:[-*+]|\d{1,3}[.)])\s/;
/** The paragraphs of an answer that say something and stand on none of what it was given, by their marks; 'all' when
 *  that is every one of them. One with a number of its own, one that asks, and one that only leads in to a list say where
 *  they are from, or need no saying. */
export function fromNoNote(answer: string, given: readonly string[]): string[] | 'all' {
  const lines = given.flatMap((g) => g.split('\n')).filter((l) => l.trim()).map((words) => ({ words }));
  const none: string[] = [];
  let stands = 0;
  let fence = false;
  const all = answer.split('\n');
  for (const [i, raw] of all.entries()) {
    if (/^\s*(?:```|~~~)/.test(raw)) fence = !fence;
    const words = plainLine(raw);
    if (fence || /^\s*(?:#|```|~~~|---)/.test(raw)) continue;
    if (/\[\^\d+\]|\[\[/.test(raw)) { stands++; continue; }
    if (/^\s*\|/.test(raw) || /[:?]\s*$/.test(words) || terms(words).length < 5) continue;
    // What it did, or offers to do, is about itself.
    if (/^(?:I|I['’]\w+|Done|Would you|Do you|Let me|Tell me|If you)\b/.test(words)) continue;
    // A line that only leads in to a list, whatever it ends with: the list says where it is from.
    if (!LISTED.test(raw) && LISTED.test(all.slice(i + 1).find((l) => l.trim()) ?? '')) continue;
    // What it says isn't there needs no note to say so.
    if (/\b(?:no|not|none|nothing|never|without|\w+n['’]t)\b[^.]{0,80}\bnotes?\b|\bnotes?\b[^.]{0,30}(?:\bnot\b|\bnothing\b|n['’]t\b)/i.test(words)) continue;
    if (standsOn(raw, lines).length) stands++;
    else none.push(lineMark(words));
  }
  return none.length > 1 && !stands ? 'all' : none.filter(Boolean);
}
