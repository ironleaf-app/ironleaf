// SPDX-License-Identifier: AGPL-3.0-or-later
// Who spoke for a decision, who didn't, and why, written after it in plain words: "… — for Mia and Tom; against Ana (too
// dear)". Read back wherever the decision is shown, and looked for in what was written down. Pure; tests/meetings-more.test.mjs.

import { linesOf } from '../answers';
import { namedIn } from '../named';
import { rootsOf } from '../usual';
import { joinNames } from '../words';

export interface Stood {
  for: string[];
  against: { who: string; why?: string }[];
}

/** One person, by their whole name or their first. */
export const isPerson = (a: string, b: string): boolean => { const [x, y] = [a.toLowerCase(), b.toLowerCase()]; return x === y || (!x.includes(' ') && y.split(/\s+/)[0] === x) || (!y.includes(' ') && x.split(/\s+/)[0] === y); };
const NAME = String.raw`(?:\[\[[^\]]+\]\]|\p{Lu}[\p{L}'’-]*(?:\s+(?:de|van|von|da|di|le|la)?\s?\p{Lu}[\p{L}'’-]*){0,3}|everyone(?: else)?|everybody|all of us|the rest)`;
const NAMES = String.raw`${NAME}(?:(?:,\s+(?:and\s+)?|\s+and\s+|\s*&\s*)${NAME})*`;
const WHY = String.raw`(?:\s*\(([^()]{2,160})\)|:\s*([^;()]{2,160}))?`;
const TAIL = new RegExp(String.raw`\s+(?:—|–|-{1,2})\s+((?:for|against|wanted by)\s+${NAMES}${WHY}(?:\s*[;,]\s*(?:for|against)\s+${NAMES}${WHY})*)\s*\.?\s*$`, 'u');
const PART = new RegExp(String.raw`(?:^|[;,]\s*)(for|against|wanted by)\s+(${NAMES})${WHY}`, 'gu');
const DAY = /^(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?$|^(?:january|february|march|april|may|june|july|august|september|october|november|december)$/i;
const bare = (n: string): string => n.replace(/^\[\[(?:[^\]|]+\|)?([^\]]+)\]\]$/, '$1').split('/').pop()!.trim();
const listed = (names: string): string[] => names.split(/,\s+(?:and\s+)?|\s+and\s+|\s*&\s*/).map(bare).filter(Boolean);

/** A decision without its tail, and what the tail says. "— for Friday" and "— for the long table" are words of its own. */
export function splitStood(line: string, known: (name: string) => boolean = () => false): { words: string; stood: Stood | null } {
  // The mark a line is linked by is no part of what it says.
  const words = line.replace(/\s+\^[\w-]+\s*$/, '');
  const m = TAIL.exec(words);
  if (!m) return { words, stood: null };
  const stood: Stood = { for: [], against: [] };
  for (const p of m[1].matchAll(PART)) {
    const who = listed(p[2]);
    const why = (p[3] ?? p[4])?.trim().replace(/[.;]+$/, '');
    if (p[1] !== 'against') stood.for.push(...who);
    else stood.against.push(...who.map((w) => ({ who: w, ...(why && { why }) })));
  }
  const all = [...stood.for, ...stood.against.map((a) => a.who)];
  // Only said to be for something: it may be a place or a day, so it has to be somebody.
  if (!all.length || all.some((n) => DAY.test(n)) || (!stood.against.length && !m[1].startsWith('wanted') && !stood.for.every((n) => known(n) || /^(?:every|all of us|the rest)/.test(n)))) return { words, stood: null };
  return { words: words.slice(0, m.index).trimEnd(), stood };
}

/** "for Mia and Tom; against Ana (too dear)", or "wanted by Mia": "for" alone could be a day or a place. */
export function stoodWords(s: Stood): string {
  const why = new Map<string, string[]>();
  for (const a of s.against) why.set(a.why ?? '', [...(why.get(a.why ?? '') ?? []), a.who]);
  return [s.for.length && `${s.against.length ? 'for' : 'wanted by'} ${joinNames(s.for)}`, ...[...why].map(([w, who]) => `against ${joinNames(who)}${w && ` (${w})`}`)].filter(Boolean).join('; ');
}

/** A decision's line with who stood where after it, in place of what it said before. */
export function withStood(line: string, stood: Stood | null, known?: (name: string) => boolean): string {
  const id = /\s\^[\w-]+\s*$/.exec(line)?.[0] ?? '';
  const own = splitStood(line.slice(0, line.length - id.length), known).words.trimEnd();
  const says = stood && stoodWords(stood);
  return `${own}${says ? ` — ${says}` : ''}${id}`;
}

/** The same, told as somebody would: "Mia and Tom wanted it. Ana was against it: too dear." */
export function stoodSaid(s: Stood): string {
  const why = new Map<string, string[]>();
  for (const a of s.against) why.set(a.why ?? '', [...(why.get(a.why ?? '') ?? []), a.who]);
  return [s.for.length && `${upper(joinNames(s.for))} wanted it.`, ...[...why].map(([w, who]) => `${upper(joinNames(who))} ${who.length > 1 ? 'were' : 'was'} against it${w && `: ${w.replace(/[.!?]+$/, '')}`}.`)].filter(Boolean).join(' ');
}
const upper = (s: string): string => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);

const NOT_KEEN = /^(?:am|is|was|were|are)?\s*(?:n['’]t|not)\s+(?:so |very |too |that |really |at all )?(?:keen|happy|sure|convinced|in favour|for it|a fan)\b(?:\s+(?:on|about|with|of)\b)?|^(?:am|is|was|were|are|spoke|argued|voted)\s+(?:dead )?against\b|^(?:disagreed|objected)\b(?:\s+(?:to|with)\b)?|^(?:did|does|do)(?:n['’]t| not)\s+(?:want|like|agree(?: with| to)?|love|fancy)\b|^would(?:n['’]t| not) (?:have|want|go (?:for|with))\b|^had doubts\b(?:\s+about\b)?|^(?:thought|thinks?|said|says|felt|feels?)\s+(?=(?:it|that|they|this|the \p{L}+)(?:\s+\p{L}+)?\s*(?:['’]s|['’]re|is|was|are|were)?\s*(?:far |much )?(?:too|not worth)\b)/iu;
const KEEN = /^(?:am|is|was|were|are)\s+(?:all |very |really |dead )?(?:for|keen(?: on)?|in favour(?: of)?|happy with)\b|^(?:really )?(?:wanted|wants?|liked?|likes|loved?|loves|pushed for|pushes for|argued for|spoke (?:up )?for|voted for|asked for|suggested|proposed|backed|prefers|preferred)\b/i;
const SIDE = /\b(?:keen|happy|sure|convinced|favour|against|for|fan|disagreed|objected|want(?:s|ed)?|like[sd]?|love[sd]?|agree|fancy|doubts|too|worth|suggested|proposed|backed|prefers?|preferred|have|go)\b/i;
/** Why: what follows "because", "as", ":" or "too dear" itself. */
const REASON = /\b(?:because|since)\s+(?:of\s+)?(?:it['’]s\s+|it is\s+|it was\s+|they['’]re\s+|they are\s+|they were\s+)?(.{3,110}?)(?:[.;]|$)|:\s*(.{3,110}?)(?:[.;]|$)|\b((?:far |much )?too \p{L}+(?: (?:for|to|in) (?:\p{L}+ ?){1,3})?)|\b(not worth (?:it|the \p{L}+))/iu;
/** What says nothing of its own about what it is. */
const BARE = new Set(rootsOf('it that this them those idea one thing plan decision going having doing all really very because since too said thought'));

export interface SaidLine { line: number; words: string; by?: string }
/** What was written down and what was said, a sentence at a time, with whoever was speaking. */
export function saidIn(text: string): { lines: SaidLine[]; roots(i: number): string[] } {
  const lines = text.split(/\r?\n/);
  const spoken = new Set<number>();
  const out: SaidLine[] = [];
  lines.forEach((l, line) => {
    const m = /^\s*(?:>\s*)?(?:[-*+]\s+)?\*\*\d+:\d\d(?::\d\d)?\*\*\s+\*([^*]+?):\*\s+(.*)$/.exec(l);
    if (!m) return;
    spoken.add(line);
    for (const s of m[2].split(/(?<=[.!?])\s+/)) if (s.trim()) out.push({ line, words: s.trim(), by: m[1].trim() });
  });
  const all = [...linesOf(text).filter((l) => !spoken.has(l.line)), ...out].sort((a, b) => a.line - b.line);
  const read: string[][] = [];
  return { lines: all, roots: (i) => (read[i] ??= rootsOf(all[i].words)) };
}

/** What the notes say of a decision whose own line doesn't. */
export interface Heard {
  path: string;
  line: number;
  words: string;
  stood: Stood;
  said: SaidLine[];
}
export const notSo = (h: Pick<Heard, 'path' | 'words'>): string => `stood\n${h.path}\n${h.words.toLowerCase()}`;

/** What was written down about who wanted a decision and who didn't. The line that says so has to name what was decided, or
 *  say "it" right after a line that does. `people`: who was there, before `others` of the same first name. Null: nobody said. */
export function whoStood(decision: string, text: string | ReturnType<typeof saidIn>, people: readonly string[], me?: string | null, others: readonly string[] = []): { stood: Stood; lines: SaidLine[] } | null {
  const about = new Set(rootsOf(decision));
  const names = new Set([...people, ...others].flatMap((p) => rootsOf(p)));
  const named = (words: string): string[] => { const there = namedIn(words, people, null); return there.length ? there : namedIn(words, others, null); };
  const { lines: said, roots } = typeof text === 'string' ? saidIn(text) : text;
  const out: Stood = { for: [], against: [] };
  const from: SaidLine[] = [];
  const first = (n: string) => n.split(/\s+/)[0];
  const itself = decision.toLowerCase().slice(0, 40);
  const isIt = (l: SaidLine): boolean => l.words.toLowerCase().includes(itself);
  const near = (i: number): number => roots(i).filter((r) => about.has(r)).length;
  /** That line is about it, or is the decision itself. */
  const about_ = (i: number): boolean => i >= 0 && (isIt(said[i]) || near(i) >= Math.min(2, about.size));
  let last = -9;
  said.forEach((l, i) => {
    // Most lines take no side, and a long recording has thousands.
    if (!SIDE.test(l.words) || isIt(l)) return;
    // Two lines on, "it" may be anything.
    let it = i - last <= 2 || [i, i - 1, i - 2].some((k) => about_(k) && l.line - said[k].line <= 4);
    if (!it && !near(i)) return;
    // "Mia and Tom wanted …, but Ana wasn't keen because …": each clause by itself.
    for (const clause of l.words.split(/,?\s+(?:but|though|although|while|whereas)\s+|;\s+|,\s+(?=\p{Lu}\p{Ll}+\s+(?:was|is|did|would|thought|wanted|liked)\b)/u)) {
      const mine = /^(?:(?:yeah|yes|no|well|look|honestly|and|so),?\s+)*I(?=['’\s])/i.exec(clause);
      const who = mine && (l.by || me) ? [l.by ?? me!] : named(clause);
      if (!who.length || (l.by && !mine)) continue;
      const end = who.at(-1)!;
      const at = mine ? mine[0].length : Math.max(...[end, first(end)].map((n) => (clause.includes(n) ? clause.lastIndexOf(n) + n.length : 0)));
      const says = clause.slice(at).replace(/^['’]m\b/, 'am').trim().replace(/^(?:both|all|each)\s+/, '');
      const not = NOT_KEEN.exec(says);
      const for_ = not ? null : KEEN.exec(says);
      if (!not && !for_) continue;
      const rest = says.slice((not ?? for_)![0].length);
      const why = not ? REASON.exec(says)?.slice(1).find(Boolean)?.trim().replace(/[.,;\s]+$/, '') : undefined;
      // What they were for or against, in their own words: this, or something else.
      const what = rootsOf(rest.replace(/\b(?:because|since)\b.*$|:.*$|\b(?:far |much )?(?:too|not worth)\b.*$/i, '').replace(/\b(?:it|that|this|they|we|I)['’]\p{L}+/giu, ' ')).filter((r) => !BARE.has(r) && !names.has(r));
      const same = what.filter((r) => about.has(r)).length;
      if (what.length ? same * 2 <= what.length && same < 2 : !it) continue;
      for (const w of who) {
        if (out.for.includes(w) || out.against.some((a) => a.who === w)) continue;
        if (not) out.against.push({ who: w, ...(why && { why }) });
        else out.for.push(w);
      }
      if (!from.includes(l)) from.push(l);
      it = true;
      last = i;
    }
  });
  return out.for.length || out.against.length ? { stood: out, lines: from } : null;
}
