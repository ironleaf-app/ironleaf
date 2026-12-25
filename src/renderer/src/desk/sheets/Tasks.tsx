// Every task in the notes, in one list: late, today, this week, later. Tick, put off, hand over, from the keyboard or
// the row itself. Yours first; Everyone shows the lot.

import { useEffect, useMemo, useRef, useState } from 'react';
import { plannedBy } from '../../../../shared/task-plan';
import { DEFAULT_FILTER, type TaskFilter } from '../../../../shared/tasks';
import { plural } from '../../../../shared/words';
import { groupNoDate, type PlanGroup } from '../../components/plan/plan';
import { openMenu, type MenuItem } from '../../components/Menu';
import { tasksStart } from '../../lib/openRules';
import * as A from '../../state/actions';
import { askInChat } from '../../state/chat';
import { showError } from '../../state/store';
import { openTaskDialog } from '../../state/taskDialogs';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import { Btn, Find, None, Part, Pick, PickOne, SheetPage, Tool, useMore, Wait } from '../kit/parts';
import { Board, BoardPicks, useBoard } from '../work/Board';
import { Jobs } from '../work/JobRows';
import { undoJob, useJobs, whenWords, type Job } from '../work/jobs';
import { saidTitle } from '../work/notes';
import { many } from './today/say';

const GROUPS: [PlanGroup, string][] = [
  ['late', 'Late'],
  ['today', 'Today'],
  ['week', 'The next seven days'],
  ['later', 'Later'],
  ['none', 'No day'],
  ['stale', 'From a while back'],
  ['earlier', 'Earlier'],
];
type Which = 'open' | 'late' | 'week' | 'none' | 'done';
type Whose = 'mine' | 'everyone' | 'others';
const read = <T extends string>(key: string, or: T): T => {
  try {
    return (localStorage.getItem(key) as T) || or;
  } catch {
    return or;
  }
};
const keep = (key: string, v: string) => {
  try {
    localStorage.setItem(key, v);
  } catch {
    // Remembering is a convenience.
  }
};

export function TasksSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const [which, setWhich] = useState<Which>('open');
  const [whose, setWhose] = useState<Whose>(() => read('d-tasks-whose', 'mine'));
  const [look, setLook] = useState<'list' | 'board'>(() => read('nv-tasks-layout', 'list'));
  const [narrow, setNarrow] = useState<Partial<TaskFilter>>({});
  const [query, setQuery] = useState('');
  const find = useRef<HTMLInputElement>(null);
  const filter = useMemo<TaskFilter>(() => ({ ...DEFAULT_FILTER, ...narrow, status: look === 'board' ? 'all' : which === 'done' ? 'done' : 'open', text: query }), [narrow, which, look, query]);
  const api = useJobs(filter);
  const { today } = api;

  // Opened from a count elsewhere (a project's, a person's, Today's late): the list opens on what was counted.
  useEffect(() => {
    const take = () => {
      const ask = A.takeTasksAsk();
      if (!ask) return;
      const s = tasksStart(ask);
      setNarrow(s.narrow);
      setWhich(s.when === 'late' ? 'late' : s.when === 'week' ? 'week' : s.when === 'none' ? 'none' : 'open');
      setWhose(s.ownership);
      setQuery('');
    };
    take();
    window.addEventListener('nv-tasks-ask', take);
    return () => window.removeEventListener('nv-tasks-ask', take);
  }, []);

  const everyone = () => whose === 'mine' && (setWhose('everyone'), keep('d-tasks-whose', 'everyone'));
  const owned = useMemo(() => (api.jobs ?? []).filter((j) => whose === 'everyone' || j.info.ownership === whose), [api.jobs, whose]);
  const jobs = useMemo(() => (which === 'late' || which === 'week' || which === 'none' ? owned.filter((j) => j.info.group === which) : owned), [owned, which]);
  const open = owned.filter((j) => !j.t.done);
  // Work with no day reads by where it is written, once there is enough of it.
  const bare = useMemo(() => {
    const part = which === 'done' ? [] : jobs.filter((j) => j.info.group === 'none');
    return part.length > 8 ? groupNoDate(part.map((j) => ({ ...j, projectName: j.t.projectName, title: j.t.title }))) : [];
  }, [jobs, which]);
  const [most, foot] = useMore(bare.length, `${which}${whose}${JSON.stringify(narrow)}${query}`, 40);
  const n = (g: PlanGroup) => open.filter((j) => j.info.group === g).length;
  const late = n('late');
  const forToday = open.filter((j) => j.info.group === 'today' || plannedBy(j.t.text, today)).length;

  const board = useBoard(api, owned);

  // ── Several at once ──
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const last = useRef<string | null>(null);
  const flat = useMemo(() => (look === 'board' ? owned : which === 'done' ? jobs : GROUPS.flatMap(([g]) => jobs.filter((j) => j.info.group === g))), [look, owned, jobs, which]);
  const choose = (key: string, shift: boolean) => {
    const from = flat.findIndex((j) => j.t.key === last.current);
    const to = flat.findIndex((j) => j.t.key === key);
    setChosen((was) => {
      const next = new Set(was);
      if (shift && from >= 0) for (const j of flat.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(j.t.key);
      else if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    last.current = key;
  };
  const pile = flat.filter((j) => chosen.has(j.t.key));
  const picked = pile.map((j) => j.t);
  const then = (run: () => unknown) => () => {
    void run();
    setChosen(new Set());
  };

  useEffect(() => {
    if (api.data) setBare(tab.id, !flat.length);
    if (focused && flat[0]) setGlance(tab.id, { path: flat[0].t.path, line: flat[0].t.line });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [which, whose, tab.id, !api.data, !!flat.length]);

  const facets = api.data?.facets;
  const within = narrow.project !== undefined ? (narrow.project ? facets?.projects.find((p) => p.path === narrow.project)?.name ?? A.titleOf(narrow.project) : 'No project') : narrow.person ? A.titleOf(narrow.person) : narrow.tag ? `#${narrow.tag}` : '';
  const narrowMenu = (): MenuItem[] => [
    ...(within ? [{ label: 'Everything', icon: 'close' as const, run: () => setNarrow({}) }, { separator: true as const }] : []),
    { heading: 'Project' },
    ...(facets?.projects ?? []).slice(0, 12).map((p) => ({ label: p.name, hint: String(p.count), run: () => setNarrow({ project: p.path }) })),
    ...(facets?.noProject ? [{ label: 'No project', hint: String(facets.noProject), run: () => setNarrow({ project: '' }) }] : []),
    ...(facets?.people.length ? [{ heading: 'Names' }, ...facets.people.slice(0, 10).map((p) => ({ label: p.name, hint: String(p.count), run: () => setNarrow({ person: p.path }) }))] : []),
    ...(facets?.tags.length ? [{ heading: 'Tag' }, ...facets.tags.slice(0, 10).map((t) => ({ label: `#${t.tag}`, hint: String(t.count), run: () => setNarrow({ tag: t.tag }) }))] : []),
  ];
  const menu = (): MenuItem[] => [
    { label: 'Plan my day', icon: 'sun', disabled: !api.canEdit, run: () => openTaskDialog({ kind: 'plan' }) },
    { label: 'Ask for a plan', icon: 'sparkle', run: () => askInChat(`Plan my day from today's tasks: what's first, what can slip, and what to chase.\n${flat.filter((j) => j.info.group === 'late' || j.info.group === 'today').map((j) => `- ${j.info.title} (${whenWords(j, today)})`).join('\n')}`) },
    { label: 'Finish the day', icon: 'check', disabled: !api.canEdit, run: () => openTaskDialog({ kind: 'shutdown' }) },
    { separator: true },
    { label: 'Some day', icon: 'clock', hint: facets?.plan?.someday ? String(facets.plan.someday) : undefined, run: () => setNarrow({ when: 'someday' }) },
    { label: 'Starting later', icon: 'calendar', hint: facets?.plan?.later ? String(facets.plan.later) : undefined, run: () => setNarrow({ when: 'later' }) },
    { separator: true },
    { label: 'Timeline', icon: 'timeline', run: () => A.openTimeline() },
  ];

  const list = (part: readonly Job[], name: string, limit?: number, where?: boolean) => <Jobs jobs={part} api={api} name={name} where={where} limit={limit} picked={chosen} onPick={choose} glance={tab.id} />;
  const says = !api.jobs ? ' ' : open.length ? `${late ? `${many(late, true)} late. ` : ''}${forToday ? `${many(forToday, true)} for today. ` : late ? 'Nothing new for today. ' : ''}${many(open.length, true)} open in all${within ? ` in ${within}` : ''}.` : 'Nothing open.';

  return (
    <SheetPage
      tab={tab}
      room={look === 'board' ? 'wide' : undefined}
      title="Tasks"
      lede={says}
      acts={<Btn kind="main" disabled={!api.canEdit} onClick={() => void window.nv.capture.show().catch(showError)}>New task</Btn>}
      tools={<Tool icon={look === 'list' ? 'grid' : 'list'} name={look === 'list' ? 'As a board' : 'As a list'} onClick={() => { const next = look === 'list' ? 'board' : 'list'; setLook(next); keep('nv-tasks-layout', next); }} />}
      menu={menu}
    >
      <div onKeyDown={(e) => {
        if (e.key === '/' && !(e.target as HTMLElement).closest('input')) {
          e.preventDefault();
          find.current?.focus();
        } else if (e.key === 'Escape' && picked.length) setChosen(new Set());
        else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(e.target as HTMLElement).closest('input')) {
          e.preventDefault();
          undoJob();
        }
      }}>
        {picked.length ? (
          <div className="d-bar" role="toolbar" aria-label={`${picked.length} selected`} data-picked>
            <b>{picked.length} selected</b>
            {look === 'board' && board.look.by !== 'project' && <Btn kind="quiet" onClick={(e) => openMenu(e.currentTarget, board.columns.filter((c) => c.facts).map((c) => ({ label: c.label, run: then(() => board.move(pile, c)) })))}>Move to</Btn>}
            <Btn kind="quiet" onClick={then(() => api.tickAll(picked))}>Done</Btn>
            <Btn kind="quiet" onClick={(e) => openMenu(e.currentTarget, api.days(picked).map((i) => ('run' in i && i.run ? { ...i, run: then(i.run) } : i)))}>Another day</Btn>
            <Btn kind="quiet" onClick={then(() => api.setWho(picked))}>Who does it</Btn>
            <span className="d-gap" />
            <Btn kind="quiet" onClick={() => setChosen(new Set(flat.map((j) => j.t.key)))}>All {flat.length}</Btn>
            <Btn kind="quiet" onClick={() => setChosen(new Set())}>None</Btn>
          </div>
        ) : (
          <div className="d-bar">
            {look === 'list' && <PickOne<Which> name="Which tasks" value={which} onChange={setWhich} of={[{ id: 'open', label: 'Open' }, ...(late ? [{ id: 'late' as const, label: 'Late', count: late }] : []), { id: 'week', label: 'This week', count: n('week') || undefined }, ...(n('none') ? [{ id: 'none' as const, label: 'No day', count: n('none') }] : []), { id: 'done', label: 'Done' }]} />}
            <Pick name="Whose" menu={() => (['mine', 'others', 'everyone'] as const).map((w) => ({ label: { mine: 'Mine', others: 'Other people’s', everyone: 'Everyone’s' }[w], icon: whose === w ? 'check' as const : undefined, run: () => (setWhose(w), keep('d-tasks-whose', w)) }))}>{{ mine: 'Mine', others: 'Other people’s', everyone: 'Everyone’s' }[whose]}</Pick>
            <Pick name="Where" menu={narrowMenu}>{within || 'Everywhere'}</Pick>
            {look === 'board' && <BoardPicks board={board} onPeople={everyone} />}
            <Find value={query} onChange={setQuery} placeholder="Find a task" box={find} />
          </div>
        )}
        {!api.jobs ? (
          <Wait />
        ) : look === 'board' ? (
          <Board api={api} board={board} jobs={owned} picked={chosen} onPick={(keys) => setChosen(new Set(keys))} glance={tab.id} />
        ) : which === 'done' ? (
          <Part name="Done" count={jobs.length}>{list(jobs, 'Done', 60)}</Part>
        ) : (
          GROUPS.map(([g, name]) => {
            const part = jobs.filter((j) => j.info.group === g);
            if (!part.length) return null;
            if (g === 'none' && bare.length > 0)
              return (
                <Part key={g} name={name} count={part.length}>
                  {bare.slice(0, most).map((x) => <div key={x.name} className="t-where"><h3>{saidTitle(x.name)}</h3>{list(x.items, saidTitle(x.name), 5, false)}</div>)}
                  {foot}
                </Part>
              );
            return <Part key={g} name={name} count={part.length}>{list(part, name, g === 'stale' ? 5 : 40)}</Part>;
          })
        )}
        {api.jobs && look === 'list' && !jobs.length && (
          <None title={query ? `No task says “${query}”.` : which === 'late' ? 'Nothing is late.' : which === 'week' ? 'Nothing in the next seven days.' : which === 'done' ? 'Nothing ticked yet.' : 'Nothing open.'} act={query || within || which !== 'open' ? <Btn onClick={() => (setQuery(''), setNarrow({}), setWhich('open'))}>Show every open task</Btn> : undefined}>
            {!query && which === 'open' && 'Write “- [ ]” before anything in a note and it shows here.'}
          </None>
        )}
        {picked.length === 0 && look === 'list' && jobs.length > 3 && <p className="d-said t-keys">With a task chosen: <kbd className="d-key">X</kbd> done, <kbd className="d-key">S</kbd> tomorrow, <kbd className="d-key">M</kbd> Monday, <kbd className="d-key">T</kbd> today, <kbd className="d-key">D</kbd> another day, <kbd className="d-key">F2</kbd> change the words. {plural(jobs.length, 'task')} here.</p>}
      </div>
    </SheetPage>
  );
}
