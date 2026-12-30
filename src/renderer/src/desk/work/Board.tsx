// Tasks as a board (columns.ts says what its columns are). Dragging a ticket, Alt with an arrow, or a menu changes the
// task's own line; how the board is laid out is kept on this PC.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { dropIndex, pickCards } from '../../../../shared/board';
import { partOf as taskPart } from '../../../../shared/task-days';
import { plural } from '../../../../shared/words';
import { prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { showError } from '../../state/store';
import { Btn, Pick, Tick } from '../kit/parts';
import { addTasks } from '../sheets/tasks/Add';
import { datedOf } from '../sheets/tasks/along';
import { PartsDone, Place, Pressing, underWords, When, Whose } from '../sheets/tasks/bits';
import { carried, carry } from '../sheets/tasks/carry';
import { keep, kept, type TicketBook } from '../sheets/view/book';
import { LaneRow, Lanes, Quick, type Lane } from '../sheets/view/Lanes';
import { becomes, BYS, columnsFor, inOrder, NO_ONE, NO_PROJECT, projectOf, spotOf, whoOf, type By, type Column, type RowsBy } from './columns';
import { jobKey, Words } from './JobRows';
import type { Facts, Job, JobsApi } from './jobs';
import { pressingOf } from './marks';

interface Look {
  by: By;
  lanesBy: RowsBy;
  /** Columns by "by:key": folded, called something else, the most they should hold, the order they were put in. */
  folded: string[];
  renames: Record<string, string>;
  limits: Record<string, number>;
  order: Record<string, string[]>;
  foldedLanes: string[];
}
const KEPT = 'nv-tasks-board-prefs-v2';
const PLAIN: Look = { by: 'status', lanesBy: '', folded: [], renames: {}, limits: {}, order: {}, foldedLanes: [] };
const ROWS: Record<RowsBy, string> = { '': 'One row', person: 'A row for each person', project: 'A row for each project' };
const toggled = (list: readonly string[], one: string) => (list.includes(one) ? list.filter((x) => x !== one) : [...list, one]);

/** The board's columns, how it is laid out, and putting tasks in a column (or one person's row). */
export function useBoard(api: JobsApi, jobs: readonly Job[], doneOn: ReadonlyMap<string, string>) {
  const [look, setLook] = useState<Look>(() => ({ ...PLAIN, ...kept<Partial<Look>>(KEPT, {}) }));
  const set = (patch: Partial<Look>) => {
    const next = { ...look, ...patch };
    keep(KEPT, next);
    setLook(next);
  };
  const { by, renames, order } = look;
  const columns = useMemo(() => columnsFor(by, jobs, api.today, doneOn).map((c) => ({ ...c, jobs: inOrder(c.jobs, order[`${by}:${c.key}`]), label: renames[`${by}:${c.key}`] || c.label })), [by, jobs, api.today, doneOn, order, renames]);
  /** Those a move would change, each with what it becomes. */
  const moves = (list: readonly Job[], to: Column | null, who?: string): [Job, Facts][] => (api.canEdit ? list.map((j): [Job, Facts] => [j, becomes(j, to, who)]).filter(([, f]) => Object.keys(f).length) : []);
  const move = (list: readonly Job[], to: Column | null, who?: string) => {
    const these = moves(list, to, who);
    if (!these.length) return;
    const [[job, facts]] = these;
    // Ticking one asks about its parent, and knows when it comes round again.
    if (these.length === 1 && facts.step === 'done' && facts.who === undefined) return api.tick(job.t, true);
    const of = new Map(these.map(([j, f]) => [j.t, f]));
    const where = to?.label ?? who;
    void api.change([...of.keys()], (t) => of.get(t)!, (n) => (n === 1 ? `Moved to ${where}.` : `${n} tasks moved to ${where}.`));
  };
  return { look, set, columns, moves, move };
}

/** How the board is laid out: its columns and its rows. */
export function BoardPicks({ board: { look, set }, onPeople }: { board: ReturnType<typeof useBoard>; onPeople(): void }) {
  return (
    <>
      <Pick name="Columns" menu={() => (Object.keys(BYS) as By[]).map((by) => ({ label: BYS[by], checked: look.by === by, run: () => (set({ by, ...(by === look.lanesBy && { lanesBy: '' }) }), by === 'person' && onPeople()) }))}>{`Columns: ${BYS[look.by].toLowerCase()}`}</Pick>
      <Pick name="Rows" menu={() => (Object.keys(ROWS) as RowsBy[]).map((lanesBy) => ({ label: ROWS[lanesBy], checked: look.lanesBy === lanesBy, disabled: lanesBy === look.by, run: () => (set({ lanesBy }), lanesBy === 'person' && onPeople()) }))}>{ROWS[look.lanesBy]}</Pick>
    </>
  );
}

/** How many comments the notes on the board have. */
function useTalk(jobs: readonly Job[]): ReadonlyMap<string, number> {
  const [talk, setTalk] = useState<ReadonlyMap<string, number>>(new Map());
  const paths = [...new Set(jobs.slice(0, 120).map((j) => j.t.path))].join('\n');
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const path of paths.split('\n').filter(Boolean)) {
        const n = await window.nv.comments.read(path).then((c) => c.threads.length, () => 0);
        if (!live) return;
        if (n) setTalk((was) => new Map(was).set(path, n));
      }
    })();
    return () => void (live = false);
  }, [paths]);
  return talk;
}

/** A column's rule by what it means: red for what is late, amber for what is due now, green for what is done. */
const MARK: Record<string, string> = { late: 'coral', today: 'amber', done: 'leaf' };

export function Board({ api, board, jobs, picked, onPick, waits, partOf, doneOn, open, onOpen }: { api: JobsApi; board: ReturnType<typeof useBoard>; jobs: readonly Job[]; picked: ReadonlySet<string>; onPick(keys: string[]): void; waits(j: Job): number; partOf(j: Job): Job | undefined; doneOn(j: Job): string | undefined; /** The one looked at beside the board. */ open?: string; onOpen(j: Job, keys: boolean): void }) {
  const { look, set, columns, moves, move } = board;
  const { by, lanesBy } = look;
  const [editing, setEditing] = useState<string | null>(null);
  const [older, setOlder] = useState(false);
  const talk = useTalk(jobs);
  const root = useRef<HTMLDivElement>(null);
  const last = useRef('');
  const byKey = useMemo(() => new Map(jobs.map((j) => [j.t.key, j])), [jobs]);
  const held = (j: Job) => (picked.has(j.t.key) ? jobs.filter((x) => picked.has(x.t.key)) : [j]);

  // The keys stay with a ticket that has moved. It is found again by its line, as its words may have changed with it.
  const follow = useRef<Job['t'] | null>(null);
  useEffect(() => {
    const t = document.activeElement === document.body ? follow.current : null;
    const now = t && jobs.find((j) => j.t.path === t.path && j.t.line === t.line);
    if (now) root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(now.t.key)}"] .rc-open`)?.focus();
  }, [jobs]);

  // ── A ticket ──
  const book: TicketBook<Job> = {
    id: (j) => j.t.key,
    name: (j) => j.info.title || j.t.words,
    open: (j, e) => (e?.button === 1 ? A.openAtLine(j.t.path, j.t.line, 'beside') : onOpen(j, !!e && (e as MouseEvent).detail === 0)),
    menu: (j) => [
      ...(by === 'project' ? [] : [{ label: 'Move to', icon: 'forward' as const, disabled: !api.canEdit, submenu: columns.filter((c) => c.facts).map((c) => ({ label: c.label, checked: c.jobs.includes(j), run: () => move(held(j), c) })) }]),
      { label: picked.has(j.t.key) ? 'Take off the pile' : 'Choose', icon: 'check', hint: 'Ctrl+click', run: () => onPick(pickCards([...picked], j.t.key, { toggle: true })) },
      { separator: true },
      ...api.menu(j, { change: () => setEditing(j.t.key) }),
    ],
    done: (j) => api.ticked.get(j.t.key) ?? j.t.done,
    lead: (j) => {
      const done = api.ticked.get(j.t.key) ?? j.t.done;
      return <Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${j.info.title || j.t.words}`} disabled={!api.canEdit} onChange={(on) => api.tick(j.t, on)} />;
    },
    lift: (e, j) => carry(e, held(j)),
    held: () => carried()[0] ?? null,
  };
  /** What is said on a ticket: where it belongs and who has it, then what is set of its day, how pressing it is and its
   *  parts, each changed there. What its column or its row is named after is left out. */
  const more = (j: Job): ReactNode => {
    const n = talk.get(j.t.path);
    const p = pressingOf(j.t);
    const named = [by, lanesBy];
    const place = !named.includes('project') || projectOf(j) === NO_PROJECT;
    const who = j.who && !named.includes('person');
    const said = [...underWords(j, { waiting: waits(j), partOf: partOf(j), folded: false }), ...j.t.tags.slice(0, 3).map((tag) => <span key={tag}>#{tag}</span>), n && <span key="talk">{plural(n, 'comment')}</span>].filter(Boolean);
    const foot = [(j.t.done ? doneOn(j) : j.t.due) && <When key="when" job={j} api={api} done={doneOn(j)} />, p && by !== 'priority' && <Pressing key="pressing" job={j} api={api} />, j.t.parts && <PartsDone key="parts" job={j} />].filter(Boolean);
    return (
      <span className="tk-ticket" data-open={open === `${j.t.path}:${j.t.line}` || undefined}>
        {(place || who) && <span className="tk-ticket-where">{place && <Place job={j} />}{who && <Whose job={j} api={api} />}</span>}
        {said.length > 0 && <span className="d-facts">{said}</span>}
        {foot.length > 0 && <span className="tk-ticket-foot">{foot}</span>}
      </span>
    );
  };
  const press = (j: Job, e: MouseEvent): boolean => {
    const many = e.shiftKey || e.ctrlKey || e.metaKey || picked.size > 0;
    if (e.shiftKey) {
      const drawn = [...root.current!.querySelectorAll<HTMLElement>('.rc-ticket')].map((x) => x.dataset.id!);
      const [a, b] = [Math.max(0, drawn.indexOf(last.current)), drawn.indexOf(j.t.key)].sort((x, y) => x - y);
      onPick(pickCards([...picked], j.t.key, { range: drawn.slice(a, b + 1) }));
    } else if (many) onPick(pickCards([...picked], j.t.key, { toggle: true }));
    last.current = j.t.key;
    return many;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const j = byKey.get((e.target as HTMLElement).closest<HTMLElement>('.rc-ticket')?.dataset.id ?? '');
    if (!j) return;
    if (e.key === ' ' && (e.ctrlKey || e.metaKey)) return e.preventDefault(), onPick(pickCards([...picked], j.t.key, { toggle: true }));
    const did = jobKey(e, j, api, () => setEditing(j.t.key));
    if (did && did !== 'words') follow.current = j.t;
  };

  // ── Columns ──
  const keyOf = (c: Column) => `${by}:${c.key}`;
  const rename = async (c: Column) => {
    const typed = await prompt(`Call “${c.label}” something else`, { value: c.label, message: 'Only here, on the board. Empty puts its own name back.', ok: 'Rename' });
    if (typed !== null) set({ renames: { ...look.renames, [keyOf(c)]: typed.trim() } });
  };
  const most = async (c: Column) => {
    const typed = (await prompt(`The most tasks in ${c.label}`, { value: String(look.limits[keyOf(c)] || ''), placeholder: '5', message: 'The column says so when there are more. Empty for no limit.', ok: 'Keep' }))?.trim();
    if (typed === undefined) return;
    if (typed && !(Number(typed) >= 1)) return showError(new Error('A limit is a whole number of 1 or more.'));
    set({ limits: { ...look.limits, [keyOf(c)]: Math.floor(Number(typed)) } });
  };
  const columnMenu = (c: Column): MenuItem[] => [
    { label: 'Fold it', icon: 'chevronDown', run: () => set({ folded: toggled(look.folded, keyOf(c)) }) },
    { label: 'Rename it', icon: 'pencil', run: () => void rename(c) },
    { label: 'The most it takes', icon: 'task', hint: look.limits[keyOf(c)] ? String(look.limits[keyOf(c)]) : undefined, run: () => void most(c) },
    { label: 'Choose all of them', icon: 'check', disabled: !c.jobs.length, run: () => onPick([...new Set([...picked, ...c.jobs.map((j) => j.t.key)])]) },
  ];
  /** Tasks put before or after another in a column's own order. */
  const place = (c: Column, these: readonly Job[], beside: Job, after: boolean) => {
    const [all, moving] = [c.jobs.map(spotOf), these.map(spotOf)];
    const at = dropIndex(all, moving, spotOf(beside), after);
    set({ order: { ...look.order, [keyOf(c)]: all.filter((k) => !moving.includes(k)).toSpliced(at, 0, ...moving) } });
  };
  const add = async (titles: string[], c: Column, row?: string) => {
    const facts = { ...c.facts, ...(lanesBy === 'person' && row !== NO_ONE && { who: row }) };
    const project = c.note ?? (lanesBy === 'project' ? (jobs.find((j) => projectOf(j) === row)?.t.project ?? undefined) : undefined);
    const left = await addTasks(titles, { facts, project }, api.today, `added to ${c.label}`);
    api.reload();
    return left;
  };

  const lanesOf = (row?: string): Lane<Job>[] => {
    const who = lanesBy === 'person' ? row : undefined;
    const here = (list: readonly Job[]) => (row === undefined ? [...list] : list.filter((j) => (lanesBy === 'person' ? whoOf(j) : projectOf(j)) === row));
    return columns.map((c) => {
      const kept = here(c.older ?? []);
      const rows = [...here(c.jobs), ...(older ? kept : [])];
      const limit = look.limits[keyOf(c)];
      // The number above the board leaves these out of what is late.
      const old = by === 'when' && c.key === 'late' ? rows.filter((j) => taskPart(datedOf(j), api.today) === 'stale').length : 0;
      const takes = (j: Job) => moves(held(j), c, who);
      const go = (list: Job[]) => {
        follow.current = list[0].t;
        move(list, c, who);
      };
      return {
        key: c.key,
        label: c.label,
        rows,
        folded: look.folded.includes(keyOf(c)),
        fold: () => set({ folded: toggled(look.folded, keyOf(c)) }),
        menu: () => columnMenu(c),
        mark: by === 'status' || by === 'when' ? (MARK[c.key] ?? 'stone') : undefined,
        say: limit ? <span className={c.jobs.length > limit ? 'd-late' : undefined}>{c.jobs.length > limit ? `${c.jobs.length - limit} more than the ${limit} it takes` : `${c.jobs.length} of ${limit}`}</span> : old > 0 && `${old} from a while back`,
        take: (j) => ((n) => (n ? { words: n > 1 ? `Move ${n} tasks to ${c.label}` : `Move to ${c.label}`, run: () => go(held(j)) } : null))(takes(j).length),
        place: (j, beside, after) =>
          takes(j).length || (c.jobs.includes(j) && c.jobs.includes(beside))
            ? {
                words: `Put it ${after ? 'after' : 'before'} “${beside.info.title || beside.t.words}”`,
                run: () => (place(c, held(j), beside, after), go(held(j))),
              }
            : null,
        put: c.facts && by !== 'project' ? (j) => go(held(j)) : undefined,
        step: (j, up) => {
          const beside = rows[rows.indexOf(j) + up];
          if (beside) place(c, [j], beside, up > 0);
        },
        head: api.canEdit && c.facts && c.key !== 'done' && <Quick name={`A new task in ${c.label}${row ? `, ${row}` : ''}`} hint="New task" onAdd={(titles) => add(titles, c, row)} />,
        foot: !older && kept.length > 0 && <Btn kind="quiet" className="rc-lane-add" onClick={() => setOlder(true)}>{kept.length} more, done before that</Btn>,
      };
    });
  };
  const draw = (lanes: Lane<Job>[], name: string) => <Lanes book={book} name={name} lanes={lanes} picked={picked} onPress={press} more={more} writing={(j) => editing === j.t.key && <Words job={j} api={api} done={() => setEditing(null)} />} />;
  const none = (name: string) => Number(name === NO_ONE || name === NO_PROJECT);
  const names = lanesBy ? [...new Set(jobs.map(lanesBy === 'person' ? whoOf : projectOf))].sort((a, b) => none(a) - none(b) || a.localeCompare(b)) : [];
  // One with nothing in any column has no row.
  const rows = names.map((name) => ({ name, lanes: lanesOf(name) })).filter(({ lanes }) => lanes.some((l) => l.rows.length));

  return (
    <div ref={root} className="tk-board" onKeyDown={onKeyDown} onPointerDown={() => (follow.current = null)} onDoubleClick={(e) => ((j) => j && A.openAtLine(j.t.path, j.t.line))(byKey.get((e.target as HTMLElement).closest<HTMLElement>('.rc-ticket')?.dataset.id ?? ''))}>
      {rows.length
        ? rows.map(({ name, lanes }) => (
            <LaneRow key={name} book={book} name={name} count={lanes.reduce((n, l) => n + l.rows.length, 0)} folded={look.foldedLanes.includes(name)} onFold={() => set({ foldedLanes: toggled(look.foldedLanes, name) })} onDrop={lanesBy === 'person' ? (j) => move(held(j), null, name) : undefined}>
              {draw(lanes, name)}
            </LaneRow>
          ))
        : draw(lanesOf(), 'The board')}
    </div>
  );
}
