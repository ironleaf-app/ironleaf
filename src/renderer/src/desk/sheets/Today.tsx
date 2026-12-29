// Today, a diary's spread. What the day holds stands at the top in numbers, each a way in, with the day itself hour by
// hour under them. Then what is late, what is for today and what each meeting needs, with the day's own note open for
// writing across the fold and how everything else is going under that. Any other day opens the same way.

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { byDay, howLong, minutesTaken } from '../../../../shared/day-hours';
import { addDays, dueDayWords, isoOf, longDay, todayHidden } from '../../../../shared/hub';
import type { TodayData } from '../../../../shared/today';
import type { MenuItem } from '../../components/Menu';
import { findCardTask, readTaskDrag, TASK_CARD_MIME } from '../../lib/taskCards';
import { todayData, todayDataSync } from '../../lib/todayData';
import * as A from '../../state/actions';
import { openStarterPicker } from '../../state/abilities';
import { runCommand } from '../../state/commands';
import { newNoteOfType } from '../../state/noteTypes';
import { useApp, usePrefs } from '../../state/store';
import { openTaskDialog } from '../../state/taskDialogs';
import type { TabState } from '../../state/workspace';
import { EachDay, type Sum, Tally } from '../kit/figures';
import { Btn, Keys, Part, SheetPage, Tool, Wait } from '../kit/parts';
import { plural } from '../../../../shared/words';
import { keepPlan, useAhead } from '../work/ahead';
import { useJobs, type Job } from '../work/jobs';
import { Jobs } from '../work/JobRows';
import { usePast } from '../work/past';
import { AddLine } from './projects/edit';
import { useCards } from './projects/cards';
import { addFor } from './today/add';
import { FirstFew } from './today/FirstFew';
import { Also } from './today/Also';
import { Done, DoneLately, OnThisDay, Written } from './today/Before';
import { DayHours, freeIn, useSlots } from './today/DayHours';
import { DayNote } from './today/DayNote';
import { FirstDays } from './today/FirstDays';
import { Going, goingOf, NeedsLook, risksOf } from './today/Going';
import { Habits } from './today/Habits';
import { ForYourYes, Keeping } from './today/Keeping';
import { Meets } from './today/Meets';
import { Noticed } from './today/Noticed';
import { Plugins } from './today/Plugins';
import { daySays, otherDaySays } from './today/say';
import { Since } from './today/Since';
import { DayTasks } from './today/Tasks';
import { Mend } from './today/Mend';
import { TwoWays } from './today/TwoWays';
import { NowBand } from './today/Now';
import { Promised, usePromises } from './today/Promised';
import { SoonLate } from './today/SoonLate';
import { CanGoOn } from './today/Half';
import { UpdateDue } from './today/UpdateDue';
import { BackAtDesk, backSays } from './today/Back';
import { useBack } from '../work/here';
import { minuteOf, useDay, useNow } from './today/useDay';
import { AllWaiting, useWaits, Waiting } from './today/Waiting';
import { Week } from './today/Week';
import { rewindTo } from '../../parts/story/commands';
import { useReading } from '../kit/reading';

/** What the numbers at the top count. */
type Which = 'late' | 'due' | 'meets' | 'look' | 'waiting' | 'done' | 'made' | 'changed' | 'free';
const NONE: readonly never[] = [];
const TASK_KEYS: [string, string][] = [['X', 'done'], ['S', 'tomorrow'], ['D', 'another day for it'], ['F2', 'its words']];

export function TodaySheet({ tab }: { tab: TabState }) {
  const canEdit = useApp((s) => s.canEdit);
  const revision = useApp((s) => s.revision);
  // Parts someone has put away (Settings, Today and calendars).
  const prefs = usePrefs();
  const shows = useMemo(() => { const away = new Set(todayHidden(prefs)); return (id: 'brief' | 'note' | 'day' | 'tasks' | 'waiting' | 'risk' | 'activity' | 'actions') => !away.has(`today:${id}`); }, [prefs]);
  const now = useNow();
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
  const ahead = day > today;
  const [which, setWhich] = useState<Which | null>(null);
  useEffect(() => setWhich(null), [day]);
  const go = (iso: string) => setAsked(iso === today ? null : iso);
  const root = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState(false);

  const { hub, meets } = useDay(day, now);
  const api = useJobs();
  const plan6 = useAhead(api);
  const promises = usePromises();
  // The first day back after days away begins with what matters, until the whole of it is asked for.
  const gap = useBack();
  const back = isToday && !!gap && !gap.whole;
  const cards = useCards();
  const past = usePast();
  const [had] = useState<TodayData | null>(todayDataSync);
  const data = useReading('today', [revision, today], todayData, 300) ?? had;

  const mine = useMemo(() => (api.jobs ?? []).filter((j) => j.info.ownership === 'mine'), [api.jobs]);
  const of = (group: Job['info']['group']) => mine.filter((j) => j.info.group === group);
  const byTime = (a: Job, b: Job) => (a.t.time ?? '99').localeCompare(b.t.time ?? '99');
  const late = of('late');
  const due = (isToday ? of('today') : mine.filter((j) => j.t.due === day)).toSorted(byTime);
  const soon = of('week');
  const finished = past?.finished ?? NONE;
  const did = useMemo(() => finished.filter((f) => f.iso === day), [finished, day]);
  const waits = useWaits(data);
  const moved = useMemo(() => new Set((data?.changed ?? []).map((g) => g.project)), [data]);
  const risks = useMemo(() => risksOf(data), [data]);
  const going = useMemo(() => goingOf(cards ?? [], moved, risks), [cards, moved, risks]);
  const loads = useMemo(() => {
    const out = new Map<string, { due: number; done: number }>();
    const add = (iso: string, to: 'due' | 'done') => out.set(iso, { due: 0, done: 0, ...out.get(iso), [to]: (out.get(iso)?.[to] ?? 0) + 1 });
    for (const j of mine) if (j.t.due && j.t.due >= today) add(j.t.due, 'due');
    for (const f of finished) add(f.iso, 'done');
    return out;
  }, [mine, finished, today]);
  const minute = isToday ? minuteOf(now) : undefined;
  const slots = useSlots(day, meets, api, minute);
  const free = useMemo(() => (day < today ? [] : freeIn(slots, minute)), [slots, minute, day, today]);

  const evening = new Date(now).getHours() >= 15;
  const plan = () => openTaskDialog({ kind: 'plan' });
  const finish = () => openTaskDialog({ kind: 'shutdown' });
  const record = () => runCommand('record-meeting');
  const menu = (): MenuItem[] => [
    { label: 'Plan my day', icon: 'sun', disabled: !canEdit, run: plan },
    { label: 'Finish the day', icon: 'check', disabled: !canEdit, run: finish },
    { separator: true },
    ...(day < today ? [{ label: 'Your notes as they were that day', icon: 'history' as const, run: () => rewindTo(day) }, { separator: true as const }] : []),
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
  const dropOn = (iso: string, e: DragEvent) => {
    const from = readTaskDrag(e.dataTransfer);
    const t = from && findCardTask(api.data?.tasks ?? [], from);
    if (t && !t.done) api.setDue([t], iso);
  };

  const word = (n: number, one: string, more = `${one}s`) => (n === 1 ? one : more);
  const lately = byDay(finished, today, 7, past?.since);
  const room = free.reduce((n, f) => n + f.to - f.from, 0);
  const sums = [
    ...(isToday && shows('tasks') && late.length ? [{ id: 'late', n: late.length, label: 'late', tone: 'late' }] : []),
    ...(shows('tasks') && (isToday || ahead || due.length) ? [{ id: 'due', n: due.length, label: isToday ? 'for today' : ahead ? word(due.length, 'task for that day', 'tasks for that day') : 'still open from it' }] : []),
    ...(shows('day') ? [{ id: 'meets', n: meets.length, label: word(meets.length, 'meeting'), title: meets.length ? `${howLong(minutesTaken(meets.flatMap((m) => (m.at ? [m.at] : []))))} in meetings` : undefined }] : []),
    ...(ahead ? [{ id: 'free', n: room ? howLong(room) : 0, label: 'free, 8 to 6' }] : []),
    ...(isToday && shows('risk') && going.look.length ? [{ id: 'look', n: going.look.length, label: word(going.look.length, 'project needs a look', 'projects need a look'), tone: 'soon' }] : []),
    ...(isToday && shows('waiting') && waits.length ? [{ id: 'waiting', n: waits.reduce((n, g) => n + g.items.length, 0), label: 'waiting on others' }] : []),
    ...(!ahead ? [{ id: 'done', n: did.length, label: isToday ? 'done today' : 'done that day', draw: isToday && lately.some((d) => d.n) && <EachDay of={lately} height={38} name="Tasks done" /> }] : []),
    ...(!isToday && !ahead && hub ? [{ id: 'made', n: hub.counts.made, label: word(hub.counts.made, 'note made', 'notes made') }, { id: 'changed', n: hub.counts.changed, label: word(hub.counts.changed, 'note changed', 'notes changed') }].filter((x) => x.n) : []),
  ] as Sum<Which>[];
  const on = (id: Which) => (which === null || which === id);
  const press = (id: Which) => (id === 'free' ? root.current?.querySelector<HTMLElement>('.g-hours-free')?.focus() : setWhich(which === id ? null : id));

  const waiting = !hub && !api.jobs;
  const counted = sums.some((s) => s.n);
  // A day gone by with nothing on it but its note is the one page, with no fold.
  const bare = !isToday && !ahead && !!hub && !slots.length && !due.length && !did.length && !hub.made.length && !hub.changed.length && !hub.saved.length && !hub.linked.length && !meets.length;
  const tasks = (list: readonly Job[], name: string, limit?: number) => <DayTasks jobs={list} api={api} name={name} day={isToday ? today : day} home={hub?.daily.path} free={free} limit={limit} />;
  const add = canEdit && day >= today && <AddLine say={isToday ? 'Add something for today, with a time if it has one' : `Add something for ${dueDayWords(day, today).replace('Tomorrow', 'tomorrow')}`} onAdd={(words) => addFor(words, day, today)} />;
  const movable = late.filter((j) => !j.t.reminder).map((j) => j.t);
  // Where each late one would go if they were spread over the days with room, and the last of those days.
  const spread = useMemo(() => {
    if (!plan6 || movable.length < 2) return null;
    const days = movable.flatMap((t) => plan6.laid.lands.get(t.key) ?? []);
    return days.length ? { keys: new Set(movable.map((t) => t.key)), last: days.sort().at(-1)! } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan6, late.length]);
  const standing = isToday && (
    <>
      {shows('risk') && which !== 'look' && <Going cards={[...going.look, ...going.moved]} risks={risks} />}
      {shows('waiting') && which !== 'waiting' && <SoonLate api={api} a={plan6} />}
      {shows('waiting') && which !== 'waiting' && <Promised of={promises} today={today} a={plan6} />}
      {shows('waiting') && which !== 'waiting' && <Waiting of={waits} today={today} />}
      {shows('waiting') && which !== 'waiting' && <CanGoOn today={today} />}
    </>
  );
  // With the tasks put away these take their place, or the side they stand on runs on alone.
  // So they do on a day with nothing for it: that side would end after a few lines beside a long blank.
  const fills = which === null && (!shows('tasks') || (isToday && !late.length && !due.length && !meets.length));
  const told = which === null && isToday && (
    <>
      <Keeping />
      {shows('brief') && <TwoWays canEdit={canEdit} />}
      {shows('brief') && <Noticed canEdit={canEdit} />}
      <section className="d-part t-also">
        <header className="d-part-top"><h2 className="d-sub">Also</h2></header>
        <div className="d-part-in"><FirstFew name="Also"><Also data={data} noDay={of('none').length} /></FirstFew></div>
      </section>
      <Plugins />
      {shows('tasks') && soon.length > 0 && <Part name="The next seven days" count={soon.length}><Jobs jobs={soon} api={api} name="The next seven days" limit={6} /></Part>}
    </>
  );
  const restSays = [late.length && `${late.length} late`, due.length && `${due.length} for today`, meets.length && plural(meets.length, 'meeting')].filter(Boolean).join(', ');
  const lede: ReactNode = waiting ? ' ' : isToday ? daySays({ now, meets, due: due.map((j) => ({ words: j.info.title || j.t.words, time: j.t.time })), late: late.length, done: did.length }) : otherDaySays({ ahead, due: due.length, meetings: meets.length, made: hub?.counts.made ?? 0, changed: hub?.counts.changed ?? 0 });

  return (
    <div
      ref={root}
      className="t-day"
      onKeyDown={onKeyDown}
      onDragStart={(e) => e.dataTransfer.types.includes(TASK_CARD_MIME) && setHeld(true)}
      onDragEnd={() => setHeld(false)}
    >
      <SheetPage
        tab={tab}
        room="wide"
        tools={
          <>
            {!isToday && <Btn kind="quiet" onClick={() => go(today)} title="T">Back to today</Btn>}
            <Tool icon="back" name="The day before" onClick={() => go(addDays(day, -1))} />
            <Tool icon="forward" name="The day after" onClick={() => go(addDays(day, 1))} />
          </>
        }
        menu={menu}
      >
        <header className="d-page-top">
          <div>
            <h1 className="d-title" tabIndex={-1}>{longDay(day, today).replace(/,? \d{4}$/, (y) => (day.slice(0, 4) === today.slice(0, 4) ? '' : y))}</h1>
            <p className="d-lede">{back ? backSays(gap) : lede}</p>
            {isToday && shows('actions') && (
              <div className="t-acts">
                <Btn kind={evening || back ? undefined : 'main'} disabled={!canEdit} onClick={plan}>Plan my day</Btn>
                {evening && <Btn kind="main" disabled={!canEdit} onClick={finish}>Finish the day</Btn>}
                <Btn kind="quiet" onClick={() => A.openSingle('head', 'current')}>Empty your head</Btn>
                <Btn kind="quiet" disabled={!canEdit} onClick={record}>Record a meeting</Btn>
              </div>
            )}
          </div>
          <div className="d-page-acts"><Week day={day} today={today} loads={loads} onDay={go} onDrop={canEdit ? dropOn : undefined} /></div>
        </header>
        {back ? (
          plan6 && minute !== undefined ? <BackAtDesk gap={gap!} api={api} a={plan6} meets={meets} minute={minute} promises={promises} rest={restSays} /> : <Wait lines={7} name="Looking at what matters" />
        ) : (
          <>
            {isToday && <FirstDays />}
            {isToday && shows('tasks') && plan6 && minute !== undefined && <NowBand a={plan6} api={api} minute={minute} meets={meets} />}
            {!waiting && counted && <Tally name={isToday ? 'Today in numbers' : 'The day in numbers'} value={which ?? ('' as Which)} onChange={press} of={sums} />}
            {isToday && shows('day') && canEdit && plan6 && minute !== undefined && <Mend a={plan6} api={api} minute={minute} meets={meets} />}
            {shows('day') && (isToday || ahead || slots.length > 0) && <DayHours day={day} today={today} now={now} meets={meets} api={api} waiting={[...due, ...(isToday ? late : [])].filter((j) => !j.t.time && !j.t.reminder)} held={held} />}
            <div className="d-spread" data-diary data-one={bare || undefined}>
              {!bare && (
                <div className="t-plan">
                  {isToday && which === null && <ForYourYes />}
                  {isToday && which === null && shows('brief') && <UpdateDue api={api} a={plan6} finished={finished} data={data} />}
                  {isToday && shows('tasks') && late.length > 0 && on('late') && (
                    <Part name="Late" count={late.length} acts={<>{which === 'late' && <Btn kind="quiet" onClick={() => A.openTasks('current', { when: 'late' })}>See them in Tasks</Btn>}{spread && <Btn disabled={!canEdit} title={`Each gets a day with room for it, the last on ${longDay(spread.last, today)}. The day it was due stays on it`} onClick={() => keepPlan(api, plan6!, spread.last, spread.keys, (n) => `${n === 1 ? 'It has' : `${n} tasks have`} a day with room for ${n === 1 ? 'it' : 'them'}, by ${longDay(spread.last, today)}.`)}>Give each a day</Btn>}{movable.length > 0 && <Btn kind="quiet" disabled={!canEdit} onClick={() => api.setDue(movable, today)}>{movable.length === 1 ? 'Move it to today' : 'Move them all to today'}</Btn>}</>}>
                      {tasks(late, 'Late', which === 'late' ? undefined : 6)}
                    </Part>
                  )}
                  {shows('tasks') && on('due') && (due.length > 0 || add) && (
                    <Part name={isToday ? 'For today' : ahead ? `For ${dueDayWords(day, today).replace('Tomorrow', 'tomorrow')}` : 'Still open from it'} count={due.length || undefined}>
                      {due.length > 0 && tasks(due, 'For the day')}
                      {add}
                    </Part>
                  )}
                  {shows('day') && on('meets') && <Meets day={day} today={today} meets={meets} minute={minute} />}
                  {fills && standing}
                  {which === 'look' && <NeedsLook cards={going.look} risks={risks} api={api} />}
                  {which === 'waiting' && <AllWaiting of={waits} today={today} />}
                  {which === 'done' && (isToday ? <DoneLately finished={finished} today={today} /> : <Done of={did} name="Done" />)}
                  {(which === 'made' || which === 'changed') && hub && <Written hub={hub} only={which} />}
                  {which === null && !isToday && !ahead && <Done of={did} name="Done" limit={8} />}
                  {which === null && !isToday && shows('activity') && hub && <Written hub={hub} />}
                  {!fills && told}
                </div>
              )}
              <div className="t-side">
                {hub && shows('note') && <DayNote key={day} iso={day} dayWords={longDay(day, today)} isToday={isToday} daily={hub.daily} canEdit={canEdit} />}
                {!fills && standing}
                {fills && told}
                {!ahead && <Habits day={day} today={today} />}
                {isToday && shows('activity') && <Since data={data} finished={finished} />}
                {isToday && shows('activity') && <OnThisDay day={day} />}
              </div>
            </div>
          </>
        )}
        <Keys of={[['←  →', 'another day'], ...(isToday ? [] : [['T', 'today'] as const]), ['↑  ↓', 'line to line'], ...(!back && shows('tasks') && (due.length || (isToday && late.length + soon.length)) ? TASK_KEYS : [])]} />
      </SheetPage>
    </div>
  );
}
