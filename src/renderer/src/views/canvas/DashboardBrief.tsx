import * as A from '../../state/actions';
import { useEffect, useMemo, useState } from 'react';
import { dedupeActionRecords, friendlyDate } from '../../../../shared/dash-query';
import { moneyWords, monthWords } from '../../../../shared/finance';
import { partOn } from '../../../../shared/life-modules';
import { isPrivatePath } from '../../../../shared/private';
import type { CanvasNode } from '../../../../shared/project-canvas';
import { isProjectText, parseProject, type Project } from '../../../../shared/project-file';
import { isoDay, todayDay } from '../../../../shared/timeline';
import { Icon } from '../../components/Icon';
import { titleOf } from '../../state/actions';
import { docs } from '../../state/docs';
import { openModule, useModules } from '../../state/modules';
import { useFinance } from '../../state/recordModules';
import { openDashboardAction, useProjectActionRows } from './projectActions';

type ProjectSource = { path: string; project: Project | null };

function useProjects(cards: CanvasNode[]) {
  const key = JSON.stringify([...new Set(cards.filter((card) => card.dashboardPanel && card.file && !isPrivatePath(card.file)).map((card) => card.file!))]);
  const paths = useMemo(() => JSON.parse(key) as string[], [key]);
  const [projects, setProjects] = useState(new Map<string, Project | null>());
  useEffect(() => {
    let active = true;
    const released: (() => void)[] = [];
    for (const path of paths) {
      const read = (text: string) => {
        if (active) setProjects((old) => new Map(old).set(path, isProjectText(text) ? parseProject(text, path) : null));
      };
      void docs.acquire(path).then((text) => {
        if (!active) {
          docs.release(path);
          return;
        }
        read(text);
        const unsubscribe = docs.subscribe(path, read);
        released.push(() => { unsubscribe(); docs.release(path); });
      }).catch(() => {
        if (active) setProjects((old) => new Map(old).set(path, null));
      });
    }
    return () => {
      active = false;
      released.forEach((release) => release());
    };
  }, [paths]);
  return {
    sources: paths.filter((path) => projects.has(path)).map((path): ProjectSource => ({ path, project: projects.get(path) ?? null })),
    count: paths.length,
  };
}

export function DashboardBrief({ cards, onCard }: { cards: CanvasNode[]; onCard(id: string): void }) {
  const projects = useProjects(cards);
  const switches = useModules();
  const budgetCard = cards.find((card) => {
    const source = card.dashboardSource;
    return source && typeof source === 'object' && 'kind' in source && source.kind === 'budget';
  });
  const canSeeBudget = !!budgetCard && partOn(switches, 'finance', 'spending');
  const finance = useFinance(canSeeBudget);
  const today = isoDay(todayDay());
  const projectActions = useProjectActionRows(projects.sources.filter(({ project }) => project).map(({ path }) => path));
  const actions = dedupeActionRecords(projects.sources.flatMap(({ path }) => projectActions.get(path) ?? []));
  const actionLoading = projects.sources.some(({ path, project }) => project && !projectActions.has(path));
  const actionUnavailable = projects.sources.some(({ path, project }) => project && projectActions.get(path) === null);
  const overdue = actions.filter(({ due }) => due && due < today).sort((a, b) => a.due!.localeCompare(b.due!));
  const risks = projects.sources.reduce((count, { project }) => count + (project?.risks.filter((risk) => !risk.closed).length ?? 0), 0);
  const data = canSeeBudget && !finance.error ? finance.data : null;
  const overBudget = data?.budgets.filter((budget) => budget.left !== null && budget.left < 0).sort((a, b) => a.left! - b.left!) ?? [];
  const statusCards = cards.filter((card) => card.dashboardPanel === 'Status');
  const actionCard = cards.find((card) => card.dashboardPanel === 'Next actions');
  const riskCard = cards.find((card) => card.dashboardPanel === 'Dates and risks');
  const loading = projects.count > projects.sources.length;
  const unavailable = projects.sources.filter(({ project }) => !project).length;
  const total = data?.months.find((month) => month.month === data.thisMonth)?.total ?? 0;
  if (!projects.count && !canSeeBudget) return null;
  // A count opens the list it counts (3.1 links, #4): one project's tasks or risks at their tab, or every project's in
  // Tasks; Ctrl or Cmd in a new tab. A count with no list of its own goes to its card on the canvas.
  const one = projects.sources.length === 1 ? projects.sources[0].path : undefined;
  const openList = (what: 'actions' | 'overdue' | 'risks') => (e: React.MouseEvent) => {
    const where = A.whereOf(e);
    if (what === 'risks') return one ? A.openProjectAt(one, 'risks', where) : A.openProjects(where, { filter: 'risk' });
    A.openTasks(where, { ...(one ? { project: one } : { ownership: 'everyone' as const }), ...(what === 'overdue' ? { when: 'late' as const } : {}) });
  };
  const metric = (value: string | number, label: string, hint: string, card?: CanvasNode, attention?: boolean, go?: (e: React.MouseEvent) => void) => (
    <button type="button" className="dashboard-metric" data-attention={attention || undefined} disabled={!card && !go} onClick={(e) => (go ? go(e) : card && onCard(card.id))} title={go ? 'Open the list it counts' : undefined}>
      <span>{label}</span><strong>{value}</strong><small>{hint}</small>
    </button>
  );
  return (
    <section className="dashboard-brief" aria-label="Dashboard summary">
      <div className="dashboard-metrics">
        {projects.count > 0 && <>
          {metric(loading || actionLoading || unavailable === projects.count || actionUnavailable ? '–' : actions.length, 'Open project actions', 'Projects and linked notes', actionCard ?? statusCards[0], false, openList('actions'))}
          {metric(loading || actionLoading || unavailable === projects.count || actionUnavailable ? '–' : overdue.length, 'Overdue', 'Project actions past their due date', actionCard ?? statusCards[0], overdue.length > 0, openList('overdue'))}
          {metric(loading || unavailable === projects.count ? '–' : risks, 'Open risks', 'Recorded on the project plans', riskCard ?? statusCards[0], false, openList('risks'))}
        </>}
        {canSeeBudget && metric(data ? moneyWords(total, data.currency) : '–', 'Recorded spending', data ? monthWords(data.thisMonth) : finance.error ? 'Money could not be read' : 'Reading Money', budgetCard)}
      </div>
      {unavailable > 0 && <p className="dashboard-source-note" role="status">{unavailable} {unavailable === 1 ? 'project source could' : 'project sources could'} not be read.</p>}
      {actionUnavailable && <p className="dashboard-source-note" role="status">Some project actions couldn’t be read.</p>}
      {(overdue.length > 0 || overBudget.length > 0) && (
        <section className="dashboard-attention">
          <h2><Icon name="warning" size={17} /> Needs attention</h2>
          <ul>
            {overdue.slice(0, 4).map((action) => (
              <li key={action.id}>
                <button type="button" onClick={() => openDashboardAction(action)}>
                  <Icon name="task" size={16} />
                  <span><strong>{action.title}</strong><small>{[titleOf(action.path), action.owner, friendlyDate(action.when || action.due)].filter(Boolean).join(' · ')}</small></span>
                  <Icon name="forward" size={16} />
                </button>
              </li>
            ))}
            {overBudget.slice(0, 3).map((budget) => (
              <li key={budget.path}>
                <button type="button" onClick={() => openModule('finance', `spending:${encodeURIComponent(budget.category)}`, 'tab')}>
                  <Icon name="wallet" size={16} />
                  <span><strong>{budget.category}</strong><small>{moneyWords(-budget.left!, data!.currency)} over its monthly budget</small></span>
                  <Icon name="forward" size={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
