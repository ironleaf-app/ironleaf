// Every task in the notes: the numbers that matter first, the fortnight ahead, then the tasks themselves as a list, a board
// or a month. Yours first; what others have, and everybody's, are a press away.

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { daysApart, weekOf } from '../../../../shared/hub';
import { byWeek } from '../../../../shared/pace';
import { finishedDays, isAt, partOf, type TaskAt, waitersBy, waitersOf } from '../../../../shared/task-days';
import { plural } from '../../../../shared/words';
import { DEFAULT_FILTER, type Priority, type TaskFilter } from '../../../../shared/tasks';
import type { IconName } from '../../components/Icon';
import type { MenuItem } from '../../components/Menu';
import { tasksStart } from '../../lib/openRules';
import * as A from '../../state/actions';
import { askInChat } from '../../state/chat';
import { showError } from '../../state/store';
import { openTaskDialog } from '../../state/taskDialogs';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance, setWhole } from '../glance';
import { type Sum, Tally, Ways, Weeks } from '../kit/figures';
import { Btn, Find, Keys, None, type Order, Pick, SheetPage, Wait } from '../kit/parts';
import { briefly } from '../kit/words';
import { Board, BoardPicks, useBoard } from '../work/Board';
import { useJobs, useUndoKey, whenWords, type Job } from '../work/jobs';
import { PRESSING, pressingOf } from '../work/marks';
import { usePast } from '../work/past';
import { datedOf, spotOf, useAlong } from './tasks/along';
import { nameOf, pressingWords } from './tasks/bits';
import { Fortnight } from './tasks/Fortnight';
import { atWords, doneGroups, type GroupBy, GROUPED, openGroups, withinWords } from './tasks/groups';
import { inOrderOf, TaskList } from './tasks/List';
import { Month } from './tasks/Month';
import { NearTask } from './tasks/Near';
import { Picked } from './tasks/Picked';
import { usePile } from './tasks/pile';
import { keep, kept } from './view/book';

type Whose = 'mine' | 'everyone' | 'others';
type Look = 'list' | 'board' | 'month';
const WHOSE: Record<Whose, string> = { mine: 'Yours', others: 'Waiting on others', everyone: 'Everyone’s' };
const WAYS: { id: Look; label: string; icon: IconName }[] = [{ id: 'list', label: 'List', icon: 'list' }, { id: 'board', label: 'Board', icon: 'board' }, { id: 'month', label: 'Month', icon: 'calendar' }];

const PUT_OFF: [string, string][] = [['X', 'done'], ['T', 'today'], ['S', 'tomorrow'], ['M', 'Monday'], ['D', 'another day']];
const KEYS: Record<Look, [string, string][]> = {
  list: [['/', 'find'], ['↑ ↓', 'move'], ['Enter', 'open'], ...PUT_OFF, ['Alt ← →', 'a day earlier or later'], ['F2', 'change the words'], ['Ctrl click', 'choose several']],
  board: [['/', 'find'], ['↑ ↓ ← →', 'move'], ['Enter', 'look at it'], ...PUT_OFF, ['Alt ← →', 'another column'], ['Alt ↑ ↓', 'up or down'], ['F2', 'change the words'], ['Ctrl click', 'choose several']],
  month: [['/', 'find'], ['← →', 'move'], ['Enter', 'look at it'], ['X', 'done'], ['Alt ← → ↑ ↓', 'another day'], ['Page Up', 'the month before'], ['Page Down', 'the month after']],
};

/** How the page is laid out and narrowed, kept on this PC. What a count elsewhere asked for is not. */
interface Bar {
  whose: Whose;
  look: Look;
  by: GroupBy;
  project?: string;
  pressing?: Priority | 'none';
}
const BAR = 'nv-tasks-bar';
/** Before 7.2 two of these had a place of their own. */
const was = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const barNow = (): Bar => ({ whose: (was('d-tasks-whose') as Whose) ?? 'mine', look: was('nv-tasks-layout') === 'board' ? 'board' : 'list', by: 'when', ...kept<Partial<Bar>>(BAR, {}) });

export function TasksSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const [bar, setBar] = useState<Bar>(barNow);
  const set = (patch: Partial<Bar>) => {
    const next = { ...bar, ...patch };
    setBar(next);
    keep(BAR, next);
  };
  const { whose, look, by, pressing } = bar;
  const [at, setAt] = useState<TaskAt>('');
  const [narrow, setNarrow] = useState<Partial<TaskFilter>>(() => (bar.project !== undefined ? { project: bar.project } : {}));
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<Order | undefined>(undefined);
  const [allDone, setAllDone] = useState(false);
  const filter = useMemo<TaskFilter>(() => ({ ...DEFAULT_FILTER, ...narrow, status: 'all', text: query }), [narrow, query]);
  const api = useJobs(filter);
  const { today } = api;
  const along = useAlong(api);
  const past = usePast();

  // Opened from a count elsewhere (a project's, a person's, Today's late): the list opens on what was counted.
  useEffect(() => {
    const take = () => {
      const ask = A.takeTasksAsk();
      if (!ask) return;
      const s = tasksStart(ask);
      setNarrow(s.narrow);
      setAt(!s.when || s.when === 'any' || s.when === 'earlier' ? '' : s.when);
      setBar((b) => ({ ...b, whose: s.ownership, pressing: undefined, look: ask.look ?? (ask.by || b.look === 'month' || (b.look === 'board' && s.when === 'done') ? 'list' : b.look), by: ask.by ?? b.by }));
      setQuery('');
      setOrder(undefined);
    };
    take();
    window.addEventListener('nv-tasks-ask', take);
    return () => window.removeEventListener('nv-tasks-ask', take);
  }, []);

  const project = (path: string | undefined) => (setNarrow(path === undefined ? {} : { project: path }), set({ project: path }));
  const everyone = () => whose === 'mine' && set({ whose: 'everyone' });

  // ── What is on the page ──
  const owned = useMemo(() => (api.jobs ?? []).filter((j) => (whose === 'everyone' || j.info.ownership === whose) && (!pressing || (pressingOf(j.t) ?? 'none') === pressing)), [api.jobs, whose, pressing]);
  const doneOn = useMemo(() => finishedDays(owned.map((j) => j.t), past?.finished ?? []), [owned, past]);
  const { left, count, doneWeek, weeks } = useMemo(() => {
    const left = owned.filter((j) => !j.t.done);
    const count = new Map<string, number>();
    for (const j of left) ((p) => count.set(p, (count.get(p) ?? 0) + 1))(partOf(datedOf(j), today));
    const monday = weekOf(today)[0];
    const days = [...doneOn.values()];
    return { left, count, doneWeek: days.filter((d) => d >= monday).length, weeks: byWeek(days.map((iso) => ({ iso })), today, 8, past?.since) };
  }, [owned, doneOn, today, past]);
  const n = (part: string) => count.get(part) ?? 0;
  const shown = useMemo(() => owned.filter((j) => isAt(at, datedOf(j), today)), [owned, at, today]);
  const by1 = whose === 'mine' && by === 'person' ? 'when' : by;
  const groups = useMemo(() => {
    const late = shown.filter((j) => partOf(datedOf(j), today) === 'late');
    const unread = api.canEdit ? shown.filter((j) => partOf(datedOf(j), today) === 'none' && api.sayDay(j.t)) : [];
    return at === 'done'
      ? doneGroups(shown, (j) => doneOn.get(j.t.key), today, allDone)
      : openGroups({ jobs: shown, at, by: by1, today, project: narrow.project || undefined }).map((g) => (g.id === 'late' && api.canEdit && late.length > 1 ? { ...g, acts: <Btn kind="quiet" onClick={() => api.setDue(late.map((j) => j.t), today)}>Move them all to today</Btn> } : g.id === 'none' && unread.length > 1 ? { ...g, acts: <Btn kind="quiet" title="Each has a day in its words, like “deadline 12 Jan”" onClick={() => api.giveSaid(unread.map((j) => j.t))}>Give {unread.length} the day they say</Btn> } : g));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, at, by1, today, doneOn, allDone, narrow.project, api.canEdit]);
  const waiting = useMemo(() => waitersBy(api.data?.tasks ?? []), [api.data]);
  const bySpot = useMemo(() => new Map((api.jobs ?? []).map((j) => [spotOf(j), j])), [api.jobs]);
  const finished = (j: Job) => doneOn.get(j.t.key);
  const waits = (j: Job) => waitersOf(j.t.text, waiting).length;
  const parentOf = (j: Job) => (j.t.parentLine === undefined ? undefined : bySpot.get(`${j.t.path}:${j.t.parentLine}`));

  // A list is of what is open; a board and a month show what is done too.
  const shownOn = at ? shown : owned;
  const board = useBoard(api, shownOn, doneOn);

  // ── Several at once ──
  const flat = useMemo(() => (look === 'list' ? ((all) => (order ? inOrderOf(all, order) : all))(groups.flatMap((g) => g.jobs)) : owned), [look, groups, owned, order]);
  const { chosen, choose, setChosen, pile } = usePile(flat);

  // A board and a month take the whole desk, so what is beside a list elsewhere is beside them here.
  const [open, setOpen] = useState<{ path: string; line: number } | null>(null);
  const side = useRef<HTMLElement>(null);
  const openIt = useCallback((j: Job, keys: boolean) => {
    setOpen((was) => (was && !keys && was.path === j.t.path && was.line === j.t.line ? null : { path: j.t.path, line: j.t.line }));
    if (keys) requestAnimationFrame(() => side.current?.querySelector<HTMLElement>('.d-look-name')?.focus());
  }, []);
  const shut = () => {
    const at = open && document.activeElement && side.current?.contains(document.activeElement) ? api.jobs?.find((j) => j.t.path === open.path && j.t.line === open.line) : undefined;
    setOpen(null);
    if (at) document.querySelector<HTMLElement>(`.tk-page [data-id="${CSS.escape(at.t.key)}"]:is(button), .tk-page [data-id="${CSS.escape(at.t.key)}"] .rc-open`)?.focus();
  };

  const whole = look !== 'list';
  useEffect(() => (setWhole(tab.id, whole), () => setWhole(tab.id, false)), [tab.id, whole]);
  useEffect(() => {
    if (api.data) setBare(tab.id, !flat.length, !!query.trim());
    if (focused && flat[0]) setGlance(tab.id, { path: flat[0].t.path, line: flat[0].t.line });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, whose, tab.id, !api.data, !!flat.length]);

  const undoKey = useUndoKey(focused);

  // ── The bar ──
  const facets = api.data?.facets;
  const within = withinWords(narrow, facets?.projects ?? []);
  const narrowMenu = (): MenuItem[] => [
    ...(within ? [{ label: 'Everything', icon: 'close' as const, run: () => project(undefined) }, { separator: true as const }] : []),
    { heading: 'Project' },
    ...(facets?.projects ?? []).slice(0, 12).map((p) => ({ label: p.name, hint: String(p.count), checked: narrow.project === p.path, run: () => project(p.path) })),
    ...(facets?.noProject ? [{ label: 'No project', hint: String(facets.noProject), checked: narrow.project === '', run: () => project('') }] : []),
    ...(facets?.people.length ? [{ heading: 'Names' }, ...facets.people.slice(0, 10).map((p) => ({ label: p.name, hint: String(p.count), checked: narrow.person === p.path, run: () => setNarrow({ person: p.path }) }))] : []),
    ...(facets?.tags.length ? [{ heading: 'Tag' }, ...facets.tags.slice(0, 10).map((t) => ({ label: `#${t.tag}`, hint: String(t.count), checked: narrow.tag === t.tag, run: () => setNarrow({ tag: t.tag }) }))] : []),
  ];
  const marked = pressing !== undefined || left.some((j) => pressingOf(j.t));
  const menu = (): MenuItem[] => [
    { label: 'Plan my day', icon: 'sun', disabled: !api.canEdit, run: () => openTaskDialog({ kind: 'plan' }) },
    { label: 'Ask for a plan', ai: true, icon: 'sparkle', run: () => askInChat(`Plan my day from today's tasks: what's first, what can slip, and what to chase.\n${left.filter((j) => ['late', 'today'].includes(partOf(datedOf(j), today))).map((j) => `- ${j.info.title} (${whenWords(j, today)})`).join('\n')}`) },
    { label: 'Finish the day', icon: 'check', disabled: !api.canEdit, run: () => openTaskDialog({ kind: 'shutdown' }) },
    { separator: true },
    { label: 'Some day', icon: 'clock', hint: facets?.plan?.someday ? String(facets.plan.someday) : undefined, checked: narrow.when === 'someday', run: () => setNarrow({ when: 'someday' }) },
    { label: 'Starting later', icon: 'calendar', hint: facets?.plan?.later ? String(facets.plan.later) : undefined, checked: narrow.when === 'later', run: () => setNarrow({ when: 'later' }) },
    { separator: true },
    { label: 'Timeline', icon: 'timeline', run: () => A.openTimeline() },
  ];
  const clear = () => (setQuery(''), setNarrow({}), setAt(''), set({ project: undefined, pressing: undefined }));

  const sums: Sum<string>[] = [
    ...(n('late') ? [{ id: 'late', n: n('late'), label: 'late', tone: 'late' as const }] : []),
    { id: 'today', n: n('today'), label: 'for today' },
    { id: 'week', n: n('week'), label: 'next 7 days' },
    ...(n('later') ? [{ id: 'later', n: n('later'), label: 'later' }] : []),
    ...(n('stale') ? [{ id: 'stale', n: n('stale'), label: 'from a while back' }] : []),
    ...(n('none') ? [{ id: 'none', n: n('none'), label: 'with no day' }] : []),
    { id: 'done', n: doneWeek, label: 'done this week', draw: weeks.length > 1 && <Weeks of={weeks} height={38} name="Tasks done" /> },
  ];
  const onKeyDown = (e: KeyboardEvent) => {
    const typing = !!(e.target as HTMLElement).closest('input, textarea');
    if (e.key === 'Escape' && !typing && pile.length) setChosen();
    else if (e.key === 'Escape' && !typing && open) shut();
    else undoKey(e);
  };
  const older = at === 'done' ? shown.length - groups.reduce((sum, g) => sum + g.jobs.length, 0) : 0;
  // Looked for and not there: nothing is said of the rest, and nothing offered that wouldn't show.
  const missed = !shown.length && !!(query.trim() || pressing);
  const nothing = !api.jobs ? null : at === 'done' ? !groups.length : !left.length && !api.canEdit ? true : !shown.length && (!!query || !!pressing || at === 'late' || at === 'stale' || (!left.length && !doneOn.size));

  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="tk-page"
      title="Tasks"
      lede={api.jobs && !missed ? leadSays(left, today, within) : ' '}
      acts={<Btn kind="main" disabled={!api.canEdit} onClick={() => void window.nv.capture.show().catch(showError)}>New task</Btn>}
      menu={menu}
    >
      <div onKeyDown={onKeyDown}>
        {!api.jobs ? (
          <Wait lines={8} name="Reading your tasks" />
        ) : (
          <>
            {owned.length > 0 && <Tally name="Your tasks in numbers" value={at} onChange={(id) => (setAt(at === id ? '' : id), setAllDone(false), look === 'board' && id === 'done' && set({ look: 'list' }))} of={sums} />}
            {look !== 'month' && left.length > 0 && at !== 'done' && <Fortnight jobs={left} done={[...doneOn.values()].filter((d) => d === today).length} api={api} along={along} at={at} onAt={setAt} low={look === 'board'} />}
            <div className="d-bar tk-bar" data-look={look}>
              <Find value={query} onChange={setQuery} placeholder="Find a task" onDown={() => document.querySelector<HTMLElement>('[data-front] .tk-page :is(.tk-list .d-row-main, .rc-open, .rc-on-day)')?.focus()} />
              <Pick name="Whose" menu={() => (Object.keys(WHOSE) as Whose[]).map((w) => ({ label: WHOSE[w], checked: whose === w, run: () => set({ whose: w }) }))}>{WHOSE[whose]}</Pick>
              <Pick name="Where" menu={narrowMenu}>{within || 'Everywhere'}</Pick>
              {marked && <Pick name="How pressing" menu={() => [{ label: 'However pressing', checked: !pressing, run: () => set({ pressing: undefined }) }, { separator: true }, ...PRESSING.map(([p, label]) => ({ label, checked: pressing === (p ?? 'none'), hint: String(left.filter((j) => pressingOf(j.t) === p).length || ''), run: () => set({ pressing: p ?? 'none' }) }))]}>{pressing ? pressingWords(pressing === 'none' ? null : pressing) : 'However pressing'}</Pick>}
              {look === 'list' && at !== 'done' && <Pick name="In groups" menu={() => (Object.keys(GROUPED) as GroupBy[]).map((k) => ({ label: GROUPED[k], checked: !order && by1 === k, run: () => (set({ by: k, ...(k === 'person' && whose === 'mine' && { whose: 'everyone' }) }), setOrder(undefined)) }))}>{order ? 'In one list' : GROUPED[by1]}</Pick>}
              {look === 'board' && <BoardPicks board={board} onPeople={everyone} />}
              <span className="d-gap" />
              <Ways value={look} onChange={(v) => (set({ look: v }), setChosen(), v !== 'list' && at === 'done' && setAt(''))} of={WAYS} />
            </div>
            {missed ? null : look === 'list' ? (
              <TaskList groups={groups} order={order} onOrder={setOrder} api={api} along={along} without={order ? undefined : ({ when: undefined, project: 'place', person: 'who', priority: 'pressing' } as const)[by1]} waits={waits} partOf={parentOf} doneOn={finished} picked={chosen} onPick={choose} glance={tab.id} />
            ) : (
              <div className="tk-spread" data-open={!!open || undefined}>
                {look === 'board' ? (
                  <Board api={api} board={board} jobs={shownOn} picked={chosen} onPick={setChosen} waits={waits} partOf={parentOf} doneOn={finished} open={open ? `${open.path}:${open.line}` : undefined} onOpen={openIt} />
                ) : (
                  <Month jobs={shownOn} api={api} project={narrow.project || undefined} onOpen={openIt} />
                )}
                {open && <aside ref={side} className="tk-aside d-scroll" aria-label="The task"><NearTask {...open} onShow={setOpen} onClose={shut} /></aside>}
              </div>
            )}
            {older > 0 && <Btn kind="quiet" className="tk-older" onClick={() => setAllDone(true)}>{older} more, done before that</Btn>}
            {nothing && (look !== 'board' || missed) && (
              <None title={query ? `No task says “${query}”.` : at === 'done' ? 'Nothing ticked this week yet.' : at ? `Nothing here: ${atWords(at, today).toLocaleLowerCase('en-AU')}.` : 'Nothing open.'} act={query || within || at || pressing ? <Btn onClick={clear}>Show every open task</Btn> : undefined}>
                {!query && !at && !within && 'Write “- [ ]” before anything in a note and it shows here.'}
              </None>
            )}
            {pile.length > 0 && <Picked pile={pile} of={flat} api={api} onPick={setChosen} moveTo={look === 'board' && board.look.by !== 'project' ? () => board.columns.filter((c) => c.facts).map((c) => ({ label: c.label, run: () => board.move(pile, c) })) : undefined} />}
            {left.length > 0 && at !== 'done' && <Keys of={KEYS[look]} />}
          </>
        )}
      </div>
    </SheetPage>
  );
}

/** What the numbers don't say: the one that has waited longest, or what comes next. */
function leadSays(open: readonly Job[], today: string, within: string): string {
  const said = (j: Job) => `“${briefly(nameOf(j), 80).replace(/[.!?]+$/, '')}”`;
  const put = inOrderOf(open.filter((j) => j.t.due), { by: 'when' });
  const late = put.filter((j) => partOf(datedOf(j), today) === 'late');
  const next = put.find((j) => partOf(datedOf(j), today) === 'today') ?? put.find((j) => j.t.due! > today);
  const where = within ? `In ${within}. ` : '';
  if (!open.length) return `${where}Nothing is open.`;
  // Older ones have waited longer still: they have a figure of their own, and it isn't said twice.
  if (late.length) return open.some((j) => partOf(datedOf(j), today) === 'stale') ? `${where}${said(late[0])} is ${plural(daysApart(late[0].t.due!, today), 'day')} late.` : `${where}${said(late[0])} has waited longest, ${((d) => (d === 1 ? 'a day' : `${d} days`))(daysApart(late[0].t.due!, today))} now.`;
  if (!next) return `${where}Nothing has a day on it yet.`;
  const when = whenWords(next, today);
  return `${where}Next is ${said(next)}, ${/^(Today|Tomorrow)/.test(when) ? when.toLowerCase() : next.t.due === today ? `at ${when}` : `on ${when}`}.`;
}
