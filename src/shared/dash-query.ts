// Pure dashboard query, aggregation, filtering, deduplication and caching engine.
// Reuses Ironleaf's saved-view engine (src/shared/views.ts) and task identity rules
// (src/shared/one-task.ts) so every total, chart and list agrees across the whole app.

import { readViewFile } from './base-file';
import { isoDay } from './days';
import { isFinished } from './finished';
import { isIsoDay, weekOf } from './hub';
import { sameWhat } from './meetings';
import { isNearKey, isSameKey, lineKeyOf, ownerSame, splitLineIdentity, stepKeyOf } from './one-task';
import { isProjectProps } from './project-file';
import { extractAtMentions } from './today-count';
import type { VaultRecord } from './records';
import { boardStatus, isPersonNote, type VaultTask } from './tasks';
import {
  columnLabel,
  defaultView,
  FIELD_FOLDER,
  FIELD_MODIFIED,
  FIELD_TAGS,
  FIELD_TITLE,
  groupBoard,
  isEmpty,
  knownProps,
  matchesFilter,
  placeOnDays,
  placeOnTimeline,
  propWords,
  readDate,
  runView,
  summarize,
  valueOf,
  valueText,
  type ViewDef,
  type ViewNote,
  type ViewRow,
} from './views';
import {
  EMPTY_DASH_FILTERS,
  type DashboardWidget,
  type DashFilterBarState,
  type DashMeasureOp,
  type WidgetDataConfig,
} from './dash-widgets';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ── Friendly dates (never raw ISO 2026-11-04) ───────────────────────────────────────────────────────────────────────

/** Format an ISO day, Date, or timestamp as a friendly Australian short date ("4 Nov", or "4 Nov 2027" in another year). */
export function friendlyDate(raw: string | number | Date | null | undefined, now: Date = new Date()): string {
  if (raw === null || raw === undefined || raw === '') return '';
  let y = 0;
  let m = 0;
  let d = 0;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return '';
    y = raw.getFullYear();
    m = raw.getMonth() + 1;
    d = raw.getDate();
  } else if (typeof raw === 'number') {
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return '';
    y = dt.getFullYear();
    m = dt.getMonth() + 1;
    d = dt.getDate();
  } else {
    const s = String(raw).trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (iso) {
      y = Number(iso[1]);
      m = Number(iso[2]);
      d = Number(iso[3]);
    } else {
      const parsed = readDate(s, now);
      if (!parsed) return s;
      const parts = parsed.iso.split('-').map(Number);
      y = parts[0];
      m = parts[1];
      d = parts[2];
    }
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return String(raw);
  const mon = MONTHS_SHORT[m - 1];
  return y === now.getFullYear() ? `${d} ${mon}` : `${d} ${mon} ${y}`;
}

/** Friendly relative date for lists ("Today", "Tomorrow", "Yesterday", else "4 Nov"). */
export function friendlyRelativeDate(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const today = isoDay(now);
  if (iso === today) return 'Today';
  const tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (iso === isoDay(tmr)) return 'Tomorrow';
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (iso === isoDay(yest)) return 'Yesterday';
  return friendlyDate(iso, now);
}

/** Format a numeric figure cleanly for Australian English ("1,250", "42.5"). */
export function formatFigure(value: number, opts?: { prefix?: string; unit?: string }): string {
  const rounded = Math.round(value * 100) / 100;
  const formatted = new Intl.NumberFormat('en-AU', { maximumFractionDigits: rounded % 1 === 0 ? 0 : 2 }).format(rounded);
  const withPrefix = opts?.prefix ? `${opts.prefix}${formatted}` : formatted;
  return opts?.unit ? `${withPrefix} ${opts.unit}` : withPrefix;
}

// ── Whole-dashboard date range resolution (including Australian Financial Year July–June) ───────────────────────────

export interface ResolvedDateRange {
  from: string | null;
  to: string | null;
  label: string;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const makeIso = (y: number, m: number, d: number) => `${y}-${pad2(m)}-${pad2(d)}`;

export function resolveDateRange(filters: DashFilterBarState, now: Date = new Date()): ResolvedDateRange {
  const y = now.getFullYear();
  const m = now.getMonth(); // 0..11
  const today = isoDay(now);
  switch (filters.datePreset) {
    case 'week': {
      const w = weekOf(today);
      return { from: w[0], to: w[6], label: `${friendlyDate(w[0], now)} – ${friendlyDate(w[6], now)}` };
    }
    case 'month': {
      const last = new Date(y, m + 1, 0).getDate();
      const from = makeIso(y, m + 1, 1);
      const to = makeIso(y, m + 1, last);
      return { from, to, label: `${MONTHS_SHORT[m]} ${y}` };
    }
    case 'quarter': {
      const q = Math.floor(m / 3);
      const startMonth = q * 3 + 1;
      const endMonth = startMonth + 2;
      const last = new Date(y, endMonth, 0).getDate();
      return { from: makeIso(y, startMonth, 1), to: makeIso(y, endMonth, last), label: `Q${q + 1} ${y}` };
    }
    case 'fy': {
      // Australian Financial Year: 1 July to 30 June.
      const fyStartYear = m >= 6 ? y : y - 1;
      const fyEndYear = fyStartYear + 1;
      return {
        from: makeIso(fyStartYear, 7, 1),
        to: makeIso(fyEndYear, 6, 30),
        label: `Financial year ${fyStartYear}–${String(fyEndYear).slice(-2)}`,
      };
    }
    case 'custom': {
      const from = filters.dateFrom && isIsoDay(filters.dateFrom) ? filters.dateFrom : null;
      const to = filters.dateTo && isIsoDay(filters.dateTo) ? filters.dateTo : null;
      const label = from && to
        ? `${friendlyDate(from, now)} – ${friendlyDate(to, now)}`
        : from
          ? `From ${friendlyDate(from, now)}`
          : to
            ? `Until ${friendlyDate(to, now)}`
            : 'Custom range';
      return { from, to, label };
    }
    default:
      return { from: null, to: null, label: 'All dates' };
  }
}

export function hasActiveFilters(filters: DashFilterBarState | undefined): boolean {
  if (!filters) return false;
  return filters.datePreset !== 'all' || !!filters.person || !!filters.project || !!filters.tag;
}

// ── Task deduplication (never list the same task twice: match by identity/text + owner + date) ──────────────────────

export interface DashTask extends VaultTask {
  /** Clean display title without owner tail. */
  cleanTitle: string;
  /** Resolved owner name (from tail or linked People note). */
  owner: string;
  /** Whether overdue relative to today. */
  overdue: boolean;
  /** Board lane status: todo | doing | done. */
  lane: 'todo' | 'doing' | 'done';
  /** All file paths where this task appeared (for provenance without duplicating rows). */
  sourcePaths: string[];
}

function cleanOwnerName(raw: string): string {
  return String(raw ?? '')
    .replace(/^\[\[|\]\]$/g, '')
    .split('|')
    .pop()!
    .replace(/\.md$/i, '')
    .trim();
}

function inferTaskOwner(task: VaultTask, peopleByPath: ReadonlyMap<string, string>, now: Date): { title: string; owner: string } {
  const split = splitLineIdentity(task.words, now);
  const at = extractAtMentions(split.title || task.words);
  let owner = cleanOwnerName(split.owner);
  if (!owner && at.mentions[0]) owner = cleanOwnerName(at.mentions[0]);
  if (!owner && task.people?.length) {
    owner = cleanOwnerName(peopleByPath.get(task.people[0]) ?? task.people[0].split('/').pop() ?? '');
  }
  const cleanTitle = (at.title || split.title || task.words)
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]|#]+)(?:#[^\]]*)?\]\]/g, (_m, p: string) => p.split('/').pop() ?? p)
    .replace(/\s+/g, ' ')
    .trim();
  return { title: cleanTitle || task.words, owner };
}

/**
 * Deduplicate tasks so a task written in both a project file and a meeting note (or daily note)
 * is never counted or listed twice. Matches by task identity/text (sameWhat or prefix near-match),
 * owner compatibility, and date compatibility. Prefers the project file row as primary.
 */
export function dedupeDashboardTasks(
  tasks: readonly VaultTask[],
  peopleByPath: ReadonlyMap<string, string> = new Map(),
  now: Date = new Date(),
): DashTask[] {
  const today = isoDay(now);
  const enriched = tasks.map((t) => {
    const { title, owner } = inferTaskOwner(t, peopleByPath, now);
    const key = lineKeyOf(t.words, now);
    const stepKey = stepKeyOf({ what: title, ...(owner ? { who: owner } : {}) });
    const normTitle = sameWhat(title);
    return { task: t, title, owner, key, stepKey, normTitle };
  });

  // Sort project-owned rows first so they become the primary representative when merged.
  enriched.sort((a, b) => {
    const aProj = a.task.project && a.task.path === a.task.project ? 1 : 0;
    const bProj = b.task.project && b.task.path === b.task.project ? 1 : 0;
    if (aProj !== bProj) return bProj - aProj;
    return Number(a.task.done) - Number(b.task.done);
  });

  const groups: (typeof enriched)[] = [];

  const isDuplicateOf = (a: (typeof enriched)[number], b: (typeof enriched)[number]): boolean => {
    if (a.task.key === b.task.key) return true;
    // Reminders stay distinct
    if (a.task.reminder || b.task.reminder) return false;
    // Open vs done in different notes: only merge same-status tasks unless exact same project+text+owner+date
    if (a.task.done !== b.task.done) return false;
    // Must not belong to two different projects
    if (a.task.project && b.task.project && a.task.project !== b.task.project) return false;
    // Exact normalized title match
    const exactText = !!a.normTitle && a.normTitle === b.normTitle;
    const nearText = !exactText && a.key && b.key && (isSameKey(a.stepKey, b.key) || isSameKey(b.stepKey, a.key) || isNearKey(a.stepKey, b.key) || isNearKey(b.stepKey, a.key));
    if (!exactText && !nearText) return false;
    // Owner check: match if owners agree, OR if exactText and same date/project and one side omitted owner
    const ownersOk = ownerSame(a.owner, b.owner) || (exactText && (!a.owner || !b.owner) && ((a.task.project && a.task.project === b.task.project) || (!!a.task.due && a.task.due === b.task.due)));
    if (!ownersOk) return false;
    // Date check: if both have explicit different due dates, keep both (e.g., recurring weekly step on different weeks)
    if (a.task.due && b.task.due && a.task.due !== b.task.due) return false;
    return true;
  };

  for (const item of enriched) {
    const match = groups.find((g) => g.some((existing) => isDuplicateOf(existing, item)));
    if (match) match.push(item);
    else groups.push([item]);
  }

  return groups.map((group): DashTask => {
    const primary = group[0];
    const dues = group.map((g) => g.task.due).filter((d): d is string => !!d).sort();
    const due = dues[0] ?? primary.task.due ?? null;
    const owner = group.map((g) => g.owner).find((o) => !!o) ?? '';
    const project = group.map((g) => g.task.project).find((p) => !!p) ?? null;
    const projectName = group.map((g) => g.task.projectName).find((p) => !!p) ?? null;
    const allTags = [...new Set(group.flatMap((g) => g.task.allTags))];
    const people = [...new Set(group.flatMap((g) => g.task.people))];
    const sourcePaths = [...new Set(group.flatMap((g) => [g.task.path, ...(g.task.sources?.map((s) => s.path) ?? [])]))];
    const sourcesMap = new Map<string, NonNullable<VaultTask['sources']>[number]>();
    for (const g of group) {
      if (g.task.sources) {
        for (const s of g.task.sources) sourcesMap.set(`${s.kind}:${s.path}`, s);
      } else {
        sourcesMap.set(`note:${g.task.path}`, { kind: g.task.path === project ? 'project' : 'note', path: g.task.path, label: g.task.title });
      }
    }
    const done = primary.task.done;
    return {
      ...primary.task,
      cleanTitle: primary.title,
      owner,
      due,
      project,
      projectName,
      allTags,
      people,
      sources: [...sourcesMap.values()],
      sourcePaths,
      overdue: !done && !!due && due < today,
      lane: boardStatus(primary.task),
    };
  });
}

/**
 * Deduplicate VaultRecord project actions (used by legacy DashboardBrief and ProjectPanel too),
 * matching by normalized title + owner + due date so project steps and meeting notes never double-count.
 */
export function dedupeActionRecords(records: readonly VaultRecord[]): VaultRecord[] {
  const ordered = [...records].sort((a, b) => {
    const aProj = a.item ? 1 : 0;
    const bProj = b.item ? 1 : 0;
    return bProj - aProj;
  });
  const kept: { rec: VaultRecord; norm: string; owner: string }[] = [];
  for (const rec of ordered) {
    const split = splitLineIdentity(rec.title);
    const norm = sameWhat(split.title || rec.title);
    const owner = cleanOwnerName(rec.owner ?? split.owner);
    const dup = kept.some((k) => {
      if (k.rec.id === rec.id) return true;
      if (!norm || k.norm !== norm) return false;
      if (k.rec.project && rec.project && k.rec.project !== rec.project) return false;
      const ownersOk = ownerSame(k.owner, owner) || (!k.owner || !owner);
      if (!ownersOk) return false;
      if (k.rec.due && rec.due && k.rec.due !== rec.due) return false;
      return true;
    });
    if (!dup) kept.push({ rec, norm, owner });
  }
  return kept.map((k) => k.rec);
}

// ── Snapshot & caching (fast at 5,000 notes) ────────────────────────────────────────────────────────────────────────

export interface DashSnapshot {
  revision: number;
  tasksRevision: number;
  notes: readonly ViewNote[];
  notesByPath: ReadonlyMap<string, ViewNote>;
  projects: readonly ViewNote[];
  tasks: readonly DashTask[];
  peopleByPath: ReadonlyMap<string, string>;
  /** Unique people names across People notes, projects and tasks. */
  peopleOptions: string[];
  /** Unique projects (path + label). */
  projectOptions: { path: string; name: string }[];
  /** Unique tags across notes and tasks. */
  tagOptions: string[];
  /** Unique folders across notes. */
  folderOptions: string[];
  /** Saved view files text lookup (for widgets sourced from a saved view). */
  viewTexts: ReadonlyMap<string, string>;
  excludeFolders: readonly string[];
  now: Date;
}

export function buildDashSnapshot(input: {
  revision: number;
  tasksRevision?: number;
  notes: readonly ViewNote[];
  tasks: readonly VaultTask[];
  viewTexts?: ReadonlyMap<string, string>;
  excludeFolders?: readonly string[];
  now?: Date;
}): DashSnapshot {
  const now = input.now ?? new Date();
  const exclude = (input.excludeFolders ?? []).filter(Boolean).map((d) => `${d.replace(/^\/+|\/+$/g, '')}/`);
  const notes = exclude.length
    ? input.notes.filter((n) => !exclude.some((d) => n.path.startsWith(d)))
    : input.notes;

  const notesByPath = new Map<string, ViewNote>();
  const projects: ViewNote[] = [];
  const peopleByPath = new Map<string, string>();
  const peopleSet = new Set<string>();
  const tagSet = new Set<string>();
  const folderSet = new Set<string>();

  for (const n of notes) {
    notesByPath.set(n.path, n);
    const title = n.label || n.title;
    if (isProjectProps(n.props)) {
      projects.push(n);
      const owner = valueText(n.props?.owner);
      if (owner) peopleSet.add(cleanOwnerName(owner));
    }
    if (isPersonNote(n.path, n.props)) {
      peopleByPath.set(n.path, title);
      peopleSet.add(title);
    }
    const ownerProp = valueText(n.props?.owner ?? n.props?.assignee ?? n.props?.person);
    if (ownerProp) peopleSet.add(cleanOwnerName(ownerProp));
    for (const t of n.tags) if (t) tagSet.add(t.replace(/^#/, ''));
    const slash = n.path.lastIndexOf('/');
    if (slash > 0) folderSet.add(n.path.slice(0, slash));
  }

  const dedupedTasks = dedupeDashboardTasks(input.tasks, peopleByPath, now);
  for (const t of dedupedTasks) {
    if (t.owner) peopleSet.add(t.owner);
    for (const tag of t.allTags) if (tag) tagSet.add(tag.replace(/^#/, ''));
  }

  const projectOptions = projects
    .map((p) => ({ path: p.path, name: p.label || p.title }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    revision: input.revision,
    tasksRevision: input.tasksRevision ?? 0,
    notes,
    notesByPath,
    projects,
    tasks: dedupedTasks,
    peopleByPath,
    peopleOptions: [...peopleSet].filter(Boolean).sort((a, b) => a.localeCompare(b)),
    projectOptions,
    tagOptions: [...tagSet].filter(Boolean).sort((a, b) => a.localeCompare(b)),
    folderOptions: [...folderSet].filter(Boolean).sort((a, b) => a.localeCompare(b)),
    viewTexts: input.viewTexts ?? new Map(),
    excludeFolders: input.excludeFolders ?? [],
    now,
  };
}

// ── Unified row adapter (reuses ViewRow + src/shared/views.ts) ──────────────────────────────────────────────────────

export interface DashDrillItem {
  id: string;
  kind: 'task' | 'note';
  title: string;
  path: string;
  line?: number;
  taskText?: string;
  done?: boolean;
  owner?: string;
  project?: string;
  due?: string | null;
  status?: string;
  value?: number;
  mtime?: number;
  sources?: string[];
}

/** Represent a DashTask as a ViewRow so saved-view filters, grouping and summaries work seamlessly on tasks too. */
function taskToViewRow(t: DashTask, today: string): ViewRow {
  const status = t.done ? 'Done' : t.lane === 'doing' ? 'Doing' : 'To do';
  return {
    path: t.key,
    title: t.cleanTitle,
    folder: t.path.includes('/') ? t.path.slice(0, t.path.lastIndexOf('/')) : '',
    mtime: t.mtime,
    tags: t.allTags,
    props: {
      status,
      done: t.done,
      due: t.due ?? '',
      owner: t.owner || 'Unassigned',
      person: t.owner || '',
      project: t.projectName ?? '',
      projectPath: t.project ?? '',
      priority: t.priority ?? '',
      overdue: !t.done && !!t.due && t.due < today,
      length: t.length ?? '',
      spent: t.spent ?? '',
      note: t.title,
    },
  };
}

function rowToDrillItem(row: ViewRow, taskMap: ReadonlyMap<string, DashTask>, measureProp?: string): DashDrillItem {
  const t = taskMap.get(row.path);
  if (t) {
    return {
      id: t.key,
      kind: 'task',
      title: t.cleanTitle,
      path: t.path,
      line: t.line,
      taskText: t.text,
      done: t.done,
      owner: t.owner || undefined,
      project: t.projectName || undefined,
      due: t.due,
      status: t.done ? 'Done' : t.lane === 'doing' ? 'Doing' : 'To do',
      mtime: t.mtime,
      sources: t.sources?.map((s) => s.label),
    };
  }
  const dueRaw = valueOf(row, 'due') ?? valueOf(row, 'date') ?? valueOf(row, 'deadline');
  const dueIso = readDate(dueRaw)?.iso ?? null;
  const numVal = measureProp ? numericOf(valueOf(row, measureProp)) : null;
  return {
    id: row.path,
    kind: 'note',
    title: row.title,
    path: row.path,
    owner: cleanOwnerName(valueText(valueOf(row, 'owner') ?? valueOf(row, 'assignee') ?? valueOf(row, 'person'))) || undefined,
    project: cleanOwnerName(valueText(valueOf(row, 'project'))) || undefined,
    due: dueIso,
    status: valueText(valueOf(row, 'status') ?? valueOf(row, 'stage') ?? valueOf(row, 'health')) || undefined,
    ...(numVal !== null ? { value: numVal } : {}),
    mtime: row.mtime,
  };
}

function numericOf(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = valueText(v).replace(/[$,%\s]/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function dateIsoOfRow(row: ViewRow, dateProp?: string, now: Date = new Date()): string | null {
  const candidates = dateProp ? [dateProp] : ['due', 'date', 'deadline', 'when', 'scheduled', 'start'];
  for (const key of candidates) {
    const v = valueOf(row, key);
    if (!isEmpty(v)) {
      const parsed = readDate(v, now);
      if (parsed) return parsed.iso;
    }
  }
  if (row.mtime) return isoDay(new Date(row.mtime));
  return null;
}

function rowMatchesDashFilters(row: ViewRow, task: DashTask | undefined, filters: DashFilterBarState, range: ResolvedDateRange, dateProp: string | undefined, snapshot: DashSnapshot): boolean {
  // Date filter: for open tasks, late work counts in the current range until it is done (due in range OR late).
  if (range.from || range.to) {
    const today = isoDay(snapshot.now);
    if (task) {
      const includeLate = !task.done && task.overdue && (!range.to || range.to >= today);
      if (!includeLate) {
        const iso = task.done ? (task.due ?? (task.mtime ? isoDay(new Date(task.mtime)) : null)) : task.due;
        if (!iso) return false;
        if (range.from && iso < range.from) return false;
        if (range.to && iso > range.to) return false;
      }
    } else {
      const iso = dateIsoOfRow(row, dateProp, snapshot.now);
      if (!iso) return false;
      if (range.from && iso < range.from) return false;
      if (range.to && iso > range.to) return false;
    }
  }
  // Person filter
  if (filters.person) {
    const want = filters.person;
    if (task) {
      if (!task.owner || !ownerSame(task.owner, want)) return false;
    } else {
      const candidates = [valueOf(row, 'owner'), valueOf(row, 'assignee'), valueOf(row, 'person'), valueOf(row, 'attendees'), valueOf(row, 'people')]
        .flatMap((v) => (Array.isArray(v) ? v : [v]))
        .map((v) => cleanOwnerName(valueText(v)))
        .filter(Boolean);
      if (!candidates.some((c) => ownerSame(c, want))) return false;
    }
  }
  // Project filter
  if (filters.project) {
    const wantPath = filters.project;
    const wantName = snapshot.projectOptions.find((p) => p.path === wantPath)?.name ?? wantPath;
    if (task) {
      if (task.project !== wantPath && task.projectName?.toLowerCase() !== wantName.toLowerCase()) return false;
    } else {
      const pVal = cleanOwnerName(valueText(valueOf(row, 'project')));
      const dir = wantPath.includes('/') ? wantPath.slice(0, wantPath.lastIndexOf('/')) : '';
      const matches = row.path === wantPath || (dir && row.path.startsWith(`${dir}/`)) || pVal.toLowerCase() === wantName.toLowerCase() || pVal.toLowerCase() === wantPath.toLowerCase();
      if (!matches) return false;
    }
  }
  // Tag filter
  if (filters.tag) {
    const want = filters.tag.replace(/^#/, '').toLowerCase();
    const tags = task ? task.allTags : row.tags;
    if (!tags.some((t) => {
      const clean = t.replace(/^#/, '').toLowerCase();
      return clean === want || clean.startsWith(`${want}/`);
    })) return false;
  }
  return true;
}

// ── Core dataset runner (reuses runView from src/shared/views.ts!) ──────────────────────────────────────────────────

export interface WidgetDataset {
  rows: ViewRow[];
  tasks: DashTask[];
  taskByKey: Map<string, DashTask>;
  viewDef: ViewDef;
  items: DashDrillItem[];
}

export function resolveWidgetDataset(
  widget: DashboardWidget,
  snapshot: DashSnapshot,
  dashFilters: DashFilterBarState = EMPTY_DASH_FILTERS,
): WidgetDataset {
  const cfg: WidgetDataConfig = widget.data ?? { source: 'tasks', taskStatus: 'open' };
  const activeFilters = widget.ignoreFilters ? EMPTY_DASH_FILTERS : dashFilters;
  const range = resolveDateRange(activeFilters, snapshot.now);
  const today = isoDay(snapshot.now);
  const taskByKey = new Map<string, DashTask>();

  if (cfg.source === 'tasks') {
    const status = cfg.taskStatus ?? 'open';
    const when = cfg.taskWhen ?? 'any';
    const week = weekOf(today);
    const filteredTasks = snapshot.tasks.filter((t) => {
      if (status === 'open' && t.done) return false;
      if (status === 'done' && !t.done) return false;
      if (when === 'today' && t.due !== today) return false;
      if (when === 'overdue' && !(t.overdue)) return false;
      if (when === 'week') {
        const dueInWeek = !!t.due && t.due >= week[0] && t.due <= week[6];
        const lateOpen = !t.done && t.overdue;
        if (!dueInWeek && !lateOpen) return false;
      }
      if (when === 'upcoming' && (!t.due || t.due < today)) return false;
      return true;
    });

    const rows: ViewRow[] = [];
    const keptTasks: DashTask[] = [];
    const extraFilters = cfg.filters ?? [];

    for (const t of filteredTasks) {
      const row = taskToViewRow(t, today);
      if (extraFilters.length && !extraFilters.every((f) => matchesFilter(row, f, snapshot.now))) continue;
      if (!rowMatchesDashFilters(row, t, activeFilters, range, 'due', snapshot)) continue;
      taskByKey.set(row.path, t);
      rows.push(row);
      keptTasks.push(t);
    }

    // Sort tasks cleanly by due date, then title
    keptTasks.sort((a, b) => {
      if (a.due !== b.due) {
        if (!a.due) return 1;
        if (!b.due) return -1;
        return a.due.localeCompare(b.due);
      }
      return a.cleanTitle.localeCompare(b.cleanTitle);
    });

    const viewDef: ViewDef = {
      ...defaultView({ kind: 'all' }, 'table'),
      columns: cfg.columns ?? ['owner', 'project', 'due', 'status'],
      groupBy: cfg.groupBy ?? 'status',
      dateProp: cfg.dateProp ?? 'due',
      filters: extraFilters,
    };

    const items = keptTasks.map((t) => rowToDrillItem(taskToViewRow(t, today), taskByKey, cfg.measureProp));
    return { rows, tasks: keptTasks, taskByKey, viewDef, items };
  }

  // Notes, Saved View, or Projects — ALL go through runView() in src/shared/views.ts!
  let def: ViewDef;
  let where: string[] | undefined;
  let sourceNotes: readonly ViewNote[] = snapshot.notes;

  if (cfg.source === 'view' && cfg.viewPath) {
    const rawText = snapshot.viewTexts.get(cfg.viewPath) ?? '';
    const parsed = readViewFile(cfg.viewPath, rawText);
    def = {
      ...parsed.def,
      filters: [...parsed.def.filters, ...(cfg.filters ?? [])],
      ...(cfg.sortBy ? { sort: { prop: cfg.sortBy, dir: cfg.sortDir ?? 'asc' } } : {}),
    };
    where = parsed.where;
  } else if (cfg.source === 'projects') {
    sourceNotes = snapshot.projects;
    def = {
      ...defaultView({ kind: 'all' }, 'table'),
      columns: cfg.columns ?? ['status', 'health', 'owner', 'progress', 'due'],
      groupBy: cfg.groupBy ?? 'status',
      dateProp: cfg.dateProp ?? 'due',
      filters: cfg.filters ?? [],
      ...(cfg.sortBy ? { sort: { prop: cfg.sortBy, dir: cfg.sortDir ?? 'asc' } } : {}),
    };
  } else {
    def = {
      ...defaultView(cfg.noteSource ?? { kind: 'all' }, 'table'),
      columns: cfg.columns ?? ['status', 'owner', 'due'],
      groupBy: cfg.groupBy,
      dateProp: cfg.dateProp,
      endProp: cfg.endProp,
      filters: cfg.filters ?? [],
      ...(cfg.sortBy ? { sort: { prop: cfg.sortBy, dir: cfg.sortDir ?? 'asc' } } : {}),
    };
  }

  // Reuse Ironleaf's saved-view query engine directly!
  const rawRows = runView(def, sourceNotes, { exclude: [...snapshot.excludeFolders], where, now: snapshot.now });
  const rows = rawRows.filter((row) => rowMatchesDashFilters(row, undefined, activeFilters, range, cfg.dateProp ?? def.dateProp, snapshot));
  const items = rows.map((row) => rowToDrillItem(row, taskByKey, cfg.measureProp));

  return { rows, tasks: [], taskByKey, viewDef: def, items };
}

// ── Aggregation helper (count, sum, average, min, max — reuses summarize() from views.ts) ───────────────────────────

export function aggregateRows(rows: readonly ViewRow[], measure: DashMeasureOp = 'count', measureProp?: string): number {
  if (measure === 'count' || !measureProp) return rows.length;
  // Reuses src/shared/views.ts summarize() directly!
  const summary = summarize(rows, measureProp, measure);
  return typeof summary.value === 'number' ? summary.value : 0;
}

// ── Number widget computation (value + target + honest change since last week) ──────────────────────────────────────

export function isLowerBetterWidget(widget: DashboardWidget): boolean {
  if (typeof widget.lowerIsBetter === 'boolean') return widget.lowerIsBetter;
  if (widget.data?.taskWhen === 'overdue') return true;
  return /\b(late|overdue|blocked|bugs?|errors?|issues?|incidents?)\b/i.test(widget.title);
}

export interface NumberWidgetResult {
  value: number;
  formatted: string;
  count: number;
  target?: number;
  targetPercent?: number;
  lowerIsBetter: boolean;
  /** Change since 7 days ago (positive, negative, or 0; null when last week's figure is not genuinely known). */
  delta: number | null;
  deltaLabel: string;
  deltaTone: 'good' | 'bad' | 'flat';
  /** Recent daily trend points worked out from dated rows (empty when not enough dated rows exist). */
  sparkline: number[];
  items: DashDrillItem[];
}

export function computeNumberWidget(
  widget: DashboardWidget,
  dataset: WidgetDataset,
  snapshot: DashSnapshot,
  dashFilters?: DashFilterBarState,
): NumberWidgetResult {
  const cfg = widget.data ?? { source: 'tasks' };
  const measure = cfg.measure ?? 'count';
  const value = aggregateRows(dataset.rows, measure, cfg.measureProp);
  const formatted = formatFigure(value, { prefix: widget.prefix, unit: widget.unit });
  const lowerIsBetter = isLowerBetterWidget(widget);

  let targetPercent: number | undefined;
  if (typeof widget.target === 'number' && widget.target > 0) {
    targetPercent = Math.round((value / widget.target) * 100);
  }

  // Only show a weekly change when last week's figure is genuinely known from explicit dated records.
  // Open task backlogs, "due today" / "this week" windows, and datasets with no prior-week records
  // do not have a known number for last week and must never invent "+N since last week".
  let delta: number | null = null;
  let deltaLabel = '';
  let deltaTone: 'good' | 'bad' | 'flat' = 'flat';
  const activeFilters = widget.ignoreFilters ? EMPTY_DASH_FILTERS : (dashFilters ?? EMPTY_DASH_FILTERS);
  const range = resolveDateRange(activeFilters, snapshot.now);
  const weekAgoMs = snapshot.now.getTime() - 7 * 86_400_000;
  const weekAgoIso = isoDay(new Date(weekAgoMs));

  const filterCutsPriorWeek = !!range.from && range.from > weekAgoIso;
  const isUnmeasurableTaskWindow =
    cfg.source === 'tasks' &&
    (cfg.taskStatus !== 'done' || cfg.taskWhen === 'today' || cfg.taskWhen === 'week' || cfg.taskWhen === 'upcoming' || cfg.taskWhen === 'overdue');

  if (widget.showDelta !== false && !widget.needsSetup && !filterCutsPriorWeek && !isUnmeasurableTaskWindow && dataset.rows.length > 0) {
    const dateKey = cfg.dateProp;
    if (dateKey) {
      let datedTotal = 0;
      const priorRows: ViewRow[] = [];
      for (const row of dataset.rows) {
        const d = readDate(valueOf(row, dateKey), snapshot.now)?.iso;
        if (d) {
          datedTotal++;
          if (d <= weekAgoIso) priorRows.push(row);
        }
      }
      if (datedTotal > 0 && priorRows.length > 0) {
        const priorValue = aggregateRows(priorRows, measure, cfg.measureProp);
        delta = Math.round((value - priorValue) * 100) / 100;
        if (delta === 0) {
          deltaLabel = 'No change since last week';
          deltaTone = 'flat';
        } else if (delta > 0) {
          deltaLabel = `+${formatFigure(delta)} since last week`;
          deltaTone = lowerIsBetter ? 'bad' : 'good';
        } else {
          deltaLabel = `−${formatFigure(Math.abs(delta))} since last week`;
          deltaTone = lowerIsBetter ? 'good' : 'bad';
        }
      }
    }
  }

  // Real sparkline from dated rows across 7 daily buckets (either last 7 days or upcoming 7 days for open tasks).
  const sparkline: number[] = [];
  if (widget.showSparkline !== false && !widget.needsSetup && dataset.rows.length > 0) {
    const useUpcoming = cfg.source === 'tasks' && cfg.taskStatus !== 'done' && cfg.taskWhen !== 'overdue';
    const dayOffsets = useUpcoming ? [0, 1, 2, 3, 4, 5, 6] : [-6, -5, -4, -3, -2, -1, 0];
    const buckets = new Map<string, ViewRow[]>();
    const keys: string[] = [];
    for (const off of dayOffsets) {
      const dt = new Date(snapshot.now.getFullYear(), snapshot.now.getMonth(), snapshot.now.getDate() + off);
      const iso = isoDay(dt);
      keys.push(iso);
      buckets.set(iso, []);
    }
    const dateKey = cfg.dateProp ?? (cfg.source === 'tasks' ? 'due' : undefined);
    let datedHits = 0;
    for (const row of dataset.rows) {
      let iso: string | null = null;
      if (dateKey) {
        iso = readDate(valueOf(row, dateKey), snapshot.now)?.iso ?? null;
      }
      if (!iso && !useUpcoming && row.mtime) {
        iso = isoDay(new Date(row.mtime));
      }
      if (iso && buckets.has(iso)) {
        buckets.get(iso)!.push(row);
        datedHits++;
      }
    }
    if (datedHits >= 2) {
      for (const k of keys) {
        sparkline.push(aggregateRows(buckets.get(k) ?? [], measure, cfg.measureProp));
      }
    }
  }

  return {
    value,
    formatted,
    count: dataset.rows.length,
    target: widget.target,
    targetPercent,
    lowerIsBetter,
    delta,
    deltaLabel,
    deltaTone,
    sparkline,
    items: dataset.items,
  };
}

// ── Countdown & Goal meter computations ─────────────────────────────────────────────────────────────────────────────

export interface CountdownWidgetResult {
  targetIso: string | null;
  targetLabel: string;
  daysLeft: number | null;
  headline: string;
  subline: string;
  tone: 'ok' | 'due' | 'late' | 'none';
  progressPercent: number | null;
}

export function computeCountdownWidget(widget: DashboardWidget, snapshot: DashSnapshot): CountdownWidgetResult {
  const rawTarget = widget.targetDate?.trim();
  const parsed = rawTarget ? readDate(rawTarget, snapshot.now) : null;
  if (!parsed) {
    return {
      targetIso: null,
      targetLabel: widget.targetLabel || widget.title,
      daysLeft: null,
      headline: 'Set a date',
      subline: 'Pick a target date in widget settings',
      tone: 'none',
      progressPercent: null,
    };
  }
  const todayIso = isoDay(snapshot.now);
  const toUtcDay = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Math.round(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);
  };
  const targetDay = toUtcDay(parsed.iso);
  const todayNum = toUtcDay(todayIso);
  const daysLeft = targetDay - todayNum;
  let headline: string;
  let tone: CountdownWidgetResult['tone'];
  if (daysLeft === 0) {
    headline = 'Today';
    tone = 'due';
  } else if (daysLeft === 1) {
    headline = 'Tomorrow';
    tone = 'due';
  } else if (daysLeft > 1) {
    headline = `${daysLeft} days`;
    tone = daysLeft <= 7 ? 'due' : 'ok';
  } else if (daysLeft === -1) {
    headline = '1 day ago';
    tone = 'late';
  } else {
    headline = `${Math.abs(daysLeft)} days ago`;
    tone = 'late';
  }
  let progressPercent: number | null = null;
  const parsedStart = widget.startDate ? readDate(widget.startDate, snapshot.now) : null;
  if (parsedStart) {
    const startDay = toUtcDay(parsedStart.iso);
    const total = targetDay - startDay;
    if (total > 0) {
      progressPercent = Math.max(0, Math.min(100, Math.round(((todayNum - startDay) / total) * 100)));
    }
  }
  return {
    targetIso: parsed.iso,
    targetLabel: widget.targetLabel || widget.title,
    daysLeft,
    headline,
    subline: friendlyDate(parsed.iso, snapshot.now),
    tone,
    progressPercent,
  };
}

// ── Chart widget computation (bar, line, area, donut, stacked) ──────────────────────────────────────────────────────

export interface DashChartPoint {
  key: string;
  label: string;
  value: number;
  items: DashDrillItem[];
}

export interface DashChartSeries {
  name: string;
  values: number[];
  itemsByPoint: DashDrillItem[][];
}

export interface DashChartResult {
  categories: string[];
  points: DashChartPoint[];
  series: DashChartSeries[];
  stacked: boolean;
  total: number;
  measureLabel: string;
  groupLabel: string;
  isTimeAxis: boolean;
  /** Number of items excluded from a time-series chart because they had no date. */
  undatedCount: number;
  undatedItems: DashDrillItem[];
}

const DATE_PROP_NAME_RE = /^(?:due|date|deadline|when|scheduled|start|end|paid|close|created|modified|month|file\.mtime|.*_date)$/i;

function bucketKeyOf(row: ViewRow, prop: string, now: Date, dateByMonth: boolean): { key: string; label: string } {
  const raw = valueOf(row, prop);
  const first = Array.isArray(raw) ? raw.find((x) => !isEmpty(x)) : raw;
  if (isEmpty(first)) return { key: '__empty__', label: `No ${propWords(prop).toLowerCase()}` };
  const parsedDate = readDate(first, now);
  if (parsedDate) {
    if (dateByMonth) {
      const ym = parsedDate.iso.slice(0, 7);
      const mIdx = Number(ym.slice(5, 7)) - 1;
      return { key: ym, label: `${MONTHS_SHORT[mIdx]} ${ym.slice(2, 4)}` };
    }
    return { key: parsedDate.iso, label: friendlyDate(parsedDate.iso, now) };
  }
  const text = cleanOwnerName(valueText(first));
  return { key: text.toLowerCase(), label: text };
}

export function computeChartWidget(widget: DashboardWidget, dataset: WidgetDataset, snapshot: DashSnapshot): DashChartResult {
  const cfg = widget.data ?? { source: 'tasks' };
  const groupBy = cfg.groupBy || (cfg.source === 'tasks' ? 'project' : 'status');
  const measure = cfg.measure ?? 'count';
  const measureProp = cfg.measureProp;
  const chartType = widget.chartType ?? 'bar';
  const stackBy = chartType === 'stacked' ? (cfg.stackBy || (cfg.source === 'tasks' ? 'status' : 'priority')) : undefined;

  // Detect whether groupBy is a date field spanning > 60 days -> bucket by month.
  const dateIsos: string[] = [];
  let nonEmptyCount = 0;
  for (const r of dataset.rows) {
    const raw = valueOf(r, groupBy);
    const first = Array.isArray(raw) ? raw.find((x) => !isEmpty(x)) : raw;
    if (!isEmpty(first)) nonEmptyCount++;
    const d = readDate(first, snapshot.now);
    if (d) dateIsos.push(d.iso);
  }
  const isDateAxis = dateIsos.length > 0 && nonEmptyCount > 0 && dateIsos.length >= nonEmptyCount * 0.5;
  const isTimeAxis = isDateAxis || ((chartType === 'line' || chartType === 'area') && DATE_PROP_NAME_RE.test(groupBy));
  const excludeUndated = (chartType === 'line' || chartType === 'area') && isTimeAxis;

  let dateByMonth = false;
  if (isDateAxis && dateIsos.length > 1) {
    dateIsos.sort();
    const spanDays = (Date.parse(dateIsos[dateIsos.length - 1]) - Date.parse(dateIsos[0])) / 86_400_000;
    dateByMonth = spanDays > 62;
  }

  const chartRows: ViewRow[] = [];
  const undatedRows: ViewRow[] = [];
  for (const r of dataset.rows) {
    if (excludeUndated) {
      const raw = valueOf(r, groupBy);
      const first = Array.isArray(raw) ? raw.find((x) => !isEmpty(x)) : raw;
      if (!readDate(first, snapshot.now)) {
        undatedRows.push(r);
        continue;
      }
    }
    chartRows.push(r);
  }

  const groupMap = new Map<string, { label: string; rows: ViewRow[] }>();
  for (const r of chartRows) {
    const b = bucketKeyOf(r, groupBy, snapshot.now, dateByMonth);
    const existing = groupMap.get(b.key);
    if (existing) existing.rows.push(r);
    else groupMap.set(b.key, { label: b.label, rows: [r] });
  }

  const sortedEntries = [...groupMap.entries()].sort((a, b) => {
    if (a[0] === '__empty__' || b[0] === '__empty__') return a[0] === b[0] ? 0 : a[0] === '__empty__' ? 1 : -1;
    if (isDateAxis) return a[0].localeCompare(b[0]);
    return b[1].rows.length - a[1].rows.length || a[1].label.localeCompare(b[1].label);
  });

  const points: DashChartPoint[] = sortedEntries.map(([key, { label, rows }]) => ({
    key,
    label,
    value: aggregateRows(rows, measure, measureProp),
    items: rows.map((r) => rowToDrillItem(r, dataset.taskByKey, measureProp)),
  }));

  const categories = points.map((p) => p.label);
  const total = aggregateRows(chartRows, measure, measureProp);
  const measureLabel = measure === 'count' ? (cfg.source === 'tasks' ? 'Tasks' : 'Notes') : columnLabel(dataset.viewDef, measureProp ?? '');
  const groupLabel = columnLabel(dataset.viewDef, groupBy);
  const undatedItems = undatedRows.map((r) => rowToDrillItem(r, dataset.taskByKey, measureProp));

  if (stackBy) {
    const stackLabels = new Map<string, string>();
    for (const r of chartRows) {
      const s = bucketKeyOf(r, stackBy, snapshot.now, false);
      if (!stackLabels.has(s.key)) stackLabels.set(s.key, s.label);
    }
    const stackKeys = [...stackLabels.keys()].sort((a, b) => (a === '__empty__' ? 1 : b === '__empty__' ? -1 : stackLabels.get(a)!.localeCompare(stackLabels.get(b)!)));
    const series: DashChartSeries[] = stackKeys.map((sk) => {
      const values: number[] = [];
      const itemsByPoint: DashDrillItem[][] = [];
      for (const [, { rows }] of sortedEntries) {
        const subRows = rows.filter((r) => bucketKeyOf(r, stackBy, snapshot.now, false).key === sk);
        values.push(aggregateRows(subRows, measure, measureProp));
        itemsByPoint.push(subRows.map((r) => rowToDrillItem(r, dataset.taskByKey, measureProp)));
      }
      return { name: stackLabels.get(sk)!, values, itemsByPoint };
    });
    return { categories, points, series, stacked: true, total, measureLabel, groupLabel, isTimeAxis, undatedCount: undatedRows.length, undatedItems };
  }

  return {
    categories,
    points,
    series: [{ name: measureLabel, values: points.map((p) => p.value), itemsByPoint: points.map((p) => p.items) }],
    stacked: false,
    total,
    measureLabel,
    groupLabel,
    isTimeAxis,
    undatedCount: undatedRows.length,
    undatedItems,
  };
}

// ── Progress widget computation ─────────────────────────────────────────────────────────────────────────────────────

export interface ProgressRow {
  key: string;
  label: string;
  done: number;
  total: number;
  percent: number;
  items: DashDrillItem[];
}

export function computeProgressWidget(widget: DashboardWidget, dataset: WidgetDataset): { overall: ProgressRow; groups: ProgressRow[] } {
  const cfg = widget.data ?? { source: 'tasks' };
  const isRowDone = (r: ViewRow): boolean => {
    const t = dataset.taskByKey.get(r.path);
    if (t) return t.done;
    const prog = numericOf(valueOf(r, 'progress'));
    if (prog !== null && prog >= 100) return true;
    const status = valueText(valueOf(r, 'status') ?? valueOf(r, 'stage'));
    return isFinished(status);
  };

  // For projects with explicit progress percentages, average them if no tasks
  const allItems = dataset.items;
  const doneCount = dataset.rows.filter(isRowDone).length;
  let overallPct = dataset.rows.length ? Math.round((doneCount / dataset.rows.length) * 100) : 0;
  if (cfg.source === 'projects' && dataset.rows.length) {
    const explicit = dataset.rows.map((r) => numericOf(valueOf(r, 'progress'))).filter((n): n is number => n !== null);
    if (explicit.length) overallPct = Math.round(explicit.reduce((a, b) => a + b, 0) / explicit.length);
  }

  const overall: ProgressRow = {
    key: 'all',
    label: 'Overall',
    done: doneCount,
    total: dataset.rows.length,
    percent: overallPct,
    items: allItems,
  };

  const groupBy = cfg.groupBy;
  if (!groupBy) return { overall, groups: [] };

  const grouped = new Map<string, { label: string; rows: ViewRow[] }>();
  for (const r of dataset.rows) {
    const raw = valueText(valueOf(r, groupBy));
    const label = raw || `No ${propWords(groupBy).toLowerCase()}`;
    const key = label.toLowerCase();
    const g = grouped.get(key) ?? { label, rows: [] };
    g.rows.push(r);
    grouped.set(key, g);
  }

  const groups: ProgressRow[] = [...grouped.entries()]
    .map(([key, { label, rows }]) => {
      const done = rows.filter(isRowDone).length;
      let percent = rows.length ? Math.round((done / rows.length) * 100) : 0;
      if (cfg.source === 'projects' && rows.length === 1) {
        const p = numericOf(valueOf(rows[0], 'progress'));
        if (p !== null) percent = Math.max(0, Math.min(100, Math.round(p)));
      }
      return {
        key,
        label,
        done,
        total: rows.length,
        percent,
        items: rows.map((r) => rowToDrillItem(r, dataset.taskByKey)),
      };
    })
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));

  return { overall, groups };
}

// ── People and workload widget computation (face initials, late / this week / later split) ──────────────────────────

export interface WorkloadPerson {
  name: string;
  initials: string;
  total: number;
  late: number;
  thisWeek: number;
  later: number;
  onTrack: number;
  items: DashDrillItem[];
  lateItems: DashDrillItem[];
}

export function personInitials(name: string): string {
  const clean = name.trim();
  if (!clean || clean.toLowerCase() === 'unassigned') return '?';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`;
  return clean.slice(0, 1);
}

export function computeWorkloadWidget(dataset: WidgetDataset, snapshot: DashSnapshot): { people: WorkloadPerson[]; totalItems: number; totalLate: number } {
  const today = isoDay(snapshot.now);
  const weekEnd = weekOf(today)[6];
  const byPerson = new Map<string, { name: string; items: DashDrillItem[]; lateItems: DashDrillItem[]; thisWeek: number; later: number }>();

  for (const r of dataset.rows) {
    const t = dataset.taskByKey.get(r.path);
    const owner = t ? (t.owner || 'Unassigned') : (cleanOwnerName(valueText(valueOf(r, 'owner') ?? valueOf(r, 'assignee') ?? valueOf(r, 'person'))) || 'Unassigned');
    const key = owner.toLowerCase();
    const entry = byPerson.get(key) ?? { name: owner, items: [], lateItems: [], thisWeek: 0, later: 0 };
    const item = rowToDrillItem(r, dataset.taskByKey);
    const late = t ? t.overdue : (!isFinished(valueText(valueOf(r, 'status'))) && !!item.due && item.due < today);
    entry.items.push(item);
    if (late) {
      entry.lateItems.push(item);
    } else if (item.due && item.due >= today && item.due <= weekEnd) {
      entry.thisWeek++;
    } else {
      entry.later++;
    }
    byPerson.set(key, entry);
  }

  const people: WorkloadPerson[] = [...byPerson.values()]
    .map((e) => ({
      name: e.name,
      initials: personInitials(e.name),
      total: e.items.length,
      late: e.lateItems.length,
      thisWeek: e.thisWeek,
      later: e.later,
      onTrack: e.thisWeek + e.later,
      items: e.items,
      lateItems: e.lateItems,
    }))
    .sort((a, b) => {
      if (a.name === 'Unassigned') return 1;
      if (b.name === 'Unassigned') return -1;
      return b.late - a.late || b.total - a.total || a.name.localeCompare(b.name);
    });

  return {
    people,
    totalItems: dataset.rows.length,
    totalLate: people.reduce((s, p) => s + p.late, 0),
  };
}

// ── Upcoming dates & Recent changes ─────────────────────────────────────────────────────────────────────────────────

export interface UpcomingEntry {
  id: string;
  title: string;
  iso: string;
  dateLabel: string;
  overdue: boolean;
  owner?: string;
  project?: string;
  kind: 'task' | 'note';
  path: string;
  line?: number;
}

export function computeUpcomingAll(widget: DashboardWidget, dataset: WidgetDataset, snapshot: DashSnapshot): UpcomingEntry[] {
  const today = isoDay(snapshot.now);
  const dateProp = widget.data?.dateProp ?? 'due';
  const out: UpcomingEntry[] = [];

  for (const r of dataset.rows) {
    const t = dataset.taskByKey.get(r.path);
    if (t) {
      if (!t.due || t.done) continue;
      out.push({
        id: t.key,
        title: t.cleanTitle,
        iso: t.due,
        dateLabel: friendlyRelativeDate(t.due, snapshot.now),
        overdue: t.due < today,
        owner: t.owner || undefined,
        project: t.projectName || undefined,
        kind: 'task',
        path: t.path,
        line: t.line,
      });
    } else {
      const parsed = readDate(valueOf(r, dateProp) ?? valueOf(r, 'due') ?? valueOf(r, 'date') ?? valueOf(r, 'deadline'), snapshot.now);
      if (!parsed) continue;
      const done = isFinished(valueText(valueOf(r, 'status')));
      if (done) continue;
      out.push({
        id: r.path,
        title: r.title,
        iso: parsed.iso,
        dateLabel: friendlyRelativeDate(parsed.iso, snapshot.now),
        overdue: parsed.iso < today,
        owner: cleanOwnerName(valueText(valueOf(r, 'owner'))) || undefined,
        project: cleanOwnerName(valueText(valueOf(r, 'project'))) || undefined,
        kind: 'note',
        path: r.path,
      });
    }
  }

  out.sort((a, b) => a.iso.localeCompare(b.iso) || a.title.localeCompare(b.title));
  return out;
}

export function computeUpcomingWidget(widget: DashboardWidget, dataset: WidgetDataset, snapshot: DashSnapshot): UpcomingEntry[] {
  const limit = widget.data?.limit ?? 12;
  return computeUpcomingAll(widget, dataset, snapshot).slice(0, limit);
}

export function computeRecentWidget(widget: DashboardWidget, dataset: WidgetDataset, snapshot: DashSnapshot): { path: string; title: string; folder: string; dateLabel: string; mtime: number }[] {
  const limit = widget.data?.limit ?? 10;
  return [...dataset.rows]
    .sort((a, b) => b.mtime - a.mtime || a.title.localeCompare(b.title))
    .slice(0, limit)
    .map((r) => ({
      path: r.path,
      title: r.title,
      folder: r.folder,
      dateLabel: r.mtime ? friendlyRelativeDate(isoDay(new Date(r.mtime)), snapshot.now) : '',
      mtime: r.mtime,
    }));
}

// ── Re-exported view layout helpers for Board, Calendar, Timeline widgets ───────────────────────────────────────────

export function computeBoardWidget(widget: DashboardWidget, dataset: WidgetDataset) {
  const groupBy = widget.data?.groupBy || (widget.data?.source === 'tasks' ? 'status' : 'status');
  const def: ViewDef = { ...dataset.viewDef, groupBy };
  return groupBoard(dataset.rows, def);
}

export function computeCalendarWidget(widget: DashboardWidget, dataset: WidgetDataset, snapshot: DashSnapshot) {
  const dateProp = widget.data?.dateProp || 'due';
  return placeOnDays(dataset.rows, dateProp, snapshot.now);
}

export function computeTimelineWidget(widget: DashboardWidget, dataset: WidgetDataset, snapshot: DashSnapshot) {
  const dateProp = widget.data?.dateProp || 'due';
  const endProp = widget.data?.endProp;
  return placeOnTimeline(dataset.rows, dateProp, endProp, snapshot.now);
}

/** Suggest available properties for a data source so the widget editor offers real fields from the vault. */
export function availablePropsForSource(source: WidgetDataConfig['source'], snapshot: DashSnapshot, noteSource?: WidgetDataConfig['noteSource'], viewPath?: string): { key: string; label: string; kind: string }[] {
  if (source === 'tasks') {
    return [
      { key: 'status', label: 'Status', kind: 'text' },
      { key: 'owner', label: 'Person', kind: 'text' },
      { key: 'project', label: 'Project', kind: 'text' },
      { key: 'due', label: 'Due date', kind: 'date' },
      { key: 'priority', label: 'Priority', kind: 'text' },
      { key: 'length', label: 'Length (minutes)', kind: 'number' },
      { key: 'spent', label: 'Time spent (minutes)', kind: 'number' },
    ];
  }
  const sampleWidget: DashboardWidget = {
    id: 'probe',
    kind: 'table',
    title: 'Probe',
    x: 0,
    y: 0,
    w: 6,
    h: 4,
    data: { source, noteSource, viewPath },
  };
  const ds = resolveWidgetDataset(sampleWidget, snapshot, EMPTY_DASH_FILTERS);
  const props = knownProps(ds.rows);
  const out: { key: string; label: string; kind: string }[] = props.map((p) => ({ key: p.key, label: columnLabel(ds.viewDef, p.key), kind: p.kind }));
  // Always include built-in note fields
  const builtins = [
    { key: FIELD_FOLDER, label: 'Folder', kind: 'text' },
    { key: FIELD_TAGS, label: 'Tags', kind: 'tags' },
    { key: FIELD_MODIFIED, label: 'Changed', kind: 'datetime' },
    { key: FIELD_TITLE, label: 'Name', kind: 'text' },
  ];
  for (const b of builtins) {
    if (!out.some((x) => x.key === b.key)) out.push(b);
  }
  return out;
}

// ── Generation-keyed LRU Cache for 5,000-note responsiveness ────────────────────────────────────────────────────────

export class DashQueryCache {
  private generation = '';
  private datasets = new Map<string, WidgetDataset>();

  dataset(widget: DashboardWidget, snapshot: DashSnapshot, filters: DashFilterBarState): WidgetDataset {
    const gen = `${snapshot.revision}:${snapshot.tasksRevision}:${snapshot.viewTexts.size}`;
    if (this.generation !== gen) {
      this.generation = gen;
      this.datasets.clear();
    }
    const filterKey = widget.ignoreFilters ? 'ignored' : JSON.stringify(filters);
    const key = `${widget.id}:${JSON.stringify(widget.data ?? {})}:${filterKey}`;
    const hit = this.datasets.get(key);
    if (hit) return hit;
    const computed = resolveWidgetDataset(widget, snapshot, filters);
    if (this.datasets.size > 200) {
      const firstKey = this.datasets.keys().next().value;
      if (firstKey !== undefined) this.datasets.delete(firstKey);
    }
    this.datasets.set(key, computed);
    return computed;
  }

  clear(): void {
    this.datasets.clear();
    this.generation = '';
  }
}
