// An area of life on one page: its numbers, the days it has coming, its projects and how far each is, who has what, then
// its notes, people, files and pictures. A number or a person pressed leaves just that on the page. New things made here
// go in it.

import { useEffect, useMemo, useRef, useState } from 'react';
import { AREA_COLORS, AREA_ICONS, changeArea, homeIn, type Area, type AreaKind } from '../../../../shared/areas';
import { LIFE_MODULES, modulesOn } from '../../../../shared/life-modules';
import { isoDay, todayDay } from '../../../../shared/timeline';
import { prompt } from '../../components/Dialogs';
import type { IconName } from '../../components/Icon';
import { openMenu, type MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { areaOfTab, changeAreas, kindOfTab, renameArea, useAreaItems, useAreas, type ItemRow } from '../../state/areas';
import { choosePaper } from '../../parts/life-paper/worn';
import { openLife } from '../../state/life';
import { openModal } from '../../state/modals';
import { openModule, useModules } from '../../state/modules';
import { getNoteTypes, newNoteOfType } from '../../state/noteTypes';
import { showError, toast, useApp } from '../../state/store';
import { newProject } from '../../state/templates';
import type { TabState } from '../../state/workspace';
import { NO_AREA } from '../../views/areaTabs';
import { Load, Shelf, Tally } from '../kit/figures';
import { Btn, Keys, Ledger, None, Part, Row, SheetPage, Tool, Wait, Word } from '../kit/parts';
import { Jobs } from '../work/JobRows';
import { type Job, useJobs } from '../work/jobs';
import { useNoteRows } from '../work/notes';
import { Coming } from './area/Coming';
import { FileRow, foldersOf, NOTE_COLS, NoteRow, PersonRow, Pictures } from './area/rows';
import { useWords } from './library/words';
import { changeCard, endings, standingMenu } from './projects/acts';
import { loadOf } from './projects/Band';
import { type Card, isLate, useCards } from './projects/cards';
import { useProjectCloser } from './projects/closing';
import { Fold, Some } from './projects/edit';
import { InFull } from './projects/List';
import { cardGroup, cardStanding } from './projects/say';
import { many } from './today/say';

const newest = (a: ItemRow, b: ItemRow) => b.mtime - a.mtime;
/** What the page is narrowed to: one of its numbers, or a person, as "who:mia tran". */
type Only = '' | 'projects' | 'late' | 'soon' | 'people' | 'notes' | 'files' | `who:${string}`;

const listed = (words: (string | false | 0)[]): string => words.filter(Boolean).join(', ').replace(/, ([^,]+)$/, ' and $1');
const nOf = (n: number, one: string, more: string) => n > 0 && `${many(n)} ${n === 1 ? one : more}`;

export function AreaSheet({ tab }: { tab: TabState; focused: boolean }) {
  const config = useAreas();
  const id = areaOfTab(tab) ?? '';
  const area = id === '' ? NO_AREA : config?.areas.find((a) => a.id === id);
  const kind = kindOfTab(tab);
  const items = useAreaItems();
  const rows = useNoteRows();
  const canEdit = useApp((s) => s.canEdit);
  const byPath = useApp((s) => s.byPath);
  const switches = useModules();
  const cards = useCards();
  const api = useJobs();
  const [only, setOnly] = useState<Only>('');
  const [folders, setFolders] = useState<string[]>([]);
  const { closer, requestDone } = useProjectCloser();
  const body = useRef<HTMLDivElement>(null);
  const today = todayDay();
  const iso = isoDay(today);
  const mine = useMemo(() => items.filter((r) => (r.area ?? '') === id), [items, id]);
  const said = useMemo(() => new Map(rows.map((r) => [r.path, r])), [rows]);
  const own = (k: AreaKind) => mine.filter((r) => r.kind === k && !r.project).sort(newest);
  /** Its open tasks: those on its projects and those in its own notes, whoever has them. */
  const jobs = useMemo(() => {
    const here = new Set(mine.map((r) => r.path));
    return (api.jobs ?? []).filter((j) => here.has(j.t.path) || (j.t.project && here.has(j.t.project)));
  }, [api.jobs, mine]);
  // Opened at one of its kinds: the page goes there.
  useEffect(() => {
    if (kind !== 'projects') body.current?.querySelector(`[data-part="${kind}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [tab.path, kind, !!cards]);
  useEffect(() => (setOnly(''), setFolders([])), [tab.path]);
  // Its notes, in the folders picked, and the first line of each in sight.
  const inSight = only === 'notes' ? 60 : 9;
  const notes = useMemo(() => mine.filter((r) => r.kind === 'notes' && !r.project && (!folders.length || folders.includes(foldersOf(r.path)[0] ?? ''))).sort(newest), [mine, folders]);
  useWords(useMemo(() => notes.slice(0, inSight).flatMap((r) => said.get(r.path) ?? []), [notes, inSight, said]));

  if (!config || !area)
    return (
      <SheetPage tab={tab} title="Area">
        <None title={config ? 'This area isn’t here any more' : 'Your notes aren’t set out by area yet'} act={<Btn kind="main" disabled={!canEdit} onClick={() => openLife({ kind: config ? 'areas' : 'migration' })}>{config ? 'Manage areas' : 'Set out by area'}</Btn>}>
          {config ? 'It was taken off the list of areas. Its folder and everything in it are where they were.' : 'Work, home, family: an area puts everything about one part of your life on one page.'}
        </None>
      </SheetPage>
    );

  const paths = new Set(own('projects').map((r) => r.path));
  const projects = (cards ?? []).filter((c) => paths.has(c.path));
  const rank = { look: 0, well: 1, hold: 2, done: 3 };
  const ranked = projects.toSorted((a, b) => rank[cardGroup(a, today)] - rank[cardGroup(b, today)] || a.name.localeCompare(b.name));
  const live = ranked.filter((c) => cardStanding(c, today).open);
  const resting = ranked.filter((c) => !cardStanding(c, today).open);
  const look = live.filter((c) => cardGroup(c, today) === 'look').length;
  const [allNotes, people, files, assets] = (['notes', 'people', 'files', 'assets'] as const).map(own);
  const inFolder = new Map<string, number>();
  for (const r of allNotes) inFolder.set(foldersOf(r.path)[0] ?? '', (inFolder.get(foldersOf(r.path)[0] ?? '') ?? 0) + 1);
  const held = (k: AreaKind) => mine.filter((r) => r.kind === k && r.project).sort(newest);
  const pictures = [...assets, ...held('assets')];
  const inProjects = held('files');
  const rooms = LIFE_MODULES.filter((m) => m.area === id);
  const on = new Set(modulesOn(switches).map((m) => m.id));
  const off = rooms.filter((m) => !on.has(m.id));
  const late = jobs.filter(isLate);
  const soon = jobs.filter((j) => !isLate(j) && !!j.t.due && j.t.due >= iso && j.t.due <= isoDay(today + 6));
  const load = loadOf(jobs, api.me || 'You');
  const busy = new Set(load.map((x) => x.id.toLowerCase()));
  const top = Math.max(1, ...projects.flatMap((c) => c.weeks.map((w) => w.n)));

  const change = (patch: Partial<Area>) => void changeAreas((c) => changeArea(c, id, patch)).catch(showError);
  const title = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);
  const makes = (): MenuItem[] => [
    { label: 'A project', icon: 'layers', run: newProject },
    ...getNoteTypes().filter((t) => !t.hidden && t.id !== 'project' && t.id !== 'doc').map((t): MenuItem => ({ label: `A ${t.name.toLocaleLowerCase('en-AU')}`.replace(/^A (?=[aeiou])/, 'An '), icon: t.icon as IconName, run: () => void newNoteOfType(t.id, { folder: homeIn(area, t.folder || 'Notes') }) })),
    { label: 'An organisation', icon: 'briefcase', run: () => void window.nv.life.people.make([{ name: 'New organisation', type: 'org', area: id }]).then(({ made: [path] }) => path && A.openPath(path, { mode: 'live' }), showError) },
    { label: 'A file from this computer', icon: 'paperclip', run: () => void A.pickLooseFiles() },
  ];
  const menu = (): MenuItem[] => id === '' ? [{ label: 'Manage areas', icon: 'settings', run: () => openLife({ kind: 'areas' }) }] : [
    { label: 'Rename it', icon: 'pencil', disabled: !canEdit, run: () => void prompt('Rename the area', { message: 'Its folder is renamed with it, and every link keeps working.', value: area.name, ok: 'Rename it' }).then((name) => void (name?.trim() && renameArea(id, name).then(() => toast(`The area is ${name.trim()} now.`), showError))) },
    { label: 'Its mark in lists', icon: area.icon as IconName, submenu: AREA_ICONS.map((ic) => ({ label: title(ic), icon: ic as IconName, checked: area.icon === ic, run: () => change({ icon: ic }) })) },
    { label: 'Its colour in lists', icon: 'palette', submenu: AREA_COLORS.map((c) => ({ label: title(c), checked: area.color === c, run: () => change({ color: c }) })) },
    { label: 'Its paper…', icon: 'brush', disabled: !canEdit, run: () => choosePaper({ is: 'area', id }) },
    { separator: true },
    { label: 'New things go here', checked: config.home === id, disabled: area.quiet, run: () => void changeAreas((c) => ({ ...c, home: id })).catch(showError) },
    { label: 'Keep it out of Today and Find', checked: !!area.quiet, run: () => change({ quiet: !area.quiet }) },
    { label: 'Hide it from the Index', checked: !!area.hidden, run: () => change({ hidden: !area.hidden }) },
    { separator: true },
    { label: 'Manage areas', icon: 'settings', run: () => openLife({ kind: 'areas' }) },
  ];

  const project = (c: Card) => {
    const edits = (e: Parameters<typeof changeCard>[1], says?: string) => void changeCard(c, e, requestDone, says);
    return (
      <InFull
        key={c.path}
        c={c}
        today={today}
        canEdit={canEdit}
        api={api}
        top={top}
        near={() => undefined}
        change={(_, e, says) => edits(e, says)}
        menu={() => [
          { label: 'Open', icon: 'forward', run: () => A.openPath(c.path) },
          { label: 'Open beside', icon: 'splitRight', run: () => A.openPath(c.path, { where: 'beside' }) },
          { label: 'Its tasks', icon: 'task', hint: c.openNext ? `${c.openNext} open` : undefined, run: () => A.openTasks('current', { project: c.path }) },
          { label: 'Its risks', icon: 'warning', hint: c.risks ? String(c.risks) : undefined, run: () => A.openProjectAt(c.path, 'risks') },
          { label: 'Its decisions', icon: 'check', run: () => A.openProjectAt(c.path, 'decisions') },
          { label: 'Where it stands', icon: 'check', disabled: !canEdit, submenu: standingMenu(c, edits, canEdit) },
          { separator: true },
          ...endings(c, edits, canEdit),
        ]}
      />
    );
  };
  const note = (r: ItemRow) => <NoteRow key={r.path} r={r} row={said.get(r.path)} />;
  const person = (r: ItemRow) => <PersonRow key={r.path} r={r} note={byPath.get(r.path)} />;
  const file = (r: ItemRow) => <FileRow key={r.path} r={r} />;
  const plus = (name: string, run: () => void) => canEdit && id !== '' && <Tool icon="plus" name={name} onClick={run} />;
  const toggle = (next: Only) => setOnly((o) => (o === next ? '' : next));

  // ── Its parts ──
  const theProjects = (
    <Part name="Projects" count={live.length || undefined} acts={plus('New project', newProject)}>
      {live.length > 0 && <div className="g-cards">{live.slice(0, only === 'projects' ? undefined : 6).map(project)}</div>}
      {live.length > 6 && only !== 'projects' && <Btn kind="quiet" className="d-rows-more" onClick={() => setOnly('projects')}>All {live.length}</Btn>}
      {resting.length > 0 && (only === 'projects' || !live.length ? <><h3 className="pl-under">On hold and finished</h3><div className="g-cards">{resting.map(project)}</div></> : <Fold name="On hold and finished" n={resting.length}><div className="g-cards">{resting.map(project)}</div></Fold>)}
    </Part>
  );
  const theLedger = (list: readonly ItemRow[]) => <Ledger name="Notes" cols={NOTE_COLS} bare>{list.map(note)}</Ledger>;
  const theNotes = (limit: number) => <Part name="Notes" count={notes.length} acts={plus('New note', () => void newNoteOfType(undefined, { folder: homeIn(area, 'notes') }))}>{theLedger(notes.slice(0, limit))}{notes.length > limit && <Btn kind="quiet" className="d-rows-more" onClick={() => setOnly('notes')}>All {notes.length}</Btn>}</Part>;
  const thePeople = (limit: number) => {
    // Whoever has something to do is said above with how much; the rest are named here.
    const rest = only === 'people' ? people : people.filter((r) => !busy.has(r.title.toLowerCase()));
    return (
      <Part name="People" count={people.length || undefined} acts={plus('New person', () => void newNoteOfType('person', { folder: homeIn(area, 'people') }))}>
        {load.length > 0 && <Load of={load.slice(0, only === 'people' ? undefined : 6)} name="Who has what" onPick={(who) => setOnly(`who:${who}`)} />}
        {rest.length > 0 && <Some of={rest} name="People" limit={limit}>{person}</Some>}
      </Part>
    );
  };
  const theFiles = (limit: number) => (
    <Part name="Files" count={files.length || undefined} acts={plus('Add a file', () => void A.pickLooseFiles())}>
      {files.length > 0 && <Some of={files} name="Files" limit={limit}>{file}</Some>}
      {inProjects.length > 0 && <Fold name="In its projects" n={inProjects.length}><Some of={inProjects} name="In its projects">{file}</Some></Fold>}
    </Part>
  );
  const thePages = (
    <Part name="Its pages" acts={off.length > 0 && <Btn kind="quiet" onClick={() => openModal({ kind: 'settings', section: 'modules' })}>{off.length} more to turn on</Btn>}>
      {rooms.length > off.length ? <Some of={rooms.filter((m) => on.has(m.id))} name="Its pages" limit={10}>{(m) => <Row key={m.id} name={m.name} say={m.words} onOpen={() => openModule(m.id)} />}</Some> : <p className="d-said">{listed(off.slice(0, 4).map((m) => m.name))} can {off.length === 1 ? '' : 'each '}have a page here.</p>}
    </Part>
  );
  const parts: { id: string; side?: boolean; has: boolean; draw(): React.ReactNode }[] = [
    { id: 'folders', side: true, has: inFolder.size > 1 && allNotes.length > 6, draw: () => <Shelf name="Folders" of={[...inFolder].map(([f, n]) => ({ id: f, name: f || 'Not in a folder', n })).sort((a, b) => b.n - a.n)} value={folders} onChange={setFolders} /> },
    { id: 'notes', has: allNotes.length > 0, draw: () => theNotes(9) },
    { id: 'people', side: true, has: people.length + load.length > 0, draw: () => thePeople(6) },
    { id: 'files', side: true, has: files.length + inProjects.length > 0, draw: () => theFiles(6) },
    { id: 'assets', side: true, has: pictures.length > 0, draw: () => <Part name="Pictures and media" count={pictures.length}><Pictures of={pictures} /></Part> },
    { id: 'rooms', side: true, has: rooms.length > 0, draw: () => thePages },
  ];
  const shown = parts.filter((p) => p.has).map((p, i) => ({ ...p, i }));
  const column = (side: boolean) => shown.filter((p) => !!p.side === side).map((p) => <div key={p.id} data-part={p.id} style={{ order: p.i }}>{p.draw()}</div>);
  const lone = !shown.some((p) => !p.side) || !shown.some((p) => p.side);
  const some = projects.length + shown.filter((p) => p.id !== 'rooms').length > 0;
  const sums = ([
    { id: 'projects', n: live.length || projects.length, label: `${live.length ? 'open ' : ''}${(live.length || projects.length) === 1 ? 'project' : 'projects'}` },
    { id: 'late', n: late.length, label: late.length === 1 ? 'late task' : 'late tasks', tone: 'late' },
    { id: 'soon', n: soon.length, label: 'due in a week', tone: 'soon' },
    { id: 'people', n: people.length, label: people.length === 1 ? 'person' : 'people' },
    { id: 'notes', n: allNotes.length, label: allNotes.length === 1 ? 'note' : 'notes' },
    { id: 'files', n: files.length, label: files.length === 1 ? 'file' : 'files' },
  ] as const).filter((s) => s.n || only === s.id);

  // ── Narrowed to one of its numbers, or a person ──
  const who = only.startsWith('who:') ? load.find((x) => x.id === only.slice(4)) : undefined;
  const whose = who && people.find((r) => r.title.toLowerCase() === who.id.toLowerCase());
  const tasks = (name: string, list: readonly Job[], none: string, acts?: React.ReactNode) => (
    <Part name={name} count={list.length} acts={acts}>{list.length ? <Jobs jobs={list} api={api} name={name} where limit={60} /> : <p className="d-said">{none}</p>}</Part>
  );
  const narrowed = (): React.ReactNode => {
    if (only === 'projects') return theProjects;
    if (only === 'late') return tasks('Late', late, 'Nothing here is late.');
    if (only === 'soon') return tasks('Due in a week', soon, 'Nothing is due in the next seven days.');
    if (only === 'people') return thePeople(60);
    if (only === 'notes') return theNotes(400);
    if (only === 'files') return theFiles(60);
    const list = who ? jobs.filter((j) => (loadOf([j], api.me || 'You')[0]?.id) === who.id) : [];
    return tasks(who?.name ?? 'Nobody', list, 'Nothing left to do here.', whose && <Btn kind="quiet" onClick={(e) => A.openPath(whose.path, { where: A.whereOf(e) })}>Open their page</Btn>);
  };

  const holds = listed([nOf(allNotes.length, 'note', 'notes'), nOf(people.length, 'person', 'people'), nOf(files.length, 'file', 'files')]);
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="pj-area"
      title={area.name}
      lede={<>
        {area.about && `${area.about}. `}
        {live.length > 0 && `${many(live.length, true)} ${live.length === 1 ? 'project is' : 'projects are'} open${look ? `, and ${many(look)} ${look === 1 ? 'needs' : 'need'} a look` : ''}. `}
        {!live.length && holds && `It holds ${holds}. `}
        {area.quiet && 'It is kept out of Today and Find.'}
      </>}
      acts={canEdit && (id === '' ? <Btn kind="main" onClick={() => openLife({ kind: 'migration' })}>Move into areas</Btn> : <Btn kind="main" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, makes())}>New here</Btn>)}
      menu={menu}
    >
      <div ref={body}>
        {!cards ? <Wait lines={7} name="Reading the area" /> : !some ? (
          <>
            <None title={id === '' ? 'Everything is in an area' : 'Nothing in it yet'}>{id === '' ? 'Things that belong to no area show here until you move them.' : 'Projects, notes, people and files you make here stay together on this page.'}</None>
            {rooms.length > 0 && thePages}
          </>
        ) : (
          <>
            {(sums.length > 2 || only) && <Tally<Only> name={`${area.name} in numbers`} value={only} onChange={toggle} of={sums} />}
            {only ? <div className="pl-only"><p className="d-said">Showing just {only === 'late' ? 'what is late' : only === 'soon' ? 'what is due in a week' : who ? `what ${who.name} has` : `the ${only}`}. <Word onClick={() => setOnly('')}>Show all of {area.name}</Word></p>{narrowed()}</div> : (
              <div className="pl-area">
                <Coming cards={live} today={today} />
                {projects.length > 0 && <div data-part="projects">{theProjects}</div>}
                {shown.length > 0 && (lone ? column(true).concat(column(false)) : (
                  <div className="pj-spread">
                    <div className="pj-col">{column(false)}</div>
                    <div className="pj-col">{column(true)}</div>
                  </div>
                ))}
              </div>
            )}
            <Keys of={[['↑ ↓', 'move'], ['Enter', 'open'], ['Right click', 'everything else']]} />
          </>
        )}
      </div>
      {closer}
    </SheetPage>
  );
}
