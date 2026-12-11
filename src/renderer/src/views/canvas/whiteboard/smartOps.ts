// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure whiteboard workflow helpers: copy/paste style, Tab next sticky, Arrow next flowchart box,
// mind-map child/sibling branching, and AI-assisted sticky theme clustering (only on user press).

import type { CanvasBoard, CanvasEdge, CanvasNode } from '../../../../../shared/project-canvas';
import { bounds, GRID, intersects, type Side } from '../geometry';
import {
  boardMeta,
  createFrameNode,
  createShapeNode,
  isFreeText,
  isShape,
  nodeMeta,
  type FillMode,
  type StrokeStyle,
  type TextAlign,
  type TextSize,
} from './model';
import type { BoardOp, NodePatch } from './ops';

export interface CopiedStyle {
  color?: string;
  fill?: string;
  fillMode?: FillMode;
  stroke?: string;
  strokeStyle?: StrokeStyle;
  textSize?: TextSize;
  textAlign?: TextAlign;
  bold?: boolean;
}

/** Extracts visual styling from a selected node so it can be pasted onto other items. */
export function extractNodeStyle(node: CanvasNode): CopiedStyle {
  const m = nodeMeta(node);
  return {
    color: node.color,
    fill: m?.fill,
    fillMode: m?.fillMode,
    stroke: m?.stroke,
    strokeStyle: m?.strokeStyle,
    textSize: m?.textSize,
    textAlign: m?.textAlign,
    bold: m?.bold,
  };
}

/** Builds a BoardOp that applies a copied style to every unlocked target node. */
export function pasteNodeStyleOp(targets: CanvasNode[], style: CopiedStyle): BoardOp | null {
  const unlocked = targets.filter((n) => n.nvLocked !== true);
  if (!unlocked.length) return null;
  const patches: NodePatch[] = unlocked.map((n) => {
    if (isShape(n)) {
      const fill = style.fill ?? style.color ?? 'surface';
      const stroke = style.stroke ?? style.color ?? 'default';
      return {
        id: n.id,
        patch: { color: style.color ?? (style.fill && /^[1-6]$/.test(style.fill) ? style.fill : undefined) },
        ironleaf: {
          fill,
          ...(style.fillMode ? { fillMode: style.fillMode } : {}),
          stroke,
          ...(style.strokeStyle ? { strokeStyle: style.strokeStyle } : {}),
          ...(style.textSize ? { textSize: style.textSize } : {}),
          ...(style.textAlign ? { textAlign: style.textAlign } : {}),
        },
      };
    }
    if (isFreeText(n)) {
      return {
        id: n.id,
        patch: { color: style.color },
        ironleaf: {
          ...(style.textSize ? { textSize: style.textSize } : {}),
          ...(style.textAlign ? { textAlign: style.textAlign } : {}),
          ...(typeof style.bold === 'boolean' ? { bold: style.bold } : {}),
        },
      };
    }
    return {
      id: n.id,
      patch: { color: style.color ?? (style.fill && /^[1-6]$/.test(style.fill) ? style.fill : undefined) },
    };
  });
  return { type: 'update-nodes', patches };
}

function findFreeSpot(
  start: { x: number; y: number; width: number; height: number },
  others: CanvasNode[],
  stepX: number,
  stepY: number,
): { x: number; y: number } {
  const solid = others.filter((n) => n.type !== 'group' && (n.type as string) !== 'nv-ink');
  let x = Math.round(start.x);
  let y = Math.round(start.y);
  for (let tries = 0; tries < 20; tries++) {
    const candidate = { x, y, width: start.width, height: start.height };
    if (!solid.some((o) => intersects(o, candidate))) return { x, y };
    x += stepX;
    y += stepY;
  }
  return { x, y };
}

/** Creates the next sticky beside `from` (Tab right, Shift+Tab left, Ctrl+Enter below). */
export function nextStickyNode(
  from: CanvasNode,
  allNodes: CanvasNode[],
  makeId: () => string,
  dir: 'right' | 'left' | 'down' = 'right',
): CanvasNode {
  const gap = GRID;
  const startX = dir === 'right' ? from.x + from.width + gap : dir === 'left' ? from.x - from.width - gap : from.x;
  const startY = dir === 'down' ? from.y + from.height + gap : from.y;
  const spot = findFreeSpot(
    { x: startX, y: startY, width: from.width, height: from.height },
    allNodes,
    dir === 'down' ? 0 : dir === 'right' ? from.width + gap : -(from.width + gap),
    dir === 'down' ? from.height + gap : from.height + gap,
  );
  return {
    id: makeId(),
    type: 'text',
    text: '',
    x: spot.x,
    y: spot.y,
    width: from.width,
    height: from.height,
    color: from.color ?? '3',
    nvSticky: true,
  };
}

/** Creates the next connected box in a flowchart in the given arrow direction. */
export function nextFlowShapeOp(
  from: CanvasNode,
  allNodes: CanvasNode[],
  dir: Side,
  makeId: () => string,
): { op: BoardOp; node: CanvasNode; edge: CanvasEdge } {
  const m = nodeMeta(from);
  const gap = 80;
  const w = Math.max(160, from.width);
  const h = Math.max(76, from.height);
  const targetX =
    dir === 'right'
      ? from.x + from.width + gap
      : dir === 'left'
        ? from.x - w - gap
        : from.x + (from.width - w) / 2;
  const targetY =
    dir === 'bottom'
      ? from.y + from.height + gap
      : dir === 'top'
        ? from.y - h - gap
        : from.y + (from.height - h) / 2;
  const spot = findFreeSpot(
    { x: targetX, y: targetY, width: w, height: h },
    allNodes,
    dir === 'top' || dir === 'bottom' ? w + 32 : 0,
    dir === 'left' || dir === 'right' ? h + 32 : 0,
  );
  const kind = m?.shape === 'diamond' || m?.shape === 'pill' ? 'rounded' : m?.shape ?? 'rounded';
  const node = createShapeNode(
    makeId(),
    kind,
    { x: spot.x, y: spot.y, width: w, height: h },
    {
      text: '',
      fill: m?.fill ?? from.color ?? '5',
      fillMode: m?.fillMode ?? 'soft',
      stroke: m?.stroke ?? from.color ?? '5',
      textSize: m?.textSize ?? 'm',
      textAlign: m?.textAlign ?? 'centre',
    },
  );
  const opposite: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  const edge: CanvasEdge = {
    id: makeId(),
    fromNode: from.id,
    toNode: node.id,
    fromSide: dir,
    toSide: opposite[dir],
    ironleaf: { line: 'elbow', toEnd: 'arrow', fromEnd: 'none' },
    nvLine: 'elbow',
  };
  return {
    node,
    edge,
    op: {
      type: 'batch',
      ops: [
        { type: 'add-nodes', nodes: [node] },
        { type: 'add-edges', edges: [edge] },
      ],
    },
  };
}

/** True when a node participates in a connected diagram or mind map. */
export function isDiagramNode(node: CanvasNode, board: CanvasBoard): boolean {
  if (boardMeta(board).template === 'mind-map') return true;
  if (isShape(node)) return true;
  return board.edges.some((e) => e.fromNode === node.id || e.toNode === node.id);
}

/** Mind map Tab: creates a connected child branch outward from `parent`, cleanly stacked below existing children. */
export function mindMapChildOp(
  parent: CanvasNode,
  board: CanvasBoard,
  makeId: () => string,
): { op: BoardOp; node: CanvasNode; edge: CanvasEdge } {
  const byId = new Map(board.nodes.map((n) => [n.id, n]));
  const incoming = board.edges.find((e) => e.toNode === parent.id);
  const ancestor = incoming ? byId.get(incoming.fromNode) : undefined;
  const goLeft = ancestor ? parent.x + parent.width / 2 < ancestor.x + ancestor.width / 2 : false;
  const side: Side = goLeft ? 'left' : 'right';
  const toSide: Side = goLeft ? 'right' : 'left';

  const existingChildren = board.edges
    .filter((e) => e.fromNode === parent.id)
    .map((e) => byId.get(e.toNode))
    .filter((n): n is CanvasNode => !!n);

  const w = Math.min(200, Math.max(150, parent.width));
  const h = 64;
  const gapX = 88;
  const gapY = 24;
  const baseX = goLeft ? parent.x - w - gapX : parent.x + parent.width + gapX;
  const baseY = existingChildren.length
    ? Math.max(...existingChildren.map((c) => c.y + c.height)) + gapY
    : parent.y + Math.round((parent.height - h) / 2);

  const spot = findFreeSpot({ x: baseX, y: baseY, width: w, height: h }, board.nodes, 0, h + gapY);
  const m = nodeMeta(parent);
  const colours = ['4', '5', '2', '3', '6', '1'];
  const nextColour = ancestor ? m?.fill ?? parent.color ?? '4' : colours[existingChildren.length % colours.length];

  const node = createShapeNode(
    makeId(),
    'rounded',
    { x: spot.x, y: spot.y, width: w, height: h },
    { text: '', fill: nextColour, fillMode: 'soft', stroke: nextColour, textAlign: 'centre' },
  );
  const edge: CanvasEdge = {
    id: makeId(),
    fromNode: parent.id,
    toNode: node.id,
    fromSide: side,
    toSide,
    ironleaf: { line: 'curved', toEnd: 'none', fromEnd: 'none' },
  };
  return {
    node,
    edge,
    op: {
      type: 'batch',
      ops: [
        { type: 'add-nodes', nodes: [node] },
        { type: 'add-edges', edges: [edge] },
      ],
    },
  };
}

/** Mind map Shift+Enter / Ctrl+Enter: creates a sibling connected to the same parent (or a child if root). */
export function mindMapSiblingOp(
  node: CanvasNode,
  board: CanvasBoard,
  makeId: () => string,
): { op: BoardOp; node: CanvasNode; edge: CanvasEdge } {
  const incoming = board.edges.find((e) => e.toNode === node.id);
  const parent = incoming ? board.nodes.find((n) => n.id === incoming.fromNode) : undefined;
  return mindMapChildOp(parent ?? node, board, makeId);
}

// ── AI-assisted sticky clustering by theme (strictly on user press) ──────────────────────────────────────────────

export interface ThemeCluster {
  theme: string;
  ids: string[];
}

/** Builds a focused prompt for the person's own AI connection to cluster sticky notes by theme. */
export function buildThemePrompt(stickies: CanvasNode[]): string {
  const lines = stickies.map((s) => `- ${s.id}: ${(s.text ?? '').replace(/\s+/g, ' ').trim() || '(empty)'}`).join('\n');
  return [
    'Group these whiteboard sticky notes into 2 to 6 clear, short themes (plain Australian English, sentence case).',
    'Return only a JSON array with no extra words, shaped like:',
    '[{"theme": "Theme name", "ids": ["id1", "id2"]}]',
    'Include every sticky ID exactly once.',
    '',
    'Sticky notes:',
    lines,
  ].join('\n');
}

/** Safely parses theme clusters from an AI reply, guaranteeing every sticky ID appears once. */
export function parseThemeClusters(raw: string, validIds: string[]): ThemeCluster[] {
  const allow = new Set(validIds);
  const seen = new Set<string>();
  const clusters: ThemeCluster[] = [];

  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const candidate = (fence ? fence[1] : raw).trim();
  const start = candidate.indexOf('[');
  const end = candidate.lastIndexOf(']');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1)) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as { theme?: unknown; name?: unknown; ids?: unknown };
          const theme = String(rec.theme ?? rec.name ?? '').trim();
          if (!theme || !Array.isArray(rec.ids)) continue;
          const ids: string[] = [];
          for (const rawId of rec.ids) {
            const id = String(rawId);
            if (allow.has(id) && !seen.has(id)) {
              seen.add(id);
              ids.push(id);
            }
          }
          if (ids.length) clusters.push({ theme, ids });
        }
      }
    } catch {
      // Fall through cleanly if JSON couldn't parse.
    }
  }

  const remaining = validIds.filter((id) => !seen.has(id));
  if (remaining.length && clusters.length) {
    clusters.push({ theme: 'Other ideas', ids: remaining });
  }
  return clusters;
}

const THEME_COLOURS = ['4', '5', '3', '2', '6', '1'];

/** Arranges clustered stickies into tidy colour-coded frames in one undoable batch op. */
export function clusterStickiesOp(
  board: CanvasBoard,
  clusters: ThemeCluster[],
  makeId: () => string,
): BoardOp | null {
  if (!clusters.length) return null;
  const byId = new Map(board.nodes.map((n) => [n.id, n]));
  const allTargets = clusters.flatMap((c) => c.ids.map((id) => byId.get(id)).filter((n): n is CanvasNode => !!n && n.nvLocked !== true));
  if (!allTargets.length) return null;

  const origin = bounds(allTargets);
  const pad = 28;
  const gap = GRID;
  const frameGap = 48;
  const frames: CanvasNode[] = [];
  const patches: NodePatch[] = [];

  let cursorX = Math.round(origin.x);
  const startY = Math.round(origin.y);

  clusters.forEach((cluster, idx) => {
    const items = cluster.ids.map((id) => byId.get(id)).filter((n): n is CanvasNode => !!n && n.nvLocked !== true);
    if (!items.length) return;
    const cols = items.length <= 2 ? 1 : items.length <= 6 ? 2 : 3;
    const rows = Math.ceil(items.length / cols);
    const cellW = Math.max(...items.map((n) => n.width));
    const cellH = Math.max(...items.map((n) => n.height));
    const frameW = pad * 2 + cols * cellW + (cols - 1) * gap;
    const frameH = pad * 2 + rows * cellH + (rows - 1) * gap + 12;
    const colour = THEME_COLOURS[idx % THEME_COLOURS.length];

    frames.push(
      createFrameNode(
        makeId(),
        cluster.theme,
        { x: cursorX, y: startY, width: frameW, height: frameH },
        { order: idx + 1, color: colour },
      ),
    );

    items.forEach((n, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      patches.push({
        id: n.id,
        patch: {
          x: Math.round(cursorX + pad + col * (cellW + gap)),
          y: Math.round(startY + pad + 12 + row * (cellH + gap)),
          color: colour,
        },
      });
    });

    cursorX += frameW + frameGap;
  });

  if (!frames.length) return null;
  return {
    type: 'batch',
    ops: [
      { type: 'add-nodes', nodes: frames, prepend: true },
      { type: 'update-nodes', patches },
    ],
  };
}
