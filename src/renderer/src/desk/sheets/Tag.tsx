// Everything that carries one tag, or a tag under it (#roast keeps #roast/filter): its numbers, its tasks, then its notes
// by what they are. The tags it goes with and the folders its notes are in stand down the right, each pressed to show just
// those; the menu renames it, joins it to another or takes it off.

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { changedWords, noteRow, shortWhen, snippetFor, snippetForDisplay } from '../../../../shared/notes-list';
import { weekStart } from '../../../../shared/note-shelf';
import { isPrivatePath } from '../../../../shared/private';
import { isProjectProps } from '../../../../shared/project-file';
import { cleanTag, similarTags, type TagUse } from '../../../../shared/tags';
import type { TaskFilter } from '../../../../shared/tasks';
import type { NoteMeta } from '../../../../shared/types';
import { plural } from '../../../../shared/words';
import { confirm, prompt } from '../../components/Dialogs';
import { TagLink } from '../../components/LinkParts';
import type { MenuItem } from '../../components/Menu';
import { pick } from '../../components/Pickers';
import { meetingMenu } from '../../components/rowMenus';
import { roomOf, TAG_KINDS, tagName, tagPage, tasksWithTag, type TagKind } from '../../lib/openRules';
import * as A from '../../state/actions';
import { fileMenu } from '../../state/menus';
import { requestSearch } from '../../state/modals';
import { openInRoom } from '../../state/modules';
import { openPersonByName } from '../../state/openRef';
import { loadNotes, showError, toast, useApp, usePrefs, useReading } from '../../state/store';
import { setBare, setGlance } from '../glance';
import { Shelf, type Sum, Tally } from '../kit/figures';
import { Btn, Find, Keys, None, Part, Row, Rows, SheetPage, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { PATHS } from '../Sheets';
import { Jobs } from '../work/JobRows';
import { useJobs } from '../work/jobs';
import { saidName, useNoteRows } from '../work/notes';
import { isLate } from './projects/cards';
import { many } from './today/say';
import { useStep } from './view/Lines';

const EVERY: TaskFilter = { status: 'all', when: 'any', sort: 'due' };
const read = new Map<string, { mtime: number; text: string }>();
/** What the page is narrowed to: one kind of note, its tasks, the late ones, or what changed this week. */
type Which = '' | TagKind | 'tasks' | 'late' | 'week';
const folderAt = (path: string) => path.split('/').slice(0, -1).join('/');

/** What a row opens: a project its page, a meeting the meeting, a person their page, a record its room. */
function openRow(kind: TagKind, n: NoteMeta, e: MouseEvent): void {
  const where = e.button === 1 ? 'tab' : A.whereOf(e);
  if (kind === 'project') A.openPath(n.path, { where, mode: 'page' });
  else if (kind === 'meeting') A.openMeeting(n.path, where);
  else if (kind === 'person') void openPersonByName(n.title, where);
  else if (kind !== 'record' || !openInRoom(n.path, where)) A.openPath(n.path, { where });
}

export function TagSheet({ tab, focused }: SheetProps) {
  const tag = tagName((tab.path ?? '').replace(/^tag:/, ''));
  const notes = useApp((s) => s.notes);
  const canEdit = useApp((s) => s.canEdit);
  const reading = useReading();
  const templates = usePrefs().templatesFolder ?? '';
  const listed = useNoteRows();
  const api = useJobs(EVERY);
  const [query, setQuery] = useState('');
  const [which, setWhich] = useState<Which>('');
  const [along, setAlong] = useState<string[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  useEffect(() => (setWhich(''), setAlong([]), setFolders([]), setQuery('')), [tag]);
  const [uses, setUses] = useState<TagUse[]>([]);
  const [, landed] = useState(0);
  const find = useRef<HTMLInputElement>(null);

  const page = useMemo(() => tagPage(notes.filter((n) => !isPrivatePath(n.path) && !(templates && n.path.startsWith(`${templates}/`))), tag, (n) => isProjectProps(n.props)), [notes, templates, tag]);
  const jobs = useMemo(() => {
    const own = new Set(tasksWithTag((api.jobs ?? []).map((j) => j.t), tag));
    return (api.jobs ?? []).filter((j) => own.has(j.t)).sort((a, b) => Number(a.t.done) - Number(b.t.done));
  }, [api.jobs, tag]);
  const rows = useMemo(() => {
    const known = new Map(listed.map((r) => [r.path, r]));
    return page.groups.flatMap((g) => g.notes.map((n) => ({ kind: g.kind, n, r: known.get(n.path) ?? noteRow({ ...n, typeId: g.kind }) })));
  }, [page, listed]);
  const typed = query.trim().toLowerCase();
  const week = useMemo(() => weekStart(new Date()), []);
  /** The notes the shelves leave, then what is typed and pressed. */
  const fits = (n: NoteMeta, but?: 'along' | 'folders') => (but === 'along' || !along.length || n.tags.some((t) => along.includes(tagName(t).toLowerCase()))) && (but === 'folders' || !folders.length || folders.includes(folderAt(n.path)));
  const left = useMemo(() => rows.filter((x) => fits(x.n)), [rows, along, folders]);
  const found = useMemo(
    () => (which === 'tasks' || which === 'late' ? [] : left.filter(({ kind, r, n }) => (!which || (which === 'week' ? n.mtime >= week : kind === which)) && (!typed || `${saidName(r)} ${n.title} ${read.get(n.path)?.text ?? ''}`.toLowerCase().includes(typed)))),
    [left, which, typed, week],
  );
  const [shown, foot] = useStep(found.length);
  const drawn = useMemo(() => found.slice(0, shown), [found, shown]);

  // The first line of each note in sight, read once.
  useEffect(() => {
    const want = drawn.filter(({ n }) => read.get(n.path)?.mtime !== n.mtime);
    let live = true;
    if (want.length) void Promise.all(want.map(async ({ n }) => read.set(n.path, { mtime: n.mtime, text: await window.nv.notes.read(n.path).catch(() => '') }))).then(() => live && landed((x) => x + 1));
    return () => void (live = false);
  }, [drawn]);
  useEffect(() => void window.nv.life.tags.list().then(setUses, () => {}), [notes]);
  useEffect(() => {
    setBare(tab.id, !rows.length, !!query.trim());
    if (focused && rows[0]) setGlance(tab.id, { path: rows[0].n.path });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, tag, !!rows.length]);

  // ── Renamed, joined to another, taken off: in every note at once ──
  const run = async (job: () => Promise<{ words: string }>, then?: string, undo?: () => void) => {
    try {
      const { words } = await job();
      await loadNotes();
      toast(words, undo && { label: 'Undo', run: undo });
      if (then) A.openTag(then, 'current');
    } catch (err) {
      showError(err);
    }
  };
  const has = (name: string) => uses.find((u) => u.tag.toLowerCase() === name.toLowerCase() && name.toLowerCase() !== tag.toLowerCase());
  const join = async (to: string) => {
    if (await confirm(`Join #${tag} to #${to}?`, { message: `Every note with #${tag} says #${to} instead. After that nothing tells the two apart; earlier versions of each note are kept.`, ok: 'Join them' })) void run(() => window.nv.life.tags.rename(tag, to), to);
  };
  const rename = async () => {
    const to = cleanTag((await prompt(`Rename #${tag}`, { value: tag, ok: 'Rename', message: 'In every note and task that has it, and the tags under it too.' })) ?? '');
    if (!to || to === tag) return;
    if (has(to)) return void join(has(to)!.tag);
    void run(() => window.nv.life.tags.rename(tag, to), to, () => void run(() => window.nv.life.tags.rename(to, tag), tag));
  };
  const joinWith = async () => {
    const to = await pick({ placeholder: `Join #${tag} to which tag?`, items: (q) => uses.filter((u) => u.tag !== tag && u.tag.toLowerCase().includes(q.trim().replace(/^#/, '').toLowerCase())).slice(0, 60).map((u) => ({ id: u.tag, label: `#${u.tag}`, detail: plural(u.count, 'note'), icon: 'tag' as const })) });
    if (to) void join(to);
  };
  const off = async () => {
    if (await confirm(`Take #${tag} off ${plural(page.total, 'note')}?`, { message: 'It goes from their words and their tags. The rest stays as written, and earlier versions of each note are kept.', ok: 'Take it off', danger: true })) void run(() => window.nv.life.tags.remove(tag));
  };
  const menu = (): MenuItem[] => [
    { label: 'Rename it', icon: 'pencil', disabled: !canEdit || !page.total, run: () => void rename() },
    { label: 'Join it to another tag', icon: 'merge', disabled: !canEdit || !page.total, run: () => void joinWith() },
    { label: 'Take it off every note', icon: 'close', disabled: !canEdit || !page.total, run: () => void off() },
    { separator: true },
    { label: 'Its tasks in Tasks', icon: 'task', disabled: !jobs.length, run: () => A.openTasks('current', { tag }) },
    { label: 'Find it inside notes', icon: 'search', run: () => requestSearch(`tag:#${tag}`) },
    { label: 'Every tag', icon: 'tag', run: () => void import('../../state/life').then((l) => l.openLife({ kind: 'tags' })) },
  ];

  const alike = similarTags(uses).flatMap(([a, b]) => (a.tag === tag ? [b] : b.tag === tag ? [a] : []))[0];
  const near = (name: string, list: { tag: string; count: number }[]) => list.length > 0 && (
    <span>
      {name} {list.map((t, i) => <span key={t.tag}>{i > 0 && ', '}<TagLink tag={t.tag} /> {t.count}</span>)}.{' '}
    </span>
  );
  const toDo = jobs.filter((j) => !j.t.done);
  const open = toDo.length;
  // Which numbers there are never changes with what is pressed; what they come to does.
  const sum = (list: typeof rows): Sum<Which>[] => [
    ...page.groups.map((g) => ({ id: g.kind, n: list.filter((x) => x.kind === g.kind).length, label: g.notes.length === 1 ? TAG_KINDS.find((k) => k.id === g.kind)!.one : g.label.toLowerCase() })),
    { id: 'tasks', n: open, label: 'to do' },
    { id: 'late', n: toDo.filter(isLate).length, label: 'late', tone: 'late' },
    { id: 'week', n: list.filter((x) => x.n.mtime >= week).length, label: 'changed this week' },
  ];
  const there = new Set(sum(rows).filter((x) => x.n).map((x) => x.id));
  const sums = sum(left).filter((x) => there.has(x.id));
  const told = sums.length > 2 && rows.length > 3;
  const said = [...page.groups.map((g) => `${many(g.notes.length)} ${g.notes.length === 1 ? TAG_KINDS.find((k) => k.id === g.kind)!.one : g.label.toLowerCase()}`), open ? `${many(open)} open ${open === 1 ? 'task' : 'tasks'}` : ''].filter(Boolean);
  const lede = told ? (
    <>{page.beside[0] && <>Most often with <TagLink tag={page.beside[0].tag} />{page.beside[1] && <> and <TagLink tag={page.beside[1].tag} /></>}. </>}Last changed {changedWords(Math.max(...rows.map((x) => x.n.mtime))).replace(/^[TY]/, (c) => c.toLowerCase())}.</>
  ) : said.length ? `${[said.slice(0, -1).join(', '), said.at(-1)].filter(Boolean).join(' and ')}.`.replace(/^./, (c) => c.toLocaleUpperCase('en-AU')) : undefined;

  // ── What it goes with, and where it is ──
  const count = (list: typeof rows, of: (n: NoteMeta) => string[]) => {
    const sum = new Map<string, number>();
    for (const x of list) for (const id of new Set(of(x.n))) sum.set(id, (sum.get(id) ?? 0) + 1);
    return sum;
  };
  const tagsNow = count(rows.filter((x) => fits(x.n, 'along')), (n) => n.tags.map((t) => tagName(t).toLowerCase()));
  const shelfOf = (list: { tag: string; count: number }[]) => list.map((t) => ({ id: t.tag.toLowerCase(), name: t.tag, n: tagsNow.get(t.tag.toLowerCase()) ?? 0, menu: (): MenuItem[] => [{ label: 'Open the tag’s page', icon: 'tag', run: () => A.openTag(t.tag) }] }));
  const inFolder = count(rows, (n) => [folderAt(n.path)]);
  const inNow = count(rows.filter((x) => fits(x.n, 'folders')), (n) => [folderAt(n.path)]);
  const places = Array.from(inFolder).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([id]) => ({ id, name: id.split('/').at(-1) || 'Not in a folder', title: id || undefined, n: inNow.get(id) ?? 0 }));
  const aside = rows.length > 3 && page.beside.length + page.below.length + places.length > 2;
  const narrowed = !!which || along.length + folders.length > 0;
  const clear = () => (setWhich(''), setAlong([]), setFolders([]), setQuery(''));
  const shownJobs = which === 'late' ? toDo.filter(isLate) : which === 'tasks' ? toDo : jobs;

  const row = ({ kind, n, r }: (typeof rows)[number]) => {
    const text = read.get(n.path)?.text;
    const type = typeof n.props?.type === 'string' ? n.props.type : '';
    const about = kind === 'project' ? [n.props?.status, n.props?.health] : kind === 'record' ? [roomOf(type)?.name ?? type] : kind === 'person' ? [type === 'person' ? '' : 'Organisation'] : [r.project?.name ?? r.area];
    const words = about.filter((x): x is string => typeof x === 'string' && !!x.trim());
    const others = n.tags.map(tagName).filter((t) => t.toLowerCase() !== tag.toLowerCase()).slice(0, 3);
    const day = kind === 'meeting' && typeof n.props?.date === 'string' ? new Date(`${n.props.date.slice(0, 10)}T12:00:00`).getTime() : 0;
    return (
      <Row
        key={n.path}
        name={saidName(r)}
        say={snippetForDisplay(text === undefined ? r.snippet : snippetFor(r, text), r.project?.name) || undefined}
        facts={words.length + others.length ? [...words.map((w) => <span key={w}>{w}</span>), ...others.map((t) => <TagLink key={t} tag={t} />)] : undefined}
        aside={shortWhen(day || n.mtime)}
        title={n.path}
        onNear={() => setGlance(tab.id, { path: n.path })}
        onOpen={(e) => openRow(kind, n, e)}
        drag={(e) => {
          e.dataTransfer.setData(PATHS, n.path);
          e.dataTransfer.setData('text/plain', `[[${A.titleOf(n.path)}]]`);
        }}
        menu={() => (kind === 'meeting' ? meetingMenu(n.path) : fileMenu(n.path))}
      />
    );
  };
  const none = !page.total && !jobs.length;
  return (
    <SheetPage tab={tab} room="wide" className="lb-page" title={`#${tag}`} lede={lede} menu={menu}>
      <div onKeyDown={(e) => { if (e.key === '/' && !(e.target as HTMLElement).closest('input')) (e.preventDefault(), find.current?.focus()); else if (e.key === 'Escape' && narrowed) (e.preventDefault(), clear()); }}>
        {told && <Tally<Which> name={`#${tag} in numbers`} value={which} onChange={(id) => setWhich(which === id ? '' : id)} of={sums} />}
        {(page.below.length > 0 || page.beside.length > 0 || alike) && (
          <p className="d-said rc-near" data-shelved={(aside && !alike) || undefined}>
            <span data-near>{near('Under it:', page.below)}{near('Often with', page.beside)}</span>
            {alike && <span><TagLink tag={alike.tag} /> looks like the same tag.{canEdit && <> <button type="button" className="d-link" onClick={() => void join(alike.tag)}>Join them</button></>}</span>}
          </p>
        )}
        <div className="lb-spread" data-aside={aside || undefined}>
          <div>
            {rows.length > 6 && <div className="d-bar"><Find value={query} onChange={setQuery} placeholder={`Find in #${tag}`} box={find} /></div>}
            {narrowed && <p className="lb-now" role="status">{which === 'tasks' || which === 'late' ? plural(shownJobs.length, 'task') : `${plural(found.length, 'note')} of ${rows.length}`}{which === 'late' && ', late'}{which === 'week' && ', changed this week'}{along.length > 0 && `, tagged ${along.join(' or ')} too`}{folders.length > 0 && `, in ${folders.map((f) => f.split('/').at(-1) || 'no folder').join(' or ')}`}. <button type="button" className="d-link" onClick={clear}>Show them all</button></p>}
            {none && (api.jobs === null || reading ? <Wait lines={5} name="Finding what carries it" /> : <None title={`Nothing carries #${tag} yet.`} act={<Btn onClick={() => requestSearch(`tag:#${tag}`)}>Look for it</Btn>}>Write it in a note or a task and that shows here.</None>)}
            {!typed && shownJobs.length > 0 && (!narrowed || which === 'tasks' || which === 'late') && <Part name="Tasks" count={shownJobs.filter((j) => !j.t.done).length}><Jobs jobs={shownJobs} api={api} name="Tasks" limit={which ? 60 : 8} glance={tab.id} /></Part>}
            {page.groups.map((g) => {
              const some = drawn.filter((x) => x.kind === g.kind);
              return some.length > 0 && <Part key={g.kind} name={g.label} count={found.filter((x) => x.kind === g.kind).length}><Rows name={g.label}>{some.map(row)}</Rows></Part>;
            })}
            {foot}
            {(typed || narrowed) && !found.length && !(which === 'tasks' || which === 'late') && <None title={typed ? `Nothing here says “${query.trim()}”.` : 'None of them are all of that.'} act={<Btn onClick={clear}>Show them all</Btn>} />}
          </div>
          {aside && (
            <aside className="lb-shelves d-scroll" aria-label="What it goes with">
              <Shelf name="Under it" of={shelfOf(page.below)} top={page.below[0]?.count} value={along} onChange={setAlong} />
              <Shelf name="Often with" of={shelfOf(page.beside)} top={page.beside[0]?.count} value={along} onChange={setAlong} />
              {places.length > 1 && <Shelf name="Folders" of={places} top={Math.max(...inFolder.values())} value={folders} onChange={setFolders} />}
            </aside>
          )}
        </div>
        {rows.length > 0 && <Keys of={[...(rows.length > 6 ? [['/', 'find'] as const] : []), ['↑ ↓', 'move'], ['Enter', 'open'], ['Right click', 'everything else']]} />}
      </div>
    </SheetPage>
  );
}
