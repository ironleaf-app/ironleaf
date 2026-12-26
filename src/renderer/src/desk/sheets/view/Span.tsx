// Things laid out in time. Each stands on its day, or rests on a rule from its first day to its last; dragging it (or Alt
// and an arrow) moves its days.

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { MONTHS } from '../../../../../shared/days';
import { openMenu } from '../../../components/Menu';
import { Btn, None, PickOne } from '../../kit/parts';
import { briefly } from '../../kit/words';
import type { Book, Group } from './book';
import { setHint } from './drag';
import { useStep } from './Lines';
import { longDay, Tray } from './Month';

type Zoom = 'week' | 'month' | 'quarter';
/** Pixels a day, and days of air at each end. */
const SCALE: Record<Zoom, { px: number; air: number }> = { week: { px: 30, air: 3 }, month: { px: 8, air: 10 }, quarter: { px: 2.6, air: 24 } };
const DAY = 864e5;
const dayNo = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
// A day number counts calendar days, so its parts are read back in UTC: the same day everywhere.
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

export function Span<T>({ book, groups, col, endCol, none }: { book: Book<T>; groups: Group<T>[]; col: string; endCol?: string; none?: string }) {
  const [zoom, setZoom] = useState<Zoom>('month');
  const [room, setRoom] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const now = new Date();
  const today = Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY);

  const scale = SCALE[zoom];
  const { lanes, undated, first, last } = useMemo(() => {
    const undated: T[] = [];
    let first = today;
    let last = today;
    const lanes = groups.map((g) => ({
      g,
      spans: g.rows
        .flatMap((t) => {
          const start = book.day(t, col);
          if (!start) return undated.push(t), [];
          const a = dayNo(start);
          const end = endCol ? book.day(t, endCol) : null;
          const b = end ? Math.max(a, dayNo(end)) : a;
          first = Math.min(first, a);
          // Its name is written from its first day, and has to fit on the page.
          last = Math.max(last, b, a + Math.ceil((64 + briefly(book.name(t), 72).length * 7.8) / scale.px));
          return [{ t, a, b }];
        })
        .sort((x, y) => x.a - y.a),
    }));
    return { lanes: lanes.filter((l) => l.spans.length), undated, first, last };
  }, [groups, book, col, endCol, today, scale]);
  const [n, foot] = useStep(lanes.reduce((s, l) => s + l.spans.length, 0));

  const from = first - scale.air;
  const to = last + scale.air;
  const px = Math.max(scale.px, room / (to - from));
  const x = (day: number) => (day - from) * px;
  const toToday = (behavior: ScrollBehavior = 'smooth') => scroller.current?.scrollTo({ left: Math.max(0, x(today) - 180), behavior });
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setRoom(el.clientWidth));
    watch.observe(el);
    setRoom(el.clientWidth);
    return () => watch.disconnect();
  }, [!!lanes.length]);
  useLayoutEffect(() => void toToday('instant'), [zoom, room > 0]);

  const ticks = useMemo(() => {
    const out: { day: number; words: string }[] = [];
    for (let d = from; d <= to; d++) {
      const at = new Date(d * DAY);
      const [date, m, y] = [at.getUTCDate(), at.getUTCMonth(), at.getUTCFullYear()];
      if (zoom === 'week' ? at.getUTCDay() === 1 : date === 1 && (zoom === 'month' || m % 3 === 0)) out.push({ day: d, words: zoom === 'week' ? `${date} ${MONTHS[m]}` : !m || !out.length ? `${MONTHS[m]} ${y}` : MONTHS[m] });
    }
    return out;
  }, [from, to, zoom]);

  if (!lanes.length) return <None title="Nothing to lay out yet">{`None of these has a ${book.label(col).toLowerCase()}, so there is nothing to put on a timeline.`}</None>;

  const shift = (t: T, by: number) => {
    if (!by || !book.can(t, col)) return;
    book.set(t, col, isoOf(dayNo(book.day(t, col)!) + by));
    const end = endCol && book.can(t, endCol) ? book.day(t, endCol) : null;
    if (end) book.set(t, endCol!, isoOf(dayNo(end) + by));
  };
  const drag = (t: T, a: number) => (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button || !book.can(t, col)) return;
    const el = e.currentTarget;
    const start = e.clientX;
    let by = 0;
    el.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => {
      const dx = ev.clientX - start;
      if (Math.abs(dx) < 4 && !el.dataset.moving) return;
      el.dataset.moving = '';
      by = Math.round(dx / px);
      el.style.translate = `${by * px}px`;
      setHint(longDay(isoOf(a + by)), ev.clientX, ev.clientY);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.style.translate = '';
      setHint(null);
      // After the click that ends a drag, which opens nothing.
      setTimeout(() => delete el.dataset.moving, 0);
      shift(t, by);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up, { once: true });
  };
  const keys = (t: T) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const side = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const all = [...scroller.current!.querySelectorAll<HTMLElement>('.rc-span')];
    const next = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (side && e.altKey) shift(t, side);
    else if (next) {
      const el = all[all.indexOf(e.currentTarget) + next];
      el?.focus();
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else return;
    e.preventDefault();
  };
  let left = n;
  return (
    <div className="rc-time">
      <div className="d-bar">
        <PickOne<Zoom> name="How close" value={zoom} onChange={setZoom} of={[{ id: 'week', label: 'Weeks' }, { id: 'month', label: 'Months' }, { id: 'quarter', label: 'Quarters' }]} />
        <Btn kind="quiet" onClick={() => toToday()}>Today</Btn>
      </div>
      <div ref={scroller} className="rc-time-scroll" data-sideways="">
        <div className="rc-time-in" style={{ width: x(to) }}>
          <div className="rc-ticks" aria-hidden="true">{ticks.map((t) => <span key={t.day} style={{ left: x(t.day) }}>{t.words}</span>)}</div>
          <i className="rc-now" style={{ left: x(today) }}><span>Today</span></i>
          {lanes.map(({ g, spans }) => {
            const some = spans.slice(0, Math.max(0, left));
            left -= some.length;
            return some.length > 0 && (
              <section key={g.key} aria-label={typeof g.label === 'string' ? g.label : g.key}>
                {g.fold && <h3 className="rc-time-lane">{g.label as ReactNode}</h3>}
                {some.map(({ t, a, b }) => (
                  <div key={book.id(t)} className="rc-time-row">
                    <button
                      type="button"
                      className="rc-span"
                      data-long={b > a || undefined}
                      data-done={book.done(t) || undefined}
                      data-late={book.late?.(t, col) || undefined}
                      data-movable={book.can(t, col) || undefined}
                      style={{ left: x(a), ...(b > a ? { minWidth: (b - a + 1) * px, '--long': `${(b - a + 1) * px}px` } : {}) } as React.CSSProperties}
                      title={b > a ? `${longDay(isoOf(a))} to ${longDay(isoOf(b))}` : longDay(isoOf(a))}
                      onPointerDown={drag(t, a)}
                      onClick={(e) => e.currentTarget.dataset.moving === undefined && book.open(t, e)}
                      onAuxClick={(e) => e.button === 1 && book.open(t, e)}
                      onKeyDown={keys(t)}
                      onContextMenu={(e) => (e.preventDefault(), openMenu(e, book.menu(t)))}
                    >
                      {briefly(book.name(t), 72)}
                      <small>{new Date(a * DAY).getUTCDate()} {MONTHS[new Date(a * DAY).getUTCMonth()]}</small>
                    </button>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      </div>
      {foot}
      {none !== undefined && undated.length > 0 && (
        <Tray say={none} items={undated} plan={() => null} item={(t) => <button key={book.id(t)} type="button" className="rc-on-day" onClick={(e) => book.open(t, e)} onContextMenu={(e) => (e.preventDefault(), openMenu(e, book.menu(t)))}>{briefly(book.name(t), 64)}</button>} />
      )}
    </div>
  );
}
