// Figures by day, drawn in ink: a thin line, a dot for each day kept, the target as a dashed rule. The pointer or the
// arrow keys read out one day at a time; at rest it reads out the last.

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { dayWords, daysBetween } from '../../../../../../shared/health';

const TOP = 26;
const FOOT = 28;
const LEFT = 42;
const RIGHT = 66;
const said = (n: number) => String(Math.round(n * 100) / 100);

/** Round figures to rule across: two to four of them between the lowest and the highest. */
function rules(lo: number, hi: number): number[] {
  const rough = (hi - lo) / 3;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = ten * ([1, 2, 5].find((m) => m * ten >= rough) ?? 10);
  const out: number[] = [];
  for (let n = Math.ceil(lo / step) * step; n <= hi + step / 1e6; n += step) out.push(Math.round(n * 1e6) / 1e6);
  return out;
}

export function Chart({ points, from, to, target, unit = '', name, tall }: { points: { day: string; n: number }[]; from: string; to: string; target?: number; unit?: string; name: string; tall?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const height = tall ? 280 : 210;
  if (!points.length) return <div ref={box} className="ps-chart"><p className="d-said">Nothing is written down for these days yet.</p></div>;
  const ns = [...points.map((p) => p.n), ...(target === undefined ? [] : [target])];
  const room = (Math.max(...ns) - Math.min(...ns)) * 0.14 || 1;
  const lo = Math.min(...ns) - room;
  const hi = Math.max(...ns) + room;
  const x = (day: string) => LEFT + (daysBetween(from, day) / Math.max(1, daysBetween(from, to))) * (width - LEFT - RIGHT);
  const y = (n: number) => TOP + (1 - (n - lo) / (hi - lo)) * (height - TOP - FOOT);
  const words = (n: number) => `${said(n)}${unit && ` ${unit}`}`;
  const i = Math.min(at ?? points.length - 1, points.length - 1);
  const p = points[i];
  const near = (clientX: number) => {
    const px = clientX - box.current!.getBoundingClientRect().left;
    setAt(points.reduce((best, q, k) => (Math.abs(x(q.day) - px) < Math.abs(x(points[best].day) - px) ? k : best), 0));
  };
  const keys = (e: KeyboardEvent) => {
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: points.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(points.length - 1, next)));
  };
  const last = points[points.length - 1];
  // The target's words step away from the last figure when the two would touch.
  const aim = target === undefined ? 0 : last.day < to && x(last.day) < width - RIGHT - 60 || Math.abs(y(target) - y(last.n)) > 28 ? y(target) : y(last.n) + (y(target) < y(last.n) ? -28 : 28);
  return (
    <div ref={box} className="ps-chart" role="group" tabIndex={0} aria-label={`${name}: ${points.length} ${points.length === 1 ? 'day' : 'days'}, the last ${words(points[points.length - 1].n)}`} onKeyDown={keys} onBlur={() => setAt(null)}>
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true" onPointerMove={(e) => near(e.clientX)} onPointerLeave={() => setAt(null)}>
          {rules(lo, hi).map((n) => (
            <g key={n}>
              <line x1={LEFT} x2={width - RIGHT} y1={y(n)} y2={y(n)} />
              <text x={LEFT - 12} y={y(n) + 4} textAnchor="end">{said(n)}</text>
            </g>
          ))}
          <text x={LEFT} y={height - 6}>{dayWords(from)}</text>
          <text x={width - RIGHT} y={height - 6} textAnchor="end">{dayWords(to)}</text>
          {target !== undefined && (
            <g data-target>
              <line x1={LEFT} x2={width - RIGHT} y1={y(target)} y2={y(target)} />
              <text x={width - RIGHT + 10} y={aim - 3}>Target</text>
              <text x={width - RIGHT + 10} y={aim + 12}>{words(target)}</text>
            </g>
          )}
          {at !== null && <line data-at x1={x(p.day)} x2={x(p.day)} y1={TOP - 6} y2={height - FOOT} />}
          <polyline points={points.map((q) => `${x(q.day)},${y(q.n)}`).join(' ')} />
          {points.length <= 100 && points.map((q) => <circle key={q.day} cx={x(q.day)} cy={y(q.n)} r={3.2} />)}
          <circle data-on cx={x(p.day)} cy={y(p.n)} r={4.5} />
          {at === null ? <text data-on x={x(p.day) + 10} y={y(p.n) + 5}>{words(p.n)}</text> : <text data-on x={Math.max(LEFT + 60, Math.min(width - 80, x(p.day)))} y={12} textAnchor="middle">{dayWords(p.day)}, {words(p.n)}</text>}
        </svg>
      )}
      <span className="d-vh" aria-live="polite">{at !== null && `${dayWords(p.day)}, ${words(p.n)}`}</span>
    </div>
  );
}
