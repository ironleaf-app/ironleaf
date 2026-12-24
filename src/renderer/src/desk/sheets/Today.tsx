// Today, a diary's spread: the day's plan on the left page, the day's own note open for writing on the right. What the
// day holds is said in a sentence; under it, only what is really there. Any other day opens the same way.

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type { Brief } from '../../../../shared/brief';
import { eventNow, eventTime, type CalendarEvent } from '../../../../shared/calendar';
import { clockWords } from '../../../../shared/clock';
import type { PastDay } from '../../../../shared/day-story';
import { addDays, dueDayWords, isoOf, longDay, todayHidden, type HubDay, type HubNoteRef } from '../../../../shared/hub';
import { parseMeetingJoinUrl } from '../../../../shared/meeting-join';
import type { TodayData } from '../../../../shared/today';
import { chaseWords, groupWaiting } from '../../components/plan/plan';
import type { MenuItem } from '../../components/Menu';
import { joinAndRecordEvent } from '../../lib/joinAndRecord';
import { todayData, todayDataSync } from '../../lib/todayData';
import * as A from '../../state/actions';
import { openStarterPicker } from '../../state/abilities';
import { draftInChat } from '../../state/chat';
import { newNoteOfType, openMeetingNoteFor } from '../../state/noteTypes';
import { runCommand } from '../../state/commands';
import { showError, toast, useApp, usePrefs } from '../../state/store';
import { openTaskDialog } from '../../state/taskDialogs';
import type { TabState } from '../../state/workspace';
import { runBriefAction } from '../../views/today/BriefCard';
import { FirstDays } from './today/FirstDays';
import { Btn, Part, Row, Rows, SheetPage, Tool } from '../kit/parts';
import { useJobs, type Job } from '../work/jobs';
import { Jobs } from '../work/JobRows';
import { Also } from './today/Also';
import { DayNote } from './today/DayNote';
import { ForYourYes, Keeping } from './today/Keeping';
import { Plugins } from './today/Plugins';
import { otherDaySays, todaySays } from './today/say';
import { Week } from './today/Week';

/** What the brief finds that nothing else on the page says already. */
const SAID = new Set(['event', 'reminder', 'task', 'step', 'project', 'bill', 'cards']);

function useDay(day: string): { hub: HubDay | null; events: CalendarEvent[] } {
  const revision = useApp((s) => s.revision);
  const [hub, setHub] = useState<HubDay | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => window.nv.connect?.onChanged?.(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => void window.nv.hub.day(day).then((d) => live && setHub(d), showError), hub?.date === day ? 400 : 0);
    return () => {
      live = false;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, revision]);
  useEffect(() => {
    let live = true;
    window.nv.calendar.range(day, day).then((r) => live && setEvents(r.connected ? r.events : []), () => live && setEvents([]));
    return () => void (live = false);
  }, [day, tick]);
  return { hub: hub?.date === day ? hub : null, events };
}

function Meetings({ day, hub, events, now }: { day: string; hub: HubDay | null; events: CalendarEvent[]; now: number }) {
  const notes = useApp((s) => s.notes);
  const canEdit = useApp((s) => s.canEdit);
  // An event whose note is written opens it, and the note is not listed twice.
  const noteOf = useMemo(() => {
    const out = new Map<string, string>();
    for (const n of notes) {
      const id = n.props?.['calendar-event'];
      if (typeof id === 'string' && id) out.set(id, n.path);
    }
    return out;
  }, [notes]);
  const booked = new Set(events.map((e) => noteOf.get(e.id)));
  const own = (hub?.meetings ?? []).filter((m) => !booked.has(m.path));
  if (!events.length && !own.length) return null;
  return (
    <Part name="Meetings">
      <Rows name="Meetings">
        {events.map((e) => {
          const join = parseMeetingJoinUrl({ meetingLink: e.meetingLink, location: e.location });
          const note = noteOf.get(e.id);
          return (
            <Row
              key={e.id}
              name={e.title}
              done={eventNow(e, now) === 'past'}
              on={eventNow(e, now) === 'now' && !e.allDay}
              aside={eventTime(e, day)}
              facts={[e.attendees?.slice(0, 4).join(', '), e.location && !/^https?:/i.test(e.location) ? e.location : '', e.calendar].filter(Boolean).map((f) => <span key={f}>{f}</span>)}
              onOpen={note ? (ev) => A.openPath(note, { where: A.whereOf(ev) }) : canEdit ? () => void openMeetingNoteFor(e, day) : undefined}
              title={note ? 'Open its notes' : 'Take notes'}
              acts={
                <>
                  {join && !e.allDay && canEdit && <Btn kind="quiet" onClick={() => void joinAndRecordEvent(e, day)}>Join and record</Btn>}
                  <Btn kind="quiet" onClick={() => (note ? A.openPath(note) : void openMeetingNoteFor(e, day))}>{note ? 'Open notes' : 'Take notes'}</Btn>
                </>
              }
            />
          );
        })}
        {own.map((m) => (
          <Row key={m.path} name={m.title.replace(/^\d{4}-\d{2}-\d{2}[ _-]+/, '')} aside={m.time && clockWords(m.time)} facts={m.attendees.length ? <span>{m.attendees.join(', ')}</span> : undefined} onOpen={(e) => A.openPath(m.path, { where: A.whereOf(e) })} />
        ))}
      </Rows>
    </Part>
  );
}

function Waiting({ data }: { data: TodayData | null }) {
  // "Sam Okafor, waiting on [[Tom Bradley]]" is Sam's, and what holds it up goes with the words.
  const groups = useMemo(() => groupWaiting((data?.waiting ?? []).map((w) => {
    const plain = w.who.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1');
    const [who, ...rest] = plain.split(/,\s*(?=waiting on )/i);
    return { ...w, who, what: rest.length ? `${w.what}, ${rest.join(', ').replace(/^W/, 'w')}` : w.what };
  })), [data]);
  if (!groups.length) return null;
  return (
    <Part name="Waiting on others">
      <Rows name="Waiting on others">
        {groups.slice(0, 6).map((g) => (
          <Row
            key={g.who}
            name={g.who}
            say={g.items.map((i) => i.what).join('. ')}
            onOpen={(e) => A.openPath(g.items[0].project, { where: A.whereOf(e) })}
            acts={<Btn kind="quiet" onClick={() => draftInChat(chaseWords(g))}>Draft a nudge</Btn>}
          />
        ))}
      </Rows>
    </Part>
  );
}

/** What was noticed overnight, in pencil: useful or not is yours to say. */
function Noticed({ canEdit }: { canEdit: boolean }) {
  const revision = useApp((s) => s.revision);
  const [brief, setBrief] = useState<Brief | null>(null);
  const load = useCallback(() => void window.nv.brief.get().then(setBrief, () => undefined), []);
  useEffect(() => {
    const t = setTimeout(load, brief ? 1500 : 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, load]);
  const items = (brief?.items ?? []).filter((i) => !SAID.has(i.kind));
  if (!items.length) return null;
  const hide = (id: string) =>
    void window.nv.brief.notUseful(id).then((b) => {
      setBrief(b);
      toast('You’ll see fewer like it.', { label: 'Undo', run: () => void window.nv.brief.usefulAgain(id).then(setBrief, showError) });
    }, showError);
  return (
    <Part name="Noticed">
      <Rows name="Noticed" className="t-noticed">
        {items.map((i) => (
          <Row
            key={i.id}
            name={<span className="d-pencil">{i.title}</span>}
            say={i.detail || undefined}
            late={i.tone === 'bad'}
            onOpen={i.actions[0] ? (e) => runBriefAction(i.actions[0], e.currentTarget as HTMLElement, { canEdit, reload: load }) : undefined}
            acts={i.actions.map((a) => <Btn key={a.label} kind="quiet" onClick={(e) => runBriefAction(a, e.currentTarget, { canEdit, reload: load })}>{a.label}</Btn>)}
            menu={() => [{ label: 'Not useful', icon: 'close', run: () => hide(i.id) }]}
          />
        ))}
      </Rows>
    </Part>
  );
}

function NoteList({ name, notes, more }: { name: string; notes: HubNoteRef[]; more: number }) {
  if (!notes.length) return null;
  return (
    <Part name={name} count={more || undefined}>
      <Rows name={name}>{notes.map((n) => <Row key={n.path} name={n.title} onOpen={(e) => A.openPath(n.path, { where: A.whereOf(e) })} />)}</Rows>
    </Part>
  );
}

function OnThisDay({ day }: { day: string }) {
  const [days, setDays] = useState<PastDay[]>([]);
  useEffect(() => {
    let live = true;
    setDays([]);
    const t = setTimeout(() => void window.nv.dayStory.past(day).then((d) => live && setDays(d), () => undefined), 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [day]);
  if (!days.length) return null;
  return (
    <Part name="On this day">
      <Rows name="On this day">
        {days.map((d) => (
          <Row key={d.key} name={d.label} say={d.daily?.line || d.items.map((i) => i.title.replace(/^\d{4}-\d{2}-\d{2}[ _-]+/, '')).join(', ') || d.summary} onOpen={(e) => (d.daily ? A.openPath(d.daily.path, { where: A.whereOf(e) }) : A.openDay(d.iso, A.whereOf(e)))} />
        ))}
      </Rows>
    </Part>
  );
}

export function TodaySheet({ tab }: { tab: TabState }) {
  const canEdit = useApp((s) => s.canEdit);
  const revision = useApp((s) => s.revision);
  // Parts someone has put away (Settings, Today and calendars).
  const prefs = usePrefs();
  const shows = useMemo(() => { const away = new Set(todayHidden(prefs)); return (id: 'brief' | 'note' | 'day' | 'tasks' | 'waiting' | 'risk' | 'activity' | 'actions') => !away.has(`today:${id}`); }, [prefs]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const today = isoOf(now);
  // Another day, when one was asked for; null follows the clock past midnight.
  const [asked, setAsked] = useState<string | null>(() => A.takeDayAsk());
  useEffect(() => {
    const hear = () => {
      const d = A.takeDayAsk();
      if (d) setAsked(d);
    };
    window.addEventListener('nv-today-day', hear);
    return () => window.removeEventListener('nv-today-day', hear);
  }, []);
  const day = asked ?? today;
  const isToday = day === today;
  const go = (iso: string) => setAsked(iso === today ? null : iso);

  const { hub, events } = useDay(day);
  const api = useJobs();
  const [data, setData] = useState<TodayData | null>(todayDataSync);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => void todayData().then((d) => live && setData(d), () => undefined), data ? 300 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, today]);

  const mine = useMemo(() => (api.jobs ?? []).filter((j) => j.info.ownership === 'mine'), [api.jobs]);
  const of = (group: Job['info']['group']) => mine.filter((j) => j.info.group === group);
  const late = of('late');
  const due = isToday ? of('today') : mine.filter((j) => j.t.due === day);
  const soon = of('week');
  const meetings = events.length + (hub?.meetings.length ?? 0);
  const said = todaySays({ late: late.length, oldest: Math.max(0, ...late.map((j) => -(j.info.offset ?? 0))), today: due.length, meetings, done: 0 });

  const evening = new Date(now).getHours() >= 15;
  const plan = () => openTaskDialog({ kind: 'plan' });
  const finish = () => openTaskDialog({ kind: 'shutdown' });
  const record = () => runCommand('record-meeting');
  const menu = (): MenuItem[] => [
    { label: 'Plan my day', icon: 'sun', disabled: !canEdit, run: plan },
    { label: 'Finish the day', icon: 'check', disabled: !canEdit, run: finish },
    { separator: true },
    { label: 'Record a meeting', icon: 'mic', disabled: !canEdit, run: record },
    { label: 'New meeting note', icon: 'people', disabled: !canEdit, run: () => void newNoteOfType('meeting') },
    { label: 'Start from a template', icon: 'template', disabled: !canEdit, run: () => openStarterPicker() },
    { separator: true },
    { label: 'All tasks', icon: 'task', run: () => A.openTasks() },
    { label: 'Timeline', icon: 'timeline', run: () => A.openTimeline() },
  ];

  // Left and Right turn the page; T comes back to today. Not while typing, nor on a list or the days themselves.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest('input, textarea, select, [contenteditable], .d-rows, .d-week')) return;
    if (e.key === 'ArrowLeft') go(addDays(day, -1));
    else if (e.key === 'ArrowRight') go(addDays(day, 1));
    else if (e.key === 't' || e.key === 'T') go(today);
    else return;
    e.preventDefault();
  };

  return (
    <div className="t-day" onKeyDown={onKeyDown}>
      <SheetPage
        tab={tab}
        room="wide"
        title={longDay(day, today).replace(/,? \d{4}$/, (y) => (day.slice(0, 4) === today.slice(0, 4) ? '' : y))}
        lede={
          !hub && !api.jobs ? ' ' : isToday ? (
            <>
              {said.late && <button type="button" className="t-late" onClick={() => A.openTasks('current', { when: 'late' })}>{said.late}</button>} {said.rest}
            </>
          ) : (
            otherDaySays({ ahead: day > today, due: due.length, meetings, made: hub?.counts.made ?? 0, changed: hub?.counts.changed ?? 0 })
          )
        }
        acts={<Week day={day} today={today} onDay={go} />}
        tools={
          <>
            {!isToday && <Btn kind="quiet" onClick={() => go(today)} title="T">Back to today</Btn>}
            <Tool icon="back" name="The day before" onClick={() => go(addDays(day, -1))} />
            <Tool icon="forward" name="The day after" onClick={() => go(addDays(day, 1))} />
          </>
        }
        menu={menu}
      >
        {isToday && <FirstDays />}
        <div className="d-spread" data-diary data-past={(!isToday && hub) || undefined}>
          <div className="t-plan">
            {isToday && shows('actions') && (
              <div className="d-bar">
                <Btn kind={evening ? undefined : 'main'} disabled={!canEdit} onClick={plan}>Plan my day</Btn>
                {evening && <Btn kind="main" disabled={!canEdit} onClick={finish}>Finish the day</Btn>}
                <Btn kind="quiet" disabled={!canEdit} onClick={record}>Record a meeting</Btn>
              </div>
            )}
            {isToday && <ForYourYes />}
            {shows('day') && <Meetings day={day} hub={hub} events={events} now={now} />}
            {shows('tasks') && due.length > 0 && <Part name={isToday ? 'Today' : `Due ${dueDayWords(day, today)}`} count={due.length}><Jobs jobs={due} api={api} name="Due today" /></Part>}
            {isToday && shows('tasks') && late.length > 0 && <Part name="Late" count={late.length}><Jobs jobs={late} api={api} name="Late" limit={6} /></Part>}
            {isToday && <Keeping />}
            {isToday && shows('brief') && <Noticed canEdit={canEdit} />}
            {isToday && shows('waiting') && <Waiting data={data} />}
            {isToday && (
              <Part name="Also">
                <Rows name="Also"><Also data={shows('risk') ? data : null} /></Rows>
              </Part>
            )}
            {isToday && <Plugins />}
            {isToday && shows('tasks') && soon.length > 0 && <Part name="The next seven days" count={soon.length}><Jobs jobs={soon} api={api} name="The next seven days" limit={6} /></Part>}
            {!isToday && shows('activity') && hub && (
              <>
                <NoteList name="Made" notes={hub.made} more={hub.counts.made} />
                <NoteList name="Changed" notes={hub.changed} more={hub.counts.changed} />
                <NoteList name="Saved" notes={hub.saved} more={hub.counts.saved} />
                <NoteList name="Names this day" notes={hub.linked} more={hub.counts.linked} />
              </>
            )}
            {isToday && shows('activity') && <OnThisDay day={day} />}
          </div>
          {hub && shows('note') && <DayNote key={day} iso={day} dayWords={longDay(day, today)} isToday={isToday} daily={hub.daily} canEdit={canEdit} />}
        </div>
      </SheetPage>
    </div>
  );
}
