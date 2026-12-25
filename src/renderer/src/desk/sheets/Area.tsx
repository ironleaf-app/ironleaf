// An area of life on one page: its projects and how they stand, its latest notes, its people, files and pictures. New
// things made here go in it.

import { useEffect, useMemo, useRef, useState } from 'react';
import { AREA_COLORS, AREA_ICONS, changeArea, homeIn, type Area, type AreaKind } from '../../../../shared/areas';
import { LIFE_MODULES, modulesOn } from '../../../../shared/life-modules';
import { todayDay } from '../../../../shared/timeline';
import { prompt } from '../../components/Dialogs';
import { fileIcon, Icon, type IconName } from '../../components/Icon';
import { openMenu, type MenuItem } from '../../components/Menu';
import { sizeWords } from '../../lib/projectLook';
import { fileUrl } from '../../lib/resolve';
import * as A from '../../state/actions';
import { areaOfTab, changeAreas, getAreas, kindOfTab, renameArea, useAreaItems, useAreas, type ItemRow } from '../../state/areas';
import { openLife } from '../../state/life';
import { openModal } from '../../state/modals';
import { openModule, useModules } from '../../state/modules';
import { getNoteTypes, newNoteOfType } from '../../state/noteTypes';
import { showError, toast, useApp } from '../../state/store';
import { newProject } from '../../state/templates';
import type { TabState } from '../../state/workspace';
import { NO_AREA } from '../../views/areaTabs';
import { Btn, None, Part, Row, SheetPage, Tool, Wait } from '../kit/parts';
import { changedWords } from '../../../../shared/notes-list';
import { saidName } from '../work/notes';
import { useProjectCloser } from './projects/closing';
import { changeCard, endings, standingMenu } from './projects/acts';
import { Fold, Some } from './projects/edit';
import { dayOfCard, nextOf } from './projects/List';
import { type Card, useCards } from './projects/cards';
import { cardGroup, cardStanding } from './projects/say';
import { many } from './today/say';

const PICTURE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const newest = (a: ItemRow, b: ItemRow) => b.mtime - a.mtime;
/** A note's folder without its area: "Work/Docs" is "Docs". */
const within = (path: string) => {
  const parts = path.split('/').slice(0, -1);
  return (getAreas()?.areas.some((a) => a.folder === parts[0]) ? parts.slice(1) : parts).join(', ');
};
const open = (path: string) => (e: React.MouseEvent) => A.openPath(path, { where: A.whereOf(e) });

export function AreaSheet({ tab }: { tab: TabState; focused: boolean }) {
  const config = useAreas();
  const id = areaOfTab(tab) ?? '';
  const area = id === '' ? NO_AREA : config?.areas.find((a) => a.id === id);
  const kind = kindOfTab(tab);
  const items = useAreaItems();
  const canEdit = useApp((s) => s.canEdit);
  const byPath = useApp((s) => s.byPath);
  const switches = useModules();
  const cards = useCards();
  const [every, setEvery] = useState(false);
  const { closer, requestDone } = useProjectCloser();
  const body = useRef<HTMLDivElement>(null);
  const today = todayDay();
  const mine = useMemo(() => items.filter((r) => (r.area ?? '') === id), [items, id]);
  const own = (k: AreaKind) => mine.filter((r) => r.kind === k && !r.project).sort(newest);
  // Opened at one of its kinds: the page goes there.
  useEffect(() => {
    if (kind !== 'projects') body.current?.querySelector(`[data-part="${kind}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [tab.path, kind, !!cards]);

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
  const live = projects.filter((c) => cardStanding(c, today).open).sort((a, b) => rank[cardGroup(a, today)] - rank[cardGroup(b, today)] || a.name.localeCompare(b.name));
  const resting = projects.filter((c) => !cardStanding(c, today).open).sort((a, b) => rank[cardGroup(a, today)] - rank[cardGroup(b, today)] || a.name.localeCompare(b.name));
  const look = live.filter((c) => cardGroup(c, today) === 'look').length;
  const [notes, people, files, assets] = (['notes', 'people', 'files', 'assets'] as const).map(own);
  const held = (k: AreaKind) => mine.filter((r) => r.kind === k && r.project).sort(newest);
  const rooms = LIFE_MODULES.filter((m) => m.area === id);
  const on = new Set(modulesOn(switches).map((m) => m.id));
  const off = rooms.filter((m) => !on.has(m.id));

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
    { separator: true },
    { label: 'New things go here', checked: config.home === id, disabled: area.quiet, run: () => void changeAreas((c) => ({ ...c, home: id })).catch(showError) },
    { label: 'Keep it out of Today and Find', checked: !!area.quiet, run: () => change({ quiet: !area.quiet }) },
    { label: 'Hide it from the Index', checked: !!area.hidden, run: () => change({ hidden: !area.hidden }) },
    { separator: true },
    { label: 'Manage areas', icon: 'settings', run: () => openLife({ kind: 'areas' }) },
  ];

  const project = (c: Card) => {
    const s = cardStanding(c, today);
    const day = s.open ? dayOfCard(c, today) : null;
    const edits = (e: Parameters<typeof changeCard>[1]) => void changeCard(c, e, requestDone);
    return (
      <Row
        key={c.path}
        name={c.name}
        say={s.open && nextOf(c) ? `Next: ${nextOf(c)}` : undefined}
        facts={<><span className="d-state" data-tone={s.tone === 'none' ? undefined : s.tone}>{s.words}</span>{s.open && c.openNext > 0 && <span>{c.openNext} to do{c.late ? `, ${c.late} late` : ''}</span>}{c.risks > 0 && <span>{c.risks} {c.risks === 1 ? 'risk' : 'risks'}</span>}</>}
        aside={day?.words}
        late={day?.late}
        onOpen={open(c.path)}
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
  const note = (r: ItemRow) => <Row key={r.path} name={saidName({ title: r.title })} facts={within(r.path) ? <span>{within(r.path)}</span> : undefined} aside={changedWords(r.mtime)} onOpen={open(r.path)} />;
  const person = (r: ItemRow) => {
    const p = byPath.get(r.path)?.props;
    const does = [p?.role, p?.organisation ?? p?.company].filter((x): x is string => typeof x === 'string').map((x) => x.replace(/^\[\[|\]\]$/g, ''));
    return <Row key={r.path} name={r.title} facts={does.length ? does.map((x) => <span key={x}>{x}</span>) : undefined} onOpen={open(r.path)} />;
  };
  const file = (r: ItemRow) => <Row key={r.path} name={r.title} facts={<>{r.size !== undefined && <span>{sizeWords(r.size)}</span>}{(r.project || within(r.path)) && <span>{r.project ? r.project.split('/').pop() : within(r.path)}</span>}</>} aside={changedWords(r.mtime)} onOpen={open(r.path)} />;
  const pictures = [...assets, ...held('assets')];
  const inProjects = held('files');
  const plus = (name: string, run: () => void) => canEdit && id !== '' && <Tool icon="plus" name={name} onClick={run} />;
  const parts: { id: string; side?: boolean; has: boolean; draw(): React.ReactNode }[] = [
    { id: 'projects', has: projects.length > 0, draw: () => <Part name="Projects" count={live.length || undefined} acts={plus('New project', newProject)}>{live.length > 0 && <Some of={live} name="Projects" limit={12}>{project}</Some>}{resting.length > 0 && <Fold name="On hold and finished" n={resting.length}><Some of={resting} name="On hold and finished">{project}</Some></Fold>}</Part> },
    { id: 'notes', has: notes.length > 0, draw: () => <Part name="Notes" count={notes.length} acts={plus('New note', () => void newNoteOfType(undefined, { folder: homeIn(area, 'notes') }))}><Some of={notes} name="Notes" limit={8}>{note}</Some></Part> },
    { id: 'people', side: true, has: people.length > 0, draw: () => <Part name="People" count={people.length} acts={plus('New person', () => void newNoteOfType('person', { folder: homeIn(area, 'people') }))}><Some of={people} name="People" limit={8}>{person}</Some></Part> },
    { id: 'files', side: true, has: files.length + inProjects.length > 0, draw: () => <Part name="Files" count={files.length || undefined} acts={plus('Add a file', () => void A.pickLooseFiles())}>{files.length > 0 && <Some of={files} name="Files">{file}</Some>}{inProjects.length > 0 && <Fold name="In its projects" n={inProjects.length}><Some of={inProjects} name="In its projects">{file}</Some></Fold>}</Part> },
    { id: 'assets', side: true, has: pictures.length > 0, draw: () => <Part name="Pictures and media" count={pictures.length}><ul className="pj-pics">{pictures.slice(0, every ? undefined : 24).map((r) => <li key={r.path}><button type="button" title={r.title} onClick={open(r.path)}>{PICTURE.test(r.path) ? <img src={fileUrl(r.path)} alt="" loading="lazy" draggable={false} /> : <span><Icon name={fileIcon(r.path)} size={22} /></span>}<b>{r.title}</b></button></li>)}</ul>{pictures.length > 24 && !every && <Btn kind="quiet" onClick={() => setEvery(true)}>All {pictures.length}</Btn>}</Part> },
    { id: 'rooms', side: true, has: rooms.length > 0, draw: () => (
      <Part name="Its pages" acts={off.length > 0 && <Btn kind="quiet" onClick={() => openModal({ kind: 'settings', section: 'modules' })}>{off.length} more to turn on</Btn>}>
        {rooms.length > off.length ? <Some of={rooms.filter((m) => on.has(m.id))} name="Its pages" limit={10}>{(m) => <Row key={m.id} name={m.name} say={m.words} onOpen={() => openModule(m.id)} />}</Some> : <p className="d-said">{off.slice(0, 4).map((m) => m.name).join(', ').replace(/, ([^,]+)$/, ' and $1')} can {off.length === 1 ? '' : 'each '}have a page here.</p>}
      </Part>
    ) },
  ];
  const shown = parts.filter((p) => p.has).map((p, i) => ({ ...p, i }));
  const column = (side: boolean) => shown.filter((p) => !!p.side === side).map((p) => <div key={p.id} data-part={p.id} style={{ order: p.i }}>{p.draw()}</div>);
  const holds = [notes.length && `${many(notes.length)} ${notes.length === 1 ? 'note' : 'notes'}`, people.length && `${many(people.length)} ${people.length === 1 ? 'person' : 'people'}`, files.length && `${many(files.length)} ${files.length === 1 ? 'file' : 'files'}`].filter(Boolean).join(', ').replace(/, ([^,]+)$/, ' and $1');

  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="pj-area"
      title={area.name}
      lede={<>
        {area.about && `${area.about}. `}
        {live.length > 0 && `${many(live.length, true)} ${live.length === 1 ? 'project is' : 'projects are'} open${look ? `, and ${many(look)} ${look === 1 ? 'needs' : 'need'} a look` : ''}. `}
        {holds && `${live.length ? 'Beside them, ' : 'It holds '}${holds}. `}
        {area.quiet && 'It is kept out of Today and Find.'}
      </>}
      acts={canEdit && (id === '' ? <Btn kind="main" onClick={() => openLife({ kind: 'migration' })}>Move into areas</Btn> : <Btn kind="main" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, makes())}>New here</Btn>)}
      menu={menu}
    >
      <div ref={body}>
        {!cards ? <Wait lines={7} name="Reading the area" /> : !shown.some((p) => p.id !== 'rooms') ? (
          <>
            <None title={id === '' ? 'Everything is in an area' : 'Nothing in it yet'}>{id === '' ? 'Things that belong to no area show here until you move them.' : 'Projects, notes, people and files you make here stay together on this page.'}</None>
            {parts.find((p) => p.id === 'rooms' && p.has)?.draw()}
          </>
        ) : (
          <div className="pj-spread">
            <div className="pj-col">{column(false)}</div>
            <div className="pj-col">{column(true)}</div>
          </div>
        )}
      </div>
      {closer}
    </SheetPage>
  );
}
