// The Board of tasks (3.1, 9 Dec 2026): the same tasks as the list, as columns, by status (To do, Doing, Done), by
// when (Late, Today, This week, Later, No date) or by project. Drag a card to another column, or use its ⋯ menu, and
// the change is written back into the task's own line: its box ("[ ]", "[/]", "[x]") or its day ("📅 2026-12-12").
// Project columns show where each task lives; a task moves project by moving its line, which the Board doesn't do.

import { setTaskDrag } from '../../lib/taskCards';
import { useMemo, useState } from 'react';
import { addDays, dueDayWords, weekOf } from '../../../../shared/hub';
import { boardStatus, type VaultTask } from '../../../../shared/tasks';
import type { PlanGroup, TaskInfo } from '../../components/plan/plan';
import { Icon } from '../../components/Icon';
import { openMenu } from '../../components/Menu';
import * as A from '../../state/actions';
import { showError, toast } from '../../state/store';

export type BoardBy = 'status' | 'when' | 'project';

interface Column {
  id: string;
  label: string;
  tone: string;
  items: { t: VaultTask; info: TaskInfo }[];
  /** Cards may be dropped here. */
  drop: boolean;
  hint?: string;
}

const DONE_SHOWN = 30;
/** Cards drawn per column at first (a big vault has thousands of open tasks): Show more draws the next lot. */
const PER_COLUMN = 40;

/** The day a "when" column means, for a dropped card ('' takes the day off; null: not a drop target). */
export function dayFor(column: string, today: string): string | null {
  if (column === 'today') return today;
  if (column === 'week') {
    const week = weekOf(today);
    // This week: Friday, or tomorrow when Friday has passed.
    return week[4] > today ? week[4] : addDays(today, 1);
  }
  if (column === 'later') return addDays(weekOf(today)[0], 7);
  if (column === 'none') return '';
  return null;
}

export function columnsFor(by: BoardBy, entries: { t: VaultTask; info: TaskInfo }[], today: string): Column[] {
  const open = entries.filter((x) => !x.t.done);
  if (by === 'status') {
    const done = entries.filter((x) => x.t.done).sort((a, b) => b.t.mtime - a.t.mtime);
    return [
      { id: 'todo', label: 'To do', tone: 'is-note', items: open.filter((x) => boardStatus(x.t) === 'todo'), drop: true },
      { id: 'doing', label: 'Doing', tone: 'is-meet', items: open.filter((x) => boardStatus(x.t) === 'doing'), drop: true, hint: 'Drag a task here to start it' },
      { id: 'done', label: 'Done', tone: 'is-ok', items: done.slice(0, DONE_SHOWN), drop: true, hint: done.length > DONE_SHOWN ? `The latest ${DONE_SHOWN} of ${done.length}` : undefined },
    ];
  }
  if (by === 'when') {
    const g = (ids: PlanGroup[]) => open.filter((x) => ids.includes(x.info.group));
    return [
      { id: 'late', label: 'Late', tone: 'is-late', items: g(['late', 'stale']), drop: false },
      { id: 'today', label: 'Today', tone: 'is-due', items: g(['today']), drop: true },
      { id: 'week', label: 'This week', tone: 'is-meet', items: g(['week']), drop: true, hint: `Dropped here: ${dueDayWords(dayFor('week', today)!, today).toLowerCase()}` },
      { id: 'later', label: 'Later', tone: 'is-wait', items: g(['later', 'earlier']), drop: true, hint: `Dropped here: ${dueDayWords(dayFor('later', today)!, today).toLowerCase()}` },
      { id: 'none', label: 'No date', tone: 'is-note', items: g(['none']), drop: true },
    ];
  }
  const by_ = new Map<string, Column>();
  for (const x of open) {
    const id = x.t.project ?? '';
    if (!by_.has(id)) by_.set(id, { id, label: x.t.projectName ?? 'No project', tone: id ? 'is-meet' : 'is-note', items: [], drop: false });
    by_.get(id)!.items.push(x);
  }
  return [...by_.values()].sort((a, b) => (a.id === '' ? 1 : b.id === '' ? -1 : b.items.length - a.items.length || a.label.localeCompare(b.label)));
}

const BY_WORDS: { id: BoardBy; label: string }[] = [
  { id: 'status', label: 'Status' },
  { id: 'when', label: 'When' },
  { id: 'project', label: 'Project' },
];

export function TaskBoard({ entries, today, canEdit, onChanged }: { entries: { t: VaultTask; info: TaskInfo }[]; today: string; canEdit: boolean; onChanged(): void }) {
  const [by, setBy] = useState<BoardBy>(() => {
    try {
      const kept = localStorage.getItem('nv-tasks-board-by');
      return kept === 'when' || kept === 'project' ? kept : 'status';
    } catch {
      return 'status';
    }
  });
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [more, setMore] = useState<Record<string, number>>({});
  const columns = useMemo(() => columnsFor(by, entries, today), [by, entries, today]);
  const choose = (next: BoardBy) => {
    setBy(next);
    try {
      localStorage.setItem('nv-tasks-board-by', next);
    } catch {
      // Remembered for this sitting only.
    }
  };

  /** A card moved to a column: its box or its day written back into its line. */
  const move = async (t: VaultTask, to: string) => {
    if (!canEdit) return;
    setBusy(t.key);
    try {
      if (by === 'status') {
        const from = boardStatus(t);
        if (from === to) return;
        if (from === 'done') await window.nv.tasks.tick(t.path, t.line, t.text, false);
        if (to === 'doing') await window.nv.tasks.mark(t.path, t.line, t.text, '/');
        else if (to === 'done') await window.nv.tasks.mark(t.path, t.line, t.text, 'x');
        else if (from === 'doing') await window.nv.tasks.mark(t.path, t.line, t.text, ' ');
        toast(to === 'done' ? 'Done.' : to === 'doing' ? 'Started: in Doing.' : 'Back in To do.');
      } else if (by === 'when') {
        const day = dayFor(to, today);
        if (day === null) return;
        if ((t.due ?? '') === day) return;
        await window.nv.tasks.setDue(t.path, t.line, t.text, day || null, day ? t.time : null);
        toast(day ? `Due ${dueDayWords(day, today).toLowerCase()}.` : 'Day taken off.');
      }
      onChanged();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  const menu = (el: HTMLElement, t: VaultTask, here: string) =>
    openMenu(el, [
      ...columns.filter((c) => c.drop && c.id !== here).map((c) => ({ label: `Move to ${c.label}`, icon: 'forward' as const, run: () => void move(t, c.id) })),
      { label: 'Open its note', icon: 'file' as const, run: () => A.openPath(t.path, { line: t.line }) },
    ]);

  const find = (key: string) => entries.find((x) => x.t.key === key)?.t;

  return (
    <div className="tb-board-wrap">
      <div className="tb-board-tools">
        <span className="seg" role="radiogroup" aria-label="Columns by">
          {BY_WORDS.map((b) => (
            <button key={b.id} role="radio" aria-checked={by === b.id} className={by === b.id ? 'on' : ''} onClick={() => choose(b.id)}>
              {b.label}
            </button>
          ))}
        </span>
        <span className="tb-board-hint">{by === 'project' ? 'Open tasks by project. Drag between status or when to change them.' : 'Drag a card to another column, or use its ⋯ menu. The change is written into the task’s line.'}</span>
      </div>
      <div className="tb-board" role="list" aria-label={`Tasks by ${by}`} style={{ ['--tb-cols' as string]: Math.max(columns.length, 1) }}>
        {columns.map((c) => (
          <section
            key={c.id || 'none'}
            role="listitem"
            aria-label={`${c.label}, ${c.items.length}`}
            className={`tb-col ${c.tone}${over === c.id && c.drop ? ' is-over' : ''}${dragging && !c.drop ? ' is-closed' : ''}`}
            onDragOver={(e) => {
              if (!c.drop || !dragging) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (over !== c.id) setOver(c.id);
            }}
            onDragLeave={(e) => {
              if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const t = find(e.dataTransfer.getData('text/x-nv-task') || dragging || '');
              setDragging(null);
              if (t && c.drop) void move(t, c.id);
            }}
          >
            <header className="tb-col-head">
              <span className="tb-col-dot" aria-hidden />
              <h3>{c.label}</h3>
              <span className="tb-col-n">{c.items.length}</span>
            </header>
            {c.hint && <p className="tb-col-hint">{c.hint}</p>}
            <ul className="tb-cards">
              {c.items.slice(0, more[c.id] ?? PER_COLUMN).map(({ t, info }) => (
                <li
                  key={t.key}
                  className={`tb-card${busy === t.key ? ' is-busy' : ''}${dragging === t.key ? ' is-dragging' : ''}${t.done ? ' is-done' : ''}`}
                  draggable
                  onDragStart={(e) => {
                    // Onto a canvas too (3.1 links3): a live task card there; between columns, a move as before.
                    setTaskDrag(e.dataTransfer, { path: t.path, line: t.line, text: t.text, words: info.title || t.words, done: t.done });
                    e.dataTransfer.setData('text/x-nv-task', t.key);
                    e.dataTransfer.effectAllowed = 'copyMove';
                    setDragging(t.key);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setOver(null);
                  }}
                >
                  <button className="tb-card-main" onClick={(e) => A.openPath(t.path, { line: t.line, where: e.ctrlKey || e.metaKey ? 'tab' : 'current' })} title={`Open ${t.title}`}>
                    <span className="tb-card-words">{info.title || t.words}</span>
                    <span className="tb-card-meta">
                      {/* 3.2: a task from a while back reads late like every other overdue card, never grey. */}
                      {t.due && !t.done && <span className={`tb-card-day ${info.group === 'late' || info.group === 'stale' ? 'is-late' : info.group === 'today' ? 'is-due' : ''}`}>{dueDayWords(t.due, today)}</span>}
                      {info.owner && <span className="tb-card-who">{info.owner}</span>}
                      <span className="tb-card-note">{by === 'project' ? t.title : t.projectName ?? t.title}</span>
                    </span>
                  </button>
                  {canEdit && by !== 'project' && (
                    <button className="icon-button small tb-card-more" aria-label={`Move “${info.title || t.words}”`} title="Move to…" onClick={(e) => menu(e.currentTarget, t, c.id)}>
                      <Icon name="more" size={13} />
                    </button>
                  )}
                </li>
              ))}
              {c.items.length > (more[c.id] ?? PER_COLUMN) && (
                <li className="tb-more">
                  <button className="btn quiet" onClick={() => setMore({ ...more, [c.id]: (more[c.id] ?? PER_COLUMN) + PER_COLUMN * 2 })}>
                    Show more ({c.items.length - (more[c.id] ?? PER_COLUMN)} left)
                  </button>
                </li>
              )}
              {!c.items.length && <li className="tb-empty">{c.drop ? 'Drop a task here' : 'Nothing here'}</li>}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
