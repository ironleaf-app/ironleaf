// The focus timer's state (src/shared/focus-timer.ts is the clock) and its door (src/shared/door.ts). One timer at a time,
// wherever the person is: the strip (components/tasks/FocusTimer.tsx) shows it, a task row's menu starts it, and the time
// spent is written to the task's line when it ends or is stopped. Both are kept, so a restart finds them as they were.

import { useSyncExternalStore } from 'react';
import { cameBack, isShut, NO_DOOR, type Door, type Soon } from '../../../shared/door';
import { focusSpent, pauseFocus, resumeFocus, startFocus, type FocusClock, type FocusTask } from '../../../shared/focus-timer';
import { minutesWords } from '../../../shared/task-plan';
import { showError, toast } from './store';

let door: Door = NO_DOOR;
/** The strip's own look at the door, asked for from somewhere else. */
let asked = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const hear = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

/** Told to everyone here and kept on the other side, which holds the desktop's own notices by it. */
function set(change: Partial<Door>): void {
  door = { ...door, ...change, seen: Date.now() };
  emit();
  void window.nv.door.put(door).catch(() => undefined);
}
export const useDoor = (): Door => useSyncExternalStore(hear, () => door);
export const useFocus = (): FocusClock | null => useSyncExternalStore(hear, () => door.clock);
/** Whether what arrives is to wait. */
export const useShut = (): boolean => useSyncExternalStore(hear, () => isShut(door, Date.now()));
export const useDoorAsked = (): [boolean, (on: boolean) => void] => [useSyncExternalStore(hear, () => asked), askDoor];
export function askDoor(on: boolean): void {
  asked = on;
  emit();
}

/** As it was left, when these notes were last open. */
export async function comeBack(): Promise<void> {
  const had = cameBack(await window.nv.door.get(), Date.now());
  if (had.clock) return set(had), lookAhead();
  door = had;
  emit();
}
/** Still running, for a restart to go on from. */
export const stillHere = (): void => void window.nv.door.put((door = { ...door, seen: Date.now() })).catch(() => undefined);

/** Today's meetings still to come, which are said whoever is shut out. */
export async function lookAhead(): Promise<void> {
  const soon = await window.nv.noticed.ask<Soon[]>('soon', '').catch(() => null);
  if (soon && door.clock) set({ soon });
}

/** A focus started on a task (one already running is stopped first, its time kept). The strip that appears says so. */
export async function startTaskFocus(task: FocusTask, minutes: number): Promise<void> {
  if (door.clock) await stopFocus();
  set({ clock: startFocus(task, minutes, Date.now()), open: false, soon: [], over: null });
  void lookAhead();
}

export function togglePause(): void {
  const c = door.clock;
  if (c) set({ clock: c.pausedAt === null ? pauseFocus(c, Date.now()) : resumeFocus(c, Date.now()) });
}
export const letIn = (names: string[]): void => set({ let: names });
export const openDoor = (open: boolean): void => set({ open });
/** Who came has been looked at. */
export const doneLooking = (): void => set({ over: null });

/** The timer stopped (or finished): the time spent added to the task's line. */
export async function stopFocus(finished = false): Promise<void> {
  const c = door.clock;
  if (!c) return;
  const now = Date.now();
  set({ clock: null, open: false, over: door.open ? null : { words: c.task.words, from: c.startedAt, to: now } });
  const spent = focusSpent(c, now);
  if (!spent) return void toast('Focus stopped. Under a minute, so nothing was written.');
  try {
    await window.nv.tasks.plan(c.task.path, c.task.line, c.task.text, 'spent', spent);
    toast(finished ? `Time’s up. ${minutesWords(spent)} written on “${c.task.words}”.` : `${minutesWords(spent)} written on “${c.task.words}”.`);
  } catch (e) {
    showError(e);
  }
}
