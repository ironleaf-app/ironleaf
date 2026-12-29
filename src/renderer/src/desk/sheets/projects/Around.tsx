// What goes on around a project: its meetings and what came out of them, who it is waiting on and for how long, and what
// the other places keep for it (quotes, contracts, sites, weekly updates).

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { longDay } from '../../../../../shared/hub';
import { askWords } from '../../../../../shared/noticed/finders/last-day';
import { moduleOn } from '../../../../../shared/life-modules';
import type { HubModel } from '../../../../../shared/project-hub';
import type { MeetingRec } from '../../../../../shared/work-meetings';
import { isoDay } from '../../../../../shared/timeline';
import { chaseWords, groupWaiting } from '../../../components/plan/plan';
import * as A from '../../../state/actions';
import { draftInChat } from '../../../state/chat';
import { openModule, useModules } from '../../../state/modules';
import { openPersonByName } from '../../../state/openRef';
import { showError, useApp } from '../../../state/store';
import { workCall, workDid } from '../../../state/workModules';
import { Bricks, Leaf, Shape, Who, Whos, type Stands } from '../../kit/figures';
import { Btn, Part, Row, Rows, Tick, Tool } from '../../kit/parts';
import { useReading } from '../../kit/reading';
import { useStill } from '../../kit/still';
import { clock, type Job, type JobsApi } from '../../work/jobs';
import { Jobs } from '../../work/JobRows';
import { many } from '../today/say';
import { whoHas } from './Band';
import { StepLine } from './bits';
import { isLate } from './cards';
import { Fold, plain } from './edit';
import { dayWords } from './say';
import type { ProjectApi } from './useProject';

const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);

// ── Its meetings ──

const SHOWN = 4;
function Met({ m, api, tasks, jobs }: { m: MeetingRec; api: ProjectApi; tasks: JobsApi; jobs: ReadonlyMap<string, Job> }): ReactNode {
  const today = isoDay(api.today);
  const ahead = m.date >= today;
  const left = m.actions.filter((a) => !a.done);
  const done = m.actions.length - left.length;
  const job = (line: number) => jobs.get(`${m.path}:${line}`);
  const late = left.filter((a) => { const j = job(a.line); return j ? isLate(j) : !!a.due && a.due < today; }).length;
  const asks = m.questions.filter((q) => !q.answered).length;
  const talk = m.agenda.filter((x) => !x.done).length;
  const said = [
    `${m.date === today ? 'Today' : longDay(m.date, today)}${m.time ? `, ${clock(m.time)}` : ''}`,
    m.where,
    ahead && talk ? `${many(talk, true)} ${talk === 1 ? 'thing' : 'things'} to talk about` : '',
    m.decisions.length ? `${m.decisions.length} ${m.decisions.length === 1 ? 'decision' : 'decisions'}` : '',
    asks ? `${asks} open ${asks === 1 ? 'question' : 'questions'}` : '',
  ].filter(Boolean);
  return [
    <Row
      key={m.path}
      lead={<Leaf iso={m.date} today={today} />}
      name={plain(m.title).replace(/^\d{4}-\d{2}-\d{2}\s+/, '')}
      facts={<>{said.map((x) => <span key={x}>{x}</span>)}{m.actions.length > 0 && <span className="pj-met-sum"><Bricks done={done} late={late} open={left.length - late} most={10} />{left.length ? (done ? `${done} of ${m.actions.length} done` : `${left.length} to do`) : m.actions.length === 1 ? 'Done' : `All ${m.actions.length} done`}</span>}</>}
      aside={m.people.length ? <Whos of={m.people.map(plain)} /> : undefined}
      onOpen={(e) => A.openPath(m.path, { where: A.whereOf(e) })}
      menu={() => [{ label: 'Open beside', icon: 'splitRight', run: () => A.openPath(m.path, { where: 'beside' }) }, { label: 'All meetings', icon: 'calendar', run: () => openModule('meetings') }]}
    />,
    left.length > 0 && (
      <li key={`${m.path}#`} className="pj-met-left">
        {left.slice(0, left.length > SHOWN + 1 ? SHOWN : undefined).map((a) => {
          const j = job(a.line);
          if (j) return <StepLine key={a.line} job={j} api={tasks} who />;
          return (
            <span key={a.line} className="pj-step">
              <Tick on={false} name={`Done: ${plain(a.what)}`} disabled={!api.canEdit} onChange={() => void workDid(workCall('meetings', 'tick', m.path, a.line, a.raw, true), 'Ticked.')} />
              <span><button type="button" className="g-press" title="Open it where it is written" onClick={(e) => A.openAtLine(m.path, a.line, A.whereOf(e))}>{plain(a.what)}</button><small>{[a.who, a.due ? dayWords(a.due, api.today, false) : ''].filter(Boolean).join(', ')}</small></span>
            </span>
          );
        })}
        {left.length > SHOWN + 1 && <button type="button" className="d-link" onClick={(e) => A.openPath(m.path, { where: A.whereOf(e) })}>{left.length - SHOWN} more</button>}
      </li>
    ),
  ];
}

export function Meetings({ api, path, meetings, tasks, jobs }: { api: ProjectApi; path: string; meetings: readonly MeetingRec[]; tasks: JobsApi; jobs: readonly Job[] | null }) {
  const today = isoDay(api.today);
  const at = useMemo(() => new Map((jobs ?? []).map((j) => [`${j.t.path}:${j.t.line}`, j])), [jobs]);
  const ahead = meetings.filter((m) => m.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const past = meetings.filter((m) => m.date < today).sort((a, b) => b.date.localeCompare(a.date));
  // One gone by with something still to do stays in sight, however old it is.
  const near = past.filter((m, i) => i < 2 || m.actions.some((a) => !a.done));
  const old = past.filter((m) => !near.includes(m));
  const plan = () => void import('../../../views/modules/work/MeetingsPage').then(({ newMeeting }) => newMeeting(null, { project: path })).catch(showError);
  const list = (of: readonly MeetingRec[], name: string) => <Rows name={name} className="pj-mets">{of.map((m) => <Met key={m.path} m={m} api={api} tasks={tasks} jobs={at} />)}</Rows>;
  return (
    <Part name="Meetings" count={ahead.length ? `${ahead.length} to come` : undefined} acts={api.canEdit && <Tool icon="plus" name="Plan a meeting" onClick={plan} />}>
      {list([...ahead.slice(0, 3), ...near], 'Meetings')}
      {ahead.length > 3 && <Fold name="Further off" n={ahead.length - 3}>{list(ahead.slice(3), 'Meetings further off')}</Fold>}
      {old.length > 0 && <Fold name="Before these" n={old.length}>{list(old, 'Meetings before these')}</Fold>}
    </Part>
  );
}

// ── Who it is waiting on ──

/** What others are doing for it, person by person: how much, how late, and a nudge for each. */
export function Waiting({ api, path, jobs, tasks, hub, name, glance }: { api: ProjectApi; path: string; jobs: readonly Job[]; tasks: JobsApi; hub: HubModel; name: string; glance: string }) {
  const { today } = api;
  const revision = useApp((s) => s.revision);
  const askBy = useStill(useReading(path, [revision], () => window.nv.noticed.ask<Record<string, string>>('askBy', path)));
  const people = useMemo(() => {
    const by = new Map<string, Job[]>();
    for (const j of jobs) {
      const who = whoHas(plain(j.who));
      // "Mia Tran, waiting on Leo Marsh" is Mia's to nudge, and says on its line who she is waiting on.
      const on = /\bwaiting (?:on|for)\s+(.+)$/i.exec(plain(j.who))?.[1].trim();
      by.set(who, [...(by.get(who) ?? []), on && on !== who ? { ...j, who: `Waiting on ${on}`, info: { ...j.info, owner: on } } : { ...j, who: '' }]);
    }
    const since = new Map(hub.waiting.map((g) => [g.person.trim().toLowerCase(), g]));
    return [...by].map(([who, own]) => {
      const late = own.filter(isLate);
      return { who, own, late: late.length, oldest: Math.max(0, ...late.map((j) => -(j.info.offset ?? 0))), known: since.get(who.trim().toLowerCase()), chase: groupWaiting(own.map((j) => ({ who, what: j.info.title || j.t.words, projectName: name, offset: j.info.offset })) as Parameters<typeof groupWaiting>[0])[0] };
    }).sort((a, b) => b.oldest - a.oldest || (b.known?.waitingDays ?? 0) - (a.known?.waitingDays ?? 0) || b.own.length - a.own.length);
  }, [jobs, hub.waiting, name]);
  const says = (x: (typeof people)[number]) => {
    const long = x.known?.waitingDays;
    if (x.late) return x.late === x.own.length && x.late === 1 ? `Late by ${x.oldest} ${x.oldest === 1 ? 'day' : 'days'}` : `${x.late} late, the oldest by ${x.oldest} ${x.oldest === 1 ? 'day' : 'days'}`;
    if (long) return `Asked ${long === 1 ? 'yesterday' : `${long} days ago`}`;
    return x.known?.heard === undefined ? 'None late' : `None late. Last named ${longDay(isoDay(x.known.heard), isoDay(today)).replace(/^\S+ /, '')}`;
  };
  return (
    <Part name="Waiting on others" count={jobs.length}>
      <div className="pj-waits">
        {people.map((x) => (
          <section key={x.who} aria-label={x.who || 'Somebody'}>
            <header>
              <Who name={x.who || '?'} />
              <button type="button" className="g-press" title={`Everything about ${x.who}`} onClick={(e) => void openPersonByName(x.who, A.whereOf(e))}><b>{x.who || 'Somebody'}</b><small data-late={x.late || undefined}>{says(x)}</small></button>
              <Bricks late={x.late} open={x.own.length - x.late} most={8} />
              <Btn kind="quiet" title="Drafts the message for you to read and send" onClick={() => draftInChat(chaseWords(x.chase))}>Draft a nudge</Btn>
            </header>
            <Jobs jobs={x.own} api={tasks} name={`Waiting on ${x.who}`} where={false} more={(j) => { const by = askBy?.[j.t.key]; return by && <span key="ask" data-tone={by <= isoDay(today) ? 'warn' : undefined}>{askWords(by, isoDay(today))}</span>; }} limit={4} glance={glance} />
          </section>
        ))}
      </div>
    </Part>
  );
}

// ── What the other places keep for it ──

interface Tile {
  title: string;
  rows: { words: string; sub?: string; path?: string; detail?: { kind: string; key: string } }[];
  total?: number;
}
export interface KeptFor {
  id: string;
  tile: Tile;
  attention: { words: string; path: string; tone: 'bad' | 'warn' }[];
}
const PLACES = ['vendors', 'sites', 'weekly'] as const;

/** Its quotes and contracts, its sites, its weekly updates: whichever of those places is on and has something of its. */
export function useKeptFor(path: string): readonly KeptFor[] {
  const on = useModules();
  const revision = useApp((s) => s.revision);
  const [kept, setKept] = useState<KeptFor[]>([]);
  useEffect(() => {
    let live = true;
    const ask = async (id: string): Promise<KeptFor[]> => {
      const r = await workCall<{ tile: Tile | null; attention: KeptFor['attention'] }>(id, 'project', path).catch(() => null);
      return r?.tile?.rows.length ? [{ id, tile: r.tile, attention: r.attention }] : [];
    };
    void Promise.all(PLACES.filter((id) => moduleOn(on, id)).map(ask)).then((all) => live && setKept(all.flat()));
    return () => void (live = false);
  }, [path, revision, on]);
  return kept;
}

/** How a line of theirs stands, from its own words. */
const standsAs = (said: string): Stands => (/\b(?:off track|declined|expired|ended|closed)\b/i.test(said) ? 'bad' : /\b(?:at risk|expir\w*|lapses)\b/i.test(said) ? 'warn' : /\b(?:accepted|signed|received in full|done|complete)\b/i.test(said) ? 'done' : /\b(?:on track|active|open|live)\b/i.test(said) ? 'ok' : 'none');
/** "Valid" says nothing beside "Valid until 5 February", nor does "0 devices". */
const factsOf = (sub = '') => sub.split(' · ').map((x) => x.trim()).filter((x, i, all) => x && !/^0 /.test(x) && !all.some((y, j) => j !== i && y.toLowerCase().startsWith(`${x.toLowerCase()} `)));

export function Kept({ of: { id, tile, attention } }: { of: KeptFor }) {
  const [name, ...rest] = tile.title.split(' · ');
  const wrong = new Map(attention.map((a) => [a.path, a]));
  return (
    <Part name={name} count={rest.join(', ') || tile.total || tile.rows.length} acts={<Btn kind="quiet" title={`Open ${name}`} onClick={(e) => openModule(id, undefined, A.whereOf(e))}>All</Btn>}>
      <Rows name={name} className="pj-shaped">
        {tile.rows.map((r) => {
          const bad = r.path ? wrong.get(r.path) : undefined;
          const [words, ...sums] = r.words.split(' · ');
          return (
            <Row
              key={(r.path ?? '') + r.words}
              lead={<Shape of={bad ? bad.tone : standsAs(id === 'weekly' ? sums.join(' ') : r.sub ?? '')} />}
              name={words.replace(/^w\/c /, 'Week of ')}
              say={bad?.words}
              facts={r.sub ? factsOf(r.sub).map((x) => <span key={x}>{cap(x)}</span>) : undefined}
              aside={sums.map((x) => x.replace(/^(\D*[\d,]+)\.00$/, '$1')).join(', ') || undefined}
              onOpen={r.path ? (e) => A.openPath(r.path!, { where: A.whereOf(e) }) : undefined}
            />
          );
        })}
      </Rows>
    </Part>
  );
}
