import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { dashboardSections, layouts, type DashboardLayout } from '../../../shared/dashboard';
import { convertLegacyToWidgets, readDashboardV2, writeDashboardV2 } from '../../../shared/dash-widgets';
import { readBoardText } from '../../../shared/project-canvas';
import { isPrivatePath } from '../../../shared/private';
import { plural } from '../../../shared/words';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/PageHead';
import { DashboardMap } from '../components/DashboardMap';
import { openDashboards, openLink, openPath, titleOf, whereNow, whereOf } from '../state/actions';
import { fileMenu } from '../state/menus';
import { showRowMenu } from '../components/rowMenus';
import { docs } from '../state/docs';
import { openModal } from '../state/modals';
import { getState, showError, useApp } from '../state/store';
import { errorMessage } from '../lib/errors';
import type { TabState } from '../state/workspace';
import { CardFace, cardTitle } from './canvas/CardFace';
import { DashboardBrief } from './canvas/DashboardBrief';
import { WorkflowFilters, type WorkflowFilterValues } from './canvas/workflowFilters';
import { offerDashboardUndo } from '../state/dashboardBuilder';
import { DashGridBoard } from './dash/DashGridBoard';
import { ViewHeader } from './ViewHeader';

export function DashboardView({
  tab,
  CanvasView,
  initiallyEditing = false,
}: {
  tab: TabState;
  CanvasView: ComponentType<{ tab: TabState; onRead?(card?: string): void; initialCard?: string }>;
  initiallyEditing?: boolean;
}) {
  const filters = useState<WorkflowFilterValues>(() => new Map());
  const id = useId();
  const path = tab.path!;
  // Opened at a card (3.1 links3, #25 or pane-scoped navParams.nodeId): the canvas, with that card picked.
  const askedCard = tab.navParams?.nodeId ?? (tab.section?.startsWith('card:') ? tab.section.slice(5) : undefined);
  const askedNonce = tab.navParams?.nonce;
  // What the person chose (canvas or dashboard); until they choose, the file itself says which it is.
  const [chosen, setEditing] = useState<boolean | undefined>(askedCard ? true : undefined);
  const [result, setResult] = useState<ReturnType<typeof readBoardText>>();
  const [focused, setFocused] = useState<string>();
  const [initialCard, setInitialCard] = useState<string | undefined>(askedCard);
  useEffect(() => {
    if (!askedCard) return;
    setInitialCard(askedCard);
    setEditing(true);
  }, [askedCard, askedNonce]);
  const [scope, setScope] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const reader = useRef<HTMLDivElement>(null);
  const readerScroll = useRef(0);
  const pendingCard = useRef<string>(undefined);
  const restore = useRef(false);
  const canEdit = useApp((s) => s.canEdit);
  const board = result?.board;
  const v2 = !result?.damaged ? readDashboardV2(board) : null;
  // A dashboard opens as a dashboard wherever it is kept; any other board outside Dashboards opens as a canvas.
  const editing = chosen ?? (initiallyEditing && !v2);
  const deciding = chosen === undefined && initiallyEditing && !result && !error;
  const title = titleOf(path);

  async function turnIntoWidgets() {
    if (!board || result?.damaged || !canEdit || saving) return;
    const root = getState().vault?.path;
    if (!root) return;
    setSaving(true);
    try {
      const before = await docs.readThrough(path);
      const latest = readBoardText(before);
      if (latest.damaged) throw new Error('This dashboard needs recovery before it can be converted.');
      const converted = convertLegacyToWidgets(latest.board);
      const nextBoard = writeDashboardV2(latest.board, converted);
      const after = JSON.stringify(nextBoard, null, 2);
      const saved = await docs.writeThrough(path, after, 'dashboard-convert');
      if (saved?.ok === false) throw new Error('The dashboard changed while converting. Try again.');
      offerDashboardUndo(path, root, before, after, 'Turned dashboard into widgets.', 'Restored previous dashboard layout.');
    } catch (err) {
      showError(err);
    } finally {
      setSaving(false);
    }
  }
  const sections = board ? dashboardSections(board) : [];
  const shown = sections.some((section) => section.id === scope) ? sections.filter((section) => section.id === scope) : sections;
  const cards = shown.flatMap((section) => section.cards);
  const names = new Map(board?.nodes.map((card) => [card.id, String(card.dashboardTitle || cardTitle(card) || 'Card')]));
  const layout = board?.dashboardLayout as DashboardLayout | undefined;
  const composition = layout && Object.hasOwn(layouts, layout) ? layouts[layout] : undefined;

  async function saveCopy() {
    const text = docs.text(path);
    const root = getState().vault?.path;
    if (!root || text === undefined || !getState().canEdit || saving || result?.damaged) return;
    setSaving(true);
    try {
      const copy = await window.nv.files.create('Dashboards', title, '.canvas', text);
      if (getState().vault?.path === root) openPath(copy, { where: 'tab' });
    } catch (err) {
      showError(err);
    } finally {
      setSaving(false);
    }
  }

  // Both views hold the same document while open. A canvas edit appears in the reader without a second read.
  useEffect(() => {
    let active = true;
    let release = () => {};
    setResult(undefined);
    setError('');
    void docs.acquire(path).then((text) => {
      if (!active) {
        docs.release(path);
        return;
      }
      setResult(readBoardText(text));
      const unsubscribe = docs.subscribe(path, (next) => setResult(readBoardText(next)));
      release = () => { unsubscribe(); docs.release(path); };
    }).catch((err) => {
      if (active) setError(errorMessage(err));
    });
    return () => {
      active = false;
      release();
    };
  }, [path]);

  useLayoutEffect(() => {
    if (editing || !reader.current) return;
    const target = pendingCard.current;
    const element = target ? document.getElementById(id + target) : null;
    if (restore.current) {
      reader.current.scrollTop = readerScroll.current;
      if (!element) reader.current.focus({ preventScroll: true });
      restore.current = false;
    }
    if (element) {
      pendingCard.current = undefined;
      element.focus();
    }
  }, [editing, result, scope, id]);

  function goToCard(card: string) {
    const section = sections.find((candidate) => candidate.cards.some((node) => node.id === card));
    if (!section) return;
    if (!scope || scope === section.id) document.getElementById(id + card)?.focus();
    else {
      pendingCard.current = card;
      setScope(section.id);
    }
  }

  function openCanvas(card?: string) {
    readerScroll.current = reader.current?.scrollTop ?? 0;
    setInitialCard(card);
    setEditing(true);
  }

  function returnFromCanvas(card?: string) {
    if (card && card !== initialCard) {
      const section = sections.find((candidate) => candidate.cards.some((node) => node.id === card));
      if (section && scope && scope !== section.id) setScope(section.id);
      pendingCard.current = card;
    } else {
      restore.current = true;
      if (card) pendingCard.current = card;
    }
    setEditing(false);
  }

  if (deciding) return <ViewHeader tab={tab} menu={() => fileMenu(path)} />;

  if (editing) return (
    <WorkflowFilters.Provider value={filters}>
      <ViewHeader tab={tab} menu={() => fileMenu(path)} />
      <CanvasView tab={tab} onRead={returnFromCanvas} initialCard={initialCard} />
    </WorkflowFilters.Provider>
  );

  if (v2 && board) return (
    <WorkflowFilters.Provider value={filters}>
      <ViewHeader tab={tab} menu={() => fileMenu(path)} />
      <DashGridBoard path={path} board={board} v2={v2} onOpenCanvas={() => openCanvas()} />
    </WorkflowFilters.Provider>
  );

  return (
    <WorkflowFilters.Provider value={filters}>
      <ViewHeader tab={tab} />
      <div ref={reader} className="nv-page-scroll dashboard-reader" tabIndex={0} role="region" aria-label="Dashboard viewer">
        <div className="nv-page full dashboard-workspace">
          <PageHead icon="views" title={title} className="dashboard-heading" lead={board && !result?.damaged && sections.length ? [composition, plural(sections.length, 'source')].filter(Boolean).join(' · ') : undefined}
            actions={<>
              <button type="button" className="btn" onClick={() => openDashboards()}>All dashboards</button>
              {canEdit && result && !result.damaged && !isPrivatePath(path) && !/^Dashboards\//i.test(path) && (
                <button type="button" className="btn" disabled={saving} onClick={() => void saveCopy()}>Save a dashboard copy</button>
              )}
              {canEdit && result && !result.damaged && !isPrivatePath(path) && (
                <button type="button" className="btn" disabled={saving} onClick={() => void turnIntoWidgets()}>
                  <Icon name="grid" size={16} /> Turn into widgets
                </button>
              )}
              {canEdit && result && !result.damaged && !isPrivatePath(path) && (
                <button type="button" className="btn" onClick={() => openModal({ kind: 'dashboard', target: path })}>
                  <Icon name="plus" size={16} /> Add sources
                </button>
              )}
              <button type="button" className="btn pri" onClick={() => openCanvas()}>
                <Icon name="canvas" size={16} /> Open canvas
              </button>
            </>}
          />
          {error ? <p role="alert">{error}</p> : !result ? <p role="status">Opening dashboard…</p> : result.damaged ? (
            <p role="alert">This dashboard could not be read. Open its canvas for recovery options.</p>
          ) : !sections.length ? (
            <div className="dashboard-blank">
              <Icon name="canvas" size={32} />
              <h2>Add sources to your dashboard</h2>
              <p>Choose a project, note, view or pack in Add sources.</p>
            </div>
          ) : (
            <div className="dashboard-body">
              <nav className="dashboard-index" aria-label="Dashboard sources">
                <h2>Sources</h2>
                <select className="select dashboard-scope-select" aria-label="Show dashboard source" value={shown.length === sections.length ? '' : scope} onChange={(event) => setScope(event.currentTarget.value)}>
                  <option value="">All sources</option>
                  {sections.map(({ id, cards }) => <option key={id} value={id}>{String(cards[0].dashboardGroupTitle || names.get(cards[0].id))}</option>)}
                </select>
                <div className="dashboard-scope-buttons" role="group" aria-label="Show dashboard source">
                  <button type="button" aria-pressed={shown.length === sections.length} onClick={() => setScope('')}><Icon name="layers" size={16} /> All sources</button>
                  {sections.map(({ id, cards }) => (
                    <button type="button" key={id} aria-pressed={scope === id && shown.length < sections.length} onClick={() => setScope(id)}>
                      <Icon name={cards[0].dashboardPanel ? 'layers' : cards[0].file ? 'file' : 'views'} size={16} />
                      <span>{String(cards[0].dashboardGroupTitle || names.get(cards[0].id))}</span>
                    </button>
                  ))}
                </div>
                <details className="dashboard-map-detail">
                  <summary>Canvas map</summary>
                  <DashboardMap board={result.board} active={focused} onSelect={goToCard} />
                </details>
              </nav>
              <div className="dashboard-insights">
                <DashboardBrief cards={cards} onCard={goToCard} />
                <div className="dashboard-sources" data-layout={layout}>
                  {shown.map(({ id: sectionId, cards: members }) => (
                    <section className="dashboard-section" key={sectionId}>
                      <header className="dashboard-section-heading" onContextMenu={members[0].file ? (e) => showRowMenu(e, fileMenu(members[0].file!)) : undefined}>
                        <h2>
                          {/* A section from a note opens it (audit #32, polish 2); its menu is the note's own. */}
                          {members[0].file ? (
                            <button type="button" className="ln-link" title={`Open ${titleOf(members[0].file)}`} onClick={(e) => openPath(members[0].file!, { where: whereOf(e), heading: members[0].subpath?.replace(/^#/, '') })}>
                              {String(members[0].dashboardGroupTitle || names.get(members[0].id))}
                            </button>
                          ) : (
                            String(members[0].dashboardGroupTitle || names.get(members[0].id))
                          )}
                        </h2>
                        <span>{plural(members.length, 'panel')}</span>
                      </header>
                      <div className="dashboard-section-grid">
                        {members.map((card) => {
                          const edges = result.board.edges.filter((edge) => edge.fromNode === card.id && names.has(edge.toNode));
                          const heading = names.get(card.id);
                          return (
                            <article className="dashboard-panel" data-project-panel={card.dashboardPanel} id={id + card.id} tabIndex={-1} onFocus={() => setFocused(card.id)} key={card.id}>
                              <div className="dashboard-panel-content">
                                {card.type === 'group' ? (
                                  <h3>{heading}</h3>
                                ) : (
                                  <CardFace node={card} board={path} inDashboard onOpen={(target) => void openLink(target, card.file || path, whereNow())} />
                                )}
                              </div>
                              <footer className="dashboard-panel-footer">
                                {card.type === 'file' && card.file && (
                                  <button type="button" className="text-button" onClick={(e) => openPath(card.file!, { where: whereOf(e), heading: card.subpath?.replace(/^#/, '') })}>
                                    <Icon name="external" size={14} /> Open source
                                  </button>
                                )}
                                {edges.map((edge) => (
                                  <button type="button" key={edge.id} className="text-button" onClick={() => goToCard(edge.toNode)}>
                                    <Icon name="forward" size={14} /> {names.get(edge.toNode)}
                                  </button>
                                ))}
                                <button type="button" className="text-button dashboard-in-canvas" aria-label={`Show ${heading} on canvas`} onClick={() => openCanvas(card.id)}>
                                  <Icon name="canvas" size={15} /> Show on canvas
                                </button>
                              </footer>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </WorkflowFilters.Provider>
  );
}
