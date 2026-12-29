// A month: each thing on its day. It is dragged to another day, or moved with Alt and the arrows; what has no day waits
// beside the month until it is dropped on one.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { isoDay } from '../../../../../shared/days';
import { monthGrid, monthWords, shiftIso } from '../../../../../shared/views';
import { openMenu } from '../../../components/Menu';
import { keysFree } from '../../kit/keys';
import { Btn, Tool } from '../../kit/parts';
import { briefly } from '../../kit/words';
import type { Book } from './book';
import { useDrop } from './drag';

const FIRST = 4;
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const said = (iso: string, how: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', how);
export const longDay = (iso: string) => said(iso, { weekday: 'long', day: 'numeric', month: 'long' });
const JUMP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** `none`: what to say of the things with no day; without it they are left out. */
export function Month<T>({ book, rows, col, none, add, now: opensNow }: { book: Book<T>; rows: T[]; col: string; none?: string; add?(iso: string): void; /** Opens on this month whatever is in it. */ now?: boolean }) {
  const today = isoDay(new Date());
  const { byDay, undated } = useMemo(() => {
    const byDay = new Map<string, T[]>();
    const undated: T[] = [];
    for (const t of rows) {
      const day = book.day(t, col);
      if (day) byDay.set(day, [...(byDay.get(day) ?? []), t]);
      else undated.push(t);
    }
    return { byDay, undated };
  }, [rows, book, col]);
  const root = useRef<HTMLElement>(null);
  const follow = useRef<{ id: string; iso: string } | null>(null);
  // It opens on this month, or the next one with something in it.
  const [month, setMonth] = useState(() => {
    const has = [...byDay.keys()].map((d) => d.slice(0, 7)).sort();
    const now = today.slice(0, 7);
    return opensNow || !has.length || has.includes(now) ? now : (has.find((m) => m > now) ?? has[has.length - 1]);
  });
  const [y, m] = month.split('-').map(Number);
  const weeks = useMemo(() => monthGrid(y, m - 1, today), [y, m, today]);
  const step = (by: number) => setMonth(isoDay(new Date(y, m - 1 + by, 1)).slice(0, 7));
  const here = weeks.flat().reduce((n, d) => n + (d.inMonth ? (byDay.get(d.iso)?.length ?? 0) : 0), 0);

  const move = (t: T, iso: string | null) => {
    if (!book.can(t, col) || book.day(t, col) === iso) return;
    book.set(t, col, iso);
    follow.current = iso ? { id: book.id(t), iso } : null;
    if (iso) setMonth(iso.slice(0, 7));
  };
  // The keys go with it once it is on its new day, however long the file takes to be written.
  useEffect(() => {
    const at = follow.current;
    if (!at || !byDay.get(at.iso)?.some((t) => book.id(t) === at.id)) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(at.id)}"]`);
    if (!el) return;
    follow.current = null;
    if (keysFree(root.current)) el.focus();
  }, [byDay, month]);
  const keys = (t: T) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const by = JUMP[e.key];
    const all = [...e.currentTarget.closest('.rc-month')!.querySelectorAll<HTMLElement>('[data-id]')];
    if (by && e.altKey) move(t, shiftIso(book.day(t, col) ?? today, book.day(t, col) ? by : 0));
    else if (by) all[all.indexOf(e.currentTarget) + Math.sign(by)]?.focus();
    else if (e.key === 'PageDown' || e.key === 'PageUp') step(e.key === 'PageDown' ? 1 : -1);
    else if (e.key === 'Delete' && book.owns(t)) book.bin([t]);
    else return;
    e.preventDefault();
  };
  const item = (t: T): ReactNode => (
    <button
      key={book.id(t)}
      type="button"
      className="rc-on-day"
      data-id={book.id(t)}
      data-done={book.done(t) || undefined}
      data-late={book.late?.(t, col) || undefined}
      title={book.name(t).length > 64 ? book.name(t) : undefined}
      draggable={book.can(t, col)}
      data-movable={book.can(t, col) || undefined}
      onDragStart={(e) => book.lift(e, t)}
      onClick={(e) => book.open(t, e)}
      onAuxClick={(e) => e.button === 1 && book.open(t, e)}
      onKeyDown={keys(t)}
      onContextMenu={(e) => (e.preventDefault(), openMenu(e, [...(book.can(t, col) ? [{ label: 'Move to today', icon: 'calendar' as const, disabled: book.day(t, col) === today, run: () => move(t, today) }, { label: 'Take its day off', icon: 'close' as const, disabled: !book.day(t, col), run: () => move(t, null) }, { separator: true as const }] : []), ...book.menu(t)]))}
    >
      {briefly(book.name(t), 64)}
    </button>
  );
  const take = (iso: string | null) => (held: T) => (book.can(held, col) && book.day(held, col) !== iso ? { words: iso ? longDay(iso) : 'Take its day off', run: () => move(held, iso) } : null);

  return (
    <div className="rc-month-spread" data-tray={(none !== undefined && undated.length > 0) || undefined}>
      <section ref={root} className="rc-month" aria-label={monthWords(y, m - 1)}>
        <header className="d-bar">
          <h3 className="d-sub" aria-live="polite">{monthWords(y, m - 1)}</h3>
          <span className="d-count">{here || 'Nothing'} this month</span>
          <span className="d-gap" />
          <Tool icon="back" name="The month before" onClick={() => step(-1)} />
          <Btn kind="quiet" onClick={() => setMonth(today.slice(0, 7))}>Today</Btn>
          <Tool icon="forward" name="The month after" onClick={() => step(1)} />
        </header>
        <div className="rc-weeks">
          {WEEK.map((d) => <span key={d} className="rc-weekday"><abbr title={d}>{d.slice(0, 3)}</abbr></span>)}
          {weeks.flat().map((d) => (
            <Day key={d.iso} iso={d.iso} date={d.date} out={!d.inMonth} now={d.today} items={byDay.get(d.iso) ?? []} item={item} plan={() => { const held = book.held(); return held ? take(d.iso)(held) : null; }} add={add} />
          ))}
        </div>
      </section>
      {none !== undefined && undated.length > 0 && <Tray say={none} items={undated} item={item} plan={() => { const held = book.held(); return held ? take(null)(held) : null; }} />}
    </div>
  );
}

function Day<T>({ iso, date, out, now, items, item, plan, add }: { iso: string; date: number; out: boolean; now: boolean; items: T[]; item(t: T): ReactNode; plan: Parameters<typeof useDrop>[0]; add?(iso: string): void }) {
  const [all, setAll] = useState(false);
  const drop = useDrop(plan);
  const more = items.length - FIRST;
  return (
    <div className="rc-day" role="group" aria-label={longDay(iso)} data-out={out || undefined} data-now={now || undefined} data-over={drop.over || undefined} onDoubleClick={(e) => e.target === e.currentTarget && add?.(iso)} {...drop.props}>
      {/* In a narrow space the days with something on them are a list, and say their whole name. */}
      <time dateTime={iso}><i>{said(iso, { weekday: 'short' })} </i>{date}<i> {said(iso, { month: 'short' })}</i></time>
      {add && <Tool icon="plus" size={13} name={`New on ${longDay(iso)}`} onClick={() => add(iso)} />}
      {(all ? items : items.slice(0, FIRST)).map(item)}
      {more > 0 && <button type="button" className="rc-day-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Fewer' : `${more} more`}</button>}
    </div>
  );
}

/** What has no day yet. */
export function Tray<T>({ say, items, item, plan }: { say: string; items: T[]; item(t: T): ReactNode; plan: Parameters<typeof useDrop>[0] }) {
  const [n, setN] = useState(30);
  const drop = useDrop(plan);
  return (
    <aside className="rc-tray" data-over={drop.over || undefined} {...drop.props}>
      <header className="d-bar"><h3 className="d-sub">No day yet</h3><span className="d-count">{items.length}</span></header>
      <p className="d-said">{say}</p>
      <div>{items.slice(0, n).map(item)}</div>
      {items.length > n && <Btn kind="quiet" onClick={() => setN(n + 60)}>{items.length - n} more</Btn>}
    </aside>
  );
}
