// A dashboard and its spatial canvas are two readings of the same portable board.
import { MODULE_TOOLS } from './module-tools';
import type { CanvasBoard, CanvasNode } from './project-canvas';

// These operations act on local records. A board stores only their names, with the fields filled in when someone opens an action.
const DASHBOARD_ACTIONS = new Set([
  'health_appointments', 'health_appointment_add',
  'family_events', 'family_event_add',
  'finance_bills_due', 'finance_bill_mark_paid', 'finance_budget_add',
  'document_expiring', 'document_renewed',
  'home_maintenance_due', 'home_maintenance_done',
  'vehicle_due', 'vehicle_service_add',
  'career_interviews', 'career_set_stage',
  'travel_trip_get', 'travel_expense_add',
  'meeting_prep', 'meeting_prep_sheet', 'meeting_action_tick',
  'weekly_update_get', 'weekly_update_create', 'weekly_add_meeting_review',
  'site_list', 'site_patch_mark_live',
  'quote_decision_board', 'quote_accept',
  'business_support_open', 'business_support_close',
  'system_runbook_get', 'system_runbook_mark_run',
  'goal_list', 'goal_milestone_done', 'habit_log',
  'list_next', 'list_add_item', 'list_set_status',
  'publication_production_board', 'publication_piece_assign',
]);

export function dashboardActionChoices(pack: string) {
  return MODULE_TOOLS.filter((tool) => tool.module === pack && DASHBOARD_ACTIONS.has(tool.name));
}

export function dashboardActionNames(pack: string, raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const choices = new Set(dashboardActionChoices(pack).map((tool) => tool.name));
  return [...new Set<string>(raw.filter((name): name is string => typeof name === 'string' && choices.has(name)))];
}

export function validateDashboardActions(pack: string, raw: unknown): string[] {
  const names = dashboardActionNames(pack, raw);
  if (!Array.isArray(raw) || raw.some((name) => !names.includes(name))) throw new Error('Choose dashboard actions from this pack.');
  return names;
}

export function metricChoices(pack: string) {
  return MODULE_TOOLS.filter((tool) => tool.module === pack && tool.readOnly && !['quote_decision_board','weekly_changes','publication_production_board'].includes(tool.name) && !tool.required?.length);
}

export const layouts = {
  briefing: 'Briefing',
  comparison: 'Comparison',
  sequence: 'Sequence',
} as const;
export type DashboardLayout = keyof typeof layouts;
export type SourceKind = 'file' | 'project' | 'pack' | 'budget' | 'folder' | 'tag';
export type DashboardSource = { kind: SourceKind; value: string; label: string; metric?: string; actions?: string[]; panels?: readonly string[] };
export const projectPanels = ['Status', 'Next actions', 'Dates and risks'] as const;
/** More of a project, shown when it has any. */
export const morePanels = ['Latest updates', 'Decisions', 'People'] as const;
export const allPanels: readonly string[] = [...projectPanels, ...morePanels];

/** The panels worth showing for a project: the main three, and the others it has something for. */
export function panelsFor(project: { updates?: unknown[]; decisions?: unknown[]; people?: unknown[] }): string[] {
  return [...projectPanels, ...morePanels.filter((_, i) => !!(['updates', 'decisions', 'people'] as const).map((k) => project[k]?.length)[i])];
}

/** Room on a board beside or under one project's panels, where nothing else is. */
export function placeBeside(board: CanvasBoard, group: CanvasNode[], width: number, height: number): { x: number; y: number } {
  const left = Math.min(...group.map((n) => n.x));
  const top = Math.min(...group.map((n) => n.y));
  const right = Math.max(...group.map((n) => n.x + n.width)) + 56;
  const under = Math.max(...group.map((n) => n.y + n.height)) + 56;
  const free = (x: number, y: number) => !board.nodes.some((n) => n.x < x + width && n.x + n.width > x && n.y < y + height && n.y + n.height > y);
  const tall = under - top > right - left;
  for (const [x, y] of tall ? [[right, top], [left, under]] : [[left, under], [right, top]]) if (free(x, y)) return { x, y };
  return { x: 0, y: board.nodes.reduce((bottom, n) => Math.max(bottom, n.y + n.height + 80), 0) };
}

export function packSource(node: CanvasNode | undefined) {
  const source = node?.dashboardSource;
  return source && typeof source === 'object' && 'kind' in source && source.kind === 'pack' &&
    'value' in source && typeof source.value === 'string' ? source : undefined;
}

export function setDashboardActions(board: CanvasBoard, card: string, actions: unknown): CanvasBoard {
  const node = board.nodes.find((entry) => entry.id === card);
  const source = packSource(node);
  if (!source || node?.type !== 'text') throw new Error('Choose a pack card on this dashboard.');
  const names = validateDashboardActions(String(source.value), actions);
  const changed = { ...source, actions: names.length ? names : undefined };
  return { ...board, nodes: board.nodes.map((entry) => entry === node ? { ...entry, dashboardSource: changed } : entry) };
}

/** A source's cards stay together in the reader, even after being repositioned on the canvas. */
export function dashboardSections(board: CanvasBoard): { id: string; cards: CanvasNode[] }[] {
  const sequence = board.dashboardLayout === 'sequence' || board.dashboardLayout === 'comparison';
  const ordered = board.nodes.toSorted((a, b) => sequence ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x);
  const sections = new Map<string, CanvasNode[]>();
  for (const card of ordered) {
    const id = typeof card.dashboardGroup === 'string' ? card.dashboardGroup : card.id;
    const cards = sections.get(id);
    if (cards) cards.push(card);
    else sections.set(id, [card]);
  }
  // A section's own cards read across, then down.
  return [...sections].map(([id, cards]) => ({ id, cards: cards.toSorted((a, b) => a.y - b.y || a.x - b.x) }));
}

export function composeDashboard(sources: DashboardSource[], layout: DashboardLayout): CanvasBoard {
  const nodes: CanvasNode[] = [];
  const edges: CanvasBoard['edges'] = [];
  let x = 0;
  let y = 0;
  let previous = '';
  // One project's panels fill the board, three across; several projects stand side by side, a column each.
  const across = sources.filter((s) => s.kind === 'project').length === 1 ? 3 : 1;
  for (const [index, source] of sources.entries()) {
    const project = source.kind === 'project';
    const workflow = source.kind === 'pack' && ['vendors','weekly','publications'].includes(source.value);
    const wide = project && across > 1;
    const width = wide ? 460 : workflow ? (source.value === 'vendors' ? 820 : 680) : layout === 'briefing' && index === 0 ? 540 : 380;
    const panels = project ? (source.panels ?? projectPanels) : [source.label];
    const height = wide ? 400 : workflow ? 420 : 250;
    const anchor = 'source-' + index;
    for (const [i, panel] of panels.entries()) {
      const id = i ? anchor + '-' + i : anchor;
      const node = { id, x: wide ? x + (i % across) * (width + 56) : x, y: wide ? y + Math.floor(i / across) * (height + 56) : y + i * 296, width, height, dashboardTitle: panel, dashboardGroup: anchor, dashboardGroupTitle: source.label };
      nodes.push(
        project || source.kind === 'file'
          ? { ...node, type: 'file', file: source.value, ...(project ? { dashboardPanel: panel } : {}) }
          : {
              ...node,
              type: 'text',
              text: source.label,
              dashboardSource: {
                kind: source.kind, value: source.value,
                ...(source.metric ? { metric: source.metric } : {}),
                ...(source.kind === 'pack' && source.actions?.length ? { actions: source.actions } : {}),
              },
            },
      );
      const at = (n: number) => (n ? anchor + '-' + n : anchor);
      if (i && wide) edges.push(i % across ? { id: 'detail-' + id, fromNode: at(i - 1), fromSide: 'right', toNode: id, toSide: 'left' } : { id: 'detail-' + id, fromNode: at(i - across), fromSide: 'bottom', toNode: id, toSide: 'top' });
      else if (i) edges.push({ id: 'detail-' + id, fromNode: at(i - 1), fromSide: 'bottom', toNode: id, toSide: 'top', label: 'Detail' });
    }
    if (previous && layout === 'sequence') edges.push({ id: 'step-' + index, fromNode: previous, fromSide: 'right', toNode: anchor, toSide: 'left', label: 'Next' });
    previous = anchor;
    x += (wide ? Math.min(panels.length, across) * (width + 56) - 56 : width) + 80;
    if (layout === 'briefing' && index % 2 === 1) {
      x = 0;
      y = nodes.reduce((bottom, node) => Math.max(bottom, node.y + node.height), 0) + 80;
    }
  }
  return { dashboardLayout: layout, nodes, edges };
}

export function appendDashboard(board: CanvasBoard, addition: CanvasBoard, prefix: string, position?: { x: number; y: number }): CanvasBoard {
  const sideBySide = board.dashboardLayout === 'sequence' || board.dashboardLayout === 'comparison';
  const at = position ?? (sideBySide
    ? { x: board.nodes.reduce((right, n) => Math.max(right, n.x + n.width + 80), 0), y: 0 }
    : { x: 0, y: board.nodes.reduce((bottom, n) => Math.max(bottom, n.y + n.height + 80), 0) });
  return {
    ...board,
    nodes: [
      ...board.nodes,
      ...addition.nodes.map((n) => ({
        ...n,
        id: prefix + n.id,
        ...(typeof n.dashboardGroup === 'string' ? { dashboardGroup: prefix + n.dashboardGroup } : {}),
        x: n.x + at.x,
        y: n.y + at.y,
      })),
    ],
    edges: [...board.edges, ...addition.edges.map((e) => ({ ...e, id: prefix + e.id, fromNode: prefix + e.fromNode, toNode: prefix + e.toNode }))],
  };
}
