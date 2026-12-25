// Every project, in one list: what needs a look first, then what is going well, on hold and finished. The same list as a
// board or as a plan over time.

import { useEffect, useMemo, useRef, useState } from 'react';
import { longDay } from '../../../../../shared/hub';
import { plainText } from '../../../../../shared/plain-text';
import type { ProjectEdit } from '../../../../../shared/project-file';
import { readProjectsView, writeProjectsView } from '../../../../../shared/projects-87';
import { isoDay, readDay, todayDay, type Zoom } from '../../../../../shared/timeline';
import type { FolderProjectOffer, ProjectCard } from '../../../../../shared/types';
import { prompt } from '../../../components/Dialogs';
import type { MenuItem } from '../../../components/Menu';
import { isDueSoon } from '../../../lib/projectLook';
import { openStarterPicker } from '../../../state/abilities';
import * as A from '../../../state/actions';
import { askInChat, setUpProjectsFromFolder } from '../../../state/chat';
import { showFileHit, useFileHits, useFileIndexStatus } from '../../../state/fileSearch';
import { openModal, requestSearch } from '../../../state/modals';
import { isReviewDue, useReviewStanding } from '../../../state/reviews';
import { showError, toast, useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { setGlance } from '../../glance';
import { Btn, Find, None, Part, Pick, PickOne, Row, Rows, SheetPage, Wait } from '../../kit/parts';
import { Many, partsOf, useEntries } from '../timeline/Many';
import { many } from '../today/say';
import { changeCard, endings, standingMenu } from './acts';
import { Board } from './Board';
import { type Card, useCards } from './cards';
import { useProjectCloser } from './closing';
import { dayMenu, Some } from './edit';
import { type BoardBy, away, cardGroup, cardStanding, type Group } from './say';

const GROUPS: [Group, string][] = [['look', 'Needs a look'], ['well', 'Going well'], ['hold', 'On hold'], ['done', 'Finished']];
type Which = 'all' | Group | 'soon';
type Look = 'list' | 'board' | 'timeline';
const LOOKS: Record<Look, string> = { list: 'List', board: 'Board', timeline: 'Over time' };
/** What a count elsewhere asks for (state/actions.ts ProjectsAsk). */
const ASKED: Record<string, Which> = { risk: 'look', track: 'well', due: 'soon', done: 'done', all: 'all' };

/** Its own day, and how far off: "6 days late", "Friday 5 March". */
export function dayOfCard(c: ProjectCard, today: number): { words: string; late: boolean } | null {
  const day = readDay(c.due, today);
  if (day === null) return c.due?.trim() ? { words: c.due.trim(), late: false } : null;
  const n = today - day;
  if (n > 0) return { words: `${n} ${n === 1 ? 'day' : 'days'} late`, late: true };
  return { words: day - today < 7 ? `Due ${away(day, today)}` : longDay(isoDay(day), isoDay(today)).replace(/^\S+ /, ''), late: false };
}
export const nextOf = (c: ProjectCard) => plainText(c.nextMine ?? c.next ?? '');

export function List({ tab, focused }: { tab: TabState; focused: boolean }) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const today = todayDay();
  const cards = useCards();
  const [offers, setOffers] = useState<FolderProjectOffer[]>([]);
  const [keeps, setKeeps] = useState<string[]>([]);
  const [which, setWhich] = useState<Which>('all');
  const [look, setLook] = useState<Look>(() => { const v = readProjectsView(); return v === 'gallery' ? 'list' : v; });
  const [by, setBy] = useState<BoardBy>('health');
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
      if (ask) (setWhich(ASKED[ask] ?? 'all'), setLook('list'), setQuery(''));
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
    const rank = { bad: 0, warn: 1, none: 2, ok: 2 };
    const day = (c: ProjectCard) => readDay(c.nextMineWhen, today) ?? readDay(c.due, today) ?? Infinity;
    return (cards ?? []).toSorted((a, b) => rank[cardStanding(a, today).tone] - rank[cardStanding(b, today).tone] || day(a) - day(b) || a.name.localeCompare(b.name));
  }, [cards, today]);
  const found = all.filter((c) => { const hay = [c.name, c.next, c.owner, c.status, c.health, c.line?.words].join(' ').toLowerCase(); return words.every((w) => hay.includes(w)); });
  const soon = (c: ProjectCard) => isDueSoon(c.due, c.status);
  const n = (g: Group) => all.filter((c) => cardGroup(c, today) === g).length;
  const shown = found.filter((c) => which === 'all' || (which === 'soon' ? soon(c) : cardGroup(c, today) === which));
  const checks = all.filter((c) => c.thin && !keeps.includes(c.path));

  useEffect(() => {
    if (focused && shown[0]) setGlance(tab.id, { path: shown[0].path });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [which, tab.id, !!shown.length, focused]);

  const change = (c: ProjectCard, edits: ProjectEdit[], says?: string) => void changeCard(c, edits, requestDone, says);
  const set = (field: 'name' | 'owner' | 'due', value: string | null): ProjectEdit => ({ kind: 'set', field, value });
  const ask = async (c: ProjectCard, title: string, field: 'name' | 'owner', had: string) => {
    const next = await prompt(title, { value: had, ok: 'Keep it' });
    if (next !== null && next.trim() !== had && (next.trim() || field === 'owner')) change(c, [set(field, next.trim() || null)]);
  };
  const menu = (c: ProjectCard): MenuItem[] => [
    { label: 'Open', icon: 'forward', run: () => A.openPath(c.path) },
    { label: 'Open beside', icon: 'splitRight', run: () => A.openPath(c.path, { where: 'beside' }) },
    { label: 'Its tasks', icon: 'task', hint: c.openNext ? `${c.openNext} open` : undefined, run: () => A.openTasks('current', { project: c.path }) },
    { separator: true },
    { label: 'Where it stands', icon: 'check', disabled: !canEdit, submenu: standingMenu(c, (edits) => change(c, edits), canEdit) },
    { label: 'When it is due', icon: 'calendar', disabled: !canEdit, submenu: dayMenu({ today: isoDay(today), had: c.due ?? '', set: (iso) => change(c, [set('due', iso)]), canEdit }) },
    { label: 'Who leads it', icon: 'person', disabled: !canEdit, hint: c.owner, run: () => void ask(c, `Who leads ${c.name}?`, 'owner', c.owner ?? '') },
    { label: 'Change its name', icon: 'pencil', disabled: !canEdit, run: () => void ask(c, 'What is it called?', 'name', c.name) },
    { separator: true },
    ...endings(c, (edits) => change(c, edits), canEdit),
  ];
  const row = (c: Card) => {
    const stand = cardStanding(c, today);
    const day = stand.open ? dayOfCard(c, today) : null;
    const next = stand.open ? nextOf(c) : '';
    return (
      <Row
        key={c.path}
        name={c.name}
        say={next ? `Next: ${next}` : stand.open ? 'Nothing next is written down.' : undefined}
        facts={<>{stand.words !== 'Finished' && stand.words !== 'On hold' && <span className="d-state" data-tone={stand.tone === 'none' ? undefined : stand.tone}>{stand.words}</span>}{c.owner && <span>{c.owner}</span>}{c.openNext > 0 && <span>{c.openNext} to do{c.late ? `, ${c.late} late` : ''}</span>}</>}
        aside={day?.words}
        late={day?.late}
        onOpen={(e) => A.openPath(c.path, { where: A.whereOf(e) })}
        onNear={() => setGlance(tab.id, { path: c.path })}
        menu={() => menu(c)}
      />
    );
  };

  const doOffer = (run: Promise<unknown>, says: string) => void run.then(() => toast(says), showError);
  const keep = (path: string) => {
    const next = [...keeps, path];
    setKeeps(next);
    window.nv.state.save('project-keeps', next).catch(() => undefined);
  };
  const newProject = () => openModal({ kind: 'new-project' });
  const setUp = () => void setUpProjectsFromFolder();
  const open = all.filter((c) => cardStanding(c, today).open);
  const nextDue = open.flatMap((c) => { const d = readDay(c.due, today); return d !== null && d >= today ? [{ c, d }] : []; }).sort((a, b) => a.d - b.d)[0];
  const says = !cards ? ' ' : !all.length ? undefined : [
    open.length ? `${many(open.length, true)} ${open.length === 1 ? 'project is' : 'projects are'} open${n('look') ? `, and ${n('look') === open.length ? (open.length === 1 ? 'it needs' : 'all of them need') : `${many(n('look'))} ${n('look') === 1 ? 'needs' : 'need'}`} a look` : ', and all is well'}.` : 'Nothing is open.',
    nextDue ? `${nextDue.c.name} is due next, ${longDay(isoDay(nextDue.d), isoDay(today)).replace(/^(\S+) /, 'on $1 ')}.` : '',
  ].filter(Boolean).join(' ');

  const bare = !!cards && !all.length && !offers.length;
  return (
    <SheetPage
      tab={tab}
      room={look === 'list' ? undefined : 'wide'}
      className="pj-list"
      title="Projects"
      lede={says}
      acts={<>{reviewDue && <Btn onClick={() => A.openWeeklyReview()}>Go over the week</Btn>}{!bare && <Btn kind="main" disabled={!canEdit} onClick={newProject}>New project</Btn>}</>}
      menu={() => [
        { label: 'Weekly review', icon: 'review', hint: reviewDue ? 'Due' : undefined, run: () => A.openWeeklyReview() },
        { label: 'Catch up every project', icon: 'refresh', hint: 'From their folders', run: () => askInChat('Catch up all my projects: what’s new or changed in each project’s folder since it was last updated? Propose the changes for each.') },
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
          <div className="d-bar">
            {(all.length > 4 || q) && <Find value={query} onChange={setQuery} placeholder="Find a project" box={find} />}
            {look === 'list' && <PickOne<Which> name="Which projects" value={which} onChange={setWhich} of={[{ id: 'all', label: 'All' }, ...GROUPS.slice(0, 1).filter(([g]) => n(g)).map(([g, label]) => ({ id: g as Which, label, count: n(g) })), ...(all.some(soon) || which === 'soon' ? [{ id: 'soon' as const, label: 'Due soon', count: all.filter(soon).length }] : []), ...GROUPS.slice(1).filter(([g]) => n(g)).map(([g, label]) => ({ id: g as Which, label, count: n(g) }))]} />}
            <span className="d-gap" />
            {look === 'board' && <Pick name="Lanes" menu={() => (['health', 'status', 'owner'] as const).map((k) => ({ label: { health: 'By how it is going', status: 'By stage', owner: 'By who leads' }[k], checked: by === k, run: () => setBy(k) }))}>{{ health: 'By how it is going', status: 'By stage', owner: 'By who leads' }[by]}</Pick>}
            <PickOne<Look> name="Shown as" value={look} onChange={(v) => (setLook(v), writeProjectsView(v))} of={(Object.keys(LOOKS) as Look[]).map((id) => ({ id, label: LOOKS[id] }))} />
          </div>
          {look === 'board' ? <Board cards={found} by={by} today={today} canEdit={canEdit} change={change} finish={requestDone} menu={menu} /> : look === 'timeline' ? <Over cards={found} today={today} zoom={zoom} onZoom={setZoom} menu={menu} /> : (
            <>
              {GROUPS.map(([g, label]) => {
                const part = shown.filter((c) => cardGroup(c, today) === g);
                return part.length > 0 && <Part key={g} name={label} count={part.length}><Some of={part} limit={g === 'done' && which === 'all' ? 4 : 60} name={label}>{row}</Some></Part>;
              })}
              {!shown.length && all.length > 0 && <None title={q ? `No project says “${q}”.` : 'Nothing here now.'} act={<Btn onClick={() => (setQuery(''), setWhich('all'))}>Show every project</Btn>} />}
              {q.length > 2 && !!inside?.on && inside.projects.some((p) => p.on) && (
                <Part name="In their files" count={hits.length >= 40 ? '40 or more' : hits.length || undefined} acts={hits.length > 0 && <Btn kind="quiet" onClick={() => requestSearch(q)}>See them all in Find</Btn>}>
                  {!hits.length ? <p className="d-said">{busy ? 'Looking inside the files.' : `No file in your projects’ folders says “${q}”.`}</p> : (
                    <Rows name="In their files">{hits.slice(0, 8).map((h) => <Row key={`${h.project}:${h.rel}`} name={h.name} say={h.snippets[0]?.text} facts={<><span>{h.projectName}</span>{h.snippets[0]?.where && <span>{h.snippets[0].where}</span>}</>} onOpen={(e) => showFileHit(h, q, A.whereOf(e))} />)}</Rows>
                  )}
                </Part>
              )}
              {!q && which === 'all' && (offers.length > 0 || checks.length > 0) && (
                <Part name="Could be projects" count={offers.length + checks.length}>
                  <Rows name="Could be projects" className="pj-ends">
                    {offers.map((o) => <Row key={o.folder} name={o.name} facts={<><span>{many(o.notes, true)} {o.notes === 1 ? 'note' : 'notes'}</span><span>{many(o.tasks, true)} {o.tasks === 1 ? 'task' : 'tasks'} to do</span></>} aside={<Btn kind="quiet" disabled={!canEdit} onClick={() => doOffer(window.nv.projects.fromFolder(o.folder), `${o.name} is a project now.`)}>Make it a project</Btn>} />)}
                    {checks.map((c) => <Row key={c.path} name={c.name} facts={<span>Marked as a project, with no tasks or dates yet</span>} aside={<><Btn kind="quiet" disabled={!canEdit} onClick={() => keep(c.path)}>Keep it</Btn><Btn kind="quiet" disabled={!canEdit} onClick={() => doOffer(window.nv.projects.unclaim(c.path), `${c.name} is a note again.`)}>Not a project</Btn></>} />)}
                  </Rows>
                </Part>
              )}
            </>
          )}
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
