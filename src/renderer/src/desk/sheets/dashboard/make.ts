// Starting a dashboard: one of the ready-made ones, an empty page, or one about a single thing (a project, a folder, a
// tag, a saved view). A pack or a budget still makes the older kind, cards on a canvas, as only those can show it.

import { composeDashboard, type DashboardSource } from '../../../../../shared/dashboard';
import { createDefaultWidget, createWidgetBoard, EMPTY_DASH_FILTERS, newWidgetId, type DashboardV2, type DashboardWidget, type WidgetDataConfig, type WidgetKind } from '../../../../../shared/dash-widgets';
import { isProjectProps } from '../../../../../shared/project-file';
import type { CanvasBoard } from '../../../../../shared/project-canvas';
import { isViewPath, viewName } from '../../../../../shared/views';
import * as A from '../../../state/actions';
import { dashboardSources } from '../../../state/dashboardBuilder';
import { getState, loadFiles, showError } from '../../../state/store';

type Spot = [x: number, y: number, w: number, h: number];
const piece = (kind: WidgetKind, title: string, [x, y, w, h]: Spot, data?: WidgetDataConfig, more?: Partial<DashboardWidget>): DashboardWidget => createDefaultWidget(kind, { id: newWidgetId(), title, x, y, w, h, ...(data ? { data } : {}), ...more });
export const page = (widgets: DashboardWidget[], filters = EMPTY_DASH_FILTERS): DashboardV2 => ({ version: 1, filters: { ...filters }, widgets });

const tasks = (): DashboardWidget[] => [
  piece('number', 'Open tasks', [0, 0, 4, 2], { source: 'tasks', taskStatus: 'open', measure: 'count' }),
  piece('number', 'Late', [4, 0, 4, 2], { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', measure: 'count' }, { lowerIsBetter: true }),
  piece('number', 'Due this week', [8, 0, 4, 2], { source: 'tasks', taskStatus: 'open', taskWhen: 'week', measure: 'count' }),
  piece('tasks', 'Next', [0, 2, 6, 6], { source: 'tasks', taskStatus: 'open', limit: 15 }),
  piece('workload', 'Who has what', [6, 2, 6, 6], { source: 'tasks', taskStatus: 'open' }),
];

/** What a dashboard about one thing starts with. */
export function about(from: string): { name: string; board: CanvasBoard } {
  const at = from.search(/^(pack|budget|folder|tag|project|file):/) === 0 ? from.indexOf(':') : -1;
  const value = from.slice(at + 1);
  const kind = at < 0 ? '' : from.slice(0, at);
  if (kind === 'pack' || kind === 'budget') {
    const source = dashboardSources().find((s) => s.kind === kind && s.value === value) as DashboardSource;
    return { name: source.label, board: composeDashboard([source], 'briefing') };
  }
  if (isViewPath(value)) {
    const label = viewName(value);
    const data: WidgetDataConfig = { source: 'view', viewPath: value };
    return { name: label, board: createWidgetBoard(page([
      piece('chart', `${label}, by status`, [0, 0, 5, 5], { ...data, groupBy: 'status', measure: 'count' }, { chartType: 'bar' }),
      piece('table', label, [5, 0, 7, 7], { ...data, limit: 15 }),
    ])) };
  }
  const note = getState().byPath.get(value);
  if (note && isProjectProps(note.props)) return { name: note.label || note.title, board: createWidgetBoard(page(tasks(), { datePreset: 'all', project: value })) };
  const folder = kind === 'tag' ? '' : kind === 'folder' ? value : value.split('/').slice(0, -1).join('/');
  const label = kind === 'tag' ? `#${value}` : folder.split('/').pop() || 'All notes';
  const data: WidgetDataConfig = { source: 'notes', noteSource: kind === 'tag' ? { kind: 'tag', value } : folder ? { kind: 'folder', value: folder } : { kind: 'all' } };
  return { name: label.replace('#', ''), board: createWidgetBoard(page([
    piece('number', `Notes in ${label}`, [0, 0, 4, 2], { ...data, measure: 'count' }),
    piece('recent', 'Changed lately', [0, 2, 4, 5], { ...data, limit: 8 }),
    piece('chart', `${label}, by status`, [4, 0, 8, 5], { ...data, groupBy: 'status', measure: 'count' }, { chartType: 'bar' }),
    piece('table', `Everything in ${label}`, [0, 7, 12, 5], { ...data, columns: ['status', 'owner', 'due'], limit: 20 }),
  ])) };
}

/** Kept in Dashboards and opened. */
export async function start(name: string, board: CanvasBoard): Promise<void> {
  try {
    const path = await window.nv.files.create('Dashboards', name, '.canvas', JSON.stringify(board, null, 2));
    await loadFiles();
    A.openPath(path, { where: 'tab' });
  } catch (err) {
    showError(err);
  }
}
