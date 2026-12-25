// Meetings: what is coming, by day; what was agreed and is still open; and the ones that have been, by week. The next one
// is made ready here, and any of them opens as its own note.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { PrepPack } from '../../../../shared/work-meetings';
import type { MenuItem } from '../../components/Menu';
import { joinAndRecordEvent, joinAndRecordMeetingNote } from '../../lib/joinAndRecord';
import * as A from '../../state/actions';
import { runCommand } from '../../state/commands';
import { setWorkspace } from '../../state/layout';
import { fileMenu } from '../../state/menus';
import { setModule } from '../../state/modules';
import { openMeetingNoteFor, openNotesFolder, openTypePage } from '../../state/noteTypes';
import { startRecording } from '../../state/recorder';
import { showError, useApp } from '../../state/store';
import { useWork, workCall, workDid } from '../../state/workModules';
import * as W from '../../state/workspace';
import type { TabState } from '../../state/workspace';
import { takeMeetingsProject, takeNewMeeting } from '../../views/modules/work/meetingsAsk';
import { setBare, setGlance } from '../glance';
import { Btn, Find, None, Part, PickOne, Row, Rows, SheetPage, Wait } from '../kit/parts';
import { Jobs } from '../work/JobRows';
import { useJobs } from '../work/jobs';
import { openItems, PrepRows } from './meeting/Prep';
import { bare, dayWords, listWords, midDay, shortDay } from './meeting/say';
import { byWeek, gist, hayOf, isDone, useMeetings, type Coming, type Meet } from './meetings/data';
import { Decisions, Questions, Regular, type Asked } from './meetings/Lists';
import { NewMeeting } from './meetings/New';
import { many } from './today/say';

type View = 'meetings' | 'decisions' | 'questions' | 'regular';
const VIEWS: { id: View; label: string }[] = [{ id: 'meetings', label: 'Meetings' }, { id: 'decisions', label: 'Decisions' }, { id: 'questions', label: 'Questions' }, { id: 'regular', label: 'Regular' }];
const STEP = 24;

/** The day, said once for the first of its meetings. */
const Day = ({ iso, today, first }: { iso: string; today: string; first: boolean }) => <span className="pp-day">{first && shortDay(iso, today)}</span>;

/** What is open with the people of one coming meeting. */
function Ready({ c, today, limit }: { c: Coming & { note: Meet }; today: string; limit: number }) {
  const { data, error } = useWork<PrepPack>('meetings', 'prep', [c.note.path]);
  if (error || (data && !openItems(data).length && !data.last?.notReached.length)) return <p className="d-said">Nothing is open with {c.people.length ? listWords(c.people) : 'anyone coming'}.</p>;
  return data ? <PrepRows path={c.note.path} pack={data} today={today} limit={limit} /> : <Wait lines={2} />;
}

export function MeetingsSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const { view, error, coming, past } = useMeetings();
  const api = useJobs();
  const at = (VIEWS.find((v) => v.id === (tab.section ?? tab.path?.split('#')[1]))?.id ?? 'meetings') as View;
  const show = (section: View) => setWorkspace((ws) => W.setTabSection(ws, tab.id, section));
  const [query, setQuery] = useState('');
  const [project, setProject] = useState<string | null>(null);
  const [making, setMaking] = useState<{ project?: string } | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const [shown, setShown] = useState(STEP);
  const find = useRef<HTMLInputElement>(null);
  const today = view?.today ?? '';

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
  useEffect(() => setShown(STEP), [query, project, at]);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (m: Meet) => (!project || m.projectPath === project) && words.every((w) => hayOf(m).includes(w));
  const were = useMemo(() => past.filter(fits), [past, query, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = coming.filter((c) => (c.note ? fits(c.note) : !project && words.every((w) => `${c.name} ${c.people.join(' ')} ${c.where}`.toLowerCase().includes(w))));
  const all = useMemo(() => (view?.meetings ?? []).filter(fits), [view, query, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const paths = useMemo(() => new Set(all.map((m) => m.path)), [all]);
  const open = useMemo(() => (api.jobs ?? []).filter((j) => paths.has(j.t.path)), [api.jobs, paths]);
  const late = open.filter((j) => j.info.group === 'late' || j.info.group === 'stale').length;
  const asked = useMemo((): Asked[] => all.flatMap((m) => m.questions.map((q) => ({ m, q }))), [all]);
  const unanswered = asked.filter((x) => !x.q.answered);

  const first = coming.find((c) => !c.over);
  // Beside the list: the next meeting's note, else the last one's, until the pointer or the keys go to another.
  const near = (next.find((c) => c.note && !c.over)?.note ?? were[0])?.path;
  const glance = (path?: string) => (path ? () => setGlance(tab.id, { path }) : undefined);
  useEffect(() => {
    if (view) setBare(tab.id, !near);
    if (focused && near) setGlance(tab.id, { path: near });
  }, [tab.id, !!view, focused, near]); // eslint-disable-line react-hooks/exhaustive-deps
  const sheet = next.find((c): c is Coming & { note: Meet } => !!c.note && (ready ? c.key === ready : !c.over));
  const start = (s: string) => void workDid(workCall<string>('meetings', 'next-in-series', s), '').then((path) => path && A.openPath(path, { where: 'current' }));
  const record = (c: Coming) => void (c.note ? (c.join ? joinAndRecordMeetingNote({ path: c.note.path, where: c.note.where, meetingLink: c.event?.meetingLink }) : (A.openPath(c.note.path, { where: 'current' }), startRecording(c.note.path))) : joinAndRecordEvent(c.event!, c.day)).catch(showError);
  const openIt = (c: Coming, where: W.Where = 'current') => (c.note ? A.openPath(c.note.path, { where }) : c.event ? void openMeetingNoteFor(c.event, c.day).catch(showError) : start(c.series!.path));

  const projects = (m: Meet): MenuItem => ({
    label: m.project ? 'Change its project' : 'Put it with a project',
    disabled: !canEdit || !view?.projects.length,
    submenu: [
      ...(view?.projects ?? []).map((p) => ({ label: p.name, checked: p.path === m.projectPath, run: () => void workDid(workCall('meetings', 'set-prop', m.path, 'project', p.path), `It is with ${p.name} now.`) })),
      ...(m.project ? [{ separator: true as const }, { label: 'No project', run: () => void workDid(workCall('meetings', 'set-prop', m.path, 'project', ''), 'It is with no project now.') }] : []),
    ],
  });
  const menu = (m: Meet): MenuItem[] => [
    ...(canEdit && m.series ? [{ label: 'Start the next one', icon: 'calendar' as const, run: () => { const s = view?.series.find((x) => x.name.toLowerCase() === m.series.toLowerCase()); if (s) start(s.path); } }] : []),
    ...(canEdit && !m.series && view?.seriesOn ? [{ label: 'Make it a regular meeting', icon: 'refresh' as const, run: () => void workDid(workCall('meetings', 'make-series', m.path, {})) }] : []),
    projects(m),
    { separator: true },
    ...fileMenu(m.path),
  ];

  const row = (c: Coming, i: number) => (
    <Row
      key={c.key}
      lead={<Day iso={c.day} today={today} first={next[i - 1]?.day !== c.day} />}
      name={c.name}
      facts={c.people.length || c.where || c.series ? <>{c.people.length > 0 && <span>{listWords(c.people.slice(0, 5))}</span>}{c.where && !/^https?:/i.test(c.where) && <span>{c.where}</span>}{c.series && <span>{c.series.cadence}</span>}</> : undefined}
      aside={c.time || undefined}
      done={c.over && !c.note}
      onOpen={(e) => openIt(c, A.whereOf(e))}
      onNear={glance(c.note?.path)}
      title={c.note ? 'Open its note' : 'Start its note'}
      acts={canEdit && !c.over && (c.note || c.event) ? <Btn kind="quiet" onClick={() => record(c)}>{c.join ? 'Join and record' : 'Record'}</Btn> : undefined}
      menu={() => [
        { label: c.join ? 'Join and record' : 'Record', icon: 'mic', disabled: !canEdit || !(c.note || c.event), run: () => record(c) },
        ...(!c.note ? [{ label: 'Start its note', icon: 'file' as const, disabled: !canEdit, run: () => openIt(c) }] : []),
        ...(view?.prepOn && c.note ? [{ label: 'Get ready', icon: 'task' as const, run: () => setReady(c.key) }, { label: 'Write what is open into its note', icon: 'pencil' as const, disabled: !canEdit, run: () => void workDid(workCall('meetings', 'prep-sheet', c.note!.path), 'What is open is in its note now.') }] : []),
        ...(c.note ? [{ separator: true as const }, ...menu(c.note)] : []),
      ]}
    />
  );
  const was = (m: Meet, i: number, of: readonly Meet[]) => {
    const left = m.actions.filter((a) => !isDone(a)).length;
    return (
      <Row
        key={m.path}
        lead={<Day iso={m.date} today={today} first={of[i - 1]?.date !== m.date} />}
        name={bare(m.title)}
        say={gist(m) || undefined}
        facts={m.people.length ? <span>{listWords(m.people.slice(0, 5))}</span> : undefined}
        aside={left ? `${left} still open` : undefined}
        onOpen={(e) => A.openPath(m.path, { where: A.whereOf(e) })}
        onNear={glance(m.path)}
        menu={() => menu(m)}
      />
    );
  };

  const pageMenu = (): MenuItem[] => [
    { label: 'Show as a table', icon: 'table', run: () => openTypePage('meeting', 'tab', { asTable: true }) },
    { label: 'Show the folder', icon: 'folder', disabled: !view, run: () => view && openNotesFolder(view.folder) },
    { label: 'Add some from a file', icon: 'file', disabled: !canEdit || !view, run: () => void import('../../views/modules/recordActions').then((r) => r.addFromFiles('Meetings', view!.folder, 'add the meetings they hold as notes of their own, each with its day, its people, what was decided and what was agreed, and keep each file with its meeting.')) },
    { separator: true },
    { label: 'Get me ready for each meeting', checked: !!view?.prepOn, run: () => void setModule('meetings', true).then(() => setModule('meetings', !view?.prepOn, 'prep')).catch(showError) },
    { label: 'Keep regular meetings', checked: !!view?.seriesOn, run: () => void setModule('meetings', true).then(() => setModule('meetings', !view?.seriesOn, 'series')).catch(showError) },
  ];
  const narrowed = words.length > 0 || !!project;
  const none = <None title={narrowed ? 'Nothing here matches.' : at === 'regular' ? 'No regular meetings yet.' : at === 'decisions' ? 'Nothing decided in a meeting yet.' : at === 'questions' ? 'No questions from meetings yet.' : 'No meetings yet.'} act={narrowed && <Btn onClick={() => (setQuery(''), setProject(null))}>Show them all</Btn>}>{!narrowed && at === 'meetings' && 'One you record, write down or have in a connected calendar shows up here.'}</None>;
  const names = VIEWS.filter((v) => v.id !== 'regular' || view?.seriesOn).map((v) => ({ ...v, count: v.id === 'questions' ? unanswered.length || undefined : undefined }));

  return (
    <SheetPage
      tab={tab}
      title="Meetings"
      lede={view && (next.length || view.meetings.length) ? (
        <>
          {first ? <>Next is {first.name}, {midDay(dayWords(first.day, today))}{first.time && ` at ${first.time}`}.</> : 'Nothing is coming up.'}
          {open.length > 0 && <> {many(open.length, true)} {open.length === 1 ? 'thing' : 'things'} agreed {open.length === 1 ? 'is' : 'are'} still open{late > 0 && <>, <span data-tone="late">{late === open.length && late > 1 ? 'all' : many(late)} of them late</span></>}.</>}
        </>
      ) : undefined}
      acts={canEdit ? <><Btn onClick={() => setMaking({})} disabled={!view}>New meeting</Btn><Btn kind="main" onClick={() => runCommand('record-meeting')}>Record</Btn></> : undefined}
      menu={pageMenu}
    >
      <div onKeyDown={(e) => {
        if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea')) (e.preventDefault(), find.current?.focus());
      }}>
        {!view ? error ? <None title="Your meetings couldn’t be read.">{error}</None> : <Wait lines={7} name="Your meetings" /> : (
          <>
            {(view.meetings.length > 3 || at !== 'meetings' || narrowed) && (
              <div className="d-bar">
                <Find value={query} onChange={setQuery} placeholder="Find a meeting" box={find} />
                <PickOne<View> name="What to show" value={at} onChange={show} of={names} />
                {project && <Btn kind="quiet" title="Show every meeting" onClick={() => setProject(null)}>Only {view.projects.find((p) => p.path === project)?.name ?? A.titleOf(project)}. Show all</Btn>}
              </div>
            )}
            {at === 'decisions' ? <Decisions meetings={all} today={today} none={none} />
              : at === 'regular' ? <Regular view={view} canEdit={canEdit} none={none} />
              : at === 'questions' ? (asked.length ? (
                <>
                  <Part name="Not answered yet" count={unanswered.length}>{unanswered.length ? <Questions asked={unanswered} today={today} next={coming} canEdit={canEdit} /> : <p className="d-said">Every question has its answer.</p>}</Part>
                  {asked.length > unanswered.length && <Part name="Answered" count={asked.length - unanswered.length}><Questions asked={asked.filter((x) => x.q.answered)} today={today} next={coming} canEdit={canEdit} /></Part>}
                </>
              ) : none)
              : !next.length && !were.length ? none : (
                <div className="pp-meetings pp-whole">
                  <div className="pp-coming">
                    <Part name="Coming up">
                      {next.length ? <Rows name="Coming up">{next.slice(0, 12).map(row)}</Rows> : <p className="d-said">Nothing in your notes or your calendar for the next three weeks.</p>}
                    </Part>
                  </div>
                  <div className="pp-open">
                    {view.prepOn && sheet && !words.length && <Part name={`Before ${sheet.name}`}><Ready key={sheet.key} c={sheet} today={today} limit={5} /></Part>}
                    {open.length > 0 && <Part name="Agreed, and still open" count={open.length}><Jobs jobs={open} api={api} name="Agreed, and still open" limit={6} /></Part>}
                    {unanswered.length > 0 && <Part name="Asked, and not answered" count={unanswered.length} acts={unanswered.length > 4 && <Btn kind="quiet" onClick={() => show('questions')}>All {unanswered.length}</Btn>}><Questions asked={unanswered.slice(0, 4)} today={today} next={coming} canEdit={canEdit} /></Part>}
                  </div>
                  <div className="pp-were">
                    {byWeek(were.slice(0, shown), today).map((g) => <Part key={g.name} name={g.name}><Rows name={g.name}>{g.meetings.map(was)}</Rows></Part>)}
                    {were.length > shown && <Btn kind="quiet" className="d-rows-more" onClick={() => setShown((n) => n + 60)}>Show earlier ones</Btn>}
                  </div>
                </div>
              )}
          </>
        )}
      </div>
      {making && view && <NewMeeting view={view} project={making.project} onClose={() => setMaking(null)} />}
    </SheetPage>
  );
}
