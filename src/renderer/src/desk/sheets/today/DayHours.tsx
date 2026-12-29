// The day as a ruler on Today: its meetings, the tasks that have a time, and what is free between. A task is dropped on
// the time it is to be done, or put there from the free stretch itself, or from its own menu.

import { useEffect, useMemo, useRef, useState } from 'react';
import { freeTimes, howLong, TASK_LENGTH, timeText } from '../../../../../shared/day-hours';
import { timeMinutes } from '../../../../../shared/clock';
import { doneWords } from '../../../../../shared/tasks';
import { prompt } from '../../../components/Dialogs';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { findCardTask, readTaskDrag, setTaskDrag, TASK_CARD_MIME } from '../../../lib/taskCards';
import * as A from '../../../state/actions';
import { openMeetingNoteFor } from '../../../state/noteTypes';
import { showError } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { clockOf, Hours, type Slot } from '../../kit/figures';
import { keysFree } from '../../kit/keys';
import type { Job, JobsApi } from '../../work/jobs';
import type { MeetingsView } from '../meetings/data';
import { NewMeeting } from '../meetings/New';
import { addFor } from './add';
import { goesOn, mayGoOn, runsTo } from './ran';
import { minuteOf, type DayMeet } from './useDay';

const idOf = (t: { path: string; line: number }) => `${t.path}:${t.line}`;
export const liftJob = (e: React.DragEvent, j: Job) => setTaskDrag(e.dataTransfer, { path: j.t.path, line: j.t.line, text: j.t.text, words: j.info.title || j.t.words, done: j.t.done });

/** What is on the ruler: meetings at a time, and the day's own tasks that have one. */
export function useSlots(day: string, meets: readonly DayMeet[], api: JobsApi, now: number | undefined): Slot[] {
  const { jobs, data } = api;
  return useMemo(() => {
    const at = (time: string, length?: number) => {
      const from = timeMinutes(time)!;
      return { from, to: Math.min(24 * 60, from + (length ?? TASK_LENGTH)) };
    };
    const timed = (jobs ?? []).filter((j) => j.t.due === day && j.t.time && j.info.ownership === 'mine');
    return [
      ...meets.flatMap((m): Slot[] => (m.at && !m.event?.free ? [{ id: m.id, ...m.at, name: m.name, say: m.is === 'now' ? 'On now' : m.ends ? howLong(m.at.to - m.at.from) : undefined, is: m.is === 'over' ? 'done' : m.is === 'now' ? 'now' : undefined }] : [])),
      ...timed.map((j): Slot => {
        const span = at(j.t.time!, j.t.length ?? undefined);
        return { id: idOf(j.t), ...span, name: j.info.title || j.t.words, say: j.t.length ? howLong(j.t.length) : undefined, task: true, is: api.ticked.get(j.t.key) ? 'done' : now !== undefined && span.to <= now ? 'late' : undefined };
      }),
      ...(data?.tasks ?? []).filter((t) => t.done && t.due === day && t.time).map((t): Slot => ({ id: idOf(t), ...at(t.time!, t.length ?? undefined), name: doneWords(t.words), task: true, is: 'done' })),
    ];
  }, [day, meets, jobs, data, now, api.ticked]);
}

/** Where a day still has room, from now on. */
export function freeIn(slots: readonly Slot[], now?: number) {
  return freeTimes(slots, Math.max(8 * 60, now === undefined ? 0 : Math.ceil(now / 15) * 15), 18 * 60);
}

/** `waiting`: tasks with no time yet, to put in a free stretch. `held`: one is being carried. */
export function DayHours({ day, today, now, meets, api, waiting, held }: { day: string; today: string; now: number; meets: readonly DayMeet[]; api: JobsApi; waiting: readonly Job[]; held: boolean }) {
  const minute = day === today ? minuteOf(now) : undefined;
  const slots = useSlots(day, meets, api, minute);
  const root = useRef<HTMLDivElement>(null);
  // A task put somewhere from the keys keeps them, so it can be moved on from there.
  const [follow, setFollow] = useState<string | null>(null);
  const [meeting, setMeeting] = useState<number | null>(null);
  const { data: view } = useWork<MeetingsView>('meetings', 'model', [], meeting !== null);
  const open = day >= today && api.canEdit;
  useEffect(() => {
    if (!follow) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-slot="${CSS.escape(follow)}"]`);
    if (!el) return;
    if (keysFree(root.current)) el.focus();
    setFollow(null);
  }, [slots, follow]);
  const put = (t: Job['t'], at: number) => {
    setFollow(idOf(t));
    api.setDue([t], day, timeText(at));
  };
  const jobOf = (id: string) => (api.jobs ?? []).find((j) => idOf(j.t) === id);
  const meetOf = (id: string) => meets.find((m) => m.id === id);
  const start = async (at: number) => {
    const words = await prompt(`What is at ${clockOf(at)}?`, { ok: 'Put it there', placeholder: 'Ring the electrician' });
    if (words?.trim()) await addFor(words, day, today, at);
  };
  const fill = (from: number, to: number, el: HTMLElement) =>
    openMenu(el, [
      { heading: `Free from ${clockOf(from)} to ${clockOf(to)}` },
      ...waiting.slice(0, 9).map((j): MenuItem => ({ label: j.info.title || j.t.words, icon: 'task', run: () => put(j.t, from) })),
      { separator: true },
      { label: 'Something new', icon: 'plus', run: () => void start(from) },
      { label: 'A meeting', icon: 'people', run: () => setMeeting(from) },
    ]);
  const openIt = (id: string, e: React.MouseEvent) => {
    const m = meetOf(id);
    if (m) return m.path ? A.openPath(m.path, { where: A.whereOf(e) }) : void openMeetingNoteFor(m.event!, day).catch(showError);
    const t = jobOf(id)?.t ?? api.data?.tasks.find((x) => idOf(x) === id);
    if (t) A.openAtLine(t.path, t.line, A.whereOf(e));
  };
  const menu = (id: string): MenuItem[] => {
    const j = jobOf(id);
    if (j) return [{ label: 'Take its time off', icon: 'close', disabled: !api.canEdit, run: () => api.setDue([j.t], day, null) }, { separator: true }, ...api.menu(j)];
    const m = meetOf(id);
    return [
      ...(m && minute !== undefined && m.is !== 'next' ? [{ label: m.is === 'now' && m.meant !== undefined ? 'Another 15 minutes' : 'It is still going', icon: 'clock' as const, disabled: !mayGoOn(m, minute), run: () => goesOn(day, m.id, minute) }] : []),
      ...(m?.meant !== undefined ? [{ label: 'It ended on time', icon: 'undo' as const, run: () => runsTo(day, m.id, null) }] : []),
      { label: m?.path ? 'Open its note' : 'Take notes', icon: 'forward', disabled: !m, run: () => m && (m.path ? A.openPath(m.path) : void openMeetingNoteFor(m.event!, day).catch(showError)) },
    ];
  };
  return (
    <div ref={root}>
      <Hours
        name="The day, hour by hour"
        of={slots}
        now={minute}
        held={held}
        onOpen={openIt}
        menu={menu}
        onFree={open ? fill : undefined}
        takes={(e) => e.dataTransfer.types.includes(TASK_CARD_MIME)}
        onDrop={open ? (at, e) => {
          const from = readTaskDrag(e.dataTransfer);
          const t = from && findCardTask(api.data?.tasks ?? [], from);
          if (t && !t.done) put(t, at);
        } : undefined}
        onLift={open ? (id, e) => { const j = jobOf(id); if (j) liftJob(e, j); } : undefined}
        onMove={open ? (id, at) => { const j = jobOf(id); if (j) put(j.t, at); } : undefined}
      />
      {meeting !== null && view && <NewMeeting view={view} at={{ day, time: clockOf(meeting) }} stay onClose={() => setMeeting(null)} />}
    </div>
  );
}
