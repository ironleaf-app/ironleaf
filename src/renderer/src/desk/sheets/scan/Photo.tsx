// The photo with the page's four corners on it, each dragged or moved with the arrows.

import { useRef, type PointerEvent } from 'react';
import { orderCorners } from '../../../../../shared/scan';
import type { Quad } from './page';

const NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
const STEP: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const within = (n: number) => Math.min(1, Math.max(0, n));

export function Photo({ src, quad, onQuad }: { src: string; quad: Quad; onQuad(next: (q: Quad) => Quad): void }) {
  const stage = useRef<HTMLDivElement>(null);
  const held = useRef<number | null>(null);
  const put = (i: number, at: (was: Quad[number]) => Quad[number]) => onQuad((q) => q.map((p, k) => (k === i ? at(p) : p)) as Quad);
  // Measured on the photo itself, not the box round it, so a corner lands where it is shown.
  const move = (e: PointerEvent) => {
    if (held.current === null) return;
    const r = stage.current!.querySelector('img')!.getBoundingClientRect();
    put(held.current, () => ({ x: within((e.clientX - r.left) / r.width), y: within((e.clientY - r.top) / r.height) }));
  };
  // A corner let go past its neighbour: put back in page order, so each keeps its true name.
  const drop = () => {
    if (held.current === null) return;
    held.current = null;
    onQuad((q) => orderCorners(q));
  };
  return (
    <div ref={stage} className="pl-photo" onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
      <img src={src} alt="The photo" draggable={false} />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={`M0 0H100V100H0Z M${quad.map((p) => `${p.x * 100} ${p.y * 100}`).join('L')}Z`} />
        <polygon points={quad.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')} />
      </svg>
      {quad.map((p, i) => (
        <button
          key={i}
          type="button"
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
          aria-label={`${NAMES[i]} corner. The arrow keys move it.`}
          onPointerDown={(e) => {
            held.current = i;
            stage.current!.setPointerCapture(e.pointerId);
          }}
          onKeyDown={(e) => {
            const to = STEP[e.key];
            if (!to) return;
            e.preventDefault();
            const by = e.shiftKey ? 0.02 : 0.005;
            put(i, (was) => ({ x: within(was.x + to[0] * by), y: within(was.y + to[1] * by) }));
          }}
        />
      ))}
    </div>
  );
}
