// A project on one page: where it stands, what is next, then what it is about. A part is there when it holds something;
// the others are one press away, under Add.

import { openArrange } from '../arrange/tab';
import { openDesign } from '../design/tab';
import { choosePaper } from '../../../parts/life-paper/worn';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isFinished } from '../../../../../shared/finished';
import { addTableRow, itemParts } from '../../../../../shared/layouts';
import { lineOf } from '../../../../../shared/capture';
import { isoOf } from '../../../../../shared/hub';
import { doneWhenOf } from '../../../../../shared/done-when';
import { bareWords } from '../../../../../shared/plain-text';
import { openOnes, useAnswers } from '../../../parts/answers/answers';
import { LookFor, MayActs, MayAnswer } from '../../../parts/answers/MayAnswer';
import { useMissing } from '../../../parts/usual/usual';
import { LookHarder, Missing } from './Missing';
import { projectOwnsFolder, type ProjectEdit } from '../../../../../shared/project-file';
import { projectWhere } from '../../../../../shared/project-folder';
import { STAGE_HEADING, stageOf, type Stage as At } from '../../../../../shared/project-hub';
import { parseSayOverride } from '../../../../../shared/project-standing';
import { shows } from '../../../../../shared/prefs';
import { isoDay, readDay } from '../../../../../shared/timeline';
import { DEFAULT_FILTER, type TaskFilter } from '../../../../../shared/tasks';
import { isLive } from '../../../../../shared/today-count';
import { prompt } from '../../../components/Dialogs';
import type { IconName } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { PublishedMark } from '../../../components/PublishedMark';
import * as A from '../../../state/actions';
import { askInChat } from '../../../state/chat';
import { setWorkspace } from '../../../state/layout';
import { noteMenu } from '../../../state/menus';
import { openModal } from '../../../state/modals';
import { newNoteOfType } from '../../../state/noteTypes';
import { openWorkspace } from '../../../state/projectWorkspace';
import { openOwnView, ownViews } from '../../../state/recordsTab';
import { shareMenuItems } from '../../../state/share';
import { prefs, showError } from '../../../state/store';
import { openTemplates } from '../../../state/templates';
import * as W from '../../../state/workspace';
import { useWork, workCall, workDid } from '../../../state/workModules';
import { RecordFormHost } from '../../../views/modules/RecordForm';
import type { MeetingsView } from '../../../views/modules/work/MeetingsPage';
import { takeItem } from '../../../views/timeline/reveal';
import { Crumbs } from '../../../views/ViewHeader';
import { Doors } from '../../kit/doors';
import { trialItem } from '../../../parts/trial/open';
import { rewindItem } from '../../../parts/story/commands';
import { TryButton } from '../../../parts/trial/TryButton';
import { Btn, None, Part, Pick, Row, SheetPage, Wait } from '../../kit/parts';
import { useJobs } from '../../work/jobs';
import { Jobs } from '../../work/JobRows';
import { Jump } from './Jump';
import { endings, standingMenu } from './acts';
import { Kept, Meetings, useKeptFor, Waiting } from './Around';
import { useEnding, usePaced } from './Ends';
import { handOver, watchBuilt } from '../../../parts/ways/commands';
import { useSure } from '../../../parts/ways/sure';
import { Band } from './Band';
import { isLate, isMine, isoAs, soonest } from './cards';
import { Changed, Exported, TidyUp } from './slips';
import { useProjectCloser } from './closing';
import { AddLine, Fold, plain, Prose, Some, Write } from './edit';
import { decidedHere } from './decided';
import { addFact, Facts, Files, folderHere, Money, newBill, Notes, People, useHeld } from './Holds';
import { DoneWhen } from './DoneWhen';
import { Log } from './Log';
import { alike, Found, Stage, StageLine } from './Moment';
import { dayWords, standSays, stands } from './say';
import { Section, wordyTable } from './Section';
import { ThenNow, useThenNow } from './ThenNow';
import { LeftDesk } from '../../../parts/desks/LeftDesk';
import { NoticedPart } from '../../../parts/noticed/Rows';
import { openAsked } from '../../../parts/money/open';
import { OnePlan } from '../timeline/One';
import { useRestingJobs } from './resting';
import { useProject } from './useProject';
import { Dates, Decisions, Risks, Updates } from './Written';

const BOX = /^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+(.*?)\s*$/;
/** What a person calls the list of what is left to do. */
const STEPS = /^(?:(?:open|my) )?(?:tasks|to-?dos|to do|actions|action items|next steps|next actions|steps)$/i;
const ticksOnly = (body: string): boolean => body.split(/\r?\n/).every((l) => !l.trim() || BOX.test(l));
/** Parts that can be begun by going to them. */
const BEGUN = ['about', 'key-dates', 'people', 'decisions', 'risks', 'updates', 'files', 'words'];
/** The page last used: Ctrl+Z is for it. */
let last: Element | null = null;

/** The empty line under the next steps, in the middle of the page and ready to write on. */
function toStep(page: HTMLElement | null): void {
  const line = page?.querySelector<HTMLInputElement>('[data-part="whats-next"] .pj-add');
  line?.scrollIntoView({ block: 'center' });
  line?.focus({ preventScroll: true });
}

export function Project({ path, tab }: { path: string; tab: W.TabState }) {
  const { closer, requestDone, looseEnds } = useProjectCloser();
  const api = useProject(path, requestDone);
  const { view, hub, today, canEdit, edit, step } = api;
  const filter = useMemo<TaskFilter>(() => ({ ...DEFAULT_FILTER, project: path, status: 'all' }), [path]);
  const tasks = useJobs(filter);
  const resting = !!view && !isLive(view.project.status);
  const rested = useRestingJobs(path, resting);
  const jobs = resting ? rested : tasks.jobs;
  const { data: work } = useWork<MeetingsView>('meetings');
  const paced = usePaced(tasks, resting ? null : jobs);
  const ending = useEnding(paced, view?.project.due);
  const lacks = useMissing(path, !resting && !!view);
  const [adding, setAdding] = useState('');
  const [slip, setSlip] = useState<'' | 'tidy' | 'export' | 'changed'>('');
  const [naming, setNaming] = useState(false);
  /** The stage whose checks are open, pressed on the line at the top. */
  const [looking, setLooking] = useState<At | null>(null);
  /** Which column each part of its own was put in. */
  const [putAt] = useState(() => new Map<string, boolean>());
  const kept = useKeptFor(path);
  /** Its dates laid out over time, in place of the page. */
  const [over, setOver] = useState(false);
  /** Another day the plan is held against. */
  const [from, setFrom] = useState<string>();
  const since = useThenNow(path, from);
  const sure = useSure(paced, ending, hub, since);
  /** Views of its records the person made for it. */
  const [own, setOwn] = useState<Awaited<ReturnType<typeof ownViews>>>([]);
  useEffect(() => {
    let live = true;
    void ownViews(path).then((v) => live && setOwn(v), () => undefined);
    return () => void (live = false);
  }, [path]);
  const page = useRef<HTMLDivElement>(null);
  /** The line or part a link asked for, looked for until it is drawn (or never was). */
  const goal = useRef<{ key: string; till: number }>(undefined);
  const seek = (key: string) => void (goal.current = { key, till: Date.now() + 5000 });
  useEffect(() => (setAdding(''), setNaming(false), setOver(false), setLooking(null), setFrom(undefined)), [path]);
  const was = useRef(over);
  useEffect(() => {
    if (was.current !== over) page.current?.closest('[data-page-scroll]')?.scrollTo({ top: 0 });
    was.current = over;
  }, [over]);

  const p = view?.project;
  /** A tick box's words → the section of the project's file it is written in. */
  const boxes = useMemo(() => new Map((p?.extra ?? []).flatMap((x) => x.body.split(/\r?\n/).flatMap((l) => (BOX.exec(l)?.[1] ? [[BOX.exec(l)![1], x.heading] as const] : [])))), [p]);
  const all = useMemo(() => {
    const sorted = (jobs ?? []).toSorted(soonest);
    const of = (heading: string | undefined) => sorted.filter((j) => (j.t.path === path ? boxes.get(j.t.text.trim()) : undefined) === heading);
    const own = of(undefined);
    const steps = own.filter((j) => !j.t.done);
    const open = sorted.filter((j) => !j.t.done);
    // A list of tasks under "Open tasks" and nothing else there is the next steps by another name: said once, with them.
    const taken = (p?.extra ?? []).filter((x) => STEPS.test(x.heading.trim()) && ticksOnly(x.body) && of(x.heading).every((j) => j.t.done || isMine(j))).map((x) => x.heading);
    const kept = own.concat(taken.flatMap(of));
    const mine = open.filter((j) => isMine(j) && kept.includes(j));
    // Written under a heading of their own further down ("Open tasks", "Waiting on me"): still what comes next.
    const further = mine.length ? [] : open.filter((j) => isMine(j) && !own.includes(j));
    return { of, open, late: open.filter(isLate), mine, further, waiting: steps.filter((j) => !isMine(j)), done: kept.filter((j) => j.t.done).reverse(), taken: new Set(taken) };
  }, [jobs, boxes, path, p]);
  const meetings = useMemo(() => {
    const mine = new Set([...(view?.notes ?? []), ...(view?.activity ?? [])].map((n) => n.path));
    const dir = projectOwnsFolder(path) ? path.slice(0, path.lastIndexOf('/') + 1) : '';
    const name = p?.name.trim().toLowerCase();
    return (work?.meetings ?? []).filter((m) => mine.has(m.path) || (dir && m.path.startsWith(dir)) || m.project.trim().toLowerCase() === name);
  }, [work, view, p?.name, path]);
  const met = useMemo(() => new Set(meetings.map((m) => m.path)), [meetings]);
  const held = useHeld(api, path, met);
  /** What the page says already, wherever it is written: not offered again from its notes. */
  const told = useMemo(() => jobs && new Set([...jobs.map((j) => j.info.title || j.t.words), ...meetings.flatMap((m) => m.decisions.map((d) => d.text))].map(alike)), [jobs, meetings]);
  const questions = useMemo(() => meetings.flatMap((m) => m.questions.filter((q) => !q.answered).map((q) => ({ m, q }))).sort((a, b) => a.m.date.localeCompare(b.m.date)), [meetings]);
  const found = useAnswers(openOnes(questions));

  /** Goes to a line or a part of the page, and marks it for a moment; false while it isn't drawn. */
  const show = useCallback((key: string): boolean => {
    const box = page.current;
    if (!box || !p) return false;
    const [kind, n] = key.split(':');
    const words = kind === 'next' ? p.next[Number(n)]?.what : undefined;
    const job = words && jobs?.find((j) => j.t.path === path && j.t.text.includes(words));
    if (words && !jobs) return false;
    const part = { next: 'whats-next', dates: 'key-dates', person: 'people', run: 'whats-next', files: 'files' }[kind] ?? kind;
    const find = (sel: string) => box.querySelector<HTMLElement>(sel);
    const el = (job && find(`[data-key="${CSS.escape(job.t.key)}"]`)) || find(`[data-item="${CSS.escape(key)}"]`) || find(`[data-part="${CSS.escape(part)}"]`);
    if (!el) return false;
    const fold = el.closest('details');
    if (fold) fold.open = true;
    el.scrollIntoView({ block: el.dataset.part ? 'start' : 'center', behavior: 'smooth' });
    el.querySelector<HTMLElement>('button, a, input')?.focus({ preventScroll: true });
    el.setAttribute('data-found', '');
    setTimeout(() => el.removeAttribute('data-found'), 2200);
    return true;
  }, [p, path, jobs]);
  /** A line ("dates:2") or a part ("risks"): gone to, or begun when the page has none yet. */
  const visit = (key: string) => {
    if (key === 'timeline') return setOver(true);
    if (over) return setOver(false), seek(key);
    if (key === 'activity') setSlip('changed');
    else if (key === 'overview' || !show(key)) {
      if (key.includes(':')) seek(key);
      else if (BEGUN.includes(key)) setAdding(key);
      else page.current?.closest('[data-page-scroll]')?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  useEffect(() => {
    const asked = takeItem(path);
    if (asked) seek(asked);
    const g = goal.current;
    if (!g || !p || !jobs) return;
    if (g.key.includes(':') && !show(g.key) && Date.now() < g.till) return;
    goal.current = undefined;
    if (!g.key.includes(':')) visit(g.key);
  });
  useEffect(() => {
    const go = (e: Event) => {
      const d = (e as CustomEvent<{ path?: string; section?: string }>).detail;
      if (d?.path === path && d.section) visit(d.section);
    };
    const keys = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (k !== 'z' && k !== 'y') || !page.current || last !== page.current) return;
      if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable], dialog')) return;
      e.preventDefault();
      step(k === 'y' || e.shiftKey);
    };
    window.addEventListener('pj-goto', go);
    window.addEventListener('keydown', keys);
    return () => (window.removeEventListener('pj-goto', go), window.removeEventListener('keydown', keys));
  });

  const crumb = <Crumbs trail={[{ key: 'projects', label: 'Projects', onClick: () => A.openProjects() }]} />;
  if (!view || !p || !hub)
    return (
      <SheetPage tab={tab} crumb={crumb} menu={() => noteMenu(tab)} title={A.titleOf(path)}>
        {api.error ? <None title="This project can’t be read" act={<Btn onClick={() => void api.load()}>Try again</Btn>}>{api.error}</None> : <Wait lines={9} name="Opening the project" />}
      </SheetPage>
    );

  const finished = isFinished(p.status);
  const day = readDay(p.due, today);
  const standing = stands(p, { overdue: day !== null && day < today, lateMine: all.late.filter(isMine).length });
  const next = hub.upcoming.find((m) => m.day !== undefined);
  const says = standSays({ today, due: p.due, resting, open: all.open.length, late: all.late.length, oldest: Math.max(0, ...all.late.map((j) => -(j.info.offset ?? 0))), next: next ? { what: plain(next.what), day: next.day! } : null });
  const said = parseSayOverride(p.health);
  const sayIt = async () => {
    const words = await prompt('Where does it stand?', { value: said ? `${said.claim}${said.reason ? `, because ${said.reason}` : ''}` : '', message: 'Your own words, like: at risk, because the tins may be late. Empty goes back to what the dates and tasks say.', ok: 'Say it' });
    if (words !== null) void edit({ kind: 'set', field: 'health', value: words.trim() ? `I say: ${words.trim()}` : null });
  };
  const addStep = (words: string) => {
    const it = itemParts(words);
    return edit({ kind: 'add', list: 'next', item: { what: it.what || words, ...(it.who ? { who: it.who } : {}), ...(it.when ? { when: it.when } : {}) } });
  };
  const parts = (id: string) => ({ api, path, adding: adding === id, onAdding: (on: boolean) => setAdding(on ? id : '') });
  const doneWhen = doneWhenOf(view.props);
  const about = [p.intro, p.summary].filter((x) => x?.trim()).join('\n\n');
  const sections = p.extra.filter((x) => x.heading.trim().toLowerCase() !== STAGE_HEADING.toLowerCase());
  const place = view.place?.state;

  const at = stageOf(view.props, p);
  const closing = finished || at === 'closing';
  const first = closing || !!looking;
  const stage = { id: 'stage', has: first || at === 'idea' || at === 'planning', draw: () => <Stage api={api} path={path} of={looking} onShut={looking ? () => setLooking(null) : undefined} /> };
  const pickStage = (s: At) => (setLooking(looking === s ? null : s), looking !== s && seek('stage'));
  // The page in its order on a narrow sheet; `side` stands in the second column of a wide one, `under` across both.
  const body: { id: string; side?: boolean; under?: boolean; has: boolean; draw(): ReactNode }[] = [
    ...(first ? [stage] : []),
    {
      id: 'whats-next',
      has: !finished || all.mine.length + all.further.length + all.done.length > 0,
      draw: () => (
        <Part name="Next steps" count={all.mine.length || all.further.length || undefined} acts={<>{canEdit && !resting && (lacks?.past ?? 0) > 1 && !lacks?.found.length && <LookHarder path={path} looking={!!lacks?.looking} words="What is missing?" />}{!resting && all.mine.length + all.further.length > 0 && <Btn kind="quiet" onClick={(e) => A.openTasks(A.whereOf(e), { project: path })}>All its tasks</Btn>}</>}>
          {!jobs ? <Wait lines={4} name="Reading the tasks" /> : all.mine.length + all.further.length ? <Jobs jobs={all.mine.length ? all.mine : all.further} api={tasks} name="Next steps" where={false} limit={all.mine.length ? 10 : 5} glance={tab.id} /> : <p className="d-said">{all.done.length ? 'Nothing left for you to do.' : 'Nothing written down yet. What is the first thing to do?'}</p>}
          {canEdit && !finished && <AddLine say="Add a step, like Order the tins by Friday" onAdd={addStep} />}
          {all.done.length > 0 && <Fold name="Done" n={all.done.length}><Jobs jobs={all.done} api={tasks} name="Done" where={false} limit={10} /></Fold>}
        </Part>
      ),
    },
    {
      id: 'missing',
      has: canEdit && !!lacks?.found.length,
      draw: () => <Missing path={path} looking={lacks!.looking} found={lacks!.found} due={isoAs(p.due, today)} today={isoOf(today)} onAdd={(words, day) => edit({ kind: 'add', list: 'next', item: { what: words, ...(day ? { when: lineOf(new Date(`${day}T12:00:00`)) } : {}) } })} />,
    },
    {
      id: 'waiting',
      has: all.waiting.length > 0,
      draw: () => <Waiting api={api} path={path} jobs={all.waiting} tasks={tasks} hub={hub} name={p.name} glance={tab.id} />,
    },
    ...(first ? [] : [stage]),
    { id: 'found', has: !!told && !resting, draw: () => <Found api={api} path={path} told={told!} /> },
    {
      id: 'questions',
      has: questions.length > 0,
      draw: () => (
        <Part name="Open questions" count={questions.length} acts={canEdit && <LookFor of={openOnes(questions)} looking={found.looking} />}>
          <Some of={questions.toSorted((a, b) => Number(!!found.at({ path: b.m.path, raw: b.q.raw })) - Number(!!found.at({ path: a.m.path, raw: a.q.raw })))} limit={4} name="Open questions" className="pj-words">
            {({ m, q }) => {
              const answer = async () => {
                const a = await prompt('What is the answer?', { message: plain(q.what), ok: 'Keep it' });
                if (a?.trim()) await workDid(workCall<string>('meetings', 'answer-question', m.path, q.line, q.raw, a.trim()));
              };
              const may = found.at({ path: m.path, raw: q.raw });
              return <Row key={`${m.path}:${q.line}`} name={plain(q.what)} say={may && <MayAnswer f={may} />} always={!!may} facts={<>{q.askedBy && <span>Asked by {q.askedBy}</span>}{q.owner && <span>For {q.owner}</span>}<span>{dayWords(m.date, today, false)}</span></>} onOpen={(e) => A.openAtLine(m.path, q.line, A.whereOf(e))} acts={canEdit && (may ? <MayActs q={{ ...q, path: m.path }} f={may} /> : <Btn kind="quiet" onClick={() => void answer()}>Answer it</Btn>)} menu={() => [{ label: 'Answer it', icon: 'check', disabled: !canEdit, run: () => void answer() }, { label: 'Open the meeting', icon: 'forward', run: () => A.openAtLine(m.path, q.line) }]} />;
            }}
          </Some>
        </Part>
      ),
    },
    {
      id: 'about',
      side: true,
      has: !!about || !!doneWhen || adding === 'done-when',
      draw: () => (
        <Part name="What it is about">
          {p.intro?.trim() && p.summary.trim() && <Prose value={p.intro} name="the introduction" from={path} />}
          {!about && adding !== 'about' ? null : adding === 'about' && !p.summary.trim() ? <Write value="" name="What it is about" lines onDone={(v) => (setAdding(''), v && void edit({ kind: 'set', field: 'summary', value: v }))} /> : <Prose value={p.summary.trim() || (p.intro ?? '')} name="what it is about" from={path} onSave={canEdit && p.summary.trim() ? (v) => void edit({ kind: 'set', field: 'summary', value: v }) : undefined} />}
          <DoneWhen api={api} path={path} live={!finished && !resting} writing={adding === 'done-when'} onWriting={(on) => setAdding(on ? 'done-when' : '')} />
        </Part>
      ),
    },
    ...sections.map((x, i) => {
      const ticks = all.of(x.heading);
      return { id: `section:${i}`, has: !jobs || !all.taken.has(x.heading) || adding === `section:${i}`, under: wordyTable(x.body), draw: () => <Section heading={x.heading} body={x.body} path={path} api={api} ticks={ticks.length ? <Jobs jobs={ticks} api={tasks} name={x.heading} where={false} limit={12} /> : undefined} adding={adding === `section:${i}`} onAdding={(on) => setAdding(on ? `section:${i}` : '')} /> };
    }),
    { id: 'noticed', has: !finished, draw: () => <NoticedPart on="project" about={path} canEdit={canEdit} /> },
    { id: 'meetings', has: meetings.length > 0, draw: () => <Meetings api={api} path={path} meetings={meetings} tasks={tasks} jobs={jobs} /> },
    { id: 'log', has: view.logs.length > 0, draw: () => <Log logs={view.logs} project={p.name} path={path} today={today} canEdit={canEdit} /> },
    { id: 'key-dates', has: hub.milestones.length > 0, draw: () => <Dates {...parts('key-dates')} sure={sure}>{hub.milestones.length > 0 && <Btn kind="quiet" onClick={() => setOver(true)}>Over time</Btn>}</Dates> },
    { id: 'then-now', has: !!since, draw: () => <ThenNow of={since!} today={isoDay(today)} onFrom={(d) => setFrom(d)} /> },
    { id: 'decisions', side: true, has: p.decisions.length > 0 || meetings.some((m) => m.decisions.length > 0), draw: () => <Decisions {...parts('decisions')} meetings={meetings} /> },
    { id: 'risks', side: true, has: p.risks.length > 0, draw: () => <Risks {...parts('risks')} /> },
    { id: 'updates', has: p.updates.length > 0, draw: () => <Updates {...parts('updates')} /> },
    { id: 'people', side: true, has: hub.people.length > 0, draw: () => <People {...parts('people')} /> },
    { id: 'notes', side: true, has: held.notes.length + held.elsewhere.length > 0, draw: () => <Notes api={api} path={path} glance={tab.id} held={held} /> },
    { id: 'words', side: true, has: !!p.notes.trim(), draw: () => <Part name="Your notes">{adding === 'words' && !p.notes.trim() ? <Write value="" name="Your notes" lines onDone={(v) => (setAdding(''), v && void edit({ kind: 'set', field: 'notes', value: v }))} /> : <Prose value={p.notes} name="your notes" from={path} onSave={canEdit ? (v) => void edit({ kind: 'set', field: 'notes', value: v }) : undefined} />}</Part> },
    ...kept.map((k) => ({ id: `kept:${k.id}`, side: true, has: true, draw: () => <Kept of={k} /> })),
    { id: 'money', side: true, has: true, draw: () => <Money api={api} path={path} /> },
    { id: 'facts', side: true, has: true, draw: () => <Facts api={api} path={path} /> },
    { id: 'files', under: true, has: true, draw: () => <Files {...parts('files')} rows={held.files} /> },
  ];
  // The parts of its own go where there is room, so neither column runs on beside an empty one. Once placed, a part stays
  // while the page is open: writing in it moves nothing.
  const tall: Record<string, number> = { 'whats-next': Math.min(10, p.next.filter((x) => !x.done).length) * 2.4, meetings: Math.min(5, meetings.length) * 2.4, 'key-dates': hub.milestones.length * 2, updates: Math.min(4, p.updates.length) * 3, about: about.length / 52, decisions: Math.min(5, p.decisions.length) * 3.6, risks: Math.min(5, p.risks.length) * 3, people: hub.people.length * 2, notes: Math.min(6, held.notes.length) * 1.6, words: p.notes.length / 52, facts: 9 };
  const sum = (side: boolean) => body.reduce((n, b) => n + (b.has && !b.under && !!b.side === side && !b.id.startsWith('section:') ? 3 + (tall[b.id] ?? 3) : 0), 0);
  const height = { left: sum(false), right: sum(true) };
  for (const b of body) {
    if (!b.id.startsWith('section:') || b.under || !b.has) continue;
    const x = sections[Number(b.id.slice(8))];
    const lines = 3 + x.body.split('\n').reduce((n, l) => n + (l.trim() ? 0.35 + Math.ceil(l.length / 78) : 0), 0);
    const side = putAt.get(`${path} ${x.heading}`) ?? height.right + lines * 1.5 < height.left + lines;
    putAt.set(`${path} ${x.heading}`, side);
    b.side = side;
    height[side ? 'right' : 'left'] += side ? lines * 1.5 : lines;
  }
  const missing = (id: string, label: string, icon: IconName): MenuItem[] => (body.find((b) => b.id === id)?.has || adding === id ? [] : [{ label, icon, run: () => setAdding(id) }]);
  const addMenu = (): MenuItem[] => [
    ...missing('about', 'What it is about', 'quote'),
    ...(doneWhen ? [] : [{ label: 'When it is done', icon: 'check' as const, run: () => setAdding('done-when') }]),
    ...missing('key-dates', 'Key dates', 'calendar'),
    ...missing('people', 'People', 'people'),
    ...missing('decisions', 'Decisions', 'check'),
    ...missing('risks', 'Risks', 'warning'),
    ...missing('updates', 'Updates', 'clock'),
    ...(sections.some((x) => /workstream/i.test(x.heading)) ? [] : [{ label: 'Workstreams', icon: 'layers' as const, run: () => void prompt('What is the first workstream?', { ok: 'Add it' }).then((v) => v?.trim() && void edit({ kind: 'section', heading: 'Workstreams', body: addTableRow('', ['Workstream', 'Owner', 'Status', 'Next step'], [v.trim()]), words: 'Added the workstreams.' })) }]),
    { label: 'A note', icon: 'filePlus', run: () => void newNoteOfType('note', { folder: A.folderOf(path), where: 'tab' }) },
    { label: 'Files', icon: 'paperclip', run: () => setAdding('files') },
    ...missing('words', 'Your own notes', 'pencil'),
    { label: 'A bill', icon: 'receipt', run: () => void newBill(p.name) },
    { label: 'A fact', icon: 'info', run: () => void addFact(api) },
    { label: 'A part of your own', icon: 'plus', run: () => void prompt('What is the part called?', { message: 'Budget, Suppliers, Ideas.', ok: 'Next' }).then(async (heading) => {
      if (!heading?.trim()) return;
      const words = await prompt(heading.trim(), { message: 'Write the first line of it. The rest can be written on the page.', ok: 'Add it' });
      if (words?.trim()) void edit({ kind: 'section', heading: heading.trim(), body: words.trim(), words: `Added ${heading.trim()}.` });
    }) },
  ];
  const menu = (): MenuItem[] => [
    { label: 'New note in this project', icon: 'filePlus', disabled: !canEdit, run: () => void newNoteOfType('note', { folder: A.folderOf(path), where: 'tab' }) },
    { label: 'New note from a template', icon: 'template', disabled: !canEdit, run: () => openTemplates(path) },
    { label: 'Plan a meeting', icon: 'calendar', disabled: !canEdit, run: () => void import('../../../views/modules/work/MeetingsPage').then(({ newMeeting }) => newMeeting(null, { project: path })).catch(showError) },
    { separator: true },
    { label: 'What the last ones like it took', icon: 'receipt', run: () => void openAsked('took', path) },
    { label: 'What changed lately', icon: 'history', run: () => setSlip('changed') },
    rewindItem(path, 'Rewind this project'),
    { label: 'Watch it built', icon: 'play', run: () => watchBuilt(path) },
    { label: 'Catch up from its folder', ai: true, icon: 'refresh', run: () => askInChat(`Catch up “${p.name}”: what’s new or changed in its folder since it was last updated? Propose the changes.`, path) },
    { label: 'Tidy it up', icon: 'sparkle', disabled: !canEdit, run: () => setSlip('tidy') },
    { separator: true },
    { label: 'Its dates over time', icon: 'timeline', run: () => setOver(true) },
    trialItem(path),
    { label: 'Ask and study its notes', icon: 'book', run: () => openWorkspace(path) },
    ...own.map((v) => ({ label: v.title, hint: 'Your view', icon: 'views' as const, run: () => void openOwnView(view!.project.name, v).catch(showError) })),
    ...(shows(prefs(), 'project:canvas') ? [{ label: 'See it on a canvas', icon: 'canvas' as const, run: () => void import('../../../views/canvas/projectBoards').then((m) => m.openProjectCanvas(path)) }] : []),
    { label: 'Build a dashboard from it', icon: 'grid', disabled: !canEdit, run: () => void import('../../../state/dashboardBuilder').then((m) => m.buildDashboard(path)) },
    { label: 'Hand it over…', icon: 'people', disabled: !canEdit, run: () => handOver(path) },
    { label: 'Share', icon: 'share', submenu: shareMenuItems(path) },
    { label: 'Export it', icon: 'download', run: () => setSlip('export') },
    { label: 'Publish it as a website', icon: 'globe', run: () => openModal({ kind: 'publish', source: { kind: 'project', path } }) },
    { label: 'Arrange its parts…', icon: 'layers', run: () => openArrange(path) },
    { label: 'Design something from it…', icon: 'palette', run: () => openDesign(path) },
    { label: 'Give it a paper of its own…', icon: 'brush', disabled: !canEdit, run: () => choosePaper({ is: 'project', path }) },
    ...(p.folder ? [{ label: 'Open its folder', icon: 'folderOpen' as const, run: () => void window.nv.projects.openFolder(path).catch(showError) }] : []),
    ...(!p.folder && !['without', 'elsewhere', 'chosen'].includes(place ?? '') && projectWhere(p)?.kind !== 'remote' ? [{ label: 'Choose its folder', icon: 'folderOpen' as const, run: () => void folderHere(api, path, 'choose') }] : []),
    ...(place === 'chosen' || place === 'without' ? [{ label: 'Change its folder here', icon: 'computer' as const, hint: place === 'without' ? 'Working without one' : undefined, run: () => void folderHere(api, path, 'forget') }] : []),
    { separator: true },
    ...endings({ path, name: p.name, status: p.status }, (edits: ProjectEdit[]) => void edit(edits), canEdit),
    { separator: true },
    { label: 'Write in it as a note', icon: 'pencil', run: () => setWorkspace((ws) => W.updateTab(ws, tab.id, { mode: prefs().defaultMode === 'reading' ? 'live' : prefs().defaultMode })) },
    { label: 'As a note', icon: 'file', submenu: noteMenu(tab) },
  ];

  /** What the parts are called in the line that jumps to them, and how many each holds. */
  const NAMES = (id: string): [string, number?] | null => {
    if (id.startsWith('section:')) return [bareWords(sections[Number(id.slice(8))].heading)];
    if (id.startsWith('kept:')) return [kept.find((k) => id === `kept:${k.id}`)!.tile.title.split(' · ')[0]];
    const at: Record<string, [string, number?]> = {
      'whats-next': ['Next steps', all.mine.length || all.further.length], 'then-now': ['Then and now', since?.changes.length], waiting: ['Waiting', all.waiting.length], questions: ['Questions', questions.length], meetings: ['Meetings', meetings.length], log: ['Log'], 'key-dates': ['Key dates', hub.milestones.length],
      decisions: ['Decisions', decidedHere(p.decisions, meetings).length], risks: ['Risks', p.risks.length], missing: ['What is missing', lacks?.found.length], updates: ['Updates', p.updates.length], people: ['People', hub.people.length], notes: ['Notes', held.notes.length], files: ['Files', held.files.length], money: ['Money'],
    };
    return at[id] ?? null;
  };
  const drawn = body.filter((b) => b.has || adding === b.id).map((b, i) => ({ ...b, i }));
  const stops = drawn.flatMap((b) => { const [name, n] = NAMES(b.id) ?? []; return name ? [{ id: b.id, name, n }] : []; });
  const put = (of: typeof drawn) => of.map((b) => <div key={b.id} data-part={b.id} style={{ order: b.i }}>{b.draw()}</div>);
  const column = (side: boolean) => put(drawn.filter((b) => !b.under && !!b.side === side));
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="pj-page"
      crumb={crumb}
      menu={menu}
      title={naming ? <Write value={p.name} name="The project’s name" onDone={(name) => (setNaming(false), name && void edit({ kind: 'set', field: 'name', value: name }))} /> : canEdit ? <button type="button" className="pj-name" title="Change its name" onClick={() => setNaming(true)}>{p.name}</button> : p.name}
      lede={
        <>
          <Pick name="Where it stands" menu={() => [...standingMenu(p, (edits) => void edit(edits), canEdit), { separator: true }, { label: said ? 'Change your own words' : 'Say it in your own words', icon: 'quote', disabled: !canEdit, run: () => void sayIt() }]}>{standing.words}</Pick>{' '}
          {said && <>You say it is {said.claim.toLowerCase()}{said.reason ? `, because ${said.reason.replace(/[.\s]+$/, '')}` : ''}. </>}
          {says.due && <span data-tone={says.dueLate ? 'late' : undefined}>{says.due} </span>}
          {says.late && <button type="button" className="pj-late" title="Show the late ones" onClick={(e) => A.openTasks(A.whereOf(e), { project: path, when: 'late' })}>{says.late}</button>}{says.late && ' '}
          {says.rest}
          {finished && all.open.length > 0 && canEdit && <> <button type="button" className="d-link" onClick={() => looseEnds(path)}>Tie them up</button></>}
        </>
      }
      acts={finished ? <Btn onClick={() => watchBuilt(path)}>Watch it built</Btn> : <><TryButton path={path} />{canEdit && <Btn kind="main" onClick={() => toStep(page.current)}>Add a step</Btn>}</>}
      tools={<><PublishedMark path={path} /><Doors path={path} /></>}
    >
      <LeftDesk path={path} />
      {!over && <StageLine api={api} value={looking} onPick={pickStage} />}
      {!over && <Band ending={ending} sure={sure} path={path} view={view} hub={hub} jobs={jobs} today={today} tone={standing.open ? standing.tone : 'none'} canEdit={canEdit} edit={(e) => void edit(e)} onDate={(id) => visit(id === 'due' ? 'facts' : id)} onPerson={(name) => A.openTasks('current', { project: path, ...(name === (hub.me || 'You') ? { ownership: 'mine' as const } : {}) })} />}
      {!over && drawn.length > 5 && (
        <Jump to={stops} onGo={visit} />
      )}
      {over ? (
        <div ref={page}>
            <OnePlan api={api} path={path} onBack={() => setOver(false)} onOpen={(ref) => { seek('index' in ref ? `${{ date: 'dates', next: 'next', risk: 'risks', decision: 'decisions', update: 'updates' }[ref.kind as 'date']}:${ref.index}` : ref.kind === 'person' ? 'people' : 'whats-next'); setOver(false); }} />
        </div>
      ) : (
      <div className="pj-spread" ref={page} onPointerDownCapture={() => (last = page.current)} onFocusCapture={() => (last = page.current)}>
        <div className="pj-col">{column(false)}</div>
        <div className="pj-col">
          {column(true)}
          {canEdit && <div className="pj-more" style={{ order: 99 }}><Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, addMenu())}>Add to this page</Btn></div>}
        </div>
        {put(drawn.filter((b) => b.under))}
      </div>
      )}
      {closer}
      <RecordFormHost />
      {slip === 'tidy' && <TidyUp path={path} onClose={() => setSlip('')} onDone={() => void api.load()} />}
      {slip === 'export' && <Exported path={path} name={p.name} onClose={() => setSlip('')} />}
      {slip === 'changed' && <Changed path={path} name={p.name} agents={api.agents} onClose={() => setSlip('')} />}
    </SheetPage>
  );
}
