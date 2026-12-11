// Editable 12-column widget dashboard surface with on-page drag/resize, grid snapping,
// automatic collision pushing, arrow/Shift+arrow keyboard layout, undo/redo, whole-dashboard
// filter bar, drill-down drawer, full-screen show mode (auto-refresh & rotation), print/PDF,
// and save as picture.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  addWidgetToGrid,
  createHistory,
  duplicateWidgetInGrid,
  gridRowCount,
  moveWidget,
  nudgeWidgetByKey,
  pushHistory,
  redoHistory,
  removeWidgetFromGrid,
  resizeWidget,
  undoHistory,
  type DashHistory,
} from '../../../../shared/dash-grid';
import {
  createDefaultWidget,
  EMPTY_DASH_FILTERS,
  GRID_COLS,
  readDashboardV2,
  writeDashboardV2,
  type DashboardV2,
  type DashboardWidget,
  type DashFilterBarState,
} from '../../../../shared/dash-widgets';
import { readBoardText, type CanvasBoard } from '../../../../shared/project-canvas';
import { Icon } from '../../components/Icon';
import { PageHead } from '../../components/PageHead';
import { titleOf } from '../../state/actions';
import {
  hasSeenDashEditHint,
  isDashboardPinned,
  markDashEditHintSeen,
  setStartDashboard,
  togglePinDashboard,
  useDashPrefs,
  useDashSnapshot,
} from '../../state/dashState';
import { docs } from '../../state/docs';
import { getState, showError, toast, useApp } from '../../state/store';
import { DashDrillDrawer, type DrillRequest } from './DashDrillDrawer';
import { renderDashboardToPng } from './dashExportImage';
import { DashFilterBar } from './DashFilterBar';
import { DashWidgetEditor } from './DashWidgetEditor';
import { DashWidgetBody } from './DashWidgets';

const ROW_PX = 48;
const GAP_PX = 16;

const CONTENT_FIT_KINDS = new Set<DashboardWidget['kind']>([
  'tasks',
  'workload',
  'upcoming',
  'recent',
  'progress',
  'table',
  'board',
  'timeline',
]);

interface DragSession {
  mode: 'move' | 'resize';
  widgetId: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  colW: number;
  before: DashboardV2;
  changed: boolean;
}

export function DashGridBoard({
  path,
  board,
  v2,
  onOpenCanvas,
  compactStartPage = false,
}: {
  path: string;
  board: CanvasBoard;
  v2: DashboardV2;
  onOpenCanvas?(): void;
  compactStartPage?: boolean;
}) {
  const canEdit = useApp((s) => s.canEdit);
  const files = useApp((s) => s.files);
  const dashPrefs = useDashPrefs();
  const [editing, setEditing] = useState(false);
  const [showEditHint, setShowEditHint] = useState(false);
  const [history, setHistory] = useState<DashHistory<DashboardV2>>(() => createHistory(v2));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorState, setEditorState] = useState<{ widget: DashboardWidget; isNew: boolean } | null>(null);
  const [drill, setDrill] = useState<DrillRequest | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [lastUpdated, setLastUpdated] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const menuTriggerId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const keyboardOpenMenuRef = useRef(false);
  void compactStartPage;

  // Full-screen show mode state
  const [showMode, setShowMode] = useState(false);
  const [refreshSec, setRefreshSec] = useState<number>(v2.showMode?.refreshSec ?? 60);
  const [rotateOn, setRotateOn] = useState<boolean>(v2.showMode?.rotate ?? false);
  const [rotateSec, setRotateSec] = useState<number>(v2.showMode?.rotateSec ?? 30);
  const [rotateIndex, setRotateIndex] = useState(0);
  const [rotatedDash, setRotatedDash] = useState<{ path: string; v2: DashboardV2 } | null>(null);
  const [exporting, setExporting] = useState(false);

  const gridRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const historyRef = useRef(history);
  historyRef.current = history;
  const showModeRef = useRef(showMode);
  showModeRef.current = showMode;
  const mountedRef = useRef(true);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const inspectorBeforeRef = useRef<DashboardV2 | null>(null);
  const localWriteRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  // Sync external file changes into history when not actively dragging or right after our own save.
  useEffect(() => {
    if (dragRef.current) return;
    if (Date.now() - localWriteRef.current < 400) return;
    setHistory((prev) => {
      if (JSON.stringify(prev.present) === JSON.stringify(v2)) return prev;
      return createHistory(v2);
    });
  }, [v2, path]);

  // All saved widget dashboards for Show mode rotation
  const allDashboardPaths = useMemo(
    () =>
      files
        .filter((f) => /^Dashboards\/.*\.canvas$/i.test(f.rel))
        .sort((a, b) => Number(isDashboardPinned(b.rel)) - Number(isDashboardPinned(a.rel)) || b.mtime - a.mtime)
        .map((f) => f.rel),
    [files, dashPrefs.pinned],
  );

  // Current displayed dashboard (either this dashboard, or the currently rotated one in Show mode)
  const activePath = showMode && rotatedDash ? rotatedDash.path : path;
  const activeV2 = showMode && rotatedDash ? rotatedDash.v2 : history.present;
  const filters: DashFilterBarState = activeV2.filters ?? EMPTY_DASH_FILTERS;

  const viewPaths = useMemo(
    () => activeV2.widgets.map((w) => w.data?.viewPath).filter((p): p is string => !!p),
    [activeV2.widgets],
  );

  const { snapshot, cache, refresh: refreshTasks } = useDashSnapshot(viewPaths, refreshTick);

  useEffect(() => {
    setLastUpdated(new Date());
  }, [snapshot.revision, snapshot.tasksRevision]);

  const closeMoreMenu = useCallback(() => {
    try {
      menuRef.current?.hidePopover?.();
    } catch {}
  }, []);

  const toggleEditing = useCallback(() => {
    setEditing((prev) => {
      const next = !prev;
      if (next) {
        if (!hasSeenDashEditHint()) {
          setShowEditHint(true);
          markDashEditHintSeen();
        }
      } else {
        setShowEditHint(false);
        setEditorState(null);
      }
      return next;
    });
  }, []);

  const openInspector = useCallback((widget: DashboardWidget) => {
    inspectorBeforeRef.current = historyRef.current.present;
    setSelectedId(widget.id);
    setEditorState({ widget, isNew: false });
  }, []);

  function handleMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1 + items.length) % items.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeMoreMenu();
      menuTriggerRef.current?.focus();
    }
  }

  const persistV2 = useCallback(
    async (nextV2: DashboardV2) => {
      if (!getState().canEdit) return;
      localWriteRef.current = Date.now();
      const updated = writeDashboardV2(board, nextV2);
      const text = JSON.stringify(updated, null, 2);
      try {
        await docs.writeThrough(path, text, 'dashboard-v2');
      } catch (err) {
        showError(err);
      }
    },
    [board, path],
  );

  const commitV2 = useCallback(
    (nextV2: DashboardV2, recordHistory = true) => {
      setHistory((prev) => (recordHistory ? pushHistory(prev, nextV2) : { ...prev, present: nextV2 }));
      void persistV2(nextV2);
    },
    [persistV2],
  );

  const doUndo = useCallback(() => {
    const prev = historyRef.current;
    if (!prev.past.length) return;
    const undone = undoHistory(prev);
    historyRef.current = undone;
    setHistory(undone);
    void persistV2(undone.present);
  }, [persistV2]);

  const doRedo = useCallback(() => {
    const prev = historyRef.current;
    if (!prev.future.length) return;
    const redone = redoHistory(prev);
    historyRef.current = redone;
    setHistory(redone);
    void persistV2(redone.present);
  }, [persistV2]);

  // Global keyboard shortcuts for Undo/Redo in Edit mode, and Escape to exit Show mode.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showMode && e.key === 'Escape') {
        e.preventDefault();
        exitShowMode();
        return;
      }
      if (!editing || editorState || drill) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.matches?.('input, textarea, select') || target.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) doRedo();
        else doUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        doRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, editorState, drill, showMode, doUndo, doRedo]);

  // Show mode: auto-refresh interval
  useEffect(() => {
    if (!showMode || refreshSec <= 0) return;
    const id = setInterval(() => {
      setRefreshTick((n) => n + 1);
      setLastUpdated(new Date());
    }, refreshSec * 1000);
    return () => clearInterval(id);
  }, [showMode, refreshSec]);

  // Show mode: rotate between dashboards
  const loadRotatedDashboard = useCallback(async (targetPath: string) => {
    if (targetPath === path) {
      setRotatedDash(null);
      return;
    }
    try {
      const raw = await window.nv.files.readText(targetPath);
      if (!mountedRef.current || !showModeRef.current) return;
      const parsed = readBoardText(raw);
      const next = !parsed.damaged ? readDashboardV2(parsed.board) : null;
      if (next) setRotatedDash({ path: targetPath, v2: next });
    } catch {
      // Skip unreadable dashboards during rotation
    }
  }, [path]);

  useEffect(() => {
    if (!showMode || !rotateOn || allDashboardPaths.length < 2 || rotateSec <= 0) return;
    const id = setInterval(() => {
      setRotateIndex((prev) => {
        const nextIdx = (prev + 1) % allDashboardPaths.length;
        void loadRotatedDashboard(allDashboardPaths[nextIdx]);
        return nextIdx;
      });
    }, rotateSec * 1000);
    return () => clearInterval(id);
  }, [showMode, rotateOn, rotateSec, allDashboardPaths, loadRotatedDashboard]);

  function enterShowMode() {
    setEditing(false);
    setRotateIndex(Math.max(0, allDashboardPaths.indexOf(path)));
    setRotatedDash(null);
    setLastUpdated(new Date());
    setShowMode(true);
    try {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } catch {}
  }

  function exitShowMode() {
    setShowMode(false);
    setRotatedDash(null);
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  function stepRotate(delta: -1 | 1) {
    if (allDashboardPaths.length < 2) return;
    const nextIdx = (rotateIndex + delta + allDashboardPaths.length) % allDashboardPaths.length;
    setRotateIndex(nextIdx);
    void loadRotatedDashboard(allDashboardPaths[nextIdx]);
  }

  // Pointer drag (move by header) & corner resize
  function startPointerOp(e: React.PointerEvent, widget: DashboardWidget, mode: 'move' | 'resize') {
    if (!editing || e.button !== 0) return;
    if (mode === 'move' && (e.target as HTMLElement).closest('button, input, select, textarea, a')) return;
    const grid = gridRef.current;
    if (!grid) return;
    e.preventDefault();
    const rect = grid.getBoundingClientRect();
    const colW = Math.max(40, (rect.width - GAP_PX * (GRID_COLS - 1)) / GRID_COLS);
    const before = history.present;
    dragRef.current = {
      mode,
      widgetId: widget.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: widget.x,
      origY: widget.y,
      origW: widget.w,
      origH: widget.h,
      colW,
      before,
      changed: false,
    };
    setSelectedId(widget.id);
    setDraggingId(widget.id);
    setDragGhost({ x: widget.x, y: widget.y, w: widget.w, h: widget.h });

    const onMove = (ev: PointerEvent) => {
      const s = dragRef.current;
      if (!s) return;
      const dxCols = Math.round((ev.clientX - s.startX) / (s.colW + GAP_PX));
      const dyRows = Math.round((ev.clientY - s.startY) / (ROW_PX + GAP_PX));
      if (dxCols === 0 && dyRows === 0 && !s.changed) return;
      s.changed = true;
      const nextWidgets =
        s.mode === 'move'
          ? moveWidget(s.before.widgets, s.widgetId, s.origX + dxCols, s.origY + dyRows)
          : resizeWidget(s.before.widgets, s.widgetId, s.origW + dxCols, s.origH + dyRows);
      const moved = nextWidgets.find((w) => w.id === s.widgetId);
      if (moved) setDragGhost({ x: moved.x, y: moved.y, w: moved.w, h: moved.h });
      setHistory((prev) => {
        const next = { ...prev, present: { ...prev.present, widgets: nextWidgets } };
        historyRef.current = next;
        return next;
      });
    };

    const detach = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (dragCleanupRef.current === detach) dragCleanupRef.current = null;
    };

    const onUp = () => {
      detach();
      const s = dragRef.current;
      dragRef.current = null;
      setDraggingId(null);
      setDragGhost(null);
      if (s?.changed) {
        const prev = historyRef.current;
        const updated = prev.present;
        const nextHist = pushHistory({ ...prev, present: s.before }, updated);
        historyRef.current = nextHist;
        setHistory(nextHist);
        void persistV2(updated);
      }
    };

    const onCancel = () => {
      detach();
      const s = dragRef.current;
      dragRef.current = null;
      setDraggingId(null);
      setDragGhost(null);
      if (s?.changed) {
        const prev = historyRef.current;
        const restored = { ...prev, present: s.before };
        historyRef.current = restored;
        setHistory(restored);
      }
    };

    dragCleanupRef.current?.();
    dragCleanupRef.current = detach;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  function handleWidgetKeyDown(e: React.KeyboardEvent, widget: DashboardWidget) {
    if (!editing) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.matches?.('input, textarea, select') || target.isContentEditable)) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const nextWidgets = nudgeWidgetByKey(history.present.widgets, widget.id, e.key, e.shiftKey);
      commitV2({ ...history.present, widgets: nextWidgets });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      removeWidget(widget);
    } else if (e.key.toLowerCase() === 'd' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      duplicateWidget(widget.id);
    }
  }

  function saveWidgetFromEditor(saved: DashboardWidget) {
    const isNew = editorState?.isNew ?? false;
    const nextWidgets = isNew
      ? addWidgetToGrid(history.present.widgets, saved)
      : history.present.widgets.map((w) => (w.id === saved.id ? saved : w));
    const nextV2 = { ...history.present, widgets: nextWidgets };
    if (!isNew && inspectorBeforeRef.current) {
      const before = inspectorBeforeRef.current;
      inspectorBeforeRef.current = null;
      if (JSON.stringify(before) !== JSON.stringify(nextV2)) {
        const nextHist = pushHistory({ ...historyRef.current, present: before }, nextV2);
        historyRef.current = nextHist;
        setHistory(nextHist);
      }
      void persistV2(nextV2);
    } else {
      commitV2(nextV2);
    }
    setSelectedId(saved.id);
    setEditorState(null);
  }

  function closeEditor() {
    inspectorBeforeRef.current = null;
    setEditorState(null);
  }

  function duplicateWidget(id: string) {
    const res = duplicateWidgetInGrid(history.present.widgets, id);
    if (!res.created) return;
    commitV2({ ...history.present, widgets: res.widgets });
    setSelectedId(res.created.id);
    toast(`Duplicated “${res.created.title.replace(/ \(copy\)$/, '')}”.`, { label: 'Undo', run: doUndo });
  }

  function removeWidget(widget: DashboardWidget) {
    const nextWidgets = removeWidgetFromGrid(history.present.widgets, widget.id);
    commitV2({ ...history.present, widgets: nextWidgets });
    if (selectedId === widget.id) setSelectedId(null);
    toast(`Removed “${widget.title}”.`, { label: 'Undo', run: doUndo });
  }

  function updateWidgetInline(id: string, patch: Partial<DashboardWidget>) {
    const nextWidgets = history.present.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w));
    commitV2({ ...history.present, widgets: nextWidgets }, false);
  }

  function updateFilters(nextFilters: DashFilterBarState) {
    if (showMode && rotatedDash) {
      setRotatedDash({ ...rotatedDash, v2: { ...rotatedDash.v2, filters: nextFilters } });
      return;
    }
    commitV2({ ...history.present, filters: nextFilters }, false);
  }

  async function handlePrintPdf() {
    if (exporting) return;
    setExporting(true);
    try {
      const saved = await window.nv.exports.pdf(titleOf(activePath));
      if (saved) {
        toast(`Saved ${saved.split(/[\\/]/).pop()}.`, { label: 'Show', run: () => void window.nv.exports.reveal(saved) });
      }
    } catch {
      window.print();
    } finally {
      setExporting(false);
    }
  }

  async function handleSavePicture() {
    if (exporting || !gridRef.current) return;
    setExporting(true);
    try {
      const png = await renderDashboardToPng(gridRef.current, titleOf(activePath));
      const saved = await window.nv.exports.drawing(titleOf(activePath), 'png', png);
      if (saved) {
        toast(`Saved picture ${saved.split(/[\\/]/).pop()}.`, { label: 'Show', run: () => void window.nv.exports.reveal(saved) });
      }
    } catch (err) {
      showError(err);
    } finally {
      setExporting(false);
    }
  }

  const title = titleOf(activePath);
  const pinned = isDashboardPinned(path);
  const isStart = dashPrefs.startPage === path;
  const rowsCount = gridRowCount(activeV2.widgets);
  const refreshedLabel = `Updated ${lastUpdated.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`;
  const inspectorOpen = !showMode && !!editorState && !editorState.isNew;

  return (
    <div className={`nv-page-scroll dashboard-reader biz-dash-page${editing ? ' is-editing' : ''}${showMode ? ' is-show-mode' : ''}`}>
      <div className="nv-page full dashboard-workspace biz-dash-shell">
        {showMode ? (
          <PageHead
            className="biz-dash-show-bar"
            title={title}
            lead={
              <span className="biz-dash-live-meta">
                <span className="biz-dash-live-dot" aria-hidden="true" />
                <span>{refreshedLabel}</span>
                {allDashboardPaths.length > 1 && (
                  <span>· {rotateIndex + 1} of {allDashboardPaths.length}</span>
                )}
              </span>
            }
            actions={
              <div className="biz-dash-show-controls">
                <label className="biz-dash-show-field">
                  <span>Refresh</span>
                  <select
                    className="select"
                    aria-label="Auto refresh interval"
                    value={refreshSec}
                    onChange={(e) => setRefreshSec(Number(e.currentTarget.value))}
                  >
                    <option value={0}>Off</option>
                    <option value={30}>Every 30 s</option>
                    <option value={60}>Every 1 min</option>
                    <option value={300}>Every 5 min</option>
                  </select>
                </label>

                {allDashboardPaths.length > 1 && (
                  <>
                    <label className="biz-dash-toggle-row">
                      <input type="checkbox" checked={rotateOn} onChange={(e) => setRotateOn(e.currentTarget.checked)} />
                      <span>Rotate</span>
                    </label>
                    {rotateOn && (
                      <select
                        className="select"
                        aria-label="Rotate interval"
                        value={rotateSec}
                        onChange={(e) => setRotateSec(Number(e.currentTarget.value))}
                      >
                        <option value={15}>15 s</option>
                        <option value={30}>30 s</option>
                        <option value={60}>1 min</option>
                        <option value={120}>2 min</option>
                      </select>
                    )}
                    <button type="button" className="icon-button" aria-label="Previous dashboard" onClick={() => stepRotate(-1)}>
                      <Icon name="back" size={16} />
                    </button>
                    <button type="button" className="icon-button" aria-label="Next dashboard" onClick={() => stepRotate(1)}>
                      <Icon name="forward" size={16} />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setRefreshTick((n) => n + 1);
                    setLastUpdated(new Date());
                  }}
                >
                  <Icon name="refresh" size={15} /> Refresh
                </button>
                <button type="button" className="btn pri" onClick={exitShowMode}>
                  <Icon name="close" size={15} /> Exit show mode
                </button>
              </div>
            }
          />
        ) : (
          <PageHead
            icon="views"
            title={title}
            className="dashboard-heading biz-dash-head"
            lead={refreshedLabel}
            actions={
              <div className="biz-dash-toolbar">
                {canEdit && (
                  <button
                    type="button"
                    className={editing ? 'btn pri' : 'btn'}
                    aria-pressed={editing}
                    onClick={toggleEditing}
                  >
                    <Icon name={editing ? 'check' : 'edit'} size={15} /> {editing ? 'Done' : 'Edit'}
                  </button>
                )}
                {editing && (
                  <>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setEditorState({ widget: createDefaultWidget('number'), isNew: true })}
                    >
                      <Icon name="plus" size={15} /> Add widget
                    </button>
                    <button type="button" className="icon-button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!history.past.length} onClick={doUndo}>
                      <Icon name="undo" size={15} />
                    </button>
                    <button type="button" className="icon-button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!history.future.length} onClick={doRedo}>
                      <Icon name="refresh" size={15} />
                    </button>
                  </>
                )}
                {!editing && (
                  <>
                    <button type="button" className="btn" onClick={enterShowMode}>
                      <Icon name="present" size={15} /> Show
                    </button>
                    <button
                      ref={menuTriggerRef}
                      id={menuTriggerId}
                      type="button"
                      className="icon-button biz-dash-more-trigger"
                      aria-label="More dashboard actions"
                      title="More actions"
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      {...({ commandfor: menuId, command: 'toggle-popover' } as Record<string, string>)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
                          keyboardOpenMenuRef.current = true;
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (!menuOpen) menuTriggerRef.current?.click();
                            else menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
                          }
                        }
                      }}
                    >
                      <Icon name="more" size={16} />
                    </button>
                    <div
                      ref={menuRef}
                      id={menuId}
                      popover="auto"
                      className="biz-dash-more-menu"
                      onToggle={(e) => {
                        const open = (e.nativeEvent as ToggleEvent).newState === 'open';
                        setMenuOpen(open);
                        if (open && keyboardOpenMenuRef.current) {
                          keyboardOpenMenuRef.current = false;
                          menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
                        } else if (!open) {
                          keyboardOpenMenuRef.current = false;
                        }
                      }}
                    >
                      <div
                        className="biz-dash-menu-list"
                        aria-labelledby={menuTriggerId}
                        {...({ focusgroup: 'menu nomemory' } as Record<string, string>)}
                        onKeyDown={handleMenuKeyDown}
                      >
                        <button
                          type="button"
                          className="biz-dash-menu-item"
                          disabled={exporting}
                          onClick={() => {
                            closeMoreMenu();
                            void handlePrintPdf();
                          }}
                        >
                          <Icon name="pdf" size={15} /> Print / PDF
                        </button>
                        <button
                          type="button"
                          className="biz-dash-menu-item"
                          disabled={exporting}
                          onClick={() => {
                            closeMoreMenu();
                            void handleSavePicture();
                          }}
                        >
                          <Icon name="image" size={15} /> Save picture
                        </button>
                        <button
                          type="button"
                          className="biz-dash-menu-item"
                          onClick={() => {
                            closeMoreMenu();
                            const nowPinned = togglePinDashboard(path);
                            toast(nowPinned ? `Pinned “${title}”.` : `Unpinned “${title}”.`);
                          }}
                        >
                          <Icon name="pin" size={15} /> {pinned ? 'Unpin dashboard' : 'Pin dashboard'}
                        </button>
                        <button
                          type="button"
                          className="biz-dash-menu-item"
                          onClick={() => {
                            closeMoreMenu();
                            setStartDashboard(isStart ? null : path);
                            toast(isStart ? 'Start page reset to Today.' : `“${title}” is now your start page.`);
                          }}
                        >
                          <Icon name="home" size={15} /> {isStart ? 'Remove as start page' : 'Set as start page'}
                        </button>
                        {onOpenCanvas && board.nodes.length > 0 && (
                          <button
                            type="button"
                            className="biz-dash-menu-item"
                            onClick={() => {
                              closeMoreMenu();
                              onOpenCanvas();
                            }}
                          >
                            <Icon name="canvas" size={15} /> Open canvas
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            }
          />
        )}

        {editing && showEditHint && (
          <div className="biz-dash-edit-hint" role="status">
            <span>Drag a widget by its header to move, drag the bottom-right corner to resize, or focus a widget and use arrow keys and Shift+arrows.</span>
            <button type="button" className="icon-button" aria-label="Dismiss editing hint" onClick={() => setShowEditHint(false)}>
              <Icon name="close" size={14} />
            </button>
          </div>
        )}

        <DashFilterBar filters={filters} snapshot={snapshot} onChange={updateFilters} />

        <div className={`biz-dash-stage${inspectorOpen ? ' has-inspector' : ''}`}>
          <div className="biz-dash-stage-main">
            {activeV2.widgets.length === 0 ? (
              <section className="dashboard-blank biz-dash-empty-board">
                <Icon name="grid" size={32} />
                <h2>This dashboard has no widgets yet</h2>
                <p>Add a number tile, chart, task list, table, calendar or quick capture box to start building your page.</p>
                {canEdit && (
                  <button
                    type="button"
                    className="btn pri"
                    onClick={() => {
                      setEditing(true);
                      setEditorState({ widget: createDefaultWidget('number'), isNew: true });
                    }}
                  >
                    <Icon name="plus" size={16} /> Add first widget
                  </button>
                )}
              </section>
            ) : (
              <div
                ref={gridRef}
                className="biz-dash-grid"
                style={{ ['--dash-rows' as string]: Math.max(4, rowsCount) }}
              >
                {editing && dragGhost && (
                  <div
                    className="biz-dash-drop-ghost"
                    aria-hidden="true"
                    style={{
                      ['--w-col' as string]: `${dragGhost.x + 1} / span ${dragGhost.w}`,
                      ['--w-row' as string]: `${dragGhost.y + 1} / span ${dragGhost.h}`,
                    }}
                  />
                )}
                {activeV2.widgets.map((widget) => {
                  const selected = editing && selectedId === widget.id;
                  const dragging = draggingId === widget.id;
                  const integratedHead =
                    !editing && (widget.kind === 'number' || widget.kind === 'heading' || widget.kind === 'divider');
                  const contentFit = !editing && CONTENT_FIT_KINDS.has(widget.kind) && !widget.needsSetup;
                  return (
                    <article
                      key={widget.id}
                      tabIndex={editing ? 0 : undefined}
                      aria-label={editing ? `${widget.title} widget, column ${widget.x + 1} of 12, width ${widget.w}. Arrow keys move, Shift+arrows resize.` : widget.title}
                      className={`biz-dash-widget kind-${widget.kind}${selected ? ' is-selected' : ''}${dragging ? ' is-dragging' : ''}${contentFit ? ' is-content-fit' : ''}${integratedHead ? ' is-integrated' : ''}`}
                      style={{
                        ['--w-col' as string]: `${widget.x + 1} / span ${widget.w}`,
                        ['--w-row' as string]: `${widget.y + 1} / span ${widget.h}`,
                      }}
                      onFocus={() => editing && setSelectedId(widget.id)}
                      onKeyDown={(e) => handleWidgetKeyDown(e, widget)}
                    >
                      {!integratedHead && (
                        <header
                          className="biz-dash-w-head"
                          onPointerDown={(e) => startPointerOp(e, widget, 'move')}
                          onDoubleClick={() => {
                            if (editing) openInspector(widget);
                          }}
                        >
                          {editing && (
                            <span className="biz-dash-grip" aria-hidden="true">
                              <Icon name="grip" size={14} />
                            </span>
                          )}
                          <h3>{widget.title}</h3>
                          {widget.ignoreFilters && <span className="biz-dash-own-badge">Own filters</span>}
                          {editing && (
                            <div className="biz-dash-w-actions">
                              <button
                                type="button"
                                className="icon-button"
                                aria-label={`Configure ${widget.title}`}
                                title="Edit widget"
                                onClick={() => openInspector(widget)}
                              >
                                <Icon name="settings" size={14} />
                              </button>
                              <button
                                type="button"
                                className="icon-button"
                                aria-label={`Duplicate ${widget.title}`}
                                title="Duplicate (D)"
                                onClick={() => duplicateWidget(widget.id)}
                              >
                                <Icon name="copy" size={14} />
                              </button>
                              <button
                                type="button"
                                className="icon-button"
                                aria-label={`Remove ${widget.title}`}
                                title="Remove (Delete)"
                                onClick={() => removeWidget(widget)}
                              >
                                <Icon name="trash" size={14} />
                              </button>
                            </div>
                          )}
                        </header>
                      )}

                      <div className="biz-dash-w-body">
                        <DashWidgetBody
                          widget={widget}
                          boardPath={activePath}
                          snapshot={snapshot}
                          cache={cache}
                          filters={filters}
                          editing={editing}
                          onDrill={setDrill}
                          onTaskChanged={refreshTasks}
                          onUpdateWidget={editing ? (patch) => updateWidgetInline(widget.id, patch) : undefined}
                          onConfigure={canEdit ? () => openInspector(widget) : undefined}
                        />
                      </div>

                      {editing && (
                        <button
                          type="button"
                          className="biz-dash-w-resize"
                          aria-label={`Resize ${widget.title}`}
                          title="Drag corner to resize, or press Shift+arrow keys"
                          onPointerDown={(e) => startPointerOp(e, widget, 'resize')}
                        >
                          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                            <path d="M10.5 3.5 3.5 10.5M10.5 7.5 7.5 10.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                          </svg>
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {inspectorOpen && editorState && (
            <DashWidgetEditor
              mode="inspector"
              initial={editorState.widget}
              isNew={false}
              boardPath={path}
              snapshot={snapshot}
              filters={filters}
              onLiveChange={(draft) => updateWidgetInline(draft.id, draft)}
              onSave={saveWidgetFromEditor}
              onClose={closeEditor}
            />
          )}
        </div>
      </div>

      {editorState && editorState.isNew && (
        <DashWidgetEditor
          mode="dialog"
          initial={editorState.widget}
          isNew={true}
          boardPath={path}
          snapshot={snapshot}
          filters={filters}
          onSave={saveWidgetFromEditor}
          onClose={closeEditor}
        />
      )}

      <DashDrillDrawer
        request={drill}
        onClose={() => setDrill(null)}
        onTaskChanged={refreshTasks}
      />
    </div>
  );
}
