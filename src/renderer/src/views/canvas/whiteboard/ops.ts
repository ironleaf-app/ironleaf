// SPDX-License-Identifier: AGPL-3.0-or-later
// Single pure state-transition function `applyChange(board, op)` for every whiteboard and canvas edit.
// Keeping every edit as a plain serialisable op lets live collaboration join cleanly later and keeps
// undo/redo, persistence, and unknown-field preservation deterministic.

import { nowIso } from '../../../../../shared/hub';
import { hiddenKey, type CanvasBoard, type CanvasEdge, type CanvasNode } from '../../../../../shared/project-canvas';
import { bounds, GRID } from '../geometry';
import {
  boardMeta,
  edgeMeta,
  estimateTableHeight,
  isSticky,
  nodeMeta,
  tableToMarkdown,
  votesForNode,
  votesUsedBy,
  type BoardComment,
  type CommentReply,
  type IronleafBoardMeta,
  type IronleafEdgeMeta,
  type IronleafNodeMeta,
  type VotingState,
} from './model';

export interface NodePatch {
  id: string;
  patch?: Partial<CanvasNode>;
  ironleaf?: Partial<IronleafNodeMeta>;
}

export type BoardOp =
  | { type: 'add-nodes'; nodes: CanvasNode[]; prepend?: boolean }
  | { type: 'update-nodes'; patches: NodePatch[] }
  | { type: 'remove-nodes'; ids: string[]; edgeIds?: string[]; hideBound?: boolean }
  | { type: 'reorder-nodes'; ids: string[]; to: 'front' | 'back' | 'forward' | 'backward' }
  | { type: 'move-nodes'; shifts: { id: string; dx: number; dy: number }[]; commentShifts?: { id: string; dx: number; dy: number }[] }
  | { type: 'add-edges'; edges: CanvasEdge[] }
  | { type: 'update-edge'; id: string; patch?: Partial<CanvasEdge>; ironleaf?: Partial<IronleafEdgeMeta> }
  | { type: 'remove-edges'; ids: string[] }
  | { type: 'set-colour'; ids: string[]; color: string | undefined }
  | {
      type: 'table-edit';
      id: string;
      action: 'set-cell' | 'add-row' | 'remove-row' | 'add-col' | 'remove-col' | 'toggle-headers';
      row?: number;
      col?: number;
      value?: string;
    }
  | {
      type: 'voting';
      action: 'start' | 'end' | 'reveal' | 'hide' | 'reset' | 'vote' | 'unvote' | 'set-limit';
      nodeId?: string;
      voter?: string;
      limit?: number;
      hidden?: boolean;
    }
  | {
      type: 'comment';
      action: 'add' | 'reply' | 'resolve' | 'reopen' | 'delete' | 'move';
      comment?: BoardComment;
      id?: string;
      reply?: CommentReply;
      x?: number;
      y?: number;
      now?: string;
    }
  | { type: 'apply-template'; nodes: CanvasNode[]; edges: CanvasEdge[]; replace: boolean; templateId?: string }
  | { type: 'replace-board'; board: CanvasBoard }
  | { type: 'batch'; ops: BoardOp[] };

function withBoardMeta(board: CanvasBoard, patch: Partial<IronleafBoardMeta>): CanvasBoard {
  const prev = boardMeta(board);
  return { ...board, ironleaf: { ...prev, ...patch } };
}

function mergeNodeIronleaf(node: CanvasNode, patch: Partial<IronleafNodeMeta>): CanvasNode {
  const prev = nodeMeta(node) ?? {};
  const next: IronleafNodeMeta = { ...prev, ...patch };
  for (const key of Object.keys(next)) {
    if (next[key] === undefined) delete next[key];
  }
  return { ...node, ironleaf: next };
}

function mergeEdgeIronleaf(edge: CanvasEdge, patch: Partial<IronleafEdgeMeta>): CanvasEdge {
  const prev = edgeMeta(edge) ?? {};
  const next: IronleafEdgeMeta = { ...prev, ...patch };
  for (const key of Object.keys(next)) {
    if (next[key] === undefined) delete next[key];
  }
  return { ...edge, ironleaf: next };
}

function applyTableEdit(node: CanvasNode, op: Extract<BoardOp, { type: 'table-edit' }>): CanvasNode {
  const m = nodeMeta(node);
  const tbl = m?.table;
  if (!tbl || !Array.isArray(tbl.rows)) return node;
  let rows = tbl.rows.map((r) => [...r]);
  let headers = tbl.headers;
  const cols = Math.max(1, ...rows.map((r) => r.length));

  if (op.action === 'set-cell' && typeof op.row === 'number' && typeof op.col === 'number') {
    if (op.row >= 0 && op.row < rows.length && op.col >= 0) {
      while (rows[op.row].length <= op.col) rows[op.row].push('');
      rows[op.row][op.col] = op.value ?? '';
    }
  } else if (op.action === 'add-row') {
    const at = typeof op.row === 'number' ? Math.max(0, Math.min(rows.length, op.row)) : rows.length;
    rows.splice(at, 0, Array.from({ length: cols }, () => ''));
  } else if (op.action === 'remove-row' && rows.length > 1) {
    const at = typeof op.row === 'number' ? Math.max(0, Math.min(rows.length - 1, op.row)) : rows.length - 1;
    rows.splice(at, 1);
  } else if (op.action === 'add-col') {
    const at = typeof op.col === 'number' ? Math.max(0, Math.min(cols, op.col)) : cols;
    rows = rows.map((r) => {
      const next = [...r];
      while (next.length < cols) next.push('');
      next.splice(at, 0, '');
      return next;
    });
  } else if (op.action === 'remove-col' && cols > 1) {
    const at = typeof op.col === 'number' ? Math.max(0, Math.min(cols - 1, op.col)) : cols - 1;
    rows = rows.map((r) => r.filter((_, i) => i !== at));
  } else if (op.action === 'toggle-headers') {
    headers = !headers;
  }

  const nextCols = Math.max(1, ...rows.map((r) => r.length));
  const nextWidth = Math.max(node.width, Math.max(260, nextCols * 120));
  const fitHeight = estimateTableHeight(rows, nextWidth);
  const updated = mergeNodeIronleaf(node, { table: { headers, rows } });
  return {
    ...updated,
    text: tableToMarkdown(rows, headers),
    width: nextWidth,
    height: fitHeight,
  };
}

function applyVoting(board: CanvasBoard, op: Extract<BoardOp, { type: 'voting' }>): CanvasBoard {
  const prev = boardMeta(board).voting;
  const base: VotingState = prev
    ? { ...prev, votes: structuredClone(prev.votes ?? {}) }
    : { active: false, votesPerPerson: 3, hidden: true, votes: {} };

  switch (op.action) {
    case 'start':
      return withBoardMeta(board, {
        voting: {
          ...base,
          active: true,
          votesPerPerson: Math.max(1, Math.min(20, op.limit ?? base.votesPerPerson ?? 3)),
          hidden: op.hidden ?? base.hidden ?? true,
        },
      });
    case 'end':
      return withBoardMeta(board, { voting: { ...base, active: false } });
    case 'reveal':
      return withBoardMeta(board, { voting: { ...base, hidden: false } });
    case 'hide':
      return withBoardMeta(board, { voting: { ...base, hidden: true } });
    case 'reset':
      return withBoardMeta(board, { voting: { ...base, votes: {} } });
    case 'set-limit':
      return withBoardMeta(board, { voting: { ...base, votesPerPerson: Math.max(1, Math.min(20, op.limit ?? 3)) } });
    case 'vote': {
      if (!op.nodeId || !op.voter) return board;
      if (votesUsedBy(base, op.voter) >= base.votesPerPerson) return board;
      const entry = { ...(base.votes[op.nodeId] ?? {}) };
      entry[op.voter] = (entry[op.voter] ?? 0) + 1;
      base.votes[op.nodeId] = entry;
      return withBoardMeta(board, { voting: base });
    }
    case 'unvote': {
      if (!op.nodeId || !op.voter) return board;
      const entry = { ...(base.votes[op.nodeId] ?? {}) };
      const cur = entry[op.voter] ?? 0;
      if (cur <= 1) delete entry[op.voter];
      else entry[op.voter] = cur - 1;
      if (Object.keys(entry).length) base.votes[op.nodeId] = entry;
      else delete base.votes[op.nodeId];
      return withBoardMeta(board, { voting: base });
    }
  }
}

function applyComment(board: CanvasBoard, op: Extract<BoardOp, { type: 'comment' }>): CanvasBoard {
  const list = [...(boardMeta(board).comments ?? [])];
  switch (op.action) {
    case 'add':
      if (!op.comment) return board;
      return withBoardMeta(board, { comments: [...list, op.comment] });
    case 'reply':
      if (!op.id || !op.reply) return board;
      return withBoardMeta(board, {
        comments: list.map((c) => (c.id === op.id ? { ...c, replies: [...(c.replies ?? []), op.reply!] } : c)),
      });
    case 'resolve':
      if (!op.id) return board;
      return withBoardMeta(board, {
        comments: list.map((c) => (c.id === op.id ? { ...c, resolved: true, resolvedAt: op.now ?? nowIso() } : c)),
      });
    case 'reopen':
      if (!op.id) return board;
      return withBoardMeta(board, {
        comments: list.map((c) => {
          if (c.id !== op.id) return c;
          const next = { ...c, resolved: false };
          delete next.resolvedAt;
          return next;
        }),
      });
    case 'delete':
      if (!op.id) return board;
      return withBoardMeta(board, { comments: list.filter((c) => c.id !== op.id) });
    case 'move':
      if (!op.id || typeof op.x !== 'number' || typeof op.y !== 'number') return board;
      return withBoardMeta(board, {
        comments: list.map((c) => (c.id === op.id ? { ...c, x: Math.round(op.x!), y: Math.round(op.y!) } : c)),
      });
  }
}

/**
 * Pure single-entry board mutation function. Every whiteboard edit runs through here,
 * keeping unknown properties on the board, nodes, and edges intact.
 */
export function applyChange(board: CanvasBoard, op: BoardOp): CanvasBoard {
  switch (op.type) {
    case 'batch':
      return op.ops.reduce((acc, sub) => applyChange(acc, sub), board);
    case 'replace-board':
      return op.board;
    case 'add-nodes': {
      if (!op.nodes.length) return board;
      const nodes = op.prepend ? [...op.nodes, ...board.nodes] : [...board.nodes, ...op.nodes];
      return { ...board, nodes };
    }
    case 'update-nodes': {
      if (!op.patches.length) return board;
      const byId = new Map(op.patches.map((p) => [p.id, p]));
      const nodes = board.nodes.map((n) => {
        const p = byId.get(n.id);
        if (!p) return n;
        let next: CanvasNode = p.patch ? { ...n, ...p.patch } : { ...n };
        if (p.ironleaf) next = mergeNodeIronleaf(next, p.ironleaf);
        return next;
      });
      return { ...board, nodes };
    }
    case 'move-nodes': {
      const shiftMap = new Map(op.shifts.map((s) => [s.id, s]));
      const nodes = board.nodes.map((n) => {
        const s = shiftMap.get(n.id);
        return s ? { ...n, x: n.x + s.dx, y: n.y + s.dy } : n;
      });
      let next: CanvasBoard = { ...board, nodes };
      if (op.commentShifts?.length) {
        const cMap = new Map(op.commentShifts.map((s) => [s.id, s]));
        const comments = (boardMeta(board).comments ?? []).map((c) => {
          const s = cMap.get(c.id);
          return s ? { ...c, x: c.x + s.dx, y: c.y + s.dy } : c;
        });
        next = withBoardMeta(next, { comments });
      }
      return next;
    }
    case 'remove-nodes': {
      const going = new Set(op.ids);
      const explicitEdges = new Set(op.edgeIds ?? []);
      const edgesGoing = new Set(
        board.edges.filter((e) => explicitEdges.has(e.id) || going.has(e.fromNode) || going.has(e.toNode)).map((e) => e.id),
      );
      let next: CanvasBoard = {
        ...board,
        nodes: board.nodes.filter((n) => !going.has(n.id)),
        edges: board.edges.filter((e) => !edgesGoing.has(e.id)),
      };
      if (op.hideBound && board.neuralvault) {
        const hidden = new Set(board.neuralvault.hidden ?? []);
        for (const n of board.nodes) {
          if (going.has(n.id) && n.neuralvault) {
            const k = hiddenKey(n.neuralvault);
            if (k) hidden.add(k);
          }
        }
        for (const e of board.edges) {
          if (explicitEdges.has(e.id) && e.neuralvault) {
            const k = hiddenKey(e.neuralvault);
            if (k) hidden.add(k);
          }
        }
        next = { ...next, neuralvault: { ...board.neuralvault, hidden: [...hidden] } };
      }
      // Drop comments pinned to deleted nodes and remove stale vote entries.
      const meta = boardMeta(board);
      const hasComments = (meta.comments ?? []).some((c) => c.nodeId && going.has(c.nodeId));
      const hasVotes = meta.voting?.votes && [...going].some((id) => id in meta.voting!.votes);
      if (hasComments || hasVotes) {
        const patch: Partial<IronleafBoardMeta> = {};
        if (hasComments) patch.comments = (meta.comments ?? []).filter((c) => !c.nodeId || !going.has(c.nodeId));
        if (hasVotes && meta.voting) {
          const votes = { ...meta.voting.votes };
          for (const id of going) delete votes[id];
          patch.voting = { ...meta.voting, votes };
        }
        next = withBoardMeta(next, patch);
      }
      return next;
    }
    case 'reorder-nodes': {
      const target = new Set(op.ids);
      if (op.to === 'front' || op.to === 'back') {
        const rest = board.nodes.filter((n) => !target.has(n.id));
        const picked = board.nodes.filter((n) => target.has(n.id));
        return { ...board, nodes: op.to === 'front' ? [...rest, ...picked] : [...picked, ...rest] };
      }
      const next = [...board.nodes];
      if (op.to === 'forward') {
        for (let i = next.length - 2; i >= 0; i--) {
          if (target.has(next[i].id) && !target.has(next[i + 1].id)) {
            [next[i], next[i + 1]] = [next[i + 1], next[i]];
          }
        }
      } else {
        for (let i = 1; i < next.length; i++) {
          if (target.has(next[i].id) && !target.has(next[i - 1].id)) {
            [next[i], next[i - 1]] = [next[i - 1], next[i]];
          }
        }
      }
      return { ...board, nodes: next };
    }
    case 'add-edges':
      return op.edges.length ? { ...board, edges: [...board.edges, ...op.edges] } : board;
    case 'update-edge': {
      const edges = board.edges.map((e) => {
        if (e.id !== op.id) return e;
        let next: CanvasEdge = op.patch ? { ...e, ...op.patch } : { ...e };
        if (op.ironleaf) next = mergeEdgeIronleaf(next, op.ironleaf);
        return next;
      });
      return { ...board, edges };
    }
    case 'remove-edges': {
      const gone = new Set(op.ids);
      return { ...board, edges: board.edges.filter((e) => !gone.has(e.id)) };
    }
    case 'set-colour': {
      const set = new Set(op.ids);
      return {
        ...board,
        nodes: board.nodes.map((n) => (set.has(n.id) ? { ...n, color: op.color } : n)),
        edges: board.edges.map((e) => (set.has(e.id) ? { ...e, color: op.color } : e)),
      };
    }
    case 'table-edit':
      return { ...board, nodes: board.nodes.map((n) => (n.id === op.id ? applyTableEdit(n, op) : n)) };
    case 'voting':
      return applyVoting(board, op);
    case 'comment':
      return applyComment(board, op);
    case 'apply-template': {
      if (op.replace) {
        const next: CanvasBoard = { ...board, nodes: op.nodes, edges: op.edges };
        return op.templateId ? withBoardMeta(next, { template: op.templateId }) : next;
      }
      // Place template neatly to the right of existing content.
      let dx = 0;
      let dy = 0;
      if (board.nodes.length && op.nodes.length) {
        const existing = bounds(board.nodes);
        const incoming = bounds(op.nodes);
        dx = Math.round(existing.x + existing.width + 120 - incoming.x);
        dy = Math.round(existing.y - incoming.y);
      }
      const shifted = op.nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
      const next: CanvasBoard = {
        ...board,
        nodes: [...board.nodes, ...shifted],
        edges: [...board.edges, ...op.edges],
      };
      return op.templateId ? withBoardMeta(next, { template: op.templateId }) : next;
    }
  }
}

// ── Workshop layout helpers returning BoardOp ─────────────────────────────────────────────────────────────────────

const COLOUR_ORDER = ['1', '2', '3', '4', '5', '6'];

/** Sorts chosen stickies (or all stickies on the board) into colour columns. */
export function sortStickiesByColourOp(board: CanvasBoard, selectedIds: Set<string>, gap = GRID): BoardOp | null {
  const chosen = board.nodes.filter((n) => selectedIds.has(n.id) && isSticky(n) && n.nvLocked !== true);
  const targets = chosen.length >= 2 ? chosen : board.nodes.filter((n) => isSticky(n) && n.nvLocked !== true);
  if (targets.length < 2) return null;
  const origin = bounds(targets);
  const groups = new Map<string, CanvasNode[]>();
  for (const n of targets) {
    const key = n.color ?? '';
    const list = groups.get(key) ?? [];
    list.push(n);
    groups.set(key, list);
  }
  const keys = [...groups.keys()].sort((a, b) => {
    const ia = COLOUR_ORDER.indexOf(a);
    const ib = COLOUR_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  const patches: NodePatch[] = [];
  let colX = origin.x;
  for (const key of keys) {
    const col = groups.get(key)!.sort((a, b) => a.y - b.y || a.x - b.x);
    let y = origin.y;
    const colW = Math.max(...col.map((n) => n.width));
    for (const n of col) {
      patches.push({ id: n.id, patch: { x: Math.round(colX), y: Math.round(y) } });
      y += n.height + gap;
    }
    colX += colW + gap * 2;
  }
  return { type: 'update-nodes', patches };
}

/** Sorts chosen stickies (or all stickies) from highest vote count to lowest in a neat grid. */
export function sortStickiesByVotesOp(board: CanvasBoard, selectedIds: Set<string>, gap = GRID): BoardOp | null {
  const chosen = board.nodes.filter((n) => selectedIds.has(n.id) && isSticky(n) && n.nvLocked !== true);
  const targets = chosen.length >= 2 ? chosen : board.nodes.filter((n) => isSticky(n) && n.nvLocked !== true);
  if (targets.length < 2) return null;
  const voting = boardMeta(board).voting;
  const origin = bounds(targets);
  const sorted = targets.toSorted((a, b) => {
    const diff = votesForNode(voting, b.id) - votesForNode(voting, a.id);
    return diff !== 0 ? diff : a.y - b.y || a.x - b.x;
  });
  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(sorted.length))));
  const cellW = Math.max(...sorted.map((n) => n.width));
  const cellH = Math.max(...sorted.map((n) => n.height));
  const patches: NodePatch[] = sorted.map((n, i) => ({
    id: n.id,
    patch: {
      x: Math.round(origin.x + (i % cols) * (cellW + gap)),
      y: Math.round(origin.y + Math.floor(i / cols) * (cellH + gap)),
    },
  }));
  return { type: 'update-nodes', patches };
}

/** Tidies selected unlocked items (or all stickies if fewer than 2 selected) into an even grid. */
export function tidyIntoGridOp(board: CanvasBoard, selectedIds: Set<string>, gap = GRID * 1.5): BoardOp | null {
  const picked = board.nodes.filter((n) => selectedIds.has(n.id) && n.type !== 'group' && (n.type as string) !== 'nv-ink' && n.nvLocked !== true);
  const targets = picked.length >= 2 ? picked : board.nodes.filter((n) => isSticky(n) && n.nvLocked !== true);
  if (targets.length < 2) return null;
  const origin = bounds(targets);
  const sorted = targets.toSorted((a, b) => Math.round(a.y / 60) - Math.round(b.y / 60) || a.x - b.x);
  const cols = Math.max(2, Math.ceil(Math.sqrt(sorted.length)));
  const cellW = Math.max(...sorted.map((n) => n.width));
  const cellH = Math.max(...sorted.map((n) => n.height));
  const patches: NodePatch[] = sorted.map((n, i) => ({
    id: n.id,
    patch: {
      x: Math.round(origin.x + (i % cols) * (cellW + gap)),
      y: Math.round(origin.y + Math.floor(i / cols) * (cellH + gap)),
    },
  }));
  return { type: 'update-nodes', patches };
}
