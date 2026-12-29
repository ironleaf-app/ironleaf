// Meetings still going past the end they were meant to have: said with a press, for today only. The recorder says it by
// itself for the one it is recording.

import { useSyncExternalStore } from 'react';

const KEEP = 'nv:ran';
export interface Ran {
  day: string;
  /** By meeting, the minute it runs to. */
  to: Readonly<Record<string, number>>;
}
const NONE: Ran = { day: '', to: {} };
const listeners = new Set<() => void>();
let ran: Ran | null = null;
function read(): Ran {
  if (ran) return ran;
  try {
    const v = JSON.parse(localStorage.getItem(KEEP) ?? 'null') as Ran | null;
    ran = v && typeof v.day === 'string' && v.to && typeof v.to === 'object' ? v : NONE;
  } catch {
    ran = NONE;
  }
  return ran;
}
/** `to` null: it ended when it was meant to after all. */
export function runsTo(day: string, id: string, to: number | null): void {
  const had = read();
  const next = { ...(had.day === day ? had.to : {}) };
  if (to === null) delete next[id];
  else next[id] = to;
  ran = { day, to: next };
  localStorage.setItem(KEEP, JSON.stringify(ran));
  listeners.forEach((l) => l());
}
/** Said from the meeting itself: another quarter of an hour from now. */
export const goesOn = (day: string, id: string, minute: number): void => runsTo(day, id, Math.ceil(minute / 5) * 5 + 15);
/** Whether it makes sense to ask: it is about to end, or did not long ago. */
export const mayGoOn = (m: { at: { to: number } | null; meant?: number }, minute: number): boolean => !!m.at && minute >= m.at.to - 5 && minute < m.at.to + 45;
export const useRan = (): Ran => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), read);
