// Shared helpers for Australian small-business setups (src/shared/biz-setups.ts, src/shared/setups/*.ts).
// Keeps frontmatter clean, builds valid DashboardV2 .canvas files that fill live from the setup's
// own folders, and shapes Start here notes to the business name and team size.

import { createDefaultWidget, createWidgetBoard, EMPTY_DASH_FILTERS, type DashboardWidget } from '../dash-widgets';
import type { BizSetupFile, BizSetupOptions, BizTeamSize } from '../biz-setups';

export const note = (path: string, front: string, body: string): BizSetupFile => ({
  path,
  text: `---\n${front}\n---\n${body}`,
});

export interface SetupDashboardSpec {
  id: string;
  title: string;
  /** Folder holding the main work items (jobs, engagements, orders, grants, listings). */
  workFolder: string;
  workLabel: string;
  /** Property used to group the board and chart (e.g. stage, status). */
  stageProp: string;
  /** Date property used for upcoming dates and calendar (e.g. due, publish). */
  dateProp: string;
  /** Optional secondary folder (clients, properties, products, members, suppliers). */
  directoryFolder?: string;
  directoryLabel?: string;
  /** Optional numeric property for a value/fee/amount total tile. */
  moneyProp?: string;
  moneyLabel?: string;
  /** Path to the Start here note so the dashboard can link or show quick actions. */
  startHerePath: string;
  /** Path to the main board view. */
  mainBoardPath?: string;
}

/** Builds a portable DashboardV2 .canvas file whose widgets read live from the setup's folders. */
export function buildSetupDashboard(spec: SetupDashboardSpec): string {
  let seq = 0;
  const wid = (prefix: string) => `${spec.id}-${prefix}-${++seq}`;
  const w = (kind: DashboardWidget['kind'], patch: Partial<DashboardWidget>): DashboardWidget =>
    createDefaultWidget(kind, { id: wid(kind), ...patch });

  const workSource = { kind: 'folder' as const, value: spec.workFolder };
  const dirSource = spec.directoryFolder ? { kind: 'folder' as const, value: spec.directoryFolder } : null;

  const topRow: DashboardWidget[] = [
    w('number', {
      title: `Active ${spec.workLabel.toLowerCase()}`,
      x: 0,
      y: 0,
      w: 3,
      h: 2,
      data: { source: 'notes', noteSource: workSource, measure: 'count' },
    }),
    spec.moneyProp
      ? w('number', {
          title: spec.moneyLabel ?? 'Total value',
          x: 3,
          y: 0,
          w: 3,
          h: 2,
          prefix: '$',
          data: { source: 'notes', noteSource: workSource, measure: 'sum', measureProp: spec.moneyProp },
        })
      : dirSource
        ? w('number', {
            title: spec.directoryLabel ?? 'Records',
            x: 3,
            y: 0,
            w: 3,
            h: 2,
            data: { source: 'notes', noteSource: dirSource, measure: 'count' },
          })
        : w('number', {
            title: 'Open tasks',
            x: 3,
            y: 0,
            w: 3,
            h: 2,
            data: { source: 'tasks', taskStatus: 'open', measure: 'count' },
          }),
    w('number', {
      title: 'Overdue tasks',
      x: 6,
      y: 0,
      w: 3,
      h: 2,
      lowerIsBetter: true,
      data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', measure: 'count' },
    }),
    w('buttons', {
      title: 'Quick actions',
      x: 9,
      y: 0,
      w: 3,
      h: 2,
      buttons: [
        { id: wid('btn'), label: `New ${spec.workLabel.replace(/s$/i, '').toLowerCase()}`, action: 'new-note', target: spec.workFolder, tone: 'primary' },
        ...(spec.mainBoardPath ? [{ id: wid('btn'), label: 'Open board', action: 'open-path' as const, target: spec.mainBoardPath }] : []),
        { id: wid('btn'), label: 'Start here', action: 'open-path', target: spec.startHerePath },
      ],
    }),
  ];

  const widgets: DashboardWidget[] = [
    ...topRow,
    w('chart', {
      title: `${spec.workLabel} by ${spec.stageProp}`,
      x: 0,
      y: 2,
      w: 6,
      h: 5,
      chartType: 'bar',
      data: { source: 'notes', noteSource: workSource, groupBy: spec.stageProp, measure: 'count' },
    }),
    w('upcoming', {
      title: 'Upcoming due dates',
      x: 6,
      y: 2,
      w: 6,
      h: 5,
      data: { source: 'notes', noteSource: workSource, dateProp: spec.dateProp, limit: 10 },
    }),
    w('board', {
      title: `${spec.workLabel} board`,
      x: 0,
      y: 7,
      w: 8,
      h: 6,
      data: { source: 'notes', noteSource: workSource, groupBy: spec.stageProp, limit: 30 },
    }),
    w('recent', {
      title: 'Recent changes',
      x: 8,
      y: 7,
      w: 4,
      h: 6,
      data: { source: 'notes', noteSource: workSource, limit: 8 },
    }),
  ];

  const board = createWidgetBoard(
    {
      version: 1,
      templateId: `setup-${spec.id}`,
      filters: { ...EMPTY_DASH_FILTERS },
      widgets,
    },
    { dashboardLayout: 'briefing' },
  );
  return JSON.stringify(board, null, '\t');
}

export function teamSizeNote(teamSize?: BizTeamSize): string {
  if (teamSize === 'solo') {
    return 'Set up for a solo operator: keep everything in one clear board and run the repeating checklists on your regular days.';
  }
  if (teamSize === 'growing') {
    return 'Set up for a larger team of 10 or more: assign an owner on every record, keep handovers written down and review the board together each week.';
  }
  return 'Set up for a small team: assign an owner when work changes hands and keep decisions beside each record so nobody has to chase context.';
}

export function homeHeading(defaultHeading: string, options?: BizSetupOptions): string {
  const name = options?.businessName?.trim();
  return name ? `# ${name}: ${defaultHeading.replace(/^#\s*/, '')}` : defaultHeading;
}
