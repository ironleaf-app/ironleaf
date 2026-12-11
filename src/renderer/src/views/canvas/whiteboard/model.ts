// SPDX-License-Identifier: AGPL-3.0-or-later
// Whiteboard data model stored inside standard JSON Canvas (.canvas) files under the `ironleaf` key.
// Standard JSON Canvas readers see plain text/file/link/group nodes and edges; unknown fields on the
// board, nodes, edges, and `ironleaf` records are preserved untouched when saving.

import type { CanvasBoard, CanvasEdge, CanvasNode } from '../../../../../shared/project-canvas';
import type { LineStyle, Rect } from '../geometry';

export type ShapeKind =
  | 'rectangle'
  | 'rounded'
  | 'circle'
  | 'diamond'
  | 'triangle'
  | 'pill'
  | 'hexagon'
  | 'parallelogram'
  | 'cylinder'
  | 'speech-bubble'
  | 'star'
  | 'arrow';

export type TextSize = 's' | 'm' | 'l' | 'xl';
export type TextAlign = 'left' | 'centre' | 'right';
export type EdgeEnd = 'none' | 'arrow' | 'dot';
export type FillMode = 'soft' | 'solid' | 'none';
export type StrokeStyle = 'solid' | 'dashed';

export interface TableData {
  headers: boolean;
  rows: string[][];
}

export interface FrameData {
  order?: number;
  tint?: string;
}

export interface IronleafNodeMeta {
  kind?: 'shape' | 'freetext' | 'table' | 'frame';
  shape?: ShapeKind;
  /** Fill colour key ('1'..'6' or 'surface' or 'none'). */
  fill?: string;
  fillMode?: FillMode;
  /** Outline colour key ('1'..'6', 'default', or 'none'). */
  stroke?: string;
  strokeStyle?: StrokeStyle;
  textSize?: TextSize;
  textAlign?: TextAlign;
  bold?: boolean;
  /** Clockwise rotation in degrees. */
  rotation?: number;
  table?: TableData;
  frame?: FrameData;
  [extra: string]: unknown;
}

export interface IronleafEdgeMeta {
  line?: LineStyle;
  dashed?: boolean;
  fromEnd?: EdgeEnd;
  toEnd?: EdgeEnd;
  [extra: string]: unknown;
}

export interface CommentReply {
  id: string;
  author: string;
  createdAt: string;
  text: string;
}

export interface BoardComment {
  id: string;
  /** When pinned to a card, shape, table, or frame, follows that node when it moves. */
  nodeId?: string;
  /** World coordinates (when pinned to a spot on the board, or offset fallback). */
  x: number;
  y: number;
  author: string;
  createdAt: string;
  text: string;
  replies: CommentReply[];
  resolved?: boolean;
  resolvedAt?: string;
  [extra: string]: unknown;
}

export interface VotingState {
  active: boolean;
  votesPerPerson: number;
  hidden: boolean;
  /** Map of nodeId -> { voterName -> voteCount }. */
  votes: Record<string, Record<string, number>>;
  [extra: string]: unknown;
}

export interface IronleafBoardMeta {
  voting?: VotingState;
  comments?: BoardComment[];
  template?: string;
  [extra: string]: unknown;
}

export const BOARD_PRESETS = ['1', '2', '3', '4', '5', '6'] as const;
export const PRESET_LABELS: Record<string, string> = {
  '1': 'Red',
  '2': 'Orange',
  '3': 'Yellow',
  '4': 'Green',
  '5': 'Cyan',
  '6': 'Purple',
};

export const TEXT_SIZE_LABELS: Record<TextSize, string> = {
  s: 'Small',
  m: 'Medium',
  l: 'Large',
  xl: 'Extra large',
};

/** Safe read of a node's `ironleaf` metadata. */
export function nodeMeta(node: CanvasNode | null | undefined): IronleafNodeMeta | null {
  if (!node) return null;
  const raw = node.ironleaf;
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as IronleafNodeMeta) : null;
}

/** Safe read of an edge's `ironleaf` metadata. */
export function edgeMeta(edge: CanvasEdge | null | undefined): IronleafEdgeMeta | null {
  if (!edge) return null;
  const raw = edge.ironleaf;
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as IronleafEdgeMeta) : null;
}

/** Safe read of a board's `ironleaf` metadata. */
export function boardMeta(board: CanvasBoard | null | undefined): IronleafBoardMeta {
  if (!board) return {};
  const raw = board.ironleaf;
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as IronleafBoardMeta) : {};
}

export const isShape = (n: CanvasNode | null | undefined): boolean => nodeMeta(n)?.kind === 'shape';
export const isFreeText = (n: CanvasNode | null | undefined): boolean => nodeMeta(n)?.kind === 'freetext';
export const isTable = (n: CanvasNode | null | undefined): boolean => nodeMeta(n)?.kind === 'table' && Array.isArray(nodeMeta(n)?.table?.rows);
export const isFrame = (n: CanvasNode | null | undefined): boolean => !!n && n.type === 'group' && nodeMeta(n)?.kind === 'frame';
export const isSticky = (n: CanvasNode | null | undefined): boolean => !!n && n.nvSticky === true && !isShape(n) && !isFreeText(n) && !isTable(n);

/** True only when a .canvas file is an actual dashboard (in Dashboards/ or carrying dashboard metadata). */
export function isDashboardBoard(path: string, board: CanvasBoard | null | undefined): boolean {
  if (/^Dashboards\//i.test(path)) return true;
  if (!board) return false;
  if (typeof board.dashboardLayout === 'string' && board.dashboardLayout.length > 0) return true;
  if ((board as { dashboardV2?: unknown }).dashboardV2 && typeof (board as { dashboardV2?: unknown }).dashboardV2 === 'object') return true;
  return board.nodes.some(
    (n) =>
      (n.dashboardSource && typeof n.dashboardSource === 'object') ||
      (typeof n.dashboardPanel === 'string' && n.dashboardPanel.length > 0) ||
      (typeof n.dashboardGroup === 'string' && n.dashboardGroup.length > 0),
  );
}

/** Estimates a table's tight height from its rows and column width so there is no empty band below the rows. */
export function estimateTableHeight(rows: string[][], width: number): number {
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const colW = Math.max(80, width / cols);
  const charsPerLine = Math.max(10, Math.floor((colW - 18) / 7.2));
  let total = 2;
  for (const row of rows) {
    let lines = 1;
    for (let c = 0; c < cols; c++) {
      const cell = row[c] ?? '';
      const cellLines = cell
        .split(/\r?\n/)
        .reduce((acc, seg) => acc + Math.max(1, Math.ceil(seg.length / charsPerLine)), 0);
      if (cellLines > lines) lines = cellLines;
    }
    total += lines === 1 ? 34 : 14 + lines * 18;
  }
  return Math.max(36, total);
}

export function nodeRotation(n: CanvasNode | null | undefined): number {
  const deg = nodeMeta(n)?.rotation;
  return typeof deg === 'number' && Number.isFinite(deg) ? ((deg % 360) + 360) % 360 : 0;
}

export function edgeLineStyle(e: CanvasEdge): LineStyle {
  const m = edgeMeta(e)?.line ?? e.nvLine;
  return m === 'straight' || m === 'elbow' ? m : 'curved';
}

export function edgeIsDashed(e: CanvasEdge): boolean {
  const m = edgeMeta(e);
  if (typeof m?.dashed === 'boolean') return m.dashed;
  return e.nvDash === true;
}

export function edgeEndOf(e: CanvasEdge, which: 'from' | 'to'): EdgeEnd {
  const m = edgeMeta(e);
  if (which === 'from') {
    if (m?.fromEnd === 'dot' || m?.fromEnd === 'arrow' || m?.fromEnd === 'none') return m.fromEnd;
    return e.fromEnd === 'arrow' ? 'arrow' : 'none';
  }
  if (m?.toEnd === 'dot' || m?.toEnd === 'arrow' || m?.toEnd === 'none') return m.toEnd;
  return e.toEnd === 'none' ? 'none' : 'arrow';
}

/** Formats a table's rows as a clean Markdown table so external JSON Canvas apps can read it. */
export function tableToMarkdown(rows: string[][], headers = true): string {
  if (!rows.length) return '';
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const clean = (cell: string) => cell.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
  const rowLine = (r: string[]) => `| ${Array.from({ length: cols }, (_, i) => clean(r[i] ?? '')).join(' | ')} |`;
  const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
  if (headers) {
    return [rowLine(rows[0]), sep, ...rows.slice(1).map(rowLine)].join('\n');
  }
  const blankHead = `| ${Array.from({ length: cols }, () => ' ').join(' | ')} |`;
  return [blankHead, sep, ...rows.map(rowLine)].join('\n');
}

export function createShapeNode(
  id: string,
  shape: ShapeKind,
  rect: Rect,
  opts: {
    text?: string;
    fill?: string;
    fillMode?: FillMode;
    stroke?: string;
    strokeStyle?: StrokeStyle;
    textSize?: TextSize;
    textAlign?: TextAlign;
    rotation?: number;
  } = {},
): CanvasNode {
  const ironleaf: IronleafNodeMeta = {
    kind: 'shape',
    shape,
    fill: opts.fill ?? 'surface',
    fillMode: opts.fillMode ?? 'soft',
    stroke: opts.stroke ?? 'default',
    strokeStyle: opts.strokeStyle ?? 'solid',
    textSize: opts.textSize ?? 'm',
    textAlign: opts.textAlign ?? 'centre',
    ...(opts.rotation ? { rotation: opts.rotation } : {}),
  };
  const color = opts.fill && BOARD_PRESETS.includes(opts.fill as (typeof BOARD_PRESETS)[number]) ? opts.fill : undefined;
  return {
    id,
    type: 'text',
    text: opts.text ?? '',
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
    ...(color ? { color } : {}),
    ironleaf,
  };
}

export function createFreeTextNode(
  id: string,
  at: { x: number; y: number },
  opts: { text?: string; width?: number; height?: number; color?: string; textSize?: TextSize; textAlign?: TextAlign; bold?: boolean } = {},
): CanvasNode {
  const width = opts.width ?? 240;
  const height = opts.height ?? 52;
  return {
    id,
    type: 'text',
    text: opts.text ?? '',
    x: Math.round(at.x),
    y: Math.round(at.y),
    width,
    height,
    ...(opts.color ? { color: opts.color } : {}),
    ironleaf: {
      kind: 'freetext',
      textSize: opts.textSize ?? 'l',
      textAlign: opts.textAlign ?? 'left',
      ...(opts.bold ? { bold: true } : {}),
    },
  };
}

export function createTableNode(
  id: string,
  at: { x: number; y: number },
  rows: string[][] = [
    ['Item', 'Owner', 'Status'],
    ['', '', ''],
    ['', '', ''],
  ],
  opts: { headers?: boolean; width?: number; height?: number; color?: string } = {},
): CanvasNode {
  const headers = opts.headers ?? true;
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const width = opts.width ?? Math.max(360, cols * 150);
  const height = opts.height ?? estimateTableHeight(rows, width);
  return {
    id,
    type: 'text',
    text: tableToMarkdown(rows, headers),
    x: Math.round(at.x),
    y: Math.round(at.y),
    width,
    height,
    ...(opts.color ? { color: opts.color } : {}),
    ironleaf: {
      kind: 'table',
      table: { headers, rows: rows.map((r) => [...r]) },
    },
  };
}

export function createFrameNode(
  id: string,
  label: string,
  rect: Rect,
  opts: { order?: number; color?: string; tint?: string } = {},
): CanvasNode {
  return {
    id,
    type: 'group',
    label,
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
    ...(opts.color ? { color: opts.color } : {}),
    ironleaf: {
      kind: 'frame',
      frame: {
        ...(typeof opts.order === 'number' ? { order: opts.order } : {}),
        ...(opts.tint ? { tint: opts.tint } : {}),
      },
    },
  };
}

/** Nodes whose centre sits inside a frame or group (excluding the frame itself). */
export function nodesInsideFrame(nodes: CanvasNode[], frame: Rect & { id?: string }): CanvasNode[] {
  return nodes.filter((n) => {
    if (frame.id && n.id === frame.id) return false;
    const cx = n.x + n.width / 2;
    const cy = n.y + n.height / 2;
    return cx >= frame.x && cx <= frame.x + frame.width && cy >= frame.y && cy <= frame.y + frame.height;
  });
}

/** Expands a set of selected node IDs to include every unlocked node sitting inside any selected frame/group. */
export function expandWithFrameChildren(nodes: CanvasNode[], selectedIds: Iterable<string>, includeLocked = false): Set<string> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out = new Set<string>();
  for (const id of selectedIds) {
    const n = byId.get(id);
    if (!n) continue;
    if (!includeLocked && n.nvLocked === true) continue;
    out.add(id);
  }
  for (const id of [...out]) {
    const g = byId.get(id);
    if (g?.type === 'group') {
      for (const child of nodesInsideFrame(nodes, g)) {
        if (includeLocked || child.nvLocked !== true) out.add(child.id);
      }
    }
  }
  return out;
}

/** Spot comments whose coordinates fall inside a frame. */
export function commentsInsideFrame(comments: BoardComment[], frame: Rect): BoardComment[] {
  return comments.filter((c) => !c.nodeId && c.x >= frame.x && c.x <= frame.x + frame.width && c.y >= frame.y && c.y <= frame.y + frame.height);
}

/** Ordered list of frames for Present mode (falls back to plain groups if no explicit frames exist). */
export function framesInOrder(board: CanvasBoard): CanvasNode[] {
  const frames = board.nodes.filter(isFrame);
  const list = frames.length ? frames : board.nodes.filter((n) => n.type === 'group');
  return list.toSorted((a, b) => {
    const oa = nodeMeta(a)?.frame?.order;
    const ob = nodeMeta(b)?.frame?.order;
    if (typeof oa === 'number' && typeof ob === 'number' && oa !== ob) return oa - ob;
    if (typeof oa === 'number') return -1;
    if (typeof ob === 'number') return 1;
    const rowDiff = Math.round(a.y / 120) - Math.round(b.y / 120);
    return rowDiff !== 0 ? rowDiff : a.x - b.x;
  });
}

/**
 * Detects whether pasted text is a multi-line list that should become one sticky per line.
 * Returns cleaned line texts when 2+ list items are found, otherwise null.
 */
export function parsePastedList(raw: string): string[] | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('```')) return null;
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2 || lines.length > 80) return null;
  // Don't split Markdown tables into stickies.
  if (lines.every((l) => l.startsWith('|') && l.endsWith('|'))) return null;
  const listMarker = /^(?:[-*+•‣◦]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/;
  const hasMarkers = lines.filter((l) => listMarker.test(l)).length >= Math.ceil(lines.length / 2);
  const allShort = lines.every((l) => l.length <= 220);
  if (!hasMarkers && !allShort) return null;
  return lines.map((l) => l.replace(listMarker, '').trim()).filter(Boolean);
}

/** Turns a list of lines into a clean grid of sticky notes centred around `at`. */
export function pastedStickies(
  lines: string[],
  at: { x: number; y: number },
  makeId: () => string,
  color = '3',
  snap?: (v: number) => number,
): CanvasNode[] {
  const w = 220;
  const h = 150;
  const gap = 20;
  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(lines.length))));
  const rows = Math.ceil(lines.length / cols);
  const totalW = cols * w + (cols - 1) * gap;
  const totalH = rows * h + (rows - 1) * gap;
  const startX = at.x - totalW / 2;
  const startY = at.y - totalH / 2;
  const pos = (v: number) => (snap ? snap(v) : Math.round(v));
  return lines.map((text, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      id: makeId(),
      type: 'text',
      text,
      x: pos(startX + col * (w + gap)),
      y: pos(startY + row * (h + gap)),
      width: w,
      height: h,
      color,
      nvSticky: true,
    };
  });
}

/** Total votes on a node (optionally restricted to one voter). */
export function votesForNode(voting: VotingState | undefined, nodeId: string, voter?: string): number {
  const entry = voting?.votes?.[nodeId];
  if (!entry) return 0;
  if (voter) return entry[voter] ?? 0;
  return Object.values(entry).reduce((sum, n) => sum + (typeof n === 'number' && n > 0 ? n : 0), 0);
}

/** Total votes cast across the board by one voter. */
export function votesUsedBy(voting: VotingState | undefined, voter: string): number {
  if (!voting?.votes) return 0;
  let total = 0;
  for (const entry of Object.values(voting.votes)) {
    const c = entry?.[voter];
    if (typeof c === 'number' && c > 0) total += c;
  }
  return total;
}

/** Extracts `@name` mentions from comment text. */
export function extractMentions(text: string): string[] {
  const matches = text.match(/@([A-Za-z0-9][A-Za-z0-9._-]{0,39})/g) ?? [];
  return [...new Set(matches.map((m) => m.slice(1)))];
}
