// The days: this week along the top of Today, how full each one is standing on its number, or the whole month. A dot says
// the day has its note. Left and Right go a day, Up and Down a week. A task dropped on a day of the week moves there.

import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { CalendarEvent } from '../../../../../shared/calendar';
import { addDays, isoOf, longDay, monthGrid, weekOf, type DayMark } from '../../../../../shared/hub';
import { TASK_CARD_MIME } from '../../../lib/taskCards';
import { openPeriod } from '../../../state/actions';
import { useApp } from '../../../state/store';
import { Tool } from '../../kit/parts';

const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** How many bricks a day stands up before it says how many there are. */
const MOST = 5;
const at = (iso: string) => new Date(`${iso}T12:00:00`);
const some = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** What each day holds: its note and meetings, from the notes and the calendars, each meeting once. */
function useMarks(days: readonly string[]): Record<string, DayMark> {
  const revision = useApp((s) => s.revision);
  const notes = useApp((s) => s.notes);
  const [marks, setMarks] = useState<Record<string, DayMark>>({});
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [from, to] = [days[0], days[days.length - 1]];
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => void window.nv.hub.marks(from, to).then((m) => live && setMarks(m), () => undefined), 60);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [from, to, revision]);
  useEffect(() => {
    let live = true;
    window.nv.calendar.range(from, to).then((r) => live && setEvents(r.connected ? r.events : []), () => live && setEvents([]));
    return () => void (live = false);
  }, [from, to]);
  return useMemo(() => {
    const written = new Set(notes.map((n) => n.props?.['calendar-event']).filter(Boolean));
    const out = { ...marks };
    for (const e of events) {
      if (e.allDay || e.free || written.has(e.id)) continue;
      const day = isoOf(new Date(e.start));
      out[day] = { ...out[day], meetings: (out[day]?.meetings ?? 0) + 1 };
    }
    return out;
  }, [marks, events, notes]);
}

export function Week({ day, today, loads, onDay, onDrop }: { day: string; today: string; loads: ReadonlyMap<string, { due: number; done: number }>; onDay(iso: string): void; onDrop?(iso: string, e: DragEvent): void }) {
  const [month, setMonth] = useState(false);
  const [over, setOver] = useState('');
  const moved = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const days = month ? monthGrid(day) : weekOf(day);
  const marks = useMarks(days);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    root.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }, [day]);
  const go = (n: number) => {
    moved.current = true;
    onDay(addDays(day, n));
  };
  const name = at(day).toLocaleDateString('en-AU', { month: 'long', ...(at(day).getFullYear() !== at(today).getFullYear() ? { year: 'numeric' } : {}) });
  const drop = (iso: string) =>
    onDrop && {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TASK_CARD_MIME)) return;
        e.preventDefault();
        setOver(iso);
      },
      onDragLeave: () => setOver((x) => (x === iso ? '' : x)),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setOver('');
        onDrop(iso, e);
      },
    };
  return (
    <div className="t-week" ref={root}>
      <div className="t-week-top">
        <button type="button" className="d-pick" aria-expanded={month} title={month ? 'Just the week' : 'The whole month'} onClick={() => setMonth(!month)}>{name}</button>
        <span className="d-gap" />
        <button type="button" className="d-btn" data-kind="quiet" onClick={() => void openPeriod(month ? 'month' : 'week', day)}>{month ? 'Month’s note' : 'Week’s note'}</button>
        <Tool icon="back" name={month ? 'The month before' : 'The week before'} onClick={() => onDay(addDays(day, month ? -28 : -7))} />
        <Tool icon="forward" name={month ? 'The month after' : 'The week after'} onClick={() => onDay(addDays(day, month ? 28 : 7))} />
      </div>
      <div
        className="d-week"
        role="group"
        aria-label="Days"
        data-month={month || undefined}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
          if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault();
          e.stopPropagation();
          go(step);
        }}
      >
        {days.map((iso, i) => {
          const m = marks[iso];
          const { due = 0, done = 0 } = loads.get(iso) ?? {};
          const meets = m?.meetings ?? 0;
          const said = [meets && some(meets, 'meeting'), due && `${due} due`, done && `${done} done`, m?.note && 'has its note'].filter(Boolean).join(', ');
          const all = [...Array<string>(meets).fill('meet'), ...Array<string>(done).fill('done'), ...Array<string>(due).fill('due')];
          return (
            <button
              key={iso}
              type="button"
              aria-pressed={iso === day}
              aria-current={iso === today ? 'date' : undefined}
              aria-label={`${longDay(iso, today)}${said ? `, ${said}` : ''}`}
              title={said ? said.charAt(0).toLocaleUpperCase('en-AU') + said.slice(1) : undefined}
              data-out={(month && iso.slice(0, 7) !== day.slice(0, 7)) || undefined}
              data-over={over === iso || undefined}
              tabIndex={iso === day ? 0 : -1}
              onClick={() => onDay(iso)}
              {...(iso >= today ? drop(iso) : undefined)}
            >
              {!month && (
                <span className="t-load" aria-hidden="true">
                  {all.length > MOST && <small>{all.length}</small>}
                  {all.slice(0, MOST).map((is, n) => <i key={n} data-is={is} />)}
                </span>
              )}
              <b>{at(iso).getDate()}</b>
              {i < 7 && <span>{NAMES[i]}</span>}
              <i data-mark={m?.note ? 'note' : (month && (meets || due)) ? 'due' : undefined} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
