// What a pencilled plan does: when it finishes, what is left to spend, whose days fill up (in every project, not only this
// one), what ends too late, which key dates can't be met, and what falls on a day off. Pure: the page only draws it.

import { isShelved } from './today-count';
import { holidayOn, isDayOff, isWeekend } from './holidays';
import type { Project } from './project-file';
import { projectActions } from './project-hub';
import { sectionText } from './layouts';
import { isFinished } from './finished';
import { readLength, readTaskPlan } from './task-plan';
import { readDay } from './timeline';
import { said, type Thing, type TrialPlan } from './trial';
import { leftOf, spentOf } from './trial-money';

export interface Was<T> { was: T; now: T }

/** Something one person has on, on a run of days. */
export interface Job {
  person: string;
  what: string;
  /** The other project it is in; none for this one. */
  project?: string;
  start: number;
  day: number;
  minutes: number | null;
}
/** One day with too much on it for one person. */
export interface FullDay { person: string; day: number; hours: number; jobs: Job[]; /** Already so in the real plan. */ was: boolean }
export interface Missed { date: Thing; /** What it waits on that now ends after it, or what used to be done by then. */ by: Thing[]; waits: boolean }
export interface OffDay { thing: Thing; day: number; end: 'start' | 'end'; why: string }

export interface Effects {
  /** The last day of the last open task. */
  finish: Was<number | null>;
  due: Was<number | null>;
  money: Was<number> | null;
  /** What the lines come to, where nothing says how much there is to spend. */
  costs: Was<number> | null;
  minutes: Was<number>;
  full: Was<FullDay[]>;
  late: Was<Thing[]>;
  missed: Was<Missed[]>;
  off: Was<OffDay[]>;
}

/** A day is full past this many hours. A task over several days takes each working day whole unless it says how long it
 *  is; one with no length at all is counted as two hours. The page says so under what it finds. */
export const DAY_HOURS = 8;
export const GUESS_HOURS = 2;
const HORIZON = 400;

const open = (t: Thing) => !t.done && t.day !== null;
const last = (of: readonly Thing[]) => of.reduce<number | null>((n, t) => (n === null || t.day! > n ? t.day : n), null);
const finishOf = (plan: TrialPlan) => last(plan.things.filter((t) => t.kind === 'task' && open(t)));
const dueOf = (plan: TrialPlan) => plan.things.find((t) => t.kind === 'due')?.day ?? null;

const lateOf = (plan: TrialPlan) => {
  const due = dueOf(plan);
  return plan.things.filter((t) => t.kind === 'task' && open(t) && (t.day! < plan.today || (due !== null && t.day! > due)));
};

function missedOf(plan: TrialPlan, ink: TrialPlan): Missed[] {
  const by = new Map(plan.things.map((t) => [t.key, t]));
  const was = new Map(ink.things.map((t) => [t.key, t]));
  return plan.things.flatMap((date): Missed[] => {
    if (date.kind !== 'date' || !open(date)) return [];
    const waits = date.after.map((k) => by.get(k)).filter((t): t is Thing => !!t && open(t) && t.day! > date.day!);
    if (waits.length) return [{ date, by: waits, waits: true }];
    // Nothing says what the date needs, so only what the real plan has finished by then, and the pencil doesn't, is told.
    const before = was.get(date.key);
    if (!before || before.day === null) return [];
    const slipped = plan.things.filter((t) => t.kind === 'task' && open(t) && t.day! > date.day! && (was.get(t.key)?.day ?? Infinity) <= before.day!);
    return slipped.length ? [{ date, by: slipped, waits: false }] : [];
  });
}

const offWhy = (day: number) => holidayOn(day) ?? (isWeekend(day) ? 'a weekend' : '');
const offOf = (plan: TrialPlan): OffDay[] =>
  plan.things.flatMap((thing) => {
    if (thing.kind !== 'task' || !open(thing)) return [];
    const ends = thing.start === null ? [{ day: thing.day!, end: 'end' as const }] : [{ day: thing.start, end: 'start' as const }, { day: thing.day!, end: 'end' as const }];
    return ends.filter((e) => isDayOff(e.day)).map((e) => ({ thing, ...e, why: offWhy(e.day) }));
  });

/** What the other projects have on, for people this one has on too. */
export function jobsElsewhere(projects: readonly { path: string; project: Project }[], path: string, me: string, today: number): Job[] {
  return projects.flatMap(({ path: at, project: p }) => {
    if (at === path || isFinished(p.status) || isShelved(p.status)) return [];
    return projectActions(p, me || p.owner || '', today).flatMap((a): Job[] => {
      if (a.done || a.due === undefined || a.due < today || !a.person) return [];
      const line = a.ref.kind === 'next' ? `${p.next[a.ref.index].what} ${p.next[a.ref.index].tail?.text ?? ''}` : a.ref.kind === 'run' ? (sectionText(p, a.ref.section).split(/\r?\n/)[a.ref.line] ?? '') : '';
      const start = readDay(readTaskPlan(line).start ?? undefined, today);
      return [{ person: said(a.person), what: said(a.what), project: p.name, start: start !== null && start < a.due ? start : a.due, day: a.due, minutes: readLength(line) }];
    });
  });
}

export const jobsOf = (plan: TrialPlan): Job[] => plan.things.filter((t) => t.kind === 'task' && open(t) && t.person).map((t) => ({ person: t.person, what: t.what, start: t.start ?? t.day!, day: t.day!, minutes: t.minutes }));

/** The days a job takes, and the hours of each: its working days, or the one day it is on, whatever day that is. */
function hoursOn(j: Job): { days: number[]; hours: number } {
  const days: number[] = [];
  for (let d = j.start; d <= Math.min(j.day, j.start + HORIZON); d++) if (j.start === j.day || !isDayOff(d)) days.push(d);
  if (!days.length) days.push(j.day);
  return { days, hours: j.minutes !== null ? j.minutes / 60 / days.length : days.length > 1 || j.start < j.day ? DAY_HOURS : GUESS_HOURS };
}

/** A first name alone is the one person here with that first name, if there is only one. */
function whoIs(jobs: readonly Job[]): (name: string) => string {
  const full = new Map<string, Set<string>>();
  for (const { person } of jobs) if (/\s/.test(person)) full.set(person.toLowerCase().split(/\s+/)[0], (full.get(person.toLowerCase().split(/\s+/)[0]) ?? new Set()).add(person));
  return (name) => (/\s/.test(name) ? name : full.get(name.toLowerCase())?.size === 1 ? [...full.get(name.toLowerCase())!][0] : name);
}

export interface PersonDay { hours: number; jobs: Job[] }
/** Every person's days, from today: the hours and what they are made of. */
export function daysOf(jobs: readonly Job[], today: number): Map<string, Map<number, PersonDay>> {
  const is = whoIs(jobs);
  const out = new Map<string, Map<number, PersonDay>>();
  for (const j of jobs) {
    const person = is(j.person);
    const mine = out.get(person) ?? new Map<number, PersonDay>();
    out.set(person, mine);
    const { days, hours } = hoursOn(j);
    for (const d of days) {
      if (d < today) continue;
      const at = mine.get(d) ?? { hours: 0, jobs: [] };
      mine.set(d, { hours: at.hours + hours, jobs: [...at.jobs, j] });
    }
  }
  return out;
}
/** Only days this project has a part in: what is too full without it is no news of this plan. */
const fullOf = (plan: TrialPlan, elsewhere: readonly Job[]): FullDay[] =>
  [...daysOf([...jobsOf(plan), ...elsewhere], plan.today)]
    .flatMap(([person, days]) => [...days].filter(([, d]) => d.hours > DAY_HOURS && d.jobs.length > 1 && d.jobs.some((j) => !j.project)).map(([day, d]) => ({ person, day, ...d, was: false })))
    .sort((a, b) => a.day - b.day || a.person.localeCompare(b.person));

export function effects(ink: TrialPlan, pencil: TrialPlan, elsewhere: readonly Job[]): Effects {
  const both = <T>(of: (plan: TrialPlan) => T): Was<T> => ({ was: of(ink), now: of(pencil) });
  const [left, after] = [ink.money && leftOf(ink.money), pencil.money && leftOf(pencil.money)];
  const full = both((p) => fullOf(p, elsewhere));
  const before = new Set(full.was.map((d) => `${d.person}|${d.day}`));
  return {
    finish: both(finishOf),
    due: both(dueOf),
    money: left !== null && after !== null ? { was: left, now: after } : null,
    costs: ink.money && pencil.money && left === null ? both((p) => spentOf(p.money!) || p.money!.lines.reduce((n, l) => n + (l.plan ?? 0), 0)) : null,
    minutes: both((p) => p.things.reduce((n, t) => n + (t.done ? 0 : (t.minutes ?? 0)), 0)),
    full: { was: full.was, now: full.now.map((d) => ({ ...d, was: before.has(`${d.person}|${d.day}`) })) },
    late: both(lateOf),
    missed: both((p) => missedOf(p, ink)),
    off: both(offOf),
  };
}
