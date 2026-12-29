// Steps that wait for weather: an outside job planned on a day the forecast says won't suit it, with the nearest day that
// does. All of a day's move together with one press. Says nothing at all unless the weather is turned on in Settings.

import { addDays } from '../../hub';
import { setTaskDue } from '../../tasks';
import { against, dayWeather, nearestDay, outsideKind, placeSaid, type DayWeather, type Outside } from '../../weather';
import { inWords, joinNames, midDay, onDay, plainDay, quote, upper } from '../say';
import type { All, Finder, Noticed, SeenJob } from '../types';

/** How far ahead a forecast is good enough to move something for. */
const AHEAD = 6;
interface Moves { j: SeenJob; day: string; why: string; to: DayWeather | null; by: string | null }
const moved = (m: Moves & { to: DayWeather }): string => (m.j.planned === m.day ? m.j.raw.replace(new RegExp(`(⏳️?\\s*)${m.day}`, 'u'), `$1${m.to.day}`) : setTaskDue(m.j.raw, m.to.day, m.j.time));

/** The jobs done outside in the coming days: without one, no forecast is needed. */
export function outsideAhead(all: All): { j: SeenJob; day: string; kind: Outside }[] {
  const last = addDays(all.today, AHEAD);
  return all.jobs.flatMap((j) => {
    const day = j.planned ?? j.due;
    if (j.done || j.someday || j.reminder || !day || day < all.today || day > last) return [];
    // One that comes round has days of its own, and a project at rest moves nothing.
    const p = all.project(j.project);
    const kind = j.repeats || p?.over || p?.resting ? null : outsideKind(j.words, j.raw);
    return kind ? [{ j, day, kind }] : [];
  });
}

export const weather: Finder = {
  id: 'weather',
  name: 'Outside jobs the weather won’t suit',
  find(all) {
    const w = all.weather;
    if (!w?.days.length) return [];
    // By the afternoon today is no day to bring a job forward to.
    const soonest = all.minute < 12 * 60 ? all.today : addDays(all.today, 1);
    const byDay = new Map<string, Moves[]>();
    for (const { j, day, kind } of outsideAhead(all)) {
      const why = against(kind, w.days, day);
      if (!why) continue;
      // Not before what it waits for, or can start; not past the day it is due, or its project is.
      const from = j.waits.length || j.waitsFor ? day : [soonest, j.start ?? ''].sort().at(-1)!;
      const by = [j.planned ? j.due : null, all.project(j.project)?.due ?? null].filter((d): d is string => !!d && d >= day).sort()[0] ?? null;
      byDay.set(day, [...(byDay.get(day) ?? []), { j, day, why, by, to: nearestDay(kind, w.days, day, from, by) }]);
    }
    return [...byDay].toSorted(([a], [b]) => a.localeCompare(b)).flatMap(([day, list]): Noticed[] => {
      const of = list.toSorted((a, b) => a.j.path.localeCompare(b.j.path) || a.j.line - b.j.line);
      const can = of.filter((m): m is Moves & { to: DayWeather } => !!m.to);
      // A day said somewhere other than on its own line can't be moved there.
      const put = can.map((m) => ({ path: m.j.path, line: m.j.line, text: m.j.raw, next: moved(m) })).filter((c) => c.next !== c.text);
      const to = [...new Set(can.map((m) => m.to.day))].sort();
      const on = (iso: string): string => onDay(iso, all.today);
      const whys = [...new Set(of.map((m) => m.why))];
      const one = of.length === 1 ? of[0] : null;
      const stay = of.length - can.length;
      const theirs = [...new Set(can.flatMap((m) => (m.j.who ? [m.j.who] : [])))].sort();
      const where = `Forecast from MET Norway for ${placeSaid(w.place)}.`;
      const best = to.length === 1 ? `${upper(midDay(plainDay(to[0], all.today)))} suits ${one ? 'it' : can.length === of.length ? (of.length === 2 ? 'both' : 'them all') : can.length === 1 ? quote(can[0].j.words) : inWords(can.length)}: ${dayWeather(can[0].to)}.`
        : to.length ? `${upper(joinNames(can.map((m) => `${quote(m.j.words)} could go ${on(m.to.day)}`)))}.` : '';
      const tied = of.some((m) => m.by && m.by < w.days.at(-1)!.day);
      const none = !can.length ? `No day ${tied ? `before ${one ? 'it is' : 'they are'} due` : 'the forecast reaches'} suits ${one ? 'it' : 'them'} better.` : stay ? `Nothing better is in sight for ${stay === 1 ? 'the other' : `the other ${inWords(stay)}`}.` : '';
      return [{
        key: `${day}\n${of.map((m) => `${m.j.path}\n${m.j.words}`).join('\n')}`,
        words: one ? `${quote(one.j.words)} is ${on(day)}, with ${whys[0]}` : `${upper(inWords(of.length))} outside jobs are ${on(day)}, with ${joinNames(whys)}`,
        say: [one ? '' : `${joinNames(of.map((m) => quote(m.j.words)))}.`, best, none, theirs.length ? `${joinNames(theirs)} would have to be told.` : '', where].filter(Boolean).join(' '),
        rank: day <= addDays(all.today, 1) ? 0.75 : day <= addDays(all.today, 3) ? 0.6 : 0.45,
        on: ['today', 'project'], about: [...new Set(of.flatMap((m) => (m.j.project ? [m.j.project] : [])))],
        from: of.map((m) => ({ path: m.j.path, line: m.j.line, title: all.note(m.j.path)?.title ?? '', words: m.j.words })),
        acts: put.length
          ? [{ is: 'put', label: `Move ${one || put.length === 1 ? 'it' : put.length < of.length ? `the ${inWords(put.length)}` : put.length === 2 ? 'both' : 'them all'}`,
            changes: put, did: put.length === 1 && to.length === 1 ? `Moved to ${midDay(plainDay(to[0], all.today))}.` : put.length === 1 ? 'One job moved.' : `${upper(inWords(put.length))} jobs moved.` }]
          : can.length ? [{ is: 'open', label: 'Open it', path: can[0].j.path, line: can[0].j.line }] : [{ is: 'not', label: 'Leave it' }],
      }];
    });
  },
};
