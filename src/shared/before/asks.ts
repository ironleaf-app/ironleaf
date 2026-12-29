// SPDX-License-Identifier: AGPL-3.0-or-later
// What a reader would write back to ask: sums with no total, a day with no time, a promise with no day, a name nobody has
// told them. Only what can be seen on the page itself, so each is true whoever reads it; what may be put in is worked out
// here or comes from the notes, never guessed. Pure; tests/before-it-goes.test.mjs.

import { stem } from '../answers';
import { daysSaid } from '../carry';
import { dateOf, daysApart, DAY_NAMES, longDay } from '../hub';
import { money } from '../noticed/say';
import { rootsOf } from '../usual';
import type { Changing } from './change';
import { spoken, type Page, type Said } from './read';

export interface Asked {
  key: string;
  is: 'clash' | 'total' | 'promise' | 'time' | 'year' | 'day' | 'who' | 'we';
  /** What they would write back. */
  asks: string;
  /** Why, in a few words. */
  why: string;
  at: Said;
  put?: Changing & { label: string };
}
/** What the notes know that may answer it. */
export interface Knows {
  today: string;
  me: string | null;
  /** Whom it is for. */
  reader: string | null;
  /** People in the notes, and what each is, in words that can stand after a name: "the electrician". */
  people: readonly { name: string; is?: string }[];
  /** Open tasks with a day: what a promise is held to. */
  jobs: readonly { words: string; due: string }[];
  letter: boolean;
}

const SUM = /(?:[$£€]|\b(?:aud|nzd)\s?)\s?(\d[\d,]*(?:\.\d{1,2})?)(\s?k\b)?/gi;
const TOTAL = /\b(?:sub-?totals?|totals?|totalling|altogether|all up|in all|all told|sum of|adds? up)\b|\b(?:comes?|came) to (?:about |around |just |nearly |over |under )*[$£€\d]/i;
/** Sums that are not parts of one whole. */
const APART = /\b(?:or|option|either|alternative(?:ly)?|versus|vs|instead|each|per|an? (?:head|hour|day|week|month|year|night|person|seat|kilo|metre)|hourly|daily|weekly|monthly|yearly|between|up to|from|deposit|balance|paid|refund\w*|less|discount|off|saves?|saving|was|budget|includ\w*|of which|last (?:time|year|month)|before|cheaper|dearer)\b|\/\s?(?:h|hr|hour|day|wk|week|mo|month|yr|year|m2?|kg|pp|head)\b|[$£€]\s?\d[\d,.]*\s?(?:-|–|to)\s?[$£€]?\d/i;
const sums = (s: string): number[] => [...s.matchAll(SUM)].map((m) => Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1));
const CLOCK = /\b\d{1,2}(?:[:.]\d{2})?\s?(?:am|pm|o['’]clock)\b|\b\d{1,2}:\d{2}\b|\b(?:noon|midday|midnight|all day|any time|anytime|first thing|lunchtime|half past|quarter (?:past|to)|morning|afternoon|evening|night|arvo|from \d{1,2}|at \d{1,2})\b/i;
const MEETS = /\b(?:meet(?:ing)?|see you|come (?:by|over|round|in|past|along|to)|coming (?:by|over|round|in|to)|catch up|visit|walk[- ]?through|site visit|call you|ring you|give you a (?:call|ring)|pick (?:you|it|them) up|drop (?:in|by|round|it off)|collect|lunch|dinner|breakfast|coffee|party|opening|open day|workshop|rehearsal|appointment|interview|viewing|starts?|kicks? off)\b/i;
const WILL = /\b(?:we|I)(?:['’]ll| will| shall|['’](?:re|m) going to| (?:are|am) going to)(?: (?:also|then|just|now|still|definitely|certainly))? ((?:send|get|let|check|call|ring|phone|email|come back|share|confirm|finish|deliver|bring|order|book|fix|look|arrange|organi[sz]e|sort|reply|write|pay|post|drop|pass|follow up|find out|update|draft|choose|decide|return|replace|chase)\b[^.!?;]*)/iu;
/** Whether it gives somebody's word. */
export const isPromise = (words: string): boolean => WILL.test(words) && !/\b(?:if|unless|might|maybe)\b/i.test(words);
const SOME_DAY = /\b(?:today|tonight|tomorrow|now|straight away|right away|once|when|until|if|after|before|as soon as|by the (?:end|time)|this (?:week|month|morning|afternoon)|next (?:week|month)|(?:mon|tues|wednes|thurs|fri|satur|sun)day|every|always|each|during|on the day|at the|in (?:the|a|an|\d+|two|three) ?(?:morning|afternoon|week|fortnight|month|day)s?)\b/i;
const DAY = '(mon|tues|wednes|thurs|fri|satur|sun)day';
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATED = new RegExp(`\\b${DAY},? (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH}\\b,?(?: (\\d{4}))?`, 'gi');
const SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const first = (s: string): string => s.trim().split(/\s+/)[0];
const WEEKDAY = /\b((?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day)\b/g;
const DAYLESS = /[\s,]*(?:as soon as (?:I|we) can|as soon as possible|soon|shortly|asap|in due course|when (?:I|we) can)(?=[.!\s]*$)/i;

const SMALL = new Set('the and you your our for with that this them him her his its are was were will can from into out all any but not'.split(' '));
/** Whether a task is what was promised: nearly every word that says what it is, its verb too. Half of them would give a day
 *  that belongs to something else. */
function samePromise(a: string, b: string): boolean {
  const of = (s: string): Set<string> => new Set((s.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !SMALL.has(w)).map(stem));
  const [x, y] = [of(a), of(b)];
  const both = [...x].filter((w) => y.has(w)).length;
  return both > 1 && both >= Math.min(x.size, y.size) * 0.75;
}

/** The letters of the page a few of a sentence's words stand on, when they stand there as they are. */
const within = (page: Page, s: Said, words: string): { from: number; to: number } | null => {
  const i = page.text.slice(s.from, s.to).indexOf(words);
  return i < 0 ? null : { from: s.from + i, to: s.from + i + words.length };
};
/** Where words go at the end of a sentence: before its full stop. */
const endOf = (page: Page, s: Said): number => s.to - (/[.!?…"”')*_]*$/.exec(page.text.slice(s.from, s.to))?.[0].length ?? 0);

function total(page: Page): Asked | null {
  if (page.says.some((s) => TOTAL.test(s.words))) return null;
  const runs: Said[][] = [];
  for (const s of page.says) {
    const last = runs.at(-1)?.at(-1);
    if (s.is === 'words' && sums(s.words).length > 2) runs.push([s]);
    else if (s.is === 'item' || s.is === 'row') {
      if (last && last.is === s.is && last.line < s.line && s.line - last.line < 3) runs.at(-1)!.push(s);
      else runs.push([s]);
    }
  }
  for (const run of runs) {
    // The heading over it, and the line before it, say what they are too.
    const i = page.says.indexOf(run[0]);
    const over = [page.says[i - 1]?.words ?? '', page.says.slice(0, i).findLast((s) => s.is === 'heading')?.words ?? ''].join(' ');
    const all = run.map((s) => sums(s.words));
    const n = all.flat().length;
    if (n < 3 || /\b(?:options?|quotes?|either|choose|choice|which|prices|rates|menu|compare)\b/i.test(over)) continue;
    const clean = !run.some((s) => APART.test(s.words)) && (run.length === 1 || all.every((a) => a.length < 2));
    const lastOne = run.at(-1)!;
    const why = `${n > 9 ? n : ['', '', '', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][n]} amounts, and no total.`;
    const asked: Asked = { key: `total ${run[0].line}`, is: 'total', asks: 'How much is it altogether?', why, at: lastOne };
    if (!clean) return /\b(?:or|option|either|versus|vs|instead)\b/i.test(run.map((s) => s.words).join(' ')) ? null : asked;
    const cents = all.flat().reduce((t, x) => t + Math.round(x * 100), 0);
    const end = page.text.includes('\r\n') ? '\r\n' : '\n';
    const whole = `That is ${money(cents / 100)} altogether.`;
    const next = page.text.indexOf('\n', lastOne.to);
    const at = run.length === 1 && run[0].is === 'words' ? lastOne.to : next < 0 ? page.text.length : page.text[next - 1] === '\r' ? next - 1 : next;
    const words = at === lastOne.to && run.length === 1 ? ` ${whole}` : `${end}${end}${whole}${/^(?:\r?\n[ \t]*(?:\r?\n|$)|$)/.test(page.text.slice(at)) ? '' : end}`;
    const put = { from: at, to: at, words };
    return { ...asked, why: `${why} They come to ${money(cents / 100)}.`, put: { ...put, label: 'Put the total in' } };
  }
  return null;
}

/** "Friday 9 January" when the 9th is a Saturday. */
function clashes(page: Page, today: string): Asked[] {
  return page.says.flatMap((s) => [...s.words.matchAll(DATED)].flatMap((m): Asked[] => {
    const month = SHORT.indexOf(m[3].slice(0, 3).toLowerCase());
    const now = Number(today.slice(0, 4));
    const said = DAY_NAMES.findIndex((d) => d.toLowerCase() === `${m[1]}day`.toLowerCase());
    const on = (y: number) => new Date(y, month, Number(m[2]));
    // With no year on it, it is wrong only when it is wrong for the last one, this one and the next.
    if ((m[4] ? [Number(m[4])] : [now - 1, now, now + 1]).some((y) => on(y).getDay() === said) || on(now).getMonth() !== month) return [];
    const near = m[4] ? Number(m[4]) : [now, now + 1].toSorted((a, b) => Math.abs(+on(a) - +dateOf(today)) - Math.abs(+on(b) - +dateOf(today)))[0];
    const day = DAY_NAMES[on(near).getDay()];
    const at = within(page, s, m[0]);
    const words = m[0].replace(new RegExp(`^${m[1]}day`, 'i'), day);
    return [{ key: `clash ${s.line} ${m[0]}`, is: 'clash', asks: `Is that the ${DAY_NAMES[said]}, or the ${m[2]}?`, why: `${m[2]} ${m[3]}${m[4] ? ` ${m[4]}` : ''} is a ${day}.`, at: s, ...(at && { put: { ...at, words, label: `Make it ${day}` } }) }];
  }));
}

/** Every question the page leaves, the ones that would cost the reader most first. */
export function asksOf(page: Page, know: Knows): Asked[] {
  const { today, me, reader, people, jobs, letter } = know;
  const out: Asked[] = [...clashes(page, today)];
  const sum = total(page);
  if (sum) out.push(sum);
  const own = page.says.filter(spoken);
  // A name by itself signs the page, or heads a list: it tells nobody anything of them.
  const lone = (s: Said): boolean => !/\p{Ll}/u.test(s.words.replace(/\p{Lu}[\p{L}'’-]*/gu, ''));
  const named = (p: string): string => p.toLowerCase();
  let time = false;
  for (const s of own) {
    const near = page.says.filter((x) => x.para === s.para).map((x) => x.words).join(' ');
    // Promised, and no day to hold it to.
    const will = WILL.exec(s.words);
    if (will && !/\?$/.test(s.words) && !SOME_DAY.test(s.words.replace(DAYLESS, '')) && !daysSaid(s.words, today).length && !/\b(?:if|unless|might|maybe|never|not)\b/i.test(s.words) && !/^(?:look forward|get (?:better|there)|let you (?:get|go|decide))/i.test(will[1])) {
      const does = will[1].replace(DAYLESS, '').replace(/\s+(?:and|but|so|then)\s+(?:we|I|you|it|they)\b.*$/i, '').replace(/[,\s]+$/, '');
      const held = jobs.filter((j) => j.due >= today && samePromise(j.words, does)).toSorted((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.words < b.words ? -1 : 1))[0];
      const theirs = does.replace(/\byou\b/giu, 'us').replace(/\byour\b/giu, 'our').replace(/\b(?:my|our)(?= )(?! (?:us|our)\b)/giu, (w) => (/^my$/i.test(w) ? 'your' : w));
      const short = theirs.split(/\s+/).length <= 9;
      const end = endOf(page, s);
      // The day stands in for "as soon as we can".
      const from = end - (DAYLESS.exec(page.text.slice(s.from, end))?.[0].length ?? 0);
      out.push({
        key: `promise ${s.line} ${does}`, is: 'promise', asks: short ? `When will you ${theirs}?` : 'When will that be?', why: held ? `It says you will, and not when. Your task for it is due ${longDay(held.due, today)}.` : 'It says you will, and not when.', at: s,
        ...(held && { put: { from, to: end, words: ` by ${longDay(held.due, today)}`, label: 'Put the day in' } }),
      });
      continue;
    }
    // A day to be somewhere, and no time.
    const days = [...new Set([...daysSaid(s.words, today).filter((d) => d.iso >= today).map((d) => DAY_NAMES[dateOf(d.iso).getDay()]), ...[...s.words.matchAll(WEEKDAY)].map((m) => m[1])])];
    if (!time && days.length === 1 && MEETS.test(s.words) && !CLOCK.test(near) && !/\b(?:by|before|until|since|last|every|week of|end of|or|was|were|met|came|went)\b/i.test(s.words) && !/\?\s*$/.test(s.words) && !page.says.some((x) => x.words.includes(days[0]) && CLOCK.test(x.words))) {
      time = true;
      out.push({ key: `time ${s.line}`, is: 'time', asks: `What time on ${days[0]}?`, why: 'There is a day, and no time.', at: s });
    }
    // A date so far off that its year isn't plain.
    for (const d of daysSaid(s.words, today)) {
      if (/\d{4}/.test(d.words) || !/[a-z]{3}/i.test(d.words) || !/\d/.test(d.words)) continue;
      const far = daysApart(today, d.iso);
      if (Math.abs(far) < 150 || new RegExp(`${d.iso.slice(0, 4)}|${today.slice(0, 4)}`).test(near)) continue;
      const at = within(page, s, d.words);
      out.push({ key: `year ${s.line} ${d.words}`, is: 'year', asks: `Which year is ${d.words}?`, why: `It could be taken as last ${d.words.match(/[a-z]{3,}/gi)?.at(-1) ?? 'year'} or the next.`, at: s, ...(at && far > 0 && /\b(?:will|by|due|until|starts?|opens?|next|booked|planned)\b/i.test(s.words) && { put: { from: at.to, to: at.to, words: ` ${d.iso.slice(0, 4)}`, label: 'Put the year in' } }) });
    }
    // A page is read on another day than it was written; a letter is read the day it comes.
    if (!letter) {
      const m = /\b(tomorrow|tonight|yesterday|later today|this (?:mon|tues|wednes|thurs|fri|satur|sun)day|next (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i.exec(s.words);
      const said = m && /^(?:to|yes)/i.test(m[1]) ? { tomorrow: 1, tonight: 0, yesterday: -1 }[m[1].toLowerCase()] : undefined;
      if (m && !/\(\w+ \d{1,2} \w+/.test(s.words.slice(m.index + m[0].length, m.index + m[0].length + 30))) {
        const at = within(page, s, m[0]);
        const iso = said === undefined ? null : new Date(dateOf(today).getFullYear(), dateOf(today).getMonth(), dateOf(today).getDate() + said);
        const day = iso && longDay(`${iso.getFullYear()}-${String(iso.getMonth() + 1).padStart(2, '0')}-${String(iso.getDate()).padStart(2, '0')}`, today);
        out.push({ key: `day ${s.line} ${m[0]}`, is: 'day', asks: `Which day is “${m[0].toLowerCase()}”?`, why: 'It means another day by the time it is read.', at: s, ...(at && day && { put: { from: at.to, to: at.to, words: ` (${day})`, label: 'Put the day in' } }) });
      }
    }
  }
  // Somebody named to a reader who may not know them, when the notes know what they are.
  const whole = page.says.map((s) => s.words).join('\n');
  for (const p of people) {
    if (!p.is || !p.name.includes(' ') && p.name.length < 3 || [me, reader].some((x) => x && (named(x) === named(p.name) || named(first(x)) === named(first(p.name))))) continue;
    const say = [p.name, first(p.name)].find((n) => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(whole));
    if (!say || (say !== p.name && people.filter((x) => named(first(x.name)) === named(say)).length > 1)) continue;
    const at = own.find((s) => !lone(s) && new RegExp(`(?<![\\p{L}\\p{N}])${say.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(s.words));
    // Told already: "Tom, our electrician", "the electrician, Tom Bell", or the word itself anywhere near.
    const is = rootsOf(p.is);
    if (!at || (is.length && page.says.some((s) => Math.abs(s.para - at.para) < 2 && rootsOf(s.words).filter((r) => is.includes(r)).length >= Math.ceil(is.length / 2)))) continue;
    const words = page.text.slice(at.from, at.to);
    const spot = new RegExp(`(?<![\\p{L}\\p{N}])${say.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!['’]s?\\b)(?![\\p{L}\\p{N}\\]|])`, 'u').exec(words);
    const end = spot && at.from + spot.index + say.length;
    const next = spot ? words.slice(spot.index + say.length) : '';
    if (/^,? (?:who|our|the|from|at|a|an)\b|^ \(/.test(next)) continue;
    out.push({ key: `who ${p.name}`, is: 'who', asks: `Who is ${say}?`, why: `Your notes say ${say === p.name ? first(say) : say} is ${p.is}.`, at, ...(end && { put: { from: end, to: end, words: `, ${p.is}${/^[.,;:!?)]|^$/.test(next.trimStart()) ? '' : ','}`, label: `Say “${p.is}”` } }) });
  }
  // "We", and nobody the page could be from.
  if (!letter) {
    const at = own.find((s) => /\bwe(?:['’](?:re|ve|ll|d))?\b/i.test(s.words));
    const signed = me && new RegExp(`(?<![\\p{L}])${first(me).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu').test(whole);
    if (at && !signed && !people.some((p) => whole.includes(p.name)) && !/\b(?:from|by|prepared by|written by|pty|ltd|inc|limited|club|council|committee|company|café|cafe|studio|school|team)\b/i.test(whole)) {
      const end = page.text.trimEnd().length;
      out.push({ key: 'we', is: 'we', asks: 'Who is “we”?', why: 'Nothing on the page says who it is from.', at, ...(me && { put: { from: end, to: end, words: `${page.text.includes('\r\n') ? '\r\n\r\n' : '\n\n'}${me}`, label: 'Put your name under it' } }) });
    }
  }
  const order: Asked['is'][] = ['clash', 'total', 'promise', 'time', 'year', 'day', 'who', 'we'];
  const seen = new Set<string>();
  return out.filter((a) => !seen.has(a.key) && seen.add(a.key)).toSorted((a, b) => order.indexOf(a.is) - order.indexOf(b.is) || a.at.from - b.at.from);
}
