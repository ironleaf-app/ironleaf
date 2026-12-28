// A focus timer on one task (3.1, 9 Dec 2026): pure, so the pill (src/renderer/src/components/tasks/FocusTimer.tsx)
// and the tests (tests/task-plan.test.mjs) read one clock. The time spent lands on the task's line as
// "[spent:: 25m]" (src/shared/task-plan.ts addSpent).

export interface FocusTask {
  path: string;
  line: number;
  /** The words after the box, to find the line again. */
  text: string;
  /** The words to show. */
  words: string;
}

export interface FocusClock {
  task: FocusTask;
  /** When it started (ms). */
  startedAt: number;
  /** How long it is set for (minutes). */
  minutes: number;
  /** When it was paused (ms), or null while it runs. */
  pausedAt: number | null;
  /** Paused time so far (ms). */
  pausedMs: number;
}

export const FOCUS_LENGTHS = [15, 25, 45, 60];
export const FOCUS_DEFAULT = 25;

export function startFocus(task: FocusTask, minutes: number, now: number): FocusClock {
  const m = Math.min(240, Math.max(1, Math.round(minutes) || FOCUS_DEFAULT));
  return { task, startedAt: now, minutes: m, pausedAt: null, pausedMs: 0 };
}

/** Time on the task so far (ms), pauses left out. */
export function focusElapsed(c: FocusClock, now: number): number {
  const until = c.pausedAt ?? now;
  return Math.max(0, until - c.startedAt - c.pausedMs);
}

/** Time left (ms), never below nothing. */
export function focusLeft(c: FocusClock, now: number): number {
  return Math.max(0, c.minutes * 60_000 - focusElapsed(c, now));
}

export function pauseFocus(c: FocusClock, now: number): FocusClock {
  return c.pausedAt === null ? { ...c, pausedAt: now } : c;
}

export function resumeFocus(c: FocusClock, now: number): FocusClock {
  return c.pausedAt === null ? c : { ...c, pausedMs: c.pausedMs + (now - c.pausedAt), pausedAt: null };
}

/** Whole minutes to write as spent: rounded, at least 1 once half a minute has gone, 0 before. */
export function focusSpent(c: FocusClock, now: number): number {
  const ms = Math.min(focusElapsed(c, now), c.minutes * 60_000);
  if (ms < 30_000) return 0;
  return Math.max(1, Math.round(ms / 60_000));
}

/** "24:59", "1:02:03". */
export function clockText(ms: number): string {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}
