// SPDX-License-Identifier: AGPL-3.0-or-later
// Going away: what falls while somebody is gone, and for each what is best done about it: do it before, give it to
// somebody who is on the same thing, or move it to when they are back. What there is room for before is found by laying it
// into the days that are left without pushing anything else past its day. Nothing is changed here. Pure; the note left for
// the others is `handNote`. Tested in tests/away.test.mjs.

import { layOut, type Room, type Work } from '../ahead';
import { addDays, dateOf, daysApart } from '../hub';

export type Fate = 'before' | 'give' | 'after' | 'leave';
export interface AwayTask {
  key: string;
  words: string;
  project: string | null;
  projectName: string | null;
  /** The note it is written in. */
  title: string;
  /** Whoever has it; '' is the person going. */
  who: string;
  due: string | null;
  planned?: string | null;
  /** It has a time of its own. */
  time?: string | null;
}
export interface AwayItem {
  key: string;
  /** Why it is here: it is due then, it was planned for then, or then is the last chance to start it. */
  why: 'due' | 'planned' | 'start';
  fate: Fate;
  /** The day it goes to: before they leave, or once they are back. Null: there is no room before. */
  before: string | null;
  after: string;
  /** Who could have it: whoever is on the same project, the one with the least on first. */
  to: string[];
}
export interface AwayPlan {
  /** Days gone, and the first day back at it. */
  days: number;
  back: string;
  mine: AwayItem[];
  /** Due while they are gone, and already planned for a day before. */
  ready: string[];
  /** What others have that is due while they are gone. */
  theirs: string[];
}
const MOST = 40;
/** How many a day are put on the first days back. */
const EACH = 3;

export function planAway({ from, to, tasks, work, rooms, startBy, holds, off }: {
  from: string;
  to: string;
  tasks: readonly AwayTask[];
  /** The work ahead and the room there is for it, as if nobody was going anywhere. */
  work: readonly Work[];
  rooms: readonly Room[];
  startBy: ReadonlyMap<string, string>;
  holds: ReadonlyMap<string, number>;
  /** Not a day worked: a weekend, a holiday. */
  off(iso: string): boolean;
}): AwayPlan {
  const inIt = (iso: string | null | undefined): boolean => !!iso && iso >= from && iso <= to;
  const nextDay = (iso: string): string => { let d = iso; for (let i = 0; i < 14 && off(d); i++) d = addDays(d, 1); return d; };
  const back = nextDay(addDays(to, 1));
  const isReady = (t: AwayTask): boolean => !!t.planned && t.planned < from && t.planned >= (rooms[0]?.iso ?? from) && inIt(t.due);
  const own = tasks.filter((t) => !t.who && !isReady(t));
  const falls = own.flatMap((t): { t: AwayTask; why: AwayItem['why'] }[] => {
    if (inIt(t.due)) return [{ t, why: 'due' }];
    if (inIt(t.planned)) return [{ t, why: 'planned' }];
    const s = startBy.get(t.key);
    // Due soon after, and the only time to do it is while they are gone.
    return t.due && t.due > to && inIt(s) && t.due <= addDays(back, 4) ? [{ t, why: 'start' }] : [];
  }).sort((a, b) => (holds.get(b.t.key) ?? 0) - (holds.get(a.t.key) ?? 0) || (a.t.due ?? '9').localeCompare(b.t.due ?? '9')).slice(0, MOST);

  // The days that are left, and what has them already.
  const left = rooms.filter((r) => r.iso < from);
  const eve = addDays(from, -1);
  const known = new Map(work.map((w) => [w.key, w]));
  const mine = new Set(falls.map((f) => f.t.key));
  let have: Work[] = work.filter((w) => !mine.has(w.key) && w.due && w.due < from);
  const missing = (of: readonly Work[]) => { const l = layOut(of, left); return { l, n: l.misses.length + l.over.length }; };
  let was = left.length ? missing(have).n : 0;
  const before = new Map<string, string>();
  for (const { t } of falls) {
    if (t.time || !left.length) continue;
    const w = { ...(known.get(t.key) ?? { key: t.key, words: t.words, min: 30 }), due: eve, planned: null, start: null, fixed: false };
    const next = missing([...have, w]);
    const day = next.l.lands.get(t.key);
    if (!day || next.n > was) continue;
    before.set(t.key, day);
    have = [...have, w];
    was = next.n;
  }

  const load = new Map<string, number>();
  for (const t of tasks) if (t.who) load.set(t.who, (load.get(t.who) ?? 0) + 1);
  const on = new Map<string, Set<string>>();
  for (const t of tasks) if (t.who && t.project) on.set(t.project, (on.get(t.project) ?? new Set()).add(t.who));
  let n = 0;
  return {
    days: daysApart(from, to) + 1,
    back,
    mine: falls.map(({ t, why }) => {
      const to = [...(t.project ? on.get(t.project) ?? [] : [])].sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0) || a.localeCompare(b)).slice(0, 5);
      const day = before.get(t.key) ?? null;
      // One others wait for, or with a time of its own, can't stand until they are back.
      const fate: Fate = day ? 'before' : to.length && (t.time || (holds.get(t.key) ?? 0) > 0) ? 'give' : t.time ? 'leave' : 'after';
      const after = nextDay(addDays(back, Math.floor((fate === 'after' ? n++ : n) / EACH)));
      return { key: t.key, why, fate, before: day, after: t.due && t.due > after ? t.due : after, to };
    }),
    ready: tasks.filter((t) => !t.who && isReady(t)).map((t) => t.key),
    theirs: tasks.filter((t) => t.who && inIt(t.due)).sort((a, b) => a.due!.localeCompare(b.due!)).map((t) => t.key),
  };
}

const long = (iso: string): string => dateOf(iso).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const short = (iso: string): string => dateOf(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' });
/** "12 to 19 January", "28 December to 4 January" */
export function spanWords(from: string, to: string): string {
  return from === to ? short(from) : from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} to ${short(to)}` : `${short(from)} to ${short(to)}`;
}

/** The note left for the others: who has what, what is coming in, and what waits. No tick boxes: they stay where they are. */
export function handNote({ from, to, what, plan, tasks, fate, dates, meetings }: {
  from: string;
  to: string;
  what?: string;
  plan: AwayPlan;
  tasks: ReadonlyMap<string, AwayTask>;
  /** What was settled on for each, and who it goes to. */
  fate(i: AwayItem): { is: Fate; to?: string; day?: string };
  dates: readonly { iso: string; name: string; project: string }[];
  meetings: readonly { iso: string; name: string }[];
}): { title: string; text: string } {
  const title = `Away ${spanWords(from, to)}`;
  const from_ = (t: AwayTask) => (t.projectName ? ` ([[${t.projectName}]])` : ` ([[${t.title}]])`);
  const settled = plan.mine.map((i) => ({ i, t: tasks.get(i.key)!, f: fate(i) })).filter((x) => x.t);
  const part = (head: string, lines: string[]) => (lines.length ? [`## ${head}`, '', ...lines.map((l) => `- ${l}`), ''] : []);
  const given = new Map<string, string[]>();
  for (const { t, f } of settled) if (f.is === 'give' && f.to) given.set(f.to, [...(given.get(f.to) ?? []), `${t.words}${t.due ? `, due ${long(t.due)}` : ''}${from_(t)}`]);
  const theirs = plan.theirs.flatMap((k) => tasks.get(k) ?? []);
  const text = [
    '---', 'type: away', `from: ${from}`, `to: ${to}`, '---', '',
    `# ${title}`, '',
    `${what ? `${what}. ` : ''}Back on ${long(plan.back)}.`, '',
    ...[...given].flatMap(([who, lines]) => part(`${who} has`, lines)),
    ...part('Coming in while I am gone', theirs.map((t) => `${t.words}, from ${t.who} on ${long(t.due!)}${from_(t)}`)),
    ...part('Dates in it', dates.map((d) => `${long(d.iso)}: ${d.name} ([[${d.project}]])`)),
    ...part('Meetings I will miss', meetings.map((m) => `${long(m.iso)}: ${m.name}`)),
    ...part('Done before I go', [...plan.ready.flatMap((k) => tasks.get(k) ?? []), ...settled.filter((x) => x.f.is === 'before').map((x) => x.t)].map((t) => `${t.words}${from_(t)}`)),
    ...part('Waits until I am back', settled.filter((x) => x.f.is === 'after').map(({ t, f }) => `${t.words}${f.day ? `, now for ${long(f.day)}` : ''}${from_(t)}`)),
    ...part('Nobody has these yet', settled.filter((x) => x.f.is === 'leave').map(({ t }) => `${t.words}${t.due ? `, on ${long(t.due)}` : ''}${from_(t)}`)),
  ].join('\n').trimEnd() + '\n';
  return { title, text };
}
