// SPDX-License-Identifier: AGPL-3.0-or-later
// What the notes know of somebody you are about to write to: how they like things, when they are away, the days they
// work and the time where they are; and when it would be good to send it instead. Pure.

import { addDays, dateOf, DAY_NAMES, daysApart, longDay } from '../hub';
import { namedIn } from '../named';
import { firstName } from '../letters';
import type { SeenNote } from '../noticed/types';
import { joinNames } from '../words';
import { awayEvent, awayIn, worksIn, type Away, type Whose } from './away';
import { keptLikes, likesIn, sameLike } from './likes';
import { momentThere, there, zoneOf } from './zones';

/** The line it was read out of. */
export interface TheirLine {
  words: string;
  path: string;
  line: number;
  title: string;
}
export interface TheirLike extends TheirLine {
  /** It is on their own page already. */
  kept?: true;
}
export interface Theirs {
  who: string;
  /** Their own note. */
  page: string | null;
  likes: TheirLike[];
  away: (Away & { at: TheirLine | null }) | null;
  works: { days: number[]; at: TheirLine } | null;
  zone: string | null;
}
/** A day in the calendar, whole or not. */
export interface CalendarDay {
  title: string;
  from: string;
  /** The last day of it. */
  to: string;
}
export type Read = Pick<SeenNote, 'path' | 'title' | 'text' | 'props' | 'is' | 'day' | 'changed' | 'people' | 'sent'>;
export interface Told {
  today: string;
  me: string | null;
  known: readonly string[];
  calendar?: readonly CalendarDay[];
  /** The day a line of a note was first there, when its earlier copies say. */
  since?(path: string, line: number): string | null;
}

const lines = (n: Read): string[] => n.text.split(/\r?\n/);
/** Where a note's details end. */
const under = (text: string): number => (/^---\r?\n[\s\S]*?\n---(?:\r?\n|$)/.exec(text)?.[0].match(/\n/g)?.length ?? 0);
const isBack = (line: string, first: string): boolean => new RegExp(`(?<![\\p{L}])${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: is|[’']s) (?:now )?back(?! (?:on|in|by|from|at|next|after|to|until)\\b)`, 'u').test(line);

export function theirsOf(notes: readonly Read[], who: string, t: Told): Theirs {
  const first = firstName(who);
  const page = notes.find((n) => n.is === 'person' && n.title.toLowerCase() === who.toLowerCase());
  const known = t.known.includes(who) ? t.known : [...t.known, who];
  const likes: TheirLike[] = [];
  const aways: { away: Away; at: TheirLine | null; said: string }[] = [];
  const works: { days: number[]; at: TheirLine; own: boolean; said: string }[] = [];
  let backBy = '';
  // A line under that heading that is about leave is said as that.
  if (page) for (const k of keptLikes(page.text)) if (!awayIn(k.words, { page: who, known, me: t.me, day: page.day }).length) likes.push({ words: k.words, path: page.path, line: k.line, title: page.title, kept: true });
  for (const n of notes) {
    const own = n === page;
    const by = n.is === 'letter' && !n.sent && n.people.length === 1 && namedIn(n.people[0], known, t.me)[0] === who ? who : undefined;
    if (!own && !by && !n.text.includes(first)) continue;
    const from = under(n.text);
    let fence = false;
    lines(n).forEach((raw, line) => {
      if (line < from) return;
      if (/^\s*(?:```|~~~)/.test(raw)) fence = !fence;
      if (fence || !raw.trim() || (!own && !by && !raw.includes(first)) || /^\s*[-*+]?\s*\[[xX-]\]/.test(raw)) return;
      const at: TheirLine = { words: raw.trim(), path: n.path, line, title: n.title };
      const whose: Whose = { known, me: t.me, day: n.day, ...(own && { page: who }), ...(by && { by }) };
      const said = likesIn(raw, whose);
      if (said?.who === who && !likes.some((l) => sameLike(l.words, said.words, who))) likes.push({ ...at, words: said.words, ...(own && { kept: true as const }) });
      if (isBack(raw, first) && n.day > backBy) backBy = n.day;
      const week = worksIn(raw, whose);
      if (week?.who === who) works.push({ days: week.days, at, own, said: n.day });
      const read = (day: string) => awayIn(raw, { ...whose, day }).find((a) => a.who === who)?.away;
      let away = read(n.day);
      if (away) {
        let day = n.day;
        // A note with no day of its own was written some time between being made and last changed. When those two days
        // would make the line mean different days, and no earlier copy says which, it says nothing.
        if (n.changed !== n.day && n.is !== 'letter' && n.is !== 'meeting' && n.is !== 'day') {
          const since = t.since?.(n.path, line) ?? null;
          const late = read(since ?? n.changed);
          if (since) (away = late, day = since);
          else if (late?.to !== away.to) away = undefined;
          else day = n.changed;
        }
        if (away) aways.push({ away, at, said: day });
      }
    });
  }
  for (const c of t.calendar ?? []) if (awayEvent(c.title, { known, me: t.me }) === who) aways.push({ away: { from: c.from, to: c.to }, at: null, said: t.today });
  // The last thing said counts, of what is still ahead; "Tom is back", said later, ends what was said before it.
  const near = aways
    .filter((a) => a.away.to >= t.today && a.away.from <= addDays(t.today, 7) && !(backBy > a.said))
    .toSorted((a, b) => Number(b.away.from <= t.today) - Number(a.away.from <= t.today) || b.said.localeCompare(a.said) || (a.at?.path ?? '').localeCompare(b.at?.path ?? '') || (a.at?.line ?? 0) - (b.at?.line ?? 0))[0];
  const week = works.toSorted((a, b) => Number(b.own) - Number(a.own) || b.said.localeCompare(a.said) || a.at.path.localeCompare(b.at.path) || b.at.line - a.at.line)[0];
  const day = new Map(notes.map((n) => [n.path, n.day]));
  return {
    who, page: page?.path ?? null,
    // What is on their page first, in its order; then what was said last.
    likes: likes.toSorted((a, b) => Number(!!b.kept) - Number(!!a.kept) || (a.kept ? 0 : (day.get(b.path) ?? '').localeCompare(day.get(a.path) ?? '') || a.path.localeCompare(b.path) || a.line - b.line)).slice(0, 12),
    away: near ? { ...near.away, at: near.at } : null,
    works: week ? { days: week.days, at: week.at } : null,
    zone: zoneOf(page?.props),
  };
}

/** "9 am", "2:40 pm". */
export const oclock = (minute: number): string => `${Math.floor(minute / 60) % 12 || 12}${minute % 60 ? `:${String(minute % 60).padStart(2, '0')}` : ''} ${minute < 720 ? 'am' : 'pm'}`;
/** "2 in the morning", "half past nine" is left to people: "9:30 at night". */
function timeSaid(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60 < 5 ? 0 : minute % 60;
  if (!m && (h === 0 || h === 12)) return h ? 'midday' : 'midnight';
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'in the morning' : h < 17 ? 'in the afternoon' : h < 21 ? 'in the evening' : 'at night'}`;
}

/** Hours a message is fair to land in there, and a reminder here. */
const THEIRS = [9 * 60, 17 * 60] as const;
const YOURS = [7 * 60 + 30, 21 * 60] as const;
const HALF = 30 * 60_000;

/** The next moment that is a fair one for them: not while they are away or off, in the hours of a working day there, and
 *  when you are up yourself if any such hour is. */
export function goodMoment(t: Theirs, now: number, mine: string): number {
  const zone = t.zone ?? mine;
  const days = t.works?.days ?? [1, 2, 3, 4, 5];
  const here = there(zone, new Date(now)).iso;
  const start = t.away && t.away.from <= here && t.away.to >= here ? momentThere(zone, addDays(t.away.to, 1), THEIRS[0]).getTime() : Math.ceil(now / HALF) * HALF;
  let second: number | null = null;
  for (let at = start; at < start + 21 * 864e5; at += HALF) {
    const is = there(zone, new Date(at));
    if (!days.includes(is.weekday) || is.minute < THEIRS[0] || is.minute >= THEIRS[1] || (t.away && t.away.from <= is.iso && t.away.to >= is.iso)) continue;
    const you = there(mine, new Date(at)).minute;
    if (you >= YOURS[0] && you <= YOURS[1]) return at;
    second ??= at;
    if (at > second + 4 * 864e5) break;
  }
  return second ?? start;
}

export interface WhenSaid {
  key: 'away' | 'soon' | 'week' | 'time';
  words: string;
  /** The line it stands on, to go and read. */
  from: TheirLine | null;
  /** When it would be better, and the press that keeps it until then. */
  then?: { at: number; label: string };
}

/** "Tuesday 12 January", with its year only when it is far enough off to be wondered about. */
export const dayNear = (iso: string, today: string): string => (Math.abs(daysApart(today, iso)) < 180 ? longDay(iso, iso) : longDay(iso, today));

/** The moment as a press says it: "at 6 pm", "tomorrow at 9 am", "on Tuesday 12 January at 9 am". */
export function whenSaid(at: number, now: number, mine: string): string {
  const [then, today] = [there(mine, new Date(at)), there(mine, new Date(now))];
  const time = `at ${oclock(then.minute)}`;
  return then.iso === today.iso ? time : then.iso === addDays(today.iso, 1) ? `tomorrow ${time}` : `on ${dayNear(then.iso, today.iso)} ${time}`;
}

/** What to know about when, before writing to them: two lines at most, and one press between them. */
export function whenOf(t: Theirs, now: number, mine = Intl.DateTimeFormat().resolvedOptions().timeZone): WhenSaid[] {
  const first = firstName(t.who);
  const zone = t.zone ?? mine;
  const here = there(zone, new Date(now));
  const out: WhenSaid[] = [];
  const say = (iso: string) => dayNear(iso, here.iso);
  const a = t.away;
  let wait = false;
  if (a && a.from <= here.iso && a.to >= here.iso) {
    out.push({ key: 'away', from: a.at, words: a.month ? `${first} is away until ${a.month}.` : a.back ? `${first} is away until ${say(a.back)}.` : a.to === here.iso ? `${first} is away today.` : `${first} is away to ${say(a.to)}.` });
    wait = true;
  } else {
    if (t.works && !t.works.days.includes(here.weekday)) {
      let next = addDays(here.iso, 1);
      while (!t.works.days.includes(dateOf(next).getDay()) || (a && a.from <= next && a.to >= next)) next = addDays(next, 1);
      out.push({ key: 'week', from: t.works.at, words: `${first} works ${daysSaid(t.works.days)}, so is next in on ${say(next)}.` });
      wait = true;
    }
    if (a && a.from > here.iso) out.push({ key: 'soon', from: a.at, words: a.from === a.to ? `${first} is away on ${say(a.from)}.` : `${first} is away from ${say(a.from)} to ${say(a.to)}.` });
  }
  const you = there(mine, new Date(now));
  if (out.length < 2 && (you.iso !== here.iso || you.minute !== here.minute)) {
    out.push({ key: 'time', from: null, words: `It is ${timeSaid(here.minute)}${here.iso !== you.iso ? ` on ${DAY_NAMES[here.weekday]}` : ''} where ${first} is.` });
    wait ||= here.minute < 7 * 60 || here.minute >= 20 * 60;
  }
  if (wait) {
    const at = goodMoment(t, now, mine);
    const on = there(mine, new Date(at)).iso;
    out[0] = { ...out[0], then: { at, label: a?.back === on || out[0].words.includes(`next in on ${say(on)}`) ? 'Remind me then' : `Remind me ${whenSaid(at, now, mine)}` } };
  }
  return out;
}

/** "Tuesdays to Thursdays", "Mondays and Fridays". */
export function daysSaid(days: readonly number[]): string {
  const week = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d));
  const names = week.map((d) => `${DAY_NAMES[d]}s`);
  const order = [1, 2, 3, 4, 5, 6, 0];
  const run = week.length > 2 && week.every((d, i) => !i || order.indexOf(d) === order.indexOf(week[i - 1]) + 1);
  return run ? `${names[0]} to ${names.at(-1)}` : joinNames(names);
}
