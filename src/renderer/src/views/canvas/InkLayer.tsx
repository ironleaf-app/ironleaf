// The canvas's ink (3.1): every pen and highlighter stroke, drawn above the cards in one SVG inside the board, so the
// board's own move and zoom carry them. Each stroke is drawn once and kept (memo), so moving about the board with
// hundreds of strokes costs nothing here: only the board's transform changes. The stroke being drawn is written
// straight to its path (no redraws while the pen moves).

import { memo, type PointerEvent as ReactPointerEvent, type Ref } from 'react';
import type { CanvasNode } from '../../../../shared/project-canvas';
import { centreLine, inkData, inkShape, type InkData } from './ink';

/** What's drawn for each stroke, worked out once per stroke (moving one keeps its `nvInk`, so this stays). */
const drawn = new WeakMap<object, { d: InkData; shape: ReturnType<typeof inkShape>; hit: string } | null>();
function shapeOf(node: CanvasNode) {
  const key = node.nvInk;
  if (!key || typeof key !== 'object') return null;
  let got = drawn.get(key);
  if (got === undefined) {
    const d = inkData(node);
    got = d ? { d, shape: inkShape(d), hit: centreLine(d.points) } : null;
    drawn.set(key, got);
  }
  return got;
}

export interface InkHandlers {
  press(e: ReactPointerEvent, node: CanvasNode): void;
  menu(e: React.MouseEvent, node: CanvasNode): void;
}

const Stroke = memo(function Stroke({ node, selected, colour, on }: { node: CanvasNode; selected: boolean; colour: string; on: InkHandlers }) {
  const got = shapeOf(node);
  if (!got) return null;
  const { d, shape, hit } = got;
  return (
    <g className={`cv-ink is-${d.tool}${selected ? ' selected' : ''}`} data-id={node.id} transform={`translate(${node.x} ${node.y})`} style={{ ['--ink' as string]: colour }}>
      {selected && <rect className="cv-ink-sel" x={-3} y={-3} width={node.width + 6} height={node.height + 6} rx={6} />}
      {shape.kind === 'fill' ? <path className="cv-ink-pen" d={shape.d} /> : <path className="cv-ink-hl" d={shape.d} strokeWidth={d.size} />}
      <path className="cv-ink-hit" d={hit} strokeWidth={Math.max(14, d.size + 10)} onPointerDown={(e) => on.press(e, node)} onContextMenu={(e) => on.menu(e, node)} />
    </g>
  );
});

export const InkLayer = memo(function InkLayer({ nodes, selected, colourOf, on, live, drawing }: { nodes: CanvasNode[]; selected: Set<string>; colourOf(n: CanvasNode): string; on: InkHandlers; live: Ref<SVGPathElement>; drawing: boolean }) {
  return (
    <svg className={`cv-ink-layer${drawing ? ' is-drawing' : ''}`} width="1" height="1" overflow="visible" aria-hidden="true">
      {nodes.map((n) => (
        <Stroke key={n.id} node={n} selected={selected.has(n.id)} colour={colourOf(n)} on={on} />
      ))}
      <path ref={live} className="cv-ink-live" />
    </svg>
  );
});
