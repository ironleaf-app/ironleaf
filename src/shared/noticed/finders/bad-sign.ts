// The first bad sign: a project that looks the way the ones that ran late looked, said weeks before its own day says so. It
// is read only from the person's own finished work: at least two that ran late showing the same thing, and none of those
// that finished on time. With no such history nothing is claimed.

import { addDays, daysApart, isIsoDay } from '../../hub';
import { isTicked, whenOf } from '../alike';
import { inWords, joinNames, plural, quote } from '../say';
import type { All, Finder, Noticed, SeenJob, SeenProject } from '../types';

/** What can be read of a project up to one day. */
interface Looks {
  /** The most days in a row with nothing ticked. */
  still: number;
  /** Times its last day was put off. */
  moved: number;
  /** In its busiest four weeks for it, how many more steps came in than were ticked. */
  grew: number;
  /** Of its steps, the part somebody else has. */
  others: number;
}
type Sign = keyof Looks;
const SPAN = 28;
/** A few days over is not running late. */
const SLACK = 3;
const FEW = 4;

function looks(p: SeenProject, jobs: readonly SeenJob[], until: string, all: All, live: boolean): Looks | null {
  const when = whenOf(all);
  const story = all.plan(p.path);
  const steps = jobs.filter((j) => !j.reminder && !j.repeats);
  const ticks = [...new Set([...steps.flatMap((j) => when.done(j) ?? []), ...[...(story?.steps.values() ?? [])].flatMap((s) => s.done ?? [])])].filter((d) => d <= until).sort();
  if (steps.length < FEW || ticks.length < (live ? 1 : 3)) return null;
  const gaps = ticks.slice(1).map((d, i) => daysApart(ticks[i], d));
  const last = daysApart(ticks.at(-1)!, until);
  const own = [...(story?.steps.values() ?? [])];
  const grew = (from: string) => { const to = addDays(from, SPAN); const came = own.filter((s) => s.first && s.first >= from && s.first < to).length; return came < 3 ? 0 : came - own.filter((s) => s.done && s.done >= from && s.done < to).length; };
  return {
    // How long it has been quiet now is what counts for one still going.
    still: live ? last : Math.max(0, ...gaps, last),
    moved: (story?.dueOff ?? []).filter((d) => d.on <= until).length,
    grew: live ? grew(addDays(until, 1 - SPAN)) : Math.max(0, ...own.flatMap((s) => (s.first && s.first <= until ? [grew(s.first)] : []))),
    others: steps.filter((j) => j.who && (live ? !j.done : true)).length / Math.max(1, steps.filter((j) => (live ? !j.done : true)).length),
  };
}
/** The least that counts as the sign, over the most any on-time one showed. */
const LINE: Record<Sign, (most: number) => number> = { still: (n) => Math.max(10, n + 3), moved: (n) => n + 1, grew: (n) => Math.max(3, n + 2), others: (n) => Math.max(0.6, n + 0.2) };
const ORDER: readonly Sign[] = ['still', 'moved', 'grew', 'others'];
const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${inWords(n)} times`);
const tenth = (n: number): string => `${n} in 10`;
/** What it does now; what the late ones each did at the least; the most any on-time one did. */
const SAY: Record<Sign, { now(n: number): string; late(least: number): string; fine(most: number): string }> = {
  still: { now: (n) => `Nothing has been ticked for ${n} days.`, late: (n) => `each went ${n} days or more like that`, fine: (n) => `went past ${plural(n, 'day')}` },
  moved: { now: (n) => `Its last day has been put off ${times(n)}.`, late: (n) => `had theirs put off ${times(n)}${n > 1 ? ' or more' : ' at least'}`, fine: (n) => `had it put off ${n ? `more than ${times(n)}` : 'at all'}` },
  grew: { now: (n) => `In four weeks ${plural(n, 'more step')} came in than were ticked.`, late: (n) => `each had ${n} or more over like that`, fine: (n) => `had more than ${n}` },
  others: { now: (n) => `Of its open steps, ${tenth(Math.round(n * 10))} are with somebody else.`, late: (n) => `each had ${tenth(Math.floor(n * 10))} or more with others`, fine: (n) => `had more than ${tenth(Math.ceil(n * 10))}` },
};

/** When a finished project ended: as it says, else when the last of it was ticked. */
function ended(p: SeenProject, jobs: readonly SeenJob[], all: All): string | null {
  for (const k of ['finished', 'completed', 'ended', 'closed']) { const v = String(p.props[k] ?? '').slice(0, 10); if (isIsoDay(v)) return v; }
  return jobs.flatMap((j) => whenOf(all).done(j) ?? []).sort().at(-1) ?? null;
}

function byProject(jobs: readonly SeenJob[]): Map<string | null, SeenJob[]> {
  const out = new Map<string | null, SeenJob[]>();
  for (const j of jobs) { const of = out.get(j.project); if (of) of.push(j); else out.set(j.project, [j]); }
  return out;
}

export const badSign: Finder = {
  id: 'bad-sign',
  name: 'Projects that look like the ones that ran late',
  find(all) {
    const { today } = all;
    const past = byProject(all.pastJobs());
    const been = all.projects.filter((p) => p.over && !/cancel|archiv|dropped|abandon/i.test(p.status)).flatMap((p) => {
      const jobs = past.get(p.path) ?? [];
      const due = all.plan(p.path)?.due ?? p.due;
      const end = due && ended(p, jobs, all);
      const is = end && looks(p, jobs, due! < end ? due! : end, all, false);
      return is ? [{ p, is, late: daysApart(due!, end) > SLACK }] : [];
    });
    const [late, fine] = [been.filter((b) => b.late), been.filter((b) => !b.late)];
    if (late.length < 2 || !fine.length) return [];
    const now = byProject(all.jobs);
    const found = all.projects.flatMap((p): Noticed[] => {
      const jobs = now.get(p.path) ?? [];
      const next = jobs.filter((j) => !j.done && !j.someday).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || a.line - b.line)[0];
      if (p.over || p.resting || !next || (p.due && p.due < today) || !jobs.some(isTicked)) return [];
      // One made this week looks like nothing yet.
      const is = looks(p, jobs, today, all, true);
      if (!is || (p.started && daysApart(p.started, today) < 14)) return [];
      for (const sign of ORDER) {
        const most = Math.max(...fine.map((b) => b.is[sign]));
        const line = LINE[sign](most);
        const like = late.filter((b) => b.is[sign] >= line);
        if (like.length < 2 || is[sign] < line) continue;
        const names = like.toSorted((a, b) => b.is[sign] - a.is[sign] || a.p.name.localeCompare(b.p.name)).slice(0, 3);
        return [{
          key: `${p.path}\n${sign}\n${names.map((b) => b.p.path).sort().join('\n')}`,
          words: `${p.name} looks like ${inWords(names.length)} of yours that ran late`,
          here: { words: `It looks like ${inWords(names.length)} of yours that ran late` },
          say: `${SAY[sign].now(is[sign])} ${joinNames(names.map((b) => quote(b.p.name)))} ${SAY[sign].late(Math.min(...names.map((b) => b.is[sign])))}. No project done on time ${SAY[sign].fine(most)}.`,
          rank: 0.45,
          on: ['project'],
          about: [p.path],
          from: [{ path: p.path, title: p.name }, ...names.map((b) => ({ path: b.p.path, title: b.p.name }))],
          acts: [{ is: 'open', label: 'See the next step', path: next.path, line: next.line }],
        }];
      }
      return [];
    });
    // Today says it of the one whose day is closest; the rest say it on their own pages.
    const due = (n: Noticed) => all.project(n.about[0])?.due ?? '';
    const [first] = found.filter((n) => due(n) && daysApart(today, due(n)) <= 45).sort((a, b) => due(a).localeCompare(due(b)) || a.key.localeCompare(b.key));
    return found.map((n): Noticed => (n === first ? { ...n, rank: 0.55, on: ['today', 'project'] } : n));
  },
};
