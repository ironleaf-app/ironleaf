// SPDX-License-Identifier: AGPL-3.0-or-later
// When somebody is away, and the days they work, read out of the notes: "on leave until 12 January", "away 4 to 9 Jan",
// "back on Monday", "works Tuesdays to Thursdays". Only a line that is plainly about them, with a plain day, says
// anything; one that could be about somebody else, or about something being sent back, says nothing. Pure.

import { daysSaid } from '../carry/written';
import { dayWordsIn } from '../day-words';
import { readDay, isoDay } from '../days';
import { addDays, dateOf, MONTH_NAMES } from '../hub';
import { namedIn } from '../named';
import { plainLine } from '../line-said';

export interface Away {
  /** The first day they are away; the day it was written when it only says until when. */
  from: string;
  /** The last day they are away. */
  to: string;
  /** The day it says they are back, or are away until: they are there that day. */
  back?: string;
  /** "until March": the month, when that is all it says. */
  month?: string;
}
/** Where a line stands: whose page it is on, and who wrote it. */
export interface Whose {
  /** Whose note the line is on, when it is a person's own; "I" in it is still you. */
  page?: string;
  /** Who wrote it: a letter from them says "I". */
  by?: string;
  known: readonly string[];
  me?: string | null;
  /** The day it was written, or is about. */
  day: string;
}

const GONE = /\b(?:(?:on|taking|having|has|starts?|goes on) (?:(?:\w+ ){0,2}(?:leave|holidays?|vacation|sabbatical|break)|jury duty)|leave|away|overseas|out of (?:the )?office|off work|not (?:in|back|around|available|working)|unavailable|off)\b[,:]?\s*(?:on (?:leave|holidays?)\s*)?/giu;
const BACK = /\b(?:is |are |am |will be |[’']ll be |gets |comes |be )?(?:back|returns|returning)(?: (?:in the office|in|at work|home|from (?:\w+ ){0,2}(?:leave|holidays?|vacation|overseas)))?\s*(?:on )?/giu;
const CALLS_BACK = /\b(?:call|ring|send|sent|give|gave|get|write|reply|hear|bring|take|pay|come|go|phone|email|text|report|put|hand|post|ship|money|deposit|keys?|bond|it|them|that|this|quote|parcel|order|drawings?|plans?)(?:s|ed|ing)?(?: \w+)? $/iu;
const PAST = /\b(?:was|were|had|has been|have been|got) $/iu;
const NOT = /\b(?:not|isn[’']t|won[’']t be|never|no longer|if|unless|before|when|while|maybe|might|may be|could be) $/iu;

interface Day { from: number; to: number; iso: string; last?: string }
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEK = '(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?,? (?:the )?)?';
/** "4 to 9 Jan", "Mon 4 – Fri 9 January 2027", "28 Dec to 9 Jan". */
const RUN = new RegExp(`(?<![\\w/.-])${WEEK}(\\d{1,2})(?:st|nd|rd|th)?(?: (${MONTH}))?\\s*(?:to|until|till|-|–|—|and)\\s*${WEEK}(\\d{1,2}(?:st|nd|rd|th)? ${MONTH}(?: \\d{4})?)(?!\\w)`, 'giu');
/** Every plain day and run of days in a line, by where it stands. */
function daysIn(line: string, day: string): Day[] {
  const runs = [...line.matchAll(RUN)].flatMap((m): Day[] => {
    const end = readDay(m[3], dateOf(day));
    if (!end) return [];
    let first = m[2] ? readDay(`${m[1]} ${m[2]}`, end) : new Date(end.getFullYear(), end.getMonth(), Number(m[1]));
    if (first && first > end) first = m[2] ? new Date(first.getFullYear() - 1, first.getMonth(), first.getDate()) : null;
    return first && end.getTime() - first.getTime() < 366 * 864e5 ? [{ from: m.index, to: m.index + m[0].length, iso: isoDay(first), last: isoDay(end) }] : [];
  });
  const whole = [...runs, ...daysSaid(line, day).filter((d) => !runs.some((r) => d.from < r.to && d.to > r.from)).map((d) => ({ from: d.from, to: d.to, iso: d.iso }))];
  const said = dayWordsIn(line).flatMap((w): Day[] => {
    const m = whole.some((d) => w.from < d.to && w.to > d.from) || w.way === 'back' ? null : w.meant(day);
    return m && !m.about && !m.or ? [{ from: w.day, to: w.to, iso: m.from, ...(m.to !== m.from && { last: m.to }) }] : [];
  });
  return [...whole, ...said].toSorted((a, b) => a.from - b.from);
}
/** Who the words before "is away" are about. */
function about(said: string, w: Whose): string | null {
  // "Tom: annual leave" names him as well as "Tom is on annual leave" does.
  const before = said.replace(/(?:annual|sick|parental|maternity|paternity|long service|unpaid|family|study)\s+$/i, '').replace(/^(\s*\p{Lu}[^:.;!?]{0,40}):\s*$/u, '$1 ');
  const clause = before.split(/[.;:!?()]|,? (?:and|but|so|while|because|as) /).at(-1)!;
  if (/\b(?:if|unless|when|whether|might|may|maybe|could|would|should|hopes?|hoping|wants?|asked|asks)\b/i.test(clause)) return null;
  const named = namedIn(clause, w.known, w.me);
  if (named.length) return named.at(-1)!;
  if (/\b(?:I|we|my|our|I[’']m|we[’']re|I[’']ll|we[’']ll|you|your)\b/.test(clause)) return w.by && !/\b(?:you|your)\b/i.test(clause) ? w.by : null;
  // On their own page a line with nobody named is about them: "On leave until 12 January", "She is back on Monday".
  if (w.page && /^\s*(?:(?:she|he|they|she[’']s|he[’']s|they[’']re|is|are|will|be|now|currently|still|also)\s*)*$/i.test(clause)) return w.page;
  return !clause.trim() && !w.page && w.by ? w.by : null;
}

/** Whoever a line says is away, and when. */
export function awayIn(raw: string, w: Whose): { who: string; away: Away }[] {
  if (!/leave|away|holiday|vacation|sabbatical|overseas|office|back|return|off|available|jury|not in/i.test(raw) || raw.length > 600) return [];
  const line = plainLine(raw);
  const days = daysIn(line, w.day);
  const out: { who: string; away: Away }[] = [];
  const say = (at: number, away: Away): void => {
    const who = about(line.slice(0, at), w);
    if (who && away.to >= away.from && !out.some((o) => o.who === who)) out.push({ who, away });
  };
  for (const m of line.matchAll(GONE)) {
    const before = line.slice(0, m.index);
    const rest = line.slice(m.index + m[0].length);
    const at = m.index + m[0].length;
    if (PAST.test(before) || NOT.test(before) || /\b(?:right|straight|far|throw|give|take|put|get|go|walk|drive|run|minutes?|hours?|blocks?|km|kilometres?) $/i.test(before) || /^off/i.test(m[0]) && !/\b(?:is|are|[’']s|will be) $/i.test(before) && before.trim() && !namedIn(before.slice(-30), w.known).length) continue;
    const lead = /^(?:booked )?(?:from |between |on |for |over )?/i.exec(rest)![0];
    const until = /^(?:(?:up )?(?:until|till|til|through to|through|to)) (?:the )?/i.exec(rest);
    const near = days.filter((d) => d.from >= at);
    if (until) {
      const nth = /^\d{1,2}(?:st|nd|rd|th)\b/i.exec(rest.slice(until[0].length));
      const nthDay = nth && readDay(`the ${nth[0]}`, dateOf(w.day));
      const d = near.find((x) => x.from - at <= until[0].length + 1) ?? (nthDay ? { iso: isoDay(nthDay) } : undefined);
      const month = d ? null : new RegExp(`^(${MONTH})\\b(?! \\d)`, 'iu').exec(rest.slice(until[0].length));
      if (d) say(m.index, { from: w.day, to: addDays(d.iso, -1), back: d.iso });
      else if (month) {
        const n = MONTH_NAMES.findIndex((x) => x.toLowerCase().startsWith(month[1].toLowerCase().slice(0, 3)));
        const at = dateOf(w.day);
        const back = isoDay(new Date(at.getFullYear() + (n <= at.getMonth() ? 1 : 0), n, 1));
        say(m.index, { from: w.day, to: addDays(back, -1), back, month: MONTH_NAMES[n] });
      }
      continue;
    }
    const [a, b] = near;
    if (!a || a.from - at > lead.length + 6) continue;
    // "From Monday to Wednesday", "Thursday and Friday".
    const joined = !a.last && b && /^\s*(?:to|until|till|-|–|—|and)\s*(?:the )?$/i.test(line.slice(a.to, b.from)) && b.iso > a.iso;
    if (joined) say(m.index, { from: a.iso, to: b.iso });
    // "Away from Monday" has no end, so it says nothing about when to write.
    else if (a.last || !/^from /i.test(lead)) say(m.index, { from: a.iso, to: a.last ?? a.iso });
  }
  if (!out.length)
    for (const m of line.matchAll(BACK)) {
      const before = line.slice(0, m.index);
      const d = days.find((x) => x.from >= m.index + m[0].length && x.from - m.index - m[0].length <= 4);
      if (!d || !m[0].trim() || PAST.test(before) || NOT.test(before) || CALLS_BACK.test(before) || d.iso <= w.day) continue;
      say(m.index, { from: w.day, to: addDays(d.iso, -1), back: d.iso });
    }
  return out;
}

const DAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?s?';
const LIST = `${DAY}(?:\\s*(?:to|-|–|through|,|,?\\s*and|&|/)\\s*${DAY})*`;
const WORKS = new RegExp(`\\b(?:(?:only )?works?(?: only)?|working days?(?: are)?|(?:is |are )?(?:only )?in(?: the office)?|office days?(?: are)?|part[- ]time)\\s*:?\\s*(?:on )?(${LIST})(?![\\w])`, 'iu');
const NEVER = new RegExp(`\\b(?:does(?:n[’']t| not) work|never works?|not in|never in|(?:has|takes|is) (?:every )?|off|no)\\s*(?:on )?(${LIST})\\s*(off)?(?![\\w])`, 'iu');
const nth = (w: string): number => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(w.toLowerCase().slice(0, 3));
function daysOf(list: string): number[] {
  const out = new Set<number>();
  const parts = [...list.matchAll(new RegExp(DAY, 'giu'))];
  parts.forEach((m, i) => {
    const d = nth(m[0]);
    const next = parts[i + 1];
    out.add(d);
    if (next && /^\s*(?:to|-|–|through)\s*$/i.test(list.slice(m.index + m[0].length, next.index))) for (let n = d; n !== nth(next[0]); n = (n + 1) % 7) out.add(n);
  });
  return [...out].sort();
}
/** Several weekdays, or one said as a habit ("Tuesdays"): one on its own is a day, not a week. */
const habit = (list: string): boolean => (list.match(new RegExp(DAY, 'giu'))?.length ?? 0) > 1 || /days\b/i.test(list);

/** The days somebody works, by a line about them: 0 is Sunday. */
export function worksIn(raw: string, w: Whose): { who: string; days: number[] } | null {
  if (!/mon|tue|wed|thu|fri|sat|sun/i.test(raw) || raw.length > 400) return null;
  const line = plainLine(raw);
  const works = WORKS.exec(line);
  const yes = works && !/(?:n[’']t|not|never)\s*$/i.test(line.slice(0, works.index)) ? works : null;
  const no = yes ? null : NEVER.exec(line);
  const m = yes ?? no;
  if (!m || !habit(m[1]) || (no && /^(?:has|takes|is)/i.test(no[0]) && !no[2])) return null;
  const who = about(line.slice(0, m.index), w);
  if (!who) return null;
  const days = daysOf(m[1]);
  const week = no ? [1, 2, 3, 4, 5].filter((d) => !days.includes(d)) : days;
  return week.length && week.length < 7 ? { who, days: week } : null;
}

/** A day in the calendar that is somebody's time off, by its name: "Tom on leave", "Mia away", "Annual leave (Tom)". */
export function awayEvent(title: string, w: Pick<Whose, 'known' | 'me'>): string | null {
  if (!/\b(?:leave|away|holidays?|vacation|out of (?:the )?office|ooo|off|overseas|day off|sabbatical)\b/i.test(title) || /\b(?:public|school|bank) holidays?\b|\bkick[- ]?off\b|\bhand[- ]?off\b|\bsign[- ]?off\b|\boff[- ]?site\b|\bplan\b/i.test(title)) return null;
  const who = namedIn(title, w.known, w.me);
  return who.length === 1 ? who[0] : null;
}
