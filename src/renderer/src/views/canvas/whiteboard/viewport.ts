// SPDX-License-Identifier: AGPL-3.0-or-later
// Viewport culling for large boards (1,500+ items): only nodes, edges, strokes, and comments
// intersecting the visible screen (plus a comfortable margin, or currently selected/edited) are rendered.

import type { CanvasBoard, CanvasEdge, CanvasNode } from '../../../../../shared/project-canvas';
import { intersects, type Rect } from '../geometry';
import { isInk } from '../ink';
import { boardMeta, type BoardComment } from './model';

export interface VisibleSubset {
  cards: CanvasNode[];
  groups: CanvasNode[];
  edges: CanvasEdge[];
  ink: CanvasNode[];
  comments: BoardComment[];
}

/** Computes the visible subset of a board in a single linear pass so 1,500+ items stay smooth. */
export function visibleBoard(
  board: CanvasBoard,
  byId: Map<string, CanvasNode>,
  seen: Rect,
  selected: Set<string>,
  editingId?: string | null,
  activeCommentId?: string | null,
): VisibleSubset {
  const groups: CanvasNode[] = [];
  const cards: CanvasNode[] = [];
  const ink: CanvasNode[] = [];
  const seenX1 = seen.x + seen.width;
  const seenY1 = seen.y + seen.height;

  for (let i = 0; i < board.nodes.length; i++) {
    const n = board.nodes[i];
    const keep =
      selected.has(n.id) ||
      editingId === n.id ||
      (n.x < seenX1 && n.x + n.width > seen.x && n.y < seenY1 && n.y + n.height > seen.y);
    if (!keep) continue;
    if (isInk(n)) ink.push(n);
    else if (n.type === 'group') groups.push(n);
    else cards.push(n);
  }

  const edges: CanvasEdge[] = [];
  const edgePad = 80;
  for (let i = 0; i < board.edges.length; i++) {
    const e = board.edges[i];
    const from = byId.get(e.fromNode);
    const to = byId.get(e.toNode);
    if (!from || !to) continue;
    if (selected.has(e.id) || editingId === e.id) {
      edges.push(e);
      continue;
    }
    const minX = Math.min(from.x, to.x) - edgePad;
    const minY = Math.min(from.y, to.y) - edgePad;
    const maxX = Math.max(from.x + from.width, to.x + to.width) + edgePad;
    const maxY = Math.max(from.y + from.height, to.y + to.height) + edgePad;
    if (minX < seenX1 && maxX > seen.x && minY < seenY1 && maxY > seen.y) {
      edges.push(e);
    }
  }

  const allComments = boardMeta(board).comments ?? [];
  const comments: BoardComment[] = [];
  for (let i = 0; i < allComments.length; i++) {
    const c = allComments[i];
    if (c.id === activeCommentId) {
      comments.push(c);
      continue;
    }
    const anchorNode = c.nodeId ? byId.get(c.nodeId) : undefined;
    const box: Rect = anchorNode
      ? { x: anchorNode.x + anchorNode.width - 24, y: anchorNode.y - 24, width: 48, height: 48 }
      : { x: c.x - 24, y: c.y - 24, width: 48, height: 48 };
    if (intersects(box, seen)) comments.push(c);
  }

  return { cards, groups, edges, ink, comments };
}
