// The focus timer's state (3.1, 9 Dec 2026; src/shared/focus-timer.ts is the clock). One timer at a time, wherever
// the person is: the pill (components/tasks/FocusTimer.tsx) shows it, a task row's menu starts it, and the time spent
// is written to the task's line when it ends or is stopped.

import { useSyncExternalStore } from 'react';
import { focusSpent, pauseFocus, resumeFocus, startFocus, type FocusClock, type FocusTask } from '../../../shared/focus-timer';
import { minutesWords } from '../../../shared/task-plan';
import { showError, toast } from './store';

let clock: FocusClock | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useFocus(): FocusClock | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => clock,
  );
}

export function focusNow(): FocusClock | null {
  return clock;
}

/** A focus started on a task (one already running is stopped first, its time kept). */
export async function startTaskFocus(task: FocusTask, minutes: number): Promise<void> {
  if (clock) await stopFocus();
  clock = startFocus(task, minutes, Date.now());
  emit();
  toast(`Focus on “${task.words}” for ${minutesWords(clock.minutes)}.`);
}

export function togglePause(): void {
  if (!clock) return;
  clock = clock.pausedAt === null ? pauseFocus(clock, Date.now()) : resumeFocus(clock, Date.now());
  emit();
}

/** The timer stopped (or finished): the time spent added to the task's line. */
export async function stopFocus(finished = false): Promise<void> {
  const c = clock;
  if (!c) return;
  clock = null;
  emit();
  const spent = focusSpent(c, Date.now());
  if (!spent) return void toast('Focus stopped. Under a minute, so nothing was written.');
  try {
    await window.nv.tasks.plan(c.task.path, c.task.line, c.task.text, 'spent', spent);
    toast(finished ? `Time’s up. ${minutesWords(spent)} written on “${c.task.words}”.` : `${minutesWords(spent)} written on “${c.task.words}”.`);
  } catch (e) {
    showError(e);
  }
}
