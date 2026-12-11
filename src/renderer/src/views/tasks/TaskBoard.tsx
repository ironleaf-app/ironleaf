// The Board of tasks: columns by status, when, project, person or priority; swimlanes by person or project;
// column fold, rename and WIP limit warnings; quick add at the foot of every column with column facts filled in;
// rich cards with face avatars, due tone only when late/today, project, priority, tags, sub-task progress and
// comments; hover quick actions without layout shift; drag with lifted card, clear landing gap and edge auto-scroll;
// keyboard navigation and moves (Alt+Arrow); multi-select bulk actions; undo; done cards folding after a week;
// side detail panel with full inline editing; and per-person remembered view.

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { addDays, dueDayWords, isIsoDay, weekOf } from '../../../../shared/hub';
import { boardStatus, doneWords, setTaskPriority, setTaskWho, splitTaskRest, taskEditableRest, type Priority, type TaskFacets, type TaskFilter, type VaultTask } from '../../../../shared/tasks';
import { plural } from '../../../../shared/words';
import { prompt } from '../../components/Dialogs';
import { Icon } from '../../components/Icon';
import { RecordDetail } from '../../components/ListDetail';
import { openMenu, type MenuItem } from '../../components/Menu';
import { hashTint, initials } from '../../lib/projectLook';
import { setTaskDrag } from '../../lib/taskCards';
import type { PlanGroup, TaskInfo } from '../../components/plan/plan';
import * as A from '../../state/actions';
import { showError, toast } from '../../state/store';

export type BoardBy = 'status' | 'when' | 'project' | 'person' | 'priority';
export type BoardLaneBy = '' | 'person' | 'project';

export interface TaskBoardEntry {
  t: VaultTask;
  info: TaskInfo;
}

interface Column {
  id: string;
  label: string;
  tone: string;
  items: TaskBoardEntry[];
  olderDone?: TaskBoardEntry[];
  drop: boolean;
  projectPath?: string;
}

interface BoardPrefs {
  by: BoardBy;
  lanesBy: BoardLaneBy;
  folded: string[];
  renames: Record<string, string>;
  limits: Record<string, number>;
  foldedLanes: string[];
}

interface BoardUndoEntry {
  label: string;
  undo: () => Promise<void>;
}

const PREFS_KEY = 'nv-tasks-board-prefs-v2';
const PER_COLUMN = 35;
const WEEK_MS = 7 * 86_400_000;

const BY_OPTIONS: { id: BoardBy; label: string }[] = [
  { id: 'status', label: 'Status' },
  { id: 'when', label: 'When' },
  { id: 'project', label: 'Project' },
  { id: 'person', label: 'Person' },
  { id: 'priority', label: 'Priority' },
];

const LANE_OPTIONS: { id: BoardLaneBy; label: string }[] = [
  { id: '', label: 'No lanes' },
  { id: 'person', label: 'Lanes by person' },
  { id: 'project', label: 'Lanes by project' },
];

const PRIORITY_COLUMNS: { id: Priority | 'none'; label: string; tone: string }[] = [
  { id: 'highest', label: 'Urgent', tone: 'is-late' },
  { id: 'high', label: 'High', tone: 'is-due' },
  { id: 'medium', label: 'Medium', tone: 'is-meet' },
  { id: 'low', label: 'Low', tone: 'is-note' },
  { id: 'none', label: 'No priority', tone: 'is-note' },
];

const PRIORITY_LABEL: Record<Priority, string> = {
  highest: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  lowest: 'Low',
};

const PRIORITY_MARK: Record<Priority, string> = {
  highest: '🔺',
  high: '⏫',
  medium: '🔼',
  low: '🔽',
  lowest: '⏬',
};

function loadPrefs(): BoardPrefs {
  const fallback: BoardPrefs = { by: 'status', lanesBy: '', folded: [], renames: {}, limits: {}, foldedLanes: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<BoardPrefs> | null;
    if (!raw || typeof raw !== 'object') {
      const legacy = localStorage.getItem('nv-tasks-board-by');
      if (legacy === 'when' || legacy === 'project' || legacy === 'person' || legacy === 'priority') return { ...fallback, by: legacy };
      return fallback;
    }
    const by: BoardBy = BY_OPTIONS.some((o) => o.id === raw.by) ? (raw.by as BoardBy) : 'status';
    const lanesBy: BoardLaneBy = raw.lanesBy === 'person' || raw.lanesBy === 'project' ? raw.lanesBy : '';
    return {
      by,
      lanesBy,
      folded: Array.isArray(raw.folded) ? raw.folded.filter((x): x is string => typeof x === 'string') : [],
      renames: raw.renames && typeof raw.renames === 'object' ? raw.renames : {},
      limits: raw.limits && typeof raw.limits === 'object' ? raw.limits : {},
      foldedLanes: Array.isArray(raw.foldedLanes) ? raw.foldedLanes.filter((x): x is string => typeof x === 'string') : [],
    };
  } catch {
    return fallback;
  }
}

function savePrefs(p: BoardPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
    localStorage.setItem('nv-tasks-board-by', p.by);
  } catch {
    // Remembered for this sitting only.
  }
}

/** The day a "when" column means, for a dropped or added card ('' takes the day off; null: not a drop target). */
export function dayFor(column: string, today: string): string | null {
  if (column === 'today') return today;
  if (column === 'week') {
    const week = weekOf(today);
    return week[4] > today ? week[4] : addDays(today, 1);
  }
  if (column === 'later') return addDays(weekOf(today)[0], 7);
  if (column === 'none') return '';
  return null;
}

function isOlderThanWeek(mtime: number, todayIso: string): boolean {
  if (!mtime || !isIsoDay(todayIso)) return false;
  const [y, m, d] = todayIso.split('-').map(Number);
  const nowMs = new Date(y, m - 1, d, 23, 59, 59).getTime();
  return nowMs - mtime > WEEK_MS;
}

export function columnsFor(by: BoardBy, entries: TaskBoardEntry[], today: string): Column[] {
  const open = entries.filter((x) => !x.t.done);
  if (by === 'status') {
    const doneAll = entries.filter((x) => x.t.done).sort((a, b) => b.t.mtime - a.t.mtime);
    const recentDone = doneAll.filter((x) => !isOlderThanWeek(x.t.mtime, today));
    const olderDone = doneAll.filter((x) => isOlderThanWeek(x.t.mtime, today));
    return [
      { id: 'todo', label: 'To do', tone: 'is-note', items: open.filter((x) => boardStatus(x.t) === 'todo'), drop: true },
      { id: 'doing', label: 'Doing', tone: 'is-meet', items: open.filter((x) => boardStatus(x.t) === 'doing'), drop: true },
      { id: 'done', label: 'Done', tone: 'is-ok', items: recentDone, olderDone, drop: true },
    ];
  }
  if (by === 'when') {
    const g = (ids: PlanGroup[]) => open.filter((x) => ids.includes(x.info.group));
    return [
      { id: 'late', label: 'Late', tone: 'is-late', items: g(['late', 'stale']), drop: false },
      { id: 'today', label: 'Today', tone: 'is-due', items: g(['today']), drop: true },
      { id: 'week', label: 'This week', tone: 'is-meet', items: g(['week']), drop: true },
      { id: 'later', label: 'Later', tone: 'is-wait', items: g(['later', 'earlier']), drop: true },
      { id: 'none', label: 'No date', tone: 'is-note', items: g(['none']), drop: true },
    ];
  }
  if (by === 'person') {
    const map = new Map<string, Column>();
    for (const x of open) {
      const name = x.info.owner?.trim() || '';
      const id = name ? name.toLowerCase() : '__unassigned__';
      if (!map.has(id)) map.set(id, { id, label: name || 'Unassigned', tone: name ? 'is-meet' : 'is-note', items: [], drop: true });
      map.get(id)!.items.push(x);
    }
    if (!map.has('__unassigned__')) map.set('__unassigned__', { id: '__unassigned__', label: 'Unassigned', tone: 'is-note', items: [], drop: true });
    return [...map.values()].sort((a, b) => (a.id === '__unassigned__' ? 1 : b.id === '__unassigned__' ? -1 : b.items.length - a.items.length || a.label.localeCompare(b.label)));
  }
  if (by === 'priority') {
    return PRIORITY_COLUMNS.map((pc) => ({
      id: pc.id,
      label: pc.label,
      tone: pc.tone,
      drop: true,
      items: open.filter((x) => {
        const p = x.t.priority;
        if (pc.id === 'none') return !p;
        if (pc.id === 'low') return p === 'low' || p === 'lowest';
        return p === pc.id;
      }),
    }));
  }
  const byProj = new Map<string, Column>();
  for (const x of open) {
    const id = x.t.project ?? '';
    if (!byProj.has(id)) byProj.set(id, { id, label: x.t.projectName ?? 'No project', tone: id ? 'is-ok' : 'is-note', items: [], drop: false, projectPath: x.t.project ?? undefined });
    byProj.get(id)!.items.push(x);
  }
  return [...byProj.values()].sort((a, b) => (a.id === '' ? 1 : b.id === '' ? -1 : b.items.length - a.items.length || a.label.localeCompare(b.label)));
}

/** Lane key for a task entry. */
function laneOfEntry(x: TaskBoardEntry, laneBy: BoardLaneBy): string {
  if (laneBy === 'person') return x.info.owner?.trim() || 'Unassigned';
  if (laneBy === 'project') return x.t.projectName?.trim() || 'No project';
  return '';
}

function stripBox(line: string): string {
  return line.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+/, '');
}

/** Face avatar(s) for task owner(s) — never raw @Name text. */
function CardFaces({ owners }: { owners: string[] }) {
  if (!owners.length) return null;
  return (
    <span className="tb-faces" aria-label={`Assigned to ${owners.join(', ')}`}>
      {owners.slice(0, 3).map((name) => (
        <span key={name} className={`tb-face ${hashTint(name)}`} title={name} aria-hidden="true">
          {initials(name)}
        </span>
      ))}
      {owners.length > 3 && <span className="tb-face tb-face-more" title={owners.slice(3).join(', ')}>+{owners.length - 3}</span>}
    </span>
  );
}

/** Side detail panel for inspecting and editing a task right beside the board. */
function TaskDetailPane({
  entry,
  today,
  canEdit,
  peopleNames,
  onClose,
  onTick,
  onMoveStatus,
  onSetDue,
  onSetOwner,
  onSetPriority,
  onEditTitle,
}: {
  entry: TaskBoardEntry;
  today: string;
  canEdit: boolean;
  peopleNames: string[];
  onClose(): void;
  onTick(t: VaultTask, done: boolean): Promise<void>;
  onMoveStatus(t: VaultTask, status: 'todo' | 'doing' | 'done'): Promise<void>;
  onSetDue(t: VaultTask, iso: string | null): Promise<void>;
  onSetOwner(t: VaultTask, owner: string): Promise<void>;
  onSetPriority(t: VaultTask, p: Priority | null): Promise<void>;
  onEditTitle(t: VaultTask, nextTitle: string): Promise<void>;
}) {
  const { t, info } = entry;
  const [titleDraft, setTitleDraft] = useState(info.title || t.words);
  const [ownerDraft, setOwnerDraft] = useState(info.owner ?? '');
  const status = boardStatus(t);
  const priorityVal: string = t.priority === 'lowest' ? 'low' : t.priority ?? '';

  useEffect(() => {
    setTitleDraft(info.title || t.words);
    setOwnerDraft(info.owner ?? '');
  }, [t.key, info.title, info.owner, t.words]);

  const commitTitle = () => {
    const clean = titleDraft.trim();
    if (!clean || clean === (info.title || t.words)) return;
    void onEditTitle(t, clean);
  };

  const commitOwner = () => {
    const clean = ownerDraft.trim();
    if (clean === (info.owner ?? '')) return;
    void onSetOwner(t, clean);
  };

  return (
    <aside className="tb-detail" aria-label="Task details">
      <header className="tb-detail-head">
        <button
          type="button"
          className={`check${t.done ? ' done' : ''}`}
          role="checkbox"
          aria-checked={t.done}
          aria-label={t.done ? 'Mark not done' : 'Mark done'}
          disabled={!canEdit}
          onClick={() => void onTick(t, !t.done)}
        >
          {t.done ? <Icon name="check" size={12} /> : null}
        </button>
        <input
          type="text"
          className="tb-detail-title"
          aria-label="Task title"
          value={titleDraft}
          disabled={!canEdit}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
        <button type="button" className="icon-button small" aria-label="Open note at task" title="Open note" onClick={() => A.openAtLine(t.path, t.line)}>
          <Icon name="external" size={14} />
        </button>
        <button type="button" className="icon-button small" aria-label="Close task panel" title="Close (Esc)" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </header>

      <div className="tb-detail-fields">
        <label className="tb-detail-row">
          <span>Status</span>
          <select
            className="select"
            aria-label="Status"
            disabled={!canEdit}
            value={status}
            onChange={(e) => void onMoveStatus(t, e.target.value as 'todo' | 'doing' | 'done')}
          >
            <option value="todo">To do</option>
            <option value="doing">Doing</option>
            <option value="done">Done</option>
          </select>
        </label>

        <label className="tb-detail-row">
          <span>Due date</span>
          <div className="tb-detail-due-ctl">
            <input
              type="date"
              className="input"
              aria-label="Due date"
              title={t.due ? dueDayWords(t.due, today) : 'No due date'}
              disabled={!canEdit || t.reminder}
              value={t.due ?? ''}
              onChange={(e) => void onSetDue(t, e.target.value || null)}
            />
            {!t.reminder && canEdit && t.due !== today && (
              <button type="button" className="btn quiet small" title={`Set due today (${dueDayWords(today, today)})`} onClick={() => void onSetDue(t, today)}>
                Today
              </button>
            )}
            {t.due && !t.reminder && canEdit && (
              <button type="button" className="icon-button small" aria-label="Clear due date" title="Clear due date" onClick={() => void onSetDue(t, null)}>
                <Icon name="close" size={12} />
              </button>
            )}
          </div>
        </label>

        <label className="tb-detail-row">
          <span>Person</span>
          <input
            type="text"
            className="input"
            list="tb-people-list"
            placeholder="Unassigned"
            aria-label="Assigned person"
            disabled={!canEdit}
            value={ownerDraft}
            onChange={(e) => setOwnerDraft(e.target.value)}
            onBlur={commitOwner}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
          />
          <datalist id="tb-people-list">
            {peopleNames.map((n) => <option key={n} value={n} />)}
          </datalist>
        </label>

        <label className="tb-detail-row">
          <span>Priority</span>
          <select
            className="select"
            aria-label="Priority"
            disabled={!canEdit}
            value={priorityVal}
            onChange={(e) => void onSetPriority(t, (e.target.value || null) as Priority | null)}
          >
            <option value="">None</option>
            <option value="highest">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>

        {t.projectName && (
          <div className="tb-detail-row">
            <span>Project</span>
            <button type="button" className="text-button tb-detail-link" onClick={() => t.project && A.openPath(t.project)}>
              {t.projectName}
            </button>
          </div>
        )}

        {t.allTags.length > 0 && (
          <div className="tb-detail-row">
            <span>Tags</span>
            <span className="tb-detail-tags">
              {t.allTags.map((tag) => <span key={tag} className="tb-card-tag">#{tag}</span>)}
            </span>
          </div>
        )}
      </div>

      <div className="tb-detail-record">
        <RecordDetail refTo={{ type: t.project === t.path ? 'project' : 'note', path: t.path }} />
      </div>
    </aside>
  );
}

export interface TaskBoardToolbarProps {
  ownership: 'mine' | 'everyone' | 'others';
  onOwnership(next: 'mine' | 'everyone'): void;
  layout: 'list' | 'board';
  onLayout(next: 'list' | 'board'): void;
  filter: TaskFilter;
  facets: TaskFacets;
  whenGroup: PlanGroup | 'any';
  onFilter(patch: Partial<TaskFilter>): void;
  onWhenGroup(next: PlanGroup | 'any'): void;
  onResetFilters(): void;
  findRef: React.RefObject<HTMLInputElement | null>;
}

export function TaskBoard({
  entries,
  today,
  canEdit,
  onChanged,
  toolbar,
}: {
  entries: TaskBoardEntry[];
  today: string;
  canEdit: boolean;
  onChanged(): void;
  toolbar?: TaskBoardToolbarProps;
}) {
  const [prefs, setPrefs] = useState<BoardPrefs>(() => loadPrefs());
  const updatePrefs = useCallback((fn: (prev: BoardPrefs) => BoardPrefs) => {
    setPrefs((prev) => {
      const next = fn(prev);
      savePrefs(next);
      return next;
    });
  }, []);

  const by = prefs.by;
  const lanesBy = prefs.lanesBy;
  const [dragging, setDragging] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<string | null>(null);
  const [dropSpot, setDropSpot] = useState<{ colKey: string; cardKey: string; after: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [more, setMore] = useState<Record<string, number>>({});
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [quickDraft, setQuickDraft] = useState<Record<string, string>>({});
  const [quickOpen, setQuickOpen] = useState<Record<string, boolean>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [undoStack, setUndoStack] = useState<BoardUndoEntry[]>([]);
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [orderOverrides, setOrderOverrides] = useState<Record<string, string[]>>({});
  const anchorRef = useRef<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const columns = useMemo(() => columnsFor(by, entries, today), [by, entries, today]);

  const peopleNames = useMemo(() => {
    const names = new Set<string>();
    for (const x of entries) {
      if (x.info.owner) names.add(x.info.owner);
      for (const o of x.info.owners) names.add(o);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const entryByKey = useMemo(() => new Map(entries.map((x) => [x.t.key, x])), [entries]);

  // Prune selection when items filter out.
  useEffect(() => {
    setSelected((prev) => {
      const kept = prev.filter((k) => entryByKey.has(k));
      return kept.length === prev.length ? prev : kept;
    });
  }, [entryByKey]);

  // Quietly read comment counts for unique note paths shown on the board.
  const uniquePathsKey = useMemo(() => [...new Set(entries.slice(0, 120).map((e) => e.t.path))].sort().join('\n'), [entries]);
  useEffect(() => {
    const paths = uniquePathsKey.split('\n').filter((p) => p && commentCounts[p] === undefined);
    if (!paths.length) return;
    let alive = true;
    void (async () => {
      for (const p of paths) {
        try {
          const data = await window.nv.comments.read(p);
          if (!alive) return;
          const n = data?.threads?.length ?? 0;
          setCommentCounts((m) => (m[p] === n ? m : { ...m, [p]: n }));
        } catch {
          if (alive) setCommentCounts((m) => ({ ...m, [p]: 0 }));
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uniquePathsKey]);

  const pushUndo = useCallback((entry: BoardUndoEntry) => {
    setUndoStack((s) => [...s, entry].slice(-20));
  }, []);

  const runUndo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((s) => s.slice(0, -1));
    try {
      await last.undo();
      onChanged();
      toast(`Undid: ${last.label}.`);
    } catch (err) {
      showError(err);
    }
  }, [undoStack, onChanged]);

  // Ctrl+Z undo and Escape to clear detail/selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.matches?.('input, textarea, select') || target.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && undoStack.length > 0) {
        e.preventDefault();
        void runUndo();
      } else if (e.key === 'Escape') {
        if (pickedKey) setPickedKey(null);
        else if (selected.length) setSelected([]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undoStack, runUndo, pickedKey, selected.length]);

  // ── Task mutation helpers (all write straight to disk with Undo) ──

  const mutateStatus = async (t: VaultTask, to: 'todo' | 'doing' | 'done', silent = false) => {
    const from = boardStatus(t);
    if (from === to) return;
    const prevMark = from === 'done' ? 'x' : from === 'doing' ? '/' : ' ';
    const nextMark = to === 'done' ? 'x' : to === 'doing' ? '/' : ' ';
    if (from === 'done') await window.nv.tasks.tick(t.path, t.line, t.text, false);
    const r = await window.nv.tasks.mark(t.path, t.line, t.text, nextMark);
    const updatedText = r?.line ? stripBox(r.line) : t.text;
    const undoFn = async () => {
      if (to === 'done') await window.nv.tasks.tick(t.path, t.line, updatedText, false);
      await window.nv.tasks.mark(t.path, t.line, updatedText, prevMark);
    };
    const label = to === 'done' ? `Mark done` : to === 'doing' ? `Move to Doing` : `Move to To do`;
    if (!silent) {
      pushUndo({ label, undo: undoFn });
      toast(to === 'done' ? `Done: “${doneWords(t.words)}”.` : to === 'doing' ? 'Started: in Doing.' : 'Back in To do.', {
        label: 'Undo',
        run: () => void undoFn().then(onChanged, showError),
      });
    }
    return undoFn;
  };

  const mutateTick = async (t: VaultTask, done: boolean) => {
    if (!canEdit) return;
    setBusy(t.key);
    try {
      const r = await window.nv.tasks.tick(t.path, t.line, t.text, done);
      const updatedText = r?.line ? stripBox(r.line) : t.text;
      const undoFn = async () => {
        await window.nv.tasks.tick(t.path, t.line, updatedText, !done);
      };
      pushUndo({ label: done ? 'Tick task done' : 'Reopen task', undo: undoFn });
      toast(done ? doneWords(t.words) : `Reopened “${doneWords(t.words)}”.`, {
        label: 'Undo',
        run: () => void undoFn().then(onChanged, showError),
      });
      onChanged();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  const mutateDue = async (t: VaultTask, iso: string | null, silent = false) => {
    if (t.reminder) {
      if (!silent) toast('A reminder keeps its time.');
      return;
    }
    const prevDue = t.due ?? null;
    const prevTime = t.time ?? null;
    if (prevDue === iso) return;
    await window.nv.tasks.setDue(t.path, t.line, t.text, iso, iso ? t.time : null);
    const undoFn = async () => {
      const fresh = (await window.nv.tasks.view()).tasks.find((x) => x.path === t.path && x.line === t.line) ?? t;
      await window.nv.tasks.setDue(fresh.path, fresh.line, fresh.text, prevDue, prevTime);
    };
    if (!silent) {
      pushUndo({ label: iso ? `Due ${dueDayWords(iso, today)}` : 'Clear due date', undo: undoFn });
      toast(iso ? `Due ${dueDayWords(iso, today).toLowerCase()}.` : 'Due day taken off.', {
        label: 'Undo',
        run: () => void undoFn().then(onChanged, showError),
      });
      onChanged();
    }
    return undoFn;
  };

  const mutateOwner = async (t: VaultTask, nextOwner: string, silent = false) => {
    const oldRest = taskEditableRest(`- [ ] ${t.text}`);
    if (oldRest === null) return;
    const nextLine = setTaskWho(`- [ ] ${t.text}`, nextOwner.trim());
    const nextRest = taskEditableRest(nextLine);
    if (nextRest === null || nextRest === oldRest) return;
    const r = await window.nv.tasks.edit(t.path, t.line, t.text, nextRest);
    const updatedText = r?.line ? stripBox(r.line) : t.text;
    const undoFn = async () => {
      await window.nv.tasks.edit(t.path, t.line, updatedText, oldRest);
    };
    if (!silent) {
      pushUndo({ label: nextOwner.trim() ? `Assign to ${nextOwner.trim()}` : 'Clear owner', undo: undoFn });
      toast(nextOwner.trim() ? `Assigned to ${nextOwner.trim()}.` : 'Owner taken off.', {
        label: 'Undo',
        run: () => void undoFn().then(onChanged, showError),
      });
      onChanged();
    }
    return undoFn;
  };

  const mutatePriority = async (t: VaultTask, nextPriority: Priority | null, silent = false) => {
    const oldRest = taskEditableRest(`- [ ] ${t.text}`);
    if (oldRest === null) return;
    const nextLine = setTaskPriority(`- [ ] ${t.text}`, nextPriority);
    const nextRest = taskEditableRest(nextLine);
    if (nextRest === null || nextRest === oldRest) return;
    const r = await window.nv.tasks.edit(t.path, t.line, t.text, nextRest);
    const updatedText = r?.line ? stripBox(r.line) : t.text;
    const undoFn = async () => {
      await window.nv.tasks.edit(t.path, t.line, updatedText, oldRest);
    };
    if (!silent) {
      pushUndo({ label: nextPriority ? `Set priority ${PRIORITY_LABEL[nextPriority]}` : 'Clear priority', undo: undoFn });
      toast(nextPriority ? `Priority set to ${PRIORITY_LABEL[nextPriority].toLowerCase()}.` : 'Priority cleared.', {
        label: 'Undo',
        run: () => void undoFn().then(onChanged, showError),
      });
      onChanged();
    }
    return undoFn;
  };

  const mutateTitle = async (t: VaultTask, nextTitle: string) => {
    const oldRest = taskEditableRest(`- [ ] ${t.text}`);
    if (oldRest === null) return;
    const { tail } = splitTaskRest(oldRest);
    const nextRest = `${nextTitle.trim()}${tail}`;
    if (nextRest === oldRest) return;
    const r = await window.nv.tasks.edit(t.path, t.line, t.text, nextRest);
    const updatedText = r?.line ? stripBox(r.line) : t.text;
    const undoFn = async () => {
      await window.nv.tasks.edit(t.path, t.line, updatedText, oldRest);
    };
    pushUndo({ label: 'Rename task', undo: undoFn });
    toast('Task updated.', { label: 'Undo', run: () => void undoFn().then(onChanged, showError) });
    onChanged();
  };

  /** Move one or more tasks to a target column (and optional lane). */
  const moveTasks = async (tasks: VaultTask[], toColId: string, toLane?: string | null) => {
    if (!canEdit || !tasks.length) return;
    setBusy(tasks[0].key);
    const undos: (() => Promise<void>)[] = [];
    const targetCol = columns.find((c) => c.id === toColId);
    try {
      for (const t of tasks) {
        if (by === 'status' && (toColId === 'todo' || toColId === 'doing' || toColId === 'done')) {
          const u = await mutateStatus(t, toColId, tasks.length > 1);
          if (u) undos.push(u);
        } else if (by === 'when') {
          const day = dayFor(toColId, today);
          if (day !== null) {
            const u = await mutateDue(t, day || null, tasks.length > 1);
            if (u) undos.push(u);
          }
        } else if (by === 'person') {
          const name = toColId === '__unassigned__' ? '' : (targetCol?.label ?? '');
          const u = await mutateOwner(t, name, tasks.length > 1);
          if (u) undos.push(u);
        } else if (by === 'priority') {
          const p = toColId === 'none' ? null : (toColId as Priority);
          const u = await mutatePriority(t, p, tasks.length > 1);
          if (u) undos.push(u);
        }
        if (lanesBy === 'person' && toLane !== undefined && toLane !== null) {
          const u = await mutateOwner(t, toLane === 'Unassigned' ? '' : toLane, true);
          if (u) undos.push(u);
        }
      }
      if (tasks.length > 1 && undos.length > 0) {
        const undoAll = async () => {
          for (const u of undos.toReversed()) await u();
        };
        pushUndo({ label: `Move ${plural(tasks.length, 'task')}`, undo: undoAll });
        toast(`Moved ${plural(tasks.length, 'task')} to ${targetCol?.label ?? toColId}.`, {
          label: 'Undo',
          run: () => void undoAll().then(onChanged, showError),
        });
      }
      if (tasks.length > 1) setSelected([]);
      onChanged();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  /** Add a card at the foot of any column with the column (and lane) facts filled in automatically. */
  const submitQuickAdd = async (col: Column, laneName: string | null) => {
    const key = `${laneName ?? ''}\n${col.id}`;
    const raw = (quickDraft[key] ?? '').replace(/[\r\n]+/g, ' ').trim();
    if (!raw || !canEdit) return;
    let prefix = '- [ ] ';
    let suffix = '';
    let targetNote: string | null = null;

    if (by === 'status') {
      if (col.id === 'doing') prefix = '- [/] ';
      else if (col.id === 'done') prefix = '- [x] ';
    } else if (by === 'when') {
      const d = dayFor(col.id, today);
      if (d) suffix += ` 📅 ${d}`;
    } else if (by === 'project') {
      if (col.projectPath) targetNote = col.projectPath;
    } else if (by === 'person') {
      if (col.id !== '__unassigned__') suffix += ` @${col.label}`;
    } else if (by === 'priority') {
      if (col.id !== 'none' && col.id in PRIORITY_MARK) suffix += ` ${PRIORITY_MARK[col.id as Priority]}`;
    }

    if (lanesBy === 'person' && laneName && laneName !== 'Unassigned' && by !== 'person') {
      suffix += ` @${laneName}`;
    } else if (lanesBy === 'project' && laneName && laneName !== 'No project' && by !== 'project') {
      const match = entries.find((e) => e.t.projectName === laneName && e.t.project);
      if (match?.t.project) targetNote = match.t.project;
    }

    try {
      await window.nv.waveB.addTask(`${prefix}${raw}${suffix}`, targetNote);
      setQuickDraft((q) => ({ ...q, [key]: '' }));
      toast(`Added “${raw}” to ${colLabel(col)}.`);
      onChanged();
    } catch (err) {
      showError(err);
    }
  };

  // ── Column helpers: custom rename, WIP limit, fold ──

  const colPrefKey = (colId: string) => `${by}:${colId}`;
  const colLabel = (c: Column) => prefs.renames[colPrefKey(c.id)] || c.label;
  const colLimit = (c: Column) => prefs.limits[colPrefKey(c.id)];
  const isFolded = (colId: string) => prefs.folded.includes(colPrefKey(colId));

  const toggleFold = (colId: string) => {
    const k = colPrefKey(colId);
    updatePrefs((p) => ({
      ...p,
      folded: p.folded.includes(k) ? p.folded.filter((x) => x !== k) : [...p.folded, k],
    }));
  };

  const renameCol = async (c: Column) => {
    const current = colLabel(c);
    const next = await prompt(`Rename “${current}”`, { value: current, message: 'Empty restores the default name.', ok: 'Save name' });
    if (next === null || next === undefined) return;
    const clean = next.trim();
    const k = colPrefKey(c.id);
    updatePrefs((p) => {
      const renames = { ...p.renames };
      if (!clean || clean === c.label) delete renames[k];
      else renames[k] = clean;
      return { ...p, renames };
    });
  };

  const setColLimit = async (c: Column) => {
    const cur = colLimit(c);
    const raw = await prompt(`Card limit for “${colLabel(c)}”`, { value: cur ? String(cur) : '', placeholder: 'For example: 5', message: 'Warns when the column holds more cards than this. Leave empty for no limit.', ok: 'Set limit' });
    if (raw === null || raw === undefined) return;
    const trimmed = raw.trim();
    const k = colPrefKey(c.id);
    if (!trimmed) {
      updatePrefs((p) => {
        const limits = { ...p.limits };
        delete limits[k];
        return { ...p, limits };
      });
      return;
    }
    const n = Number(trimmed);
    if (!Number.isInteger(n) || n < 1) {
      showError(new Error('Enter a whole number of 1 or more.'));
      return;
    }
    updatePrefs((p) => ({ ...p, limits: { ...p.limits, [k]: n } }));
  };

  const openColumnMenu = (el: HTMLElement, c: Column) => {
    const lim = colLimit(c);
    const folded = isFolded(c.id);
    const items: MenuItem[] = [
      { label: folded ? 'Unfold column' : 'Fold column', icon: folded ? 'expand' : 'collapse', run: () => toggleFold(c.id) },
      { label: 'Rename column…', icon: 'edit', run: () => void renameCol(c) },
      { label: lim ? `Limit: ${lim} (change or clear)…` : 'Set card limit…', icon: 'task', run: () => void setColLimit(c) },
      { separator: true },
      ...(canEdit ? [{ label: `Add task to ${colLabel(c)}`, icon: 'plus' as const, run: () => setQuickOpen((o) => ({ ...o, [`\n${c.id}`]: true })) }] : []),
      ...(c.items.length > 0 ? [{ label: `Select all ${c.items.length} in column`, icon: 'check' as const, run: () => setSelected((s) => [...new Set([...s, ...c.items.map((x) => x.t.key)])]) }] : []),
    ];
    openMenu(el, items);
  };

  const openCardMenu = (el: HTMLElement, entry: TaskBoardEntry, hereColId: string) => {
    const { t } = entry;
    const monday = addDays(weekOf(today)[0], 7);
    const isSel = selected.includes(t.key);
    const moveTargets = columns.filter((c) => c.drop && c.id !== hereColId);
    const items: MenuItem[] = [
      { label: 'Inspect beside board', icon: 'eye', run: () => setPickedKey(t.key) },
      { label: `Open “${t.title}”`, icon: 'external', run: () => A.openAtLine(t.path, t.line) },
      { separator: true },
      ...(canEdit && moveTargets.length > 0
        ? [
            { heading: 'Move to' } as MenuItem,
            ...moveTargets.map((c) => ({ label: colLabel(c), icon: 'forward' as const, run: () => void moveTasks([t], c.id) })),
            { separator: true } as MenuItem,
          ]
        : []),
      ...(canEdit && !t.reminder
        ? [
            { heading: 'Due date' } as MenuItem,
            { label: 'Today', icon: 'sun' as const, run: () => void mutateDue(t, today) },
            { label: 'Tomorrow', icon: 'calendar' as const, run: () => void mutateDue(t, addDays(today, 1)) },
            { label: `Next Monday (${dueDayWords(monday, today)})`, icon: 'calendar' as const, run: () => void mutateDue(t, monday) },
            ...(t.due ? [{ label: 'Clear due date', icon: 'close' as const, run: () => void mutateDue(t, null) }] : []),
            { separator: true } as MenuItem,
          ]
        : []),
      { label: isSel ? 'Unselect card' : 'Select card (Ctrl+click for several)', icon: 'check', run: () => toggleSelect(t.key) },
    ];
    openMenu(el, items);
  };

  // ── Multi-select & keyboard helpers ──

  const toggleSelect = (key: string) => {
    setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));
    anchorRef.current = key;
  };

  const flatCardKeys = useMemo(() => columns.flatMap((c) => c.items.map((x) => x.t.key)), [columns]);

  const selectRange = (key: string) => {
    const anchor = anchorRef.current && flatCardKeys.includes(anchorRef.current) ? anchorRef.current : key;
    const [a, b] = [flatCardKeys.indexOf(anchor), flatCardKeys.indexOf(key)].sort((x, y) => x - y);
    if (a < 0 || b < 0) return toggleSelect(key);
    const slice = flatCardKeys.slice(a, b + 1);
    setSelected((s) => [...new Set([...s, ...slice])]);
    anchorRef.current = key;
  };

  const handleCardKeyDown = (e: ReactKeyboardEvent<HTMLElement>, entry: TaskBoardEntry, colId: string) => {
    if ((e.target as HTMLElement)?.closest('input, select, textarea')) return;
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const droppable = columns.filter((c) => c.drop && !isFolded(c.id));
      const idx = droppable.findIndex((c) => c.id === colId);
      const next = droppable[idx + (e.key === 'ArrowLeft' ? -1 : 1)];
      if (next && canEdit) void moveTasks([entry.t], next.id);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const colEl = (e.currentTarget as HTMLElement).closest('.tb-cards');
      const cards = [...(colEl?.querySelectorAll<HTMLElement>('.tb-card') ?? [])];
      const at = cards.indexOf(e.currentTarget as HTMLElement);
      cards[Math.max(0, Math.min(cards.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const colEls = [...(boardRef.current?.querySelectorAll<HTMLElement>('.tb-col:not(.is-folded)') ?? [])];
      const here = (e.currentTarget as HTMLElement).closest('.tb-col') as HTMLElement | null;
      const at = here ? colEls.indexOf(here) : -1;
      const nextCol = colEls[at + (e.key === 'ArrowRight' ? 1 : -1)];
      nextCol?.querySelector<HTMLElement>('.tb-card')?.focus();
      return;
    }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) A.openAtLine(entry.t.path, entry.t.line, 'tab');
      else setPickedKey((cur) => (cur === entry.t.key ? null : entry.t.key));
      return;
    }
    if (e.key === 'x' && !e.ctrlKey && !e.metaKey && !e.altKey && canEdit) {
      e.preventDefault();
      void mutateTick(entry.t, !entry.t.done);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === ' ') {
      e.preventDefault();
      toggleSelect(entry.t.key);
    }
  };

  // Edge auto-scrolling inside a column while dragging a card near its top or bottom.
  const autoScrollColumn = (e: DragEvent<HTMLElement>) => {
    const list = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('.tb-cards') ?? (e.currentTarget as HTMLElement);
    if (!list || list.scrollHeight <= list.clientHeight) return;
    const rect = list.getBoundingClientRect();
    const edge = 48;
    if (e.clientY - rect.top < edge) list.scrollTop -= 12;
    else if (rect.bottom - e.clientY < edge) list.scrollTop += 12;
  };

  // Apply local in-column ordering overrides.
  const orderedItems = (colKey: string, items: TaskBoardEntry[]): TaskBoardEntry[] => {
    const order = orderOverrides[colKey];
    if (!order?.length) return items;
    const pos = new Map(order.map((k, i) => [k, i]));
    return items.toSorted((a, b) => (pos.get(a.t.key) ?? 99999) - (pos.get(b.t.key) ?? 99999));
  };

  const reorderInColumn = (colKey: string, items: TaskBoardEntry[], movingKey: string, targetKey: string, after: boolean) => {
    const keys = items.map((x) => x.t.key).filter((k) => k !== movingKey);
    const idx = keys.indexOf(targetKey);
    if (idx < 0) keys.push(movingKey);
    else keys.splice(after ? idx + 1 : idx, 0, movingKey);
    setOrderOverrides((prev) => ({ ...prev, [colKey]: keys }));
  };

  const selectedEntries = useMemo(() => selected.map((k) => entryByKey.get(k)).filter((x): x is TaskBoardEntry => !!x), [selected, entryByKey]);
  const pickedEntry = pickedKey ? entryByKey.get(pickedKey) ?? null : null;

  // Swimlanes when enabled.
  const lanes = useMemo(() => {
    if (!lanesBy) return null;
    const names = new Set<string>();
    for (const x of entries) names.add(laneOfEntry(x, lanesBy));
    return [...names].sort((a, b) => {
      if (a === 'Unassigned' || a === 'No project') return 1;
      if (b === 'Unassigned' || b === 'No project') return -1;
      return a.localeCompare(b);
    });
  }, [entries, lanesBy]);

  const toggleLaneFold = (lane: string) => {
    updatePrefs((p) => ({
      ...p,
      foldedLanes: p.foldedLanes.includes(lane) ? p.foldedLanes.filter((x) => x !== lane) : [...p.foldedLanes, lane],
    }));
  };

  // Render a single rich task card.
  const renderCard = (entry: TaskBoardEntry, col: Column, colKey: string, listItems: TaskBoardEntry[]) => {
    const { t, info } = entry;
    const isSel = selected.includes(t.key);
    const isPicked = pickedKey === t.key;
    const isDrag = dragging === t.key;
    const isLate = !t.done && (info.group === 'late' || info.group === 'stale');
    const isToday = !t.done && info.group === 'today';
    const showDropBefore = dropSpot?.colKey === colKey && dropSpot.cardKey === t.key && !dropSpot.after && dragging !== t.key;
    const showDropAfter = dropSpot?.colKey === colKey && dropSpot.cardKey === t.key && dropSpot.after && dragging !== t.key;
    const owners = info.owners.length ? info.owners : info.owner ? [info.owner] : [];
    const comments = commentCounts[t.path] ?? 0;
    const where = by === 'project' ? (t.title !== t.projectName ? t.title : '') : (t.projectName || t.title);
    const cleanTitle = info.title || t.words;

    return (
      <li
        key={t.key}
        tabIndex={0}
        role="button"
        aria-pressed={isSel || undefined}
        aria-current={isPicked ? 'true' : undefined}
        aria-label={`${cleanTitle}${t.due ? `, due ${dueDayWords(t.due, today)}` : ''}${owners.length ? `, ${owners.join(', ')}` : ''}${t.done ? ', done' : ''}`}
        className={`tb-card${busy === t.key ? ' is-busy' : ''}${isDrag ? ' is-dragging' : ''}${t.done ? ' is-done' : ''}${isSel ? ' is-selected' : ''}${isPicked ? ' is-picked' : ''}${showDropBefore ? ' is-drop-before' : ''}${showDropAfter ? ' is-drop-after' : ''}`}
        draggable={canEdit}
        onClick={(e) => {
          if ((e.target as HTMLElement)?.closest('button, input')) return;
          if (e.shiftKey) {
            e.preventDefault();
            selectRange(t.key);
          } else if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            toggleSelect(t.key);
          } else {
            setPickedKey((cur) => (cur === t.key ? null : t.key));
          }
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement)?.closest('button, input')) return;
          A.openAtLine(t.path, t.line);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          openCardMenu(e.currentTarget, entry, col.id);
        }}
        onKeyDown={(e) => handleCardKeyDown(e, entry, col.id)}
        onDragStart={(e) => {
          setTaskDrag(e.dataTransfer, { path: t.path, line: t.line, text: t.text, words: cleanTitle, done: t.done });
          e.dataTransfer.setData('text/x-nv-task', t.key);
          e.dataTransfer.effectAllowed = 'copyMove';
          setDragging(t.key);
        }}
        onDragEnd={() => {
          setDragging(null);
          setOverCol(null);
          setDropSpot(null);
        }}
        onDragOver={(e) => {
          if (!dragging || dragging === t.key) return;
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const after = e.clientY > rect.top + rect.height / 2;
          setDropSpot((prev) => (prev?.colKey === colKey && prev.cardKey === t.key && prev.after === after ? prev : { colKey, cardKey: t.key, after }));
        }}
        onDrop={(e) => {
          const movingKey = e.dataTransfer.getData('text/x-nv-task') || dragging || '';
          if (!movingKey) return;
          const movingEntry = entryByKey.get(movingKey);
          if (!movingEntry) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const after = e.clientY > rect.top + rect.height / 2;
          if (listItems.some((x) => x.t.key === movingKey)) {
            e.preventDefault();
            e.stopPropagation();
            reorderInColumn(colKey, listItems, movingKey, t.key, after);
            setDragging(null);
            setOverCol(null);
            setDropSpot(null);
          }
        }}
      >
        <div className="tb-card-top">
          <button
            type="button"
            className={`check tb-check${t.done ? ' done' : ''}`}
            role="checkbox"
            aria-checked={t.done}
            aria-label={t.done ? `Mark “${cleanTitle}” not done` : `Mark “${cleanTitle}” done`}
            disabled={!canEdit}
            onClick={(e) => {
              e.stopPropagation();
              void mutateTick(t, !t.done);
            }}
          >
            {t.done ? <Icon name="check" size={11} /> : null}
          </button>
          <span className="tb-card-words">{cleanTitle}</span>
          <span className="tb-card-actions">
            {canEdit && (
              <button
                type="button"
                className="icon-button small tb-card-act"
                aria-label={`More actions for “${cleanTitle}”`}
                title="Actions"
                onClick={(e) => {
                  e.stopPropagation();
                  openCardMenu(e.currentTarget, entry, col.id);
                }}
              >
                <Icon name="more" size={13} />
              </button>
            )}
          </span>
        </div>

        {(t.due || where || t.priority || t.tags.length > 0 || (t.parts && t.parts.total > 0) || comments > 0 || owners.length > 0) && (
          <div className="tb-card-foot">
            <div className="tb-card-meta">
              {t.due && !t.done && (
                <span className={`tb-card-day${isLate ? ' is-late' : isToday ? ' is-due' : ''}`}>
                  {dueDayWords(t.due, today)}
                </span>
              )}
              {where && <span className="tb-card-note" title={where}>{where}</span>}
              {t.priority && (
                <span className={`tb-card-pri is-${t.priority}`}>
                  {PRIORITY_LABEL[t.priority]}
                </span>
              )}
              {t.parts && t.parts.total > 0 && (
                <span className="tb-card-sub" title={`${t.parts.done} of ${t.parts.total} sub-tasks done`}>
                  <Icon name="check" size={11} /> {t.parts.done}/{t.parts.total}
                </span>
              )}
              {comments > 0 && (
                <span className="tb-card-sub" title={plural(comments, 'comment')}>
                  <Icon name="chat" size={11} /> {comments}
                </span>
              )}
              {t.tags.slice(0, 3).map((tag) => (
                <span key={tag} className="tb-card-tag">#{tag}</span>
              ))}
            </div>
            <CardFaces owners={owners} />
          </div>
        )}
      </li>
    );
  };

  // Render a column body (reused for normal board and inside each swimlane).
  const renderColumn = (c: Column, laneName: string | null) => {
    const colKey = `${laneName ?? ''}\n${c.id}`;
    const rawItems = laneName === null ? c.items : c.items.filter((x) => laneOfEntry(x, lanesBy) === laneName);
    const items = orderedItems(colKey, rawItems);
    const olderDone = laneName === null ? (c.olderDone ?? []) : (c.olderDone ?? []).filter((x) => laneOfEntry(x, lanesBy) === laneName);
    const folded = laneName === null && isFolded(c.id);
    const limit = laneName === null ? colLimit(c) : undefined;
    const overLimit = typeof limit === 'number' && items.length > limit;
    const isOver = overCol === colKey && c.drop;
    const shownLimit = more[colKey] ?? PER_COLUMN;
    const canDropHere = c.drop || (lanesBy === 'person' && laneName !== null);
    const adding = !!quickOpen[colKey];

    const onDropColumn = (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      setOverCol(null);
      setDropSpot(null);
      const key = e.dataTransfer.getData('text/x-nv-task') || dragging || '';
      setDragging(null);
      const dragged = entryByKey.get(key)?.t;
      if (!dragged || !canDropHere) return;
      const batch = selected.includes(dragged.key) && selectedEntries.length > 1 ? selectedEntries.map((x) => x.t) : [dragged];
      void moveTasks(batch, c.id, laneName);
    };

    if (folded) {
      return (
        <section
          key={colKey}
          role="listitem"
          aria-label={`${colLabel(c)}, folded, ${items.length}`}
          className={`tb-col is-folded ${c.tone}${isOver ? ' is-over' : ''}`}
          onDragOver={(e) => {
            if (!canDropHere || !dragging) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (overCol !== colKey) setOverCol(colKey);
          }}
          onDragLeave={(e) => {
            if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOverCol(null);
          }}
          onDrop={onDropColumn}
        >
          <button type="button" className="tb-fold-strip" aria-expanded={false} title={`Unfold ${colLabel(c)}`} onClick={() => toggleFold(c.id)}>
            <Icon name="chevron" size={12} />
            <span className="tb-col-dot" aria-hidden="true" />
            <span className="tb-fold-name">{colLabel(c)}</span>
            <span className="tb-col-n">{items.length}</span>
          </button>
        </section>
      );
    }

    return (
      <section
        key={colKey}
        role="listitem"
        aria-label={`${colLabel(c)}, ${items.length}${limit ? ` of ${limit} limit` : ''}`}
        className={`tb-col ${c.tone}${isOver ? ' is-over' : ''}${overLimit ? ' is-over-limit' : ''}${dragging && !canDropHere ? ' is-closed' : ''}`}
        onDragOver={(e) => {
          if (!canDropHere || !dragging) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (overCol !== colKey) setOverCol(colKey);
          autoScrollColumn(e);
        }}
        onDragLeave={(e) => {
          if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) {
            setOverCol((cur) => (cur === colKey ? null : cur));
            setDropSpot((cur) => (cur?.colKey === colKey ? null : cur));
          }
        }}
        onDrop={onDropColumn}
      >
        {laneName === null && (
          <header className="tb-col-head">
            <button type="button" className="icon-button small tb-col-fold" aria-label={`Fold ${colLabel(c)}`} aria-expanded title="Fold column" onClick={() => toggleFold(c.id)}>
              <Icon name="chevronDown" size={12} />
            </button>
            <span className="tb-col-dot" aria-hidden="true" />
            <h3 onDoubleClick={() => void renameCol(c)} title="Double-click to rename">{colLabel(c)}</h3>
            <span className={`tb-col-n${overLimit ? ' is-warn' : ''}`} title={overLimit ? `Over limit (${items.length} of ${limit})` : undefined}>
              {limit ? `${items.length}/${limit}` : items.length}
            </span>
            {canEdit && (by !== 'when' || c.id !== 'late') && (
              <button
                type="button"
                className="icon-button small tb-col-menu"
                aria-label={`Add task to ${colLabel(c)}`}
                title={`Add task to ${colLabel(c)}`}
                onClick={() => setQuickOpen((o) => ({ ...o, [colKey]: true }))}
              >
                <Icon name="plus" size={13} />
              </button>
            )}
            <button
              type="button"
              className={`icon-button small${canEdit && (by !== 'when' || c.id !== 'late') ? '' : ' tb-col-menu'}`}
              aria-label={`${colLabel(c)} column options`}
              onClick={(e) => openColumnMenu(e.currentTarget, c)}
            >
              <Icon name="more" size={13} />
            </button>
          </header>
        )}

        {overLimit && laneName === null && (
          <div className="tb-wip-warn" role="status">
            Over limit: {items.length} cards (limit {limit})
          </div>
        )}

        <ul className="tb-cards">
          {items.slice(0, shownLimit).map((entry) => renderCard(entry, c, colKey, items))}
          {items.length > shownLimit && (
            <li className="tb-more">
              <button type="button" className="btn quiet" onClick={() => setMore((m) => ({ ...m, [colKey]: shownLimit + PER_COLUMN * 2 }))}>
                Show more ({items.length - shownLimit} left)
              </button>
            </li>
          )}
          {!items.length && olderDone.length === 0 && (
            <li className="tb-empty">{isOver ? 'Drop task here' : 'No tasks'}</li>
          )}
        </ul>

        {olderDone.length > 0 && (
          <details className="tb-done-older">
            <summary>{plural(olderDone.length, 'older done task')} (over a week)</summary>
            <ul className="tb-cards">
              {olderDone.slice(0, 30).map((entry) => renderCard(entry, c, colKey, olderDone))}
            </ul>
          </details>
        )}

        {canEdit && (by !== 'when' || c.id !== 'late') && (
          <div className="tb-col-add">
            {adding ? (
              <div className="tb-col-add-box">
                <input
                  type="text"
                  className="input"
                  autoFocus
                  aria-label={`New task in ${colLabel(c)}`}
                  placeholder={`Add to ${colLabel(c)}…`}
                  value={quickDraft[colKey] ?? ''}
                  onChange={(e) => setQuickDraft((q) => ({ ...q, [colKey]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void submitQuickAdd(c, laneName);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setQuickOpen((o) => ({ ...o, [colKey]: false }));
                    }
                  }}
                />
                <div className="tb-col-add-btns">
                  <button type="button" className="btn pri small" disabled={!(quickDraft[colKey] ?? '').trim()} onClick={() => void submitQuickAdd(c, laneName)}>
                    Add
                  </button>
                  <button type="button" className="btn quiet small" onClick={() => setQuickOpen((o) => ({ ...o, [colKey]: false }))}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="tb-col-add-btn" onClick={() => setQuickOpen((o) => ({ ...o, [colKey]: true }))}>
                <Icon name="plus" size={13} /> Add task
              </button>
            )}
          </div>
        )}
      </section>
    );
  };

  // Active filter count for the calm single toolbar row.
  const activeFilterCount = toolbar
    ? Number(toolbar.filter.project !== undefined) +
      Number(!!toolbar.filter.person) +
      Number(!!toolbar.filter.tag) +
      Number(!!toolbar.filter.priority) +
      Number(toolbar.whenGroup !== 'any') +
      Number(toolbar.filter.status === 'done')
    : 0;

  return (
    <div className="tb-board-wrap">
      {/* One calm toolbar row combining ownership, view mode, grouping, lanes, find and filters. */}
      <div className="tb-bar" role="toolbar" aria-label="Board controls">
        {toolbar && (
          <>
            <span className="seg" role="radiogroup" aria-label="Whose tasks">
              <button type="button" role="radio" aria-checked={toolbar.ownership === 'mine'} className={toolbar.ownership === 'mine' ? 'on' : ''} onClick={() => toolbar.onOwnership('mine')}>
                Mine
              </button>
              <button type="button" role="radio" aria-checked={toolbar.ownership === 'everyone'} className={toolbar.ownership === 'everyone' ? 'on' : ''} onClick={() => toolbar.onOwnership('everyone')}>
                Everyone
              </button>
            </span>

            <span className="seg tb-layout" role="radiogroup" aria-label="List or board">
              <button type="button" role="radio" aria-checked={toolbar.layout === 'list'} className={toolbar.layout === 'list' ? 'on' : ''} onClick={() => toolbar.onLayout('list')}>
                <Icon name="list" size={13} /> List
              </button>
              <button type="button" role="radio" aria-checked={toolbar.layout === 'board'} className={toolbar.layout === 'board' ? 'on' : ''} onClick={() => toolbar.onLayout('board')}>
                <Icon name="board" size={13} /> Board
              </button>
            </span>
          </>
        )}

        <select
          className="select tb-bar-select"
          aria-label="Group columns by"
          value={by}
          onChange={(e) => updatePrefs((p) => ({ ...p, by: e.target.value as BoardBy }))}
        >
          {BY_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              By {o.label.toLowerCase()}
            </option>
          ))}
        </select>

        <select
          className="select tb-bar-select"
          aria-label="Swimlanes"
          value={lanesBy}
          onChange={(e) => updatePrefs((p) => ({ ...p, lanesBy: e.target.value as BoardLaneBy }))}
        >
          {LANE_OPTIONS.map((o) => (
            <option key={o.id || 'none'} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>

        {toolbar && (
          <span className="searchbox tb-bar-find">
            <Icon name="search" size={14} />
            <input
              ref={toolbar.findRef}
              type="search"
              placeholder="Find tasks"
              aria-label="Find tasks on board"
              value={toolbar.filter.text ?? ''}
              onChange={(e) => toolbar.onFilter({ text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && toolbar.filter.text) {
                  e.stopPropagation();
                  toolbar.onFilter({ text: '' });
                }
              }}
            />
          </span>
        )}

        {toolbar && (
          <button
            type="button"
            className={`chip tb-bar-filter-btn${activeFilterCount > 0 ? ' on' : ''}`}
            aria-expanded={showFilters}
            onClick={() => setShowFilters((v) => !v)}
          >
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''} <Icon name="chevronDown" size={12} />
          </button>
        )}

        <div className="tb-bar-end">
          {undoStack.length > 0 && (
            <button type="button" className="btn quiet small" title={`Undo ${undoStack[undoStack.length - 1].label} (Ctrl+Z)`} onClick={() => void runUndo()}>
              <Icon name="undo" size={13} /> Undo
            </button>
          )}
          {entries.length > 0 && (
            <button
              type="button"
              className="btn quiet small"
              title="Select all cards on the board"
              onClick={() => setSelected((s) => (s.length === entries.length ? [] : entries.map((e) => e.t.key)))}
            >
              {selected.length === entries.length ? 'Clear selection' : 'Select all'}
            </button>
          )}
        </div>
      </div>

      {/* On-demand filter row when Filters is expanded */}
      {toolbar && showFilters && (
        <div className="tb-filters-row" role="group" aria-label="Board filters">
          <select
            className="select"
            aria-label="Filter by project"
            value={toolbar.filter.project === undefined ? '*' : toolbar.filter.project === '' ? '-' : toolbar.filter.project}
            onChange={(e) => toolbar.onFilter({ project: e.target.value === '*' ? undefined : e.target.value === '-' ? '' : e.target.value })}
          >
            <option value="*">Any project</option>
            {toolbar.facets.projects.map((p) => (
              <option key={p.path} value={p.path}>{p.name} ({p.count})</option>
            ))}
            {toolbar.facets.noProject > 0 && <option value="-">No project ({toolbar.facets.noProject})</option>}
          </select>

          <select
            className="select"
            aria-label="Filter by person"
            value={toolbar.filter.person ?? ''}
            onChange={(e) => toolbar.onFilter({ person: e.target.value || undefined })}
          >
            <option value="">Anyone</option>
            {toolbar.facets.people.map((p) => (
              <option key={p.path} value={p.path}>{p.name} ({p.count})</option>
            ))}
          </select>

          <select
            className="select"
            aria-label="Filter by tag"
            value={toolbar.filter.tag ?? ''}
            onChange={(e) => toolbar.onFilter({ tag: e.target.value || undefined })}
          >
            <option value="">Any tag</option>
            {toolbar.facets.tags.map((t) => (
              <option key={t.tag} value={t.tag}>#{t.tag} ({t.count})</option>
            ))}
          </select>

          <select
            className="select"
            aria-label="Filter by due date"
            value={toolbar.whenGroup}
            onChange={(e) => toolbar.onWhenGroup(e.target.value as PlanGroup | 'any')}
          >
            <option value="any">Any date</option>
            <option value="late">Late</option>
            <option value="today">Today</option>
            <option value="week">This week</option>
            <option value="later">Later</option>
            <option value="none">No date</option>
          </select>

          <select
            className="select"
            aria-label="Filter by priority"
            value={toolbar.filter.priority ?? ''}
            onChange={(e) => toolbar.onFilter({ priority: (e.target.value || undefined) as TaskFilter['priority'] })}
          >
            <option value="">Any priority</option>
            <option value="highest">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          {activeFilterCount > 0 && (
            <button type="button" className="btn quiet small" onClick={toolbar.onResetFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* Multi-select bulk toolbar */}
      {selectedEntries.length > 0 && (
        <div className="tb-bulk" role="toolbar" aria-label={`${plural(selectedEntries.length, 'card')} selected`}>
          <span className="tb-bulk-count">{plural(selectedEntries.length, 'card')} selected</span>
          {canEdit && columns.some((c) => c.drop) && (
            <button
              type="button"
              className="btn small"
              onClick={(e) =>
                openMenu(
                  e.currentTarget,
                  columns
                    .filter((c) => c.drop)
                    .map((c) => ({
                      label: `Move to ${colLabel(c)}`,
                      icon: 'forward' as const,
                      run: () => void moveTasks(selectedEntries.map((x) => x.t), c.id),
                    })),
                )
              }
            >
              Move to…
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              className="btn small"
              onClick={(e) => {
                const monday = addDays(weekOf(today)[0], 7);
                const applyDay = async (iso: string | null) => {
                  const undos: (() => Promise<void>)[] = [];
                  for (const x of selectedEntries) {
                    const u = await mutateDue(x.t, iso, true);
                    if (u) undos.push(u);
                  }
                  if (undos.length) {
                    const undoAll = async () => {
                      for (const u of undos.toReversed()) await u();
                    };
                    pushUndo({ label: `Set due on ${plural(undos.length, 'card')}`, undo: undoAll });
                    toast(iso ? `Due ${dueDayWords(iso, today).toLowerCase()} on ${plural(undos.length, 'card')}.` : `Cleared due on ${plural(undos.length, 'card')}.`, {
                      label: 'Undo',
                      run: () => void undoAll().then(onChanged, showError),
                    });
                  }
                  setSelected([]);
                  onChanged();
                };
                openMenu(e.currentTarget, [
                  { label: 'Today', icon: 'sun', run: () => void applyDay(today) },
                  { label: 'Tomorrow', icon: 'calendar', run: () => void applyDay(addDays(today, 1)) },
                  { label: `Next Monday`, icon: 'calendar', run: () => void applyDay(monday) },
                  { label: 'Clear due date', icon: 'close', run: () => void applyDay(null) },
                ]);
              }}
            >
              Due date…
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              className="btn pri small"
              onClick={() => void moveTasks(selectedEntries.map((x) => x.t), 'done')}
            >
              Mark done
            </button>
          )}
          <button type="button" className="btn quiet small" onClick={() => setSelected([])}>
            Clear
          </button>
        </div>
      )}

      {/* Board + optional side detail panel */}
      <div className={`tb-stage${pickedEntry ? ' has-detail' : ''}`}>
        <div className="tb-board-scroll" ref={boardRef}>
          {lanes && lanes.length > 0 ? (
            <div className="tb-lanes" role="list" aria-label={`Tasks by ${by}, lanes by ${lanesBy}`}>
              <div className="tb-lane-colheads" style={{ ['--tb-cols' as string]: Math.max(columns.length, 1) }}>
                {columns.map((c) => (
                  <div key={c.id || 'none'} className={`tb-lane-colhead ${c.tone}`}>
                    <span className="tb-col-dot" aria-hidden="true" />
                    <span>{colLabel(c)}</span>
                    <span className="tb-col-n">{c.items.length}</span>
                  </div>
                ))}
              </div>
              {lanes.map((lane) => {
                const laneFolded = prefs.foldedLanes.includes(lane);
                const laneCount = entries.filter((x) => !x.t.done && laneOfEntry(x, lanesBy) === lane).length;
                return (
                  <section key={lane} className="tb-lane" aria-label={`${lane} lane`}>
                    <button type="button" className="tb-lane-toggle" aria-expanded={!laneFolded} onClick={() => toggleLaneFold(lane)}>
                      <Icon name={laneFolded ? 'chevron' : 'chevronDown'} size={12} />
                      {lanesBy === 'person' && lane !== 'Unassigned' && (
                        <span className={`tb-face ${hashTint(lane)}`} aria-hidden="true">{initials(lane)}</span>
                      )}
                      <span className="tb-lane-name">{lane}</span>
                      <span className="tb-col-n">{laneCount}</span>
                    </button>
                    {!laneFolded && (
                      <div className="tb-lane-grid" style={{ ['--tb-cols' as string]: Math.max(columns.length, 1) }}>
                        {columns.map((c) => renderColumn(c, lane))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="tb-board" role="list" aria-label={`Tasks by ${by}`}>
              {columns.map((c) => renderColumn(c, null))}
            </div>
          )}
        </div>

        {pickedEntry && (
          <TaskDetailPane
            entry={pickedEntry}
            today={today}
            canEdit={canEdit}
            peopleNames={peopleNames}
            onClose={() => setPickedKey(null)}
            onTick={mutateTick}
            onMoveStatus={async (t, st) => {
              await mutateStatus(t, st);
              onChanged();
            }}
            onSetDue={async (t, iso) => {
              await mutateDue(t, iso);
            }}
            onSetOwner={async (t, who) => {
              await mutateOwner(t, who);
            }}
            onSetPriority={async (t, p) => {
              await mutatePriority(t, p);
            }}
            onEditTitle={mutateTitle}
          />
        )}
      </div>
    </div>
  );
}
