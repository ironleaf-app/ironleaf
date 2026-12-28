// A plan drawn once: the real one in ink, and over it in pencil whatever a try has moved. Everything on it is a button:
// dragged, or moved with the arrow keys. It only draws what it is given, so the same drawing is on New in 10.

import { Fragment, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { isDayOff } from '../../../../shared/holidays';
import { nudge } from '../../../../shared/trial-say';
import { dayName, type Thing, type TrialPlan } from '../../../../shared/trial';
import { ticks } from '../../../../shared/timeline';
import { useWidth, wideAs } from '../../desk/kit/figures';

export interface Placed { start: number | null; day: number | null }
export interface DrawingProps {
  ink: TrialPlan;
  pencil: TrialPlan;
  /** The fewest empty days after the last thing, to push things into. */
  ahead?: number;
  /** Where something is being held, as it moves; null when it is put back. */
  onHold(key: string, to: Placed | null): void;
  /** Let go there, or moved there by the keys. */
  onPlace(key: string, to: Placed): void;
  onOpen?(key: string): void;
  onDrop?(key: string): void;
  /** The thing whose facts are open, and what is drawn under it. */
  open?: string;
  under?: ReactNode;
}

type Edge = 'both' | 'start' | 'end';
const LEAST = 4;
const MOST = 30;
/** The least a thing may be to press. */
const PRESS = 26;
const first = (t: Placed) => t.start ?? t.day!;

/** The days drawn: every open thing, in ink and in pencil, and today. */
function range(ink: TrialPlan, pencil: TrialPlan, ahead: number): { from: number; to: number } {
  const days = [...ink.things, ...pencil.things].filter((t) => !t.done && t.day !== null).flatMap((t) => [first(t), t.day!]);
  const [lo, hi] = [Math.min(ink.today, ...days), Math.max(ink.today + 14, ...days)];
  // Room at the start for the word Today, and at the end to push things into.
  return { from: lo - Math.max(4, Math.ceil((hi - lo) * 0.06)), to: hi + Math.max(ahead, Math.round((hi - lo) * 0.16)) };
}

export function Drawing({ ink, pencil, ahead = 8, onHold, onPlace, onOpen, onDrop, open, under }: DrawingProps) {
  const [box, room] = useWidth<HTMLDivElement>();
  const names = useRef<HTMLDivElement>(null);
  const held = useRef<{ key: string; x: number; scroll: number; edge: Edge; was: Placed; to: Placed; moved: boolean } | null>(null);
  const [holding, setHolding] = useState<string | null>(null);
  // While something is held the scale stays still under it.
  const live = useMemo(() => range(ink, pencil, ahead), [ink, pencil, ahead]);
  const kept = useRef(live);
  if (!holding) kept.current = live;
  const { from, to } = kept.current;
  const track = Math.max(0, room - (names.current?.offsetWidth ?? 0));
  const ppd = Math.max(LEAST, Math.min(MOST, track / (to - from + 1)));
  const width = Math.max(track, (to - from + 1) * ppd);
  const scale = useMemo(() => ticks(from, to, ppd < 8 ? 'months' : 'weeks'), [from, to, ppd]);
  const x = (day: number) => (day - from) * ppd;
  const off = useMemo(() => (ppd < 8 ? [] : Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(isDayOff)), [from, to, ppd]);
  const real = useMemo(() => new Map(ink.things.map((t) => [t.key, t])), [ink]);
  const rows = useMemo(() => {
    const now = new Map(pencil.things.map((t) => [t.key, t]));
    const all = [...ink.things.map((t) => ({ was: t as Thing | undefined, now: now.get(t.key) })), ...pencil.things.filter((t) => !real.has(t.key)).map((t) => ({ was: undefined, now: t as Thing | undefined }))];
    return pencil.groups.map((g) => ({ ...g, rows: all.filter((r) => (r.was ?? r.now)!.group === g.id && !(r.was ?? r.now)!.done).sort((a, b) => ((a.was ?? a.now)!.day ?? 0) - ((b.was ?? b.now)!.day ?? 0)) })).filter((g) => g.rows.length);
  }, [ink, pencil, real]);
  const due = pencil.things.find((t) => t.kind === 'due')?.day ?? null;

  /** A day's number stands aside for the words Today and Due, which are on the same line, and for the edge. */
  const crowded = (d: number) => x(d) > width - 28 || [x(ink.today) + ppd / 2, ...(due === null ? [] : [x(due + 1)])].some((at) => x(d) > at - 40 && x(d) < at + 22);

  const clamp = (edge: Edge, was: Placed, by: number): Placed => {
    if (was.day === null) return was;
    if (edge === 'both') return { start: was.start === null ? null : was.start + by, day: was.day + by };
    const start = first(was);
    if (edge === 'end') return { start, day: Math.max(start, was.day + by) };
    return { start: Math.min(was.day, start + by), day: was.day };
  };
  const pull = (t: Thing) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const edge = ((e.target as HTMLElement).dataset.edge as Edge | undefined) ?? 'both';
      held.current = { key: t.key, x: e.clientX, scroll: box.current!.scrollLeft, edge, was: { start: t.start, day: t.day }, to: { start: t.start, day: t.day }, moved: false };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const h = held.current;
      const el = box.current;
      if (!h || !el) return;
      // Near an edge the plan goes along with it.
      const at = el.getBoundingClientRect();
      if (e.clientX > at.right - 28) el.scrollLeft += 14;
      else if (e.clientX < at.left + (names.current?.offsetWidth ?? 0) + 28) el.scrollLeft -= 14;
      const px = e.clientX - h.x + el.scrollLeft - h.scroll;
      if (!h.moved && Math.abs(px) < 4) return;
      if (!h.moved) setHolding(h.key);
      h.moved = true;
      const next = clamp(h.edge, h.was, Math.round(px / ppd));
      if (next.day === h.to.day && next.start === h.to.start) return;
      h.to = next;
      onHold(h.key, next);
    },
    onPointerUp: () => {
      const h = held.current;
      held.current = null;
      setHolding(null);
      if (h?.moved) onPlace(h.key, h.to);
      else onOpen?.(t.key);
    },
    onPointerCancel: () => {
      held.current = null;
      setHolding(null);
      onHold(t.key, null);
    },
  });

  const keys = (t: Thing) => (e: KeyboardEvent<HTMLElement>) => {
    const side = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (e.key === 'Escape' && held.current) {
      e.stopPropagation();
      held.current = null;
      setHolding(null);
      onHold(t.key, null);
    } else if (side && t.day !== null && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      onPlace(t.key, clamp(e.altKey && t.kind === 'task' ? 'end' : 'both', t, side * (e.shiftKey ? 7 : 1)));
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !e.ctrlKey) {
      const all = [...(box.current?.querySelectorAll<HTMLElement>('.x-trial-bar, .x-trial-none') ?? [])];
      const next = all[all.indexOf(e.currentTarget) + (e.key === 'ArrowUp' ? -1 : 1)];
      if (!next) return;
      e.preventDefault();
      next.focus();
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else if (e.key === 'Delete' && onDrop) {
      e.preventDefault();
      onDrop(t.key);
    } else if (e.key === 'Enter' && onOpen) {
      e.preventDefault();
      onOpen(t.key);
    }
  };

  // What is drawn stands inside a box big enough to press, `--slack` in from each side of it.
  const spot = (t: Placed, kind: Thing['kind']): CSSProperties => {
    const wide = kind === 'task' ? Math.max(8, (t.day! - first(t) + 1) * ppd) : 18;
    const left = kind === 'task' ? x(first(t)) : x(first(t)) + ppd / 2 - 9;
    const slack = Math.max(0, (PRESS - wide) / 2);
    return { translate: `${left - slack}px`, width: wide + 2 * slack, '--slack': `${slack}px` } as CSSProperties;
  };
  const says = (t: Thing) => (t.day === null ? 'no day yet' : t.start === null ? dayName(t.day, ink.today) : `${dayName(t.start, ink.today)} to ${dayName(t.day, ink.today)}`);

  const row = ({ was, now }: { was?: Thing; now?: Thing }) => {
    const t = (now ?? was)!;
    const moved = !was || !now || was.day !== now.day || was.start !== now.start;
    const beside = !now ? 'Taken out' : was === now ? '' : nudge(was, now);
    const end = t.day === null ? 0 : x(t.day + 1) + (t.kind === 'task' ? 0 : 6);
    // Beside the pencil; with no room past it, before whichever of the two bars comes first.
    const left = beside && end + wideAs(beside, '400 13px "iA Quattro"') + 14 > width;
    const before = t.day === null ? 0 : x(Math.min(first(t), was && moved && was.day !== null ? first(was) : first(t)));
    return (
      <Fragment key={t.key}>
        <li className="x-trial-row" data-kind={t.kind} data-gone={!now || undefined} data-pencilled={beside ? '' : undefined} data-open={open === t.key || undefined}>
          <button type="button" className="x-trial-name" aria-expanded={onOpen ? open === t.key : undefined} title={t.what} onClick={() => onOpen?.(t.key)}>
            <b>{t.what}</b>
            {t.kind === 'task' && <span>{now?.who || t.who || (t.from ? `In ${t.from}` : '')}</span>}
          </button>
          <div className="x-trial-line">
            {was && moved && was.day !== null && <i className="x-trial-ink" style={spot(was, t.kind)} />}
            {now && now.day !== null && (
              <button
                type="button"
                className="x-trial-bar"
                data-pencil={moved || undefined}
                data-fixed={t.from ? '' : undefined}
                data-held={holding === t.key || undefined}
                style={spot(now, t.kind)}
                aria-label={`${t.what}, ${says(now)}${beside ? `, ${beside}` : ''}`}
                title={t.from ? `${says(now)}. Written in ${t.from}: change it there.` : says(now)}
                onKeyDown={t.from ? undefined : keys(now)}
                {...(t.from ? {} : pull(now))}
              >
                {t.kind === 'task' && !t.from && <><i data-edge="start" /><i data-edge="end" /></>}
              </button>
            )}
            {now && now.day === null && (onOpen ? <button type="button" className="x-trial-none" style={{ translate: `${x(ink.today + 1) + 8}px` }} onKeyDown={keys(now)} onClick={() => onOpen(t.key)}>Give it a day</button> : <span className="x-trial-none" style={{ translate: `${x(ink.today + 1) + 8}px` }}>No day</span>)}
            {beside && t.day !== null && <span className="x-trial-beside" style={left ? { translate: `calc(${before}px - 100% - 8px)` } : { translate: `${end + 8}px` }}>{beside}</span>}
          </div>
        </li>
        {open === t.key && under && <li className="x-trial-under">{under}</li>}
      </Fragment>
    );
  };

  return (
    <div ref={box} className="x-trial-plan" data-sideways="" data-holding={holding ? '' : undefined} role="group" aria-label="The plan" style={{ '--track': `${width}px` } as CSSProperties}>
      <div className="x-trial-in">
        <div className="x-trial-top" aria-hidden="true">
          <div ref={names} className="x-trial-corner" />
          <div className="x-trial-scale">
            {scale.major.map((m, i) => (x((scale.major[i + 1]?.day ?? to + 1)) - x(m.day) > 60 ? <b key={m.day} style={{ left: x(m.day) }}>{m.label.replace(/ \d{4}$/, '')}</b> : null))}
            {scale.minor.map((m) => (crowded(m.day) ? null : <span key={m.day} style={{ left: x(m.day) }}>{m.label}</span>))}
          </div>
        </div>
        <div className="x-trial-rules" aria-hidden="true">
          {off.map((d) => <i key={d} data-off="" style={{ left: x(d), width: ppd }} />)}
          {scale.minor.map((m) => <i key={m.day} style={{ left: x(m.day) }} />)}
          <i data-today="" style={{ left: x(ink.today) + ppd / 2 }}><span>Today</span></i>
          {due !== null && <i data-due="" style={{ left: x(due + 1) }}><span>Due</span></i>}
        </div>
        {rows.map((g) => (
          <section key={g.id} aria-label={g.name}>
            {rows.length > 1 && <h3 className="x-trial-group"><span>{g.name}</span></h3>}
            <ul>{g.rows.map(row)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}
