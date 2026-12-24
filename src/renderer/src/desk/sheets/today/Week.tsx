// The days: this week along the top of Today, or the whole month. A dot says the day has its note; a figure would say
// too much. Left and Right go a day, Up and Down a week.

import { useEffect, useRef, useState } from 'react';
import { addDays, longDay, monthGrid, weekOf, type DayMark } from '../../../../../shared/hub';
import { openPeriod } from '../../../state/actions';
import { Tool } from '../../kit/parts';

const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const at = (iso: string) => new Date(`${iso}T12:00:00`);

export function Week({ day, today, onDay }: { day: string; today: string; onDay(iso: string): void }) {
  const [month, setMonth] = useState(false);
  const [marks, setMarks] = useState<Record<string, DayMark>>({});
  const moved = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const days = month ? monthGrid(day) : weekOf(day);
  useEffect(() => {
    let live = true;
    void window.nv.hub.marks(days[0], days[days.length - 1]).then((m) => live && setMarks(m), () => undefined);
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days[0], days.length]);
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
          const said = [m?.note && 'has its note', m?.meetings && `${m.meetings} ${m.meetings === 1 ? 'meeting' : 'meetings'}`, m?.due && `${m.due} due`].filter(Boolean).join(', ');
          return (
            <button
              key={iso}
              type="button"
              aria-pressed={iso === day}
              aria-current={iso === today ? 'date' : undefined}
              aria-label={`${longDay(iso, today)}${said ? `, ${said}` : ''}`}
              title={said ? said.charAt(0).toLocaleUpperCase('en-AU') + said.slice(1) : undefined}
              data-out={(month && iso.slice(0, 7) !== day.slice(0, 7)) || undefined}
              tabIndex={iso === day ? 0 : -1}
              onClick={() => onDay(iso)}
            >
              {i < 7 && <span>{NAMES[i]}</span>}
              <b>{at(iso).getDate()}</b>
              <i data-mark={m?.note ? 'note' : m?.meetings || m?.due ? 'due' : undefined} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
