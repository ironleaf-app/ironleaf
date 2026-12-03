// A dashboard and its spatial canvas are two readings of the same portable board.
import { MODULE_TOOLS } from './module-tools';
import type { CanvasBoard, CanvasNode } from './project-canvas';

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
export type DashboardSource = { kind: SourceKind; value: string; label: string; metric?: string };
export const projectPanels = ['Status', 'Next actions', 'Dates and risks'] as const;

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
              dashboardSource: { kind: source.kind, value: source.value, ...(source.metric ? { metric: source.metric } : {}) },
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
