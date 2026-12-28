// One long scale of days with how much was written on each. Drag along it, press a day, or walk it with the keys: a day
// with the arrows, a week with Page Up and Page Down, the ends with Home and End.

import { useMemo, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { addDays, dateOf, daysApart, longDay } from '../../../../shared/hub';
import { dayLabel, dayWords } from '../../../../shared/days';
import { monthsAlong, useWidth } from '../../desk/kit/figures';

export interface ScaleDay {
  n: number;
  /** For the pointer: "412 words in 6 notes". */
  says?: string;
}

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: -7, PageDown: 7, Home: -Infinity, End: Infinity };

export function Scale({ from, today, days, kept, value, onChange, name }: { from: string; today: string; days: ReadonlyMap<string, ScaleDay>; /** The first day any words are kept from. */ kept?: string; value: string; onChange(iso: string): void; name: string }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const held = useRef(false);
  const long = daysApart(from, today) + 1;
  const top = useMemo(() => Math.max(1, ...[...days].map(([iso, d]) => (iso >= from ? d.n : 0))), [days, from]);
  const at = Math.max(0, Math.min(long - 1, daysApart(from, value)));
  const go = (n: number) => {
    const iso = addDays(from, Math.max(0, Math.min(long - 1, n)));
    if (iso !== value) onChange(iso);
  };
  const point = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    go(Math.floor(((e.clientX - r.left) / r.width) * long));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = STEPS[e.key];
    if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    go(step === -Infinity ? 0 : step === Infinity ? long - 1 : at + step);
  };
  // Days side by side, the pale ones under the ones that have come: only the edge between moves as it is dragged.
  const bars = useMemo(
    () => (
      <svg viewBox={`0 0 ${long} 1`} preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: long }, (_, i) => {
          const n = days.get(addDays(from, i))?.n ?? 0;
          // Its square root: one long day of writing doesn't flatten all the others.
          const h = n ? Math.max(0.07, Math.sqrt(n / top)) : 0;
          return h ? <rect key={i} x={i + 0.14} y={1 - h} width={0.72} height={h} /> : null;
        })}
      </svg>
    ),
    [days, from, long, top],
  );
  const hidden = kept && kept > from ? daysApart(from, kept) / long : 0;
  const here = (at + 0.5) / long;
  const said = days.get(value)?.says;
  return (
    <div className="x-story-scale" style={{ '--at': here, '--hidden': hidden } as CSSProperties}>
      <div
        ref={box}
        className="x-story-days"
        role="slider"
        tabIndex={0}
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={long - 1}
        aria-valuenow={at}
        aria-valuetext={`${longDay(value, today)}${said ? `, ${said}` : ''}`}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (e.button) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          held.current = true;
          point(e);
        }}
        onPointerMove={(e) => {
          if (held.current) return point(e);
          const r = e.currentTarget.getBoundingClientRect();
          const iso = addDays(from, Math.max(0, Math.min(long - 1, Math.floor(((e.clientX - r.left) / r.width) * long))));
          e.currentTarget.title = `${dayLabel(dateOf(iso))}${days.get(iso)?.says ? `, ${days.get(iso)!.says}` : kept && iso < kept ? ', before any words were kept' : ', nothing written'}`;
        }}
        onLostPointerCapture={() => void (held.current = false)}
      >
        <span className="x-story-pale">{bars}</span>
        <span className="x-story-ink">{bars}</span>
        {hidden > 0 && <span className="x-story-before">{hidden * width > 150 && 'Words not kept'}</span>}
        <i className="x-story-hand"><b data-end={here > 0.9 || undefined} data-start={here < 0.1 || undefined}>{value === today ? 'Today' : dayLabel(dateOf(value))}</b></i>
      </div>
      <div className="x-story-months" aria-hidden="true">
        <span style={{ left: 0 }}>{dayWords(dateOf(from))}</span>
        {monthsAlong(from, long, width || 800).filter((m) => m.at * (width || 800) > 56).map((m) => <span key={m.at} style={{ left: `${m.at * 100}%` }}>{m.words}</span>)}
      </div>
    </div>
  );
}
