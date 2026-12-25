// What stands around the work: the people on it, its notes and files, its money, and its facts.

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { billsForProject, moneyWords, projectMoneySummary } from '../../../../../shared/finance';
import { moduleInfo, moduleOn, partOn } from '../../../../../shared/life-modules';
import { projectWhere } from '../../../../../shared/project-folder';
import { addLink } from '../../../../../shared/relation-links';
import { goalsOfProject, roomsOfProject } from '../../../../../shared/room-links';
import { isProjectProps } from '../../../../../shared/project-file';
import { isoDay } from '../../../../../shared/timeline';
import { isLive } from '../../../../../shared/today-count';
import { prompt } from '../../../components/Dialogs';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { modulesNow, openModule, setModule, useModules } from '../../../state/modules';
import { newNoteOfType } from '../../../state/noteTypes';
import { openPersonByName } from '../../../state/openRef';
import { useFinance } from '../../../state/recordModules';
import { setProp } from '../../../state/savedViews';
import { showError, toast, useApp } from '../../../state/store';
import { openTemplates, templateMenuItems } from '../../../state/templates';
import { addBill, markPaid, openBill } from '../../../views/modules/recordActions';
import { setGlance } from '../../glance';
import { Who } from '../../kit/figures';
import { Btn, Meter, Part, Row, Rows, Tick, Tool } from '../../kit/parts';
import { AddLine, dayMenu, Fold, plain, Some, Write } from './edit';
import { Faces, hasFace } from './Faces';
import { heldBy, type Held } from './held';
import { dayWords } from './say';
import { Plus, type PartProps } from './Written';
import type { ProjectApi } from './useProject';

const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);

export function People({ api, adding, onAdding }: PartProps) {
  const { view, hub, canEdit, edit } = api;
  const p = view!.project;
  const live = isLive(p.status);
  const people = hub!.people.toSorted((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  const at = (name: string) => p.people.findIndex((x) => plain(x.name).toLowerCase() === name.toLowerCase());
  const part = async (name: string, had: string) => {
    const role = await prompt(`What does ${name} do here?`, { value: had, ok: 'Keep it' });
    if (role === null) return;
    const i = at(name);
    void edit(i < 0 ? { kind: 'add', list: 'people', item: { name, role: role.trim() } } : { kind: 'change', list: 'people', index: i, item: { role: role.trim() } });
  };
  return (
    <Part name="People" acts={<Plus api={api} name="Add a person" on={() => onAdding(true)} />}>
      <Some of={people} name="People">
        {(x) => (
          <Row
            key={x.name}
            lead={<Who name={x.name} />}
            name={x.name}
            facts={<>{x.role && <span>{x.role}</span>}{x.company && x.company !== x.role && <span>{x.company}</span>}{p.owner && plain(p.owner).toLowerCase() === x.name.toLowerCase() && !/\blead/i.test(x.role ?? '') && <span>Leads it</span>}</>}
            aside={!live ? undefined : x.overdue ? `${x.overdue} late` : x.open ? `${x.open} to do` : undefined}
            late={live && x.overdue > 0}
            title={`Everything about ${x.name}`}
            onOpen={(e) => openPersonByName(x.name, A.whereOf(e))}
            menu={() => [
              { label: `Everything about ${x.name}`, icon: 'person', run: () => openPersonByName(x.name) },
              ...(canEdit ? [{ label: 'What they do here', icon: 'pencil' as const, run: () => void part(x.name, x.roleRaw ?? x.role) }, { label: 'Leads it', icon: 'star' as const, checked: plain(p.owner ?? '').toLowerCase() === x.name.toLowerCase(), run: () => void edit({ kind: 'set', field: 'owner', value: x.name }) }] : []),
              ...(canEdit && at(x.name) >= 0 ? [{ separator: true as const }, { label: 'Take them off the list', icon: 'trash' as const, danger: true, run: () => void edit({ kind: 'remove', list: 'people', index: at(x.name) }) }] : []),
            ]}
            data={{ 'data-item': `person:${x.name}` }}
          />
        )}
      </Some>
      {adding && <AddLine open say="Their name" onShut={() => onAdding(false)} onAdd={(name) => edit({ kind: 'add', list: 'people', item: { name } })} />}
    </Part>
  );
}

/** A new note in the project's folder: blank, or from a template. */
export async function newNoteMenu(anchor: HTMLElement, path: string): Promise<void> {
  const items = await templateMenuItems({ project: path }).catch(() => []);
  openMenu(anchor, [
    { label: 'Blank note', icon: 'filePlus', run: () => void newNoteOfType('note', { folder: A.folderOf(path), where: 'tab' }) },
    { separator: true },
    ...items,
    { separator: true },
    { label: 'All templates', icon: 'template', run: () => openTemplates(path) },
  ]);
}

const EMPTY: ReturnType<typeof heldBy> = { notes: [], files: [], elsewhere: [] };
/** Its notes, its files and the notes elsewhere that name it. Its meetings have a part of their own, so they are left out. */
export function useHeld({ view, files, agents }: ProjectApi, path: string, meetings: ReadonlySet<string>) {
  const byPath = useApp((s) => s.byPath);
  const vault = useApp((s) => s.files);
  return useMemo(() => {
    if (!view) return EMPTY;
    const all = heldBy(view, files, vault.map((f) => f.rel), (agents?.delivered ?? []).filter((d) => d.project?.path === path), byPath);
    const mine = (n: Held) => !n.path || !meetings.has(n.path);
    return { ...all, notes: all.notes.filter(mine), elsewhere: all.elsewhere.filter(mine) };
  }, [view, files, vault, agents, path, byPath, meetings]);
}

export function Notes({ api, path, glance, held: { notes: own, elsewhere } }: { api: ProjectApi; path: string; glance: string; held: ReturnType<typeof useHeld> }) {
  const row = (n: Held) => <Row key={n.key} name={n.name} facts={n.facts.length ? n.facts.map((f) => <span key={f}>{f}</span>) : undefined} aside={n.when} onOpen={(e) => A.openPath(n.path!, { where: A.whereOf(e) })} onNear={() => setGlance(glance, { path: n.path! })} menu={() => [{ label: 'Open beside', icon: 'splitRight', run: () => A.openPath(n.path!, { where: 'beside' }) }, { label: 'Show it in its folder', icon: 'reveal', run: () => void A.revealInExplorer(n.path!) }]} />;
  if (!own.length && !elsewhere.length) return null;
  return (
    <Part name="Notes" count={own.length || undefined} acts={api.canEdit && <Tool icon="plus" name="New note" onClick={(e) => void newNoteMenu(e.currentTarget, path)} />}>
      {own.length > 0 && <Some of={own} name="Notes">{row}</Some>}
      {elsewhere.length > 0 && <Fold name={own.length ? 'Other notes that name it' : 'Notes that name it'} n={elsewhere.length}><Some of={elsewhere} name="Other notes that name it">{row}</Some></Fold>}
    </Part>
  );
}

type FolderAct = 'choose' | 'find' | 'new' | 'without' | 'forget';
export async function folderHere(api: ProjectApi, path: string, act: FolderAct, folder?: string): Promise<string[] | null> {
  try {
    const r = await window.nv.projects.folderHere(path, act, folder);
    api.take(r.view);
    if (r.words) toast(r.words);
    void api.readFiles(true);
    return act === 'find' && (r.found?.length ?? 0) !== 1 ? r.found ?? [] : null;
  } catch (err) {
    showError(err);
    return null;
  }
}

export function Files({ api, path, adding, onAdding, rows }: PartProps & { rows: readonly Held[] }) {
  const { view, files, canEdit, edit } = api;
  const p = view!.project;
  const picker = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [found, setFound] = useState<string[] | null>(null);
  const where = projectWhere(p);
  const place = view!.place;
  const remote = where?.kind === 'remote';
  const here = !!files?.exists && !remote && !files.problem;
  const away = place?.state === 'elsewhere';
  const open = !remote && !here && files !== undefined && place?.state !== 'without';
  if (!rows.length && !adding && !away && !files?.problem && !(files && !files.exists && where)) return null;
  const copy = async (list: FileList | File[]) => {
    const paths = [...list].map((f) => window.nv.files.pathOf(f)).filter(Boolean);
    if (!paths.length) return toast('Those files have no place on this computer to copy from. Save them first, then drop them here.');
    try {
      const names = await window.nv.projects.addFiles(path, paths);
      toast(names.length === 1 ? `Added ${names[0]}.` : `Added ${names.length} files.`);
      void api.readFiles(true);
    } catch (err) {
      showError(err);
    }
  };
  const act = (what: FolderAct, folder?: string) => void folderHere(api, path, what, folder).then((r) => setFound(r));
  const menu = (f: Held): MenuItem[] => [
    { label: 'Open beside', icon: 'splitRight', run: () => (f.path ? A.openPath(f.path, { where: 'beside' }) : A.openFolderFile(path, f.rel, 'beside')) },
    ...(f.rel && !remote ? [{ label: 'Show it in its folder', icon: 'reveal' as const, run: () => void window.nv.projects.showFile(path, f.rel).catch(showError) }] : []),
    { label: 'Copy its path', icon: 'copy', run: () => void navigator.clipboard.writeText(f.rel || f.path!).then(() => toast('Copied.')) },
    ...(canEdit && f.rel ? [{ label: f.pinned ? 'Unpin' : 'Pin to the top', icon: 'pin' as const, run: () => void edit({ kind: 'pin', path: f.rel, pinned: !f.pinned }) }] : []),
  ];
  const openIt = (f: Held, e: React.MouseEvent) => (f.path ? A.openPath(f.path, { where: A.whereOf(e) }) : A.openFolderFile(path, f.rel, A.whereOf(e)));
  // The ones with something to see stand as pictures, once there is more than one; the rest are lines under them.
  const faces = rows.filter(hasFace);
  const seen = faces.length > 1 ? faces.slice(0, 6) : [];
  const rest = rows.filter((f) => !seen.includes(f));
  return (
    <div
      className="pj-files"
      data-over={over || undefined}
      onDragOver={(e) => here && canEdit && e.dataTransfer.types.includes('Files') && (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => here && canEdit && e.dataTransfer.files.length > 0 && (e.preventDefault(), setOver(false), void copy(e.dataTransfer.files))}
    >
      <Part name="Files" count={rows.length || undefined} acts={canEdit && here && <Tool icon="plus" name="Add files" onClick={() => picker.current?.click()} />}>
        {files?.problem && <p className="d-said">Its folder can’t be read just now. <button type="button" className="d-link" onClick={() => void api.readFiles(true)}>Try again</button></p>}
        {away && (
          <div className="pj-ask">
            <p>Its folder is on another computer, at {place!.recorded}. Its notes are here.{place!.lost ? ` The folder chosen here before, ${place!.lost}, is gone.` : ''}</p>
            <Btn onClick={() => act('choose')}>Choose its folder here</Btn>
            <Btn kind="quiet" onClick={() => act('find')}>Find it</Btn>
            <Btn kind="quiet" onClick={() => act('new')}>Use a new folder</Btn>
            <Btn kind="quiet" onClick={() => act('without')}>Work without one</Btn>
          </div>
        )}
        {found && (found.length ? <Rows name="Folders found">{found.map((f) => <Row key={f} name={f} onOpen={() => act('choose', f)} title="Use this folder" />)}</Rows> : <p className="d-said">No folder by that name is on this computer.</p>)}
        {!away && open && canEdit && (
          <div className="pj-ask">
            <p>{where ? `The folder ${where.kind === 'local' ? where.folder : ''} isn’t on this computer. It may have moved.` : 'It has no folder on this computer yet.'}</p>
            <Btn onClick={() => act('choose')}>Choose its folder</Btn>
            {!where && <Btn kind="quiet" onClick={() => act('new')}>Use a new folder</Btn>}
          </div>
        )}
        {seen.length > 0 && <Faces of={seen} api={api} path={path} onOpen={openIt} menu={menu} />}
        {rest.length > 0 && (
          <Some of={rest} limit={seen.length ? 3 : 6} name="Files">
            {(f) => <Row key={f.key} name={f.name} facts={f.facts.length ? f.facts.map((x) => <span key={x}>{x}</span>) : undefined} aside={f.when} onOpen={(e) => openIt(f, e)} menu={() => menu(f)} />}
          </Some>
        )}
        {here && canEdit && !rows.length && <p className="d-said">Drop files here, or <button type="button" className="d-link" onClick={() => (picker.current?.click(), onAdding(false))}>choose some</button>. They are copied into its folder.</p>}
        <input ref={picker} type="file" multiple hidden onChange={(e) => (e.target.files?.length && void copy(e.target.files), (e.target.value = ''))} />
      </Part>
    </div>
  );
}

/** A bill of its own. The first one switches bills on. */
export async function newBill(project: string): Promise<void> {
  try {
    if (!partOn(modulesNow(), 'finance', 'bills')) await setModule('finance', true).then(() => setModule('finance', true, 'bills'));
    addBill(await window.nv.recmod.finance(), { project });
  } catch (err) {
    showError(err);
  }
}

export function Money({ api, path }: { api: ProjectApi; path: string }) {
  const { data } = useFinance(partOn(useModules(), 'finance', 'bills'));
  const mine = useMemo(() => (data ? billsForProject(data.bills, path) : []), [data, path]);
  if (!data || !mine.length) return null;
  const { due, rest, monthly } = projectMoneySummary(mine);
  const row = (b: (typeof mine)[number]) => (
    <Row
      key={b.path}
      name={b.name}
      tick={b.next ? <Tick on={false} name={`Paid: ${b.name}`} disabled={!api.canEdit} onChange={() => markPaid(b)} /> : undefined}
      facts={<>{b.next && <span className={b.overdue ? 'd-late' : undefined}>{b.overdue ? 'Was due' : 'Due'} {dayWords(b.next, api.today)}</span>}{!b.next && <span>{cap(b.status || 'Paid')}</span>}{b.cycle && <span>{cap(b.cycle)}</span>}</>}
      aside={moneyWords(b.amount, data.currency)}
      onOpen={() => openBill(b.path, b.name)}
    />
  );
  return (
    <Part name="Money" count={monthly ? `${moneyWords(monthly, data.currency)} a month` : undefined} acts={<Plus api={api} name="New bill" on={() => addBill(data, { project: api.view!.project.name })} />}>
      {due.length > 0 && <Some of={due} name="Bills">{row}</Some>}
      {rest.length > 0 && <Fold name="Paid and paused" n={rest.length}><Some of={rest} name="Paid and paused">{row}</Some></Fold>}
    </Part>
  );
}

const ROOMS = ['house', 'business', 'family', 'vehicles', 'travel', 'career', 'goals', 'sites', 'systems', 'vendors', 'finance', 'health'];
const KNOWN = new Set(['type', 'status', 'health', 'progress', 'owner', 'folder', 'repository', 'started', 'due', 'updated', 'tags', 'title', 'name', 'date', 'stage', 'lifecycle', 'layout', 'template', 'area', 'id', 'rooms', 'goals', 'aliases', 'cssclasses', 'created', 'modified']);

export function ownFacts(props: Record<string, unknown>): { key: string; name: string; words: string }[] {
  return Object.entries(props)
    .filter(([k, v]) => !KNOWN.has(k.toLowerCase()) && (typeof v === 'string' || typeof v === 'number') && String(v).trim())
    .map(([key, v]) => ({ key, name: cap(key.replace(/[_-]/g, ' ')), words: String(v) }));
}

export async function addFact(api: ProjectApi): Promise<void> {
  const name = await prompt('What is the fact called?', { message: 'A word or two, like Budget or Permit number.', ok: 'Next' });
  if (!name?.trim()) return;
  const value = await prompt(name.trim(), { ok: 'Add it' });
  if (value?.trim()) void api.edit({ kind: 'prop', key: name.trim().toLowerCase().replace(/\s+/g, '_'), value: value.trim() });
}

/** Its facts, two to a line: what each is called, and what it says, changed where it stands. */
export function Facts({ api, path }: { api: ProjectApi; path: string }) {
  const { view, canEdit, today, edit } = api;
  const p = view!.project;
  const [writing, setWriting] = useState('');
  const notes = useApp((s) => s.notes);
  const switches = useModules();
  const set = (field: 'owner' | 'started' | 'due' | 'progress' | 'repository', value: string | number | null) => void edit({ kind: 'set', field, value });
  const days = (field: 'started' | 'due') => (e: React.MouseEvent) => openMenu(e.currentTarget as HTMLElement, dayMenu({ today: isoDay(today), had: p[field] ?? '', set: (iso) => set(field, iso) }));
  const { rooms, goals, free } = useMemo(() => {
    const as = (n: (typeof notes)[number]) => ({ path: n.path, title: n.title, props: n.props ?? {} });
    const all = notes.filter((n) => isProjectProps(n.props)).map(as);
    const in_ = roomsOfProject(view!.props);
    return { rooms: in_, goals: goalsOfProject(notes.filter((n) => String(n.props?.type ?? '').toLowerCase() === 'goal').map(as), path, all), free: ROOMS.filter((id) => moduleOn(switches, id) && !in_.includes(id)) };
  }, [notes, view, path, switches]);
  const roomName = (id: string) => moduleInfo(id)?.name ?? id;
  const words = (id: string, name: string, value: string, save: (next: string) => void, shown: ReactNode = value, list?: readonly string[]) =>
    writing === id ? <Write value={value} name={name} list={list} onDone={(next) => (setWriting(''), next !== null && save(next))} /> : canEdit ? <button type="button" onClick={() => setWriting(id)}>{shown || 'Not said'}</button> : shown;
  const facts: { id: string; name: string; is: ReactNode; when: unknown }[] = [
    { id: 'owner', name: 'Led by', when: p.owner || canEdit, is: words('owner', 'Who leads it', plain(p.owner ?? ''), (v) => set('owner', v || null), undefined, view!.known.people.map((x) => x.name)) },
    { id: 'due', name: 'Due', when: p.due || canEdit, is: <button type="button" disabled={!canEdit} aria-haspopup="menu" onClick={days('due')}>{dayWords(p.due, today) || 'No day yet'}</button> },
    { id: 'start', name: 'Started', when: p.started || canEdit, is: <button type="button" disabled={!canEdit} aria-haspopup="menu" onClick={days('started')}>{dayWords(p.started, today) || 'Not said'}</button> },
    { id: 'progress', name: 'How far', when: typeof p.progress === 'number', is: <button type="button" disabled={!canEdit} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, farMenu(api))}><Meter done={p.progress ?? 0} of={100} say={`${p.progress}%`} /></button> },
    ...ownFacts(view!.props).map((f) => ({ id: f.key, name: f.name, when: true, is: words(f.key, f.name, f.words, (v) => void edit({ kind: 'prop', key: f.key, value: v || null }), /^\d{4}-\d{2}-\d{2}/.test(f.words) ? dayWords(f.words, today) : f.words) })),
    { id: 'code', name: 'Code', when: p.repository, is: words('code', 'Where its code is', p.repository ?? '', (v) => set('repository', v || null)) },
    { id: 'rooms', name: 'Rooms', when: rooms.length, is: rooms.map((id) => <button key={id} type="button" onClick={() => openModule(id)}>{roomName(id)}</button>) },
    { id: 'goals', name: 'Goals', when: goals.length, is: goals.map((g) => <button key={g.path} type="button" onClick={(e) => A.openPath(g.path, { where: A.whereOf(e) })}>{g.title}</button>) },
    {
      id: 'tags',
      name: 'Tags',
      when: p.tags.length,
      is: p.tags.map((t) => <button key={t} type="button" onClick={(e) => A.openTag(t, A.whereOf(e))} onContextMenu={(e) => (e.preventDefault(), openMenu(e, [{ label: `Open ${t}`, icon: 'tag', run: () => A.openTag(t) }, { label: 'Take it off', icon: 'close', disabled: !canEdit, run: () => void edit({ kind: 'tags', tags: p.tags.filter((x) => x !== t) }) }]))}>{t}</button>),
    },
  ];
  const more: MenuItem[] = [
    { label: 'A fact of your own', icon: 'plus', run: () => void addFact(api) },
    { label: 'A tag', icon: 'tag', run: () => void prompt('Add a tag', { ok: 'Add it' }).then((t) => t?.trim() && void edit({ kind: 'tags', tags: [...new Set([...p.tags, t.trim().replace(/^#/, '')])] })) },
    { label: 'How far along it is', icon: 'chart', submenu: farMenu(api) },
    ...(p.repository ? [] : [{ label: 'Where its code is', icon: 'code' as const, run: () => void prompt('Where is its code?', { ok: 'Keep it' }).then((v) => v?.trim() && set('repository', v.trim())) }]),
    ...(free.length ? [{ label: 'A room it belongs in', icon: 'home' as const, submenu: free.map((id) => ({ label: roomName(id), run: () => void setProp(path, 'rooms', addLink((view!.props.rooms as string | string[] | undefined) ?? null, roomName(id))) })) }] : []),
  ];
  return (
    <Part name="Facts" acts={canEdit && <Tool icon="plus" name="Add a fact" onClick={(e) => openMenu(e.currentTarget, more)} />}>
      <dl className="pj-facts">
        {facts.filter((f) => f.when).map((f) => (
          <div key={f.id} data-item={f.id}>
            <dt>{f.name}</dt>
            <dd>{f.is}</dd>
          </div>
        ))}
      </dl>
    </Part>
  );
}

export const farMenu = (api: ProjectApi): MenuItem[] => {
  const now = api.view!.project.progress;
  const set = (value: number | null) => void api.edit({ kind: 'set', field: 'progress', value });
  return [
    ...[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((n) => ({ label: `${n}%`, checked: now === n, run: () => set(n) })),
    ...(typeof now === 'number' ? [{ separator: true as const }, { label: 'Leave it unsaid', run: () => set(null) }] : []),
  ];
};
