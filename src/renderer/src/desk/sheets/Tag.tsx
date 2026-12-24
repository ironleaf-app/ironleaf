// Everything that carries one tag, or a tag under it (#roast keeps #roast/filter): its tasks, then its notes by what
// they are. The tags near it stand above; the menu renames it, joins it to another or takes it off.

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { noteRow, shortWhen, snippetFor, snippetForDisplay } from '../../../../shared/notes-list';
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
import { Btn, Find, None, Part, Row, Rows, SheetPage, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { PATHS } from '../Sheets';
import { Jobs } from '../work/JobRows';
import { useJobs } from '../work/jobs';
import { saidName, useNoteRows } from '../work/notes';
import { many } from './today/say';
import { useStep } from './view/Lines';

const EVERY: TaskFilter = { status: 'all', when: 'any', sort: 'due' };
const read = new Map<string, { mtime: number; text: string }>();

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
  const found = useMemo(() => (typed ? rows.filter(({ r, n }) => `${saidName(r)} ${n.title} ${read.get(n.path)?.text ?? ''}`.toLowerCase().includes(typed)) : rows), [rows, typed]);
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
    setBare(tab.id, !rows.length);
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
  const open = jobs.filter((j) => !j.t.done).length;
  const said = [...page.groups.map((g) => `${many(g.notes.length)} ${g.notes.length === 1 ? TAG_KINDS.find((k) => k.id === g.kind)!.one : g.label.toLowerCase()}`), open ? `${many(open)} open ${open === 1 ? 'task' : 'tasks'}` : ''].filter(Boolean);
  const lede = said.length ? `${[said.slice(0, -1).join(', '), said.at(-1)].filter(Boolean).join(' and ')}.`.replace(/^./, (c) => c.toLocaleUpperCase('en-AU')) : undefined;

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
    <SheetPage tab={tab} title={`#${tag}`} lede={lede} menu={menu}>
      <div onKeyDown={(e) => e.key === '/' && !(e.target as HTMLElement).closest('input') && (e.preventDefault(), find.current?.focus())}>
        {(page.below.length > 0 || page.beside.length > 0 || alike) && (
          <p className="d-said rc-near">
            {near('Under it:', page.below)}
            {near('Often with', page.beside)}
            {alike && <span><TagLink tag={alike.tag} /> looks like the same tag.{canEdit && <> <button type="button" className="d-link" onClick={() => void join(alike.tag)}>Join them</button></>}</span>}
          </p>
        )}
        {rows.length > 6 && <div className="d-bar"><Find value={query} onChange={setQuery} placeholder={`Find in #${tag}`} box={find} /></div>}
        {none && (api.jobs === null || reading ? <Wait lines={5} name="Finding what carries it" /> : <None title={`Nothing carries #${tag} yet.`} act={<Btn onClick={() => requestSearch(`tag:#${tag}`)}>Look for it</Btn>}>Write it in a note or a task and that shows here.</None>)}
        {!typed && jobs.length > 0 && <Part name="Tasks" count={open}><Jobs jobs={jobs} api={api} name="Tasks" limit={8} glance={tab.id} /></Part>}
        {page.groups.map((g) => {
          const some = drawn.filter((x) => x.kind === g.kind);
          return some.length > 0 && <Part key={g.kind} name={g.label} count={found.filter((x) => x.kind === g.kind).length}><Rows name={g.label}>{some.map(row)}</Rows></Part>;
        })}
        {foot}
        {typed && !found.length && <None title={`Nothing here says “${query.trim()}”.`} act={<Btn onClick={() => setQuery('')}>Show them all</Btn>} />}
      </div>
    </SheetPage>
  );
}
