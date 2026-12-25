// A week of meetings, seven days by the hour. A free place is pressed to start a meeting then; a meeting of your own is
// carried to another time, or moved with Alt and the arrows. The arrows walk from place to place.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from 'react';
import { across, howLong, minutesTaken, sideBySide } from '../../../../../shared/day-hours';
import { addDays, dateOf, longDay } from '../../../../../shared/hub';
import { hoursShown } from '../../../../../shared/meeting-sums';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { clockOf } from '../../kit/figures';
import { keysFree } from '../../kit/keys';
import { listWords } from '../meeting/say';
import { minuteOf } from '../today/useDay';
import type { CalendarPart } from './Calendar';
import { carry, letGo } from './carry';
import type { Meeting } from './data';

const HALF = 30;
const vars = (v: Record<`--${string}`, string | number>) => v as CSSProperties;
const weekday = (iso: string) => dateOf(iso).toLocaleDateString('en-AU', { weekday: 'short' });
type Moved = { m: Meeting; day: string; at: number };

export function Week({ meetings, days, today, acts, onNew, near, go, now }: CalendarPart & { now: number }) {
  const root = useRef<HTMLDivElement>(null);
  // Moved by the keys: it stands there at once, and is written down when they rest.
  const [moved, setMoved] = useState<Moved | null>(null);
  const waiting = useRef<Moved | null>(null);
  const [over, setOver] = useState<{ day: string; at: number; long: number } | null>(null);
  const [spot, setSpot] = useState<{ day: string; at: number } | null>(null);
  // Where the keys go once the week has been drawn again: a place, or a meeting that moved.
  const follow = useRef<{ day: number; at: number } | string | null>(null);

  const all = useMemo(() => meetings.map((m) => {
    if (moved?.m.key !== m.key || !m.at) return m;
    return { ...m, day: moved.day, at: { from: moved.at, to: moved.at + m.at.to - m.at.from }, time: clockOf(moved.at) };
  }), [meetings, moved]);
  const shown = useMemo(() => hoursShown(all.flatMap((m) => (m.at ? [m.at] : []))), [all]);
  const byDay = useMemo(() => days.map((iso) => sideBySide(all.flatMap((m) => (m.day === iso && m.at ? [{ m, from: m.at.from, to: Math.max(m.at.to, m.at.from + 15) }] : [])))), [days, all]);
  const halves = Array.from({ length: (shown.to - shown.from) / HALF }, (_, i) => shown.from + i * HALF);

  useEffect(() => {
    waiting.current = moved;
    if (!moved) return;
    const t = setTimeout(() => {
      waiting.current = null;
      const clear = () => setMoved((is) => (is === moved ? null : is));
      void acts.move(moved.m, moved.day, moved.at).then((ok) => (ok ? setTimeout(clear, 1500) : clear()));
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved]);
  // Its note says so too now.
  useEffect(() => {
    if (moved && meetings.some((m) => m.key === moved.m.key && m.day === moved.day && m.at?.from === moved.at)) setMoved(null);
  }, [meetings, moved]);
  useEffect(() => () => {
    const m = waiting.current;
    if (m) void acts.move(m.m, m.day, m.at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const place = (day: number, at: number): HTMLElement | null => {
    const under = byDay[day].find((s) => s.from <= at && at < s.to);
    return root.current?.querySelector(under ? `[data-key="${CSS.escape(under.m.key)}"]` : `[data-day="${day}"][data-at="${at}"]`) ?? null;
  };
  useEffect(() => {
    const to = follow.current;
    if (!to) return;
    const el = typeof to === 'string' ? root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(to)}"]`) : place(to.day, to.at);
    if (!el) return;
    follow.current = null;
    if (keysFree(root.current)) el.focus();
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-day]');
    if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault();
      e.stopPropagation();
      if (el) follow.current = { day: Number(el.dataset.day), at: Number(el.dataset.at) };
      return go(e.key === 'PageDown' ? 1 : -1);
    }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || !el || e.ctrlKey || e.metaKey) return;
    const [day, at] = [Number(el.dataset.day), Number(el.dataset.at)];
    const m = el.dataset.key ? all.find((x) => x.key === el.dataset.key) : undefined;
    if (e.altKey) {
      const own = m && meetings.find((x) => x.key === m.key);
      if (!own?.at || !acts.canMove(own)) return;
      e.preventDefault();
      follow.current = own.key;
      const from = Math.max(0, Math.min(24 * 60 - 15, at + step[1] * 15));
      const to = addDays(days[day], step[0]);
      if (!days.includes(to)) go(step[0]);
      return setMoved({ m: own, day: to, at: from });
    }
    e.preventDefault();
    e.stopPropagation();
    const to = step[1] < 0 ? Math.ceil(at / HALF) * HALF - HALF : step[1] > 0 ? Math.floor((m?.at?.to ?? at + HALF) / HALF) * HALF : Math.floor(at / HALF) * HALF;
    if (to < shown.from || to >= shown.to) return;
    const next = day + step[0];
    if (next < 0 || next > 6) {
      follow.current = { day: next < 0 ? 6 : 0, at: to };
      return go(step[0]);
    }
    place(next, to)?.focus();
  };

  const at = (e: DragEvent, lane: HTMLElement, long: number, grab: number) => {
    const { top, height } = lane.getBoundingClientRect();
    const min = shown.from + ((e.clientY - top - grab) / height) * (shown.to - shown.from);
    return Math.max(shown.from, Math.min(shown.to - long, Math.round(min / 15) * 15));
  };
  const drop = (iso: string) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      const held = carry();
      if (!held?.m.at) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const long = held.m.at.to - held.m.at.from;
      const to = at(e, e.currentTarget, long, held.grab);
      if (over?.day !== iso || over.at !== to) setOver({ day: iso, at: to, long });
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null),
    onDrop: (e: DragEvent<HTMLElement>) => {
      const held = letGo();
      setOver(null);
      if (!held?.m.at) return;
      e.preventDefault();
      void acts.move(held.m, iso, at(e, e.currentTarget, held.m.at.to - held.m.at.from, held.grab));
    },
  });

  const minute = minuteOf(now);
  const block = (m: Meeting, day: number, style?: CSSProperties) => {
    const own = acts.canMove(m);
    const people = m.people.length > 3 ? [...m.people.slice(0, 2), `${m.people.length - 2} more`] : m.people;
    const when = m.at ? `${clockOf(m.at.from)}${m.ends ? `, ${howLong(m.at.to - m.at.from)}` : ''}` : 'No time';
    return (
      <button
        key={m.key}
        type="button"
        className="pp-block"
        style={style}
        data-key={m.key}
        data-day={day}
        data-at={m.at?.from ?? shown.from}
        data-is={m.over ? 'over' : m.at && m.day === today && m.at.from <= minute && minute < m.at.to ? 'now' : undefined}
        data-unwritten={!m.note || undefined}
        data-movable={own || undefined}
        title={[m.name, when, listWords(m.people), !m.note && m.event && 'In your calendar', m.series && 'A regular meeting'].filter(Boolean).join('\n')}
        aria-label={`${m.name}, ${longDay(m.day, today)}, ${when}${m.people.length ? `, with ${listWords(m.people)}` : ''}`}
        draggable={own}
        onDragStart={(e) => carry(e, m)}
        onDragEnd={() => (letGo(), setOver(null))}
        onClick={(e) => acts.open(m, A.whereOf(e))}
        onAuxClick={(e) => e.button === 1 && acts.open(m, 'beside')}
        onPointerEnter={() => near(m)}
        onFocus={() => near(m)}
        onContextMenu={(e) => (e.preventDefault(), openMenu(e, acts.menu(m)))}
      >
        <b>{m.name}</b>
        {m.at && <span>{when}</span>}
        {people.length > 0 && <span>{listWords(people)}</span>}
      </button>
    );
  };
  // The keys come in at one free place: where they were last, else this morning's first.
  const todayAt = days.indexOf(today);
  const first = Math.max(shown.from, todayAt >= 0 ? Math.ceil(minute / HALF) * HALF : 9 * 60);
  const enter = spot && days.includes(spot.day) && !byDay[days.indexOf(spot.day)].some((s) => s.from <= spot.at && spot.at < s.to) ? spot : { day: days[Math.max(0, todayAt)], at: halves.find((h) => h >= first && !byDay[Math.max(0, todayAt)].some((s) => s.from <= h && h < s.to)) ?? shown.from };
  const loose = days.map((iso) => all.filter((m) => m.day === iso && !m.at));

  return (
    <div ref={root} className="pp-week" data-own-keys style={vars({ '--hours': (shown.to - shown.from) / 60 })} onKeyDown={onKeyDown}>
      <div className="pp-scale" aria-hidden="true">{halves.filter((h) => h % 60 === 0).map((h) => <span key={h} style={vars({ '--at': (h - shown.from) / 60 })}>{clockOf(h)}</span>)}</div>
      {days.map((iso, day) => {
        const taken = minutesTaken(byDay[day]);
        const put = across(byDay[day]);
        return (
          <div key={iso} className="pp-col" role="group" aria-label={longDay(iso, today)} data-today={iso === today || undefined} data-rest={day > 4 || undefined} data-empty={(!byDay[day].length && !loose[day].length) || undefined}>
            <button type="button" className="pp-col-top" title="Open this day" onClick={(e) => A.openDay(iso, A.whereOf(e))}><b>{dateOf(iso).getDate()}</b><span>{weekday(iso)}</span><small>{taken > 0 && howLong(taken)}</small></button>
            <div className="pp-loose">{loose[day].map((m) => block(m, day))}</div>
            <div className="pp-lane" data-over={over?.day === iso || undefined} {...drop(iso)}>
              {onNew && halves.map((h) => (
                <button key={h} type="button" className="pp-free" data-day={day} data-at={h} style={vars({ '--at': (h - shown.from) / 60 })} tabIndex={enter.day === iso && enter.at === h ? 0 : -1} aria-label={`A meeting on ${longDay(iso, today)} at ${clockOf(h)}`} onFocus={() => setSpot({ day: iso, at: h })} onClick={() => onNew(iso, clockOf(h))}>
                  <span>{clockOf(h)}</span>
                </button>
              ))}
              {byDay[day].map((s, i) => block(s.m, day, vars({ '--at': (s.from - shown.from) / 60, '--long': (s.to - s.from) / 60, '--left': put[i].left, '--wide': put[i].wide, '--clear': put[i].clear / 60 })))}
              {over?.day === iso && <i className="pp-put" style={vars({ '--at': (over.at - shown.from) / 60, '--long': over.long / 60 })}>{clockOf(over.at)}</i>}
              {iso === today && minute >= shown.from && minute <= shown.to && <i className="pp-now" style={vars({ '--at': (minute - shown.from) / 60 })} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
