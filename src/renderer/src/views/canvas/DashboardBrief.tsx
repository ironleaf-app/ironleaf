import { useEffect, useMemo, useState } from 'react';
import { moneyWords, monthWords } from '../../../../shared/finance';
import { partOn } from '../../../../shared/life-modules';
import { isPrivatePath } from '../../../../shared/private';
import type { CanvasNode } from '../../../../shared/project-canvas';
import { isProjectText, parseProject, type Project } from '../../../../shared/project-file';
import { readDay, todayDay } from '../../../../shared/timeline';
import { Icon } from '../../components/Icon';
import { openPath } from '../../state/actions';
import { docs } from '../../state/docs';
import { setWorkspace } from '../../state/layout';
import { moduleTabPath, useModules } from '../../state/modules';
import { useFinance } from '../../state/recordModules';
import * as W from '../../state/workspace';
import { revealItem } from '../timeline/reveal';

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

function openProjectItem(path: string, item: string) {
  revealItem(path, item);
  openPath(path, { where: 'tab' });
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
  const today = todayDay();
  const actions = projects.sources.flatMap(({ path, project }) => project?.next.flatMap((task, index) =>
    task.done ? [] : [{ path, project: project.name, task, index, due: readDay(task.when, today) }]
  ) ?? []);
  const overdue = actions.filter(({ due }) => due !== null && due < today).sort((a, b) => a.due! - b.due!);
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
  const metric = (value: string | number, label: string, hint: string, card?: CanvasNode, attention?: boolean) => (
    <button type="button" className="dashboard-metric" data-attention={attention || undefined} disabled={!card} onClick={() => card && onCard(card.id)}>
      <span>{label}</span><strong>{value}</strong><small>{hint}</small>
    </button>
  );
  return (
    <section className="dashboard-brief" aria-label="Dashboard summary">
      <div className="dashboard-metrics">
        {projects.count > 0 && <>
          {metric(loading || unavailable === projects.count ? '–' : actions.length, 'Open project actions', projects.count === 1 ? 'From the project plan' : 'Across project plans', actionCard ?? statusCards[0])}
          {metric(loading || unavailable === projects.count ? '–' : overdue.length, 'Overdue', 'Project actions past their due date', actionCard ?? statusCards[0], overdue.length > 0)}
          {metric(loading || unavailable === projects.count ? '–' : risks, 'Open risks', 'Recorded on the project plans', riskCard ?? statusCards[0])}
        </>}
        {canSeeBudget && metric(data ? moneyWords(total, data.currency) : '–', 'Recorded spending', data ? monthWords(data.thisMonth) : finance.error ? 'Money could not be read' : 'Reading Money', budgetCard)}
      </div>
      {unavailable > 0 && <p className="dashboard-source-note" role="status">{unavailable} {unavailable === 1 ? 'project source could' : 'project sources could'} not be read.</p>}
      {(overdue.length > 0 || overBudget.length > 0) && (
        <section className="dashboard-attention">
          <h2><Icon name="warning" size={17} /> Needs attention</h2>
          <ul>
            {overdue.slice(0, 4).map(({ path, project, task, index }) => (
              <li key={path + ':' + index}>
                <button type="button" onClick={() => openProjectItem(path, 'next:' + index)}>
                  <Icon name="task" size={16} />
                  <span><strong>{task.what}</strong><small>{[project, task.who, task.when].filter(Boolean).join(' · ')}</small></span>
                  <Icon name="forward" size={16} />
                </button>
              </li>
            ))}
            {overBudget.slice(0, 3).map((budget) => (
              <li key={budget.path}>
                <button type="button" onClick={() => setWorkspace((ws) => W.open(ws, { type: 'module', path: moduleTabPath('finance', `spending:${encodeURIComponent(budget.category)}`) }))}>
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
