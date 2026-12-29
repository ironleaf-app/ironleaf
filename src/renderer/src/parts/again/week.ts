// What the week held, for the update that tells of it: what was finished since the last one, what is due before the next,
// what is late or won't be in time, who is waited on, what was settled and which days moved. Of one project, or of all.

import type { NextNote } from '../../../../preload/parts/again';
import type { Told, WeekFacts } from '../../../../shared/again';
import { addDays, dueDayWords, midDay, plainDay } from '../../../../shared/hub';
import type { Finished } from '../../../../shared/pace';
import { plainText } from '../../../../shared/plain-text';
import { doneWords } from '../../../../shared/tasks';
import type { TodayData } from '../../../../shared/today';
import type { AheadView } from '../../desk/work/ahead';
import type { Job } from '../../desk/work/jobs';
import * as A from '../../state/actions';
import { getState } from '../../state/store';

const clean = (words: string): string => plainText(doneWords(words)).replace(/\s+[—–-]\s+(?:due|by)\s+\S.*$/i, '').trim();
const once = (of: Told[]): Told[] => { const seen = new Set<string>(); return of.filter((t) => t.words && !seen.has(t.words.toLowerCase()) && (seen.add(t.words.toLowerCase()), true)); };

export async function weekFor(n: NextNote, { finished, jobs, a, data, today }: { finished: readonly Finished[]; jobs: readonly Job[]; a: AheadView; data: TodayData | null; today: string }): Promise<WeekFacts> {
  const only = n.update?.project ?? null;
  const since = n.last.day;
  const until = addDays(today, n.update?.days ?? 7);
  const name = (p: string | null | undefined) => (p ? A.titleOf(p) : null);
  // Of everything: only what belongs to a project. A bill paid at home is nobody's update.
  const mine = (p: string | null | undefined) => (only ? p === only : !!p);
  // What is kept on somebody's page to say to them is between the two of you, so it is never in what goes to others.
  const between = new Set(getState().notes.filter((m) => m.props?.type === 'person').map((m) => m.path));
  const open = jobs.filter((j) => !j.t.done && mine(j.t.project) && !between.has(j.t.path));
  const missed = new Map(a.laid.misses.map((m) => [m.key, m]));
  const by = (x: Job, y: Job) => (x.t.due ?? '9').localeCompare(y.t.due ?? '9');
  const told = (j: Job, words = clean(j.info.title || j.t.words)): Told => ({ words, project: name(j.t.project) });
  const late = open.filter((j) => j.t.due && j.t.due < today && j.t.due >= addDays(today, -60)).toSorted(by);
  const { moved, decided } = await window.nv.said.week(since, only);
  return {
    done: once(finished.filter((f) => f.iso > since && f.iso <= today && mine(f.project) && !between.has(f.path)).toSorted((x, y) => x.iso.localeCompare(y.iso)).map((f) => ({ words: clean(f.words), project: name(f.project) }))),
    next: once(open.filter((j) => j.t.due && j.t.due >= today && j.t.due <= until && !missed.has(j.t.key)).toSorted(by).map((j) => told(j))),
    risks: once([
      ...late.map((j) => told(j, `${clean(j.info.title || j.t.words)}, which was due ${midDay(plainDay(j.t.due!, today))}`)),
      ...open.filter((j) => missed.has(j.t.key) && missed.get(j.t.key)!.due <= addDays(until, 7)).toSorted(by).map((j) => { const m = missed.get(j.t.key)!; return told(j, `${clean(j.info.title || j.t.words)}, due ${midDay(dueDayWords(m.due, today))}, ${m.lands ? `will be done ${midDay(dueDayWords(m.lands, today))}` : 'has no room yet'}`); }),
      ...(data?.waiting ?? []).filter((w) => mine(w.project)).map((w) => ({ words: `Waiting on ${plainText(w.who).split(/,\s*(?=waiting on )/i)[0]}: ${clean(w.what)}`, project: name(w.project) })),
    ]),
    moved: once(moved),
    decided: once(decided),
  };
}

/** What an update was drafted from, for the strip above it. Kept on this PC until it is read. */
const KEEP = 'nv:drafted';
export type Put = Record<keyof WeekFacts, number>;
type Kept = Record<string, { day: string; put: Put }>;
const listeners = new Set<() => void>();
let kept: Kept = (() => { try { return JSON.parse(localStorage.getItem(KEEP) ?? '{}') as Kept; } catch { return {}; } })();
const save = (next: Kept) => { kept = next; localStorage.setItem(KEEP, JSON.stringify(next)); listeners.forEach((l) => l()); };
export const drafted = {
  hear: (l: () => void) => (listeners.add(l), () => void listeners.delete(l)),
  all: () => kept,
  put: (path: string, day: string, put: Put) => save(Object.fromEntries([...Object.entries(kept).filter(([p]) => p !== path), [path, { day, put }]].slice(-20))),
  read: (path: string) => save(Object.fromEntries(Object.entries(kept).filter(([p]) => p !== path))),
};
