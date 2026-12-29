// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody said they would do, read from their own letters, minutes and days: “I’ll send the drawings on Friday”.
// Only their own words count, only when something was truly said to be done, and not once it is on a list or a later note
// says it happened. Nothing is written here. Pure; tests/promised.test.mjs.

import { linesOf } from './answers';
import { whenIn } from './head/when';
import { addDays } from './hub';
import { firstName } from './letters';
import { namedIn } from './named';
import { rootsOf, sameJob } from './usual';

export interface PromiseNote {
  path: string;
  title: string;
  text: string;
  /** The day it was written or held. */
  day: string;
  is: 'letter' | 'meeting' | 'day';
  /** Who was there, or whom it was written to. */
  people: readonly string[];
}
export interface Promised {
  /** The same however often it is read: its note and its words. */
  key: string;
  path: string;
  title: string;
  line: number;
  /** As it was said. */
  said: string;
  /** As a thing to do: "Send Dana the drawings". */
  words: string;
  to: string | null;
  day: string;
  by: string | null;
}

const VERBS = 'send|get|let|check|call|ring|phone|email|text|message|write|come|share|forward|draft|book|order|pay|bring|drop|pick|fix|sort|finish|confirm|follow|look|chase|update|post|provide|return|introduce|find|ask|arrange|organi[sz]e|set|put|take|make|prepare|pull|review|read|sign|print|measure|quote|price|invoice|refund|replace|deliver|speak|talk|tell|show|give|help|do|see|run|work|clean|move|pass|reply|respond|raise|schedule|circulate|resend|add|have|dig|collect|install|paint|test|submit|file|transfer|copy|scan|upload|swap|cover|build|cut|hold|save|reserve|approve|settle|close|cancel|renew';
const SOFT = '(?:(?:then|also|just|definitely|certainly|happily|personally|make sure (?:to|I)|be sure to|try to|go ahead and|still|probably|quickly) )*';
const WILL = "(?:I['’]ll|I will|I shall|I['’]m going to|I am going to|I can)";
/** "I'll send it", and the rest of it. */
const OWN = new RegExp(`(?:^|[\\s,;(“"–—-])${WILL} ${SOFT}((?:${VERBS})\\b[^;]*)`, 'iu');
/** "Told Dana I'd ring back", "I promised Ola the plan". */
const TOLD = new RegExp(`\\b(?:[Tt]old|[Pp]romised|[Ss]aid to|[Aa]ssured|[Aa]greed with) ([\\p{Lu}][\\p{L}’'-]+(?: [\\p{Lu}][\\p{L}’'-]+)?)(?:,)? (?:that )?(?:I['’]d|I would|I['’]ll|I will|we['’]d) ${SOFT}((?:${VERBS})\\b[^;]*)`, 'u');
/** Words that say nothing of what a thing is. */
const EMPTY = /^(?:it|this|that|them|these|those|one|both|all|some|you|me|him|her|us|up|out|in|on|off|over|back|through|down|round|around|across|along|to|for|with|of|at|by|from|again|once|then|now|today|tonight|tomorrow|myself|the|a|an|is|and|so|(?:mon|tues|wednes|thurs|fri|satur|sun)day)[.,!]*$/i;
const LET_ME = /(?:^|[\s,;])let me ((?:check|find out|look into|ask|confirm|see|dig)\b[^;]*\b(?:get back to|come back to|let you know|back to you)\b[^;]*)/iu;
/** What only looks like one. */
const NOT = /\b(?:if|unless|whether|when|until|once|before|after|so that|in case|maybe|perhaps|might|guess|wish|would have|remember|never|not sure|hopefully)\b[^,;.]*$/i;
const NEVER = /^(?:(?:have|do|get|see|make|take|let|give|put|look|run|work|come) (?:to|a look|you|nothing|fun|better|my|dinner|lunch|breakfast|a (?:coffee|break|nap|rest|shower|drink)|one|up|down|older|tired|used|going)\b(?! (?:back|know|the|what))|let (?:it|that|them|him|her)\b|have (?:been|had|done)\b|see (?:if|how|what)\b(?!.*\b(?:back|know)\b)|see you\b|see (?:them|him|her)\b|talk to you (?:soon|later|then)|speak (?:soon|later|then)|be\b)/i;
const LABEL = /^(\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*)?\*{0,2}([\p{L}][\p{L}.’'-]*(?: [\p{L}][\p{L}.’'-]*){0,3})(?:\s*\([^)]*\))?:\*{0,2}\s+(?=\S)/u;
const GREETS = /^\s*(?:hi|hello|hey|dear|good (?:morning|afternoon|evening)|morning|kia ora|g['’]day)\b[ ,]*(?:again[ ,]*)?((?:\p{Lu}[\p{L}’'-]+)(?: \p{Lu}[\p{L}’'-]+)?)?[^\n]{0,40}$/iu;
/** Whom a letter greets, and whether it is one: its first words are a greeting. */
export function greeted(text: string): { letter: boolean; who: string | null } {
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\s*/, '').split(/\r?\n/).filter((l) => l.trim() && !/^#{1,6}\s/.test(l));
  const first = body[0] ?? '';
  const m = first.length < 60 && /[,!.–—-]?\s*$/.test(first) ? GREETS.exec(first) : null;
  return { letter: !!m && body.length > 1, who: m?.[1]?.trim() ?? null };
}

/** Its words as a thing to do: whom it was said to in place of "you", and the day taken off the end of it. */
function asTask(rest: string, to: string | null, ref: string): { words: string; by: string | null } {
  const clause = rest.replace(/\s+(?:and|but|so|then|because|as|since)\s+(?:then\s+)?(?:we|you|they|he|she|it|that|I)\b(?!\s+back).*$/iu, '').replace(/,\s+(?:and|but|so|then)\b.*$/iu, '').trim();
  const when = whenIn(clause, new Date(`${ref}T12:00:00`));
  // "About Saturday", "once Wednesday is in it": a day it is about, not the day it is for. One that is for it ends what is said.
  const cut = clause.length - when.rest.length > 1 && !/\b(?:about|of|than|since|after|once|until|with|and|or|like|from)\s+(?:the\s+|next\s+|this\s+)?$/iu.test(clause.slice(0, clause.lastIndexOf(clause.slice(when.rest.length).trim())));
  const day = when.due && (when.by || cut) ? when.due : null;
  const said = (day ? when.rest : clause).replace(/\s+(?:as soon as (?:I can|possible)|asap|straight away|right away|if that(?:['’]s| is) (?:ok|okay|alright|all right|fine)|if that works|sorry|thanks|thank you|please|promise)[\s!.,]*$/iu, '').replace(/[\s.,!–—-]+$/u, '');
  const name = to ? firstName(to) : null;
  let first = 0;
  const words = name ? said.replace(/\byour\b/giu, `${name}’s`).replace(/\byou\b/giu, () => (first++ ? 'them' : name)) : said;
  return { words: words.charAt(0).toLocaleUpperCase('en-AU') + words.slice(1), by: day && day >= addDays(ref, -1) ? day : null };
}

const SENT = /\b(?:sent|send(?:ing)? (?:it|them|this|these) (?:now|over|through)|attached|here(?:['’]s| is| are)|as promised|done|finished|dropped|delivered|paid|booked|ordered|rang|called|emailed|gave|given|told|confirmed|sorted|fixed)\b/i;

export interface PromiseSource {
  me: string | null;
  known: readonly string[];
  today: string;
  /** Tasks in the notes, open or done, as their words. */
  tasks: readonly string[];
  /** The ones that were put away: done, or not one. */
  gone?: ReadonlySet<string>;
}
/** How far back a word given is still worth hearing about. */
export const PROMISE_DAYS = 45;

/** All of them in one note, its own words only. */
export function promisesIn(n: PromiseNote, { me, known }: Pick<PromiseSource, 'me' | 'known'>): Promised[] {
  const mine = new Set([me, me && firstName(me), 'me', 'you'].filter((x): x is string => !!x).map((x) => x.toLowerCase()));
  const only = n.people.filter((p) => !mine.has(p.toLowerCase()));
  const greets = n.is === 'letter' ? greeted(n.text).who : null;
  const whom = greets ? (namedIn(`Ask ${greets}`, [...only, ...known], me)[0] ?? greets) : null;
  const out: Promised[] = [];
  const seen = new Set<string>();
  // "You" after a line with a name on it is whoever that was: a transcript's lines run on.
  let last: string | null = null;
  for (const l of linesOf(n.text.replace(/\n(?:On .{8,90} wrote:|-{3,} ?Original Message ?-{3,}|From: .+)[\s\S]*$/i, ''))) {
    if (/^\s*>/.test(n.text.split(/\r?\n/)[l.line] ?? '') && n.is === 'letter') continue;
    const label = n.is === 'letter' ? null : LABEL.exec(l.words);
    const name = label?.[2] ?? '';
    // A line with its time on it is out of a transcript: whatever is before its colon is who spoke.
    const speaker = label && (label[1] || mine.has(name.toLowerCase()) || known.some((k) => k.toLowerCase() === name.toLowerCase() || firstName(k).toLowerCase() === name.toLowerCase()) || /^(?:others?|speaker \d+)$/i.test(name)) ? name : null;
    if (speaker && !mine.has(speaker.toLowerCase())) { last = speaker; continue; }
    const words = speaker ? l.words.slice(label![0].length) : l.words;
    if (/\?\s*$/.test(words) || /^["“‘]/.test(words)) continue;
    const told = TOLD.exec(words);
    const m = told ?? OWN.exec(words) ?? LET_ME.exec(words);
    if (!m || (!told && NOT.test(words.slice(0, m.index + 1)))) continue;
    if (!told && n.is === 'day') continue;
    const rest = told ? told[2] : m[1];
    if (NEVER.test(rest) || rest.split(/\s+/).length < 2) continue;
    // "I can" is only an offer until it has a day.
    const bare = /^I can\b/i.test(m[0].trim());
    const named = told ? namedIn(`Ask ${told[1]}`, [...only, ...known], me)[0] ?? told[1] : null;
    const lastly = last && (known.find((k) => k.toLowerCase() === last!.toLowerCase()) ?? known.find((k) => firstName(k).toLowerCase() === last!.toLowerCase()) ?? null);
    const to = named ?? whom ?? (only.length === 1 ? only[0] : null) ?? (/\byou\b|\byour\b/i.test(rest) ? lastly : null) ?? namedIn(rest, known, me)[0] ?? null;
    const task = asTask(rest, to, n.day);
    if (bare && !task.by) continue;
    // "I'll send it": what "it" is stands in the note's name; said to nobody, there is nothing to hold on to.
    if (!task.words.split(/\s+/).slice(1).some((x) => !EMPTY.test(x) && !(to && firstName(to) === x.replace(/['’]s$/, '')))) {
      if (!to) continue;
      task.words = `${task.words} (${n.title})`;
    }
    const key = `${n.path}\n${task.words.toLowerCase()}`;
    if (seen.has(key) || task.words.length < 6) continue;
    seen.add(key);
    out.push({ key, path: n.path, title: n.title, line: l.line, said: words.trim(), words: task.words, to, day: n.day, by: task.by });
  }
  return out;
}

/** The ones still to keep: soonest wanted first, then the longest waited for. */
export function promisesLeft(all: readonly Promised[], notes: readonly PromiseNote[], { today, tasks, gone = new Set() }: Omit<PromiseSource, 'me' | 'known'>): Promised[] {
  const jobs = tasks.map((t) => rootsOf(t).toSorted().join(' ')).filter(Boolean);
  const from = addDays(today, -PROMISE_DAYS);
  const later = new Map<string, { path: string; day: string; roots: Set<string> }[]>();
  const sentIn = (n: PromiseNote) => later.get(n.path) ?? later.set(n.path, linesOf(n.text).filter((l) => SENT.test(l.words)).map((l) => ({ path: n.path, day: n.day, roots: new Set(rootsOf(l.words)) }))).get(n.path)!;
  const left: Promised[] = [];
  for (const p of all.toSorted((a, b) => b.day.localeCompare(a.day))) {
    if (gone.has(p.key) || p.day > today || (p.by ?? p.day) < from) continue;
    const roots = rootsOf(p.words);
    const own = roots.filter((r) => !p.to || !rootsOf(p.to).includes(r));
    const job = roots.toSorted().join(' ');
    if (jobs.some((j) => sameJob(j, job) || (own.length > 1 ? own.every((r) => j.split(' ').includes(r)) : own[0] === j))) continue;
    // Said again since is one promise: the last time it was said.
    if (left.some((l) => l.to === p.to && sameJob(rootsOf(l.words).toSorted().join(' '), job))) continue;
    // What it is about, without the doing of it: "the slates" of "order the slates".
    const verb = rootsOf(p.words.split(' ')[0]);
    const thing = own.filter((r) => !verb.includes(r));
    if (thing.length && notes.some((n) => n.day >= p.day && n.path !== p.path && sentIn(n).some((s) => thing.filter((r) => s.roots.has(r)).length >= Math.max(1, Math.ceil(thing.length * 0.6))))) continue;
    left.push(p);
  }
  return left.sort((a, b) => (a.by ?? '9999').localeCompare(b.by ?? '9999') || a.day.localeCompare(b.day));
}
