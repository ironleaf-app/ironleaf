// Meetings: what is coming, what was agreed, and whether it is getting done. A list, a week by the hour, or a month; and
// across all of them what is still open, what was decided and what was asked. The next one is made ready here.

import { useEffect, useMemo, useRef, useState } from 'react';
import { weekOf } from '../../../../shared/hub';
import { halfHours, hoursByWeek } from '../../../../shared/meeting-sums';
import type { PrepPack } from '../../../../shared/work-meetings';
import type { IconName } from '../../components/Icon';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { runCommand } from '../../state/commands';
import { setWorkspace } from '../../state/layout';
import { useWaitingMeetings } from '../../state/meetingJob';
import { setModule } from '../../state/modules';
import { openNotesFolder, openTypePage } from '../../state/noteTypes';
import { showError, useApp } from '../../state/store';
import { useWork } from '../../state/workModules';
import * as W from '../../state/workspace';
import type { TabState } from '../../state/workspace';
import { takeMeetingsProject, takeNewMeeting } from '../../views/modules/work/meetingsAsk';
import { setBare, setGlance, setWhole } from '../glance';
import { type Sum, Tally, Ways, Weeks } from '../kit/figures';
import { Btn, Find, Keys, None, type Order, Part, Pick, PickOne, SheetPage, usePageKeys, Wait } from '../kit/parts';
import { useJobs } from '../work/jobs';
import { isPrep, PrepRows } from './meeting/Prep';
import { dayWords, listWords, midDay } from './meeting/say';
import { meetingActs } from './meetings/acts';
import { AgreedAll, AgreedBeside } from './meetings/Agreed';
import { Calendar } from './meetings/Calendar';
import { hayOf, useMeetings, type Meet, type Meeting } from './meetings/data';
import { List } from './meetings/List';
import { AllQuestions, type Asked, Decisions, Questions, Regular } from './meetings/Lists';
import { NewMeeting } from './meetings/New';
import { keep as remember, kept } from './view/book';

type View = 'meetings' | 'agreed' | 'decisions' | 'questions' | 'regular';
const VIEWS: { id: View; label: string }[] = [{ id: 'meetings', label: 'Meetings' }, { id: 'agreed', label: 'Agreed' }, { id: 'decisions', label: 'Decisions' }, { id: 'questions', label: 'Questions' }, { id: 'regular', label: 'Regular' }];
type Way = 'list' | 'week' | 'month';
const WAYS: { id: Way; label: string; icon: IconName }[] = [{ id: 'list', label: 'List', icon: 'list' }, { id: 'week', label: 'Week', icon: 'calendar' }, { id: 'month', label: 'Month', icon: 'grid' }];
/** A number at the top that was pressed: the page shows just what it counts. */
type Counted = 'today' | 'week' | 'open' | 'decided' | 'asked' | 'hours';
const STEP = 24;

/** What is open with the people of one coming meeting. */
function Ready({ m, today, limit }: { m: Meeting & { note: Meet }; today: string; limit: number }) {
  const { data, error } = useWork<PrepPack>('meetings', 'prep', [m.note.path]);
  if (error || (data && !isPrep(data))) return <p className="d-said">Nothing is open with {m.people.length ? listWords(m.people) : 'anyone coming'}.</p>;
  return data ? <PrepRows path={m.note.path} pack={data} today={today} limit={limit} /> : <Wait lines={2} />;
}

/** Everyone met, the most often first. */
function peopleIn(meetings: readonly Meeting[]): { name: string; n: number }[] {
  const by = new Map<string, { name: string; n: number }>();
  for (const m of meetings) for (const name of m.people) by.set(name.toLowerCase(), { name, n: (by.get(name.toLowerCase())?.n ?? 0) + 1 });
  return [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

export function MeetingsSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const { view, error, coming, were, lately } = useMeetings();
  const toKeep = useWaitingMeetings();
  const api = useJobs();
  const part = tab.section ?? tab.path?.split('#')[1];
  const at = (VIEWS.find((v) => v.id === part)?.id ?? 'meetings') as View;
  /** Asked for as a week or a month ("Meetings by month"), until it is laid out another way here. */
  const askedWay = WAYS.find((w) => w.id === part)?.id;
  const [way, setWay] = useState<Way>(() => askedWay ?? kept<Way>('nv-meetings-way', 'list'));
  const [counted, setCounted] = useState<Exclude<Counted, 'open'> | null>(null);
  const [order, setOrder] = useState<Order | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [project, setProject] = useState<string | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [making, setMaking] = useState<{ project?: string; at?: { day: string; time: string } } | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const [shown, setShown] = useState(STEP);
  const find = useRef<HTMLInputElement>(null);
  const beside = useRef<HTMLDivElement>(null);
  const page = usePageKeys(focused, (e) => {
    if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea')) (e.preventDefault(), find.current?.focus());
  });
  const today = view?.today ?? '';
  const show = (section: View, count: typeof counted = null) => {
    setCounted(count);
    setWorkspace((ws) => W.setTabSection(ws, tab.id, section));
  };

  useEffect(() => {
    if (askedWay) (setWay(askedWay), setCounted(null));
  }, [askedWay]);
  // Asked for from a project: only its meetings, or a new one for it.
  useEffect(() => {
    const take = () => {
      const [only, fresh] = [takeMeetingsProject(), takeNewMeeting()];
      if (only) setProject(only);
      if (fresh) setMaking(fresh);
    };
    take();
    window.addEventListener('nv-meetings-project', take);
    return () => window.removeEventListener('nv-meetings-project', take);
  }, []);
  useEffect(() => setShown(STEP), [query, project, person, at, counted, order]);

  const words = useMemo(() => query.trim().toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const fits = (m: Meeting) =>
    (!project || (m.note?.projectPath ?? m.series?.projectPath) === project) &&
    (!person || [...m.people, ...(m.note?.actions.map((a) => a.who ?? '') ?? [])].some((p) => p.toLowerCase() === person.toLowerCase())) &&
    words.every((w) => hayOf(m).includes(w));
  const all = useMemo(() => [...coming, ...were], [coming, were]);
  const inWeek = (m: Meeting) => m.day >= weekOf(today)[0] && m.day <= weekOf(today)[6] && m.note?.dated !== false;
  const inCount = (m: Meeting) => (counted === 'today' ? m.day === today && inWeek(m) : counted === 'week' ? inWeek(m) : true);
  const next = coming.filter((m) => fits(m) && inCount(m));
  const past = were.filter((m) => fits(m) && inCount(m));
  const fit = [...next, ...past];
  const paths = new Set(fit.flatMap((m) => (m.note ? [m.note.path] : [])));
  const open = (api.jobs ?? []).filter((j) => paths.has(j.t.path));
  const asked = fit.flatMap((m): Asked[] => (m.note ? m.note.questions.map((q) => ({ m: m.note!, q })) : []));
  const unanswered = asked.filter((x) => !x.q.answered);
  const notes = fit.flatMap((m) => (m.note ? [m.note] : [])).sort((a, b) => b.date.localeCompare(a.date));
  const month = today.slice(0, 7);

  // The numbers count every meeting that fits the filters, whichever of them is pressed.
  const fitting = all.filter(fits);
  const fitPaths = new Set(fitting.flatMap((m) => (m.note ? [m.note.path] : [])));
  const stillOpen = (api.jobs ?? []).filter((j) => fitPaths.has(j.t.path));
  const late = stillOpen.filter((j) => j.info.group === 'late' || j.info.group === 'stale').length;
  const decidedNow = fitting.reduce((n, m) => n + (m.note?.dated && m.day.slice(0, 7) === month ? m.note.decisions.length : 0), 0);
  const waiting = fitting.reduce((n, m) => n + (m.note?.questions.filter((q) => !q.answered).length ?? 0), 0);
  const weeks = hoursByWeek(lately.filter(fits), today);
  const hours = weeks.at(-1)?.n ?? 0;

  const first = coming[0];
  // Beside the list: the next meeting's note, else the last one's, until the pointer or the keys go to another.
  const near = (next.find((m) => m.note)?.note ?? past.find((m) => m.note)?.note)?.path;
  // A tab with nothing in it lists nothing to look at, nor anything a key could walk.
  const nothing = at === 'agreed' ? !!api.jobs && !open.length : at === 'questions' ? !asked.length : at === 'regular' ? !!view && !view.series.length : at === 'decisions' ? !notes.some((m) => m.decisions.length) : false;
  const look = (path: string) => setGlance(tab.id, { path });
  const glance = (m: Meeting) => m.note && look(m.note.path);
  const whole = at === 'meetings' && way !== 'list';
  useEffect(() => {
    if (view) setBare(tab.id, !near || nothing);
    if (focused && near) setGlance(tab.id, { path: near });
  }, [tab.id, !!view, focused, near, nothing]); // eslint-disable-line react-hooks/exhaustive-deps
  // Seven days by the hour want the whole desk.
  useEffect(() => (setWhole(tab.id, whole), () => setWhole(tab.id, false)), [tab.id, whole]);

  const getReady = (m: Meeting) => {
    setReady(m.key);
    requestAnimationFrame(() => beside.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const acts = view && meetingActs(view, canEdit, at === 'meetings' && way === 'list' ? getReady : undefined);
  const sheet = next.find((m): m is Meeting & { note: Meet } => !!m.note && (!ready || m.key === ready));

  const value: Counted | null = at === 'agreed' ? 'open' : counted;
  const press = (id: Counted) => {
    const off = value === id;
    if (off) (show('meetings'), id === 'hours' && setWay('list'));
    else if (id === 'hours') (setWay('week'), show('meetings', id));
    else if (id === 'open') show('agreed');
    else if (id === 'decided') show('decisions', id);
    else if (id === 'asked') show('questions', id);
    else (setWay('list'), show('meetings', id));
  };
  const thisWeek = view ? fitting.filter(inWeek) : [];
  const sums: Sum<Counted>[] = [
    { id: 'today', n: thisWeek.filter((m) => m.day === today).length, label: 'today' },
    { id: 'week', n: thisWeek.length, label: 'this week' },
    ...(stillOpen.length ? [{ id: 'open' as const, n: stillOpen.length, label: late ? `still open, ${late}\u00a0late` : 'agreed and still open' }] : []),
    ...(decidedNow ? [{ id: 'decided' as const, n: decidedNow, label: 'decided this month' }] : []),
    ...(waiting ? [{ id: 'asked' as const, n: waiting, label: waiting === 1 ? 'question waiting' : 'questions waiting' }] : []),
    ...(hours || weeks.length > 1 ? [{ id: 'hours' as const, n: halfHours(hours), label: 'hours this week', draw: weeks.length > 1 && <Weeks of={weeks} height={38} name="Hours in meetings" />, title: 'A meeting whose end isn’t written down counts as an hour' }] : []),
  ];

  const pageMenu = (): MenuItem[] => [
    { label: 'Show as a table', icon: 'table', run: () => openTypePage('meeting', 'tab', { asTable: true }) },
    { label: 'Show the folder', icon: 'folder', disabled: !view, run: () => view && openNotesFolder(view.folder) },
    { label: 'Add some from a file', ai: true, icon: 'file', disabled: !canEdit || !view, run: () => void import('../../views/modules/recordActions').then((r) => r.addFromFiles('Meetings', view!.folder, 'add the meetings they hold as notes of their own, each with its day, its people, what was decided and what was agreed, and keep each file with its meeting.')) },
    { separator: true },
    { label: 'Get me ready for each meeting', checked: !!view?.prepOn, run: () => void setModule('meetings', true).then(() => setModule('meetings', !view?.prepOn, 'prep')).catch(showError) },
    { label: 'Keep regular meetings', checked: !!view?.seriesOn, run: () => void setModule('meetings', true).then(() => setModule('meetings', !view?.seriesOn, 'series')).catch(showError) },
  ];
  const narrowed = words.length > 0 || !!project || !!person || counted === 'today' || counted === 'week';
  const clear = () => (setQuery(''), setProject(null), setPerson(null), setCounted(null));
  const none = (
    <None
      title={counted === 'today' && !words.length && !project && !person ? 'Nothing on today.' : narrowed ? 'Nothing here matches.' : at === 'regular' ? 'No regular meetings yet.' : at === 'agreed' ? 'Nothing agreed is still open.' : at === 'decisions' ? 'Nothing decided in a meeting yet.' : at === 'questions' ? 'No questions from meetings yet.' : 'No meetings yet.'}
      act={narrowed ? <Btn onClick={clear}>Show them all</Btn> : at === 'meetings' && canEdit && <Btn onClick={() => setMaking({})}>New meeting</Btn>}
    >
      {!narrowed && {
        meetings: 'One you record, write down or have in a connected calendar shows up here.',
        agreed: 'What somebody said they would do, in the notes of a meeting, stands here until it is ticked off.',
        decisions: 'What was settled, under Decisions in the notes of a meeting, is gathered here.',
        questions: 'What was asked and not answered, under Questions in the notes of a meeting, is gathered here.',
        regular: 'A meeting held every week or two is kept here as one, with what is left over from the last.',
      }[at]}
    </None>
  );
  const people = useMemo(() => peopleIn(all), [all]);
  const projects = useMemo(() => {
    const n = new Map<string, number>();
    for (const m of all) { const p = m.note?.projectPath ?? m.series?.projectPath; if (p) n.set(p, (n.get(p) ?? 0) + 1); }
    return [...n].map(([path, count]) => ({ path, count, name: view?.projects.find((p) => p.path === path)?.name ?? A.titleOf(path) })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [all, view]);
  const nameOf = (path: string) => projects.find((p) => p.path === path)?.name ?? view?.projects.find((p) => p.path === path)?.name ?? A.titleOf(path);
  const anything = !!view && (all.length > 0 || view.series.length > 0);

  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="pp-page"
      title="Meetings"
      lede={!view ? ' ' : first || anything ? (
        <>
          {first ? <>Next is {first.name}, {midDay(dayWords(first.day, today))}{first.time && ` at ${first.time}`}.</> : 'Nothing is coming up.'}
          {toKeep.length > 0 && <> {toKeep.length === 1 ? 'One is written up and waiting for you to keep it.' : `${toKeep.length} are written up and waiting for you to keep them.`} <button type="button" className="d-link" title={A.titleOf(toKeep[0])} onClick={(e) => A.openPath(toKeep[0], { where: A.whereOf(e) })}>{toKeep.length === 1 ? 'Open it' : 'Open the latest'}</button></>}
        </>
      ) : undefined}
      acts={canEdit ? <><Btn onClick={() => setMaking({})} disabled={!view}>New meeting</Btn><Btn kind="main" onClick={() => runCommand('record-meeting')}>Record</Btn></> : undefined}
      menu={pageMenu}
      scroll={page}
    >
      {!view || !acts ? error ? <None title="Your meetings couldn’t be read.">{error}</None> : <Wait lines={7} name="Your meetings" /> : (
        <>
          {anything && <Tally<Counted> name="Your meetings in numbers" value={value ?? ('' as 'today')} onChange={press} of={sums} />}
          <div className="d-bar">
            {(all.length > 3 || narrowed) && <Find value={query} onChange={setQuery} placeholder="Find a meeting" box={find} />}
            {anything && <PickOne<View> name="What to show" value={at} onChange={(v) => show(v)} of={VIEWS.filter((v) => v.id !== 'regular' || view.seriesOn)} />}
            {people.length > 1 && <Pick name="With" menu={() => [{ label: 'Anyone', checked: !person, run: () => setPerson(null) }, { separator: true }, ...people.slice(0, 24).map((p) => ({ label: p.name, hint: String(p.n), checked: p.name === person, run: () => setPerson(p.name) }))]}>{person ? `With ${person}` : 'With anyone'}</Pick>}
            {(projects.length > 0 || project) && <Pick name="For" menu={() => [{ label: 'Any project', checked: !project, run: () => setProject(null) }, { separator: true }, ...projects.map((p) => ({ label: p.name, hint: String(p.count), checked: p.path === project, run: () => setProject(p.path) }))]}>{project ? `For ${nameOf(project)}` : 'For any project'}</Pick>}
            <span className="d-gap" />
            {at === 'meetings' && <Ways value={way} onChange={(v) => (setWay(v), askedWay ? show('meetings') : setCounted(null), remember('nv-meetings-way', v))} of={WAYS} />}
          </div>
          {at === 'agreed' ? (open.length ? <AgreedAll jobs={open} api={api} me={api.me ?? 'You'} meetings={fit} today={today} glance={tab.id} /> : none)
            : at === 'decisions' ? <Decisions meetings={counted === 'decided' ? notes.filter((n) => n.dated && n.date.slice(0, 7) === month) : notes} today={today} canEdit={canEdit} near={look} project={{ at: project, nameOf, pick: setProject }} none={none} />
            : at === 'regular' ? <Regular view={view} were={were} canEdit={canEdit} none={none}><List coming={next.filter((m) => m.note?.series).slice(0, 6)} were={past.filter((m) => m.note?.series).slice(0, shown)} today={today} acts={acts} words={words} order={{ by: 'when' }} near={glance} /></Regular>
            : at === 'questions' ? (asked.length ? <AllQuestions asked={asked} every={counted !== 'asked'} today={today} next={coming} canEdit={canEdit} near={look} /> : none)
            : way !== 'list' ? <Calendar way={way} view={view} fits={fits} acts={acts} near={glance} onNew={canEdit ? (day, time) => setMaking({ at: { day, time } }) : undefined} />
            : !fit.length ? none : (
              <div className="pp-meetings" data-alone={(!sheet && !open.length && !unanswered.length) || undefined}>
                <div className="pp-were">
                  {!coming.length && !narrowed && <p className="d-said">Nothing in your notes or your calendar for the next three weeks.</p>}
                  <List
                    coming={next.slice(0, order ? undefined : 12)}
                    were={past.slice(0, shown)}
                    today={today}
                    acts={acts}
                    words={words}
                    waiting={toKeep}
                    order={order}
                    onOrder={setOrder}
                    near={glance}
                    onReady={view.prepOn ? getReady : undefined}
                    more={past.length > shown && <Btn kind="quiet" className="d-rows-more" onClick={() => setShown((n) => n + 60)}>Show earlier ones</Btn>}
                  />
                </div>
                <div className="pp-open" ref={beside}>
                  {view.prepOn && sheet && !words.length && <Part name={`Before ${sheet.name}`}><Ready key={sheet.key} m={sheet} today={today} limit={5} /></Part>}
                  {open.length > 0 && <AgreedBeside jobs={open} api={api} me={api.me ?? 'You'} />}
                  {unanswered.length > 0 && <Part name="Asked, and not answered" count={unanswered.length} acts={unanswered.length > 4 && <Btn kind="quiet" onClick={() => show('questions')}>All {unanswered.length}</Btn>}><Questions asked={unanswered.slice(0, 4)} today={today} next={coming} canEdit={canEdit} near={look} /></Part>}
                </div>
              </div>
            )}
          {anything && !nothing && <Keys of={whole ? [['↑ ↓ ← →', 'walk'], ...(way === 'week' ? [['Enter', 'open, or start one there'] as const] : [['Enter', 'open'] as const]), ['Alt and an arrow', 'move a meeting'], ['Page Up, Page Down', way === 'week' ? 'another week' : 'another month'], ['Right click', 'everything else']] : [['/', 'find'], ['↑ ↓', 'move'], ['Enter', 'open'], ['Right click', 'everything else']]} />}
        </>
      )}
      {making && view && <NewMeeting view={view} project={making.project} at={making.at} stay={!!making.at} onClose={() => setMaking(null)} />}
    </SheetPage>
  );
}
