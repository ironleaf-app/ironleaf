// Widget dashboards stored inside Ironleaf's portable JSON Canvas (.canvas) files.
// Existing dashboards without `dashboardV2` open exactly as before and can be turned into
// widgets in one click; unknown fields on the canvas object or on widgets are always kept on save.

import type { CanvasBoard, CanvasNode } from './project-canvas';
import type { ViewFilter, ViewSource } from './views';

export const WIDGET_KINDS = [
  'number',
  'chart',
  'table',
  'tasks',
  'board',
  'calendar',
  'timeline',
  'progress',
  'workload',
  'upcoming',
  'recent',
  'countdown',
  'goal',
  'text',
  'note',
  'picture',
  'heading',
  'divider',
  'buttons',
  'capture',
] as const;

export type WidgetKind = (typeof WIDGET_KINDS)[number];

export const WIDGET_KIND_INFO: Record<WidgetKind, { label: string; summary: string; defaultW: number; defaultH: number; minW: number; minH: number; dataBacked: boolean }> = {
  number: { label: 'Number', summary: 'One key figure with change on last week and sparkline.', defaultW: 3, defaultH: 2, minW: 2, minH: 2, dataBacked: true },
  chart: { label: 'Chart', summary: 'Bar, line, area, ring or stacked chart with drill-down.', defaultW: 6, defaultH: 5, minW: 4, minH: 4, dataBacked: true },
  table: { label: 'Table', summary: 'Sortable rows and columns from notes, tasks, projects or views.', defaultW: 6, defaultH: 5, minW: 4, minH: 3, dataBacked: true },
  tasks: { label: 'Task list', summary: 'Deduplicated tasks you can tick off right on the page.', defaultW: 6, defaultH: 6, minW: 3, minH: 3, dataBacked: true },
  board: { label: 'Board', summary: 'Columns grouped by status, stage or any property.', defaultW: 6, defaultH: 5, minW: 4, minH: 4, dataBacked: true },
  calendar: { label: 'Calendar', summary: 'Month grid of busy days, milestones and tasks.', defaultW: 6, defaultH: 7, minW: 4, minH: 6, dataBacked: true },
  timeline: { label: 'Timeline', summary: 'Horizontal schedule of projects, dates and spans.', defaultW: 6, defaultH: 5, minW: 4, minH: 3, dataBacked: true },
  progress: { label: 'Progress', summary: 'Progress rings or completion bars across tasks and projects.', defaultW: 4, defaultH: 4, minW: 3, minH: 2, dataBacked: true },
  workload: { label: 'People and workload', summary: 'Who has how much work, split into late, this week and later.', defaultW: 6, defaultH: 6, minW: 4, minH: 3, dataBacked: true },
  upcoming: { label: 'Upcoming dates', summary: 'Soonest due dates, milestones and deadlines.', defaultW: 4, defaultH: 5, minW: 3, minH: 3, dataBacked: true },
  recent: { label: 'Recent changes', summary: 'Notes and files changed lately.', defaultW: 4, defaultH: 4, minW: 3, minH: 2, dataBacked: true },
  countdown: { label: 'Countdown', summary: 'Days left to a key date or project milestone.', defaultW: 3, defaultH: 2, minW: 2, minH: 2, dataBacked: false },
  goal: { label: 'Goal meter', summary: 'Live gauge measuring progress against a target.', defaultW: 4, defaultH: 3, minW: 3, minH: 3, dataBacked: true },
  text: { label: 'Text', summary: 'Markdown note, context or checklist.', defaultW: 4, defaultH: 4, minW: 2, minH: 2, dataBacked: false },
  note: { label: 'Note', summary: 'Shows one of your notes in full, live on the dashboard.', defaultW: 6, defaultH: 5, minW: 3, minH: 3, dataBacked: false },
  picture: { label: 'Picture', summary: 'Shows an image from your vault with an optional caption.', defaultW: 4, defaultH: 4, minW: 2, minH: 2, dataBacked: false },
  heading: { label: 'Heading', summary: 'Section title and optional subtitle to organise the page.', defaultW: 12, defaultH: 1, minW: 3, minH: 1, dataBacked: false },
  divider: { label: 'Divider', summary: 'Clean horizontal rule separating dashboard sections.', defaultW: 12, defaultH: 1, minW: 3, minH: 1, dataBacked: false },
  buttons: { label: 'Buttons', summary: 'Quick actions to make a note or start a saved action.', defaultW: 4, defaultH: 2, minW: 2, minH: 2, dataBacked: false },
  capture: { label: 'Quick capture', summary: 'Add a task or note straight into your vault.', defaultW: 5, defaultH: 3, minW: 3, minH: 3, dataBacked: false },
};

export type DashDataSourceKind = 'tasks' | 'notes' | 'view' | 'projects';
export type DashMeasureOp = 'count' | 'sum' | 'average' | 'min' | 'max';
export type DashChartType = 'bar' | 'line' | 'area' | 'donut' | 'stacked';
export type DashDatePreset = 'all' | 'week' | 'month' | 'quarter' | 'fy' | 'custom';

export const DASH_DATE_PRESETS: { id: DashDatePreset; label: string }[] = [
  { id: 'all', label: 'All dates' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'quarter', label: 'This quarter' },
  { id: 'fy', label: 'Financial year (Jul–Jun)' },
  { id: 'custom', label: 'Custom range' },
];

export const DASH_MEASURE_WORDS: Record<DashMeasureOp, string> = {
  count: 'Count',
  sum: 'Sum',
  average: 'Average',
  min: 'Smallest',
  max: 'Largest',
};

export const DASH_CHART_WORDS: Record<DashChartType, string> = {
  bar: 'Bar',
  line: 'Line',
  area: 'Area',
  donut: 'Donut',
  stacked: 'Stacked bar',
};

export interface DashFilterBarState {
  datePreset: DashDatePreset;
  dateFrom?: string;
  dateTo?: string;
  person?: string;
  project?: string;
  tag?: string;
}

export const EMPTY_DASH_FILTERS: DashFilterBarState = {
  datePreset: 'all',
};

export interface WidgetButtonAction {
  id: string;
  label: string;
  action: 'new-note' | 'capture-flow' | 'pack-action' | 'open-path' | 'command';
  /** Folder for new-note, flow id for capture-flow, pack:tool for pack-action, path for open-path, command id for command. */
  target?: string;
  /** Optional template path or title prefix for new-note. */
  template?: string;
  /** Optional tags to add when making a note. */
  tags?: string[];
  tone?: 'primary' | 'default';
}

export interface WidgetDataConfig {
  source: DashDataSourceKind;
  /** When source is 'notes': folder/tag/all selector. */
  noteSource?: ViewSource;
  /** When source is 'view': path to .view.json or .base file. */
  viewPath?: string;
  /** When source is 'tasks': filter open, done, or all. */
  taskStatus?: 'open' | 'done' | 'all';
  /** When source is 'tasks': optional due quick filter. */
  taskWhen?: 'any' | 'today' | 'overdue' | 'week' | 'upcoming';
  /** Saved-view style property filters (reused directly by src/shared/views.ts matchesFilter). */
  filters?: ViewFilter[];
  /** Group by property/field (chart X-axis, board columns, progress groups, workload). */
  groupBy?: string;
  /** Second grouping dimension for stacked bar charts. */
  stackBy?: string;
  /** Aggregation operation: count, sum, average, min, max. */
  measure?: DashMeasureOp;
  /** Property to measure when measure !== 'count'. */
  measureProp?: string;
  /** Date property for calendar, timeline, upcoming dates, or date filtering. */
  dateProp?: string;
  /** End date property for timeline ranges. */
  endProp?: string;
  /** Columns for table widget. */
  columns?: string[];
  /** Sort field and direction. */
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  /** Maximum rows to show in list/table/recent/upcoming. */
  limit?: number;
}

export interface DashboardWidget {
  id: string;
  kind: WidgetKind;
  title: string;
  /** 12-column grid position (x: 0..11, y: 0.., w: 1..12, h: 1..). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Opt out of the whole-dashboard filter bar. */
  ignoreFilters?: boolean;
  /** Data source, filters, grouping and measure for data-backed widgets. */
  data?: WidgetDataConfig;
  /** Number widget options. */
  target?: number;
  unit?: string;
  prefix?: string;
  showDelta?: boolean;
  showSparkline?: boolean;
  /** True when a higher figure is worse (e.g. overdue or late counts), so increases use danger colour. */
  lowerIsBetter?: boolean;
  /** Progress display style: bars or circular rings. */
  progressStyle?: 'bars' | 'rings';
  /** Countdown widget options. */
  targetDate?: string;
  startDate?: string;
  targetLabel?: string;
  /** True when a template could not confirm the right source/property and asks the person to pick. */
  needsSetup?: boolean;
  /** Short prompt shown when needsSetup is true. */
  setupHint?: string;
  /** Chart widget type. */
  chartType?: DashChartType;
  /** Text (Markdown) widget content. */
  markdown?: string;
  /** Note widget path. */
  notePath?: string;
  /** Picture widget path, caption and fit. */
  picturePath?: string;
  pictureCaption?: string;
  pictureFit?: 'contain' | 'cover';
  /** Buttons widget actions. */
  buttons?: WidgetButtonAction[];
  /** Quick capture defaults. */
  captureKind?: 'task' | 'note';
  captureProject?: string;
  /** Optional subtitle/helper words. */
  subtitle?: string;
  /** Preserve any unknown fields from hand-edited or future files. */
  [extra: string]: unknown;
}

export interface ShowModeSettings {
  refreshSec?: number;
  rotate?: boolean;
  rotateSec?: number;
}

export interface DashboardV2 {
  version: 1;
  widgets: DashboardWidget[];
  filters?: DashFilterBarState;
  showMode?: ShowModeSettings;
  templateId?: string;
  [extra: string]: unknown;
}

export const GRID_COLS = 12;

export function newWidgetId(prefix = 'w'): string {
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

export function createDefaultWidget(kind: WidgetKind, overrides: Partial<DashboardWidget> = {}): DashboardWidget {
  const info = WIDGET_KIND_INFO[kind];
  const base: DashboardWidget = {
    id: newWidgetId(),
    kind,
    title: info.label,
    x: 0,
    y: 0,
    w: info.defaultW,
    h: info.defaultH,
  };
  if (kind === 'number') {
    base.data = { source: 'tasks', taskStatus: 'open', measure: 'count' };
    base.showDelta = true;
  } else if (kind === 'chart') {
    base.chartType = 'bar';
    base.data = { source: 'tasks', taskStatus: 'open', groupBy: 'project', measure: 'count' };
  } else if (kind === 'table') {
    base.data = { source: 'notes', noteSource: { kind: 'all' }, columns: ['status', 'owner', 'due'], limit: 15 };
  } else if (kind === 'tasks') {
    base.data = { source: 'tasks', taskStatus: 'open', taskWhen: 'any', limit: 20 };
  } else if (kind === 'board') {
    base.data = { source: 'tasks', taskStatus: 'all', groupBy: 'status' };
  } else if (kind === 'calendar') {
    base.data = { source: 'tasks', taskStatus: 'open', dateProp: 'due' };
  } else if (kind === 'timeline') {
    base.data = { source: 'projects', dateProp: 'due' };
  } else if (kind === 'progress') {
    base.data = { source: 'tasks', taskStatus: 'all', groupBy: 'project' };
    base.progressStyle = 'bars';
  } else if (kind === 'workload') {
    base.data = { source: 'tasks', taskStatus: 'open' };
  } else if (kind === 'upcoming') {
    base.data = { source: 'tasks', taskStatus: 'open', limit: 12 };
  } else if (kind === 'recent') {
    base.data = { source: 'notes', noteSource: { kind: 'all' }, limit: 10 };
  } else if (kind === 'countdown') {
    const d = new Date(Date.now() + 14 * 86_400_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    base.targetDate = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    base.targetLabel = 'Next milestone';
  } else if (kind === 'goal') {
    base.data = { source: 'tasks', taskStatus: 'done', measure: 'count' };
    base.target = 20;
    base.unit = 'tasks';
  } else if (kind === 'heading') {
    base.title = 'Section heading';
    base.subtitle = '';
  } else if (kind === 'divider') {
    base.title = 'Divider';
  } else if (kind === 'text') {
    base.markdown = 'Add notes, goals or context here.';
  } else if (kind === 'note') {
    base.notePath = '';
  } else if (kind === 'picture') {
    base.picturePath = '';
    base.pictureFit = 'contain';
  } else if (kind === 'buttons') {
    base.buttons = [
      { id: newWidgetId('btn'), label: 'New note', action: 'new-note', tone: 'primary' },
    ];
  } else if (kind === 'capture') {
    base.captureKind = 'task';
  }
  return { ...base, ...overrides };
}

/** Whether a canvas board uses the v2 widget dashboard format. */
export function hasDashboardV2(board: CanvasBoard | undefined): boolean {
  if (!board || typeof board !== 'object') return false;
  const raw = board.dashboardV2;
  return !!raw && typeof raw === 'object' && !Array.isArray(raw) && Array.isArray((raw as Record<string, unknown>).widgets);
}

/** Read the v2 widget dashboard block from a canvas board, sanitising geometry while preserving unknown fields. */
export function readDashboardV2(board: CanvasBoard | undefined): DashboardV2 | null {
  if (!hasDashboardV2(board)) return null;
  const raw = board!.dashboardV2 as Record<string, unknown>;
  const rawWidgets = Array.isArray(raw.widgets) ? raw.widgets : [];
  const widgets: DashboardWidget[] = [];
  const seenIds = new Set<string>();
  for (const item of rawWidgets) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const kind = WIDGET_KINDS.includes(r.kind as WidgetKind) ? (r.kind as WidgetKind) : 'text';
    const info = WIDGET_KIND_INFO[kind];
    let id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : newWidgetId();
    while (seenIds.has(id)) id = newWidgetId();
    seenIds.add(id);
    const w = Math.max(info.minW, Math.min(GRID_COLS, Math.round(typeof r.w === 'number' && Number.isFinite(r.w) ? r.w : info.defaultW)));
    const h = Math.max(info.minH, Math.min(20, Math.round(typeof r.h === 'number' && Number.isFinite(r.h) ? r.h : info.defaultH)));
    const x = Math.max(0, Math.min(GRID_COLS - w, Math.round(typeof r.x === 'number' && Number.isFinite(r.x) ? r.x : 0)));
    const y = Math.max(0, Math.round(typeof r.y === 'number' && Number.isFinite(r.y) ? r.y : 0));
    const title = typeof r.title === 'string' && r.title.trim() ? r.title.trim() : info.label;
    widgets.push({
      ...r,
      id,
      kind,
      title,
      x,
      y,
      w,
      h,
    } as DashboardWidget);
  }
  const filtersRaw = raw.filters && typeof raw.filters === 'object' && !Array.isArray(raw.filters) ? (raw.filters as Record<string, unknown>) : undefined;
  const datePreset = filtersRaw && DASH_DATE_PRESETS.some((p) => p.id === filtersRaw.datePreset) ? (filtersRaw.datePreset as DashDatePreset) : 'all';
  const filters: DashFilterBarState = {
    datePreset,
    ...(typeof filtersRaw?.dateFrom === 'string' && filtersRaw.dateFrom ? { dateFrom: filtersRaw.dateFrom } : {}),
    ...(typeof filtersRaw?.dateTo === 'string' && filtersRaw.dateTo ? { dateTo: filtersRaw.dateTo } : {}),
    ...(typeof filtersRaw?.person === 'string' && filtersRaw.person ? { person: filtersRaw.person } : {}),
    ...(typeof filtersRaw?.project === 'string' && filtersRaw.project ? { project: filtersRaw.project } : {}),
    ...(typeof filtersRaw?.tag === 'string' && filtersRaw.tag ? { tag: filtersRaw.tag } : {}),
  };
  return {
    ...raw,
    version: 1,
    widgets,
    filters,
  } as DashboardV2;
}

/** Write updated dashboardV2 onto an existing CanvasBoard, preserving every other field (nodes, edges, unknown keys). */
export function writeDashboardV2(board: CanvasBoard, next: DashboardV2): CanvasBoard {
  return {
    ...board,
    nodes: Array.isArray(board.nodes) ? board.nodes : [],
    edges: Array.isArray(board.edges) ? board.edges : [],
    dashboardV2: {
      ...next,
      version: 1,
    },
  };
}

/** Create a brand-new .canvas board carrying a v2 widget dashboard. */
export function createWidgetBoard(v2: DashboardV2, extra: Record<string, unknown> = {}): CanvasBoard {
  return {
    ...extra,
    nodes: [],
    edges: [],
    dashboardV2: {
      ...v2,
      version: 1,
    },
  };
}

/** Convert a legacy source-card dashboard into a v2 widget dashboard, preserving its existing canvas nodes and edges. */
export function convertLegacyToWidgets(board: CanvasBoard): DashboardV2 {
  const widgets: DashboardWidget[] = [];
  const nodes: CanvasNode[] = Array.isArray(board.nodes) ? board.nodes : [];
  const seenProjects = new Set<string>();
  const seenNotes = new Set<string>();
  let y = 0;

  // Extract project sources
  for (const node of nodes) {
    if (node.dashboardPanel && node.file && !seenProjects.has(node.file)) {
      seenProjects.add(node.file);
    }
  }

  if (seenProjects.size > 0) {
    const projectFilters: ViewFilter[] = seenProjects.size === 1
      ? [{ prop: 'project', op: 'is', value: [...seenProjects][0] }]
      : [];
    widgets.push(
      createDefaultWidget('number', {
        id: newWidgetId('leg'),
        title: 'Open project tasks',
        x: 0,
        y,
        w: 4,
        h: 2,
        data: { source: 'tasks', taskStatus: 'open', filters: projectFilters, measure: 'count' },
        showDelta: true,
      }),
      createDefaultWidget('number', {
        id: newWidgetId('leg'),
        title: 'Overdue tasks',
        x: 4,
        y,
        w: 4,
        h: 2,
        lowerIsBetter: true,
        data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', filters: projectFilters, measure: 'count' },
        showDelta: true,
      }),
      createDefaultWidget('progress', {
        id: newWidgetId('leg'),
        title: 'Project completion',
        x: 8,
        y,
        w: 4,
        h: 2,
        data: { source: 'tasks', taskStatus: 'all', groupBy: 'project', filters: projectFilters },
      }),
    );
    y += 2;
    widgets.push(
      createDefaultWidget('tasks', {
        id: newWidgetId('leg'),
        title: 'Next actions',
        x: 0,
        y,
        w: 6,
        h: 4,
        data: { source: 'tasks', taskStatus: 'open', filters: projectFilters, limit: 20 },
      }),
      createDefaultWidget('upcoming', {
        id: newWidgetId('leg'),
        title: 'Key dates',
        x: 6,
        y,
        w: 6,
        h: 4,
        data: { source: 'projects', dateProp: 'due', limit: 12 },
      }),
    );
    y += 4;
  }

  // Extract other sources (folders, tags, files, budgets, packs, text cards)
  let col = 0;
  const placeHalf = (widget: DashboardWidget) => {
    widget.x = col;
    widget.y = y;
    widget.w = 6;
    widgets.push(widget);
    if (col === 0) col = 6;
    else {
      col = 0;
      y += Math.max(widget.h, 4);
    }
  };

  for (const node of nodes) {
    if (node.dashboardPanel && node.file) continue; // handled with project above
    const src = node.dashboardSource && typeof node.dashboardSource === 'object' ? (node.dashboardSource as Record<string, unknown>) : null;
    const label = String(node.dashboardGroupTitle || node.dashboardTitle || node.label || (node.file ? node.file.split('/').pop()?.replace(/\.md$/i, '') : '') || 'Widget');

    if (src && src.kind === 'folder' && typeof src.value === 'string') {
      placeHalf(createDefaultWidget('recent', {
        id: newWidgetId('leg'),
        title: label,
        h: 4,
        data: { source: 'notes', noteSource: { kind: 'folder', value: src.value }, limit: 12 },
      }));
    } else if (src && src.kind === 'tag' && typeof src.value === 'string') {
      placeHalf(createDefaultWidget('table', {
        id: newWidgetId('leg'),
        title: label,
        h: 4,
        data: { source: 'notes', noteSource: { kind: 'tag', value: src.value }, columns: ['status', 'due'], limit: 15 },
      }));
    } else if (src && src.kind === 'budget') {
      placeHalf(createDefaultWidget('chart', {
        id: newWidgetId('leg'),
        title: 'Spending by category',
        chartType: 'bar',
        h: 4,
        data: { source: 'notes', noteSource: { kind: 'all' }, groupBy: 'category', measure: 'sum', measureProp: 'amount' },
      }));
    } else if (src && src.kind === 'pack' && typeof src.value === 'string') {
      const packName = src.value;
      const actions = Array.isArray(src.actions) ? (src.actions as string[]) : [];
      placeHalf(createDefaultWidget('buttons', {
        id: newWidgetId('leg'),
        title: label,
        h: 3,
        buttons: actions.length
          ? actions.map((a) => ({ id: newWidgetId('btn'), label: a.replace(/_/g, ' '), action: 'pack-action' as const, target: `${packName}:${a}` }))
          : [{ id: newWidgetId('btn'), label: `Open ${label}`, action: 'command' as const, target: `open-pack:${packName}` }],
      }));
    } else if (node.type === 'file' && node.file && !seenNotes.has(node.file)) {
      seenNotes.add(node.file);
      if (/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(node.file)) {
        placeHalf(createDefaultWidget('picture', { id: newWidgetId('leg'), title: label, h: 4, picturePath: node.file }));
      } else if (/\.(view\.json|base)$/i.test(node.file)) {
        placeHalf(createDefaultWidget('table', { id: newWidgetId('leg'), title: label, h: 4, data: { source: 'view', viewPath: node.file, limit: 20 } }));
      } else {
        placeHalf(createDefaultWidget('note', { id: newWidgetId('leg'), title: label, h: 4, notePath: node.file }));
      }
    } else if (node.type === 'text' && node.text) {
      placeHalf(createDefaultWidget('text', { id: newWidgetId('leg'), title: label, h: 3, markdown: node.text }));
    }
  }

  if (!widgets.length) {
    widgets.push(
      createDefaultWidget('tasks', { id: newWidgetId('leg'), title: 'Open tasks', x: 0, y: 0, w: 6, h: 4 }),
      createDefaultWidget('recent', { id: newWidgetId('leg'), title: 'Recent changes', x: 6, y: 0, w: 6, h: 4 }),
    );
  }

  return {
    version: 1,
    widgets,
    filters: { ...EMPTY_DASH_FILTERS },
  };
}
