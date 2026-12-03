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
export type DashboardSource = { kind: SourceKind; value: string; label: string; metric?: string; actions?: string[] };
export const projectPanels = ['Status', 'Next actions', 'Dates and risks'] as const;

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
  return [...sections].map(([id, cards]) => ({ id, cards }));
}

export function composeDashboard(sources: DashboardSource[], layout: DashboardLayout): CanvasBoard {
  const nodes: CanvasNode[] = [];
  const edges: CanvasBoard['edges'] = [];
  let x = 0;
  let y = 0;
  let previous = '';
  for (const [index, source] of sources.entries()) {
    const project = source.kind === 'project';
    const workflow = source.kind === 'pack' && ['vendors','weekly','publications'].includes(source.value);
    const width = workflow ? (source.value === 'vendors' ? 820 : 680) : layout === 'briefing' && index === 0 ? 540 : 380;
    const panels = project ? projectPanels : [source.label];
    const anchor = 'source-' + index;
    for (const [i, panel] of panels.entries()) {
      const id = i ? anchor + '-' + i : anchor;
      const node = { id, x, y: y + i * 296, width, height: workflow ? 420 : 250, dashboardTitle: panel, dashboardGroup: anchor, dashboardGroupTitle: source.label };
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
      if (i) edges.push({ id: 'detail-' + id, fromNode: i === 1 ? anchor : anchor + '-' + (i - 1), fromSide: 'bottom', toNode: id, toSide: 'top', label: 'Detail' });
    }
    if (previous && layout === 'sequence') edges.push({ id: 'step-' + index, fromNode: previous, fromSide: 'right', toNode: anchor, toSide: 'left', label: 'Next' });
    previous = anchor;
    x += width + 80;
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
