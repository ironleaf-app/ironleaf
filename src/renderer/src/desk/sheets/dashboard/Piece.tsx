// One piece of a dashboard as it is printed: a figure, a chart, a list, or words. No boxes: a hairline over it, its name,
// and what it says. Everything counted can be pressed for what is behind it.

import { useEffect, useMemo, useRef, useState } from 'react';
import { computeBoardWidget, computeCountdownWidget, computeNumberWidget, computeRecentWidget, computeUpcomingAll, formatFigure, friendlyRelativeDate, type DashDrillItem, type DashQueryCache, type DashSnapshot, type UpcomingEntry } from '../../../../../shared/dash-query';
import { WIDGET_KIND_INFO, type DashboardWidget, type DashFilterBarState, type WidgetButtonAction } from '../../../../../shared/dash-widgets';
import { knownViewProps, setNoteProp, valueOf, valueText, type ViewRow } from '../../../../../shared/views';
import { plural } from '../../../../../shared/words';
import { hydrate } from '../../../lib/hydrate';
import { fileUrl } from '../../../lib/resolve';
import { renderMarkdown, wikilinkFromClick } from '../../../lib/markdownRender';
import * as A from '../../../state/actions';
import { runCommand } from '../../../state/commands';
import { openModal } from '../../../state/modals';
import { openModule } from '../../../state/modules';
import { setProp } from '../../../state/savedViews';
import { loadFiles, loadNotes, showError, toast, useApp, usePrefs } from '../../../state/store';
import { Btn, PickOne, Row, Rows, Tick } from '../../kit/parts';
import { saidTitle } from '../../work/notes';
import type { Book, Group } from '../view/book';
import { Grid } from '../view/Grid';
import { Lanes } from '../view/Lanes';
import { Month } from '../view/Month';
import { useNoteBook } from '../view/notes';
import { Span } from '../view/Span';
import type { Notes } from '../view/useNotes';
import { useViewFile } from '../view/useViewFile';
import { Ahead, ChartPiece, Countdown, Figure, fit, hasDays, More, Nothing, type Own, type PieceProps, Progress, Workload } from './Figures';
import { tickTask } from './Found';

export function PieceBody(p: PieceProps) {
  const { piece: w } = p;
  if (w.needsSetup) return <Nothing>{w.setupHint || 'It isn’t sure what to count here.'} {p.onSet && <button type="button" className="d-link" onClick={p.onSet}>Choose</button>}</Nothing>;
  if (WIDGET_KIND_INFO[w.kind].dataBacked) {
    const Body = COUNTED[w.kind as keyof typeof COUNTED];
    return <Body {...p} set={p.cache.dataset(w, p.snapshot, p.filters)} />;
  }
  switch (w.kind) {
    case 'text': return w.markdown?.trim() ? <Words md={w.markdown} from={p.from} /> : <Nothing>Nothing written here yet.</Nothing>;
    case 'note': return <NoteWords {...p} />;
    case 'picture': return w.picturePath ? <figure className="rc-picture" data-fit={w.pictureFit}><img src={fileUrl(w.picturePath)} alt={w.pictureCaption || w.title} />{w.pictureCaption && <figcaption>{w.pictureCaption}</figcaption>}</figure> : <Nothing>No picture chosen yet.</Nothing>;
    case 'buttons': return <Buttons {...p} />;
    case 'capture': return <Jot {...p} />;
    case 'countdown': return <Countdown {...p} />;
    default: return null;
  }
}

// ── Lists ──

function Tasks({ piece: w, set, snapshot, onFound, onChanged }: Own) {
  const canEdit = useApp((s) => s.canEdit);
  // Ticked ones stay a moment, crossed out, so the list does not jump under the pointer.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const n = Math.min(fit(w, 44), w.data?.limit ?? 99);
  if (!set.tasks.length) return <Nothing>Nothing to do here.</Nothing>;
  return (
    <>
      <Rows name={w.title}>
        {set.tasks.slice(0, n).map((t) => {
          const done = ticked[t.key] ?? t.done;
          const tick = (on: boolean) => {
            setTicked((x) => ({ ...x, [t.key]: on }));
            void tickTask({ path: t.path, line: t.line, taskText: t.text, title: t.cleanTitle }, on, () => {
              onChanged();
              if (on) toast(`Done: “${t.cleanTitle}”`, { label: 'Undo', run: () => void tickTask({ path: t.path, line: t.line, taskText: t.text, title: t.cleanTitle }, false, () => (setTicked((x) => ({ ...x, [t.key]: false })), onChanged())) });
            });
          };
          return <Row key={t.key} name={t.cleanTitle} say={[t.projectName, t.owner].filter(Boolean).join(', ')} aside={t.due ? friendlyRelativeDate(t.due, snapshot.now) : undefined} late={t.overdue && !done} done={done} tick={<Tick on={done} name={t.cleanTitle} disabled={!canEdit} onChange={tick} />} onOpen={(e) => A.openPath(t.path, { where: A.whereOf(e), line: t.line, reuse: true })} />;
        })}
      </Rows>
      <More n={set.tasks.length - n} onClick={() => onFound({ name: w.title, items: set.items })} />
    </>
  );
}

function Upcoming({ piece: w, set, snapshot, onFound }: Own) {
  const all = useMemo(() => computeUpcomingAll(w, set, snapshot), [w, set, snapshot]);
  const days = hasDays(w, all);
  const n = Math.min(fit(w, 44, days ? 226 : undefined), w.data?.limit ?? 99);
  const open = (e: UpcomingEntry, ev?: React.MouseEvent) => A.openPath(e.path, { where: ev && A.whereOf(ev), line: e.line, reuse: true });
  if (!all.length) return <Nothing>No dates ahead.</Nothing>;
  return (
    <>
      {days && <Ahead piece={w} all={all} onFound={onFound} onOpen={open} />}
      <Rows name={w.title}>{all.slice(0, n).map((e) => <Row key={e.id} name={saidTitle(e.title)} say={[e.project, e.owner].filter(Boolean).join(', ')} aside={e.dateLabel} late={e.overdue} onOpen={(ev) => open(e, ev)} />)}</Rows>
      <More n={all.length - n} onClick={() => onFound({ name: w.title, items: all.map((e): DashDrillItem => ({ ...e, due: e.iso })) })} />
    </>
  );
}

function Recent({ piece: w, set, snapshot, onFound }: Own) {
  const n = Math.min(fit(w, 44), w.data?.limit ?? 99);
  const items = useMemo(() => computeRecentWidget({ ...w, data: { source: 'notes', ...w.data, limit: n } }, set, snapshot), [w, set, snapshot, n]);
  if (!items.length) return <Nothing>Nothing here has changed.</Nothing>;
  return (
    <>
      <Rows name={w.title}>{items.map((i) => <Row key={i.path} name={saidTitle(i.title)} say={i.folder.replaceAll('/', ' / ')} aside={i.dateLabel} onOpen={(e) => A.openPath(i.path, { where: A.whereOf(e), reuse: true })} />)}</Rows>
      <More n={set.rows.length - items.length} onClick={() => onFound({ name: w.title, items: set.items })} />
    </>
  );
}

// ── Notes and tasks laid out ──

/** Its rows as the views draw them. A task is changed on its own line, a note in its properties. */
function useRows({ set, onChanged }: Own): Book<ViewRow> {
  const canEdit = useApp((s) => s.canEdit);
  const notes = useMemo<Notes>(() => {
    const props = knownViewProps(set.viewDef, set.rows);
    return { rows: set.rows, source: set.rows, props, known: new Map(props.map((p) => [p.key.toLowerCase(), p])), canEdit, write: (path, key, value) => void setProp(path, key, value) };
  }, [set, canEdit]);
  const book = useNoteBook(set.viewDef, notes);
  return useMemo(() => {
    if (!set.taskByKey.size) return book;
    const task = (r: ViewRow) => set.taskByKey.get(r.path)!;
    const tick = (r: ViewRow, on: boolean) => void tickTask({ path: task(r).path, line: task(r).line, taskText: task(r).text, title: r.title }, on, onChanged);
    const own = (r: ViewRow, col: string, next: string | boolean | null) => {
      const t = task(r);
      if (col === 'due') return void window.nv.tasks.setDue(t.path, t.line, t.text, typeof next === 'string' ? next : null, t.time ?? null).then(onChanged, showError);
      void window.nv.tasks.mark(t.path, t.line, t.text, /^done$/i.test(String(next)) ? 'x' : /^doing$/i.test(String(next)) ? '/' : ' ').then(onChanged, showError);
    };
    return {
      ...book,
      open: (r, e) => A.openPath(task(r).path, { line: task(r).line, where: e?.button === 1 ? 'tab' : A.whereOf(e as MouseEvent), reuse: true }),
      words: (r, col) => (col === book.nameKey ? r.title : valueText(valueOf(r, col))),
      lead: (r) => <Tick on={task(r).done} name={r.title} disabled={!canEdit} onChange={(on) => tick(r, on)} />,
      done: (r) => task(r).done,
      late: (r, col) => col === 'due' && task(r).overdue && !task(r).done,
      can: (_, col) => canEdit && (col === 'due' || col === 'status'),
      set: own,
      used: (col) => (col === 'status' ? ['To do', 'Doing', 'Done'] : []),
      choose: undefined,
      owns: () => false,
      bin: () => {},
      menu: (r) => [
        { label: 'Open', icon: 'external', run: () => A.openPath(task(r).path, { line: task(r).line }) },
        { label: task(r).done ? 'Not done' : 'Done', icon: 'check', disabled: !canEdit, run: () => tick(r, !task(r).done) },
      ],
    };
  }, [book, set, canEdit, onChanged]);
}
const allOf = (rows: ViewRow[]): Group<ViewRow>[] => [{ key: '', label: '', rows }];

function Table(p: Own) {
  const { piece: w, set, onFound } = p;
  const book = useRows(p);
  const [sort, setSort] = useState<{ col: string; dir: 'asc' | 'desc' } | null>(null);
  const cols = useMemo(() => (w.data?.columns?.length ? w.data.columns : set.viewDef.columns).filter((c) => c !== book.nameKey).slice(0, 6), [w, set, book]);
  const n = Math.min(fit(w, 42, 100), w.data?.limit ?? 99);
  const rows = useMemo(() => {
    if (!sort) return set.rows;
    const key = (r: ViewRow) => valueOf(r, sort.col) ?? '';
    const by = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true }));
    // Those with nothing there stay last, whichever way it runs.
    return [...set.rows].sort((a, b) => (key(a) === '' || key(b) === '' ? Number(key(a) === '') - Number(key(b) === '') : by(key(a), key(b)) * (sort.dir === 'asc' ? 1 : -1)));
  }, [set, sort]);
  const groups = useMemo(() => allOf(rows.slice(0, n)), [rows, n]);
  const turn = (col: string) => setSort((s) => (s?.col !== col ? { col, dir: 'asc' } : s.dir === 'asc' ? { col, dir: 'desc' } : null));
  if (!set.rows.length) return <Nothing>Nothing matches yet.</Nothing>;
  return (
    <>
      <Grid book={book} name={w.title} groups={groups} cols={cols} sort={sort ?? undefined} heads={{ sort: turn }} widths={`piece:${w.id}`} />
      <More n={rows.length - n} onClick={() => onFound({ name: w.title, items: set.items })} />
    </>
  );
}

function Board(p: Own) {
  const { piece: w, set } = p;
  const book = useRows(p);
  const by = w.data?.groupBy || 'status';
  const lanes = useMemo(() => {
    const all = computeBoardWidget(w, set);
    // A list of tasks always has its three columns, so there is somewhere to drop one.
    const three = set.taskByKey.size && by === 'status' ? ['To do', 'Doing', 'Done'].filter((s) => w.data?.taskStatus !== 'open' || s !== 'Done').map((label) => all.find((g) => g.key === label.toLowerCase()) ?? { key: label.toLowerCase(), label, value: label, rows: [] as ViewRow[] }) : all;
    return three.map((g) => ({
      key: g.key,
      label: g.label,
      rows: g.rows,
      take: (r: ViewRow) => (book.can(r, by) && valueText(valueOf(r, by)).toLowerCase() !== g.key ? { words: `Move to ${g.label}`, run: () => book.set(r, by, g.value === null ? null : String(g.value)) } : null),
    }));
  }, [w, set, book, by]);
  if (!set.rows.length) return <Nothing>Nothing matches yet.</Nothing>;
  return <Lanes book={book} cols={['owner', 'due'].filter((c) => c !== by)} lanes={lanes} name={w.title} />;
}

function Calendar(p: Own) {
  return <Month book={useRows(p)} rows={p.set.rows} col={p.piece.data?.dateProp || 'due'} />;
}
function Timeline(p: Own) {
  const groups = useMemo(() => allOf(p.set.rows), [p.set]);
  return <Span book={useRows(p)} groups={groups} col={p.piece.data?.dateProp || 'due'} endCol={p.piece.data?.endProp} />;
}

const COUNTED = { number: Figure, goal: Figure, chart: ChartPiece, table: Table, tasks: Tasks, board: Board, calendar: Calendar, timeline: Timeline, progress: Progress, workload: Workload, upcoming: Upcoming, recent: Recent };

// ── Words, pictures and things to press ──

function Words({ md, from }: { md: string; from: string }) {
  const html = useMemo(() => renderMarkdown(md, { from, interactive: false }), [md, from]);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => void (body.current && hydrate(body.current)), [html]);
  const follow = (e: React.MouseEvent) => {
    const to = wikilinkFromClick(e);
    if (to === null) return;
    e.preventDefault();
    void A.openLink(to, from, A.whereOf(e));
  };
  return <div ref={body} className="markdown rc-md" onClick={follow} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** A note as it stands now, as far as its size goes. */
function NoteWords({ piece: w }: PieceProps) {
  const path = w.notePath ?? '';
  return path ? <NoteAt key={path} path={path} h={w.h} /> : <Nothing>No note chosen yet.</Nothing>;
}
function NoteAt({ path, h }: { path: string; h: number }) {
  const { text, failed } = useViewFile(path);
  const [rest, setRest] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // A view or a picture in it arrives after its words.
  useEffect(() => {
    const el = box.current;
    if (!el?.firstElementChild) return;
    const watch = new ResizeObserver(() => setRest(el.scrollHeight > el.clientHeight + 4));
    watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, [text, h]);
  if (failed) return <Nothing>That note can’t be read. {failed}</Nothing>;
  return (
    <>
      <div ref={box} className="rc-clip" data-rest={rest || undefined} style={{ maxHeight: h * 64 }}>{text !== null && (text.trim() ? <Words md={text} from={path} /> : <Nothing>Nothing is written in it yet.</Nothing>)}</div>
      <button type="button" className="d-link rc-more" onClick={(e) => A.openPath(path, { where: A.whereOf(e), reuse: true })}>{rest ? 'Read the rest' : `Open ${A.titleOf(path)}`}</button>
    </>
  );
}

function Buttons({ piece: w, onSet }: PieceProps) {
  const canEdit = useApp((s) => s.canEdit);
  const flows = usePrefs().captureFlows;
  const press = async (b: WidgetButtonAction) => {
    const to = b.target ?? '';
    try {
      if (b.action === 'new-note') {
        const words = b.template ? await window.nv.notes.read(b.template).catch(() => '') : '';
        await A.newNote(to || undefined, 'tab', b.tags?.length ? setNoteProp(words, 'tags', b.tags) : words);
      } else if (b.action === 'capture-flow') {
        const flow = flows.find((f) => f.id === to) ?? flows[0];
        if (!flow) return toast('No saved action to run yet.');
        const made = await window.nv.captureFlows.add(flow.id, b.label);
        await Promise.all([loadNotes(), loadFiles()]);
        toast(made.words || `Ran “${flow.name}”.`, { label: 'Open', run: () => A.openPath(made.path, { where: 'tab' }) });
      } else if (b.action === 'pack-action') openModal({ kind: 'dashboard-action', request: { kind: 'run', pack: to.split(':')[0], name: to.split(':')[1] } });
      else if (b.action === 'open-path') A.openPath(to, { where: 'tab', reuse: true });
      else if (to.startsWith('open-pack:')) openModule(to.slice(10), undefined, 'tab');
      else runCommand(to);
    } catch (err) {
      showError(err);
    }
  };
  if (!w.buttons?.length) return <Nothing>No buttons yet. {onSet && <button type="button" className="d-link" onClick={onSet}>Add one</button>}</Nothing>;
  return <div className="rc-press" role="group" aria-label={w.title}>{w.buttons.map((b) => <Btn key={b.id} disabled={(b.action === 'new-note' || b.action === 'capture-flow') ? !canEdit : !b.target} onClick={() => void press(b)}>{b.label}</Btn>)}</div>;
}

/** A line to write a task or a note, straight into the inbox or a project. */
function Jot({ piece: w, snapshot, onChanged }: PieceProps) {
  const canEdit = useApp((s) => s.canEdit);
  const [kind, setKind] = useState<'task' | 'note'>(w.captureKind ?? 'task');
  const [project, setProject] = useState(w.captureProject ?? '');
  const [text, setText] = useState('');
  useEffect(() => setKind(w.captureKind ?? 'task'), [w.captureKind]);
  const again = () => Promise.all([loadNotes(), loadFiles()]).then(onChanged);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const said = text.trim();
    if (!said) return;
    // Clear for the next one; words that couldn't be saved come back.
    setText('');
    const saved = await window.nv.capture.save({ kind, text: said, project: project || null, pictures: [], files: [], toAssets: false }).catch((err) => (showError(err), null));
    if (!saved) return setText((now) => now || said);
    await again();
    toast(saved.words, { label: 'Undo', run: () => void window.nv.capture.undo(saved.undo).then(async (words) => (await again(), toast(words)), showError) });
  };
  return (
    <form className="rc-jot" onSubmit={(e) => void add(e)}>
      <input className="d-box" value={text} disabled={!canEdit} aria-label={kind === 'task' ? 'A new task' : 'A new note'} placeholder={kind === 'task' ? 'Order cups by Friday' : 'A thought to keep'} onChange={(e) => setText(e.target.value)} />
      <div className="d-bar">
        <PickOne<'task' | 'note'> name="What it makes" of={[{ id: 'task', label: 'Task' }, { id: 'note', label: 'Note' }]} value={kind} onChange={setKind} />
        <select className="d-box" aria-label="Where it goes" value={project} onChange={(e) => setProject(e.target.value)}><option value="">Inbox</option>{snapshot.projectOptions.map((o) => <option key={o.path} value={o.path}>{o.name}</option>)}</select>
        <span className="d-gap" />
        <button type="submit" className="d-btn" disabled={!canEdit || !text.trim()}>Add</button>
      </div>
    </form>
  );
}

/** The first figures of a dashboard in a sentence, for a list of them. */
export function sayPieces(widgets: DashboardWidget[], snapshot: DashSnapshot, cache: DashQueryCache, filters: DashFilterBarState): string {
  const some = widgets.filter((w) => ['number', 'goal', 'countdown'].includes(w.kind) && !w.needsSetup).slice(0, 4).map((w) => {
    if (w.kind === 'countdown') return `${w.title} ${computeCountdownWidget(w, snapshot).headline}`;
    const r = computeNumberWidget(w, cache.dataset(w, snapshot, filters), snapshot, filters);
    return w.target ? `${w.title} ${formatFigure(r.value, { prefix: w.prefix })} of ${formatFigure(w.target, { prefix: w.prefix, unit: w.unit })}` : `${w.title} ${r.formatted}`;
  });
  return some.length ? some.join(', ') : plural(widgets.length, 'piece');
}
