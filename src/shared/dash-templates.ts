// Eight job-based dashboard templates with real widgets, fitted strictly to properties and
// sources the vault actually has. When a template isn't sure of a property or folder/tag
// (for example money, deals, clients or goals), the widget asks "Choose what to count"
// instead of inventing meaning from unrelated properties like `version: 1`.

import { isEmpty, readDate, type ViewNote, type ViewRow, type ViewSource } from './views';
import {
  createDefaultWidget,
  EMPTY_DASH_FILTERS,
  newWidgetId,
  type DashboardV2,
  type DashboardWidget,
} from './dash-widgets';

export type DashTemplateId =
  | 'my-day'
  | 'team-week'
  | 'project-status'
  | 'sales-pipeline'
  | 'client-work'
  | 'money'
  | 'meetings'
  | 'goals';

export interface DashTemplateInfo {
  id: DashTemplateId;
  name: string;
  description: string;
  needsLine?: string;
}

export const DASH_TEMPLATES: DashTemplateInfo[] = [
  { id: 'my-day', name: 'My day', description: 'What is due today, quick capture, upcoming dates and recent notes.' },
  { id: 'team-week', name: 'Team week', description: 'Who has how much work this week, late tasks and the shared calendar.' },
  { id: 'project-status', name: 'Project status', description: 'Active projects, completion progress, status breakdown and timeline.' },
  { id: 'sales-pipeline', name: 'Sales pipeline', description: 'Deals by stage, pipeline value, deal board and lead capture.', needsLine: 'Needs a Deals folder or stage property' },
  { id: 'client-work', name: 'Client work', description: 'Client deliverables, owner workload, upcoming milestones and notes.', needsLine: 'Needs a Clients folder or client property' },
  { id: 'money', name: 'Money in and out', description: 'Spending and income totals, category breakdown, trend over time and ledger.', needsLine: 'Needs notes with an amount property' },
  { id: 'meetings', name: 'Meeting follow-ups', description: 'Open actions from meetings, who owns them and recent meeting notes.', needsLine: 'Needs a Meetings folder or #meeting tag' },
  { id: 'goals', name: 'Goals', description: 'Goal progress, status mix, target dates and next steps.', needsLine: 'Needs a Goals folder or #goal tag' },
];

/** When a template cannot fill some widgets from the person's notes yet, return one concise line
 *  saying what it needs (never repeating "Choose data" four times). Null when ready to use live. */
export function templateNeedsSummary(id: DashTemplateId, v2: DashboardV2): string | null {
  const unready = v2.widgets.filter((w) => w.needsSetup);
  if (!unready.length) return null;
  const info = DASH_TEMPLATES.find((t) => t.id === id);
  return info?.needsLine || unready[0].setupHint || 'Pick your source folder or property after opening';
}

export interface TemplateVaultContext {
  notes: readonly ViewNote[];
  folders: readonly string[];
  tags: readonly string[];
}

// ── Strict property & source certainty checks (never invent meaning from unrelated fields) ──────────────────────────

const MONEY_PROP_ALLOW = new Set([
  'amount',
  'total',
  'cost',
  'price',
  'value',
  'fee',
  'fees',
  'paid',
  'income',
  'spend',
  'spent',
  'expense',
  'expenses',
  'invoice',
  'budget',
  'revenue',
  'worth',
  'deal_value',
  'dealvalue',
  'subtotal',
  'balance',
  'payment',
  'rate',
  'estimate',
  'quote',
  'net',
  'gross',
]);

const NON_MONEY_PROP_DENY = new Set([
  'version',
  'schema',
  'order',
  'index',
  'priority',
  'rating',
  'id',
  'port',
  'year',
  'month',
  'day',
  'count',
  'qty',
  'quantity',
  'line',
  'lines',
  'words',
  'progress',
  'percent',
]);

const MONEY_VALUE_RE = /^[-+]?\s*(?:AU|US|NZ|UK|CA)?\s*[$£€]?\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*$/;

function normKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/** True only for property names that genuinely denote money or monetary value (never `version`, `order`, etc.). */
export function isMoneyPropName(key: string): boolean {
  const n = normKey(key);
  if (!n || NON_MONEY_PROP_DENY.has(n)) return false;
  if (MONEY_PROP_ALLOW.has(n)) return true;
  // Also allow clear compound names like `total_cost`, `invoice_amount`, `monthly_budget`, `deal_value`.
  return /(?:^|_)(amount|total|cost|price|value|fee|fees|paid|income|spend|spent|expense|invoice|budget|revenue|worth|payment|quote|subtotal|balance)$/.test(n);
}

/** True when a property value looks like a real numeric/currency figure (not booleans, dates or prose). */
export function isMoneyLikeValue(raw: unknown): boolean {
  if (typeof raw === 'number') return Number.isFinite(raw);
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s || /^\d{4}-\d{2}-\d{2}/.test(s)) return false;
    return MONEY_VALUE_RE.test(s);
  }
  return false;
}

function findMatchingFolder(folders: readonly string[], pattern: RegExp): string | undefined {
  const matches = folders.filter((f) => pattern.test(f)).sort((a, b) => a.length - b.length);
  return matches[0];
}

function findMatchingTag(tags: readonly string[], pattern: RegExp): string | undefined {
  return tags.find((t) => pattern.test(t.replace(/^#/, '')));
}

function notesForSource(notes: readonly ViewNote[], source: ViewSource): ViewNote[] {
  return notes.filter((n) => {
    if (source.kind === 'folder' && source.value) return n.path.startsWith(`${source.value}/`);
    if (source.kind === 'tag' && source.value) {
      const want = source.value.toLowerCase();
      return n.tags.some((t) => {
        const clean = t.replace(/^#/, '').toLowerCase();
        return clean === want || clean.startsWith(`${want}/`);
      });
    }
    return true;
  });
}

/** Return a dedicated folder or tag source ONLY when it exists AND has at least one note. Never falls back to 'all'. */
function findTopicSource(ctx: TemplateVaultContext, folderRe: RegExp, tagRe: RegExp): ViewSource | null {
  const folder = findMatchingFolder(ctx.folders, folderRe);
  if (folder) {
    const src: ViewSource = { kind: 'folder', value: folder };
    if (notesForSource(ctx.notes, src).length > 0) return src;
  }
  const tag = findMatchingTag(ctx.tags, tagRe);
  if (tag) {
    const src: ViewSource = { kind: 'tag', value: tag.replace(/^#/, '') };
    if (notesForSource(ctx.notes, src).length > 0) return src;
  }
  return null;
}

function toSampleRows(notes: readonly ViewNote[]): ViewRow[] {
  return notes.slice(0, 500).map((n) => ({
    path: n.path,
    title: n.label || n.title,
    folder: n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : '',
    mtime: n.mtime,
    tags: n.tags,
    props: n.props ?? {},
  }));
}

/**
 * Detect a money property only when its name is an explicit money name AND at least `minNotes`
 * (default 2) distinct notes have money-like values on that property. Never falls back to arbitrary numbers.
 */
export function detectMoneyProp(
  rows: readonly ViewRow[],
  preferred: readonly string[] = ['amount', 'total', 'cost', 'price', 'value', 'fee', 'paid', 'income', 'spend', 'spent', 'invoice', 'budget'],
  minNotes = 2,
): string | undefined {
  const counts = new Map<string, { key: string; hits: number }>();
  for (const row of rows) {
    for (const [k, v] of Object.entries(row.props)) {
      if (!isMoneyPropName(k)) continue;
      if (!isMoneyLikeValue(v)) continue;
      const nk = normKey(k);
      const entry = counts.get(nk) ?? { key: k, hits: 0 };
      entry.hits++;
      counts.set(nk, entry);
    }
  }
  for (const pref of preferred) {
    const hit = counts.get(normKey(pref));
    if (hit && hit.hits >= minNotes) return hit.key;
  }
  let best: { key: string; hits: number } | undefined;
  for (const entry of counts.values()) {
    if (entry.hits >= minNotes && (!best || entry.hits > best.hits)) best = entry;
  }
  return best?.key;
}

/**
 * Detect a named property only when it matches one of the explicit preferred names AND is non-empty
 * on at least `minNotes` notes. Never falls back to an unrelated property.
 */
export function detectNamedProp(rows: readonly ViewRow[], preferred: readonly string[], minNotes = 2): string | undefined {
  const counts = new Map<string, { key: string; hits: number }>();
  const wanted = new Set(preferred.map(normKey));
  for (const row of rows) {
    for (const [k, v] of Object.entries(row.props)) {
      const nk = normKey(k);
      if (!wanted.has(nk) || isEmpty(v)) continue;
      const entry = counts.get(nk) ?? { key: k, hits: 0 };
      entry.hits++;
      counts.set(nk, entry);
    }
  }
  for (const pref of preferred) {
    const hit = counts.get(normKey(pref));
    if (hit && hit.hits >= minNotes) return hit.key;
  }
  return undefined;
}

/**
 * Detect a date property only when its name matches `preferred` AND at least `minNotes` notes
 * have a real parseable date on it. Never falls back to an unrelated property.
 */
export function detectDateProp(rows: readonly ViewRow[], preferred: readonly string[], minNotes = 2): string | undefined {
  const counts = new Map<string, { key: string; hits: number }>();
  const wanted = new Set(preferred.map(normKey));
  for (const row of rows) {
    for (const [k, v] of Object.entries(row.props)) {
      const nk = normKey(k);
      if (!wanted.has(nk) || isEmpty(v)) continue;
      if (!readDate(v)) continue;
      const entry = counts.get(nk) ?? { key: k, hits: 0 };
      entry.hits++;
      counts.set(nk, entry);
    }
  }
  for (const pref of preferred) {
    const hit = counts.get(normKey(pref));
    if (hit && hit.hits >= minNotes) return hit.key;
  }
  return undefined;
}

/** Build a ready-to-use 12-column widget dashboard from a template, fitted honestly to the vault's actual notes. */
export function buildTemplateDashboard(id: DashTemplateId, ctx: TemplateVaultContext): DashboardV2 {
  const w = (kind: DashboardWidget['kind'], patch: Partial<DashboardWidget>): DashboardWidget =>
    createDefaultWidget(kind, { id: newWidgetId(id.slice(0, 3)), ...patch });

  switch (id) {
    case 'my-day': {
      return {
        version: 1,
        templateId: id,
        filters: { ...EMPTY_DASH_FILTERS },
        widgets: [
          w('number', { title: 'Due today', x: 0, y: 0, w: 3, h: 2, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'today', measure: 'count' } }),
          w('number', { title: 'Late', x: 3, y: 0, w: 3, h: 2, lowerIsBetter: true, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', measure: 'count' } }),
          w('number', { title: 'Open tasks', x: 6, y: 0, w: 3, h: 2, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'any', measure: 'count' } }),
          w('buttons', {
            title: 'Quick actions',
            x: 9,
            y: 0,
            w: 3,
            h: 2,
            buttons: [
              { id: newWidgetId('btn'), label: 'New note', action: 'new-note', tone: 'primary' },
              { id: newWidgetId('btn'), label: 'Today’s note', action: 'command', target: 'daily' },
            ],
          }),
          w('tasks', { title: 'Focus tasks', x: 0, y: 2, w: 7, h: 10, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'any', limit: 10 } }),
          w('capture', { title: 'Quick capture', x: 7, y: 2, w: 5, h: 3, captureKind: 'task' }),
          w('upcoming', { title: 'Upcoming dates', x: 7, y: 5, w: 5, h: 7, data: { source: 'tasks', taskStatus: 'open', limit: 7 } }),
          w('recent', { title: 'Recent changes', x: 0, y: 12, w: 12, h: 4, data: { source: 'notes', noteSource: { kind: 'all' }, limit: 6 } }),
        ],
      };
    }

    case 'team-week': {
      return {
        version: 1,
        templateId: id,
        filters: { datePreset: 'week' },
        widgets: [
          w('number', { title: 'Open this week', x: 0, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'any', measure: 'count' } }),
          w('number', { title: 'Late tasks', x: 4, y: 0, w: 4, h: 2, ignoreFilters: true, lowerIsBetter: true, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', measure: 'count' } }),
          w('number', { title: 'Completed', x: 8, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'done', taskWhen: 'any', measure: 'count' } }),
          w('workload', { title: 'People and workload', x: 0, y: 2, w: 6, h: 6, data: { source: 'tasks', taskStatus: 'open' } }),
          w('chart', { title: 'Tasks by project', x: 6, y: 2, w: 6, h: 6, chartType: 'bar', data: { source: 'tasks', taskStatus: 'open', groupBy: 'project', measure: 'count' } }),
          w('tasks', { title: 'This week’s tasks', x: 0, y: 8, w: 6, h: 7, data: { source: 'tasks', taskStatus: 'open', limit: 15 } }),
          w('calendar', { title: 'Team calendar', x: 6, y: 8, w: 6, h: 7, ignoreFilters: true, data: { source: 'tasks', taskStatus: 'open', dateProp: 'due' } }),
        ],
      };
    }

    case 'project-status': {
      return {
        version: 1,
        templateId: id,
        filters: { ...EMPTY_DASH_FILTERS },
        widgets: [
          w('number', { title: 'Projects', x: 0, y: 0, w: 3, h: 2, data: { source: 'projects', measure: 'count' } }),
          w('number', { title: 'Open tasks', x: 3, y: 0, w: 3, h: 2, data: { source: 'tasks', taskStatus: 'open', measure: 'count' } }),
          w('number', { title: 'Late tasks', x: 6, y: 0, w: 3, h: 2, lowerIsBetter: true, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', measure: 'count' } }),
          w('progress', { title: 'Overall completion', x: 9, y: 0, w: 3, h: 2, progressStyle: 'rings', data: { source: 'tasks', taskStatus: 'all' } }),
          w('chart', { title: 'Projects by status', x: 0, y: 2, w: 5, h: 5, chartType: 'donut', data: { source: 'projects', groupBy: 'status', measure: 'count' } }),
          w('progress', { title: 'Progress by project', x: 5, y: 2, w: 7, h: 5, data: { source: 'tasks', taskStatus: 'all', groupBy: 'project' } }),
          w('table', { title: 'Projects overview', x: 0, y: 7, w: 7, h: 5, data: { source: 'projects', columns: ['status', 'health', 'owner', 'due'], limit: 15 } }),
          w('upcoming', { title: 'Upcoming deadlines', x: 7, y: 7, w: 5, h: 5, data: { source: 'projects', dateProp: 'due', limit: 10 } }),
          w('timeline', { title: 'Project timeline', x: 0, y: 12, w: 12, h: 5, data: { source: 'projects', dateProp: 'due', groupBy: 'status' } }),
        ],
      };
    }

    case 'sales-pipeline': {
      const topicSource = findTopicSource(ctx, /sales|deals|pipeline|leads|crm|opportunities|quotes/i, /sales|deal|pipeline|lead|quote/i);
      const candidateNotes = topicSource ? notesForSource(ctx.notes, topicSource) : ctx.notes;
      const rows = toSampleRows(candidateNotes);
      const explicitStageProp = detectNamedProp(rows, ['stage', 'deal_stage', 'pipeline_stage'], 2);
      const stageProp = topicSource
        ? detectNamedProp(rows, ['stage', 'deal_stage', 'pipeline_stage', 'status', 'phase', 'state'], 2)
        : explicitStageProp;
      const valueProp = (topicSource || explicitStageProp)
        ? detectMoneyProp(rows, ['value', 'deal_value', 'amount', 'worth', 'quote', 'budget', 'price', 'total', 'fee'], 2)
        : undefined;
      const closeProp = (topicSource || explicitStageProp)
        ? detectDateProp(rows, ['close', 'close_date', 'expected_close', 'due', 'date'], 2)
        : undefined;
      const hasDeals = !!topicSource || !!explicitStageProp;
      const noteSource: ViewSource = topicSource ?? { kind: 'all' };
      const stageFilter = !topicSource && explicitStageProp ? [{ prop: explicitStageProp, op: 'not-empty' as const }] : undefined;
      const folderTarget = topicSource?.kind === 'folder' ? topicSource.value : undefined;

      if (!hasDeals) {
        return {
          version: 1,
          templateId: id,
          filters: { ...EMPTY_DASH_FILTERS },
          widgets: [
            w('number', {
              title: 'Pipeline value',
              x: 0,
              y: 0,
              w: 4,
              h: 2,
              needsSetup: true,
              setupHint: 'Pick your deals folder, tag or value property.',
              data: { source: 'notes', noteSource: { kind: 'all' }, measure: 'sum' },
            }),
            w('number', {
              title: 'Open deals',
              x: 4,
              y: 0,
              w: 4,
              h: 2,
              needsSetup: true,
              setupHint: 'Pick which notes count as deals.',
              data: { source: 'notes', noteSource: { kind: 'all' }, measure: 'count' },
            }),
            w('number', { title: 'Follow-up tasks', x: 8, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'open', measure: 'count' } }),
            w('chart', {
              title: 'Deals by stage',
              x: 0,
              y: 2,
              w: 6,
              h: 5,
              chartType: 'bar',
              needsSetup: true,
              setupHint: 'Pick your deal notes and stage property.',
              data: { source: 'notes', noteSource: { kind: 'all' }, groupBy: 'stage', measure: 'count' },
            }),
            w('capture', { title: 'Add a lead or follow-up', x: 6, y: 2, w: 6, h: 3, captureKind: 'note' }),
            w('buttons', {
              title: 'Sales actions',
              x: 6,
              y: 5,
              w: 6,
              h: 2,
              buttons: [{ id: newWidgetId('btn'), label: 'New deal note', action: 'new-note', tone: 'primary' }],
            }),
            w('tasks', { title: 'Follow-up tasks', x: 0, y: 7, w: 7, h: 5, data: { source: 'tasks', taskStatus: 'open', limit: 15 } }),
            w('recent', { title: 'Recent notes', x: 7, y: 7, w: 5, h: 5, data: { source: 'notes', noteSource: { kind: 'all' }, limit: 10 } }),
          ],
        };
      }

      const measure = valueProp ? 'sum' : 'count';
      return {
        version: 1,
        templateId: id,
        filters: { ...EMPTY_DASH_FILTERS },
        widgets: [
          w('number', {
            title: 'Open deals',
            x: 0,
            y: 0,
            w: 4,
            h: 2,
            data: { source: 'notes', noteSource, ...(stageFilter ? { filters: stageFilter } : {}), measure: 'count', ...(closeProp ? { dateProp: closeProp } : {}) },
          }),
          w('number', {
            title: 'Pipeline value',
            x: 4,
            y: 0,
            w: 4,
            h: 2,
            ...(valueProp
              ? {
                  prefix: '$',
                  data: { source: 'notes', noteSource, ...(stageFilter ? { filters: stageFilter } : {}), measure: 'sum', measureProp: valueProp, ...(closeProp ? { dateProp: closeProp } : {}) },
                }
              : {
                  needsSetup: true,
                  setupHint: 'Pick the value property on your deal notes.',
                  data: { source: 'notes', noteSource, measure: 'sum' },
                }),
          }),
          w('number', {
            title: valueProp ? 'Average deal' : 'Follow-up tasks',
            x: 8,
            y: 0,
            w: 4,
            h: 2,
            prefix: valueProp ? '$' : undefined,
            data: valueProp
              ? { source: 'notes', noteSource, ...(stageFilter ? { filters: stageFilter } : {}), measure: 'average', measureProp: valueProp, ...(closeProp ? { dateProp: closeProp } : {}) }
              : { source: 'tasks', taskStatus: 'open', measure: 'count' },
          }),
          w('chart', {
            title: valueProp ? 'Value by stage' : 'Deals by stage',
            x: 0,
            y: 2,
            w: 6,
            h: 5,
            chartType: 'bar',
            ...(valueProp ? { prefix: '$' } : {}),
            ...(stageProp
              ? {
                  data: { source: 'notes', noteSource, ...(stageFilter ? { filters: stageFilter } : {}), groupBy: stageProp, measure, measureProp: valueProp },
                }
              : {
                  needsSetup: true,
                  setupHint: 'Pick the stage property on your deal notes.',
                  data: { source: 'notes', noteSource, measure: 'count' },
                }),
          }),
          w('capture', { title: 'Add a lead or follow-up', x: 6, y: 2, w: 6, h: 3, captureKind: 'note' }),
          w('buttons', {
            title: 'Sales actions',
            x: 6,
            y: 5,
            w: 6,
            h: 2,
            buttons: [
              { id: newWidgetId('btn'), label: 'New deal note', action: 'new-note', target: folderTarget, tone: 'primary' },
            ],
          }),
          w('board', {
            title: 'Pipeline board',
            x: 0,
            y: 7,
            w: 12,
            h: 5,
            ...(stageProp
              ? { data: { source: 'notes', noteSource, ...(stageFilter ? { filters: stageFilter } : {}), groupBy: stageProp } }
              : { needsSetup: true, setupHint: 'Pick the stage property for board columns.', data: { source: 'notes', noteSource } }),
          }),
          w('table', {
            title: 'All deals',
            x: 0,
            y: 12,
            w: 12,
            h: 5,
            data: {
              source: 'notes',
              noteSource,
              ...(stageFilter ? { filters: stageFilter } : {}),
              columns: [...(stageProp ? [stageProp] : []), ...(valueProp ? [valueProp] : []), 'owner', ...(closeProp ? [closeProp] : [])],
              limit: 20,
            },
          }),
        ],
      };
    }

    case 'client-work': {
      const topicSource = findTopicSource(ctx, /clients?|customers?|accounts?|engagements?/i, /client|customer|account/i);
      const allRows = toSampleRows(ctx.notes);
      const clientProp = !topicSource ? detectNamedProp(allRows, ['client', 'customer', 'account'], 2) : undefined;
      const hasClients = !!topicSource || !!clientProp;
      const noteSource: ViewSource = topicSource ?? { kind: 'all' };
      const clientFilter = !topicSource && clientProp ? [{ prop: clientProp, op: 'not-empty' as const }] : undefined;
      const rows = topicSource ? toSampleRows(notesForSource(ctx.notes, topicSource)) : allRows;
      const statusProp = hasClients ? detectNamedProp(rows, ['status', 'stage', 'health'], 2) : undefined;
      const dueProp = hasClients ? detectDateProp(rows, ['due', 'deadline', 'date'], 2) : undefined;

      if (!hasClients) {
        return {
          version: 1,
          templateId: id,
          filters: { ...EMPTY_DASH_FILTERS },
          widgets: [
            w('number', {
              title: 'Client items',
              x: 0,
              y: 0,
              w: 4,
              h: 2,
              needsSetup: true,
              setupHint: 'Pick your clients folder, tag or client property.',
              data: { source: 'notes', noteSource: { kind: 'all' }, measure: 'count' },
            }),
            w('number', { title: 'Open tasks', x: 4, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'open', measure: 'count' } }),
            w('number', { title: 'Late', x: 8, y: 0, w: 4, h: 2, lowerIsBetter: true, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', measure: 'count' } }),
            w('workload', { title: 'Team workload', x: 0, y: 2, w: 6, h: 5, data: { source: 'tasks', taskStatus: 'open' } }),
            w('upcoming', { title: 'Upcoming dates', x: 6, y: 2, w: 6, h: 5, data: { source: 'tasks', taskStatus: 'open', limit: 12 } }),
            w('board', {
              title: 'Client work board',
              x: 0,
              y: 7,
              w: 7,
              h: 5,
              needsSetup: true,
              setupHint: 'Pick your client notes and status property.',
              data: { source: 'notes', noteSource: { kind: 'all' }, groupBy: 'status' },
            }),
            w('recent', { title: 'Recent notes', x: 7, y: 7, w: 5, h: 5, data: { source: 'notes', noteSource: { kind: 'all' }, limit: 10 } }),
          ],
        };
      }

      return {
        version: 1,
        templateId: id,
        filters: { ...EMPTY_DASH_FILTERS },
        widgets: [
          w('number', {
            title: 'Client items',
            x: 0,
            y: 0,
            w: 4,
            h: 2,
            data: { source: 'notes', noteSource, ...(clientFilter ? { filters: clientFilter } : {}), measure: 'count' },
          }),
          w('number', { title: 'Open tasks', x: 4, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'open', measure: 'count' } }),
          w('number', { title: 'Late', x: 8, y: 0, w: 4, h: 2, lowerIsBetter: true, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', measure: 'count' } }),
          w('workload', { title: 'Team workload', x: 0, y: 2, w: 6, h: 5, data: { source: 'tasks', taskStatus: 'open' } }),
          w('upcoming', {
            title: dueProp ? 'Client deadlines' : 'Upcoming dates',
            x: 6,
            y: 2,
            w: 6,
            h: 5,
            data: dueProp
              ? { source: 'notes', noteSource, ...(clientFilter ? { filters: clientFilter } : {}), dateProp: dueProp, limit: 12 }
              : { source: 'tasks', taskStatus: 'open', limit: 12 },
          }),
          w('board', {
            title: 'Client work board',
            x: 0,
            y: 7,
            w: 8,
            h: 5,
            ...(statusProp
              ? { data: { source: 'notes', noteSource, ...(clientFilter ? { filters: clientFilter } : {}), groupBy: statusProp } }
              : { needsSetup: true, setupHint: 'Pick the status property on your client notes.', data: { source: 'notes', noteSource } }),
          }),
          w('recent', {
            title: 'Recent client notes',
            x: 8,
            y: 7,
            w: 4,
            h: 5,
            data: { source: 'notes', noteSource, ...(clientFilter ? { filters: clientFilter } : {}), limit: 10 },
          }),
        ],
      };
    }

    case 'money': {
      const topicSource = findTopicSource(ctx, /finance|money|budget|expenses?|invoices?|payments?|spending/i, /finance|money|budget|expense|invoice|spending/i);
      const candidateNotes = topicSource ? notesForSource(ctx.notes, topicSource) : ctx.notes;
      const rows = toSampleRows(candidateNotes);
      // Strict money check: money-like property name AND money-like values on at least 2 notes.
      const amountProp = detectMoneyProp(
        rows,
        ['amount', 'total', 'cost', 'price', 'value', 'fee', 'paid', 'income', 'spend', 'spent', 'expense', 'invoice', 'budget'],
        2,
      );
      const noteSource: ViewSource = topicSource ?? { kind: 'all' };
      const moneyFilter = !topicSource && amountProp ? [{ prop: amountProp, op: 'not-empty' as const }] : undefined;
      const moneyRows = !topicSource && amountProp ? rows.filter((r) => isMoneyLikeValue(r.props[amountProp])) : rows;
      const catProp = amountProp ? detectNamedProp(moneyRows, ['category', 'expense_category', 'type', 'account', 'vendor', 'payee', 'status'], 2) : undefined;
      const dateProp = amountProp ? detectDateProp(moneyRows, ['date', 'paid', 'paid_date', 'invoice_date', 'due', 'month'], 2) : undefined;

      if (!amountProp) {
        return {
          version: 1,
          templateId: id,
          filters: { ...EMPTY_DASH_FILTERS },
          widgets: [
            w('number', {
              title: 'Total amount',
              x: 0,
              y: 0,
              w: 4,
              h: 2,
              needsSetup: true,
              setupHint: 'Pick a folder, tag and money property to total.',
              data: { source: 'notes', noteSource, measure: 'sum' },
            }),
            w('number', {
              title: 'Average entry',
              x: 4,
              y: 0,
              w: 4,
              h: 2,
              needsSetup: true,
              setupHint: 'Pick which property holds each amount.',
              data: { source: 'notes', noteSource, measure: 'average' },
            }),
            w('number', { title: 'Open tasks', x: 8, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'open', measure: 'count' } }),
            w('chart', {
              title: 'By category',
              x: 0,
              y: 2,
              w: 6,
              h: 5,
              chartType: 'donut',
              needsSetup: true,
              setupHint: 'Pick your finance notes, category and amount property.',
              data: { source: 'notes', noteSource, groupBy: 'category', measure: 'sum' },
            }),
            w('chart', {
              title: 'Over time',
              x: 6,
              y: 2,
              w: 6,
              h: 5,
              chartType: 'area',
              needsSetup: true,
              setupHint: 'Pick a date property and an amount property.',
              data: { source: 'notes', noteSource, groupBy: 'date', measure: 'sum' },
            }),
            w('upcoming', { title: 'Upcoming dates', x: 0, y: 7, w: 7, h: 4, data: { source: 'tasks', taskStatus: 'open', limit: 10 } }),
            w('capture', { title: 'Log an item', x: 7, y: 7, w: 5, h: 4, captureKind: 'note' }),
          ],
        };
      }

      return {
        version: 1,
        templateId: id,
        filters: { datePreset: 'fy' },
        widgets: [
          w('number', {
            title: 'Total amount',
            x: 0,
            y: 0,
            w: 4,
            h: 2,
            prefix: '$',
            data: { source: 'notes', noteSource, ...(moneyFilter ? { filters: moneyFilter } : {}), measure: 'sum', measureProp: amountProp, ...(dateProp ? { dateProp } : {}) },
          }),
          w('number', {
            title: 'Average entry',
            x: 4,
            y: 0,
            w: 4,
            h: 2,
            prefix: '$',
            data: { source: 'notes', noteSource, ...(moneyFilter ? { filters: moneyFilter } : {}), measure: 'average', measureProp: amountProp, ...(dateProp ? { dateProp } : {}) },
          }),
          w('number', {
            title: 'Largest entry',
            x: 8,
            y: 0,
            w: 4,
            h: 2,
            prefix: '$',
            data: { source: 'notes', noteSource, ...(moneyFilter ? { filters: moneyFilter } : {}), measure: 'max', measureProp: amountProp, ...(dateProp ? { dateProp } : {}) },
          }),
          w('chart', {
            title: 'By category',
            x: 0,
            y: 2,
            w: 6,
            h: 5,
            chartType: 'donut',
            prefix: '$',
            ...(catProp
              ? { data: { source: 'notes', noteSource, ...(moneyFilter ? { filters: moneyFilter } : {}), groupBy: catProp, measure: 'sum', measureProp: amountProp, ...(dateProp ? { dateProp } : {}) } }
              : { needsSetup: true, setupHint: 'Pick a category property to group spending.', data: { source: 'notes', noteSource, measure: 'sum', measureProp: amountProp } }),
          }),
          w('chart', {
            title: 'Over time',
            x: 6,
            y: 2,
            w: 6,
            h: 5,
            chartType: 'area',
            prefix: '$',
            ...(dateProp
              ? { data: { source: 'notes', noteSource, ...(moneyFilter ? { filters: moneyFilter } : {}), groupBy: dateProp, measure: 'sum', measureProp: amountProp, dateProp } }
              : { needsSetup: true, setupHint: 'Pick a date property to plot over time.', data: { source: 'notes', noteSource, measure: 'sum', measureProp: amountProp } }),
          }),
          w('table', {
            title: 'Money ledger',
            x: 0,
            y: 7,
            w: 8,
            h: 5,
            data: {
              source: 'notes',
              noteSource,
              ...(moneyFilter ? { filters: moneyFilter } : {}),
              columns: [...(dateProp ? [dateProp] : []), ...(catProp ? [catProp] : []), amountProp, 'status'],
              ...(dateProp ? { dateProp } : {}),
              limit: 20,
            },
          }),
          w('capture', { title: 'Log an item', x: 8, y: 7, w: 4, h: 5, captureKind: 'note' }),
        ],
      };
    }

    case 'meetings': {
      const topicSource = findTopicSource(ctx, /meetings?|standups?|notes\/meetings/i, /meeting|standup|minutes/i);
      const folderTarget = topicSource?.kind === 'folder' ? topicSource.value : undefined;
      return {
        version: 1,
        templateId: id,
        filters: { ...EMPTY_DASH_FILTERS },
        widgets: [
          w('number', { title: 'Open follow-ups', x: 0, y: 0, w: 3, h: 2, data: { source: 'tasks', taskStatus: 'open', measure: 'count' } }),
          w('number', { title: 'Late actions', x: 3, y: 0, w: 3, h: 2, lowerIsBetter: true, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', measure: 'count' } }),
          w('number', {
            title: 'Meeting notes',
            x: 6,
            y: 0,
            w: 3,
            h: 2,
            ...(topicSource
              ? { data: { source: 'notes', noteSource: topicSource, measure: 'count' } }
              : { needsSetup: true, setupHint: 'Pick your meetings folder or #meeting tag.', data: { source: 'notes', noteSource: { kind: 'all' }, measure: 'count' } }),
          }),
          w('buttons', {
            title: 'Meetings',
            x: 9,
            y: 0,
            w: 3,
            h: 2,
            buttons: [
              { id: newWidgetId('btn'), label: 'New meeting note', action: 'new-note', target: folderTarget, tags: ['meeting'], tone: 'primary' },
            ],
          }),
          w('tasks', { title: 'Action items', x: 0, y: 2, w: 7, h: 6, data: { source: 'tasks', taskStatus: 'open', limit: 15 } }),
          w('workload', { title: 'Actions by owner', x: 7, y: 2, w: 5, h: 6, data: { source: 'tasks', taskStatus: 'open' } }),
          w('recent', {
            title: topicSource ? 'Recent meeting notes' : 'Recent notes',
            x: 0,
            y: 8,
            w: 12,
            h: 4,
            data: { source: 'notes', noteSource: topicSource ?? { kind: 'all' }, limit: 10 },
          }),
        ],
      };
    }

    case 'goals': {
      const topicSource = findTopicSource(ctx, /goals?|okrs?|objectives?|targets?/i, /goal|okr|objective/i);
      const allRows = toSampleRows(ctx.notes);
      const goalProp = !topicSource ? detectNamedProp(allRows, ['goal', 'objective', 'okr', 'key_result'], 2) : undefined;
      const hasGoals = !!topicSource || !!goalProp;
      const noteSource: ViewSource = topicSource ?? { kind: 'all' };
      const goalFilter = !topicSource && goalProp ? [{ prop: goalProp, op: 'not-empty' as const }] : undefined;
      const rows = topicSource ? toSampleRows(notesForSource(ctx.notes, topicSource)) : allRows;
      const statusProp = hasGoals ? detectNamedProp(rows, ['status', 'health', 'stage'], 2) : undefined;
      const dueProp = hasGoals ? detectDateProp(rows, ['due', 'target_date', 'deadline', 'date'], 2) : undefined;

      if (!hasGoals) {
        return {
          version: 1,
          templateId: id,
          filters: { ...EMPTY_DASH_FILTERS },
          widgets: [
            w('number', {
              title: 'Active goals',
              x: 0,
              y: 0,
              w: 4,
              h: 2,
              needsSetup: true,
              setupHint: 'Pick your goals folder, tag or saved view.',
              data: { source: 'notes', noteSource: { kind: 'all' }, measure: 'count' },
            }),
            w('progress', { title: 'Task completion', x: 4, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'all' } }),
            w('number', { title: 'Open tasks', x: 8, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'open', measure: 'count' } }),
            w('chart', {
              title: 'Goals by status',
              x: 0,
              y: 2,
              w: 5,
              h: 5,
              chartType: 'donut',
              needsSetup: true,
              setupHint: 'Pick your goal notes and status property.',
              data: { source: 'notes', noteSource: { kind: 'all' }, groupBy: 'status', measure: 'count' },
            }),
            w('progress', { title: 'Progress by project', x: 5, y: 2, w: 7, h: 5, data: { source: 'tasks', taskStatus: 'all', groupBy: 'project' } }),
            w('tasks', { title: 'Next steps', x: 0, y: 7, w: 7, h: 5, data: { source: 'tasks', taskStatus: 'open', limit: 15 } }),
            w('upcoming', { title: 'Upcoming dates', x: 7, y: 7, w: 5, h: 5, data: { source: 'tasks', taskStatus: 'open', limit: 10 } }),
          ],
        };
      }

      return {
        version: 1,
        templateId: id,
        filters: { ...EMPTY_DASH_FILTERS },
        widgets: [
          w('number', {
            title: 'Active goals',
            x: 0,
            y: 0,
            w: 4,
            h: 2,
            data: { source: 'notes', noteSource, ...(goalFilter ? { filters: goalFilter } : {}), measure: 'count' },
          }),
          w('progress', {
            title: 'Overall progress',
            x: 4,
            y: 0,
            w: 4,
            h: 2,
            data: { source: 'notes', noteSource, ...(goalFilter ? { filters: goalFilter } : {}) },
          }),
          w('number', { title: 'Open milestones', x: 8, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'open', measure: 'count' } }),
          w('chart', {
            title: 'Goals by status',
            x: 0,
            y: 2,
            w: 5,
            h: 5,
            chartType: 'donut',
            ...(statusProp
              ? { data: { source: 'notes', noteSource, ...(goalFilter ? { filters: goalFilter } : {}), groupBy: statusProp, measure: 'count' } }
              : { needsSetup: true, setupHint: 'Pick the status property on your goal notes.', data: { source: 'notes', noteSource } }),
          }),
          w('progress', {
            title: 'Progress breakdown',
            x: 5,
            y: 2,
            w: 7,
            h: 5,
            data: { source: 'notes', noteSource, ...(goalFilter ? { filters: goalFilter } : {}), ...(statusProp ? { groupBy: statusProp } : {}) },
          }),
          ...(dueProp
            ? [
                w('timeline', {
                  title: 'Goal timeline',
                  x: 0,
                  y: 7,
                  w: 12,
                  h: 5,
                  data: { source: 'notes', noteSource, ...(goalFilter ? { filters: goalFilter } : {}), dateProp: dueProp, ...(statusProp ? { groupBy: statusProp } : {}) },
                }),
              ]
            : []),
          w('tasks', { title: 'Next steps', x: 0, y: dueProp ? 12 : 7, w: 6, h: 5, data: { source: 'tasks', taskStatus: 'open', limit: 15 } }),
          w('table', {
            title: 'Goals table',
            x: 6,
            y: dueProp ? 12 : 7,
            w: 6,
            h: 5,
            data: {
              source: 'notes',
              noteSource,
              ...(goalFilter ? { filters: goalFilter } : {}),
              columns: [...(statusProp ? [statusProp] : []), 'owner', 'progress', ...(dueProp ? [dueProp] : [])],
              limit: 20,
            },
          }),
        ],
      };
    }
  }
}
