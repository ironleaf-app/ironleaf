// A month of meetings, each on its day, the time before its name. One of your own is carried to another day, or moved
// with Alt and the arrows; it keeps its time.

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { addDays, dateOf, longDay } from '../../../../../shared/hub';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { clockOf } from '../../kit/figures';
import { keysFree } from '../../kit/keys';
import { Tool } from '../../kit/parts';
import { briefly } from '../../kit/words';
import { listWords } from '../meeting/say';
import { useDrop } from '../view/drag';
import type { CalendarPart } from './Calendar';
import { carry, letGo } from './carry';
import type { Meeting } from './data';

const FIRST = 4;
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const JUMP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const said = (iso: string, how: Intl.DateTimeFormatOptions) => dateOf(iso).toLocaleDateString('en-AU', how);

export function Month({ meetings, days, today, acts, onNew, near, go, month }: CalendarPart & { month: string }) {
  const root = useRef<HTMLDivElement>(null);
  const follow = useRef<{ key: string; day: string } | null>(null);
  useEffect(() => {
    const to = follow.current;
    if (!to || !meetings.some((m) => m.key === to.key && m.day === to.day)) return;
    follow.current = null;
    if (keysFree(root.current)) root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(to.key)}"]`)?.focus();
  }, [meetings]);
  const keys = (m: Meeting) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const by = JUMP[e.key];
    const all = [...root.current!.querySelectorAll<HTMLElement>('[data-id]')];
    if (by && e.altKey) {
      if (!acts.canMove(m)) return;
      const to = addDays(m.day, by);
      follow.current = { key: m.key, day: to };
      void acts.move(m, to);
    } else if (by) all[all.indexOf(e.currentTarget) + Math.sign(by)]?.focus();
    else if (e.key === 'PageDown' || e.key === 'PageUp') go(e.key === 'PageDown' ? 1 : -1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const item = (m: Meeting) => (
    <button
      key={m.key}
      type="button"
      className="rc-on-day pp-on-day"
      data-id={m.key}
      data-is={m.over ? 'over' : undefined}
      data-unwritten={!m.note || undefined}
      data-movable={acts.canMove(m) || undefined}
      title={[m.name, m.time, listWords(m.people), !m.note && m.event && 'In your calendar', m.series && 'A regular meeting'].filter(Boolean).join('\n')}
      draggable={acts.canMove(m)}
      onDragStart={(e) => carry(e, m)}
      onDragEnd={() => letGo()}
      onClick={(e) => acts.open(m, A.whereOf(e))}
      onAuxClick={(e) => e.button === 1 && acts.open(m, 'beside')}
      onKeyDown={keys(m)}
      onPointerEnter={() => near(m)}
      onFocus={() => near(m)}
      onContextMenu={(e) => (e.preventDefault(), openMenu(e, acts.menu(m)))}
    >
      {m.at && <><small>{clockOf(m.at.from)}</small> </>}{briefly(m.name, 64)}
    </button>
  );
  return (
    <div className="rc-month" ref={root}>
      <div className="rc-weeks">
        {WEEK.map((d) => <span key={d} className="rc-weekday"><abbr title={d}>{d.slice(0, 3)}</abbr></span>)}
        {days.map((iso) => <Day key={iso} iso={iso} today={today} out={iso.slice(0, 7) !== month} of={meetings.filter((m) => m.day === iso)} item={item} acts={acts} onNew={onNew} />)}
      </div>
    </div>
  );
}

function Day({ iso, today, out, of, item, acts, onNew }: { iso: string; today: string; out: boolean; of: Meeting[]; item(m: Meeting): React.ReactNode; acts: CalendarPart['acts']; onNew: CalendarPart['onNew'] }) {
  const [all, setAll] = useState(false);
  const name = longDay(iso, today);
  const drop = useDrop(() => {
    const m = carry()?.m;
    return m && m.day !== iso ? { words: name, run: () => (letGo(), void acts.move(m, iso)) } : null;
  });
  const more = of.length - FIRST;
  return (
    <div className="rc-day" role="group" aria-label={name} data-out={out || undefined} data-now={iso === today || undefined} data-over={drop.over || undefined} onDoubleClick={(e) => e.target === e.currentTarget && onNew?.(iso, '')} {...drop.props}>
      {/* In a narrow space the days with something on them are a list, and say their whole name. */}
      <time dateTime={iso}><i>{said(iso, { weekday: 'short' })} </i>{dateOf(iso).getDate()}<i> {said(iso, { month: 'short' })}</i></time>
      {onNew && <Tool icon="plus" size={13} name={`A meeting on ${name}`} onClick={() => onNew(iso, '')} />}
      {(all ? of : of.slice(0, FIRST)).map(item)}
      {more > 0 && <button type="button" className="rc-day-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Fewer' : `${more} more`}</button>}
    </div>
  );
}
