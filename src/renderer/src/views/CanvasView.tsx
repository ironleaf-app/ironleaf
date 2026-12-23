// Canvas: an open board of cards (text, stickies, notes, pictures and files, web links, groups) joined by lines, saved as
// a .canvas file in the open JSON Canvas format (jsoncanvas.org) so any app that reads the format can open it. Our own
// extras (a card's lock, a sticky, a line's style, what a card shows of a project) are extra properties the format
// allows; other readers ignore them.
//
// Moving around works every common way: drag empty space (or hold Space, or the middle button, anywhere), scroll or
// two-finger scroll, arrow keys, one finger on a touch screen, or the map; Ctrl+scroll, a pinch (trackpad or touch
// screen), + and − zoom (canvas/navigation.ts). Shift+drag on empty space draws a box to select cards. Far out, each
// card becomes its overview (canvas/Overview.tsx) and group names stay readable without landing on each other.
//
// Double-click to write a card there; type straight into any card (the
// app's own editor); drag a card's edge dot to join it to another card (or let go on empty space for a new one);
// resize from any corner or edge (Shift keeps the proportions); cards snap to the grid and to each other.
//
// A project's canvas and the portfolio board (src/shared/project-canvas.ts) are canvases too: their cards are drawn from
// the project files and kept in step with them (canvas/BoundCards.tsx), and edits on them write the project files.

import { droppedTarget } from '../../../shared/canvas-refs';
import { appendDashboard } from '../../../shared/dashboard';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Project } from '../../../shared/project-file';
import type { ProjectView } from '../../../shared/types';
import {
  applyItemEdit,
  closeUpColumn,
  columnAt,
  columnOf,
  columnsFor,
  columnValue,
  fileCard,
  hiddenKey,
  layoutPortfolio,
  parseItem,
  placeInGroup,
  readBoardText,
  RISK_LEVELS,
  syncPortfolio,
  syncProject,
  tidyKept,
  withWords,
  type CanvasBoard,
  type CanvasEdge,
  type CanvasNode,
  type ItemEdit,
  type PortfolioEntry,
  type PortfolioGroupBy,
} from '../../../shared/project-canvas';
import { confirm, prompt } from '../components/Dialogs';
import { LivePresenceBadges } from '../components/BizLiveNotes';
import { fileIcon, Icon } from '../components/Icon';
import { openMenu, type MenuItem } from '../components/Menu';
import { PageHead } from '../components/PageHead';
import { pickFile } from '../components/Pickers';
import { isDrawingPath } from '../../../shared/drawing';
import { nowIso } from '../../../shared/hub';
import { plural } from '../../../shared/words';
import { openProjectTasks, wantsDone } from '../../../shared/project-close';
import { useProjectCloser } from './project/useProjectCloser';
import { pastedPictureName } from '../lib/attach';
import { isImage, resolveAny } from '../lib/resolve';
import * as A from '../state/actions';
import { fileMenu } from '../state/menus';
import { docs, useSaveState } from '../state/docs';
import { getState, loadFiles, loadNotes, showError, toast, useApp } from '../state/store';
import { workCall } from '../state/workModules';
import type { TabState } from '../state/workspace';
import { ADD_HINT, ADDABLE, BoundFace, editableWords, isBoundCard, type BoundHandlers } from './canvas/BoundCards';
import { CardEditor } from './canvas/CardEditor';
import { CardFace, cardWords } from './canvas/CardFace';
import { updateDocCanvas } from '../state/docKind';
import { align, bounds, distribute, driftedAway, edgePath, facing, freeNear, GRID, HANDLES, INK_MIN, intersects, layout, MIN_H, MIN_W, openingView, resizeRect, scaleInto, snapGrid, snapMove, viewFor, type Alignment, type Guide, type Handle, type Layout, type LineStyle, type Rect, type Side } from './canvas/geometry';
import { HIGHLIGHT_COLOUR, HIGHLIGHT_SIZES, inkData, inkHitsAlong, inkShape, isInk, PEN_SIZES, rescaleInk, smoothPoint, strokeNode, type InkPoint } from './canvas/ink';
import { InkLayer, type InkHandlers } from './canvas/InkLayer';
import { DRAG_MIME as VIEW_ROW_MIME } from './saved/common';
import { TaskCardFace } from './canvas/TaskCard';
import { readTaskDrag, taskCardNode, TASK_CARD_MIME } from '../lib/taskCards';
import { Minimap } from './canvas/Minimap';
import { arrowPan, between, clampZoom, easeOut, fitGroupLabels, levels, LABEL_PX, pinchView, styleZoom, wheelIntent, zoomAround, type LabelFit } from './canvas/navigation';
import { Overview } from './canvas/Overview';
import { loadPortfolio } from './canvas/projectBoards';
import { isEnterKey } from '../lib/enterKey';
import { useAccount } from '../components/account/accountState';
import { fitTypedName } from '../../../shared/paths';
import { BottomToolbar, type WhiteboardTool } from './canvas/whiteboard/BottomToolbar';
import { ExportDialog } from './canvas/whiteboard/ExportDialog';
import type { ExportScope } from './canvas/whiteboard/export';
import {
  boardMeta,
  commentsInsideFrame,
  createFrameNode,
  createFreeTextNode,
  createShapeNode,
  createTableNode,
  edgeEndOf,
  edgeIsDashed,
  edgeLineStyle,
  expandWithFrameChildren,
  framesInOrder,
  isDashboardBoard,
  isFrame,
  isFreeText,
  isShape,
  isSticky,
  isTable,
  nodeMeta,
  nodeRotation,
  nodesInsideFrame,
  parsePastedList,
  pastedStickies,
  type ShapeKind,
  type VotingState,
} from './canvas/whiteboard/model';
import { applyChange, sortStickiesByColourOp, sortStickiesByVotesOp, tidyIntoGridOp, type BoardOp } from './canvas/whiteboard/ops';
import { KeyboardHelpDialog } from './canvas/whiteboard/KeyboardHelpDialog';
import { LayersPanel } from './canvas/whiteboard/LayersPanel';
import { PresentOverlay } from './canvas/whiteboard/PresentOverlay';
import { EdgeSelectionBar, WhiteboardSelectionBar } from './canvas/whiteboard/SelectionBar';
import { ShapeCard } from './canvas/whiteboard/ShapeCard';
import { SHAPE_BY_KIND, shapeAnchor } from './canvas/whiteboard/shapes';
import {
  buildThemePrompt,
  clusterStickiesOp,
  extractNodeStyle,
  isDiagramNode,
  mindMapChildOp,
  mindMapSiblingOp,
  nextFlowShapeOp,
  nextStickyNode,
  parseThemeClusters,
  pasteNodeStyleOp,
  type CopiedStyle,
} from './canvas/whiteboard/smartOps';
import { StickyFit } from './canvas/whiteboard/StickyFit';
import { TableCard } from './canvas/whiteboard/TableCard';
import { TemplateDialog } from './canvas/whiteboard/TemplateDialog';
import { visibleBoard } from './canvas/whiteboard/viewport';
import { CommentsPinsLayer, CommentThreadPopover, NodeVoteBadge, VotingBar, WorkshopTimer } from './canvas/whiteboard/WorkshopOverlay';

type CNode = CanvasNode;
type CEdge = CanvasEdge;
type Board = CanvasBoard;
type View = { x: number; y: number; k: number };
/** What the pointer does on the board: select, hand, sticky, shape, text, line, ink, frame, or comment. */
type Tool = WhiteboardTool;

const PRESETS: Record<string, { name: string; var: string }> = {
  '1': { name: 'Red', var: '--canvas-1' },
  '2': { name: 'Orange', var: '--canvas-2' },
  '3': { name: 'Yellow', var: '--canvas-3' },
  '4': { name: 'Green', var: '--canvas-4' },
  '5': { name: 'Cyan', var: '--canvas-5' },
  '6': { name: 'Purple', var: '--canvas-6' },
};

const colorOf = (c?: string) => (!c ? undefined : PRESETS[c] ? `var(${PRESETS[c].var})` : /^#[0-9a-f]{3,8}$/i.test(c) ? c : undefined);
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const isNotePath = (p?: string) => /\.md$/i.test(p ?? '');
/** A stroke's colour: its canvas preset, else the ink colour of the theme. */
const inkColour = (c?: string) => colorOf(c) ?? 'var(--draw-ink)';
const inkColourOf = (n: CanvasNode) => inkColour(n.color);
const locked = (n?: CNode) => n?.nvLocked === true;
const lineOf = (e: CEdge): LineStyle => edgeLineStyle(e);
const stored = (key: string, fallback: boolean) => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
};
const store = (key: string, on: boolean) => {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // Kept for this time only.
  }
};

/** A group name's width at full size (px), measured in the app's own type. */
const labelWidths = new Map<string, number>();
let measurer: CanvasRenderingContext2D | null = null;
function labelWidth(text: string): number {
  const known = labelWidths.get(text);
  if (known !== undefined) return known;
  if (!measurer) {
    measurer = document.createElement('canvas').getContext('2d');
    const ui = getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || 'sans-serif';
    if (measurer) measurer.font = `650 ${LABEL_PX}px ${ui}`;
  }
  const raw = measurer?.measureText(text).width ?? text.length * 8.8;
  // Cushion slightly for semibold metrics and webfont rendering so the last letter never clips.
  const w = Math.ceil(raw * 1.08) + 6;
  labelWidths.set(text, w);
  return w;
}

const NAV_WORDS = 'Drag to move around · Ctrl+scroll or pinch to zoom · Shift+drag to select';



function edgeEnds(e: CEdge, byId: Map<string, CNode>) {
  const from = byId.get(e.fromNode)!;
  const to = byId.get(e.toNode)!;
  const fs = e.fromSide ?? facing(from, { x: to.x + to.width / 2, y: to.y + to.height / 2 });
  const ts = e.toSide ?? facing(to, { x: from.x + from.width / 2, y: from.y + from.height / 2 });
  return {
    a: shapeAnchor(from, fs, nodeRotation(from), nodeMeta(from)?.shape),
    as: fs,
    b: shapeAnchor(to, ts, nodeRotation(to), nodeMeta(to)?.shape),
    bs: ts,
  };
}

/** Cards copied (Ctrl+C) for pasting on this canvas or another; `plain` is what other apps get. */
let clip: { nodes: CNode[]; edges: CEdge[]; plain: string } | null = null;

// ── One card ──────────────────────────────────────────────────────────────────────────────────────────────────────

interface CardApi {
  startDrag(e: ReactPointerEvent, node: CNode): void;
  startResize(e: ReactPointerEvent, node: CNode | null, handle: Handle): void;
  startRotate(e: ReactPointerEvent, node: CNode): void;
  startLink(e: ReactPointerEvent, node: CNode, side: Side): void;
  doubleClick(e: React.MouseEvent, node: CNode): void;
  contextMenu(e: React.MouseEvent, node?: CNode, edge?: CEdge): void;
  openLink(target: string, newTab: boolean): void;
  editText(node: CNode, text: string, contentHeight: number): void;
  finishEdit(node: CNode, text: string): void;
  renameGroup(node: CNode, label: string | null): void;
  addToSection(section: 'next' | 'dates' | 'risks' | 'people'): void;
  openCard(node: CNode, newTab: boolean): void;
  startEdit(node: CNode): void;
  toggle(node: CNode): void;
  level(node: CNode, e: React.MouseEvent<HTMLElement>): void;
  choose(path: string, field: 'status' | 'health' | 'progress', e: React.MouseEvent<HTMLElement>): void;
  openDoc(rel: string): void;
  openProject(path: string, newTab: boolean): void;
  dispatchOp(op: BoardOp): void;
  selectNode(id: string): void;
  syncNodeHeight(id: string, height: number): void;
}

interface BoundData {
  canEdit: boolean;
  project?: Project;
  projectPath?: string;
  entries: Map<string, Project>;
  groupBy: PortfolioGroupBy;
}

const Card = memo(function Card({ node, selected, handles, editing, labelEditing, match, detail, labelFit, board, api, bound, voting, voter }: { node: CNode; selected: boolean; handles: boolean; editing: 'text' | 'note' | 'bound' | null; labelEditing: boolean; match: 0 | 1 | 2; detail: boolean; labelFit?: LabelFit; board: string; api: CardApi; bound: BoundData; voting?: VotingState; voter: string }) {
  const color = colorOf(node.color);
  const b = node.neuralvault;
  const isBound = isBoundCard(node);
  const isLocked = locked(node);
  const handlers: BoundHandlers = { ...bound, toggle: api.toggle, level: api.level, choose: api.choose, openDoc: api.openDoc, openProject: api.openProject };
  const shapeNode = isShape(node);
  const freeTextNode = isFreeText(node);
  const tableNode = isTable(node);
  const frameNode = isFrame(node);
  const sticky = isSticky(node);
  const rot = nodeRotation(node);
  const note = node.type === 'file' && isNotePath(node.file);
  const classes = [
    'canvas-card',
    `type-${node.type}`,
    selected ? 'selected' : '',
    editing ? 'editing' : '',
    node.color ? 'has-color' : '',
    sticky ? 'is-sticky' : '',
    shapeNode ? 'wb-is-shape' : '',
    freeTextNode ? 'wb-is-freetext' : '',
    tableNode ? 'wb-is-table' : '',
    frameNode ? 'wb-is-frame' : '',
    b ? `is-bound part-${b.part}${'section' in b ? ` sec-${b.section}` : ''}` : '',
    isLocked ? 'is-locked' : '',
    match === 1 ? 'is-match' : match === 2 ? 'is-match is-current' : '',
    note ? 'is-note' : '',
    b?.part === 'doc' ? 'is-doc-card is-doc-centre' : b?.part === 'section' ? 'is-doc-card' : '',
    !detail && !editing && !shapeNode && !freeTextNode && !tableNode ? 'is-overview' : '',
  ].join(' ');
  // Being written in, or a vector shape/free text/table, shows itself whole at any zoom.
  const whole = detail || !!editing || shapeNode || freeTextNode || tableNode;
  const place = labelEditing ? 'above' : labelFit?.place ?? 'above';
  const rotatable = !isBound && node.type !== 'group' && !tableNode;

  let groupCount: number | null = null;
  if (node.type === 'group' && b?.part === 'group' && b.section !== 'notes' && bound.project) groupCount = bound.project[b.section].length;
  if (node.type === 'group' && b?.part === 'column') groupCount = [...bound.entries.values()].filter((p) => columnOf(bound.groupBy, p) === b.key).length;
  const addable = node.type === 'group' && b?.part === 'group' && ADDABLE[b.section] && bound.canEdit ? (b.section as 'next' | 'dates' | 'risks' | 'people') : null;

  return (
    <div
      className={classes}
      data-id={node.id}
      style={{
        left: node.x,
        top: node.y,
        width: node.width,
        ...(tableNode ? {} : { height: node.height }),
        ...(rot ? { transform: `rotate(${rot}deg)` } : {}),
        ['--card-color' as string]: color ?? 'var(--canvas-card-border)',
        ['--cw' as string]: node.width - 3,
        ['--ch' as string]: node.height - 3,
        ...(labelFit ? { ['--ls' as string]: labelFit.scale, ...(place !== 'none' ? { ['--lmax' as string]: labelEditing ? 100000 : labelFit.max } : {}) } : {}),
      }}
      onPointerDown={(e) => api.startDrag(e, node)}
      onDoubleClick={(e) => api.doubleClick(e, node)}
      onContextMenu={(e) => api.contextMenu(e, node)}
    >
      {node.type === 'group' ? (
        <div className={`canvas-group-label cv-group-label lbl-${place}${frameNode ? ' wb-frame-label' : ''}`} style={{ color: color ?? undefined }} onDoubleClick={(e) => { e.stopPropagation(); if (bound.canEdit && !isLocked) api.renameGroup(node, null); }}>
          {labelEditing ? (
            <input
              className="cv-label-input"
              autoFocus
              defaultValue={node.label ?? ''}
              onPointerDown={(e) => e.stopPropagation()}
              onBlur={(e) => api.renameGroup(node, e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (isEnterKey(e) || e.key === 'Escape') (e.target as HTMLInputElement).blur();
              }}
            />
          ) : (
            <span className="cv-group-name">{node.label || (frameNode ? 'Frame' : 'Group')}</span>
          )}
          {groupCount !== null && <span className="cv-count">{groupCount}</span>}
          {addable && (
            <button type="button" className="cv-group-add" title={ADDABLE[addable]} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); api.addToSection(addable); }}>
              <Icon name="plus" size={12} />
            </button>
          )}
        </div>
      ) : shapeNode || freeTextNode ? (
        <ShapeCard
          node={node}
          editing={editing === 'text'}
          onChangeText={(t, h) => api.editText(node, t, h)}
          onFinishEdit={(t) => api.finishEdit(node, t)}
        />
      ) : tableNode ? (
        <TableCard
          node={node}
          canEdit={bound.canEdit && !isLocked}
          selected={selected}
          onOp={api.dispatchOp}
          onSelect={() => api.selectNode(node.id)}
          onSyncHeight={(h) => api.syncNodeHeight(node.id, h)}
        />
      ) : (
        <>
          {!whole && <Overview node={node} h={bound} />}
          {whole && (
            <>
              {!isBound && node.type === 'file' && node.file && (
                <div className="canvas-card-title">
                  <Icon name={note && (node.subpath || b?.part === 'doc') ? 'doc' : fileIcon(node.file)} size={13} className={note && (node.subpath || b?.part === 'doc') ? 'cv-title-doc' : undefined} />
                  <span>{note && node.subpath ? node.subpath.replace(/^#/, '') : note ? A.titleOf(node.file) : A.nameOf(node.file)}</span>
                  {note && node.subpath && <span className="cv-title-of">{A.titleOf(node.file)}</span>}
                  {note && !editing && (
                    <span className="cv-title-actions">
                      {bound.canEdit && !node.subpath && (
                        <button type="button" title="Write in the note here (Enter)" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); api.startEdit(node); }}>
                          <Icon name="edit" size={12} />
                        </button>
                      )}
                      <button type="button" title={node.subpath ? `Open ${A.titleOf(node.file)} at ${node.subpath.replace(/^#/, '')}` : 'Open the note in a tab'} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); api.openCard(node, e.ctrlKey || e.metaKey); }}>
                        <Icon name="external" size={12} />
                      </button>
                    </span>
                  )}
                  {note && editing && <span className="cv-editing-hint">Esc to finish</span>}
                </div>
              )}
              <div className={`canvas-card-body${node.type === 'text' || note || b?.part === 'notes' ? ' is-scrollable' : ''}${isBound ? ' is-bound' : ''}`}>
                {editing === 'text' ? (
                  <CardEditor source={{ kind: 'text', text: node.text ?? '' }} from={board} onChange={(t, h) => api.editText(node, t, h)} onDone={(t) => api.finishEdit(node, t)} />
                ) : editing === 'note' && node.file ? (
                  <CardEditor source={{ kind: 'note', path: node.file }} from={node.file} onDone={(t) => api.finishEdit(node, t)} />
                ) : editing === 'bound' ? (
                  <CardEditor source={{ kind: 'text', text: editableWords(node) ?? '' }} from={bound.projectPath ?? board} singleLine={b?.part === 'item'} onDone={(t) => api.finishEdit(node, t)} />
                ) : b?.part === 'task' ? (
                  <TaskCardFace binding={b} fallback={node.text ?? ''} canEdit={bound.canEdit} />
                ) : isBound ? (
                  <BoundFace node={node} h={handlers} />
                ) : sticky ? (
                  <StickyFit text={node.text ?? ''} width={node.width} height={node.height}>
                    <CardFace node={node} board={board} onOpen={api.openLink} />
                  </StickyFit>
                ) : (
                  <CardFace node={node} board={board} onOpen={api.openLink} />
                )}
              </div>
            </>
          )}
        </>
      )}
      {voting && node.type !== 'group' && (
        <NodeVoteBadge nodeId={node.id} voting={voting} voter={voter} canEdit={bound.canEdit} onOp={api.dispatchOp} />
      )}
      {isLocked && (
        <span className="cv-lock" title="Locked: unlock it to move or change it">
          <Icon name="lock" size={11} />
        </span>
      )}
      {handles && bound.canEdit && !isLocked && !editing && (
        <>
          {(['top', 'right', 'bottom', 'left'] as Side[]).map((side) => (
            <div key={side} className={`canvas-port port-${side}`} onPointerDown={(e) => api.startLink(e, node, side)} title={shapeNode ? 'Drag to join or create the next connected shape' : 'Drag to join to another card, or to empty space for a new one'} />
          ))}
          {HANDLES.map((h) => (
            <div key={h} className={`cv-handle h-${h}`} onPointerDown={(e) => api.startResize(e, node, h)} />
          ))}
          {rotatable && (
            <button
              type="button"
              className="wb-rotate-handle"
              title="Drag to rotate (hold Shift for 15° steps)"
              aria-label="Rotate item"
              onPointerDown={(e) => api.startRotate(e, node)}
            >
              <Icon name="refresh" size={11} />
            </button>
          )}
        </>
      )}
    </div>
  );
});

// ── The canvas ────────────────────────────────────────────────────────────────────────────────────────────────────

export function CanvasView({ tab, onRead, initialCard }: { tab: TabState; onRead?: (card?: string) => void; initialCard?: string }) {
  const path = tab.path!;
  const canEdit = useApp((s) => s.canEdit);
  const revision = useApp((s) => s.revision);
  const [board, setBoard] = useState<Board | null>(null);
  // A damaged board file (5 Nov 2026, u3 moving-in): read-only with its bytes shown, never a silent empty canvas.
  // Starting over keeps the bytes in File recovery first, then editing opens.
  const [damaged, setDamaged] = useState<{ text: string; reason: string } | null>(null);
  const [showBytes, setShowBytes] = useState(false);
  const damagedRef = useRef(false);
  damagedRef.current = !!damaged;
  const [view, setViewState] = useState<View>({ x: 0, y: 0, k: 1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; kind: 'text' | 'note' | 'bound' } | null>(null);
  const [labelEditing, setLabelEditing] = useState<string | null>(null);
  const [edgeEditing, setEdgeEditing] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [linking, setLinking] = useState<{ from: string; side: Side; x: number; y: number } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [snapOn, setSnapOn] = useState(() => stored('nv.canvas.snap', true));
  const [minimapOn, setMinimapOn] = useState(() => stored('nv.canvas.minimap', true));
  const [dropping, setDropping] = useState(false);
  const [search, setSearch] = useState<{ query: string; at: number } | null>(null);
  // Whiteboard tools & overlays
  const account = useAccount();
  const currentAuthor = useMemo(() => {
    const a = account as { name?: string; email?: string } | null;
    if (a?.name?.trim()) return a.name.trim();
    if (a?.email?.trim()) return a.email.split('@')[0];
    return 'You';
  }, [account]);
  const [tool, setToolState] = useState<Tool>('select');
  const [activeShape, setActiveShape] = useState<ShapeKind>('rounded');
  const [stickyColour, setStickyColour] = useState<string>('3');
  const [shapeFlyoutOpen, setShapeFlyoutOpen] = useState(false);
  const [draftBox, setDraftBox] = useState<{ kind: 'shape' | 'frame'; x: number; y: number; width: number; height: number } | null>(null);
  const [timerOpen, setTimerOpen] = useState(false);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [showResolvedComments, setShowResolvedComments] = useState(false);
  const [presenting, setPresenting] = useState<number | null>(null);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [keysHelpOpen, setKeysHelpOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [copiedStyle, setCopiedStyle] = useState<CopiedStyle | null>(null);
  const [groupingThemes, setGroupingThemes] = useState(false);
  const [exportDialog, setExportDialog] = useState<{ scope?: ExportScope; frameId?: string } | null>(null);
  const [renamingBoard, setRenamingBoard] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [penColour, setPenColour] = useState<string | undefined>(undefined);
  const [hlColour, setHlColour] = useState<string | undefined>(HIGHLIGHT_COLOUR);
  const [penSize, setPenSize] = useState<number>(PEN_SIZES[1]);
  const [hlSize, setHlSize] = useState<number>(HIGHLIGHT_SIZES[0]);
  const livePath = useRef<SVGPathElement>(null);
  const eraserRing = useRef<HTMLDivElement>(null);
  /** A pen has been used here: from then on a finger moves the board instead of drawing (the hand rests on the screen). */
  const penSeen = useRef(false);
  const [size, setSize] = useState({ width: 1000, height: 700 });
  // The map needs room beside the toolbar: a narrow canvas (a small window, a pane beside another) goes without it.
  const roomForMap = size.width > 900 && size.height > 480;
  const surface = useRef<HTMLDivElement>(null);
  const boardRef = useRef<Board | null>(null);
  const viewRef = useRef(view);
  const history = useRef<{ undo: string[]; redo: string[] }>({ undo: [], redo: [] });
  const [, setHistoryTick] = useState(0);
  const lastSaved = useRef('');
  const space = useRef(false);
  const editBase = useRef<Board | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  /** A move under way (eased): the frame asked for and where it's going. */
  const anim = useRef<{ id: number; to: View } | null>(null);
  /** What the person is doing with the pointer, so two fingers arriving can call it off. */
  const gesture = useRef<{ cancel(): void } | null>(null);
  boardRef.current = board;
  viewRef.current = view;

  // Show the navigation hint once ever, then keep all keys in More > Keyboard help.
  const [hint, setHint] = useState(() => !stored('nv.canvas.navHint', false) && !stored('nv.wb.navHintSeen', false));
  const hintOn = useRef(hint);
  hintOn.current = hint;
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const closeHint = useCallback(() => {
    setHint(false);
    store('nv.canvas.navHint', true);
    store('nv.wb.navHintSeen', true);
  }, []);
  const noteMoved = () => {
    if (hintOn.current && !hintTimer.current) hintTimer.current = setTimeout(closeHint, 1800);
  };
  const noteMovedRef = useRef(noteMoved);
  noteMovedRef.current = noteMoved;
  const hasCards = !!board?.nodes.length;
  useEffect(() => {
    if (!hint || !hasCards) return;
    // Mark as seen immediately so it is never shown a second time on future board opens.
    store('nv.canvas.navHint', true);
    store('nv.wb.navHintSeen', true);
    const t = setTimeout(closeHint, 6000);
    return () => clearTimeout(t);
  }, [hint, hasCards, closeHint]);
  useEffect(() => () => clearTimeout(hintTimer.current), []);
  // A gesture under way when the board goes is called off (its pointer's let-go never comes).
  useEffect(() => () => gesture.current?.cancel(), []);

  // A project's canvas or the portfolio board: the projects as they are now (the cards follow them).
  const meta = board?.neuralvault;
  const boardKind = meta?.kind;
  const boardProject = meta?.kind === 'project' ? meta.project : undefined;
  const groupBy: PortfolioGroupBy = meta?.kind === 'portfolio' ? meta.groupBy : 'status';
  const [projectView, setProjectView] = useState<ProjectView | null>(null);
  const [entries, setEntries] = useState<PortfolioEntry[] | null>(null);
  const bound = useRef<{ project?: Project; entries?: PortfolioEntry[] }>({});
  const entryMap = useMemo(() => new Map((entries ?? []).map((e) => [e.path, e.project])), [entries]);

  // An eased move is drawn frame by frame (not left to a CSS transition), so the cards' level of detail, the group names,
  // the dots and the map all follow it exactly. A new move starts from wherever the last one had got to.
  const setView = useCallback((v: View | ((v: View) => View), eased = false, anchor?: { x: number; y: number }) => {
    const running = anim.current;
    if (running) {
      cancelAnimationFrame(running.id);
      anim.current = null;
    }
    if (!eased) {
      setViewState(v);
      return;
    }
    const from = viewRef.current;
    const to = typeof v === 'function' ? v(running ? running.to : from) : v;
    const el = surface.current;
    const at = anchor ?? { x: (el?.clientWidth ?? 0) / 2, y: (el?.clientHeight ?? 0) / 2 };
    const t0 = performance.now();
    const step = (t: number) => {
      const e = easeOut((t - t0) / 260);
      const next = between(from, to, e, at);
      viewRef.current = next;
      setViewState(next);
      anim.current = e < 1 ? { id: requestAnimationFrame(step), to } : null;
    };
    anim.current = { id: requestAnimationFrame(step), to };
  }, []);
  useEffect(
    () => () => {
      if (anim.current) cancelAnimationFrame(anim.current.id);
    },
    [],
  );

  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Loads the board, and follows changes made elsewhere (another tab with it, a sync).
  useEffect(() => {
    let alive = true;
    let acquired = false;
    let unsubscribe = () => {};
    void docs
      .acquire(path)
      .then((text) => {
        if (!alive) return docs.release(path);
        acquired = true;
        lastSaved.current = text;
        const r = readBoardText(text);
        const b = r.board;
        setBoard(b);
        setDamaged(r.damaged ? { text, reason: r.reason } : null);
        setShowBytes(false);
        requestAnimationFrame(() => {
          if (!alive) return;
          // A doc's canvas opens on the doc and its sections, at a size their words can be read.
          const docCards = b.neuralvault?.kind === 'doc' ? b.nodes.filter((n) => n.neuralvault?.part === 'doc' || n.neuralvault?.part === 'section') : [];
          const docCard = docCards.find((n) => n.neuralvault?.part === 'doc');
          const targetCard = tab.navParams?.nodeId ?? initialCard;
          const selectedCard = b.nodes.find((n) => n.id === targetCard);
          if (selectedCard) {
            setSelected(new Set([selectedCard.id]));
            fitTo([selectedCard]);
          } else if (docCard && surface.current) setView(docOpeningView(docCards, docCard, { width: surface.current.clientWidth, height: surface.current.clientHeight }));
          else if (b.neuralvault?.kind === 'portfolio' && surface.current) setView(portfolioOpening(b.nodes, { width: surface.current.clientWidth, height: surface.current.clientHeight }));
          else openTo(b.nodes);
          // The keys work straight away (arrows, + and −), unless the person is typing somewhere.
          const a = document.activeElement as HTMLElement | null;
          if (!a?.closest('input, textarea, select, [contenteditable="true"], .cm-editor')) surface.current?.focus({ preventScroll: true });
        });
        unsubscribe = docs.subscribe(path, (next, origin) => {
          if (origin === 'canvas:' + tab.id || next === lastSaved.current) return;
          lastSaved.current = next;
          const r = readBoardText(next);
          setBoard(r.board);
          setDamaged(r.damaged ? { text: next, reason: r.reason } : null);
        });
      })
      .catch((error) => { if (alive) showError(error); });
    return () => {
      alive = false;
      unsubscribe();
      if (acquired) docs.release(path);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  /** A bound board kept in step with the projects as last read (so nothing written can undo a change made to them). */
  const inStep = (b: Board): Board => {
    const m = b.neuralvault;
    if (m?.kind === 'project' && bound.current.project) return syncProject(b, bound.current.project, m.project).board;
    if (m?.kind === 'portfolio' && bound.current.entries) return syncPortfolio(b, bound.current.entries).board;
    return b;
  };

  /** Every change goes through here: kept for Undo (unless `record` is false), shown, and saved. */
  const commit = (proposed: Board, record = true, from?: Board | null) => {
    // A damaged board stays read-only until its bytes are kept and the person starts over.
    if (damagedRef.current) return;
    const next = inStep(proposed);
    const before = from ?? boardRef.current;
    if (record && before) {
      history.current.undo.push(JSON.stringify(before));
      history.current.redo = [];
      setHistoryTick((t) => t + 1);
    }
    boardRef.current = next;
    setBoard(next);
    const text = JSON.stringify(next, null, '\t');
    lastSaved.current = text;
    if (canEdit) docs.update(path, text, 'canvas:' + tab.id);
  };

  /** Every whiteboard and canvas change runs through `applyChange(board, op)` so live collaboration can join later. */
  const dispatch = (op: BoardOp, record = true, from?: Board | null) => {
    const base = from ?? boardRef.current;
    if (!base) return;
    commit(applyChange(base, op), record, from);
  };

  /** Saves and records any in-progress inline text edit before switching tools, presenting, or unmounting the editor. */
  const flushPendingEdit = () => {
    const base = editBase.current;
    const now = boardRef.current;
    editBase.current = null;
    if (base && now && JSON.stringify(now) !== JSON.stringify(base)) {
      commit(now, true, base);
    }
  };

  const undo = () => {
    const prev = history.current.undo.pop();
    if (!prev || !boardRef.current) return;
    history.current.redo.push(JSON.stringify(boardRef.current));
    commit(JSON.parse(prev) as Board, false);
    setHistoryTick((t) => t + 1);
  };
  const redo = () => {
    const next = history.current.redo.pop();
    if (!next || !boardRef.current) return;
    history.current.undo.push(JSON.stringify(boardRef.current));
    commit(JSON.parse(next) as Board, false);
    setHistoryTick((t) => t + 1);
  };

  /** Starting over from a damaged file: its bytes kept in File recovery first, then editing opens. */
  const startOver = async () => {
    try {
      await window.nv.canvas.keepDamaged(path);
      setDamaged(null);
      setShowBytes(false);
      toast('A copy of the damaged file is kept in File recovery.');
    } catch (e) {
      showError(e);
    }
  };

  const byId = useMemo(() => new Map((board?.nodes ?? []).map((n) => [n.id, n])), [board]);

  // The projects behind a bound board, read again whenever the notes change (the assistant, the project page, another
  // window); the board follows them without moving what the person arranged.
  useEffect(() => {
    if (!boardKind) return;
    let alive = true;
    const timer = setTimeout(() => {
      const apply = () => {
        const b = boardRef.current;
        if (!alive || !b) return;
        const next = inStep(b);
        if (JSON.stringify(next) !== JSON.stringify(b)) commit(next, false);
      };
      if (boardKind === 'project' && boardProject)
        window.nv.projects.view(boardProject).then(
          (v) => {
            if (!alive) return;
            bound.current.project = v.project;
            setProjectView(v);
            apply();
          },
          () => alive && setProjectView(null),
        );
      else if (boardKind === 'portfolio')
        loadPortfolio().then((list) => {
          if (!alive) return;
          bound.current.entries = list;
          setEntries(list);
          apply();
        }, showError);
    }, 120);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardKind, boardProject, revision]);

  // ── Where things are ────────────────────────────────────────────────────────────────────────────────────────────

  const toWorld = (clientX: number, clientY: number) => {
    const r = surface.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - r.left - v.x) / v.k, y: (clientY - r.top - v.y) / v.k };
  };
  const centre = () => {
    const r = surface.current!.getBoundingClientRect();
    return toWorld(r.left + r.width / 2, r.top + r.height / 2);
  };
  /** Where a new card goes: under the pointer when it's on the canvas, else the middle of the view. */
  const here = () => pointer.current ?? centre();
  /** A free place near the middle of the view (cards added from the bar never land on top of others). */
  const free = (w: number, h: number) => {
    const c = centre();
    const at = freeNear((boardRef.current?.nodes ?? []).filter((n) => n.type !== 'group'), { x: c.x - w / 2, y: c.y - h / 2, width: w, height: h });
    return { x: at.x + w / 2, y: at.y + h / 2 };
  };

  function fitTo(nodes: Rect[], eased = false, maxZoom = 1.2) {
    const el = surface.current;
    if (!el) return;
    const s = { width: el.clientWidth, height: el.clientHeight };
    if (!nodes.length) {
      setView({ x: s.width / 2, y: s.height / 2, k: 1 }, eased);
      return;
    }
    setView(viewFor(bounds(nodes), s, maxZoom), eased);
  }

  // Asked again for a card while open (3.1 links3, #25 or pane-scoped navParams.nodeId): picked, in view.
  useEffect(() => {
    const targetCard = tab.navParams?.nodeId ?? initialCard;
    const card = targetCard ? boardRef.current?.nodes.find((n) => n.id === targetCard) : undefined;
    if (!card) return;
    setSelected(new Set([card.id]));
    fitTo([card], true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCard, tab.navParams?.nodeId, tab.navParams?.nonce]);

  /** A doc's canvas, first seen: the doc's card centred near the top and its sections under it, all of it when that can
   *  be read, else at 78% (words still readable) centred on the doc's card. */
  function docOpeningView(cards: Rect[], doc: Rect, s: { width: number; height: number }): View {
    const box = bounds(cards);
    const pad = 56;
    const top = 88;
    const fit = Math.min((s.width - pad * 2) / box.width, (s.height - top - pad) / box.height, 1);
    const k = fit >= 0.78 ? fit : 0.78;
    return { k, x: s.width / 2 - (doc.x + doc.width / 2) * k, y: top - box.y * k };
  }

  // The portfolio board opens where the work is: the Active column at full size, so its card words can be
  // read straight away (3.2: opening on the whole board shrank them to half size). Any other column when no
  // Active column is laid out.
  function portfolioOpening(nodes: CNode[], s: { width: number; height: number }): View {
    const active = nodes.find((n) => n.neuralvault?.part === 'column' && n.neuralvault.key === 'active');
    const box = bounds(active ? [active] : nodes);
    return { k: 1, x: s.width / 2 - (box.x + box.width / 2), y: 96 - box.y };
  }

  // The first look at a board: all of it when its words can still be read, else readable from its top-left corner.
  function openTo(nodes: Rect[], readable?: number) {
    const el = surface.current;
    if (!el || !nodes.length) return fitTo(nodes);
    setView(openingView(bounds(nodes), { width: el.clientWidth, height: el.clientHeight }, readable));
  }

  const zoomAt = (factor: number, cx?: number, cy?: number, eased = false) => {
    const r = surface.current!.getBoundingClientRect();
    const at = { x: (cx ?? r.left + r.width / 2) - r.left, y: (cy ?? r.top + r.height / 2) - r.top };
    setView((v) => zoomAround(v, factor, at), eased, at);
  };
  const zoomTo = (k: number) => zoomAt(clampZoom(k) / (anim.current?.to.k ?? viewRef.current.k), undefined, undefined, true);
  const panBy = (dx: number, dy: number, eased = false) => setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }), eased);

  // ── Projects behind the board ───────────────────────────────────────────────────────────────────────────────────

  /** An edit to the project behind the canvas: shown at once (the same change made here), then written to its file. */
  const editProject = (edit: ItemEdit) => {
    const p = bound.current.project;
    if (!p || !boardProject || !canEdit) return;
    const copy = structuredClone(p);
    try {
      applyItemEdit(copy, edit);
    } catch (err) {
      showError(err);
      return;
    }
    bound.current.project = copy;
    setProjectView((v) => (v ? { ...v, project: copy } : v));
    if (boardRef.current) commit(boardRef.current, false);
    window.nv.projects.canvasEdit(boardProject, edit).then(
      (v) => {
        bound.current.project = v.project;
        setProjectView(v);
      },
      (err) => {
        showError(err);
        bound.current.project = p;
        setProjectView((v) => (v ? { ...v, project: p } : v));
        if (boardRef.current) commit(boardRef.current, false);
      },
    );
  };

  const itemOf = (node: CNode) => {
    const b = node.neuralvault;
    if (b?.part !== 'item') return null;
    const item = parseItem(b.section, node.text ?? '');
    return item ? { b, item } : null;
  };

  // Marking done asks first (p12-close-and-noise round 2): a card's status and portfolio drags go through the
  // shared closer, never silently.
  const { closer, requestDone } = useProjectCloser();
  /** A field of a project (health, status, progress) set from its card: shown at once, then written. */
  const setField = (projectPath: string, field: 'status' | 'health' | 'progress', value: string | number | null) => {
    if (field === 'status' && wantsDone({ kind: 'set', field: 'status', value: value ?? '' })) {
      requestDone(projectPath);
      return Promise.resolve(false);
    }
    return writeField(projectPath, field, value);
  };
  const writeField = (projectPath: string, field: 'status' | 'health' | 'progress', value: string | number | null) => {
    const patch = (p: Project): Project => ({ ...p, [field]: value === null || value === '' ? undefined : value });
    if (bound.current.project && projectPath === boardProject) {
      bound.current.project = patch(bound.current.project);
      setProjectView((v) => (v ? { ...v, project: patch(v.project) } : v));
    }
    if (bound.current.entries) {
      bound.current.entries = bound.current.entries.map((e) => (e.path === projectPath ? { ...e, project: patch(e.project) } : e));
      setEntries(bound.current.entries);
    }
    // Success is reported (W5-30): a caller that moves a card waits for the write.
    return window.nv.projects.edit(projectPath, { kind: 'set', field, value }).then(() => true, (e) => { showError(e); return false; });
  };

  /** Words edited on a bound card: the fact with them, written to the project. */
  const finishBound = (node: CNode, words: string) => {
    const b = node.neuralvault;
    if (b?.part === 'notes') {
      if (words !== (node.text ?? '')) editProject({ op: 'notes', text: words });
      return;
    }
    const x = itemOf(node);
    if (!x) return;
    const next = withWords(x.b.section, x.item, words);
    if (!next) {
      toast('A card can’t be left without words. To take it off the canvas, press Delete.');
      return;
    }
    if (JSON.stringify(next) === JSON.stringify(x.item)) return;
    editProject({ op: 'replace', section: x.b.section, key: x.b.key, index: x.b.index, item: next });
  };

  const addToSection = async (section: 'next' | 'dates' | 'risks' | 'people') => {
    const words = await prompt(ADDABLE[section] ?? 'Add', { placeholder: ADD_HINT[section], ok: 'Add' });
    if (!words?.trim()) return;
    const blank = section === 'next' ? { done: false, what: '' } : section === 'dates' ? { when: '', what: '' } : section === 'people' ? { name: '' } : { what: '' };
    const item = withWords(section, blank, words);
    if (item) editProject({ op: 'add', section, item });
  };

  /** Lays a bound board out afresh (the person's own cards and lines stay; what they took off stays off). */
  const tidy = () => {
    const b = boardRef.current;
    if (!b || !canEdit) return;
    const kept = tidyKept(b);
    if (b.neuralvault?.kind === 'portfolio' && bound.current.entries) commit(layoutPortfolio(bound.current.entries, b.neuralvault.groupBy, kept));
    else commit(kept);
    requestAnimationFrame(() => boardRef.current && fitTo(boardRef.current.nodes, true));
  };

  const regroup = (by: PortfolioGroupBy) => {
    const b = boardRef.current;
    if (!b || !bound.current.entries || by === groupBy) return;
    commit(layoutPortfolio(bound.current.entries, by, b));
    requestAnimationFrame(() => boardRef.current && fitTo(boardRef.current.nodes, true));
  };

  // ── Adding ──────────────────────────────────────────────────────────────────────────────────────────────────────

  const addNode = (node: Omit<CNode, 'id'>, edit: 'text' | 'note' | null = null) => {
    const b = boardRef.current;
    if (!b || !canEdit) return;
    const n = { ...node, id: newId() } as CNode;
    dispatch({ type: 'add-nodes', nodes: [n], prepend: node.type === 'group' });
    setSelected(new Set([n.id]));
    if (edit) {
      editBase.current = boardRef.current;
      setEditing({ id: n.id, kind: edit });
    }
    return n;
  };

  const addShape = (shape: ShapeKind = activeShape, at = here(), size?: { width: number; height: number }) => {
    const spec = SHAPE_BY_KIND[shape];
    const w = size?.width ?? spec.defaultSize.width;
    const h = size?.height ?? spec.defaultSize.height;
    const node = createShapeNode(newId(), shape, {
      x: snapGrid(at.x - w / 2, snapOn),
      y: snapGrid(at.y - h / 2, snapOn),
      width: w,
      height: h,
    });
    dispatch({ type: 'add-nodes', nodes: [node] });
    setSelected(new Set([node.id]));
    editBase.current = boardRef.current;
    setEditing({ id: node.id, kind: 'text' });
    return node;
  };

  const addFreeText = (at = here()) => {
    const node = createFreeTextNode(newId(), { x: snapGrid(at.x - 120, snapOn), y: snapGrid(at.y - 24, snapOn) });
    dispatch({ type: 'add-nodes', nodes: [node] });
    setSelected(new Set([node.id]));
    editBase.current = boardRef.current;
    setEditing({ id: node.id, kind: 'text' });
    return node;
  };

  const addTable = (at = here()) => {
    const node = createTableNode(newId(), { x: snapGrid(at.x - 225, snapOn), y: snapGrid(at.y - 90, snapOn) });
    dispatch({ type: 'add-nodes', nodes: [node] });
    setSelected(new Set([node.id]));
    return node;
  };

  const addFrame = (rect?: Rect) => {
    const b = boardRef.current;
    if (!b || !canEdit) return;
    const nextOrder = framesInOrder(b).length + 1;
    let box = rect;
    if (!box) {
      const sel = b.nodes.filter((n) => selected.has(n.id));
      if (sel.length) {
        const r = bounds(sel);
        box = { x: r.x - 40, y: r.y - 48, width: r.width + 80, height: r.height + 88 };
      } else {
        const c = centre();
        box = { x: snapGrid(c.x - 320, snapOn), y: snapGrid(c.y - 210, snapOn), width: 640, height: 420 };
      }
    }
    const frame = createFrameNode(newId(), `Frame ${nextOrder}`, box, { order: nextOrder });
    dispatch({ type: 'add-nodes', nodes: [frame], prepend: true });
    setSelected(new Set([frame.id]));
    setLabelEditing(frame.id);
    return frame;
  };

  const addCommentAt = async (opts: { nodeId?: string; x: number; y: number }) => {
    if (!canEdit) return;
    const text = await prompt('Add a comment', { placeholder: 'Write a note or @name…', ok: 'Add comment' });
    if (!text?.trim()) return;
    const id = newId();
    dispatch({
      type: 'comment',
      action: 'add',
      comment: {
        id,
        ...(opts.nodeId ? { nodeId: opts.nodeId } : {}),
        x: Math.round(opts.x),
        y: Math.round(opts.y),
        author: currentAuthor,
        createdAt: nowIso(),
        text: text.trim(),
        replies: [],
      },
    });
    setActiveCommentId(id);
  };

  const sortStickies = (by: 'colour' | 'votes' | 'grid') => {
    const b = boardRef.current;
    if (!b || !canEdit) return;
    const op =
      by === 'colour'
        ? sortStickiesByColourOp(b, selected)
        : by === 'votes'
          ? sortStickiesByVotesOp(b, selected)
          : tidyIntoGridOp(b, selected);
    if (!op) {
      toast('Add at least two stickies to organise them.');
      return;
    }
    dispatch(op);
  };

  const convertStickies = async (kind: 'tasks' | 'notes') => {
    const b = boardRef.current;
    if (!b || !canEdit) return;
    const picked = b.nodes.filter((n) => selected.has(n.id) && isSticky(n));
    const stickies = picked.length ? picked : b.nodes.filter(isSticky);
    const usable = stickies.filter((n) => (n.text ?? '').trim());
    if (!usable.length) {
      toast('Select stickies with text first.');
      return;
    }
    if (kind === 'tasks') {
      let made = 0;
      let openTarget: string | undefined;
      for (const n of usable) {
        try {
          const clean = (n.text ?? '').trim().replace(/\r?\n+/g, ' ');
          const target = await window.nv.waveB.addTask(clean, null);
          made++;
          if (target) openTarget = target;
        } catch (err) {
          showError(err);
        }
      }
      if (made) {
        void loadNotes();
        toast(
          made === 1 ? 'Turned 1 sticky into a task.' : `Turned ${made} stickies into tasks.`,
          openTarget ? { label: 'Open', run: () => A.openPath(openTarget!) } : undefined,
        );
      }
      return;
    }
    // Turn chosen stickies into real Markdown notes in this board's folder and link them on the board.
    const folder = A.folderOf(path);
    const patches: { id: string; patch: Partial<CNode> }[] = [];
    let firstNote: string | null = null;
    for (const n of usable) {
      const lines = (n.text ?? '').trim().split(/\r?\n/);
      const titleRaw = lines[0].replace(/^#+\s*/, '').trim() || 'Sticky note';
      const fit = fitTypedName(titleRaw.slice(0, 60));
      const body = `# ${titleRaw}\n\n${lines.length > 1 ? lines.slice(1).join('\n') : (n.text ?? '').trim()}\n`;
      try {
        const rel = await window.nv.files.create(folder, fit.name, '.md', body);
        if (!firstNote) firstNote = rel;
        patches.push({
          id: n.id,
          patch: {
            type: 'file',
            file: rel,
            text: undefined,
            nvSticky: undefined,
            width: Math.max(n.width, 320),
            height: Math.max(n.height, 220),
          },
        });
      } catch (err) {
        showError(err);
      }
    }
    if (patches.length) {
      void loadFiles();
      dispatch({ type: 'update-nodes', patches });
      toast(
        patches.length === 1 ? 'Turned 1 sticky into a note.' : `Turned ${patches.length} stickies into notes.`,
        firstNote ? { label: 'Open', run: () => A.openPath(firstNote!) } : undefined,
      );
    }
  };

  /** Copies visual style from the selected item so it can be pasted onto other items. */
  const copyStyle = () => {
    const b = boardRef.current;
    if (!b || selected.size !== 1) return;
    const node = b.nodes.find((n) => selected.has(n.id));
    if (!node) return;
    setCopiedStyle(extractNodeStyle(node));
    toast('Style copied. Pick items and press Ctrl+Alt+V to paste it.');
  };

  /** Applies the copied style to all selected unlocked items. */
  const pasteStyle = () => {
    const b = boardRef.current;
    if (!b || !copiedStyle || !selected.size || !canEdit) return;
    const targets = b.nodes.filter((n) => selected.has(n.id));
    const op = pasteNodeStyleOp(targets, copiedStyle);
    if (!op) {
      toast('Unlock the selected items first to paste style.');
      return;
    }
    dispatch(op);
    toast(targets.length === 1 ? 'Pasted style.' : `Pasted style onto ${plural(targets.length, 'item', 'items')}.`);
  };

  /** Saves a clean copy of this whiteboard under Templates/Whiteboards/ so it appears in My templates. */
  const saveBoardAsTemplate = async () => {
    const b = boardRef.current;
    if (!b || !canEdit || damaged) return;
    const chosen = await prompt('Save whiteboard as template', {
      value: boardName,
      placeholder: 'Template name',
      ok: 'Save template',
    });
    const trimmed = chosen?.trim();
    if (!trimmed) return;
    try {
      const fit = fitTypedName(trimmed);
      const cleanBoard: Board = {
        nodes: structuredClone(b.nodes),
        edges: structuredClone(b.edges),
        ironleaf: { ...(boardMeta(b) ?? {}), isTemplate: true, voting: undefined },
      };
      await window.nv.files.create('Templates/Whiteboards', fit.name, '.canvas', JSON.stringify(cleanBoard, null, '\t'));
      void loadFiles();
      toast(`Saved “${fit.name}” to My templates.`);
    } catch (err) {
      showError(err);
    }
  };

  /** Groups stickies by theme through the person's AI connection — strictly on explicit user press. */
  const groupStickiesByTheme = async () => {
    const b = boardRef.current;
    if (!b || !canEdit || damaged || groupingThemes) return;
    const picked = b.nodes.filter((n) => selected.has(n.id) && isSticky(n) && !locked(n));
    const targets = picked.length >= 2 ? picked : b.nodes.filter((n) => isSticky(n) && !locked(n));
    if (targets.length < 2) {
      toast('Add or select at least 2 sticky notes to group by theme.');
      return;
    }
    const ai = getState().settings?.ai;
    if (!ai?.ready) {
      toast('Connect an AI model in Settings to group stickies by theme.');
      return;
    }
    setGroupingThemes(true);
    toast(`Grouping ${plural(targets.length, 'sticky', 'stickies')} by theme…`, undefined, 30_000);
    try {
      const reqId = `wb-theme-${newId()}`;
      const res = await window.nv.ai.chat(
        reqId,
        [{ role: 'user', content: buildThemePrompt(targets) }],
        { scope: 'chat' },
      );
      const reply = (res as { text?: string; reply?: string } | null)?.text ?? (res as { reply?: string } | null)?.reply ?? '';
      const clusters = parseThemeClusters(reply, targets.map((n) => n.id));
      const latest = boardRef.current;
      if (!latest || !clusters.length) {
        toast('Could not group those stickies into clear themes. Try again or sort by colour.');
        return;
      }
      const op = clusterStickiesOp(latest, clusters, newId);
      if (!op) {
        toast('Could not group those stickies into clear themes.');
        return;
      }
      dispatch(op);
      toast(`Grouped into ${plural(clusters.length, 'theme', 'themes')}.`, { label: 'Undo', run: undo });
      requestAnimationFrame(() => {
        if (boardRef.current) fitTo(boardRef.current.nodes, true);
      });
    } catch (err) {
      showError(err);
    } finally {
      setGroupingThemes(false);
    }
  };

  const startPresent = (startIndex = 0) => {
    const b = boardRef.current;
    if (!b) return;
    flushPendingEdit();
    const list = framesInOrder(b);
    const idx = Math.max(0, Math.min(Math.max(0, list.length - 1), startIndex));
    setSelected(new Set());
    setEditing(null);
    setLabelEditing(null);
    setEdgeEditing(null);
    setActiveCommentId(null);
    setShapeFlyoutOpen(false);
    setToolState('select');
    setPresenting(idx);
    requestAnimationFrame(() => {
      const target = list[idx];
      if (target) fitTo([target], true, 4);
      else if (b.nodes.length) fitTo(b.nodes, true, 2);
    });
  };

  const addText = (at = here(), color?: string) => {
    const w = color ? 220 : 280;
    const h = color ? 170 : 100;
    return addNode({ type: 'text', text: '', x: snapGrid(at.x - w / 2, snapOn), y: snapGrid(at.y - h / 2, snapOn), width: w, height: h, ...(color ? { color, nvSticky: true } : {}) }, 'text');
  };

  const addFileNode = (file: string, at = here()) => {
    const image = isImage(file);
    const note = isNotePath(file);
    return addNode({ type: 'file', file, x: snapGrid(at.x - 200, snapOn), y: snapGrid(at.y - 150, snapOn), width: image ? 360 : note ? 400 : 320, height: image ? 260 : note ? 340 : note ? 340 : 120 });
  };
  const addExisting = async (kind: 'note' | 'media', at = here()) => {
    const paths = getState().files.filter((f) => (kind === 'note' ? f.kind === 'note' : f.kind !== 'note' && f.kind !== 'canvas')).map((f) => f.rel);
    const chosen = await pickFile(kind === 'note' ? 'Add which note?' : 'Add which picture or file?', paths, kind === 'note' ? A.titleOf : A.nameOf);
    if (chosen) addFileNode(chosen, at);
  };
  // A drawing on the canvas (src/shared/drawing.ts; 21 Oct 2026, gap G23): an ordinary file card naming the .nvdraw file,
  // so the .canvas stays valid JSON Canvas for other apps. A new one opens beside the canvas to draw in.
  const addDrawing = async (fresh: boolean, at = here()) => {
    try {
      let rel: string | null;
      if (fresh) {
        rel = await window.nv.files.create(A.folderOf(path), 'Untitled canvas', '.nvdraw');
        void loadFiles();
      } else rel = await pickFile('Add which drawing?', getState().files.filter((f) => isDrawingPath(f.rel)).map((f) => f.rel), A.titleOf);
      if (!rel) return;
      addNode({ type: 'file', file: rel, x: snapGrid(at.x - 210, snapOn), y: snapGrid(at.y - 150, snapOn), width: 420, height: 300 });
      if (fresh) A.openPath(rel, { where: 'right' });
    } catch (err) {
      showError(err);
    }
  };
  const addNewNote = async (at = here()) => {
    try {
      const rel = await window.nv.files.create(A.folderOf(path), 'Untitled', '.md', '');
      void loadFiles();
      const n = addNode({ type: 'file', file: rel, x: snapGrid(at.x - 200, snapOn), y: snapGrid(at.y - 150, snapOn), width: 400, height: 340 });
      if (n) {
        editBase.current = boardRef.current;
        setEditing({ id: n.id, kind: 'note' });
      }
    } catch (err) {
      showError(err);
    }
  };
  const addLink = async (at = here()) => {
    const url = await prompt('Add a web link', { placeholder: 'https://…', ok: 'Add' });
    if (!url?.trim()) return;
    addNode({ type: 'link', url: /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`, x: snapGrid(at.x - 170, snapOn), y: snapGrid(at.y - 45, snapOn), width: 340, height: 92 });
  };
  const addGroup = (at = here()) => {
    const b = boardRef.current;
    if (!b) return;
    const sel = b.nodes.filter((n) => selected.has(n.id));
    if (sel.length) {
      const r = bounds(sel);
      const g = addNode({ type: 'group', label: 'Group', x: r.x - 40, y: r.y - 40, width: r.width + 80, height: r.height + 80 });
      if (g) setLabelEditing(g.id);
    } else {
      const g = addNode({ type: 'group', label: 'Group', x: snapGrid(at.x - 300, snapOn), y: snapGrid(at.y - 200, snapOn), width: 600, height: 400 });
      if (g) setLabelEditing(g.id);
    }
  };

  const addMenu = (at?: { x: number; y: number }): MenuItem[] => [
    { label: 'Sticky note', icon: 'notes', hotkey: 'S', disabled: !canEdit, submenu: Object.entries(PRESETS).map(([k, v]) => ({ label: v.name, run: () => addText(at, k) })) },
    { label: 'Shape', icon: 'diagram', hotkey: 'R', disabled: !canEdit, run: () => addShape(activeShape, at) },
    { label: 'Free text', icon: 'text', hotkey: 'T', disabled: !canEdit, run: () => addFreeText(at) },
    { label: 'Table', icon: 'table', disabled: !canEdit, run: () => addTable(at) },
    { label: 'Frame', icon: 'frame', hotkey: 'F', disabled: !canEdit, run: () => addFrame(at ? { x: snapGrid(at.x - 320, snapOn), y: snapGrid(at.y - 210, snapOn), width: 640, height: 420 } : undefined) },
    { separator: true },
    { label: 'Text card', icon: 'text', disabled: !canEdit, run: () => addText(at) },
    { label: 'Note', icon: 'filePlus', disabled: !canEdit, submenu: [{ label: 'A new note', run: () => void addNewNote(at) }, { label: 'A note already here…', run: () => void addExisting('note', at) }] },
    { label: 'Picture or file…', icon: 'image', disabled: !canEdit, run: () => void addExisting('media', at) },
    { label: 'Drawing', icon: 'pencil', disabled: !canEdit, submenu: [{ label: 'A new drawing', run: () => void addDrawing(true, at) }, { label: 'A drawing already here…', run: () => void addDrawing(false, at) }] },
    { label: 'Web link…', icon: 'link', disabled: !canEdit, run: () => void addLink(at) },
    { label: 'Group', icon: 'layers', hotkey: 'G', disabled: !canEdit, run: () => addGroup(at) },
    { label: 'Add dashboard source…', icon: 'grid', disabled: !canEdit, run: () => void import('../state/dashboardBuilder').then(async m => {
      const addition = await m.pickDashboardSource();
      const current = boardRef.current;
      if (addition && current && canEdit) dispatch({ type: 'replace-board', board: appendDashboard(current, addition, newId() + '-', at ?? here()) });
    }).catch(showError) },
  ];

  // ── Changing ────────────────────────────────────────────────────────────────────────────────────────────────────

  const update = (ids: Set<string>, change: (n: CNode) => CNode) => {
    const b = boardRef.current;
    if (!b) return;
    const patches = b.nodes.filter((n) => ids.has(n.id)).map((n) => ({ id: n.id, patch: change(n) }));
    dispatch({ type: 'update-nodes', patches });
  };

  const removeSelected = () => {
    const b = boardRef.current;
    if (!b || !selected.size || !canEdit) return;
    const keep = (n: CNode) => n.neuralvault?.part === 'project' || n.neuralvault?.part === 'column' || n.neuralvault?.part === 'doc' || locked(n);
    const going = b.nodes.filter((n) => selected.has(n.id) && !keep(n)).map((n) => n.id);
    const explicitEdges = b.edges.filter((e) => selected.has(e.id)).map((e) => e.id);
    const goingSet = new Set(going);
    const edgesGoing = b.edges.filter((e) => selected.has(e.id) || goingSet.has(e.fromNode) || goingSet.has(e.toNode));
    if (!going.length && !edgesGoing.length) {
      if ([...selected].some((id) => locked(byId.get(id)))) toast('It’s locked: unlock it to take it off.');
      else if ([...selected].some((id) => byId.get(id)?.neuralvault?.part === 'doc')) toast('The doc’s own card stays on its canvas.');
      else if ([...selected].some((id) => byId.get(id)?.neuralvault)) toast('The project’s own card stays on its canvas.');
      return;
    }
    const boundGone = b.nodes.filter((n) => goingSet.has(n.id) && n.neuralvault && hiddenKey(n.neuralvault)).length;
    dispatch({ type: 'remove-nodes', ids: going, edgeIds: explicitEdges, hideBound: true });
    setSelected(new Set());
    const where = b.neuralvault?.kind === 'doc' ? 'doc' : 'project';
    if (boundGone) toast(boundGone === 1 ? `Taken off the canvas. It’s still in the ${where}.` : `${boundGone} cards taken off the canvas. They’re still in the ${where}.`, { label: 'Undo', run: undo });
  };

  const removeFromProject = async (node: CNode) => {
    const x = itemOf(node);
    if (!x) return;
    if (!(await confirm('Take it out of the project?', { message: 'It goes from the project file and its page, as well as this canvas.', ok: 'Take it out', danger: true }))) return;
    editProject({ op: 'remove', section: x.b.section, key: x.b.key, index: x.b.index });
  };

  const setColor = (color: string | undefined) => {
    const b = boardRef.current;
    if (!b) return;
    dispatch({ type: 'set-colour', ids: [...selected], color });
  };

  const setEdge = (id: string, change: Partial<CEdge>) => {
    if (boardRef.current) dispatch({ type: 'update-edge', id, patch: change });
  };

  const duplicate = () => {
    const b = boardRef.current;
    if (!b || !selected.size || !canEdit) return;
    const expanded = expandWithFrameChildren(b.nodes, selected, false);
    if (!expanded.size) return;
    const pasted = cloneCards(b.nodes.filter((n) => expanded.has(n.id)), b.edges, 40);
    dispatch({ type: 'batch', ops: [{ type: 'add-nodes', nodes: pasted.nodes }, { type: 'add-edges', edges: pasted.edges }] });
    setSelected(new Set(pasted.nodes.map((n) => n.id)));
  };

  /** Deep copies of cards (and the lines between them), free of any project and not locked, moved by `offset`. */
  function cloneCards(nodes: CNode[], edges: CEdge[], offset: number, at?: { x: number; y: number }) {
    const map = new Map<string, string>();
    const box = bounds(nodes);
    const dx = at ? snapGrid(at.x - box.width / 2, snapOn) - box.x : offset;
    const dy = at ? snapGrid(at.y - box.height / 2, snapOn) - box.y : offset;
    const copies = nodes.map((n) => {
      const id = newId();
      map.set(n.id, id);
      const { neuralvault: _b, nvLocked: _l, ...rest } = structuredClone(n);
      void _b;
      void _l;
      return { ...rest, id, x: n.x + dx, y: n.y + dy } as CNode;
    });
    const lines = edges
      .filter((e) => map.has(e.fromNode) && map.has(e.toNode))
      .map((e) => {
        const { neuralvault: _b, ...rest } = structuredClone(e);
        void _b;
        return { ...rest, id: newId(), fromNode: map.get(e.fromNode)!, toNode: map.get(e.toNode)! } as CEdge;
      });
    return { nodes: copies, edges: lines };
  }

  /** Line up, space out and lay out (3.1: a row, a column, a grid, or tidied into the rows they were roughly in). */
  const arrangeItems = (count: number): MenuItem[] => [
    { heading: 'Lay out' },
    { label: 'Tidy up', run: () => arrange('tidy') },
    { label: 'In a row', run: () => arrange('row') },
    { label: 'In a column', run: () => arrange('column') },
    { label: 'In a grid', disabled: count < 3, run: () => arrange('grid') },
    { separator: true },
    { label: 'Line up left edges', run: () => arrange('left') },
    { label: 'Line up centres', run: () => arrange('centre') },
    { label: 'Line up right edges', run: () => arrange('right') },
    { separator: true },
    { label: 'Line up tops', run: () => arrange('top') },
    { label: 'Line up middles', run: () => arrange('middle') },
    { label: 'Line up bottoms', run: () => arrange('bottom') },
    { separator: true },
    { label: 'Space evenly across', disabled: count < 3, run: () => arrange('x') },
    { label: 'Space evenly down', disabled: count < 3, run: () => arrange('y') },
  ];

  const arrange = (how: Alignment | 'x' | 'y' | Layout) => {
    const b = boardRef.current;
    if (!b) return;
    const sel = b.nodes.filter((n) => selected.has(n.id) && !locked(n));
    if (how === 'row' || how === 'column' || how === 'grid' || how === 'tidy') {
      // Laid out afresh: a picked group is one block that carries what's inside it (as dragging it does); strokes stay
      // with whatever they were drawn on.
      const inside = (n: CNode, g: CNode) => n.id !== g.id && n.x >= g.x && n.y >= g.y && n.x + n.width <= g.x + g.width && n.y + n.height <= g.y + g.height;
      const groups = sel.filter((n) => n.type === 'group');
      const units = sel.filter((n) => !isInk(n) && !groups.some((g) => inside(n, g)));
      const placed = layout(units, how, snapOn ? GRID * 2 : 40);
      const shift = new Map<string, { dx: number; dy: number }>();
      for (const p of placed) {
        const was = units.find((u) => u.id === p.id)!;
        const d = { dx: p.x - was.x, dy: p.y - was.y };
        if (!d.dx && !d.dy) continue;
        shift.set(p.id, d);
        if (p.type === 'group') for (const n of b.nodes) if (!locked(n) && inside(n, was) && !shift.has(n.id)) shift.set(n.id, d);
      }
      commit({ ...b, nodes: b.nodes.map((n) => (shift.has(n.id) ? { ...n, x: n.x + shift.get(n.id)!.dx, y: n.y + shift.get(n.id)!.dy } : n)) });
      return;
    }
    const moved = how === 'x' || how === 'y' ? distribute(sel, how) : align(sel, how);
    const at = new Map(moved.map((n) => [n.id, n]));
    commit({ ...b, nodes: b.nodes.map((n) => at.get(n.id) ?? n) });
  };

  /** A text or note card's height set to what it holds. */
  const fitToContent = (ids: Set<string>) => {
    const b = boardRef.current;
    if (!b) return;
    const heights = new Map<string, number>();
    for (const id of ids) {
      const el = surface.current?.querySelector<HTMLElement>(`.canvas-card[data-id="${CSS.escape(id)}"]`);
      const body = el?.querySelector<HTMLElement>('.canvas-card-body');
      const inner = body?.firstElementChild as HTMLElement | null;
      if (!el || !body || !inner) continue;
      const title = el.querySelector<HTMLElement>('.canvas-card-title')?.offsetHeight ?? 0;
      const pad = body.offsetHeight - body.clientHeight + parseFloat(getComputedStyle(body).paddingTop) + parseFloat(getComputedStyle(body).paddingBottom);
      heights.set(id, Math.min(2400, Math.max(MIN_H, Math.ceil(inner.scrollHeight + title + pad + 4))));
    }
    if (heights.size) commit({ ...b, nodes: b.nodes.map((n) => (heights.has(n.id) ? { ...n, height: snapGrid(heights.get(n.id)! + (snapOn ? GRID / 2 - 1 : 0), snapOn) } : n)) });
  };

  const beginEdit = (node: CNode, kind: 'text' | 'note' | 'bound') => {
    editBase.current = boardRef.current;
    setSelected(new Set([node.id]));
    setEditing({ id: node.id, kind });
  };

  const startEdit = (node: CNode) => {
    if (!canEdit || locked(node)) return;
    const kind = node.type === 'text' && !node.neuralvault ? 'text' : node.type === 'file' && isNotePath(node.file) && !node.neuralvault && !node.subpath ? 'note' : editableWords(node) !== null ? 'bound' : null;
    if (!kind) return;
    // A folded Systems note is edited on its record page: editing the ghost would write a stub note that
    // shadows the row's facts behind the same name.
    if (kind === 'note' && node.file && !getState().byPath?.has(node.file)) {
      void workCall<string | null>('systems', 'resolve-row', A.titleOf(node.file)).then(
        (row) => (row ? A.openPath(row, { where: 'tab' }) : beginEdit(node, kind)),
        () => beginEdit(node, kind),
      );
      return;
    }
    beginEdit(node, kind);
  };

  /** A file card opened: a folded Systems note opens its record (its name still opens its row); anything
   *  truly gone opens as the missing file it is, never a new note. */
  const openFileCard = (n: CNode, newTab: boolean): void => {
    const file = n.file!;
    // Opening from the canvas (t239): where the person is, so Back returns; held Ctrl or Cmd opens beside instead.
    const where = newTab ? 'tab' : 'current';
    const heading = n.subpath?.replace(/^#/, '') || undefined;
    if (getState().byPath?.has(file) || (getState().files ?? []).some((f) => f.rel === file)) {
      A.openPath(file, { where, heading });
      return;
    }
    void workCall<string | null>('systems', 'resolve-row', A.titleOf(file)).then(
      (row) => A.openPath(row ?? file, row ? { where } : { where, heading }),
      () => A.openPath(file, { where, heading }),
    );
  };

  const openCard = (n: CNode, newTab: boolean) => {
    const b = n.neuralvault;
    if (b?.part === 'project' || b?.part === 'portfolio-project') A.openPath(b.project, { where: newTab ? 'tab' : 'current', mode: 'page' });
    else if (b?.part === 'task') A.openPath(b.path, { line: b.line, span: 0, where: newTab ? 'tab' : 'current' });
    else if (b?.part === 'file') boardProject && A.openFolderFile(boardProject, b.rel, newTab ? 'tab' : 'current');
    else if (b?.part === 'item' && b.section === 'documents') {
      const x = itemOf(n);
      if (x && boardProject) A.openFolderFile(boardProject, (x.item as { path: string }).path, newTab ? 'tab' : 'current');
    } else if (n.type === 'file' && n.file) openFileCard(n, newTab);
    else if (n.type === 'link' && n.url) window.open(n.url, '_blank');
  };

  // ── Copy and paste ──────────────────────────────────────────────────────────────────────────────────────────────

  const isTyping = (t: EventTarget | null) => !!editing || !!(t as HTMLElement | null)?.closest?.('textarea, input, .cm-editor');

  const onCopy = (e: React.ClipboardEvent, cut = false) => {
    if (isTyping(e.target)) return;
    const b = boardRef.current;
    if (!b || !selected.size) return;
    const expanded = expandWithFrameChildren(b.nodes, selected, true);
    const nodes = b.nodes.filter((n) => expanded.has(n.id));
    if (!nodes.length) return;
    const ids = new Set(nodes.map((n) => n.id));
    const edges = b.edges.filter((x) => ids.has(x.fromNode) && ids.has(x.toNode));
    const plain = nodes.map((n) => (n.type === 'text' ? n.text ?? '' : n.type === 'file' ? `[[${n.file}]]` : n.type === 'link' ? n.url ?? '' : n.label ?? '')).filter(Boolean).join('\n\n') || ' ';
    const payload = JSON.stringify({ nodes, edges });
    clip = { nodes: structuredClone(nodes), edges: structuredClone(edges), plain };
    e.clipboardData.setData('text/plain', plain);
    try {
      e.clipboardData.setData('application/x-ironleaf-board', payload);
      e.clipboardData.setData('text/html', `<div data-ironleaf-board="${encodeURIComponent(payload)}"></div>`);
    } catch {
      // Custom clipboard type optional.
    }
    e.preventDefault();
    if (cut && canEdit) removeSelected();
    else toast(nodes.length === 1 ? 'Copied. Paste it here or on another whiteboard.' : `${nodes.length} items copied. Paste them here or on another whiteboard.`);
  };

  const onPaste = async (e: React.ClipboardEvent) => {
    if (isTyping(e.target) || !canEdit) return;
    const b = boardRef.current;
    if (!b) return;
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    const customRaw = e.clipboardData.getData('application/x-ironleaf-board');
    const htmlRaw = e.clipboardData.getData('text/html');
    const files = [...e.clipboardData.files];
    const at = here();
    const boardJson =
      customRaw ||
      (() => {
        const m = /data-ironleaf-board="([^"]+)"/.exec(htmlRaw);
        if (!m) return '';
        try {
          return decodeURIComponent(m[1]);
        } catch {
          return '';
        }
      })();
    if (boardJson) {
      try {
        const parsed = JSON.parse(boardJson) as { nodes?: CNode[]; edges?: CEdge[] };
        if (Array.isArray(parsed.nodes) && parsed.nodes.length) {
          const pasted = cloneCards(parsed.nodes, Array.isArray(parsed.edges) ? parsed.edges : [], 0, at);
          dispatch({ type: 'batch', ops: [{ type: 'add-nodes', nodes: pasted.nodes }, { type: 'add-edges', edges: pasted.edges }] });
          setSelected(new Set(pasted.nodes.map((n) => n.id)));
          return;
        }
      } catch {
        // Fall through to memory clipboard or plain text.
      }
    }
    if (clip && (text === clip.plain || text.trim() === clip.plain.trim())) {
      const pasted = cloneCards(clip.nodes, clip.edges, 0, at);
      dispatch({ type: 'batch', ops: [{ type: 'add-nodes', nodes: pasted.nodes }, { type: 'add-edges', edges: pasted.edges }] });
      setSelected(new Set(pasted.nodes.map((n) => n.id)));
      return;
    }
    if (files.length) {
      const added: CNode[] = [];
      for (const [i, f] of files.entries()) {
        try {
          const name = f.name && !/^image\.(png|jpe?g|gif|webp)$/i.test(f.name) ? f.name : pastedPictureName((f.type.split('/')[1] || 'png').replace('jpeg', 'jpg'));
          const rel = await window.nv.files.saveAttachment(name, new Uint8Array(await f.arrayBuffer()), path);
          const image = isImage(rel);
          added.push({ id: newId(), type: 'file', file: rel, x: snapGrid(at.x - 180 + i * 30, snapOn), y: snapGrid(at.y - 130 + i * 30, snapOn), width: image ? 360 : 320, height: image ? 260 : 120 });
        } catch (err) {
          showError(err);
        }
      }
      await loadFiles();
      dispatch({ type: 'add-nodes', nodes: added });
      setSelected(new Set(added.map((n) => n.id)));
      return;
    }
    const t = text.trim();
    if (!t) return;
    if (/^https?:\/\/\S+$/i.test(t)) {
      addNode({ type: 'link', url: t, x: snapGrid(at.x - 170, snapOn), y: snapGrid(at.y - 45, snapOn), width: 340, height: 92 });
      return;
    }
    // Pasting a multi-line list turns each line into a sticky note.
    const listItems = parsePastedList(t);
    if (listItems) {
      const stickies = pastedStickies(listItems, at, newId, stickyColour, (v) => snapGrid(v, snapOn));
      dispatch({ type: 'add-nodes', nodes: stickies });
      setSelected(new Set(stickies.map((n) => n.id)));
      toast(`Created ${plural(stickies.length, 'sticky', 'stickies')} from pasted list.`);
      return;
    }
    addNode({ type: 'text', text: t, x: snapGrid(at.x - 150, snapOn), y: snapGrid(at.y - 50, snapOn), width: 300, height: Math.min(600, 60 + Math.ceil(t.length / 36) * 24) });
  };

  // ── Keys ────────────────────────────────────────────────────────────────────────────────────────────────────────

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (isTyping(e.target)) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const b = boardRef.current;
    if (e.key === ' ' && e.target === e.currentTarget) {
      // Held: the view moves with the pointer, from anywhere.
      e.preventDefault();
      space.current = true;
      surface.current?.classList.add('is-space');
      return;
    }
    if (e.key === 'Shift') surface.current?.classList.add('is-shift');
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) {
      e.preventDefault();
      removeSelected();
    } else if (mod && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && key === 'y') {
      e.preventDefault();
      redo();
    } else if (mod && key === 'a' && b) {
      e.preventDefault();
      setSelected(new Set(b.nodes.map((n) => n.id)));
    } else if (mod && key === 'd') {
      e.preventDefault();
      duplicate();
    } else if (mod && key === 'f') {
      e.preventDefault();
      setSearch((s) => s ?? { query: '', at: 0 });
    } else if (e.key === '=' || e.key === '+' || (mod && e.code === 'NumpadAdd')) {
      // + or Ctrl+= (the app's own zoom keys are left to the canvas while it has the keys: data-own-zoom).
      e.preventDefault();
      zoomAt(1.25, undefined, undefined, true);
      noteMoved();
    } else if (e.key === '-' || e.key === '_' || (mod && e.code === 'NumpadSubtract')) {
      e.preventDefault();
      zoomAt(0.8, undefined, undefined, true);
      noteMoved();
    } else if (mod && !e.shiftKey && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') && b) {
      e.preventDefault();
      fitTo(b.nodes, true);
    } else if (e.shiftKey && (e.key === ')' || e.code === 'Digit0')) {
      e.preventDefault();
      zoomTo(1);
    } else if (e.shiftKey && (e.key === '!' || e.code === 'Digit1') && b) {
      e.preventDefault();
      fitTo(b.nodes, true);
    } else if (e.shiftKey && (e.key === '@' || e.code === 'Digit2') && b && selected.size) {
      e.preventDefault();
      fitTo(b.nodes.filter((n) => selected.has(n.id)), true, 2);
    } else if (mod && e.altKey && key === 'c' && selected.size === 1) {
      e.preventDefault();
      copyStyle();
    } else if (mod && e.altKey && key === 'v' && copiedStyle && selected.size && canEdit) {
      e.preventDefault();
      pasteStyle();
    } else if (e.key === 'Tab' && selected.size === 1 && b && canEdit) {
      const n = byId.get([...selected][0]);
      if (n && !isBoundCard(n) && n.type !== 'group') {
        e.preventDefault();
        if (isSticky(n)) {
          const next = nextStickyNode(n, b.nodes, newId, e.shiftKey ? 'left' : 'right');
          dispatch({ type: 'add-nodes', nodes: [next] });
          setSelected(new Set([next.id]));
          beginEdit(next, 'text');
        } else if (isDiagramNode(n, b)) {
          const created = mindMapChildOp(n, b, newId);
          dispatch(created.op);
          setSelected(new Set([created.node.id]));
          beginEdit(created.node, 'text');
        }
      }
    } else if (e.key === 'Enter' && e.shiftKey && selected.size === 1 && b && canEdit) {
      const n = byId.get([...selected][0]);
      if (n && !isBoundCard(n) && n.type !== 'group') {
        e.preventDefault();
        if (isSticky(n)) {
          const next = nextStickyNode(n, b.nodes, newId, 'down');
          dispatch({ type: 'add-nodes', nodes: [next] });
          setSelected(new Set([next.id]));
          beginEdit(next, 'text');
        } else if (isDiagramNode(n, b)) {
          const created = mindMapSiblingOp(n, b, newId);
          dispatch(created.op);
          setSelected(new Set([created.node.id]));
          beginEdit(created.node, 'text');
        }
      }
    } else if (e.altKey && !mod && e.key.startsWith('Arrow') && selected.size === 1 && b && canEdit) {
      const n = byId.get([...selected][0]);
      if (n && !isBoundCard(n) && n.type !== 'group' && !isTable(n)) {
        e.preventDefault();
        const dir: Side =
          e.key === 'ArrowRight' ? 'right' : e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowUp' ? 'top' : 'bottom';
        const created = nextFlowShapeOp(n, b.nodes, dir, newId);
        dispatch(created.op);
        setSelected(new Set([created.node.id]));
        beginEdit(created.node, 'text');
      }
    } else if (e.key === 'Enter' && selected.size === 1) {
      const n = byId.get([...selected][0]);
      if (n) {
        e.preventDefault();
        if (n.type === 'group') setLabelEditing(n.id);
        else startEdit(n);
      }
    } else if (e.key === 'Escape') {
      if (presenting !== null) {
        setPresenting(null);
        return;
      }
      setSelected(new Set());
      setShapeFlyoutOpen(false);
      setActiveCommentId(null);
      if (tool !== 'select') setTool('select');
    } else if (e.key.startsWith('Arrow') && selected.size && b) {
      e.preventDefault();
      const step = e.shiftKey ? GRID * 2 : snapOn ? GRID : 1;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      const shifts = b.nodes.filter((n) => selected.has(n.id) && !locked(n)).map((n) => ({ id: n.id, dx, dy }));
      if (shifts.length) dispatch({ type: 'move-nodes', shifts });
    } else if (e.key.startsWith('Arrow') && !mod) {
      // Nothing picked: the arrows move the view (Shift: most of a screen).
      const p = arrowPan(e.key, e.shiftKey, size);
      if (p) {
        e.preventDefault();
        panBy(p.dx, p.dy, true);
        noteMoved();
      }
    } else if (!mod && !e.altKey) {
      if (e.key === '?') {
        e.preventDefault();
        setKeysHelpOpen(true);
      } else if (key === 'v') {
        e.preventDefault();
        setTool('select');
      } else if (key === 'h' && !e.shiftKey) {
        e.preventDefault();
        setTool(tool === 'hand' ? 'select' : 'hand');
      } else if (canEdit) {
        if (key === 's' && !e.shiftKey) {
          e.preventDefault();
          setTool(tool === 'sticky' ? 'select' : 'sticky');
        } else if (key === 'r' && !e.shiftKey) {
          e.preventDefault();
          setTool(tool === 'shape' ? 'select' : 'shape');
        } else if (key === 't' && !e.shiftKey) {
          e.preventDefault();
          setTool(tool === 'text' ? 'select' : 'text');
        } else if (key === 'l' && e.shiftKey) {
          e.preventDefault();
          setLayersOpen((o) => !o);
        } else if (key === 'l' && !e.shiftKey) {
          e.preventDefault();
          setTool(tool === 'line' ? 'select' : 'line');
        } else if (key === 'p' && !e.shiftKey) {
          e.preventDefault();
          setTool(tool === 'pen' ? 'select' : 'pen');
        } else if (key === 'f' && !e.shiftKey) {
          e.preventDefault();
          setTool(tool === 'frame' ? 'select' : 'frame');
        } else if (key === 'c' && !e.shiftKey) {
          e.preventDefault();
          setTool(tool === 'comment' ? 'select' : 'comment');
        } else if (key === 'h' && e.shiftKey) {
          e.preventDefault();
          setTool(tool === 'highlighter' ? 'select' : 'highlighter');
        } else if (key === 'e' && !e.shiftKey) {
          e.preventDefault();
          setTool(tool === 'eraser' ? 'select' : 'eraser');
        } else if (key === 'g' && !e.shiftKey) {
          e.preventDefault();
          addGroup();
        }
      }
    }
  };

  // ── Pointer: dragging, resizing, joining, panning, selecting ────────────────────────────────────────────────────

  /** Cards to line up with while moving: those on screen that aren't moving. */
  const snapTargets = (moving: Set<string>) => {
    const v = viewRef.current;
    const seen = { x: -v.x / v.k - 200, y: -v.y / v.k - 200, width: size.width / v.k + 400, height: size.height / v.k + 400 };
    return (boardRef.current?.nodes ?? []).filter((n) => !moving.has(n.id) && !isInk(n) && intersects(n, seen));
  };

  const startDrag = (e: ReactPointerEvent, node: CNode) => {
    const b = boardRef.current;
    if (e.button !== 0 || editing?.id === node.id || !b) return;
    if (tool === 'hand') {
      e.stopPropagation();
      startPan(e);
      return;
    }
    if (tool === 'comment' && canEdit) {
      e.stopPropagation();
      setTool('select');
      void addCommentAt({ nodeId: node.id, x: node.x + node.width, y: node.y });
      return;
    }
    if (tool === 'line' && canEdit) {
      e.stopPropagation();
      const pt = toWorld(e.clientX, e.clientY);
      startLink(e, node, facing(node, pt));
      return;
    }
    if (canEdit && (tool === 'sticky' || tool === 'shape' || tool === 'text' || tool === 'frame')) {
      e.stopPropagation();
      startEmpty(e, null);
      return;
    }
    e.stopPropagation();
    surface.current?.focus({ preventScroll: true });
    setShapeFlyoutOpen(false);
    // A group's empty inside is canvas: dragging there moves the view (a click picks the group). A group/frame moves by its
    // name, or once it's picked.
    if (node.type === 'group' && !selected.has(node.id) && !(e.target as HTMLElement).closest('.cv-group-label')) {
      if (editing) {
      flushPendingEdit();
      setEditing(null);
    }
      setEdgeEditing(null);
      startEmpty(e, node);
      return;
    }
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    let picked = selected.has(node.id) && !additive ? new Set(selected) : additive ? new Set(selected.has(node.id) ? [...selected].filter((id) => id !== node.id) : [...selected, node.id]) : new Set([node.id]);
    const pickedBefore = selected;
    setSelected(picked);
    // A second finger arriving (a pinch) gives back what was picked before.
    gesture.current = { cancel: () => setSelected(pickedBefore) };
    if (editing) {
      flushPendingEdit();
      setEditing(null);
    }
    if (!canEdit) return;
    // Alt-drag duplicates selected nodes in place and drags the copies.
    const base = b;
    let activeBoard = b;
    if (e.altKey && !isBoundCard(node)) {
      const sourceIds = new Set([...picked].filter((id) => !locked(byId.get(id))));
      for (const id of [...sourceIds]) {
        const g = byId.get(id);
        if (g?.type === 'group') for (const child of nodesInsideFrame(b.nodes, g)) if (!locked(child)) sourceIds.add(child.id);
      }
      const cloned = cloneCards(b.nodes.filter((n) => sourceIds.has(n.id)), b.edges, 0);
      if (cloned.nodes.length) {
        activeBoard = applyChange(b, {
          type: 'batch',
          ops: [
            { type: 'add-nodes', nodes: cloned.nodes },
            { type: 'add-edges', edges: cloned.edges },
          ],
        });
        picked = new Set(cloned.nodes.map((n) => n.id));
        setSelected(picked);
        boardRef.current = activeBoard;
        setBoard(activeBoard);
      }
    }
    const activeById = new Map(activeBoard.nodes.map((n) => [n.id, n]));
    // A frame or group carries everything whose centre is inside it (cards, shapes, stickies, ink, spot comments). Locked items stay put.
    const ids = new Set([...picked].filter((id) => !locked(activeById.get(id))));
    const spotCommentIds = new Set<string>();
    const allComments = boardMeta(activeBoard).comments ?? [];
    for (const id of [...ids]) {
      const g = activeById.get(id);
      if (g?.type === 'group') {
        for (const child of nodesInsideFrame(activeBoard.nodes, g)) {
          if (!locked(child)) ids.add(child.id);
        }
        for (const c of commentsInsideFrame(allComments, g)) spotCommentIds.add(c.id);
      }
    }
    if (!ids.size) return;
    const start = toWorld(e.clientX, e.clientY);
    const origin = new Map(activeBoard.nodes.filter((n) => ids.has(n.id)).map((n) => [n.id, { x: n.x, y: n.y }]));
    const commentOrigin = new Map(allComments.filter((c) => spotCommentIds.has(c.id)).map((c) => [c.id, { x: c.x, y: c.y }]));
    const box = bounds(activeBoard.nodes.filter((n) => ids.has(n.id)));
    const targets = snapTargets(ids);
    const dragBase = activeBoard;
    const isAltDup = activeBoard !== base;
    let moved = false;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    // Two fingers arriving (a pinch) call the move off: the card goes back where it was, and what was picked before.
    gesture.current = {
      cancel: () => {
        setSelected(pickedBefore);
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', up);
        target.removeEventListener('pointercancel', up);
        setGuides([]);
        boardRef.current = base;
        setBoard(base);
      },
    };
    const move = (ev: PointerEvent) => {
      const p = toWorld(ev.clientX, ev.clientY);
      const rdx = p.x - start.x;
      const rdy = p.y - start.y;
      if (!moved && Math.hypot(rdx, rdy) * viewRef.current.k < 3) return;
      moved = true;
      const s = ev.altKey && !isAltDup ? { dx: Math.round(rdx), dy: Math.round(rdy), guides: [] } : snapMove(box, rdx, rdy, targets, 6 / viewRef.current.k, snapOn);
      setGuides(s.guides);
      const shifts = [...origin.keys()].map((id) => ({ id, dx: s.dx, dy: s.dy }));
      const commentShifts = [...commentOrigin.keys()].map((id) => ({ id, dx: s.dx, dy: s.dy }));
      const next = applyChange(dragBase, { type: 'move-nodes', shifts, commentShifts });
      boardRef.current = next;
      setBoard(next);
    };
    const up = async () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      gesture.current = null;
      setGuides([]);
      if (!moved) {
        if (isAltDup) {
          boardRef.current = base;
          setBoard(base);
          setSelected(pickedBefore);
        }
        return;
      }
      if (!boardRef.current) return;
      const final = boardRef.current;
      // The portfolio board: a project's card in another column changes its status (or health).
      const pending: Promise<boolean>[] = [];
      const movedCards: { name: string; label: string; project: string; by: 'status' | 'health'; before: string | null; run(): void }[] = [];
      if (final.neuralvault?.kind === 'portfolio') {
        const by = final.neuralvault.groupBy;
        for (const n of final.nodes) {
          const pb = n.neuralvault;
          if (pb?.part !== 'portfolio-project' || !origin.has(n.id)) continue;
          const was = columnAt(dragBase, dragBase.nodes.find((x) => x.id === n.id)!);
          const now = columnAt(final, n);
          if (!now || now === was) continue;
          const p = bound.current.entries?.find((x) => x.path === pb.project)?.project;
          const before = p ? (by === 'health' ? p.health : p.status) ?? null : null;
          const label = columnsFor(by, bound.current.entries ?? []).find((c) => c.key === now)?.label ?? now;
          // A drag onto Done asks first when tasks are still open (several cards queue one dialog after another):
          // the card stays where it was until they are answered.
          const val = columnValue(now);
          if (by === 'status' && val !== null && wantsDone({ kind: 'set', field: 'status', value: val })) {
            const proj = p ?? (await window.nv.projects.view(pb.project).then((v) => v.project).catch(() => null));
            if (proj && openProjectTasks(proj).length) {
              requestDone(pb.project);
              const orig = dragBase.nodes.find((x) => x.id === n.id)!;
              final.nodes = final.nodes.map((x) => (x.id === n.id ? { ...x, x: orig.x, y: orig.y } : x));
              continue;
            }
            pending.push(writeField(pb.project, by, val));
          } else pending.push(setField(pb.project, by, columnValue(now)));
          // It settles into a free place in its new column.
          const col = final.nodes.find((x) => x.neuralvault?.part === 'column' && x.neuralvault.key === now);
          if (col) {
            const spot = placeInGroup(final.nodes.filter((x) => x.id !== n.id), col, n.width, n.height);
            const settled = { ...n, x: spot.x, y: spot.y };
            final.nodes = final.nodes.map((x) => (x.id === n.id ? settled : x.id === col.id ? spot.group : x));
          }
          // The column it left closes up behind it.
          if (was) final.nodes = closeUpColumn(final.nodes, was);
          movedCards.push({ name: p?.name ?? 'The project', label, project: pb.project, by, before: typeof before === 'string' ? before : null, run: () => { void setField(pb.project, by, before).then(() => boardRef.current && commit(boardRef.current, false)); } });
        }
      }
      // The board settles only when the projects did (W5-30): a failed write puts the cards back.
      const results = pending.length ? await Promise.all(pending) : [];
      if (results.some((ok) => !ok)) {
        // The optimistic card words go back too, so board and list agree with the project.
        for (const m of movedCards) if (bound.current.entries) bound.current.entries = bound.current.entries.map((e) => (e.path === m.project ? { ...e, project: { ...e.project, [m.by]: m.before ?? undefined } } : e));
        if (bound.current.entries) setEntries(bound.current.entries);
        commit(base, false);
        return;
      }
      for (const m of movedCards) toast(`${m.name} is now ${m.label.toLowerCase()}.`, { label: 'Undo', run: m.run });
      commit(final, true, base);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  /** Drag the rotate handle above a selected item to rotate it (Shift snaps to 15° steps). */
  const startRotate = (e: ReactPointerEvent, node: CNode) => {
    const b = boardRef.current;
    if (!b || !canEdit || locked(node)) return;
    e.stopPropagation();
    e.preventDefault();
    const base = b;
    const cx = node.x + node.width / 2;
    const cy = node.y + node.height / 2;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const p = toWorld(ev.clientX, ev.clientY);
      let deg = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
      deg = ((deg % 360) + 360) % 360;
      if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
      else deg = Math.round(deg);
      const next = applyChange(base, {
        type: 'update-nodes',
        patches: [{ id: node.id, ironleaf: { rotation: deg === 0 || deg === 360 ? undefined : deg } }],
      });
      boardRef.current = next;
      setBoard(next);
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', cancel);
      if (gesture.current === handle) gesture.current = null;
      if (boardRef.current && boardRef.current !== base) commit(boardRef.current, true, base);
    };
    const cancel = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', cancel);
      if (gesture.current === handle) gesture.current = null;
      boardRef.current = base;
      setBoard(base);
    };
    const handle = { cancel };
    gesture.current = handle;
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', cancel);
  };

  const startResize = (e: ReactPointerEvent, node: CNode | null, handle: Handle) => {
    const b = boardRef.current;
    if (!b || !canEdit) return;
    e.stopPropagation();
    e.preventDefault();
    const start = toWorld(e.clientX, e.clientY);
    const base = b;
    const members = node ? [node] : b.nodes.filter((n) => selected.has(n.id) && !locked(n));
    if (!members.length) return;
    const box = node ? { x: node.x, y: node.y, width: node.width, height: node.height } : bounds(members);
    const ids = new Set(members.map((n) => n.id));
    const targets = snapTargets(ids);
    const ratio = node?.type === 'file' && isImage(node.file ?? '');
    // Strokes alone keep their own shape: a thin underline is not stretched to a card's least height (3.1, 10 Dec 2026).
    const inkOnly = members.every(isInk);
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const p = toWorld(ev.clientX, ev.clientY);
      const { rect, guides: g } = resizeRect(box, handle, p.x - start.x, p.y - start.y, {
        keepRatio: ev.shiftKey !== !!ratio,
        grid: snapOn && !ev.altKey,
        others: ev.altKey ? [] : targets,
        threshold: 6 / viewRef.current.k,
        minW: node?.type === 'group' ? 160 : inkOnly ? INK_MIN : MIN_W,
        minH: node?.type === 'group' ? 100 : inkOnly ? INK_MIN : MIN_H,
      });
      setGuides(g);
      const sized = (node ? [{ ...node, ...rect }] : scaleInto(members, box, rect, isInk)).map((n) => {
        // A stroke stretches its line to its new box (its points are kept relative to the box).
        const was = isInk(n) ? members.find((m) => m.id === n.id) : undefined;
        return was ? rescaleInk(was, n) : n;
      });
      const at = new Map(sized.map((n) => [n.id, n]));
      const next = { ...base, nodes: base.nodes.map((n) => at.get(n.id) ?? n) };
      boardRef.current = next;
      setBoard(next);
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', cancel);
      if (gesture.current === resizeGesture) gesture.current = null;
      setGuides([]);
      if (boardRef.current && boardRef.current !== base) commit(boardRef.current, true, base);
    };
    const cancel = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', cancel);
      if (gesture.current === resizeGesture) gesture.current = null;
      setGuides([]);
      boardRef.current = base;
      setBoard(base);
    };
    const resizeGesture = { cancel };
    gesture.current = resizeGesture;
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', cancel);
  };

  const connectNew = (fromId: string, side: Side, at: { x: number; y: number }, kind: 'text' | 'note' | 'media' | 'link' | 'shape' | 'sticky', shapeKind?: ShapeKind) => {
    const b = boardRef.current;
    if (!b) return;
    const join = (card: CNode, edit: 'text' | 'note' | null) => {
      const now = boardRef.current!;
      const from = now.nodes.find((n) => n.id === fromId);
      if (!from) return;
      const edge: CEdge = {
        id: newId(),
        fromNode: fromId,
        fromSide: side,
        toNode: card.id,
        toSide: facing(card, shapeAnchor(from, side, nodeRotation(from), nodeMeta(from)?.shape)),
        ironleaf: { toEnd: 'arrow', fromEnd: 'none' },
      };
      dispatch({ type: 'batch', ops: [{ type: 'add-nodes', nodes: [card] }, { type: 'add-edges', edges: [edge] }] });
      setSelected(new Set([card.id]));
      if (edit) {
        editBase.current = boardRef.current;
        setEditing({ id: card.id, kind: edit });
      }
    };
    if (kind === 'shape') {
      const from = b.nodes.find((n) => n.id === fromId);
      const fromMeta = nodeMeta(from);
      const s = shapeKind ?? fromMeta?.shape ?? activeShape;
      const spec = SHAPE_BY_KIND[s];
      const w = from && isShape(from) ? from.width : spec.defaultSize.width;
      const h = from && isShape(from) ? from.height : spec.defaultSize.height;
      const card = createShapeNode(
        newId(),
        s,
        { x: snapGrid(at.x - w / 2, snapOn), y: snapGrid(at.y - h / 2, snapOn), width: w, height: h },
        {
          fill: fromMeta?.fill ?? 'surface',
          fillMode: fromMeta?.fillMode ?? 'soft',
          stroke: fromMeta?.stroke ?? 'default',
          strokeStyle: fromMeta?.strokeStyle ?? 'solid',
          textSize: fromMeta?.textSize ?? 'm',
          textAlign: fromMeta?.textAlign ?? 'centre',
        },
      );
      join(card, 'text');
    } else if (kind === 'sticky') {
      join({ id: newId(), type: 'text', text: '', x: snapGrid(at.x - 110, snapOn), y: snapGrid(at.y - 85, snapOn), width: 220, height: 170, color: stickyColour, nvSticky: true }, 'text');
    } else if (kind === 'text') join({ id: newId(), type: 'text', text: '', x: snapGrid(at.x - 140, snapOn), y: snapGrid(at.y - 50, snapOn), width: 280, height: 100 }, 'text');
    else if (kind === 'link')
      void prompt('Add a web link', { placeholder: 'https://…', ok: 'Add' }).then((url) => url?.trim() && join({ id: newId(), type: 'link', url: /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`, x: snapGrid(at.x - 170, snapOn), y: snapGrid(at.y - 45, snapOn), width: 340, height: 92 }, null));
    else {
      const paths = getState().files.filter((f) => (kind === 'note' ? f.kind === 'note' : f.kind !== 'note' && f.kind !== 'canvas')).map((f) => f.rel);
      void pickFile(kind === 'note' ? 'Join which note?' : 'Join which picture or file?', paths, kind === 'note' ? A.titleOf : A.nameOf).then((chosen) => {
        if (!chosen) return;
        const image = isImage(chosen);
        const note = isNotePath(chosen);
        join({ id: newId(), type: 'file', file: chosen, x: snapGrid(at.x - 180, snapOn), y: snapGrid(at.y - 120, snapOn), width: image ? 360 : note ? 400 : 320, height: image ? 260 : note ? 340 : 120 }, null);
      });
    }
  };

  const startLink = (e: ReactPointerEvent, node: CNode, side: Side) => {
    if (!canEdit) return;
    e.stopPropagation();
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const p0 = shapeAnchor(node, side, nodeRotation(node), nodeMeta(node)?.shape);
    setLinking({ from: node.id, side, x: p0.x, y: p0.y });
    const move = (ev: PointerEvent) => {
      const p = toWorld(ev.clientX, ev.clientY);
      setLinking({ from: node.id, side, x: p.x, y: p.y });
    };
    const cancelLink = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', cancelLink);
      setLinking(null);
    };
    const up = (ev: PointerEvent) => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', cancelLink);
      setLinking(null);
      const p = toWorld(ev.clientX, ev.clientY);
      const b = boardRef.current;
      if (!b) return;
      const hit = [...b.nodes].reverse().find((n) => n.id !== node.id && n.type !== 'group' && !isInk(n) && p.x >= n.x && p.x <= n.x + n.width && p.y >= n.y && p.y <= n.y + n.height) ?? [...b.nodes].reverse().find((n) => n.id !== node.id && !isInk(n) && p.x >= n.x && p.x <= n.x + n.width && p.y >= n.y && p.y <= n.y + n.height);
      const dist = Math.hypot(p.x - p0.x, p.y - p0.y);
      if (hit) {
        const edge: CEdge = { id: newId(), fromNode: node.id, fromSide: side, toNode: hit.id, toSide: facing(hit, p0), ironleaf: { toEnd: 'arrow', fromEnd: 'none' } };
        dispatch({ type: 'add-edges', edges: [edge] });
        setSelected(new Set([edge.id]));
        if (tool === 'line') setTool('select');
      } else if (isShape(node) && dist > 30) {
        // Dragging from a shape's edge dot onto empty space immediately makes the next connected shape.
        connectNew(node.id, side, p, 'shape', nodeMeta(node)?.shape ?? activeShape);
        if (tool === 'line') setTool('select');
      } else if (isShape(node) && dist <= 12) {
        // Clicking a shape's edge dot places the next connected shape 80 px out in that direction.
        const gap = 80;
        const nextAt =
          side === 'right'
            ? { x: node.x + node.width + gap + node.width / 2, y: node.y + node.height / 2 }
            : side === 'left'
              ? { x: node.x - gap - node.width / 2, y: node.y + node.height / 2 }
              : side === 'bottom'
                ? { x: node.x + node.width / 2, y: node.y + node.height + gap + node.height / 2 }
                : { x: node.x + node.width / 2, y: node.y - gap - node.height / 2 };
        connectNew(node.id, side, nextAt, 'shape', nodeMeta(node)?.shape ?? activeShape);
      } else if (dist > 40) {
        // Let go on empty space: choose what to make there, joined.
        openMenu({ clientX: ev.clientX, clientY: ev.clientY }, [
          { heading: 'New connected item' },
          { label: 'Shape', icon: 'diagram', run: () => connectNew(node.id, side, p, 'shape') },
          { label: 'Sticky note', icon: 'notes', run: () => connectNew(node.id, side, p, 'sticky') },
          { label: 'Text card', icon: 'text', run: () => connectNew(node.id, side, p, 'text') },
          { label: 'Note…', icon: 'filePlus', run: () => connectNew(node.id, side, p, 'note') },
          { label: 'Picture or file…', icon: 'image', run: () => connectNew(node.id, side, p, 'media') },
          { label: 'Web link…', icon: 'link', run: () => connectNew(node.id, side, p, 'link') },
        ]);
      }
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', cancelLink);
  };

  // ── Ink (3.1) ───────────────────────────────────────────────────────────────────────────────────────────────────

  const setTool = (t: Tool, focusSurface = true) => {
    // A stroke or a rub still under way ends with the tool (3.1, 10 Dec 2026): the drawing layer goes, and with it the
    // pointer's let-go, so an erase was neither saved nor undoable and a half line stayed on screen.
    gesture.current?.cancel();
    gesture.current = null;
    if (t !== 'select') flushPendingEdit();
    setToolState(t);
    if (t !== 'shape') setShapeFlyoutOpen(false);
    if (t !== 'select') {
      setSelected(new Set());
      setEditing(null);
      setEdgeEditing(null);
    }
    if (focusSurface) surface.current?.focus({ preventScroll: true });
  };

  /** Pen or highlighter down on the board: the line follows the pointer (smoothed, with a pen's pressure), drawn
   * straight to the live path; let go and it's one stroke on the board (simplified), kept for Undo. */
  const startInk = (e: ReactPointerEvent) => {
    if (e.button !== 0 || !canEdit || damagedRef.current || !boardRef.current) return;
    if (e.pointerType === 'pen') penSeen.current = true;
    else if (e.pointerType === 'touch' && penSeen.current) {
      // A palm resting while the pen draws is ignored; the board never slides under the pen.
      if (!gesture.current) startPan(e);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    surface.current?.focus({ preventScroll: true });
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // The pointer had already gone.
    }
    if (tool === 'eraser') {
      startErase(e, el);
      return;
    }
    const kind = tool === 'highlighter' ? 'highlighter' : 'pen';
    const size = kind === 'pen' ? penSize : hlSize;
    const colour = kind === 'pen' ? penColour : hlColour;
    const pressured = e.pointerType === 'pen';
    const id = e.pointerId;
    const pts: InkPoint[] = [];
    let lastRaw: InkPoint | null = null;
    const path = livePath.current;
    if (path) {
      path.setAttribute('class', `cv-ink-live is-${kind}`);
      path.style.setProperty('--ink', inkColour(colour));
      if (kind === 'highlighter') path.setAttribute('stroke-width', String(size));
      else path.removeAttribute('stroke-width');
    }
    const add = (ev: { clientX: number; clientY: number; pressure: number }) => {
      const p = toWorld(ev.clientX, ev.clientY);
      const raw: InkPoint = pressured ? [p.x, p.y, ev.pressure || 0.5] : [p.x, p.y];
      lastRaw = raw;
      const last = pts[pts.length - 1];
      if (last && Math.hypot(raw[0] - last[0], raw[1] - last[1]) < 0.75 / viewRef.current.k) return;
      pts.push(smoothPoint(last, raw));
    };
    let frame = 0;
    const draw = () => {
      frame = 0;
      if (path) path.setAttribute('d', inkShape({ tool: kind, size, points: pts }).d);
    };
    add(e);
    draw();
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      // Every point the pointer passed through since the last event (a fast pen gives several per frame).
      const many = ev.getCoalescedEvents?.();
      for (const c of many?.length ? many : [ev]) add(c);
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const finish = (keep: boolean) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      if (frame) cancelAnimationFrame(frame);
      if (gesture.current === handle) gesture.current = null;
      path?.removeAttribute('d');
      const b = boardRef.current;
      if (!keep || !b) return;
      // The line ends where the pen lifted (the smoothing trails a little behind).
      const end = lastRaw;
      const tail = pts[pts.length - 1];
      if (end && tail && (end[0] !== tail[0] || end[1] !== tail[1])) pts.push(end);
      const node = strokeNode(newId(), kind, size, pts, colour);
      if (node) dispatch({ type: 'add-nodes', nodes: [node] });
    };
    const up = (ev: PointerEvent) => ev.pointerId === id && finish(true);
    const cancel = (ev: PointerEvent) => ev.pointerId === id && finish(false);
    const handle = { cancel: () => finish(false) };
    gesture.current = handle;
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
  };

  /** The eraser: every stroke it passes over goes (locked ones stay); one Undo brings the lot back. */
  const startErase = (e: ReactPointerEvent, el: HTMLElement) => {
    const base = boardRef.current;
    if (!base) return;
    const id = e.pointerId;
    const gone = new Set<string>();
    let last = toWorld(e.clientX, e.clientY);
    const rub = (p: { x: number; y: number }) => {
      const now = boardRef.current;
      if (!now) return;
      const hits = inkHitsAlong(now.nodes.filter((n) => isInk(n) && !locked(n)), last, p, 10 / viewRef.current.k);
      last = p;
      if (!hits.length) return;
      for (const h of hits) gone.add(h);
      const next = applyChange(now, { type: 'remove-nodes', ids: [...gone] });
      boardRef.current = next;
      setBoard(next);
    };
    rub(last);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      placeRing(ev);
      rub(toWorld(ev.clientX, ev.clientY));
    };
    const finish = (keep: boolean) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      if (gesture.current === handle) gesture.current = null;
      if (!gone.size) return;
      if (keep && boardRef.current) commit(boardRef.current, true, base);
      else {
        boardRef.current = base;
        setBoard(base);
      }
    };
    const up = (ev: PointerEvent) => ev.pointerId === id && finish(true);
    const cancel = (ev: PointerEvent) => ev.pointerId === id && finish(false);
    const handle = { cancel: () => finish(false) };
    gesture.current = handle;
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
  };

  /** The eraser's ring follows the pointer, so it's plain what it will touch. */
  const placeRing = (ev: { clientX: number; clientY: number }) => {
    const ring = eraserRing.current;
    const r = surface.current?.getBoundingClientRect();
    if (!ring || !r) return;
    ring.style.transform = `translate(${ev.clientX - r.left}px, ${ev.clientY - r.top}px)`;
    ring.hidden = false;
  };

  /** Dragging the canvas itself: the view follows the pointer (the hint's job is done). A press that doesn't move is a
   * click: `onClick`. */
  const startPan = (e: ReactPointerEvent, onClick?: () => void) => {
    const el = surface.current;
    if (!el) return;
    if (anim.current) {
      cancelAnimationFrame(anim.current.id);
      anim.current = null;
    }
    const sx = e.clientX;
    const sy = e.clientY;
    const v0 = viewRef.current;
    const id = e.pointerId;
    let moved = false;
    try {
      el.setPointerCapture(id);
    } catch {
      // The pointer had already gone.
    }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) {
        moved = true;
        el.classList.add('is-panning');
      }
      setView({ ...v0, x: v0.x + dx, y: v0.y + dy });
    };
    const end = (ev: PointerEvent | null, cancelled: boolean) => {
      if (ev && ev.pointerId !== id) return;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.classList.remove('is-panning');
      if (gesture.current === handle) gesture.current = null;
      if (moved) noteMoved();
      else if (!cancelled) onClick?.();
    };
    const up = (ev: PointerEvent) => end(ev, false);
    const cancel = (ev: PointerEvent) => end(ev, true);
    const handle = { cancel: () => end(null, true) };
    gesture.current = handle;
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
  };

  /** Shift (or Ctrl) and drag on empty space: a box that selects the cards it touches. */
  const startMarquee = (e: ReactPointerEvent) => {
    const el = surface.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    const p = toWorld(e.clientX, e.clientY);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!additive) setSelected(new Set());
    const keep = additive ? new Set(selected) : new Set<string>();
    setMarquee({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
    const move = (ev: PointerEvent) => {
      const q = toWorld(ev.clientX, ev.clientY);
      setMarquee({ x0: p.x, y0: p.y, x1: q.x, y1: q.y });
      const r = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(q.x - p.x), height: Math.abs(q.y - p.y) };
      // A group is picked only when the region holds all of it (so a region inside a group picks its cards).
      const hits = (boardRef.current?.nodes ?? []).filter((n) => (n.type === 'group' ? n.x >= r.x && n.y >= r.y && n.x + n.width <= r.x + r.width && n.y + n.height <= r.y + r.height : intersects(n, r))).map((n) => n.id);
      setSelected(new Set([...keep, ...hits]));
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (gesture.current === handle) gesture.current = null;
      setMarquee(null);
    };
    const handle = { cancel: up };
    gesture.current = handle;
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  /** Dragging with the Shape or Frame tool: draw a box (hold Shift to keep proportions); a click places the default size. */
  const startDrawBox = (e: ReactPointerEvent, kind: 'shape' | 'frame') => {
    const el = surface.current;
    if (!el || !canEdit) return;
    el.setPointerCapture(e.pointerId);
    const p0 = toWorld(e.clientX, e.clientY);
    let box: Rect = { x: p0.x, y: p0.y, width: 0, height: 0 };
    setDraftBox({ kind, ...box });
    const move = (ev: PointerEvent) => {
      const p1 = toWorld(ev.clientX, ev.clientY);
      let dx = p1.x - p0.x;
      let dy = p1.y - p0.y;
      if (ev.shiftKey) {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        dx = Math.sign(dx || 1) * side;
        dy = Math.sign(dy || 1) * side;
      }
      box = {
        x: Math.min(p0.x, p0.x + dx),
        y: Math.min(p0.y, p0.y + dy),
        width: Math.abs(dx),
        height: Math.abs(dy),
      };
      setDraftBox({ kind, ...box });
    };
    const finish = (keep: boolean) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      if (gesture.current === handle) gesture.current = null;
      setDraftBox(null);
      if (!keep) return;
      if (kind === 'shape') {
        const spec = SHAPE_BY_KIND[activeShape];
        if (box.width >= 24 && box.height >= 24) {
          addShape(activeShape, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, { width: Math.round(box.width), height: Math.round(box.height) });
        } else {
          addShape(activeShape, p0, spec.defaultSize);
        }
        setTool('select', false);
      } else {
        if (box.width >= 80 && box.height >= 60) {
          addFrame({ x: snapGrid(box.x, snapOn), y: snapGrid(box.y, snapOn), width: Math.round(box.width), height: Math.round(box.height) });
        } else {
          addFrame({ x: snapGrid(p0.x - 320, snapOn), y: snapGrid(p0.y - 210, snapOn), width: 640, height: 420 });
        }
        setTool('select', false);
      }
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const handle = { cancel };
    gesture.current = handle;
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
  };

  /** A press on empty canvas (or a group's empty inside): obeys the active whiteboard tool, or pans / Shift+drag selects. */
  const startEmpty = (e: ReactPointerEvent, group: CNode | null) => {
    if (e.button !== 0) return;
    if (tool === 'hand') {
      startPan(e);
      return;
    }
    if (canEdit && tool === 'sticky') {
      e.preventDefault();
      const at = toWorld(e.clientX, e.clientY);
      addText(at, stickyColour);
      setTool('select', false);
      return;
    }
    if (canEdit && tool === 'text') {
      e.preventDefault();
      const at = toWorld(e.clientX, e.clientY);
      addFreeText(at);
      setTool('select', false);
      return;
    }
    if (canEdit && tool === 'shape') {
      e.preventDefault();
      setShapeFlyoutOpen(false);
      startDrawBox(e, 'shape');
      return;
    }
    if (canEdit && tool === 'frame') {
      e.preventDefault();
      startDrawBox(e, 'frame');
      return;
    }
    if (canEdit && tool === 'comment') {
      e.preventDefault();
      const at = toWorld(e.clientX, e.clientY);
      setTool('select');
      void addCommentAt({ x: at.x, y: at.y });
      return;
    }
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      startMarquee(e);
      return;
    }
    startPan(e, () => {
      setActiveCommentId(null);
      setSelected(group ? new Set([group.id]) : new Set());
    });
  };

  const onSurfaceDown = (e: ReactPointerEvent) => {
    surface.current?.focus({ preventScroll: true });
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('canvas-world')) return;
    flushPendingEdit();
    setEditing(null);
    setEdgeEditing(null);
    setShapeFlyoutOpen(false);
    startEmpty(e, null);
  };

  /** Space held, Hand tool, or the middle button: the view moves from anywhere, over cards too (not over the bars). */
  const onSurfaceDownCapture = (e: ReactPointerEvent) => {
    const onBar = (e.target as HTMLElement).closest('.cv-toolbar, .cv-zoom, .cv-bar, .cv-search, .cv-board-bar, .cv-nav-hint, .wb-bottom-dock, .wb-voting-bar, .wb-timer, .wb-comment-popover, .wb-present-bar, .cv-empty-card');
    if (onBar || !(e.button === 1 || (e.button === 0 && (space.current || tool === 'hand')))) return;
    e.preventDefault();
    e.stopPropagation();
    surface.current?.focus({ preventScroll: true });
    startPan(e);
  };

  /** The wheel: a trackpad's two fingers or a mouse wheel move the view (Shift: sideways); Ctrl+wheel or a pinch zooms
   * around the pointer. A card that scrolls (a long note) scrolls first, until it reaches its end. */
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest?.('.cv-search')) return;
    const scroller = t.closest?.('.canvas-card-body.is-scrollable, .cv-editor');
    if (scroller && !(e.ctrlKey || e.metaKey) && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      const room = e.deltaY > 0 ? scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop : scroller.scrollTop;
      if (room > 1) return;
    }
    const w = wheelIntent(e);
    if (w.kind === 'zoom') zoomAt(w.factor, e.clientX, e.clientY, w.step);
    else panBy(-w.dx, -w.dy);
    noteMoved();
  };
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => wheelRef.current(e);
    // Passive: nothing behind the canvas scrolls or zooms with the wheel, so input never waits on this.
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Two fingers on a touch screen: zoom and move together. (One finger works as the mouse does: on empty canvas it moves
  // the view, on a card it moves the card.)
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const fingers = new Map<number, { x: number; y: number }>();
    let pinch: { v0: View; a0: { x: number; y: number }; b0: { x: number; y: number }; ids: [number, number] } | null = null;
    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      fingers.set(e.pointerId, local(e));
      if (fingers.size < 2) return;
      // The second finger (and any more) belongs to the pinch, not to a card under it.
      e.stopPropagation();
      e.preventDefault();
      if (pinch) return;
      gesture.current?.cancel();
      gesture.current = null;
      if (anim.current) {
        cancelAnimationFrame(anim.current.id);
        anim.current = null;
      }
      const [[ia, a0], [ib, b0]] = [...fingers];
      pinch = { v0: viewRef.current, a0, b0, ids: [ia, ib] };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Gone already.
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, local(e));
      if (!pinch) return;
      const a1 = fingers.get(pinch.ids[0]);
      const b1 = fingers.get(pinch.ids[1]);
      if (a1 && b1) setView(pinchView(pinch.v0, pinch.a0, pinch.b0, a1, b1));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      fingers.delete(e.pointerId);
      if (pinch && !pinch.ids.every((id) => fingers.has(id))) {
        pinch = null;
        noteMovedRef.current();
      }
    };
    el.addEventListener('pointerdown', down, true);
    el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true);
    el.addEventListener('pointercancel', up, true);
    return () => {
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('pointermove', move, true);
      el.removeEventListener('pointerup', up, true);
      el.removeEventListener('pointercancel', up, true);
    };
  }, [setView]);

  // ── Dropping files ──────────────────────────────────────────────────────────────────────────────────────────────

  const projectFolder = projectView?.project.folder;
  const onDrop = async (e: React.DragEvent) => {
    setDropping(false);
    // Dropped into a card being written in: the card's editor takes it.
    if (!canEdit || (e.target as HTMLElement).closest?.('.cm-editor, input, textarea')) return;
    e.preventDefault();
    const at = toWorld(e.clientX, e.clientY);
    // A task from Tasks, its board or a query block (3.1 links3): a live task card, ticked here, linked to its note.
    const task = readTaskDrag(e.dataTransfer);
    if (task) {
      const card = taskCardNode(task, at);
      addNode({ ...card, x: snapGrid(card.x, snapOn), y: snapGrid(card.y, snapOn) });
      return;
    }
    const internal = e.dataTransfer.getData('application/x-nv-paths');
    let paths = internal ? internal.split('\n').filter(Boolean) : [];
    // Words dragged in (3.1): a row of a saved view, a project or doc from the side panel (as its link), a PDF's
    // highlight (a quote with its link back), any text. One link becomes that note's card; other words a text card.
    if (!paths.length && !e.dataTransfer.files.length) {
      let row = '';
      try {
        row = (JSON.parse(e.dataTransfer.getData(VIEW_ROW_MIME) || '{}') as { path?: string }).path ?? '';
      } catch {
        row = '';
      }
      const text = e.dataTransfer.getData('text/plain').trim();
      const one = /^!?\[\[([^\]|#]+)(#[^\]|]*)?(?:\|[^\]]*)?\]\]$/.exec(text) ?? /^!?\[[^\]]*\]\(([^)#\s]+)(#[^)\s]*)?\)$/.exec(text);
      const target = one ? droppedTarget(text, one[1]) : '';
      const linked = row || (one ? resolveAny(target.replace(/\.md$/i, ''), path) ?? resolveAny(target, path) : null);
      if (linked) paths = [linked];
      else if (text) {
        addNode({ type: 'text', text, x: snapGrid(at.x - 160, snapOn), y: snapGrid(at.y - 40, snapOn), width: 320, height: Math.min(480, 72 + Math.ceil(text.length / 38) * 24) });
        return;
      }
    }
    const external = !paths.length && e.dataTransfer.files.length ? [...e.dataTransfer.files].map((f) => window.nv.files.pathOf(f)).filter(Boolean) : [];
    // On a project's canvas, files from the PC are copied into the project's folder (the originals stay where they are).
    if (external.length && boardProject && projectFolder) {
      try {
        const copied = await window.nv.projects.addFiles(boardProject, external);
        const b = boardRef.current;
        if (!b || !copied.length) return;
        const cards = copied.map((rel, i) => fileCard(rel, { x: snapGrid(at.x - 150 + i * 24, snapOn), y: snapGrid(at.y - 40 + i * 24, snapOn) }, i));
        commit({ ...b, nodes: [...b.nodes, ...cards] });
        setSelected(new Set(cards.map((c) => c.id)));
        const name = projectView?.project.name ?? 'the project';
        toast(`${copied.length === 1 ? `Copied ${copied[0]}` : `Copied ${copied.length} files`} into ${name}’s folder. The ${copied.length === 1 ? 'original is' : 'originals are'} where ${copied.length === 1 ? 'it was' : 'they were'}.`, undefined, 6500);
      } catch (err) {
        showError(err);
      }
      return;
    }
    if (external.length) {
      paths = await window.nv.files.importPaths(external, null, path).catch(() => []);
      await loadFiles();
    }
    const b = boardRef.current;
    if (!paths.length || !b) return;
    // Dropped on an empty card ("Type, or drop a file"): the first file fills it, where it is.
    const blank = [...b.nodes].reverse().find((n) => n.type === 'text' && !n.neuralvault && !locked(n) && !(n.text ?? '').trim() && at.x >= n.x && at.x <= n.x + n.width && at.y >= n.y && at.y <= n.y + n.height);
    const added = paths.map((p, i) => {
      const image = isImage(p);
      const note = isNotePath(p);
      const size = { width: image ? 360 : note ? 400 : 320, height: image ? 260 : note ? 340 : 120 };
      if (i === 0 && blank) return { ...blank, type: 'file' as const, file: p, text: undefined, width: Math.max(blank.width, size.width), height: Math.max(blank.height, size.height) };
      return { id: newId(), type: 'file' as const, file: p, x: snapGrid(at.x + i * 30, snapOn), y: snapGrid(at.y + i * 30, snapOn), ...size };
    });
    const ids = new Set(added.map((n) => n.id));
    commit({ ...b, nodes: [...b.nodes.map((n) => (blank && n.id === blank.id ? added[0] : n)), ...added.filter((n) => !blank || n.id !== blank.id)] });
    setSelected(ids);
  };

  // ── Menus ───────────────────────────────────────────────────────────────────────────────────────────────────────

  const colourItems = (): MenuItem[] => [{ label: 'No colour', run: () => setColor(undefined) }, ...Object.entries(PRESETS).map(([k, v]) => ({ label: v.name, run: () => setColor(k) }))];

  const edgeItems = (edge: CEdge): MenuItem[] => {
    const dashed = edgeIsDashed(edge);
    const fromEnd = edgeEndOf(edge, 'from');
    const toEnd = edgeEndOf(edge, 'to');
    const setEnd = (which: 'from' | 'to', end: 'none' | 'arrow' | 'dot') => {
      const stdEnd: 'none' | 'arrow' = end === 'arrow' ? 'arrow' : 'none';
      dispatch({
        type: 'update-edge',
        id: edge.id,
        patch: which === 'from' ? { fromEnd: stdEnd } : { toEnd: stdEnd },
        ironleaf: which === 'from' ? { fromEnd: end } : { toEnd: end },
      });
    };
    return [
      { label: 'Label', icon: 'edit', disabled: !canEdit, run: () => setEdgeEditing(edge.id) },
      { label: 'Line', icon: 'diagram', disabled: !canEdit, submenu: (['curved', 'straight', 'elbow'] as LineStyle[]).map((s) => ({ label: s === 'curved' ? 'Curved' : s === 'straight' ? 'Straight' : 'Elbow', checked: lineOf(edge) === s, run: () => dispatch({ type: 'update-edge', id: edge.id, patch: { nvLine: s === 'curved' ? undefined : s }, ironleaf: { line: s } }) })) },
      { label: 'Dashed', checked: dashed, disabled: !canEdit, run: () => dispatch({ type: 'update-edge', id: edge.id, patch: { nvDash: dashed ? undefined : true }, ironleaf: { dashed: !dashed } }) },
      { label: 'Start end', disabled: !canEdit, submenu: (['none', 'arrow', 'dot'] as const).map((end) => ({ label: end === 'none' ? 'None' : end === 'arrow' ? 'Arrow' : 'Dot', checked: fromEnd === end, run: () => setEnd('from', end) })) },
      { label: 'Finish end', disabled: !canEdit, submenu: (['none', 'arrow', 'dot'] as const).map((end) => ({ label: end === 'none' ? 'None' : end === 'arrow' ? 'Arrow' : 'Dot', checked: toEnd === end, run: () => setEnd('to', end) })) },
      { label: 'Colour', icon: 'palette', disabled: !canEdit, submenu: colourItems() },
      { separator: true },
      { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: removeSelected },
    ];
  };

  const contextMenu = (e: React.MouseEvent, node?: CNode, edge?: CEdge) => {
    e.preventDefault();
    e.stopPropagation();
    const at = toWorld(e.clientX, e.clientY);
    if (node || edge) {
      const id = (node ?? edge)!.id;
      if (!selected.has(id)) setSelected(new Set([id]));
    }
    if (edge) return openMenu(e, edgeItems(edge));
    if (node) {
      const b = node.neuralvault;
      const many = selected.has(node.id) && selected.size > 1;
      const isLocked = locked(node);
      const items: MenuItem[] = [
        ...(node.type === 'text' && !b ? [{ label: 'Edit', icon: 'edit', hotkey: 'Enter', disabled: !canEdit || isLocked, run: () => startEdit(node) } as MenuItem] : []),
        ...(editableWords(node) !== null && b ? [{ label: 'Edit the words', icon: 'edit', hotkey: 'Enter', disabled: !canEdit, run: () => startEdit(node) } as MenuItem] : []),
        ...(node.type === 'file' && isNotePath(node.file) && !b ? [{ label: 'Write in the note here', icon: 'edit', hotkey: 'Enter', disabled: !canEdit || isLocked, run: () => startEdit(node) } as MenuItem] : []),
        ...(node.type === 'file' && node.file && !b ? [{ label: 'Open', icon: 'external', run: () => openCard(node, false) } as MenuItem, ...fileMenu(node.file).slice(0, 2)] : []),
        ...(node.type === 'link' ? [{ label: 'Open the link', icon: 'external', run: () => openCard(node, false) } as MenuItem] : []),
        ...(b?.part === 'project' || b?.part === 'portfolio-project' ? [{ label: 'Open the project’s page', icon: 'external', run: () => openCard(node, false) } as MenuItem] : []),
        ...(b?.part === 'doc' || b?.part === 'section' ? [{ label: b.part === 'section' ? `Open the doc at ${b.heading}` : 'Open the doc', icon: 'external', run: () => openCard(node, false) } as MenuItem] : []),
        ...(b?.part === 'file' || (b?.part === 'item' && b.section === 'documents') ? [{ label: 'Open the file', icon: 'external', run: () => openCard(node, false) } as MenuItem] : []),
        ...(node.type === 'group' ? [{ label: isFrame(node) ? 'Rename frame' : 'Rename the group', icon: 'edit', disabled: !canEdit || isLocked, run: () => setLabelEditing(node.id) } as MenuItem] : []),
        ...(isFrame(node) ? [{ label: 'Present from this frame', icon: 'present', run: () => { const list = framesInOrder(boardRef.current!); const idx = list.findIndex((f) => f.id === node.id); startPresent(idx >= 0 ? idx : 0); } } as MenuItem, { label: 'Save frame as PNG, SVG or PDF…', icon: 'download', run: () => setExportDialog({ scope: 'frame', frameId: node.id }) } as MenuItem] : []),
        ...(isTable(node) ? [{ label: 'Add row', icon: 'plus', disabled: !canEdit || isLocked, run: () => dispatch({ type: 'table-edit', id: node.id, action: 'add-row' }) } as MenuItem, { label: 'Add column', icon: 'plus', disabled: !canEdit || isLocked, run: () => dispatch({ type: 'table-edit', id: node.id, action: 'add-col' }) } as MenuItem] : []),
        { label: 'Add comment…', icon: 'chat', disabled: !canEdit, run: () => void addCommentAt({ nodeId: node.id, x: node.x + node.width, y: node.y }) },
        ...(nodeRotation(node) !== 0 ? [{ label: 'Reset rotation', icon: 'refresh', disabled: !canEdit || isLocked, run: () => dispatch({ type: 'update-nodes', patches: [{ id: node.id, ironleaf: { rotation: undefined } }] }) } as MenuItem] : []),
        { separator: true },
        ...(isSticky(node) ? [{ label: 'Turn into a task', icon: 'task', disabled: !canEdit, run: () => void convertStickies('tasks') } as MenuItem, { label: 'Turn into a note', icon: 'filePlus', disabled: !canEdit, run: () => void convertStickies('notes') } as MenuItem] : []),
        ...((node.type === 'text' && !isShape(node) && !isTable(node) && !isFreeText(node)) || (node.type === 'file' && isNotePath(node.file)) ? [{ label: 'Fit the card to what’s in it', icon: 'expand', disabled: !canEdit || isLocked, run: () => fitToContent(many ? new Set(selected) : new Set([node.id])) } as MenuItem] : []),
        { label: 'Colour', icon: 'palette', disabled: !canEdit, submenu: colourItems() },
        ...(many
          ? [
              {
                label: 'Arrange',
                icon: 'layers',
                disabled: !canEdit,
                submenu: arrangeItems(selected.size),
              } as MenuItem,
              { label: 'Put in a frame', icon: 'frame', hotkey: 'F', disabled: !canEdit, run: () => addFrame() } as MenuItem,
              { label: 'Put in a group', icon: 'layers', hotkey: 'G', disabled: !canEdit, run: () => addGroup() } as MenuItem,
              { label: 'Save selection as PNG, SVG or PDF…', icon: 'download', run: () => setExportDialog({ scope: 'selection' }) } as MenuItem,
            ]
          : []),
        { label: isLocked ? 'Unlock' : 'Lock in place', icon: 'lock', disabled: !canEdit, run: () => update(many ? new Set(selected) : new Set([node.id]), (n) => ({ ...n, nvLocked: isLocked ? undefined : true })) },
        { label: 'Copy style', icon: 'palette', hotkey: 'Mod+Alt+C', run: copyStyle },
        ...(copiedStyle ? [{ label: 'Paste style', icon: 'palette', hotkey: 'Mod+Alt+V', disabled: !canEdit, run: pasteStyle } as MenuItem] : []),
        { label: 'Duplicate', icon: 'copy', hotkey: 'Mod+D', disabled: !canEdit, run: duplicate },
        { label: 'Bring to the front', disabled: !canEdit, run: () => dispatch({ type: 'reorder-nodes', ids: [...new Set([...selected, node.id])], to: 'front' }) },
        { label: 'Send to the back', disabled: !canEdit, run: () => dispatch({ type: 'reorder-nodes', ids: [...new Set([...selected, node.id])], to: 'back' }) },
        { label: 'Zoom to it', icon: 'fit', hotkey: 'Shift+2', run: () => fitTo(many ? (boardRef.current?.nodes ?? []).filter((n) => selected.has(n.id)) : [node], true, 2) },
        { separator: true },
        ...(b?.part === 'item' ? [{ label: 'Take it out of the project…', icon: 'trash', danger: true, disabled: !canEdit, run: () => void removeFromProject(node) } as MenuItem] : []),
        { label: b && b.part !== 'file' ? 'Take off the canvas' : 'Delete', icon: 'trash', danger: !b, hotkey: 'Delete', disabled: !canEdit || b?.part === 'project' || b?.part === 'column', run: removeSelected },
      ];
      return openMenu(e, items);
    }
    openMenu(e, [
      { heading: 'Add' },
      ...addMenu(at),
      { label: 'Add comment here…', icon: 'chat', disabled: !canEdit, run: () => void addCommentAt({ x: at.x, y: at.y }) },
      { separator: true },
      ...(clip ? [{ label: 'Paste', icon: 'copy', hotkey: 'Mod+V', disabled: !canEdit, run: () => { const b = boardRef.current; if (!b || !clip) return; const p = cloneCards(clip.nodes, clip.edges, 0, at); dispatch({ type: 'batch', ops: [{ type: 'add-nodes', nodes: p.nodes }, { type: 'add-edges', edges: p.edges }] }); setSelected(new Set(p.nodes.map((n) => n.id))); } } as MenuItem] : []),
      { label: 'Templates…', icon: 'template', disabled: !canEdit, run: () => setTemplateDialogOpen(true) },
      { label: 'Present frames', icon: 'present', run: () => startPresent(0) },
      { label: 'Save as PNG, SVG or PDF…', icon: 'download', run: () => setExportDialog({ scope: 'all' }) },
      { separator: true },
      { label: 'Select everything', hotkey: 'Mod+A', run: () => board && setSelected(new Set(board.nodes.map((n) => n.id))) },
      { label: 'Find on the canvas', icon: 'search', hotkey: 'Mod+F', run: () => setSearch({ query: '', at: 0 }) },
      { label: 'Show everything', icon: 'fit', hotkey: 'Shift+1', run: () => board && fitTo(board.nodes, true) },
      ...(meta?.kind === 'doc' ? [{ label: 'Update canvas from doc', icon: 'refresh', disabled: !canEdit, run: () => void updateDocCanvas(meta.doc) } as MenuItem] : boardKind ? [{ label: boardKind === 'portfolio' ? 'Lay the board out again' : 'Tidy up the project’s cards', icon: 'refresh', disabled: !canEdit, run: tidy } as MenuItem] : []),
      { separator: true },
      { label: 'Snap to the grid and other cards', checked: snapOn, run: () => setSnapOn((s) => (store('nv.canvas.snap', !s), !s)) },
      ...(roomForMap ? [{ label: 'Show the map', checked: minimapOn, run: () => setMinimapOn((s) => (store('nv.canvas.minimap', !s), !s)) }] : []),
    ]);
  };

  // ── The stable handlers cards call (so a card draws again only when it changes) ─────────────────────────────────

  const apiRef = useRef<CardApi>(null!);
  apiRef.current = {
    startDrag,
    startResize,
    startRotate,
    startLink,
    doubleClick: (e, node) => {
      e.stopPropagation();
      const b = node.neuralvault;
      if (isTable(node)) return;
      if (node.type === 'group') {
        if (canEdit && !locked(node)) setLabelEditing(node.id);
      } else if (b?.part === 'task') A.openPath(b.path, { line: b.line, span: 0, where: e.ctrlKey || e.metaKey ? 'tab' : 'current' });
      else if (b?.part === 'project' || b?.part === 'portfolio-project' || b?.part === 'file' || (b?.part === 'item' && b.section === 'documents') || (node.type === 'file' && node.subpath) || b?.part === 'doc') openCard(node, e.ctrlKey || e.metaKey);
      else if (node.type === 'text' || editableWords(node) !== null || (node.type === 'file' && isNotePath(node.file))) startEdit(node);
      else openCard(node, e.ctrlKey || e.metaKey);
    },
    contextMenu,
    openLink: (t, n) => void A.openLink(t, path, n ? 'right' : 'tab'),
    editText: (node, text, contentHeight) => {
      const b = boardRef.current;
      if (!b) return;
      const keepSize = isShape(node);
      const want = keepSize ? node.height : Math.max(node.height, Math.min(1600, Math.ceil(contentHeight + 24)));
      const next = applyChange(b, { type: 'update-nodes', patches: [{ id: node.id, patch: { text, height: want } }] });
      boardRef.current = next;
      setBoard(next);
    },
    finishEdit: (node, text) => {
      setEditing((now) => (now?.id === node.id ? null : now));
      const base = editBase.current;
      editBase.current = null;
      const b = boardRef.current;
      if (!b) return;
      if (node.neuralvault) {
        finishBound(node, text);
        return;
      }
      if (node.type === 'text') {
        const next = applyChange(b, { type: 'update-nodes', patches: [{ id: node.id, patch: { text } }] });
        if (JSON.stringify(next) !== JSON.stringify(base)) commit(next, true, base);
      }
      surface.current?.focus({ preventScroll: true });
    },
    renameGroup: (node, label) => {
      if (label === null) {
        setLabelEditing(node.id);
        return;
      }
      setLabelEditing(null);
      if (label !== (node.label ?? '')) dispatch({ type: 'update-nodes', patches: [{ id: node.id, patch: { label } }] });
      surface.current?.focus({ preventScroll: true });
    },
    addToSection: (s) => void addToSection(s),
    openCard,
    startEdit,
    toggle: (node) => {
      const x = itemOf(node);
      if (x && x.b.section === 'next') editProject({ op: 'replace', section: 'next', key: x.b.key, index: x.b.index, item: { ...(x.item as { done: boolean; what: string }), done: !(x.item as { done: boolean }).done } });
    },
    level: (node, e) => {
      const x = itemOf(node);
      if (!x) return;
      const now = (x.item as { level?: string }).level;
      const set = (level?: string) => editProject({ op: 'replace', section: 'risks', key: x.b.key, index: x.b.index, item: { ...(x.item as { what: string }), level } });
      openMenu(e.currentTarget, [{ heading: 'How much it matters' }, ...RISK_LEVELS.map((l) => ({ label: l.charAt(0).toUpperCase() + l.slice(1), checked: now === l, run: () => set(l) })), { label: 'No level', checked: !now, run: () => set(undefined) }]);
    },
    choose: (projectPath, field, e) => {
      const p = projectPath === boardProject ? bound.current.project : entryMap.get(projectPath);
      const after = () => boardRef.current && commit(boardRef.current, false);
      if (field === 'progress') {
        openMenu(e.currentTarget, [0, 10, 25, 50, 75, 90, 100].map((n) => ({ label: `${n}%`, checked: p?.progress === n, run: () => void setField(projectPath, 'progress', n).then(after) })));
        return;
      }
      const values = field === 'health' ? ['on track', 'at risk', 'off track'] : ['idea', 'planning', 'active', 'on hold', 'done'];
      openMenu(e.currentTarget, values.map((v) => ({ label: v.charAt(0).toUpperCase() + v.slice(1), checked: (p?.[field] ?? '') === v, run: () => { void setField(projectPath, field, v); after(); } })));
    },
    openDoc: (rel) => boardProject && A.openFolderFile(boardProject, rel),
    openProject: (projectPath, newTab) => A.openPath(projectPath, { where: newTab ? 'tab' : 'current', mode: 'page' }),
    dispatchOp: (op) => dispatch(op),
    selectNode: (id) => setSelected(new Set([id])),
    syncNodeHeight: (id, height) => {
      const b = boardRef.current;
      if (!b) return;
      const cur = b.nodes.find((n) => n.id === id);
      if (!cur || Math.abs(cur.height - height) <= 2) return;
      const next = applyChange(b, { type: 'update-nodes', patches: [{ id, patch: { height } }] });
      boardRef.current = next;
      setBoard(next);
    },
  };
  const api = useMemo<CardApi>(() => new Proxy({} as CardApi, { get: (_t, key: string) => (...args: unknown[]) => (apiRef.current[key as keyof CardApi] as (...a: unknown[]) => unknown)(...args) }), []);
  const boundData = useMemo<BoundData>(() => ({ canEdit, project: projectView?.project, projectPath: boardProject, entries: entryMap, groupBy }), [canEdit, projectView, boardProject, entryMap, groupBy]);

  // ── What's drawn ────────────────────────────────────────────────────────────────────────────────────────────────

  const lv = levels(view.k);
  // Crossing from the whole cards to their overviews (or back): what comes in fades in briefly, so nothing jumps.
  const [switched, setSwitched] = useState(false);
  const lastDetail = useRef(lv.detail);
  useEffect(() => {
    if (lastDetail.current === lv.detail) return;
    lastDetail.current = lv.detail;
    setSwitched(true);
    const t = setTimeout(() => setSwitched(false), 260);
    return () => clearTimeout(t);
  }, [lv.detail]);
  // The dots stay calm far out: every 2nd, 4th… grid line once they'd crowd.
  let gridPx = GRID * view.k;
  while (gridPx < 14) gridPx *= 2;
  const seen: Rect = { x: -view.x / view.k - 300 / view.k, y: -view.y / view.k - 300 / view.k, width: (size.width + 600) / view.k, height: (size.height + 600) / view.k };
  const query = search?.query.trim().toLowerCase() ?? '';
  const matches = useMemo(() => (query && board ? board.nodes.filter((n) => cardWords(n).includes(query)) : []), [query, board]);
  const current = matches.length ? matches[((search?.at ?? 0) % matches.length + matches.length) % matches.length] : undefined;
  useEffect(() => {
    if (current) fitTo([current], true, Math.max(1, viewRef.current.k));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);
  const matchIds = useMemo(() => new Set(matches.map((m) => m.id)), [matches]);

  const selectedNodes = useMemo(() => board?.nodes.filter((n) => selected.has(n.id)) ?? [], [board, selected]);
  const selBox = selectedNodes.length ? bounds(selectedNodes) : null;
  const single = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const singleRotatable = !!single && !isBoundCard(single) && single.type !== 'group' && !isTable(single);
  const toolbarAt = selBox ? { x: selBox.x * view.k + view.x, y: selBox.y * view.k + view.y - (singleRotatable ? 92 : 56) } : null;
  const oneEdge = selected.size === 1 && !selectedNodes.length ? board?.edges.find((e) => selected.has(e.id)) : undefined;
  const oneEdgeMid = oneEdge && byId.has(oneEdge.fromNode) && byId.has(oneEdge.toNode) ? (() => { const { a, as, b, bs } = edgeEnds(oneEdge, byId); return edgePath(a, as, b, bs, lineOf(oneEdge)).mid; })() : null;

  // Viewport culling so boards with 1,500+ items only render what is on screen.
  const culled = useMemo(
    () =>
      board
        ? visibleBoard(board, byId, seen, selected, editing?.id ?? edgeEditing, activeCommentId)
        : { cards: [], groups: [], edges: [], ink: [], comments: [] },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board, byId, Math.round(seen.x / 60), Math.round(seen.y / 60), Math.round(seen.width / 60), Math.round(seen.height / 60), selected, editing?.id, edgeEditing, activeCommentId],
  );
  const inkCount = useMemo(() => (board ? board.nodes.filter((n) => isInk(n) && inkData(n)).length : 0), [board]);
  const cardCount = board ? board.nodes.length - inkCount : 0;
  const inkOn = useMemo<InkHandlers>(() => ({ press: (e, n) => apiRef.current.startDrag(e, n), menu: (e, n) => apiRef.current.contextMenu(e, n) }), []);
  const inking = (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') && canEdit && !damaged;
  const bMeta = boardMeta(board);
  const voting = bMeta.voting;
  const allComments = bMeta.comments ?? [];
  const activeComment = activeCommentId ? allComments.find((c) => c.id === activeCommentId) ?? null : null;
  const framesList = useMemo(() => (board ? framesInOrder(board) : []), [board]);
  const boardName = path.split('/').pop()?.replace(/\.canvas$/, '') ?? 'Whiteboard';
  const mentionPeople = useMemo(() => {
    const names = new Set<string>();
    if (currentAuthor && currentAuthor !== 'You') names.add(currentAuthor);
    for (const c of allComments) {
      if (c.author) names.add(c.author);
      for (const r of c.replies ?? []) if (r.author) names.add(r.author);
    }
    for (const n of getState().notes ?? []) {
      const t = (n.props as { type?: unknown } | undefined)?.type;
      if (t === 'person' && n.title) names.add(n.title);
    }
    return [...names].sort();
  }, [allComments, currentAuthor]);

  // Where each visible group/frame's name goes at this zoom (above it, inside its corner, or hidden far out).
  const labelFits = useMemo(() => {
    if (!culled.groups.length) return new Map<string, LabelFit>();
    const withAdd = canEdit && levels(view.k).detail;
    return fitGroupLabels(
      culled.groups.map((g) => {
        const b = g.neuralvault;
        const counted = (b?.part === 'group' && b.section !== 'notes') || b?.part === 'column';
        const adds = withAdd && b?.part === 'group' && !!ADDABLE[b.section];
        const name = labelWidth(g.label || (isFrame(g) ? 'Frame' : 'Group'));
        const extras = (isFrame(g) ? 32 : 14) + (counted ? 30 : 0) + (adds ? 30 : 0);
        return { id: g.id, x: g.x, y: g.y, width: g.width, height: g.height, natural: name + extras, least: Math.min(name, 72) + extras };
      }),
      [...culled.groups, ...culled.cards],
      view.k,
    );
  }, [culled.groups, culled.cards, view.k, canEdit]);

  const moreMenuItems = (): MenuItem[] => [
    { heading: 'Add to board' },
    { label: 'Table', icon: 'table', disabled: !canEdit || !!damaged, run: () => addTable(free(450, 180)) },
    { label: 'Text card', icon: 'text', disabled: !canEdit || !!damaged, run: () => addText(free(280, 100)) },
    { label: 'Note', icon: 'filePlus', disabled: !canEdit || !!damaged, submenu: [{ label: 'A new note', run: () => void addNewNote(free(400, 340)) }, { label: 'A note already here…', run: () => void addExisting('note', free(400, 340)) }] },
    { label: 'Picture or file…', icon: 'image', disabled: !canEdit || !!damaged, run: () => void addExisting('media', free(360, 260)) },
    { label: 'Drawing (.nvdraw)', icon: 'pencil', disabled: !canEdit || !!damaged, submenu: [{ label: 'A new drawing', run: () => void addDrawing(true, free(420, 300)) }, { label: 'A drawing already here…', run: () => void addDrawing(false, free(420, 300)) }] },
    { label: 'Web link…', icon: 'link', disabled: !canEdit || !!damaged, run: () => void addLink(free(340, 92)) },
    { label: 'Group', icon: 'layers', hotkey: 'G', disabled: !canEdit || !!damaged, run: () => addGroup(centre()) },
    { label: 'Comment pin', icon: 'chat', hotkey: 'C', disabled: !canEdit || !!damaged, run: () => setTool('comment') },
    { separator: true },
    { label: 'Templates…', icon: 'template', disabled: !canEdit || !!damaged, run: () => setTemplateDialogOpen(true) },
    {
      label: 'Workshop tools',
      icon: 'spark',
      submenu: [
        {
          label: voting?.active ? 'Stop dot voting' : 'Start dot voting',
          icon: 'dice',
          disabled: !canEdit || !!damaged,
          run: () => dispatch({ type: 'voting', action: voting?.active ? 'end' : 'start', limit: voting?.votesPerPerson ?? 3, hidden: true }),
        },
        { label: timerOpen ? 'Hide timer' : 'Workshop timer', icon: 'clock', run: () => setTimerOpen((o) => !o) },
        { separator: true },
        { label: 'Sort stickies by colour', icon: 'palette', disabled: !canEdit || !!damaged, run: () => sortStickies('colour') },
        { label: 'Sort stickies by votes', icon: 'sort', disabled: !canEdit || !!damaged, run: () => sortStickies('votes') },
        { label: 'Tidy into grid', icon: 'grid', disabled: !canEdit || !!damaged, run: () => sortStickies('grid') },
        { label: groupingThemes ? 'Grouping by theme…' : 'Group stickies by theme (AI)', icon: 'sparkle', disabled: !canEdit || !!damaged || groupingThemes, run: () => void groupStickiesByTheme() },
        { separator: true },
        { label: 'Turn stickies into tasks', icon: 'task', disabled: !canEdit || !!damaged, run: () => void convertStickies('tasks') },
        { label: 'Turn stickies into notes', icon: 'filePlus', disabled: !canEdit || !!damaged, run: () => void convertStickies('notes') },
        { separator: true },
        { label: 'Show resolved comments', checked: showResolvedComments, run: () => setShowResolvedComments((s) => !s) },
      ],
    },
    { separator: true },
    { label: 'Present frames', icon: 'present', disabled: !board?.nodes.length, run: () => startPresent(0) },
    { label: 'Save as PNG, SVG or PDF…', icon: 'download', disabled: !board?.nodes.length, run: () => setExportDialog({ scope: selected.size ? 'selection' : 'all' }) },
    { separator: true },
    { label: 'Keyboard help', icon: 'keyboard', hotkey: '?', run: () => setKeysHelpOpen(true) },
  ];

  const isDashboard = useMemo(() => isDashboardBoard(path, board), [path, board]);

  const headerMenuItems = (): MenuItem[] => [
    { label: 'Templates…', icon: 'template', disabled: !canEdit || !!damaged, run: () => setTemplateDialogOpen(true) },
    { label: 'Save as template…', icon: 'filePlus', disabled: !canEdit || !!damaged || !board?.nodes.length, run: () => void saveBoardAsTemplate() },
    { separator: true },
    { label: layersOpen ? 'Hide layers' : 'Layers', icon: 'layers', hotkey: 'Shift+L', checked: layersOpen, run: () => setLayersOpen((o) => !o) },
    { label: timerOpen ? 'Hide timer' : 'Timer', icon: 'clock', checked: timerOpen, run: () => setTimerOpen((o) => !o) },
    {
      label: voting?.active ? 'Stop voting' : 'Vote',
      icon: 'dice',
      checked: !!voting?.active,
      disabled: !canEdit || !!damaged,
      run: () => dispatch({ type: 'voting', action: voting?.active ? 'end' : 'start', limit: voting?.votesPerPerson ?? 3, hidden: true }),
    },
    { label: groupingThemes ? 'Grouping by theme…' : 'Group stickies by theme (AI)', icon: 'sparkle', disabled: !canEdit || !!damaged || groupingThemes, run: () => void groupStickiesByTheme() },
    ...(onRead && isDashboard
      ? [
          { separator: true } as MenuItem,
          { label: 'Dashboard view', icon: 'views', run: () => onRead(selectedNodes.length === 1 ? selectedNodes[0].id : initialCard) } as MenuItem,
        ]
      : []),
    { separator: true },
    { label: 'Keyboard help', icon: 'keyboard', hotkey: '?', run: () => setKeysHelpOpen(true) },
  ];

  const beginBoardRename = () => {
    if (!canEdit || damaged) return;
    setDraftTitle(boardName);
    setRenamingBoard(true);
    requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  };

  const commitBoardRename = async () => {
    setRenamingBoard(false);
    const trimmed = draftTitle.trim();
    if (!trimmed || trimmed === boardName) return;
    await A.renamePath(path, trimmed);
  };

  const activeCommentScreenPos = (() => {
    if (!activeComment) return null;
    const anchorNode = activeComment.nodeId ? byId.get(activeComment.nodeId) : undefined;
    const wx = anchorNode ? anchorNode.x + anchorNode.width : activeComment.x;
    const wy = anchorNode ? anchorNode.y : activeComment.y;
    return { x: wx * view.k + view.x, y: wy * view.k + view.y };
  })();

  const saveState = useSaveState(path);
  const saveWords = saveState === 'saved' ? 'saved' : saveState === 'saving' ? 'saving…' : 'couldn’t save';
  const boardSummary = board
    ? `${cardCount} ${cardCount === 1 ? 'item' : 'items'}${inkCount ? ` · ${inkCount} ${inkCount === 1 ? 'stroke' : 'strokes'}` : ''}${allComments.filter((c) => !c.resolved).length ? ` · ${allComments.filter((c) => !c.resolved).length} ${allComments.filter((c) => !c.resolved).length === 1 ? 'comment' : 'comments'}` : ''}`
    : '';
  const isPresenting = presenting !== null;

  return (
    <div className={`canvas-view${isPresenting ? ' wb-is-presenting' : ''}`}>
      {/* One slim 48 px board bar: click name to rename, saved status, Present, Save as, and ⋯ menu. */}
      {!isPresenting && (
        <PageHead
          className="wb-head-bar"
          title={
            renamingBoard ? (
              <input
                ref={renameInputRef}
                type="text"
                className="wb-board-title-input"
                aria-label="Board name"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={() => void commitBoardRename()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (isEnterKey(e)) {
                    e.preventDefault();
                    void commitBoardRename();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setRenamingBoard(false);
                  }
                }}
              />
            ) : (
              <button
                type="button"
                className="wb-board-title"
                disabled={!canEdit || !!damaged}
                title={canEdit && !damaged ? 'Click to rename board' : boardName}
                onClick={beginBoardRename}
              >
                {boardName}
              </button>
            )
          }
          lead={
            <span className="wb-head-status" title={boardSummary || undefined}>
              {damaged ? 'damaged · read-only' : saveWords}
            </span>
          }
          actions={
            <div className="wb-head-actions">
              <LivePresenceBadges path={path} />
              <div className="wb-head-tools">
                <button
                  type="button"
                  className="btn small"
                  disabled={!canEdit || !!damaged}
                  title="Drop a ready-made or saved template onto the board"
                  onClick={() => setTemplateDialogOpen(true)}
                >
                  <Icon name="template" size={14} />
                  <span>Templates</span>
                </button>
                <button
                  type="button"
                  className={`btn small${timerOpen ? ' active' : ''}`}
                  aria-pressed={timerOpen}
                  title="Toggle workshop timer"
                  onClick={() => setTimerOpen((o) => !o)}
                >
                  <Icon name="clock" size={14} />
                  <span>Timer</span>
                </button>
                <button
                  type="button"
                  className={`btn small${voting?.active ? ' active' : ''}`}
                  aria-pressed={!!voting?.active}
                  disabled={!canEdit || !!damaged}
                  title={voting?.active ? 'Stop dot voting' : 'Start dot voting'}
                  onClick={() =>
                    dispatch({
                      type: 'voting',
                      action: voting?.active ? 'end' : 'start',
                      limit: voting?.votesPerPerson ?? 3,
                      hidden: true,
                    })
                  }
                >
                  <Icon name="dice" size={14} />
                  <span>Vote</span>
                </button>
                <button
                  type="button"
                  className={`btn small${layersOpen ? ' active' : ''}`}
                  aria-pressed={layersOpen}
                  title="Show or hide board layers (Shift+L)"
                  onClick={() => setLayersOpen((o) => !o)}
                >
                  <Icon name="layers" size={14} />
                  <span>Layers</span>
                </button>
              </div>
              <span className="wb-head-sep" aria-hidden="true" />
              <button
                type="button"
                className="btn small"
                disabled={!board?.nodes.length}
                title="Step through frames full screen"
                onClick={() => startPresent(0)}
              >
                <Icon name="present" size={14} />
                <span>Present</span>
              </button>
              <button
                type="button"
                className="btn small"
                disabled={!board?.nodes.length}
                title="Save as PNG, SVG or PDF"
                onClick={() => setExportDialog({ scope: selected.size ? 'selection' : 'all' })}
              >
                <Icon name="download" size={14} />
                <span>Save as</span>
              </button>
              <button
                type="button"
                className="btn small wb-head-more"
                title="Save as template, AI theme grouping, keyboard help and more"
                aria-label="Board menu"
                onClick={(e) => openMenu(e.currentTarget, headerMenuItems())}
              >
                <Icon name="more" size={15} />
              </button>
            </div>
          }
        />
      )}
      {damaged && (
        <div className="cv-damaged" role="alert">
          <Icon name="warning" size={16} />
          <div className="cv-damaged-words">
            <strong>This board file is damaged, so it opened read-only.</strong>
            <span> Nothing is lost yet. The file is exactly as it was ({damaged.reason}).</span>
          </div>
          <button type="button" className="btn small" onClick={() => setShowBytes((s) => !s)}>
            {showBytes ? 'Hide' : 'Show'} the file as it is
          </button>
          <button type="button" className="btn small pri" disabled={!canEdit} title="Keeps a copy of the damaged file in File recovery, then opens an empty board" onClick={() => void startOver()}>
            Start over from empty
          </button>
        </div>
      )}
      {damaged && showBytes && (
        <pre className="cv-damaged-bytes" aria-label="The file as it is">
          {damaged.text.slice(0, 4000)}
          {damaged.text.length > 4000 ? `\n…${(damaged.text.length - 4000).toLocaleString('en-AU')} more characters` : ''}
        </pre>
      )}
      <div
        ref={surface}
        className={`canvas-surface${dropping ? ' is-dropping' : ''}${lv.detail ? '' : ' is-far'} wb-tool-${tool}`}
        tabIndex={0}
        data-own-zoom
        style={{ backgroundSize: `${gridPx}px ${gridPx}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        onPointerDown={onSurfaceDown}
        onPointerDownCapture={onSurfaceDownCapture}
        onPointerMove={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('canvas-world')) pointer.current = toWorld(e.clientX, e.clientY);
        }}
        onPointerLeave={() => (pointer.current = null)}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (e.key === ' ') {
            space.current = false;
            surface.current?.classList.remove('is-space');
          }
          if (e.key === 'Shift') surface.current?.classList.remove('is-shift');
        }}
        onBlur={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          space.current = false;
          e.currentTarget.classList.remove('is-space', 'is-shift');
        }}
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
        onCopy={(e) => onCopy(e)}
        onCut={(e) => onCopy(e, true)}
        onPaste={(e) => void onPaste(e)}
        onDoubleClick={(e) => {
          if (isPresenting) return;
          if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('canvas-world')) addText(toWorld(e.clientX, e.clientY));
        }}
        onContextMenu={(e) => !isPresenting && contextMenu(e)}
        onDragOver={(e) => {
          const types = e.dataTransfer.types;
          if ((e.target as HTMLElement).closest?.('.cm-editor, input, textarea')) return;
          if (types.includes(TASK_CARD_MIME) || types.includes('application/x-nv-paths') || types.includes('Files') || types.includes(VIEW_ROW_MIME) || types.includes('text/plain')) {
            e.preventDefault();
            if (!dropping && types.includes('Files') && boardProject && projectFolder) setDropping(true);
          }
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget as Node | null) || !surface.current?.contains(e.relatedTarget as Node)) setDropping(false);
        }}
        onDrop={(e) => void onDrop(e)}
      >
        {board && (
          <div
            className={`canvas-world${lv.detail ? '' : ' is-overview'}${switched ? ' is-switching' : ''}`}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, ['--k' as string]: styleZoom(view.k) }}
          >
            <svg className="canvas-edges" width="1" height="1" overflow="visible">
              <defs>
                <marker id={`nv-arrow-${tab.id}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
                </marker>
                <marker id={`wb-dot-${tab.id}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6">
                  <circle cx="5" cy="5" r="3.5" fill="context-stroke" />
                </marker>
              </defs>
              {culled.edges.map((edge) => {
                if (!byId.has(edge.fromNode) || !byId.has(edge.toNode)) return null;
                if (meta?.kind === 'doc' && edge.neuralvault?.auto === 'section') return null;
                const { a, as, b, bs } = edgeEnds(edge, byId);
                const { d, mid } = edgePath(a, as, b, bs, lineOf(edge));
                const color = colorOf(edge.color);
                const auto = edge.neuralvault?.auto;
                const dashed = edgeIsDashed(edge);
                const fe = edgeEndOf(edge, 'from');
                const te = edgeEndOf(edge, 'to');
                const markerStart = fe === 'arrow' ? `url(#nv-arrow-${tab.id})` : fe === 'dot' ? `url(#wb-dot-${tab.id})` : undefined;
                const markerEnd = te === 'arrow' ? `url(#nv-arrow-${tab.id})` : te === 'dot' ? `url(#wb-dot-${tab.id})` : undefined;
                return (
                  <g key={edge.id} className={`canvas-edge${selected.has(edge.id) ? ' selected' : ''}${auto ? ` is-auto auto-${auto}` : ''}`}>
                    <path d={d} className="canvas-edge-hit" onPointerDown={(e) => { e.stopPropagation(); setSelected(new Set([edge.id])); surface.current?.focus({ preventScroll: true }); }} onDoubleClick={(e) => { e.stopPropagation(); if (canEdit) setEdgeEditing(edge.id); }} onContextMenu={(e) => contextMenu(e, undefined, edge)} />
                    <path d={d} className={`canvas-edge-line${dashed ? ' is-dashed' : ''}`} style={color ? { stroke: color } : undefined} markerEnd={markerEnd} markerStart={markerStart} />
                    {edgeEditing === edge.id ? (
                      <foreignObject x={mid.x - 110} y={mid.y - 16} width="220" height="32" className="canvas-edge-label-wrap is-editing">
                        <input
                          className="cv-edge-input"
                          autoFocus
                          defaultValue={edge.label ?? ''}
                          placeholder="Label"
                          onPointerDown={(e) => e.stopPropagation()}
                          onBlur={(e) => {
                            setEdgeEditing(null);
                            const label = e.target.value.trim();
                            if (label !== (edge.label ?? '')) setEdge(edge.id, { label: label || undefined });
                            surface.current?.focus({ preventScroll: true });
                          }}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (isEnterKey(e) || e.key === 'Escape') (e.target as HTMLInputElement).blur();
                          }}
                        />
                      </foreignObject>
                    ) : (
                      edge.label && (
                        <foreignObject x={mid.x - 110} y={mid.y - 14} width="220" height="28" className="canvas-edge-label-wrap">
                          <div className="canvas-edge-label">{edge.label}</div>
                        </foreignObject>
                      )
                    )}
                  </g>
                );
              })}
              {linking && byId.has(linking.from) && (
                <path
                  d={edgePath(
                    shapeAnchor(byId.get(linking.from)!, linking.side, nodeRotation(byId.get(linking.from)!), nodeMeta(byId.get(linking.from)!)?.shape),
                    linking.side,
                    { x: linking.x, y: linking.y },
                    facing(byId.get(linking.from)!, { x: linking.x, y: linking.y }) === linking.side ? linking.side : 'left',
                  ).d}
                  className="canvas-edge-line is-drawing"
                  markerEnd={`url(#nv-arrow-${tab.id})`}
                />
              )}
              {guides.map((g, i) => (
                <line key={i} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} className="cv-guide" />
              ))}
            </svg>
            {[...culled.groups, ...culled.cards].map((node) => (
              <Card
                key={node.id}
                node={node}
                selected={!isPresenting && selected.has(node.id)}
                handles={!isPresenting && single?.id === node.id}
                editing={!isPresenting && editing && editing.id === node.id ? editing.kind : null}
                labelEditing={!isPresenting && labelEditing === node.id}
                match={current?.id === node.id ? 2 : matchIds.has(node.id) ? 1 : 0}
                detail={lv.detail || isPresenting}
                labelFit={labelFits.get(node.id)}
                board={path}
                api={api}
                bound={boundData}
                voting={voting}
                voter={currentAuthor}
              />
            ))}
            <InkLayer nodes={culled.ink} selected={selected} colourOf={inkColourOf} on={inkOn} live={livePath} drawing={inking} />
            {!isPresenting && (
              <CommentsPinsLayer
                comments={culled.comments}
                byId={byId}
                activeId={activeCommentId}
                showResolved={showResolvedComments}
                onSelect={setActiveCommentId}
              />
            )}
            {draftBox && (
              <div
                className={`wb-draft-box is-${draftBox.kind}`}
                style={{ left: draftBox.x, top: draftBox.y, width: draftBox.width, height: draftBox.height }}
              />
            )}
            {!isPresenting && selBox && (selectedNodes.length > 1 || (single && isInk(single))) && canEdit && (
              <div className="cv-selection-box" style={{ left: selBox.x, top: selBox.y, width: selBox.width, height: selBox.height }}>
                {HANDLES.map((h) => (
                  <div key={h} className={`cv-handle h-${h}`} onPointerDown={(e) => startResize(e, null, h)} />
                ))}
              </div>
            )}
            {marquee && <div className="canvas-marquee" style={{ left: Math.min(marquee.x0, marquee.x1), top: Math.min(marquee.y0, marquee.y1), width: Math.abs(marquee.x1 - marquee.x0), height: Math.abs(marquee.y1 - marquee.y0) }} />}
          </div>
        )}

        {/* Ink in hand: the board takes the pointer for drawing; Space or the middle button still move it. */}
        {inking && !isPresenting && (
          <div
            className={`cv-ink-capture is-${tool}`}
            onPointerDown={startInk}
            onPointerMove={(e) => tool === 'eraser' && e.buttons === 0 && placeRing(e)}
            onPointerLeave={() => eraserRing.current && (eraserRing.current.hidden = true)}
            onContextMenu={(e) => {
              e.preventDefault();
              setTool('select');
            }}
          />
        )}
        {inking && tool === 'eraser' && !isPresenting && <div ref={eraserRing} className="cv-eraser-ring" hidden />}

        {!isPresenting && toolbarAt && canEdit && !editing && !labelEditing && (
          <WhiteboardSelectionBar
            nodes={selectedNodes}
            pos={toolbarAt}
            surfaceWidth={size.width}
            canEdit={canEdit}
            onOp={dispatch}
            onEdit={startEdit}
            onOpen={(n) => openCard(n, false)}
            onFitContent={fitToContent}
            onGroup={() => addGroup()}
            onArrange={(anchorEl) => openMenu(anchorEl, arrangeItems(selectedNodes.length))}
            onComment={(n) => void addCommentAt({ nodeId: n.id, x: n.x + n.width, y: n.y })}
            onPresentFrame={(frame) => {
              const idx = framesList.findIndex((f) => f.id === frame.id);
              startPresent(idx >= 0 ? idx : 0);
            }}
            onExportFrame={(frame) => setExportDialog({ scope: 'frame', frameId: frame.id })}
            onConvertStickies={(kind) => void convertStickies(kind)}
            onSortStickies={sortStickies}
            onGroupStickiesByTheme={() => void groupStickiesByTheme()}
            groupingThemes={groupingThemes}
            hasCopiedStyle={!!copiedStyle}
            onCopyStyle={copyStyle}
            onPasteStyle={pasteStyle}
            onZoomTo={() => fitTo(selectedNodes, true, 2)}
            onDelete={removeSelected}
            canEditCard={(n) => !locked(n) && (n.type === 'text' || editableWords(n) !== null || (n.type === 'file' && isNotePath(n.file) && !n.neuralvault))}
            canOpenCard={(n) => n.type === 'file' || n.type === 'link' || n.neuralvault?.part === 'project' || n.neuralvault?.part === 'portfolio-project'}
            canFitCard={(n) => (n.type === 'text' && !isShape(n) && !isTable(n) && !isFreeText(n)) || (n.type === 'file' && isNotePath(n.file))}
          />
        )}

        {!isPresenting && oneEdge && oneEdgeMid && canEdit && !edgeEditing && (
          <EdgeSelectionBar
            edge={oneEdge}
            pos={{ x: oneEdgeMid.x * view.k + view.x, y: oneEdgeMid.y * view.k + view.y }}
            surfaceWidth={size.width}
            onEditLabel={() => setEdgeEditing(oneEdge.id)}
            onOp={dispatch}
            onDelete={removeSelected}
          />
        )}

        {!isPresenting && activeComment && activeCommentScreenPos && (
          <CommentThreadPopover
            comment={activeComment}
            screenPos={activeCommentScreenPos}
            surfaceSize={size}
            author={currentAuthor}
            people={mentionPeople}
            canEdit={canEdit}
            makeId={newId}
            onOp={dispatch}
            onClose={() => setActiveCommentId(null)}
          />
        )}

        {!isPresenting && layersOpen && board && (
          <LayersPanel
            nodes={board.nodes}
            selected={selected}
            canEdit={canEdit && !damaged}
            onSelect={(id, additive) => {
              setSelected((prev) => {
                if (!additive) return new Set([id]);
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              });
            }}
            onFocusNode={(node) => fitTo([node], true, 1.5)}
            onOp={dispatch}
            onClose={() => setLayersOpen(false)}
          />
        )}

        {!isPresenting && (voting?.active || timerOpen) && (
          <div className="wb-top-widgets">
            {voting?.active && <VotingBar voting={voting} voter={currentAuthor} canEdit={canEdit} onOp={dispatch} />}
            {timerOpen && <WorkshopTimer onClose={() => setTimerOpen(false)} />}
          </div>
        )}

        {!isPresenting && meta?.kind === 'project' && (
          <div className="cv-board-bar" onPointerDown={(e) => e.stopPropagation()}>
            <span className="cv-live" title="Cards drawn from the project follow its file: change them here or on its page" />
            <button type="button" className="cv-board-name" onClick={() => A.openPath(meta.project, { where: 'current', mode: 'page' })} title="Open the project’s page">
              {projectView?.project.name ?? A.titleOf(meta.project)}
            </button>
            <span className="cv-board-hint">{projectFolder ? 'Kept in step with the project · drop files here to copy them into its folder' : 'Kept in step with the project'}</span>
          </div>
        )}
        {!isPresenting && meta?.kind === 'doc' && (
          <div className="cv-board-bar" onPointerDown={(e) => e.stopPropagation()}>
            <Icon name="doc" size={14} className="cv-title-doc" />
            <button type="button" className="cv-board-name" onClick={() => A.openPath(meta.doc, { where: 'current' })} title="Open the doc">
              {A.titleOf(meta.doc)}
            </button>
            <span className="cv-board-hint">A card for each section · double-click one to open the doc there</span>
            {canEdit && (
              <button type="button" className="cv-board-action" title="Update canvas from doc: sections added, renamed or taken out; your own cards stay where they are" onClick={() => void updateDocCanvas(meta.doc)}>
                <Icon name="refresh" size={13} />
                Update from doc
              </button>
            )}
          </div>
        )}
        {!isPresenting && meta?.kind === 'portfolio' && (
          <div className="cv-board-bar" onPointerDown={(e) => e.stopPropagation()}>
            <span className="cv-board-title">Portfolio</span>
            <div className="cv-switch" role="tablist">
              {(['status', 'health'] as PortfolioGroupBy[]).map((by) => (
                <button key={by} type="button" role="tab" aria-selected={groupBy === by} className={groupBy === by ? 'on' : ''} disabled={!canEdit} onClick={() => regroup(by)}>
                  By {by}
                </button>
              ))}
            </div>
            <span className="cv-board-hint">Drag a project to another column to change its {groupBy}</span>
          </div>
        )}

        {!isPresenting && search && (
          <div className="cv-search" onPointerDown={(e) => e.stopPropagation()}>
            <Icon name="search" size={14} />
            <input
              autoFocus
              value={search.query}
              placeholder="Find on this whiteboard"
              onChange={(e) => setSearch({ query: e.target.value, at: 0 })}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (isEnterKey(e)) setSearch((s) => s && { ...s, at: s.at + (e.shiftKey ? -1 : 1) });
                else if (e.key === 'Escape') {
                  setSearch(null);
                  surface.current?.focus({ preventScroll: true });
                }
              }}
            />
            <span className="cv-search-count">{query ? (matches.length ? `${matches.indexOf(current!) + 1} of ${matches.length}` : 'None') : ''}</span>
            <button type="button" title="Previous (Shift+Enter)" disabled={!matches.length} onClick={() => setSearch((s) => s && { ...s, at: s.at - 1 })}>
              <Icon name="chevronDown" size={14} className="flip" />
            </button>
            <button type="button" title="Next (Enter)" disabled={!matches.length} onClick={() => setSearch((s) => s && { ...s, at: s.at + 1 })}>
              <Icon name="chevronDown" size={14} />
            </button>
            <button type="button" title="Close (Esc)" onClick={() => setSearch(null)}>
              <Icon name="close" size={14} />
            </button>
          </div>
        )}

        {!isPresenting && board && !board.nodes.length && !damaged && (
          <div className="canvas-empty">
            <div className="cv-empty-card wb-empty-card" onPointerDown={(e) => e.stopPropagation()}>
              <Icon name="canvas" size={26} />
              <p className="cv-empty-title">An empty whiteboard</p>
              <p className="hint">Double-click anywhere to add a card, paste a list to make stickies, or start from a template.</p>
              {canEdit && (
                <>
                  <div className="wb-empty-actions">
                    <button type="button" className="btn small pri" onClick={() => setTemplateDialogOpen(true)}>
                      Choose a template…
                    </button>
                    <button type="button" className="btn small" onClick={() => addText(centre(), stickyColour)}>
                      Add a sticky
                    </button>
                    <button type="button" className="btn small" onClick={() => addShape('rounded', centre())}>
                      Add a shape
                    </button>
                    <button type="button" className="btn small" onClick={() => setTool('pen')}>
                      Draw with pen
                    </button>
                  </div>
                  <p className="wb-empty-keys">Press S for sticky, R for shape, P for pen, or ? for all shortcuts.</p>
                </>
              )}
            </div>
          </div>
        )}

        {dropping && (
          <div className="cv-drop">
            <div className="cv-drop-card">
              <Icon name="folderPlus" size={22} />
              <span>Drop to copy into {projectView?.project.name ?? 'the project'}’s folder</span>
              <span className="cv-faint">The originals stay where they are.</span>
            </div>
          </div>
        )}

        {!isPresenting && hint && hasCards && !inking && (
          <div className="cv-nav-hint" role="note" onPointerDown={(e) => e.stopPropagation()}>
            <span className="cv-nav-words">
              <span>
                <b>Drag</b> or hold <b>Space</b> to move around
              </span>
              <span className="cv-nav-dot" />
              <span>
                <b>Ctrl+scroll</b> or <b>pinch</b> to zoom
              </span>
              <span className="cv-nav-dot" />
              <span>
                <b>Shift+drag</b> to select
              </span>
            </span>
            <button type="button" title="Got it" onClick={closeHint}>
              <Icon name="close" size={13} />
            </button>
          </div>
        )}

        {!isPresenting && (
          <BottomToolbar
            tool={tool}
            activeShape={activeShape}
            stickyColour={stickyColour}
            shapeFlyoutOpen={shapeFlyoutOpen}
            canEdit={canEdit}
            damaged={!!damaged}
            canUndo={history.current.undo.length > 0}
            canRedo={history.current.redo.length > 0}
            penColour={penColour}
            hlColour={hlColour}
            penSize={penSize}
            hlSize={hlSize}
            inkColour={inkColour}
            onTool={setTool}
            onToggleShapeFlyout={(open) => setShapeFlyoutOpen((prev) => (open === undefined ? !prev : open))}
            onPickShape={(s) => {
              setActiveShape(s);
              setTool('shape');
            }}
            onPickStickyColour={setStickyColour}
            onAddStickyQuick={(c) => {
              addText(free(220, 170), c);
              setTool('select');
            }}
            onPenColour={setPenColour}
            onHlColour={setHlColour}
            onPenSize={setPenSize}
            onHlSize={setHlSize}
            onUndo={undo}
            onRedo={redo}
            moreItems={moreMenuItems}
          />
        )}

        {isPresenting && (
          <PresentOverlay
            frames={framesList}
            index={presenting}
            boardTitle={boardName}
            onIndex={(idx) => {
              setPresenting(idx);
              const target = framesList[idx];
              if (target) fitTo([target], true, 4);
            }}
            onExit={() => {
              setPresenting(null);
              surface.current?.focus({ preventScroll: true });
            }}
          />
        )}

        {/* Panned off into empty space: one click brings every card back into view. */}
        {!isPresenting && board && driftedAway(board.nodes, view, size) && (
          <button type="button" className="cv-back-to-content" onPointerDown={(e) => e.stopPropagation()} onClick={() => fitTo(board.nodes, true)}>
            <Icon name="fit" size={14} />
            <span>Back to content</span>
          </button>
        )}

        {!isPresenting && (
          <div className="cv-zoom wb-zoom-panel" onPointerDown={(e) => e.stopPropagation()}>
            {minimapOn && roomForMap && board && board.nodes.length > 0 && (
              <div className="wb-minimap-slot">
                <Minimap nodes={board.nodes} view={view} surface={size} colorOf={colorOf} onMove={(c) => setView((v) => ({ ...v, x: size.width / 2 - c.x * v.k, y: size.height / 2 - c.y * v.k }))} />
              </div>
            )}
            <div className="cv-zoom-row">
              <button type="button" title="Find on the whiteboard (Ctrl+F)" aria-label="Find on whiteboard" onClick={() => setSearch((s) => (s ? null : { query: '', at: 0 }))}>
                <Icon name="search" size={15} />
              </button>
              {roomForMap && (
                <button
                  type="button"
                  title={minimapOn ? 'Fold minimap' : 'Show minimap'}
                  aria-label={minimapOn ? 'Fold minimap' : 'Show minimap'}
                  aria-expanded={minimapOn}
                  className={minimapOn ? 'active' : ''}
                  onClick={() => setMinimapOn((s) => (store('nv.canvas.minimap', !s), !s))}
                >
                  <Icon name="localGraph" size={15} />
                </button>
              )}
              <span className="canvas-toolbar-sep" />
              <button type="button" title="Zoom out (−)" onClick={() => zoomAt(1 / 1.25, undefined, undefined, true)}>
                <Icon name="zoomOut" size={15} />
              </button>
              <button
                type="button"
                className="canvas-zoom"
                title={`Zoom · ${NAV_WORDS}`}
                onClick={(e) =>
                  openMenu(e.currentTarget, [
                    { label: 'Show everything', hotkey: 'Shift+1', run: () => board && fitTo(board.nodes, true) },
                    { label: 'Zoom to the selection', hotkey: 'Shift+2', disabled: !selectedNodes.length, run: () => fitTo(selectedNodes, true, 2) },
                    { separator: true },
                    { label: '50%', run: () => zoomTo(0.5) },
                    { label: '100%', hotkey: 'Shift+0', run: () => zoomTo(1) },
                    { label: '200%', run: () => zoomTo(2) },
                    { separator: true },
                    { label: 'Snap to the grid and other cards', checked: snapOn, run: () => setSnapOn((s) => (store('nv.canvas.snap', !s), !s)) },
                  ])
                }
              >
                {Math.round(view.k * 100)}%
              </button>
              <button type="button" title="Zoom in (+)" onClick={() => zoomAt(1.25, undefined, undefined, true)}>
                <Icon name="zoomIn" size={15} />
              </button>
              <button type="button" title="Show everything (Shift+1)" onClick={() => board && fitTo(board.nodes, true)}>
                <Icon name="fit" size={15} />
              </button>
            </div>
          </div>
        )}
      </div>

      {templateDialogOpen && (
        <TemplateDialog
          mode="insert"
          hasExistingContent={!!board?.nodes.length}
          onClose={() => setTemplateDialogOpen(false)}
          onSelect={({ template, replace }) => {
            setTemplateDialogOpen(false);
            if (!template) return;
            const built = template.build(newId);
            dispatch({
              type: 'apply-template',
              nodes: built.nodes,
              edges: built.edges,
              replace,
              templateId: template.id,
            });
            requestAnimationFrame(() => {
              if (boardRef.current) fitTo(boardRef.current.nodes, true);
            });
          }}
        />
      )}

      {exportDialog && board && (
        <ExportDialog
          board={board}
          boardName={boardName}
          selectedIds={selected}
          initialScope={exportDialog.scope}
          initialFrameId={exportDialog.frameId}
          onClose={() => setExportDialog(null)}
        />
      )}

      {keysHelpOpen && <KeyboardHelpDialog onClose={() => setKeysHelpOpen(false)} />}

      {closer}
    </div>
  );
}
