// SPDX-License-Identifier: AGPL-3.0-or-later
// A clock on the agenda: how many minutes each item has, how many are left of the one being talked about, and what each
// really took. It follows the ticks; the rest share what time is left. Pure; tests/meetings-more.test.mjs.

import { sameWhat } from '../meetings';
import { inWords, upper } from '../noticed/say';
import { plainText } from '../plain-text';
import { agendaOf, type MeetingItem } from '../work-meetings';
import { itself } from './stopped';

const MIN = 60_000;
/** How the time went: when it began, since when the one now has been talked about, and what each took (ms). */
export interface Ran {
  began: number;
  since: number;
  done: string[];
  took: Record<string, number>;
}
export interface Slot {
  line: number;
  raw: string;
  key: string;
  words: string;
  done: boolean;
  /** The minutes written after it. */
  own: number | null;
}

const LONG = /\s*[([]?\s*(?:(\d{1,3})\s*(?:min(?:ute)?s?|m)|(half an hour)|(?:(\d)|an?)\s*(?:hours?|hr)(?:\s+and\s+(a half|\d{1,2}))?)\b\.?\s*[)\]]?(?=\s*(?:\^[\w-]+\s*)?$)/i;
/** "Paint (10 min)": the words and the minutes. */
export function minutesIn(said: string): { words: string; minutes: number | null } {
  const m = LONG.exec(said);
  if (!m) return { words: said, minutes: null };
  const n = m[1] ? Number(m[1]) : m[2] ? 30 : Number(m[3] ?? 1) * 60 + (m[4] ? (/half/.test(m[4]) ? 30 : Number(m[4])) : 0);
  const words = said.slice(0, m.index).replace(/[\s,:;–-]+$/, '');
  return n && words ? { words, minutes: n } : { words: said, minutes: null };
}
export const slotKey = (words: string): string => sameWhat(itself(minutesIn(plainText(words)).words));
export const slotsOf = (text: string): Slot[] => agendaOf(text).map((a: MeetingItem) => { const { words, minutes } = minutesIn(plainText(a.text)); return { line: a.line, raw: a.raw, key: sameWhat(itself(words)), words: itself(words), done: a.done, own: minutes }; }).filter((s) => s.key);

/** The time as it stands once the ticks are looked at. The same one back when nothing was ticked since. */
export function follow(ran: Ran | null, slots: readonly Slot[], now: number, start: number): Ran {
  const done = slots.filter((s) => s.done).map((s) => s.key);
  // Opened well into it, nobody can say how long the first one has been going.
  if (!ran) { const began = now - start < 5 * MIN && !done.length ? Math.min(start, now) : now; return { began, since: began, done, took: {} }; }
  const fresh = done.filter((k) => !ran.done.includes(k));
  if (!fresh.length) return done.length === ran.done.length ? ran : { ...ran, done };
  const spent = now - ran.since;
  // Ticked in one go, only the first of them is known to have been talked about.
  return { ...ran, since: now, done, took: spent >= MIN / 2 ? { ...ran.took, [fresh[0]]: (ran.took[fresh[0]] ?? 0) + spent } : ran.took };
}

export interface ClockMark {
  line: number;
  words: string;
  is: 'now' | 'over' | 'later' | 'took' | 'last';
  title?: string;
  /** The minutes to write after it at a press. */
  give?: number;
}
const mins = (n: number): string => (n === 1 ? 'a minute' : `${n} minutes`);
const told = (n: number, one: string): string => `${inWords(n)} ${one}${n === 1 ? '' : 's'}`;
const few = (n: number, one: string) => (n === 1 ? `1 ${one}` : `${n} ${one}s`);

/** The minutes each has: what is written after it, and an even share of what is left for the rest. Null: not known. */
export function minutesFor(slots: readonly Slot[], total: number | null): (number | null)[] {
  const open = slots.filter((s) => s.own === null).length;
  const left = total === null ? null : total - slots.reduce((sum, s) => sum + (s.own ?? 0), 0);
  return slots.map((s) => s.own ?? (left === null ? null : Math.max(0, Math.floor(left / open))));
}

export interface ClockAt {
  now: number;
  /** When it starts, and how many minutes it has, when that is known. */
  start: number;
  total: number | null;
  /** Going on now: between its start and a little after its end, or being recorded. */
  running: boolean;
  /** Still to come, on this day or a later one. */
  ahead: boolean;
  /** On this day. */
  today: boolean;
  /** What the same items took the last time, in minutes. */
  last: ReadonlyMap<string, number>;
}
export function clockOf(slots: readonly Slot[], ran: Ran | null, at: ClockAt): ClockMark[] {
  const out: ClockMark[] = [];
  const round = (ms: number) => Math.max(1, Math.round(ms / MIN));
  const took = (s: Slot, plan: number | null) => {
    const ms = ran?.took[s.key];
    if (!s.done || !ms) return;
    const over = s.own !== null ? round(ms) - s.own : 0;
    out.push({ line: s.line, is: 'took', words: `took ${mins(round(ms))}${over > 0 ? `, ${over} over` : ''}`, title: plan === null || s.own !== null ? undefined : `It had about ${mins(plan)}` });
  };
  if (!at.running) {
    const plan = minutesFor(slots, at.total);
    slots.forEach((s, i) => {
      if (s.done) return took(s, null);
      if (!at.ahead) return;
      const before = at.last.get(s.key);
      if (before && (s.own === null ? before >= 2 : Math.abs(before - s.own) >= 5)) out.push({ line: s.line, is: 'last', words: `took ${mins(before)} last time`, give: before < 5 ? before : Math.ceil(before / 5) * 5 });
      else if (s.own === null && at.today && plan[i] !== null && slots.length > 1) out.push({ line: s.line, is: 'later', words: plan[i] ? `about ${mins(plan[i]!)}` : 'no time left for this', title: share(slots, at.total!) });
    });
    return out;
  }
  // What is left is shared again each time one is done with, and stands still in between.
  const open = slots.filter((s) => !s.done);
  const since = ran?.since ?? at.now;
  const left = at.total === null ? null : Math.max(0, Math.round((at.start + at.total * MIN - since) / MIN));
  const plan = new Map(minutesFor(open, left).map((n, i) => [open[i], n]));
  for (const s of slots) if (s.done) took(s, null);
  open.forEach((s, i) => {
    const has = plan.get(s) ?? null;
    if (i > 0) {
      if (s.own === null && has !== null) out.push({ line: s.line, is: 'later', words: has ? `about ${mins(has)}` : 'no time left for this', title: share(slots, at.total!) });
      return;
    }
    const spent = (at.now - since) / MIN;
    if (!has) {
      if (spent >= 1) out.push({ line: s.line, is: 'now', words: `${mins(Math.floor(spent))} on this` });
      else out.push({ line: s.line, is: 'now', words: 'on this now' });
    } else if (spent < has) out.push({ line: s.line, is: 'now', words: has - spent < 1 ? 'less than a minute left' : `${mins(Math.ceil(has - spent))} left` });
    else {
      const over = Math.floor(spent - has);
      const next = open[1];
      const own = next ? plan.get(next) : null;
      out.push({ line: s.line, is: 'over', words: over < 1 ? 'its time is up' : next && own && over < own ? `${mins(over)} into the next one` : `${mins(over)} over`, title: next ? `“${next.words}” is next${own ? `, with ${own === 1 ? 'a minute' : few(own, 'minute')}` : ''}` : undefined });
    }
  });
  return out.sort((a, b) => a.line - b.line);
}
const share = (slots: readonly Slot[], total: number): string => {
  const own = slots.filter((s) => s.own !== null).length;
  return `${upper(total % 60 ? mins(total) : total === 60 ? 'an hour' : told(total / 60, 'hour'))} for ${own ? 'all of it, and an even share for each with no minutes of its own' : told(slots.length, 'thing')}. Write “(5 min)” after one to give it its own.`;
};

/** A line with minutes after it, in the place of any it had. */
export function giveMinutes(raw: string, n: number): string {
  const mark = /\s\^[\w-]+\s*$/.exec(raw)?.[0] ?? '';
  const bare = raw.slice(0, raw.length - mark.length).trimEnd();
  const m = LONG.exec(bare);
  return `${(m ? bare.slice(0, m.index) : bare).trimEnd()} (${n} min)${mark.trimEnd()}`;
}
/** A line of the agenda as covered: a plain one gets its tick box. */
export const coveredLine = (raw: string): string => (/^\s*(?:[-*+]|\d+[.)])\s+\[.\]/.test(raw) ? raw.replace(/\[.\]/, '[x]') : raw.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)/, '$1[x] '));
