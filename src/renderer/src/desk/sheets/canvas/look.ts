// Small things the canvas's parts share: the six colours of the format as paper and as ink, names, and how big words
// may be to fit where they stand (worked out from their length, so no card is measured on the page).

import type { CanvasBoard, CanvasEdge, CanvasNode } from '../../../../../shared/project-canvas';
import { facing } from '../../../views/canvas/geometry';
import { edgeEndOf, nodeMeta, nodeRotation, type EdgeEnd } from '../../../views/canvas/whiteboard/model';
import { shapeAnchor } from '../../../views/canvas/whiteboard/shapes';

export type Board = CanvasBoard;
export type CNode = CanvasNode;
export type CEdge = CanvasEdge;
export type Point = { x: number; y: number };

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
export const locked = (n?: CNode) => n?.nvLocked === true;
export const isNotePath = (p?: string) => /\.md$/i.test(p ?? '');

export const PAPERS = [['3', 'Yellow'], ['2', 'Orange'], ['1', 'Pink'], ['6', 'Purple'], ['5', 'Blue'], ['4', 'Green']] as const;
export const INKS = [['1', 'Red'], ['2', 'Orange'], ['3', 'Amber'], ['4', 'Green'], ['5', 'Blue'], ['6', 'Purple']] as const;
const tint = (kind: 'p' | 'i', c?: string) => (/^[1-6]$/.test(c ?? '') ? `var(--cv-${kind}${c})` : /^#[0-9a-f]{3,8}$/i.test(c ?? '') ? c : undefined);
export const paperOf = (c?: string) => tint('p', c);
export const inkOf = (c?: string) => tint('i', c);

/** The size of type (px) at which these words fit a box, between `most` and `least`. */
export function fitSize(words: string, width: number, height: number, most: number, least: number): number {
  const lines = words.split('\n');
  for (let px = most; px > least; px -= 0.5) {
    const across = Math.max(4, width / (px * 0.5));
    if (lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / across)), 0) * px * 1.42 <= height) return px;
  }
  return least;
}

export function edgeEnds(e: CEdge, from: CNode, to: CNode) {
  const as = e.fromSide ?? facing(from, { x: to.x + to.width / 2, y: to.y + to.height / 2 });
  const bs = e.toSide ?? facing(to, { x: from.x + from.width / 2, y: from.y + from.height / 2 });
  return { a: portOf(from, as), as, b: portOf(to, bs), bs };
}
export const portOf = (n: CNode, side: 'top' | 'right' | 'bottom' | 'left') => shapeAnchor(n, side, nodeRotation(n), nodeMeta(n)?.shape);

/** A line's end in the file: the plain word other apps read, and ours beside it. */
export const endPatch = (which: 'from' | 'to', end: EdgeEnd) => ({ patch: { [`${which}End`]: end === 'arrow' ? 'arrow' : 'none' } as Partial<CEdge>, ironleaf: { [`${which}End`]: end } });
export const END_NAMES = [['none', 'Plain'], ['arrow', 'Arrow'], ['dot', 'Dot']] as const;
export const endOf = edgeEndOf;

export const kept = {
  get(key: string, fallback: boolean): boolean {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v === '1';
    } catch {
      return fallback;
    }
  },
  set(key: string, on: boolean) {
    try {
      localStorage.setItem(key, on ? '1' : '0');
    } catch {
      // Kept for this time only.
    }
  },
};
