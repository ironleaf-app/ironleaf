// Sums Health's figures draw (desk/sheets/packs/health): a day beside what you are after, food by the day, sessions by
// the week, a lift over time. Pure. What isn't written down is left out, never counted as nought.

import { addDays, entryOn, foodOn, oneRepMax, sessionsInWeek, volumeByMuscle, weekStart, type HealthDb } from './health';
import { daysKept } from './pack-sums';

export interface Aim {
  id: 'kcal' | 'protein' | 'water' | 'sleep';
  /** What the day came to, or null when nothing is written down for it. */
  n: number | null;
  /** What you are after, when you have said. */
  of: number | null;
  unit: string;
}

/** A day beside what you are after: what was eaten, the water, and the night before it. */
export function dayAims(db: HealthDb, day: string): Aim[] {
  const food = foodOn(db, day);
  const water = db.measures.find((m) => m.id === 'water' && !m.archived);
  const sleep = db.measures.find((m) => m.id === 'sleep' && !m.archived);
  return [
    { id: 'kcal', n: food.meals.length ? food.kcal : null, of: db.targets.kcal ?? null, unit: 'kcal' },
    { id: 'protein', n: food.meals.length ? food.protein : null, of: db.targets.protein ?? null, unit: 'g' },
    ...(water ? [{ id: 'water' as const, n: entryOn(db, 'water', day)?.n ?? null, of: water.daily ?? water.target ?? null, unit: water.unit ?? '' }] : []),
    ...(sleep ? [{ id: 'sleep' as const, n: entryOn(db, 'sleep', day)?.n ?? null, of: db.targets.sleep ?? sleep.target ?? null, unit: 'h' }] : []),
  ];
}
/** How far a day has got towards what you are after, 0 to 1. Null with no aim. */
export const partOfAim = (a: Aim): number | null => (a.of ? Math.min(1, (a.n ?? 0) / a.of) : null);

/** One figure for each of the last `days` days, today last. Null: nothing was written down. */
export const aimByDay = (db: HealthDb, id: Aim['id'], today: string, days: number): { day: string; n: number | null }[] =>
  Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i - days + 1);
    return { day, n: dayAims(db, day).find((a) => a.id === id)?.n ?? null };
  });

/** What the days with a figure came to on average, and how many of them reached the aim. */
export function daysSum(of: readonly { n: number | null }[], aim: number | null): { days: number; average: number; reached: number } {
  const known = of.map((d) => d.n).filter((n): n is number => n !== null);
  return { days: known.length, average: known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0, reached: aim ? known.filter((n) => n >= aim).length : 0 };
}

/** Where a day falls in its week, Monday 0. */
export const weekdayAt = (day: string): number => (new Date(`${day}T12:00`).getDay() + 6) % 7;
/** What each day of the week comes to on average, Monday first. Nothing until there are two of every one of them. */
export function byWeekday(of: readonly { day: string; n: number | null }[]): number[] {
  const all = Array.from({ length: 7 }, (): number[] => []);
  for (const d of of) if (d.n !== null) all[weekdayAt(d.day)].push(d.n);
  return all.every((x) => x.length > 1) ? all.map((x) => x.reduce((a, b) => a + b, 0) / x.length) : [];
}

/** Each day of the last `weeks` for something answered yes or no: done, not done, or nothing said. */
export function answeredDays(db: HealthDb, measure: string, today: string, weeks: number): { iso: string; is: 'yes' | 'no' | 'none' | 'before' }[] {
  const said = new Map(db.entries.filter((e) => e.measure === measure && e.yes !== undefined).map((e) => [e.day, e.yes!]));
  const first = [...said.keys()].sort()[0];
  return daysKept([...said].filter(([, yes]) => yes).map(([d]) => d), today, weeks, first).map((d) => (d.is === 'yes' || d.is === 'before' ? d : { iso: d.iso, is: said.get(d.iso) === false ? 'no' : 'none' }));
}

/** Sessions done in each of the last `weeks` weeks, this one last, from the week of the first one. */
export function sessionWeeks(db: HealthDb, today: string, weeks: number): { week: string; n: number; minutes: number }[] {
  const first = db.sessions.map((s) => s.day).sort()[0];
  if (!first) return [];
  const now = weekStart(today);
  return Array.from({ length: weeks }, (_, i) => addDays(now, 7 * (i - weeks + 1)))
    .filter((week) => week >= weekStart(first))
    .map((week) => {
      const of = sessionsInWeek(db, week);
      return { week, n: of.length, minutes: of.reduce((n, s) => n + (s.minutes ?? 0), 0) };
    });
}

/** Sets for each muscle in a week, the most first, each beside the week before. */
export function musclesAgainstLast(db: HealthDb, day: string): { muscle: string; sets: number; last: number }[] {
  const now = volumeByMuscle(db, day);
  const last = volumeByMuscle(db, addDays(day, -7));
  const names = [...new Set([...now, ...last].map((m) => m.muscle))];
  const of = (all: typeof now, name: string) => all.find((m) => m.muscle === name)?.sets ?? 0;
  return names.map((muscle) => ({ muscle, sets: of(now, muscle), last: of(last, muscle) })).sort((a, b) => b.sets - a.sets || b.last - a.last);
}

export interface Lift {
  name: string;
  /** Its best set each day it was done: what it comes to for one, in kg, or the reps where it has no weight. */
  days: { iso: string; n: number }[];
  kg: boolean;
}
/** Every exercise with what its best set came to on each day, those done most often first. */
export function lifts(db: HealthDb): Lift[] {
  const all = new Map<string, { name: string; kg: Map<string, number>; reps: Map<string, number> }>();
  const most = (m: Map<string, number>, day: string, n: number) => m.set(day, Math.max(n, m.get(day) ?? 0));
  for (const s of db.sessions)
    for (const e of s.exercises)
      for (const set of e.sets) {
        if (set.kind === 'warm-up' || !set.reps) continue;
        const it = all.get(e.name.toLowerCase()) ?? { name: e.name, kg: new Map(), reps: new Map() };
        all.set(e.name.toLowerCase(), it);
        if (set.weight) most(it.kg, s.day, oneRepMax(set.weight, set.reps));
        else most(it.reps, s.day, set.reps);
      }
  return [...all.values()]
    .map(({ name, kg, reps }) => ({ name, kg: kg.size > 0, days: [...(kg.size ? kg : reps)].map(([iso, n]) => ({ iso, n })).sort((a, b) => a.iso.localeCompare(b.iso)) }))
    .sort((a, b) => b.days.length - a.days.length || a.name.localeCompare(b.name));
}
