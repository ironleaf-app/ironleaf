// The clock on a meeting's agenda while it is written in: minutes in words after each item, "Next" on the one being talked
// about, and afterwards what each took. It draws in the agenda's own lines and nowhere else.

import { useEffect, useMemo, useRef, useState } from 'react';
import { timeMinutes } from '../../../../shared/clock';
import { MEETING_LENGTH } from '../../../../shared/day-hours';
import { isoOf } from '../../../../shared/hub';
import { isMeetingNote, meetingDate } from '../../../../shared/meetings';
import { clockOf, coveredLine, follow, giveMinutes, slotsOf, type Ran, type Slot } from '../../../../shared/meets/agenda-clock';
import { isBusy } from '../../../../shared/recorder';
import { useCalendar } from '../../desk/sheets/meetings/data';
import { editorFor } from '../../state/layout';
import { onNoteMoved } from '../../state/noteEvents';
import { useRecorder } from '../../state/recorder';
import { showError, useApp } from '../../state/store';
import type { NotePlace } from '../types';
import { markClock, type ClockLine } from './editor';

onNoteMoved((from, to) => void window.nv.meets.moved(from, to).catch(showError));

const MIN = 60_000;
/** A meeting goes on a while after its hour before it is over by itself. */
const AFTER = 45;
const LENGTHS = ['minutes', 'length', 'duration'];

export function AgendaClock(at: NotePlace) {
  const props = useApp((s) => s.byPath.get(at.path)?.props);
  const met = at.canEdit && !at.isPrivate && at.mode === 'live' && isMeetingNote(at.path, props ?? {});
  const slots = useMemo(() => (met ? slotsOf(at.text) : []), [met, at.text]);
  return slots.length ? <Clock key={at.path} at={at} slots={slots} props={props ?? {}} /> : <Quiet tabId={at.tabId} />;
}
function Quiet({ tabId }: { tabId: string }) {
  useEffect(() => { const view = editorFor(tabId)?.view(); if (view) markClock(view, []); });
  return null;
}

function Clock({ at, slots, props }: { at: NotePlace; slots: readonly Slot[]; props: Record<string, unknown> }) {
  const recorder = useRecorder().live;
  const recording = recorder.note === at.path && isBusy(recorder);
  const [now, setNow] = useState(() => Date.now());
  const [kept, setKept] = useState<{ ran: Ran | null; last: Map<string, number> } | null>(null);
  useEffect(() => {
    let on = true;
    window.nv.meets.clock(at.path).then((c) => on && setKept({ ran: c.ran, last: new Map(Object.entries(c.last)) }), () => undefined);
    return () => void (on = false);
  }, [at.path]);

  const today = isoOf(now);
  const on = meetingDate(at.path, props);
  const day = on ? isoOf(on.getTime()) : '';
  const linked = typeof props.calendarEvent === 'string' ? props.calendarEvent : typeof props['calendar-event'] === 'string' ? props['calendar-event'] : '';
  const isToday = day === today;
  const { events } = useCalendar(isToday && linked ? today : '', isToday && linked ? today : '');
  const event = events.find((e) => e.id === linked && !e.allDay);
  const from = timeMinutes(props.time);
  const start = event ? Date.parse(event.start) : isToday && from !== null ? new Date(`${day}T00:00:00`).getTime() + from * MIN : null;
  const until = timeMinutes(props.end);
  const said = LENGTHS.map((k) => Number(props[k])).find((n) => n > 0 && n < 24 * 60);
  const total = event ? Math.round((Date.parse(event.end) - Date.parse(event.start)) / MIN) : said ?? (from !== null && until !== null && until > from ? until - from : from !== null ? MEETING_LENGTH : null);
  const open = slots.some((s) => !s.done);
  const running = open && (recording || (start !== null && now >= start && now <= start + (total ?? MEETING_LENGTH) * MIN + AFTER * MIN));
  const begins = start ?? recorder.startedAt ?? now;

  // Once a minute is often enough for minutes, and turned over when the ticks change.
  useEffect(() => {
    if (!isToday && !recording) return;
    const t = setInterval(() => setNow(Date.now()), running ? 10_000 : 30_000);
    return () => clearInterval(t);
  }, [isToday, recording, running]);

  const was = useRef<Ran | null>(null);
  const ticks = slots.map((s) => `${s.key}${s.done}`).join('\n');
  useEffect(() => {
    if (!kept) return;
    // The last tick ends it, so its own time is counted too.
    const going = running || (was.current !== null && !open);
    if (!going) return;
    const next = follow(kept.ran, slots, Date.now(), begins);
    was.current = next;
    setNow(Date.now());
    if (next === kept.ran) return;
    setKept({ ...kept, ran: next });
    void window.nv.meets.keepClock(at.path, next).catch(() => undefined);
  }, [ticks, running, !!kept]); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = useMemo((): ClockLine[] => {
    if (!kept) return [];
    const marks = clockOf(slots, kept.ran, { now, start: begins, total, running, today: isToday, ahead: !!day && (day > today || (isToday && (start === null || now < start))), last: kept.last });
    /** Through the editor, so Undo takes it back as it does a tick. */
    const write = (line: number, how: (raw: string) => string) => {
      const view = editorFor(at.tabId)?.view();
      if (!view || line >= view.state.doc.lines) return;
      const l = view.state.doc.line(line + 1);
      if (l.text === slots.find((s) => s.line === line)?.raw) view.dispatch({ changes: { from: l.from, to: l.to, insert: how(l.text) }, userEvent: 'input' });
    };
    return marks.map((m) => ({
      ...m,
      ...((m.is === 'now' || m.is === 'over') && { press: { label: slots.filter((s) => !s.done).length > 1 ? 'Next' : 'Done', title: 'Ticks this one and goes on', run: () => write(m.line, coveredLine) } }),
      ...(m.give && { press: { label: `Give it ${m.give}`, title: `Writes “(${m.give} min)” after it`, run: () => write(m.line, (raw) => giveMinutes(raw, m.give!)) } }),
    }));
  }, [kept, slots, now, begins, total, running, isToday, day, today, start, at.tabId]);
  useEffect(() => {
    const view = editorFor(at.tabId)?.view();
    if (view) markClock(view, lines);
  }, [at.tabId, lines]);
  return null;
}
