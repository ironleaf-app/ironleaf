// Strokes off the page, in the window's pixels, on their way to or from the ink.

import { inward, origin, outward, unitOf } from '../../../../shared/ink-layout';
import { frameOf, reach, thin } from '../../../../shared/ink-outline';
import { newGroupId, type Dot, type Heard, type InkGroup, type Stroke, type WordMark } from '../../../../shared/note-ink';
import type { Board } from './board';

export interface Loose {
  dots: Dot[];
  half: number;
  tool: Stroke['tool'];
  ink: string;
  began: number;
  took: number;
  mark?: WordMark;
}

/** How tall the letters of the page are. */
export function emOf(scroller: HTMLElement): number {
  const words = scroller.querySelector('.cm-content, .reading-body') ?? scroller;
  return (parseFloat(getComputedStyle(words).fontSize) || 16) * (words.currentCSSZoom || 1);
}
/** From the window's pixels to the page's own, which scroll with it. */
export function byOf(scroller: HTMLElement): [number, number] {
  const box = scroller.getBoundingClientRect();
  return [box.left + scroller.clientLeft - scroller.scrollLeft, box.top + scroller.clientTop - scroller.scrollTop];
}

/** Loose strokes written down against the words they lie on. */
export function groupOf(board: Board, strokes: readonly Loose[], place = board.page.tie(frameOf(strokes)), heard?: Heard): InkGroup | null {
  if (!place) return null;
  const { tie, stand } = place;
  const wide = tie.on === 'words' ? (stand.rows.reduce((n, r) => n + r.right - r.left, 0) * 100) / stand.em : tie.on === 'picture' ? ((stand.rows[0].right - stand.rows[0].left) * 100) / stand.em : 0;
  const unit = unitOf(tie.on, stand, wide);
  const from = origin(tie.on, stand);
  const at = Math.min(...strokes.map((s) => s.began));
  return {
    id: newGroupId(),
    tie,
    wide,
    at,
    ...(heard ? { heard } : {}),
    strokes: strokes.map((s) => ({ tool: s.tool, ink: s.ink, wide: (s.half * 2) / unit, at: s.began - at, took: s.took, ...(s.mark ? { mark: s.mark } : {}), dots: thin(inward(s.dots, from, unit), s.mark || s.tool === 'highlighter' ? 3 : undefined) })),
  };
}
/** A group's strokes, or some of them, off the page as they stand. */
export function looseOf(board: Board, id: string, only?: ReadonlySet<number>): Loose[] {
  const one = board.drawn.get(id);
  if (!one) return [];
  const { group, pieces } = one;
  return pieces.flatMap((p) => p.strokes.flatMap((s, i) => {
    const n = pieces.length > 1 ? group.strokes.findIndex((g) => g.at === s.at) : i;
    return only && !only.has(n) ? [] : [{ dots: outward(s.dots, p), half: (s.wide * p.down) / 2, tool: s.tool, ink: s.ink, began: group.at + s.at, took: s.took }];
  }));
}

/** A group less some of its strokes; null when none are left. */
export function without(board: Board, group: InkGroup, gone: ReadonlySet<number>): InkGroup | null {
  const strokes = group.strokes.filter((_, i) => !gone.has(i));
  return strokes.length ? { ...group, id: newGroupId(), tie: board.ink.found.get(group.id)?.tie ?? group.tie, strokes } : null;
}

/** The drawing nearest a place in the window, when it is this near. */
export function drawingAt(board: Board, x: number, y: number, within: number): string | null {
  let best: { id: string; far: number } | null = null;
  for (const id of board.drawn.keys()) for (const s of board.strokesOf(id)) {
    const far = reach(s.dots, x, y) - s.half;
    if (far < within && (!best || far < best.far)) best = { id, far };
  }
  return best?.id ?? null;
}
