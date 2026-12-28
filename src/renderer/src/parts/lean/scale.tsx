// The five stops as one scale: drag along it, press a name, or use the arrow keys. The page and the page of what is new
// wear the same one.

import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { LAST_STOP, LEAN_STOPS } from '../../../../shared/lean-stops';

export function Scale({ level, onLevel }: { level: number; onLevel(level: number): void }) {
  const track = useRef<HTMLDivElement>(null);
  const near = Math.round(level);
  const at = (e: PointerEvent) => {
    const ticks = track.current!.children;
    const [first, last] = [ticks[0], ticks[LAST_STOP]].map((t) => t.getBoundingClientRect().left);
    const to = Math.min(LAST_STOP, Math.max(0, ((e.clientX - first) / (last - first)) * LAST_STOP));
    return Math.abs(to - Math.round(to)) < 0.08 ? Math.round(to) : to;
  };
  const keys = (e: KeyboardEvent) => {
    const to = { ArrowRight: Math.floor(level + 1.001), ArrowUp: Math.floor(level + 1.001), ArrowLeft: Math.ceil(level - 1.001), ArrowDown: Math.ceil(level - 1.001), Home: 0, End: LAST_STOP }[e.key];
    if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    onLevel(Math.min(LAST_STOP, Math.max(0, to)));
  };
  return (
    <div className="x-lean-scale" style={{ '--at': level / LAST_STOP } as React.CSSProperties}>
      <div
        ref={track}
        className="x-lean-track"
        role="slider"
        tabIndex={0}
        aria-label="How far back"
        aria-valuemin={0}
        aria-valuemax={LAST_STOP}
        aria-valuenow={Math.round(level * 10) / 10}
        aria-valuetext={LEAN_STOPS[near].name}
        onKeyDown={keys}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          onLevel(at(e));
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && onLevel(at(e))}
      >
        {LEAN_STOPS.map((s, i) => <i key={s.name} data-on={i <= level || undefined} />)}
        <b />
      </div>
      {LEAN_STOPS.map((s, i) => (
        <button key={s.name} type="button" tabIndex={-1} title={s.say} data-on={i === near || undefined} style={{ '--n': i / LAST_STOP } as React.CSSProperties} onClick={() => onLevel(i)}>{s.name}</button>
      ))}
    </div>
  );
}
