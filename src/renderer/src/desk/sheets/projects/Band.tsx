// How a project is going, drawn at the top of its page: how far along it is and where it should be by now, what has been
// finished over time and where that pace leads, who has what, and its days on one line. Each part is there only when
// there is something true to draw. `ProjectLook` is the same in little, beside a list.

import { useMemo, type ReactNode } from 'react';
import { isFinished } from '../../../../../shared/finished';
import { addDays, dateOf, daysApart, longDay } from '../../../../../shared/hub';
import { dashboard, type BlockModel } from '../../../../../shared/layouts';
import { along, climb, type Finished, leadsTo, timeGone } from '../../../../../shared/pace';
import { plainText } from '../../../../../shared/plain-text';
import type { HubModel } from '../../../../../shared/project-hub';
import type { Project, ProjectEdit } from '../../../../../shared/project-file';
import { rescheduleEdit } from '../../../../../shared/project-hub';
import { isoDay, readDay } from '../../../../../shared/timeline';
import type { ProjectView } from '../../../../../shared/types';
import { plural } from '../../../../../shared/words';
import { Climb, Curve, Dates, farWords, Lines, Load, type Loaded, type OnLine, Ring, Run, Squares, type Tone } from '../../kit/figures';
import { openPeople } from '../../../state/life';
import { NONE_SURE, type SureBy } from '../../../parts/ways/sure';
import { Btn } from '../../kit/parts';
import type { Job } from '../../work/jobs';
import { usePast } from '../../work/past';
import { isoAs, isLate } from './cards';
import { Ends, endWords, type Ending } from './Ends';

const NONE: readonly Finished[] = [];
const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);

/** Everything the figures of one project need, worked out from its page and its tasks. */
export function useGoing(path: string, p: Project, jobs: readonly Job[] | null, today: number) {
  const past = usePast();
  return useMemo(() => {
    const iso = isoDay(today);
    const done = (jobs ?? []).filter((j) => j.t.done).length;
    const open = (jobs ?? []).filter((j) => !j.t.done);
    const over = isFinished(p.status);
    const finished = past?.finished.filter((f) => f.project === path) ?? NONE;
    const started = isoAs(p.started, today);
    const due = isoAs(p.due, today);
    const far = jobs ? along({ progress: over ? 100 : p.progress, done, open: open.length }) : null;
    const from = [started ?? '', finished[0]?.iso ? addDays(finished[0].iso, -1) : ''].filter(Boolean).sort()[0];
    const all = done + open.length;
    const leads = over ? null : leadsTo({ open: open.length, finished, today: iso, since: [past?.since ?? '', started ?? ''].sort()[1] || null });
    return { iso, done, open, all, over, finished, started, due, far, gone: over ? null : timeGone(started, due, iso), line: from && all > 1 && finished.length > 1 ? climb(finished, from < iso ? from : addDays(iso, -7), iso, done) : null, leads };
  }, [past, jobs, path, p.status, p.started, p.due, p.progress, today]);
}
export type Going = ReturnType<typeof useGoing>;

/** Where its pace leads, against the day it is due: "At this pace it is done by Friday 5 February, a week early." */
export function paceWords(g: Going): string {
  if (!g.leads) return '';
  const by = `At this pace the last task is done on ${longDay(g.leads, g.iso)}`;
  if (!g.due) return `${by}.`;
  const off = daysApart(g.due, g.leads);
  const long = Math.abs(off) >= 14 ? `${Math.round(Math.abs(off) / 7)} weeks` : `${Math.abs(off)} ${Math.abs(off) === 1 ? 'day' : 'days'}`;
  return off === 0 ? `${by}, the day it is due.` : `${by}, ${long} ${off < 0 ? 'before' : 'after'} it is due.`;
}

/** "Mia Tran, waiting on Leo Marsh": Mia has it. "Waiting on Leo Marsh": Leo does. */
export const whoHas = (who: string): string => who.replace(/^waiting (?:on|for) /i, '').replace(/[,;(]?\s*waiting (?:on|for)\b.*$/i, '').trim();

/** Who has how many of its open tasks, the most first. Tasks with no name on them are the person's own. */
export function loadOf(open: readonly Job[], me: string): Loaded[] {
  const by = new Map<string, Loaded>();
  for (const j of open) {
    const name = whoHas(plainText(j.who || '')) || me;
    const at = by.get(name.toLowerCase()) ?? { id: name, name, late: 0, open: 0 };
    if (isLate(j)) at.late++;
    else at.open++;
    by.set(name.toLowerCase(), at);
  }
  return [...by.values()].sort((a, b) => b.late + b.open - a.late - a.open || a.name.localeCompare(b.name));
}

/** Its key dates and its last day, for one line. */
export function onLine(hub: HubModel, due: string | null, late: boolean, sure: SureBy = NONE_SURE): OnLine[] {
  const dates: OnLine[] = hub.milestones.flatMap((m) => (m.day === undefined ? [] : [{ id: m.id, iso: isoDay(m.day), name: plainText(m.what), is: m.done ? ('done' as const) : m.late ? ('late' as const) : ('next' as const) }]));
  const last = due && dates.find((d) => d.iso === due);
  if (last) last.is = last.is === 'done' ? 'done' : 'end';
  else if (due) dates.push({ id: 'due', iso: due, name: late ? 'It was due' : 'Due', is: late ? 'late' : 'end' });
  return dates.map((d) => ({ ...d, ...(d.is === 'next' || d.is === 'end' ? sure.get(d.id) : undefined) }));
}

export function Band({ sure, path, view, hub, jobs, today, tone, canEdit, edit, onDate, onPerson, ending }: { ending: Ending | null; sure: SureBy; path: string; view: ProjectView; hub: HubModel; jobs: readonly Job[] | null; today: number; tone: Tone; canEdit: boolean; edit(e: ProjectEdit): void; onDate(id: string): void; onPerson(name: string): void }) {
  const p = view.project;
  const g = useGoing(path, p, jobs, today);
  const own = useMemo(() => dashboard({ project: p, props: view.props, logs: view.logs, today: dateOf(isoDay(today)) }), [p, view.props, view.logs, today]);
  const load = useMemo(() => loadOf(g.open, hub.me || 'You'), [g.open, hub.me]);
  const dates = useMemo(() => onLine(hub, g.due, !g.over && !!g.due && g.due < g.iso, sure), [hub, g.due, g.iso, g.over, sure]);
  // One answer to when it ends: what decides it when that is known, else its pace.
  const when = ending && !g.over ? { leads: ending.is.likely, says: endWords(ending, g.iso) } : { leads: g.leads, says: paceWords(g) };
  const move = (id: string, iso: string) => {
    if (id === 'due') return edit({ kind: 'set', field: 'due', value: iso });
    const m = hub.milestones.find((x) => x.id === id);
    const change = m && rescheduleEdit(p, m.ref, readDay(iso, today)!, today);
    if (change) edit(change);
  };
  if (!jobs) return <div className="pj-band" data-waiting />;
  const ring = g.far || canEdit;
  const extra = own.map((m) => <Own key={m.type + ('section' in m ? m.section : '')} m={m} today={g.iso} />);
  // One number of days fits beside the rest: a line of its own would be a rule across the page for one figure.
  const shown = own.filter(draws);
  const beside = shown.length === 1 && shown[0].type === 'countdown' && Number(!!ring) + Number(!!g.line) + Number(load.length > 0) < 3;
  if (!g.far && !g.line && load.length < 2 && dates.length < 2 && !own.length && !ending) return null;
  return (
    <section className="pj-band" aria-label="How it is going">
      <div className="pj-band-top">
        {ring && (
          <div className="pj-far">
            <Ring part={g.far?.part ?? null} due={g.gone} tone={tone} size={124} />
            <div>
              <b>{g.all ? <>{g.done} of {g.all} <small>{g.all === 1 ? 'task' : 'tasks'} done</small></> : <small>{g.over ? 'No tasks were written down' : 'No tasks yet'}</small>}</b>
              {g.far && <p>{g.over ? 'Finished.' : farSays(g)}</p>}
              {canEdit && !g.over && (
                <>
                  <Run part={g.far?.part ?? null} due={g.gone} tone={tone} name="How far along it is, in per cent" onSet={(n) => edit({ kind: 'set', field: 'progress', value: String(n) })} />
                  {g.far?.said && g.all > 1 && <Btn kind="quiet" onClick={() => edit({ kind: 'set', field: 'progress', value: null })}>Count it from the tasks</Btn>}
                </>
              )}
            </div>
          </div>
        )}
        {g.line && (
          <div className="pj-climb">
            <h2>Done over time</h2>
            <Climb line={g.line} of={g.all} today={g.iso} due={g.over ? null : g.due} leads={when.leads} finished={g.finished} name={`${g.done} of ${plural(g.all, 'task')} done. ${when.says}`} />
            {when.says && !ending && <p data-late={(when.leads && g.due && when.leads > g.due) || undefined}>{when.says}</p>}
          </div>
        )}
        {load.length > 0 && (
          <div className="pj-who">
            <h2>Who has what</h2>
            <Load of={load.slice(0, 6)} name="Who has what" onPick={onPerson} />
            {load.length > 1 && <Btn kind="quiet" title="Everybody’s weeks across every project" onClick={() => openPeople(undefined, 'weeks')}>Who is carrying too much</Btn>}
          </div>
        )}
        {beside && extra}
      </div>
      {!beside && extra.some(Boolean) && own.some(draws) && <div className="pj-own">{extra}</div>}
      {ending && !g.over && <Ends of={ending} path={path} today={g.iso} />}
      {dates.length > 1 && <Dates of={dates} start={g.started} today={g.iso} name="Its days on one line" onOpen={onDate} onMove={canEdit ? move : undefined} />}
    </section>
  );
}

/** Beside where it should be: in words, so the hatch on the ring is never a riddle. */
function farSays(g: Going): string {
  if (!g.far) return '';
  const who = g.far.said ? `You put it at ${Math.round(g.far.part * 100)}%` : `${Math.round(g.far.part * 100)}% done`;
  return g.gone === null ? `${who}.` : `${who}, with ${Math.round(g.gone * 100)}% of its time gone.`;
}

// ── What the project was laid out to show ──

const draws = (m: BlockModel): boolean => !m.empty && ['countdown', 'progress', 'trend', 'streak', 'grid'].includes(m.type) && (m.type !== 'progress' || m.rows.some((r) => r.progress !== undefined) || m.phases.length > 1) && (m.type !== 'trend' || m.series.some((s) => s.points.length > 1)) && (m.type !== 'grid' || m.byStatus.length > 1);

/** One part of a project's own layout as a figure: days to go, a share for each workstream, a measure over time, a run of days, a count of each state. */
function Own({ m, today }: { m: BlockModel; today: string }): ReactNode {
  if (!draws(m)) return null;
  if (m.type === 'countdown')
    return (
      <div className="pj-own-days">
        <b data-tone={m.tone}>{m.days === undefined ? m.words : Math.abs(m.days)}</b>
        <p>{m.days === undefined ? plainText(m.what) : `${Math.abs(m.days) === 1 ? 'day' : 'days'} ${m.days < 0 ? 'since' : 'to'} ${plainText(m.what)}`}</p>
        {m.period && <><Run part={m.period.fraction} tone="ok" name="How much of it has gone" /><small>Week {m.period.week} of {m.period.weeks}</small></>}
      </div>
    );
  if (m.type === 'progress') {
    const rows = m.rows.length ? m.rows.map((r, i) => ({ id: String(i), name: plainText(r.name), n: r.progress ?? 0, mark: 100, say: r.progress === undefined ? cap(plainText(r.status)) : `${r.progress}%`, tone: r.tone })) : m.phases.map((f, i) => ({ id: String(i), name: plainText(f.name), n: f.total ? (f.done / f.total) * 100 : 0, mark: 100, say: f.total ? `${f.done} of ${f.total}` : '', tone: i < m.current ? ('ok' as const) : ('none' as const) }));
    return <div className="pj-own-wide"><h2>{m.section || 'How far each part is'}</h2><Lines of={rows} name={m.section || 'How far each part is'} /></div>;
  }
  if (m.type === 'trend')
    return m.series.filter((s) => s.points.length > 1).slice(0, 3).map((s) => (
      <div key={s.field} className="pj-own-wide">
        <h2>{cap(s.field.replace(/[_-]+/g, ' '))}</h2>
        <Curve of={s.points.map((x) => ({ iso: x.date, n: x.n }))} say={(n) => `${Math.round(n * 100) / 100}${s.unit ? ` ${s.unit}` : ''}`} today={today} aim={s.target ?? null} name={s.field} />
      </div>
    ));
  if (m.type === 'streak')
    return (
      <div>
        <h2>{cap(m.label)}</h2>
        <Squares of={m.grid.map((x) => ({ iso: x.date, is: x.state }))} today={today} name={`${m.label}, day by day`} />
        <p>{m.day ? `Day ${m.day}.` : `${m.run} ${m.run === 1 ? 'day' : 'days'} in a row.`} {m.best > m.run ? `The best is ${m.best}.` : ''}</p>
      </div>
    );
  if (m.type === 'grid') return <div className="pj-own-wide"><h2>{m.section}</h2><Lines of={m.byStatus.map((s) => ({ id: s.status, name: cap(s.status) || 'Not said', n: s.qty ?? s.count, say: String(s.qty ?? s.count) }))} name={m.section} /></div>;
  return null;
}

// ── In little, beside a list ──

/** A project under the pointer: the same figures, then what comes next, without opening it. */
export function ProjectLook({ path, view, hub, jobs, today, tone, says }: { path: string; view: ProjectView; hub: HubModel; jobs: readonly Job[] | null; today: number; tone: Tone; says: string }) {
  const g = useGoing(path, view.project, jobs, today);
  const load = loadOf(g.open, hub.me || 'You').slice(0, 4);
  const ahead = hub.upcoming.slice(0, 4);
  return (
    <div className="pj-look">
      <div className="pj-far">
        <Ring part={g.far?.part ?? null} due={g.gone} tone={tone} size={92} name={farWords(g.far?.part ?? null, g.gone)} />
        <div><b>{says}</b><p>{g.all > 0 ? `${g.done} of ${plural(g.all, 'task')} done` : 'No tasks on it yet'}{!g.all && g.due && `, and it ${g.due < g.iso ? 'was' : 'is'} due ${longDay(g.due, g.iso).replace(/^\S+ /, '')}`}</p></div>
      </div>
      {g.line && <Climb line={g.line} of={g.all} today={g.iso} due={g.over ? null : g.due} leads={g.leads} finished={g.finished} name={`${g.done} of ${plural(g.all, 'task')} done`} />}
      {paceWords(g) && <p>{paceWords(g)}</p>}
      {load.length > 0 && <><h3>Who has what</h3><Load of={load} name="Who has what" /></>}
      {ahead.length > 0 && <><h3>Coming up</h3><ul>{ahead.map((m) => <li key={m.id}><span>{plainText(m.what)}</span><time>{m.day === undefined ? m.when : longDay(isoDay(m.day), g.iso).replace(/^\S+ /, '')}</time></li>)}</ul></>}
      {view.project.summary.trim() && <p className="pj-look-say">{plainText(view.project.summary)}</p>}
    </div>
  );
}
