// Tasks as a list: a row for each with its facts in columns, every one of them changed where it stands, and a line at the
// foot of each group to write another. The keys walk the whole list, whatever groups it is in.

import { useEffect, useMemo, useRef, useState, type DragEvent, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { TaskWords } from '../../../components/LinkParts';
import { saidTitle } from '../../work/notes';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { setGlance } from '../../glance';
import { Who } from '../../kit/figures';
import { Btn, Cell, type Col, Ledger, type Order, Row, Tick, useMore } from '../../kit/parts';
import { jobKey, Words } from '../../work/JobRows';
import type { Job, JobsApi } from '../../work/jobs';
import { pressingOf } from '../../work/marks';
import { AddHere, type Under } from './Add';
import type { Along } from './along';
import { spotOf } from './along';
import { isLateJob, nameOf, PartsDone, Place, Pressing, underWords, When, Whose } from './bits';
import { carriesTask, carry, letGo, movable } from './carry';

export type Fact = 'place' | 'who' | 'pressing' | 'parts' | 'when';
export interface TaskGroup {
  id: string;
  label: string;
  /** The person it is the work of: their face stands before their name. */
  who?: string;
  /** A face of the page's own, in its place. */
  mark?: ReactNode;
  /** Its name pressed. */
  onOpen?(e: MouseEvent): void;
  /** Tasks let go on it. */
  onTake?(these: Job[]): void;
  jobs: Job[];
  limit?: number;
  acts?: ReactNode;
  under?: Under;
  /** Read by where each is written, once there are many. */
  inside?: { name: string; items: Job[]; limit: number }[];
}

const COLS: Record<Fact, Col> = {
  place: { id: 'place', label: 'Project', w: 'minmax(116px, .62fr)', from: 'l', sort: true },
  who: { id: 'who', label: 'Who', w: '34px', from: 'm', sort: true },
  pressing: { id: 'pressing', label: 'How pressing', w: '122px', from: 'm', sort: true },
  parts: { id: 'parts', label: 'Parts', w: '70px', from: 'xl', sort: true },
  when: { id: 'when', label: 'When', w: '112px', end: true, sort: true },
};
/** How many places are said before the rest are a press away. */
const PLACES = 12;
const RANK = ['highest', 'high', 'medium', 'low'];

/** The jobs in the order a heading asks for: what has no such fact stands last either way. */
export function inOrderOf(jobs: readonly Job[], { by, up }: Order, doneOn?: (j: Job) => string | undefined): Job[] {
  const key: Record<string, (j: Job) => string | number | null> = {
    name: (j) => nameOf(j).toLocaleLowerCase('en-AU'),
    place: (j) => j.t.projectName?.toLocaleLowerCase('en-AU') ?? null,
    who: (j) => j.who.toLocaleLowerCase('en-AU') || null,
    pressing: (j) => ((p) => (p ? RANK.indexOf(p) : null))(pressingOf(j.t)),
    parts: (j) => (j.t.parts ? j.t.parts.done / j.t.parts.total : null),
    when: (j) => (doneOn?.(j) ?? (j.t.due ? `${j.t.due} ${j.t.time ?? '99'}` : null)),
  };
  const of = key[by] ?? key.when;
  return jobs.toSorted((a, b) => {
    const [x, y] = [of(a), of(b)];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return (up ? -1 : 1) * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en-AU'));
  });
}

const follows = movable('.d-row[data-key] :is(.d-row-main, .g-press)');

interface Listed {
  api: JobsApi;
  along: Along;
  waits?(j: Job): number;
  partOf?(j: Job): Job | undefined;
  /** The day a ticked one was finished. */
  doneOn?(j: Job): string | undefined;
  picked: ReadonlySet<string>;
  onPick(key: string, shift: boolean): void;
  /** Its tab, where what is pointed at is looked at beside the list. */
  glance?: string;
  /** Facts drawn a page's own way, and a task called what it is called there. */
  draw?: Partial<Record<Fact, (j: Job) => ReactNode>>;
  heads?: Partial<Record<Fact, string>>;
  called?(j: Job): string;
  /** What is said for a task's place when its column has folded away. */
  where?(j: Job): string;
}

export function TaskList({ groups, order, onOrder, without, called = nameOf, ...at }: Listed & { groups: TaskGroup[]; order?: Order; onOrder(next: Order): void; /** A fact the groups say already. */ without?: Fact }) {
  const { api, along, picked, onPick } = at;
  const root = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  const [over, setOver] = useState('');
  const all = useMemo(() => groups.flatMap((g) => g.jobs), [groups]);
  const flat = useMemo(() => (order ? inOrderOf(all, order, at.doneOn) : all), [all, order]); // eslint-disable-line react-hooks/exhaustive-deps
  const byKey = useMemo(() => new Map(all.map((j) => [j.t.key, j])), [all]);
  // What is finished changes no more: a column with nothing in it has nothing to offer there.
  const past = all.length > 0 && all.every((j) => j.t.done);
  const has: Partial<Record<Fact, boolean>> = { parts: all.some((j) => j.t.parts), who: !past || all.some((j) => j.who), pressing: !past || all.some((j) => pressingOf(j.t)) };
  const facts = (['place', 'who', 'pressing', 'parts', 'when'] as const).filter((f) => f !== without && has[f] !== false);
  const cols: Col[] = [{ id: 'tick', w: '18px' }, { id: 'name', label: 'Task', w: 'minmax(180px, 1fr)', sort: true }, ...facts.map((f) => ({ ...COLS[f], label: at.heads?.[f] ?? (f === 'when' && past ? 'Done' : COLS[f].label) }))];
  const [most, foot] = useMore(order ? flat.length : 0, JSON.stringify(order), 80);

  // ── The keys ──
  const rows = () => [...(root.current?.querySelectorAll<HTMLElement>('.d-row[data-key]') ?? [])];
  const focus = (row: HTMLElement | undefined, cell = -1) => {
    const to = (cell >= 0 && row?.querySelectorAll('.g-cell')[cell]?.querySelector<HTMLElement>('button')) || row?.querySelector<HTMLElement>('.d-row-main');
    to?.focus();
    to?.scrollIntoView({ block: 'nearest' });
  };
  // After a row is ticked or put off the one below it has the keys, so a pile is worked through without the mouse; one moved
  // along, or changed from a menu, keeps them. Found again by its line, as its words may have changed.
  const next = useRef<{ spot: string; cell: number } | null>(null);
  const had = (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    const row = el.closest<HTMLElement>('.d-row[data-key]');
    next.current = row ? { spot: row.dataset.spot!, cell: [...row.querySelectorAll('.g-cell')].findIndex((c) => c.contains(el)) } : null;
    follows.onFocusCapture(e);
  };
  useEffect(() => {
    const to = next.current;
    if (!to || (document.activeElement !== document.body && !root.current?.contains(document.activeElement))) return;
    const row = rows().find((r) => r.dataset.spot === to.spot);
    if (row && !row.contains(document.activeElement)) focus(row, to.cell);
  }, [groups]);
  const onKeyDownCapture = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el.closest('input, textarea, select, [contenteditable]')) return;
    const list = rows();
    const at = list.findIndex((r) => r.contains(el));
    const job = byKey.get(list[at]?.dataset.key ?? '');
    if (!job) return;
    const cell = [...list[at].querySelectorAll('.g-cell')].findIndex((c) => c.contains(el));
    const keep = (to: number, inCell = -1) => list[to]?.dataset.spot && (next.current = { spot: list[to].dataset.spot!, cell: inCell });
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1, Home: -Infinity, End: Infinity }[e.key];
    if (step && plain) {
      const to = Math.max(0, Math.min(list.length - 1, at + step));
      if (e.shiftKey && to !== at) (picked.size || onPick(job.t.key, false), onPick(list[to].dataset.key!, true));
      keep(to, cell);
      focus(list[to], cell);
    } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      keep(at, cell);
      along.step(job, e.key === 'ArrowLeft' ? -1 : 1);
    } else if (e.key === ' ' && (e.ctrlKey || e.metaKey)) onPick(job.t.key, false);
    else {
      keep(at, cell);
      const did = cell >= 0 && (e.key === ' ' || e.key === 'Enter') ? null : jobKey(e, job, api, () => setEditing(job.t.key));
      if (!did) return;
      if (did !== 'words' && did !== 'day') keep(list[at + 1] ? at + 1 : at - 1);
      if (did === 'tick') focus(list[at + 1] ?? list[at - 1]);
      return e.stopPropagation();
    }
    e.preventDefault();
    e.stopPropagation();
  };

  /** `placed`: the heading over it says where it is written already, so the words have that room. */
  const row = (job: Job, placed = false) => {
    const { t } = job;
    const done = api.ticked.get(t.key) ?? t.done;
    const on = picked.has(t.key);
    const under = underWords(job, { waiting: at.waits?.(job), partOf: at.partOf?.(job), where: without === 'place' ? '' : at.where?.(job) });
    const draw: Record<Fact, ReactNode> = {
      place: <Place job={job} />,
      who: <Whose job={job} api={api} />,
      pressing: <Pressing job={job} api={api} />,
      parts: <PartsDone job={job} />,
      when: <When job={job} api={api} held={along.to(job)} done={at.doneOn?.(job)} />,
    };
    const menu = (): MenuItem[] => [{ label: on ? 'Take off the pile' : 'Choose', icon: 'check', hint: 'Ctrl+click', run: () => onPick(t.key, false) }, { separator: true }, ...api.menu(job, { change: () => setEditing(t.key) })];
    return (
      <Row
        key={spotOf(job)}
        name={editing === t.key ? <Words job={job} api={api} done={() => setEditing(null)} /> : <TaskWords shown={called(job)} written={t.words} from={t.path} />}
        facts={under.length ? under : undefined}
        done={done}
        on={on}
        tick={<Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${called(job)}`} disabled={!api.canEdit} onChange={(to) => api.tick(t, to)} />}
        cells={facts.filter((f) => !placed || f !== 'place').map((f) => <Cell key={f} from={COLS[f].from} end={COLS[f].end} late={f === 'when' && isLateJob(job)}>{at.draw?.[f]?.(job) ?? draw[f]}</Cell>)}
        onOpen={(e) => {
          if (editing === t.key) return;
          if (e.shiftKey || e.ctrlKey || e.metaKey) return onPick(t.key, e.shiftKey);
          A.openAtLine(t.path, t.line, e.button === 1 ? 'beside' : 'current');
        }}
        onNear={at.glance ? () => setGlance(at.glance!, { path: t.path, line: t.line }) : undefined}
        drag={api.canEdit && !t.reminder && editing !== t.key ? (e) => carry(e, on ? all.filter((j) => picked.has(j.t.key)) : [job]) : undefined}
        menu={menu}
        data={{ 'data-key': t.key, 'data-spot': spotOf(job) }}
      />
    );
  };
  /** Some of a group, the rest a press away. */
  const some = (id: string, label: string, jobs: Job[], limit = 40, placed = false) => {
    const shown = whole.has(id) || jobs.length <= limit + 1 ? jobs : jobs.slice(0, limit);
    return (
      <>
        {shown.length > 0 && <Ledger name={label} cols={placed ? cols.filter((c) => c.id !== 'place') : cols} bare short>{shown.map((j) => row(j, placed))}</Ledger>}
        {shown.length < jobs.length && <Btn kind="quiet" className="d-rows-more" onClick={() => setWhole(new Set([...whole, id]))}>All {jobs.length}</Btn>}
      </>
    );
  };

  /** By where each is written: the fullest dozen, and the rest of the places a press away. */
  const places = (id: string, label: string, of: NonNullable<TaskGroup['inside']>) => {
    const shown = whole.has(id) || of.length <= PLACES + 2 ? of : [...of.slice(0, PLACES), of.at(-1)!];
    return (
      <>
        {shown.map((x) => <div key={x.name} className="t-where">{x.name && <h3>{x.name}</h3>}{some(`${id}:${x.name}`, x.name || label, x.items, x.limit, x.items.length > 1 && x.items.every((j) => saidTitle(j.t.projectName || j.t.title) === x.name))}</div>)}
        {shown.length < of.length && <Btn kind="quiet" className="d-rows-more" onClick={() => setWhole(new Set([...whole, id]))}>{of.length - shown.length} more places</Btn>}
      </>
    );
  };

  const taking = (g: TaskGroup) =>
    g.onTake && {
      'data-over': over === g.id || undefined,
      onDragOver: (e: DragEvent) => carriesTask(e) && (e.preventDefault(), setOver(g.id)),
      onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(''),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setOver('');
        const these = letGo(e, all);
        if (these.length) g.onTake!(these);
      },
    };

  return (
    <div ref={root} className="tk-list" onKeyDownCapture={onKeyDownCapture} onFocusCapture={had}>
      {all.length > 0 && <Ledger name="Tasks" cols={cols} order={order} onOrder={onOrder} short>{order && flat.slice(0, most).map((j) => row(j))}</Ledger>}
      {foot}
      {!order && groups.map((g) => (
        <section key={g.id} className="tk-group" data-part={g.id} {...taking(g)}>
          <h2 className="d-sub">
            {g.mark ?? (g.who && <Who name={g.who} size="small" />)}
            {g.onOpen ? <button type="button" className="g-press" onClick={g.onOpen}>{g.label}</button> : <span>{g.label}</span>}
            {g.jobs.length > 0 && <span className="d-count">{g.jobs.length}</span>}
            {g.acts && <span className="d-gap" />}
            {g.acts}
          </h2>
          {g.inside ? places(g.id, g.label, g.inside) : some(g.id, g.label, g.jobs, g.limit)}
          {g.under && api.canEdit && <AddHere under={g.under} api={api} />}
        </section>
      ))}
    </div>
  );
}
