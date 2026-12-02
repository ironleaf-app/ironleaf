import { WorkflowFilters } from './canvas/workflowFilters';
import { useEffect, useId, useState, type ComponentType } from 'react';
import { readBoardText } from '../../../shared/project-canvas';
import { getState, showError, useApp } from '../state/store';
import { isPrivatePath } from '../../../shared/private';
import { PageHead } from '../components/PageHead';
import { openDashboards, openLink, openPath } from '../state/actions';
import { fileMenu } from '../state/menus';
import { docs } from '../state/docs';
import { errorMessage } from '../lib/errors';
import type { TabState } from '../state/workspace';
import { CardFace } from './canvas/CardFace';
import { DashboardMap } from '../components/DashboardMap';
import { ViewHeader } from './ViewHeader';

export function DashboardView({
  tab,
  CanvasView,
  initiallyEditing = false,
}: {
  tab: TabState;
  CanvasView: ComponentType<{ tab: TabState; onRead?: () => void }>;
  initiallyEditing?: boolean;
}) {
  const [filters] = useState(() => new Map<string, string>());
  const id = useId();
  const path = tab.path!;
  const [editing, setEditing] = useState(initiallyEditing);
  const [result, setResult] = useState<ReturnType<typeof readBoardText>>();
  const [focused, setFocused] = useState('');
  const canEdit = useApp((s) => s.canEdit);
  const [saving, setSaving] = useState(false);
  async function saveCopy() {
    const text = docs.text(path);
    const root = getState().vault?.path;
    if (!root || text === undefined || !getState().canEdit || saving || result?.damaged) return;
    setSaving(true);
    try {
      const copy = await window.nv.files.create(
        'Dashboards',
        path
          .split('/')
          .pop()!
          .replace(/\.canvas$/i, ''),
        '.canvas',
        text,
      );
      if (getState().vault?.path === root) openPath(copy, { where: 'tab' });
    } catch (err) {
      showError(err);
    } finally {
      setSaving(false);
    }
  }
  const [error, setError] = useState('');
  useEffect(() => {
    if (editing) return;
    setError('');
    let active = true;
    let acquired = false;
    let unsubscribe = () => {};
    void docs
      .acquire(path)
      .then((text) => {
        if (!active) {
          docs.release(path);
          return;
        }
        acquired = true;
        setResult(readBoardText(text));
        unsubscribe = docs.subscribe(path, (next) => setResult(readBoardText(next)));
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
      unsubscribe();
      if (acquired) docs.release(path);
    };
  }, [path, editing]);
  if (editing)
    return (
      <WorkflowFilters.Provider value={filters}>
        <ViewHeader tab={tab} menu={() => fileMenu(path)} />
        <CanvasView tab={tab} onRead={() => setEditing(false)} />
      </WorkflowFilters.Provider>
    );
  const board = result?.board;
  const composition = board?.dashboardLayout;
  const sourceNames = new Map(board?.nodes.map((n) => [n.id, String(n.dashboardTitle || n.label || n.file?.split('/').pop() || n.text?.split('\n')[0] || 'Card')]));
  const groups = new Map<string, NonNullable<typeof board>['nodes']>();
  for (const node of (board?.nodes || []).toSorted((a, b) => a.x - b.x || a.y - b.y)) {
    const group = String(node.dashboardGroup || node.id);
    const members = groups.get(group) || [];
    members.push(node);
    groups.set(group, members);
  }
  const useColumns = composition === 'comparison' && board?.nodes.some((n) => typeof n.dashboardGroup === 'string');
  return (
    <WorkflowFilters.Provider value={filters}>
      <ViewHeader tab={tab} />
      <div className="nv-page-scroll dashboard-reader" tabIndex={0} role="region" aria-label="Dashboard viewer">
        <div className="nv-page full">
          <PageHead
            title={path
              .split('/')
              .pop()
              ?.replace(/\.canvas$/i, '')}
            actions={
              <>
                <button className="btn" onClick={() => openDashboards()}>
                  All dashboards
                </button>
                {canEdit && result && !result.damaged && !isPrivatePath(path) && !/^Dashboards\//i.test(path) && (
                  <button className="btn" disabled={saving} onClick={() => void saveCopy()}>
                    Save a dashboard copy
                  </button>
                )}
                <button className="btn pri" onClick={() => setEditing(true)}>
                  Open canvas
                </button>
              </>
            }
          />
          {error ? (
            <p role="alert">{error}</p>
          ) : !result ? (
            <p>Opening dashboard…</p>
          ) : result.damaged ? (
            <p role="alert">This dashboard could not be read. Open its canvas for recovery options.</p>
          ) : (
            <div className="dash-reading">
              <nav className="dash-index" aria-label="Dashboard navigation">
                <strong>{composition === 'sequence' ? 'Sequence' : composition === 'comparison' ? 'Comparison' : 'Overview'}</strong>
                <span className="dash-count">{result.board.nodes.length} cards</span>
                <details className="dash-minimap"><summary>Map</summary><DashboardMap board={result.board} active={focused} onSelect={(nodeId) => document.getElementById(id + nodeId)?.focus()} /></details>
                {result.board.nodes.map((n) => (
                  <button className="text-button" key={n.id} onClick={() => document.getElementById(id + n.id)?.focus()}>
                    {sourceNames.get(n.id)}
                  </button>
                ))}
              </nav>
              <div className="dashboard-reader-grid" data-layout={String(composition || 'comparison')}>
                {(useColumns
                  ? [...groups]
                  : [['', result.board.nodes.toSorted((a, b) => (composition === 'sequence' ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x))] as const]
                ).map(([group, members]) => {
                  const panels = members.map((n) => (
                    <section className="card dashboard-reader-card" id={id + n.id} tabIndex={-1} onFocus={() => setFocused(n.id)} key={n.id}>
                      {n.type === 'file' && n.file && (
                        <button type="button" className="text-button" onClick={() => openPath(n.file!, { where: 'tab', heading: n.subpath?.replace(/^#/, '') })}>
                          Open {n.file.split('/').pop()}
                        </button>
                      )}
                      {n.type === 'group' ? (
                        <h2>{n.label || 'Group'}</h2>
                      ) : (
                        <CardFace node={n} board={path} onOpen={(target) => void openLink(target, n.file || path, 'tab')} />
                      )}
                      {result.board.edges
                        .filter((e) => e.fromNode === n.id && sourceNames.has(e.toNode))
                        .map((e) => (
                          <button key={e.id} className="text-button dash-next" onClick={() => document.getElementById(id + e.toNode)?.focus()}>
                            {e.label || 'Connected to'} → {sourceNames.get(e.toNode)}
                          </button>
                        ))}
                    </section>
                  ));
                  return useColumns ? (
                    <div className="dash-comparison-column" key={group}>
                      <h2>{String(members[0].dashboardGroupTitle || sourceNames.get(members[0].id))}</h2>
                      {panels}
                    </div>
                  ) : (
                    panels
                  );
                })}
                {!result.board.nodes.length && <p>Open the canvas to add a source.</p>}
              </div>
            </div>
          )}
        </div>
      </div>
    </WorkflowFilters.Provider>
  );
}
