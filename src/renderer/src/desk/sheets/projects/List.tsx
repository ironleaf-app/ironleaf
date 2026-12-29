// Every project: the numbers that matter first, then the projects themselves, with how far each is, where it should be by
// now, what is next and who is on it. The same ones as a list, a board, cards, or a plan over time.

import { useEffect, useMemo, useRef, useState } from 'react';
import { longDay } from '../../../../../shared/hub';
import { byWeek } from '../../../../../shared/pace';
import type { ProjectEdit } from '../../../../../shared/project-file';
import { type ProjectsView, readProjectsView, writeProjectsView } from '../../../../../shared/projects-87';
import { isoDay, readDay, todayDay, type Zoom } from '../../../../../shared/timeline';
import type { FolderProjectOffer, ProjectCard } from '../../../../../shared/types';
import { prompt } from '../../../components/Dialogs';
import type { IconName } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { isDueSoon } from '../../../lib/projectLook';
import { openStarterPicker } from '../../../state/abilities';
import * as A from '../../../state/actions';
import { askInChat, setUpProjectsFromFolder } from '../../../state/chat';
import { showFileHit, useFileHits, useFileIndexStatus } from '../../../state/fileSearch';
import { openModal, requestSearch } from '../../../state/modals';
import { isReviewDue, useReviewStanding } from '../../../state/reviews';
import { showError, toast, useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { setGlance, setWhole } from '../../glance';
import { Tally, Ways, Weeks, Whos } from '../../kit/figures';
import { Btn, Cell, type Col, Find, Keys, Ledger, None, type Order, Part, Pick, Row, Rows, SheetPage, Wait } from '../../kit/parts';
import { briefly } from '../../kit/words';
import { trialItem } from '../../../parts/trial/open';
import { useJobs } from '../../work/jobs';
import { usePast } from '../../work/past';
import { Many, partsOf, useEntries } from '../timeline/Many';
import { many } from '../today/say';
import { keep as remember, kept } from '../view/book';
import { changeCard, endings, standingMenu } from './acts';
import { type Change, DueDay, Far, nextOf, NextStep, peopleOf, Stand, StepLine, ToDo } from './bits';
import { Board, lanesOf } from './Board';
import { type Card, isMine, lineOf, useCards } from './cards';
import { useProjectCloser } from './closing';
import { dayMenu } from './edit';
import { type BoardBy, cardGroup, cardStanding, type Group } from './say';

const GROUPS: [Group, string][] = [['look', 'Needs a look'], ['well', 'Going well'], ['hold', 'On hold'], ['done', 'Finished']];
type Which = 'all' | 'open' | 'look' | 'soon' | 'hold' | 'done';
const WAYS: { id: ProjectsView; label: string; icon: IconName }[] = [{ id: 'list', label: 'List', icon: 'list' }, { id: 'board', label: 'Board', icon: 'board' }, { id: 'gallery', label: 'Cards', icon: 'grid' }, { id: 'timeline', label: 'Over time', icon: 'timeline' }];
/** What a count elsewhere asks for (state/actions.ts ProjectsAsk). */
const ASKED: Record<string, Which> = { risk: 'look', track: 'open', due: 'soon', done: 'done', all: 'all' };
const BYS: Record<BoardBy, string> = { health: 'By how it is going', status: 'By stage', owner: 'By who leads' };

const COLS: Col[] = [
  { id: 'far', w: '46px' },
  { id: 'name', label: 'Project', w: 'minmax(190px, 1.15fr)', sort: true },
  { id: 'next', label: 'Next step', w: 'minmax(190px, 1fr)', from: 'l' },
  { id: 'how', label: 'How it stands', w: '122px', from: 'm', sort: true },
  { id: 'todo', label: 'To do', w: '122px', from: 'm', sort: true },
  { id: 'pace', label: 'Done a week', w: '80px', from: 'xl', sort: true },
  { id: 'people', label: 'People', w: '86px', from: 'xl' },
  { id: 'due', label: 'Due', w: '104px', end: true, sort: true },
];
const RANK = { bad: 0, warn: 1, none: 2, ok: 2 };

export function List({ tab, focused }: { tab: TabState; focused: boolean }) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const today = todayDay();
  const cards = useCards();
  const [offers, setOffers] = useState<FolderProjectOffer[]>([]);
  const [keeps, setKeeps] = useState<string[]>([]);
  const [which, setWhich] = useState<Which>('all');
  const [look, setLook] = useState<ProjectsView>(readProjectsView);
  const [by, setBy] = useState<BoardBy>(() => kept<BoardBy>('nv-projects-by', 'health'));
  const [order, setOrder] = useState<Order | undefined>(undefined);
  const api = useJobs();
  const past = usePast();
  const [zoom, setZoom] = useState<Zoom>('months');
  const [query, setQuery] = useState('');
  const find = useRef<HTMLInputElement>(null);
  const { closer, requestDone } = useProjectCloser();
  useEffect(() => {
    window.nv.projects.folderOffers().then(setOffers, () => undefined);
  }, [revision]);
  useEffect(() => {
    window.nv.state.load<string[]>('project-keeps').then((v) => setKeeps(Array.isArray(v) ? v : []), () => undefined);
    const take = () => {
      const ask = A.takeProjectsAsk();
      if (ask) (setWhich(ASKED[ask.filter ?? 'all'] ?? 'all'), setLook((l) => ask.look ?? (l === 'timeline' ? 'list' : l)), setQuery(''));
    };
    take();
    window.addEventListener('nv-projects-ask', take);
    return () => window.removeEventListener('nv-projects-ask', take);
  }, []);

  const review = useReviewStanding(revision);
  const reviewDue = isReviewDue(review, new Date(), false);
  const inside = useFileIndexStatus();
  const { hits, busy } = useFileHits(query, { min: 3, limit: 40 });
  const q = query.trim();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const all = useMemo(() => {
    const day = (c: ProjectCard) => readDay(c.nextMineWhen, today) ?? readDay(c.due, today) ?? Infinity;
    const how = (a: Card, b: Card) => RANK[cardStanding(a, today).tone] - RANK[cardStanding(b, today).tone] || day(a) - day(b);
    const by: Record<string, (a: Card, b: Card) => number> = {
      how,
      name: () => 0,
      todo: (a, b) => b.late - a.late || b.openNext - a.openNext,
      pace: (a, b) => b.weeks.reduce((n, w) => n + w.n, 0) - a.weeks.reduce((n, w) => n + w.n, 0),
      due: (a, b) => (readDay(a.due, today) ?? 1e9) - (readDay(b.due, today) ?? 1e9),
    };
    const put = by[order?.by ?? 'how'] ?? how;
    return (cards ?? []).toSorted((a, b) => (order?.up ? -1 : 1) * (put(a, b) || a.name.localeCompare(b.name)));
  }, [cards, today, order]);
  const found = all.filter((c) => { const hay = [c.name, c.next, c.owner, ...(c.people ?? []), c.status, c.health, c.line?.words].join(' ').toLowerCase(); return words.every((w) => hay.includes(w)); });
  const soon = (c: ProjectCard) => isDueSoon(c.due, c.status);
  const n = (g: Group) => all.filter((c) => cardGroup(c, today) === g).length;
  const fits = (c: Card) => { const g = cardGroup(c, today); return which === 'all' || (which === 'soon' ? soon(c) : which === 'open' ? g === 'look' || g === 'well' : g === which); };
  const shown = found.filter(fits);
  const checks = all.filter((c) => c.thin && !keeps.includes(c.path));

  useEffect(() => {
    if (focused && shown[0]) setGlance(tab.id, { path: shown[0].path });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [which, tab.id, !!shown.length, focused]);

  const change: Change = (c, edits, says) => void changeCard(c, edits, requestDone, says);
  const set = (field: 'name' | 'owner' | 'due', value: string | null): ProjectEdit => ({ kind: 'set', field, value });
  const ask = async (c: ProjectCard, title: string, field: 'name' | 'owner', had: string) => {
    const next = await prompt(title, { value: had, ok: 'Keep it' });
    if (next !== null && next.trim() !== had && (next.trim() || field === 'owner')) change(c, [set(field, next.trim() || null)]);
  };
  const menu = (c: ProjectCard): MenuItem[] => [
    { label: 'Open', icon: 'forward', run: () => A.openPath(c.path) },
    { label: 'Open beside', icon: 'splitRight', run: () => A.openPath(c.path, { where: 'beside' }) },
    { label: 'Its tasks', icon: 'task', hint: c.openNext ? `${c.openNext} open` : undefined, run: () => A.openTasks('current', { project: c.path }) },
    trialItem(c.path),
    { separator: true },
    { label: 'Where it stands', icon: 'check', disabled: !canEdit, submenu: standingMenu(c, (edits) => change(c, edits), canEdit) },
    { label: 'When it is due', icon: 'calendar', disabled: !canEdit, submenu: dayMenu({ today: isoDay(today), had: c.due ?? '', set: (iso) => change(c, [set('due', iso)]), canEdit }) },
    { label: 'Who leads it', icon: 'person', disabled: !canEdit, hint: c.owner, run: () => void ask(c, `Who leads ${c.name}?`, 'owner', c.owner ?? '') },
    { label: 'Change its name', icon: 'pencil', disabled: !canEdit, run: () => void ask(c, 'What is it called?', 'name', c.name) },
    { separator: true },
    ...endings(c, (edits) => change(c, edits), canEdit),
  ];
  const ordered = !!order && look === 'list';
  // A board or a plan has the whole desk: a lane cut off at the edge says nothing.
  useEffect(() => (setWhole(tab.id, look === 'board' || look === 'timeline'), () => setWhole(tab.id, false)), [tab.id, look]);
  const near = (c: Card) => setGlance(tab.id, { path: c.path });
  const top = Math.max(1, ...all.flatMap((c) => c.weeks.map((w) => w.n)));
  const row = (c: Card) => {
    const stand = cardStanding(c, today);
    const next = stand.open ? nextOf(c) : '';
    return (
      <Row
        key={c.path}
        lead={<Far c={c} today={today} />}
        name={c.name}
        say={lineOf(c) || next ? <>{lineOf(c) && <span className="pj-line" data-tone={lineOf(c)!.tone}>{lineOf(c)!.words}</span>}{next && <span data-below="l">Next: {briefly(next, 80)}</span>}</> : undefined}
        facts={<span data-below="m">{stand.words}{c.openNext > 0 && `, ${c.openNext} to do${c.late ? `, ${c.late} late` : ''}`}</span>}
        cells={
          <>
            <Cell from="l">{stand.open && <NextStep c={c} api={api} />}</Cell>
            <Cell from="m"><Stand c={c} today={today} change={change} canEdit={canEdit} /></Cell>
            <Cell from="m">{stand.open && <ToDo c={c} />}</Cell>
            <Cell from="xl">{c.weeks.some((w) => w.n > 0) && stand.open && <Weeks of={c.weeks} top={top} />}</Cell>
            <Cell from="xl"><Whos of={peopleOf(c)} most={2} /></Cell>
            <Cell end><DueDay c={c} today={today} change={change} canEdit={canEdit} /></Cell>
          </>
        }
        onOpen={(e) => A.openPath(c.path, { where: A.whereOf(e) })}
        onNear={() => near(c)}
        menu={() => menu(c)}
      />
    );
  };

  const card = (c: Card) => <InFull key={c.path} c={c} today={today} change={change} canEdit={canEdit} api={api} top={top} menu={() => menu(c)} near={() => near(c)} />;

  const doOffer = (run: Promise<unknown>, says: string) => void run.then(() => toast(says), showError);
  const keep = (path: string) => {
    const next = [...keeps, path];
    setKeeps(next);
    window.nv.state.save('project-keeps', next).catch(() => undefined);
  };
  const newProject = () => openModal({ kind: 'new-project' });
  const setUp = () => void setUpProjectsFromFolder();
  const open = all.filter((c) => cardStanding(c, today).open);
  const weeks = useMemo(() => {
    if (!past) return [];
    const on = isoDay(today);
    return byWeek(past.finished.filter((f) => f.project), on, 8, past.since);
  }, [past, today]);
  const nextDue = open.flatMap((c) => { const d = readDay(c.due, today); return d !== null && d >= today ? [{ c, d }] : []; }).sort((a, b) => a.d - b.d)[0];
  const says = !cards ? ' ' : !all.length ? undefined : [
    open.length ? `${many(open.length, true)} ${open.length === 1 ? 'project is' : 'projects are'} open${n('look') ? `, and ${n('look') === open.length ? (open.length === 1 ? 'it needs' : 'all of them need') : `${many(n('look'))} ${n('look') === 1 ? 'needs' : 'need'}`} a look` : ', and all is well'}.` : 'Nothing is open.',
    nextDue ? `${nextDue.c.name} is due next, ${longDay(isoDay(nextDue.d), isoDay(today)).replace(/^(\S+) /, 'on $1 ')}.` : '',
  ].filter(Boolean).join(' ');

  const bare = !!cards && !all.length && !offers.length;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="pj-list"
      title="Projects"
      lede={says}
      acts={<>{reviewDue && <Btn onClick={() => A.openWeeklyReview()}>Go over the week</Btn>}{!bare && <Btn kind="main" disabled={!canEdit} onClick={newProject}>New project</Btn>}</>}
      menu={() => [
        { label: 'Weekly review', icon: 'review', hint: reviewDue ? 'Due' : undefined, run: () => A.openWeeklyReview() },
        { label: 'Catch up every project', ai: true, icon: 'refresh', hint: 'From their folders', run: () => askInChat('Catch up all my projects: what’s new or changed in each project’s folder since it was last updated? Propose the changes for each.') },
        { label: 'See them all on a canvas', icon: 'canvas', run: () => void import('../../../views/canvas/projectBoards').then((m) => m.openPortfolioBoard()) },
        { separator: true },
        { label: 'Start from a template', icon: 'template', disabled: !canEdit, run: () => openStarterPicker() },
        { label: 'Set up more from a folder', icon: 'folderPlus', disabled: !canEdit, run: setUp },
      ]}
    >
      {!cards ? <Wait lines={7} name="Reading your projects" /> : bare ? (
        <None title="Work with an end to it" act={<div className="pj-acts"><Btn kind="main" disabled={!canEdit} onClick={newProject}>New project</Btn><Btn disabled={!canEdit} onClick={setUp}>Set up from a folder</Btn></div>}>
          Each project gets one page: where it stands, what is next, its dates, people, notes and files. Point Ironleaf at the folder your projects live in and it sets them all up.
        </None>
      ) : (
        <div onKeyDown={(e) => { if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea')) (e.preventDefault(), find.current?.focus()); }}>
          <Tally<Exclude<Which, 'all'> | 'week'>
            name="Your projects in numbers"
            value={which === 'all' ? ('' as 'open') : which}
            onChange={(id) => (id === 'week' ? A.openTasks('current', { when: 'done' }) : setWhich(which === id ? 'all' : id))}
            of={[
              { id: 'open', n: open.length, label: open.length === 1 ? 'open project' : 'open projects' },
              { id: 'look', n: n('look'), label: 'need a look', tone: 'late' },
              { id: 'soon', n: all.filter(soon).length, label: 'due in a week', tone: 'soon' },
              { id: 'hold', n: n('hold'), label: 'on hold' },
              { id: 'done', n: n('done'), label: 'finished' },
              { id: 'week', n: weeks.at(-1)?.n ?? 0, label: 'done this week', draw: weeks.length > 1 && <Weeks of={weeks} height={38} name="Tasks done on projects" />, title: 'Tasks done lately' },
            ]}
          />
          <div className="d-bar">
            {(all.length > 4 || q) && <Find value={query} onChange={setQuery} placeholder="Find a project" box={find} />}
            {look !== 'timeline' && <Pick name="In groups" menu={() => (Object.keys(BYS) as BoardBy[]).map((k) => ({ label: BYS[k], checked: !ordered && by === k, run: () => (setBy(k), setOrder(undefined), remember('nv-projects-by', k)) }))}>{ordered ? 'In one list' : BYS[by]}</Pick>}
            <span className="d-gap" />
            <Ways value={look} onChange={(v) => (setLook(v), writeProjectsView(v))} of={WAYS} />
          </div>
          {look === 'board' ? (
            <Board cards={shown} by={by} today={today} canEdit={canEdit} change={change} finish={requestDone} menu={menu} api={api} near={near} />
          ) : look === 'timeline' ? (
            <Over cards={shown} today={today} zoom={zoom} onZoom={setZoom} menu={menu} />
          ) : (
            <>
              {look === 'list' && shown.length > 0 && <Ledger name="Projects" cols={COLS} order={order} onOrder={setOrder}>{order && shown.map(row)}</Ledger>}
              {look === 'gallery' && by === 'health' ? (
                // Each card says how it stands: in one run, the worst first, no row is left half empty.
                <div className="g-cards">{(which === 'done' || q ? shown : shown.filter((c) => cardGroup(c, today) !== 'done')).map(card)}</div>
              ) : (look !== 'list' || !order) && (
                lanesOf(shown, by, today).filter((l) => l.cards.length).map((l) => {
                  const few = l.id === 'done' && which !== 'done' && !q ? l.cards.slice(0, 4) : l.cards;
                  const more = few.length < l.cards.length && <Btn kind="quiet" className="d-rows-more" onClick={() => setWhich('done')}>All {l.cards.length} finished</Btn>;
                  return look === 'gallery' ? (
                    <Part key={l.id} name={l.label} count={l.cards.length}><div className="g-cards">{few.map(card)}</div>{more}</Part>
                  ) : (
                    <section key={l.id} className="pj-group">
                      <h2 className="d-sub">{l.label}<span className="d-count">{l.cards.length}</span></h2>
                      <Ledger name={l.label} cols={COLS} bare>{few.map(row)}</Ledger>
                      {more}
                    </section>
                  );
                })
              )}
              {!shown.length && all.length > 0 && <None title={q ? `No project says “${q}”.` : 'Nothing here now.'} act={<Btn onClick={() => (setQuery(''), setWhich('all'))}>Show every project</Btn>} />}
              {look === 'list' && q.length > 2 && !!inside?.on && inside.projects.some((p) => p.on) && (
                <Part name="In their files" count={hits.length >= 40 ? '40 or more' : hits.length || undefined} acts={hits.length > 0 && <Btn kind="quiet" onClick={() => requestSearch(q)}>See them all in Find</Btn>}>
                  {!hits.length ? <p className="d-said">{busy ? 'Looking inside the files.' : `No file in your projects’ folders says “${q}”.`}</p> : (
                    <Rows name="In their files">{hits.slice(0, 8).map((h) => <Row key={`${h.project}:${h.rel}`} name={h.name} say={h.snippets[0]?.text} facts={<><span>{h.projectName}</span>{h.snippets[0]?.where && <span>{h.snippets[0].where}</span>}</>} onOpen={(e) => showFileHit(h, q, A.whereOf(e))} />)}</Rows>
                  )}
                </Part>
              )}
              {!q && which === 'all' && look === 'list' && (offers.length > 0 || checks.length > 0) && (
                <Part name="Could be projects" count={offers.length + checks.length}>
                  <Rows name="Could be projects" className="pj-ends">
                    {offers.map((o) => <Row key={o.folder} name={o.name} facts={<><span>{many(o.notes, true)} {o.notes === 1 ? 'note' : 'notes'}</span><span>{many(o.tasks, true)} {o.tasks === 1 ? 'task' : 'tasks'} to do</span></>} aside={<Btn kind="quiet" disabled={!canEdit} onClick={() => doOffer(window.nv.projects.fromFolder(o.folder), `${o.name} is a project now.`)}>Make it a project</Btn>} />)}
                    {checks.map((c) => <Row key={c.path} name={c.name} facts={<span>Marked as a project, with no tasks or dates yet</span>} aside={<><Btn kind="quiet" disabled={!canEdit} onClick={() => keep(c.path)}>Keep it</Btn><Btn kind="quiet" disabled={!canEdit} onClick={() => doOffer(window.nv.projects.unclaim(c.path), `${c.name} is a note again.`)}>Not a project</Btn></>} />)}
                  </Rows>
                </Part>
              )}
            </>
          )}
          {all.length > 0 && look !== 'timeline' && <Keys of={[...(all.length > 4 || q ? [['/', 'find'] as const] : []), ['↑ ↓', 'move'], ['Enter', 'open'], ...(look === 'board' ? [['Alt ← →', 'to another lane'] as const] : []), ['Right click', 'everything else']]} />}
        </div>
      )}
      {closer}
    </SheetPage>
  );
}

function Over({ cards, today, zoom, onZoom, menu }: { cards: ProjectCard[]; today: number; zoom: Zoom; onZoom(z: Zoom): void; menu(c: ProjectCard): MenuItem[] }) {
  const { entries, rows, problems, late, load } = useEntries(today);
  const of = useMemo(() => new Map(cards.map((c) => [c.path, c])), [cards]);
  const parts = useMemo(() => partsOf(GROUPS.slice(0, 3).map(([g, label]) => ({ key: g, label, rows: (rows ?? []).filter((r) => of.has(r.path) && cardGroup(of.get(r.path)!, today) === g) })).concat({ key: 'done', label: 'Finished', rows: (rows ?? []).filter((r) => of.has(r.path) && r.done) }), problems, today, late), [rows, of, problems, today, late]);
  if (!entries || !rows) return <Wait lines={7} name="Laying out the dates" />;
  return <Many parts={parts} entries={entries} rows={rows} load={load} today={today} zoom={zoom} onZoom={onZoom} menu={(path) => (of.has(path) ? menu(of.get(path)!) : [])} />;
}

/** One project as a card: the same facts with room for the three steps that come next. */
export function InFull({ c, today, change, canEdit, api, top, menu, near }: { c: Card; today: number; change: Change; canEdit: boolean; api: ReturnType<typeof useJobs>; top: number; menu(): MenuItem[]; near(): void }) {
  const open = cardStanding(c, today).open;
  const steps = [...c.steps.filter(isMine), ...c.steps.filter((j) => !isMine(j))].slice(0, 3);
  return (
    <article className="g-card pj-card" onPointerEnter={near} onFocus={near} onContextMenu={(e) => (e.preventDefault(), openMenu(e, menu()))}>
      <header>
        <Far c={c} today={today} size={76} />
        <div>
          <h3><button type="button" onClick={(e) => A.openPath(c.path, { where: A.whereOf(e) })}>{c.name}</button></h3>
          <span className="pj-card-stand"><Stand c={c} today={today} change={change} canEdit={canEdit} />{c.weeks.some((w) => w.n > 0) && open && <Weeks of={c.weeks} top={top} height={20} />}</span>
          {lineOf(c) && <span className="pj-line" data-tone={lineOf(c)!.tone}>{lineOf(c)!.words}</span>}
        </div>
      </header>
      {open && steps.length > 0 && <div className="pj-steps">{steps.map((j) => <StepLine key={j.t.key} job={j} api={api} />)}</div>}
      {open && !steps.length && <p className="d-said">Nothing next is written down.</p>}
      <footer>
        <ToDo c={c} />
        <Whos of={peopleOf(c)} />
        <DueDay c={c} today={today} change={change} canEdit={canEdit} />
      </footer>
    </article>
  );
}
