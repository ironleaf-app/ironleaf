// What decides when a project is finished: the few steps its last day hangs on, drawn one after another up to the day it
// is due, with how such things usually go and what would bring the end forward. What works it out is src/shared/decides.ts.

import { useMemo } from 'react';
import { decides, timesIn, type Decided, type Decider, type Step, type Went } from '../../../../../shared/decides';
import { daysApart, dateOf } from '../../../../../shared/hub';
import { taskIdsOf } from '../../../../../shared/task-deps';
import { plainText } from '../../../../../shared/plain-text';
import { soonDay, takes } from '../../../../../shared/ahead';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { Btn } from '../../kit/parts';
import { useReading } from '../../kit/reading';
import { useAhead, type AheadView } from '../../work/ahead';
import type { Job, JobsApi } from '../../work/jobs';
import { usePast } from '../../work/past';
import { whoHas } from './Band';
import { isoAs } from './cards';

export interface Ending {
  is: Decided;
  due: string | null;
  jobs: ReadonlyMap<string, Job>;
}
const DONE = /✅️?\s*(\d{4}-\d{2}-\d{2})/u;
const whose = (j: Job): string => whoHas(plainText(j.who || ''));

/** Whether it is a step the plan waits for. */
const isOpen = (j: Job): boolean => !j.t.done && !j.t.someday && !j.t.reminder;
/** A project's open steps as what decides its finish is worked out from: what each waits for, how long it takes, and the
 *  day its own person's weeks have room for it. */
export function stepsOf(jobs: readonly Job[], ahead: AheadView): Step[] {
  const open = jobs.filter(isOpen);
  const byId = new Map(open.flatMap((j) => taskIdsOf(j.t.text).map((id) => [id, j.t.key] as const)));
  const byLine = new Map(open.map((j) => [`${j.t.path}:${j.t.line}`, j.t.key]));
  const parts = new Map<string, string[]>();
  for (const j of open) {
    const over = j.t.parentLine === undefined ? undefined : byLine.get(`${j.t.path}:${j.t.parentLine}`);
    if (over) parts.set(over, [...(parts.get(over) ?? []), j.t.key]);
  }
  return open.map((j): Step => ({
    key: j.t.key,
    who: whose(j),
    due: j.t.due,
    start: j.t.start,
    after: [...(j.t.waits ?? []).flatMap((id) => byId.get(id) ?? []), ...(parts.get(j.t.key) ?? [])],
    min: takes({ words: j.info.title || j.t.words, length: j.t.length }, ahead.learned).min,
    lands: j.who ? null : (ahead.laid.lands.get(j.t.key) ?? null),
    fixed: !!j.t.time,
  }));
}
/** What came when in projects that are over: read again when the notes change, and kept between pages. */
let over: Went[] | null = null;
function useOver(): Went[] | null {
  const revision = useApp((s) => s.revision);
  return useReading('went', [revision], async () => (over = (await window.nv.noticed.ask<Went[]>('went').catch(() => over)) ?? []), 900) ?? over;
}
/** Everything done that had a day: whose it was, and how late or early it came. Null until it is read. */
export function useWent(api: JobsApi): Went[] | null {
  const past = usePast();
  const before = useOver();
  return useMemo<Went[] | null>(() => {
    if (!before) return null;
    const ticked = new Map((past?.finished ?? []).map((f) => [`${f.path}\n${f.words}`, f.iso]));
    return [...before, ...(api.jobs ?? []).flatMap((j) => {
      const done = j.t.done && j.t.due ? (DONE.exec(j.t.text)?.[1] ?? ticked.get(`${j.t.path}\n${j.t.words}`)) : undefined;
      return done ? [{ who: whose(j), due: j.t.due!, done }] : [];
    })];
  }, [api.jobs, past, before]);
}
/** What a project's finish and how sure its dates are both go by. Null until everything is read. */
export interface Paced { steps: Step[]; went: Went[]; jobs: ReadonlyMap<string, Job>; today: string }
export function usePaced(api: JobsApi, jobs: readonly Job[] | null): Paced | null {
  const ahead = useAhead(api);
  const went = useWent(api);
  return useMemo(() => (jobs && ahead && went ? { steps: stepsOf(jobs, ahead), went, jobs: new Map(jobs.filter(isOpen).map((j) => [j.t.key, j])), today: ahead.today } : null), [jobs, ahead, went]);
}
/** Null while there is too little to say anything by: fewer than three steps with a day. */
export function useEnding(of: Paced | null, dueSaid: string | undefined): Ending | null {
  return useMemo(() => {
    if (!of) return null;
    const due = isoAs(dueSaid, dateOf(of.today).getTime());
    const is = decides(of.steps, of.went, of.today, due);
    // More of it without a day than with one: nothing said about its end would hold.
    return is && is.counted >= 3 && is.none.length <= is.counted ? { is, due, jobs: of.jobs } : null;
  }, [of, dueSaid]);
}

const long = (n: number): string => (n >= 14 ? `${Math.round(n / 7)} weeks` : n === 7 ? 'a week' : `${n} ${n === 1 ? 'day' : 'days'}`);

/** "The steps written down are likely done on Wed 17 Feb, 3 days after it is due." */
export function endWords({ is, due }: Ending, today: string): string {
  const off = due ? daysApart(due, is.likely) : 0;
  const day = daysApart(today, is.likely) < 2 ? soonDay(is.likely, today).toLowerCase() : `on ${soonDay(is.likely, today)}`;
  return `The steps written down are likely done ${day}${!due ? '' : off ? `, ${long(Math.abs(off))} ${off < 0 ? 'before' : 'after'} it is due` : ', the day it is due'}.`;
}

export function Ends({ of, path, today }: { of: Ending; path: string; today: string }) {
  const { is, due, jobs } = of;
  const on = (iso: string) => soonDay(iso, today);
  const far = [is.late, due ?? '', ...is.chain.map((c) => c.to)].sort().at(-1)!;
  const span = Math.max(1, daysApart(today, far)) * 1.04;
  const at = (iso: string) => `${Math.max(0, Math.min(100, (daysApart(today, iso) / span) * 100)).toFixed(2)}%`;
  const wide = (from: string, to: string) => `${Math.max(1.2, (Math.max(0, daysApart(from, to)) / span) * 100).toFixed(2)}%`;
  const rest = [...is.slack.values()];
  const close = rest.filter((n) => n <= 0).length;
  const least = rest.length ? Math.min(...rest) : 0;
  /** The one worth pressing: what brings the whole forward most, the first of them when they are alike. */
  const press = is.chain.reduce<Decider | null>((a, c) => (c.gains > (a?.gains ?? 0) ? c : a), null);
  const says = (c: Decider): string => {
    const j = jobs.get(c.key)!;
    const who = whose(j);
    const usual = is.usual.get(who.toLowerCase());
    const late = j.t.due && j.t.due < today ? daysApart(j.t.due, today) : 0;
    const by = late ? `, ${long(late)} late already` : j.t.due ? `, due ${on(j.t.due)}` : '';
    const way = !usual || !usual.late ? '' : `${who ? 'Their things are' : 'Yours are'} usually ${long(Math.abs(usual.late))} ${usual.late > 0 ? 'late' : 'early'}.`;
    return [
      who ? `${who} has it${by}.` : `Yours${by}.`,
      c.held ? 'It waits for the one above.' : way,
    ].filter(Boolean).join(' ');
  };
  return (
    <section className="pj-ends" aria-label="What decides the finish">
      <header>
        <h2>What decides the finish</h2>
        <p>
          <b>{endWords(of, today)}</b>{' '}
          {is.early !== is.late && `Going by how such things usually run, some time from ${on(is.early)} to ${on(is.late)}. `}
          {!is.clear && 'No one step decides it: any of several could be the last. These are the likeliest. '}
          {is.onTime !== null && due! >= today && `It ends in time ${timesIn(is.onTime)}.`}
        </p>
      </header>
      <ol style={due && due >= today ? { '--due': at(due) } as React.CSSProperties : undefined} data-due={(due && due >= today) || undefined}>
        {is.chain.map((c) => {
          const j = jobs.get(c.key)!;
          const over = due && c.to > due && due >= today ? due : null;
          return (
            <li key={c.key}>
              <div>
                <button type="button" className="g-press" title="Open it where it is written" onClick={(e) => A.openAtLine(j.t.path, j.t.line, A.whereOf(e))}><b>{plainText(j.info.title || j.t.words)}</b></button>
                <small>{says(c)}</small>
                {c === press && <small data-gain>The one to press: done today, it all ends {long(c.gains)} sooner.</small>}
              </div>
              <span className="pj-run" role="img" aria-label={`From ${on(c.from)} to ${on(c.to)}`}>
                <i style={{ insetInlineStart: at(c.from), width: wide(c.from, over && c.from < over ? over : c.to) }} data-over={(over && c.from >= over) || undefined} />
                {over && c.from < over && <i style={{ insetInlineStart: at(over), width: wide(over, c.to) }} data-over />}
                <em style={{ insetInlineStart: at(c.to) }} data-end={daysApart(today, c.to) / span > 0.8 || undefined}>{on(c.to)}</em>
              </span>
            </li>
          );
        })}
        <li data-all>
          <div><b>All of it</b></div>
          <span className="pj-run" role="img" aria-label={`Likely ${on(is.likely)}, from ${on(is.early)} to ${on(is.late)}`}>
            {is.early !== is.late && <i data-likely style={{ insetInlineStart: at(is.early), width: wide(is.early, is.late) }} />}
            <i data-mark style={{ insetInlineStart: at(is.likely) }} />
            {due && due >= today && <em data-due style={{ insetInlineStart: at(due) }} data-end={daysApart(today, due) / span > 0.8 || undefined}>Due {on(due)}</em>}
          </span>
        </li>
      </ol>
      {((is.clear && rest.length > 0) || is.none.length > 0) && (
        <footer>
          {is.clear && rest.length > 0 && <span>{least > 0 ? `${rest.length === 1 ? 'The other one' : `The other ${rest.length}`} can ${rest.length === 1 ? '' : 'each '}slip ${long(least)} and it still ends then.` : close === rest.length ? 'The rest are close behind.' : `${close} more ${close === 1 ? 'is' : 'are'} close behind.`}</span>}
          {is.none.length > 0 && <Btn kind="quiet" onClick={(e) => A.openTasks(A.whereOf(e), { project: path, when: 'none', ownership: 'everyone' })}>{is.none.length === 1 ? 'One step has no day, so it isn’t counted' : `${is.none.length} steps have no day, so they aren’t counted`}</Btn>}
        </footer>
      )}
    </section>
  );
}
