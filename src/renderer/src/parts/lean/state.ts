// How far back each note is leant: by its tab, kept here so the wheel, the keys, the line and the button all move the same thing.

import { useSyncExternalStore } from 'react';
import { LAST_STOP } from '../../../../shared/lean-stops';
import type { NotePlace } from '../types';

export interface At {
  x: number;
  y: number;
}
export interface Leaning {
  path: string;
  /** 0 is every word, 4 one line, and anywhere between. */
  level: number;
  /** Minutes there are to read it in; the level is then only where the scale stands. */
  minutes: number | null;
  /** The place in the window that stays where it is: under the pointer. null when a key or a button did it. */
  hold: At | null;
  /** Pieces opened by hand where they rested, until the scale moves. */
  opened: ReadonlySet<number>;
}

const NONE: ReadonlySet<number> = new Set();
const leaning = new Map<string, Leaning>();
const listeners = new Set<() => void>();
const say = () => listeners.forEach((fn) => fn());

/** The notes on sheets now, by tab, so a command can reach the page it is about. */
export const places = new Map<string, () => NotePlace>();

export const leaningOf = (tab: string): Leaning | undefined => leaning.get(tab);

/** To a level. Going to every word closes the page that was leant back; it lets go itself when it has (`letGo`). */
export function leanTo(tab: string, path: string, level: number, hold: At | null = null): void {
  const next = Math.min(LAST_STOP, Math.max(0, level));
  if (!next && !leaning.has(tab)) return;
  leaning.set(tab, { path, level: next, minutes: null, hold, opened: NONE });
  say();
}

/** So much further back; less than nothing leans in. */
export function leanBy(tab: string, path: string, by: number, hold: At): void {
  const to = (leaning.get(tab)?.level ?? 0) + by;
  // A notch that would end a hair from a stop ends on it.
  const stop = Math.round(to);
  leanTo(tab, path, Math.abs(to - stop) < 0.06 ? stop : to, hold);
}

/** To the next stop back, or the next one in. */
export function leanStep(tab: string, path: string, way: 1 | -1): void {
  const at = leaning.get(tab)?.level ?? 0;
  leanTo(tab, path, way > 0 ? Math.floor(at + 1.001) : Math.ceil(at - 1.001));
}

/** As much as can be read in so many minutes. */
export function leanFor(tab: string, path: string, minutes: number): void {
  leaning.set(tab, { path, level: leaning.get(tab)?.level || 1, minutes, hold: null, opened: NONE });
  say();
}

function put(tab: string, what: Partial<Leaning>): void {
  const at = leaning.get(tab);
  if (!at) return;
  leaning.set(tab, { ...at, ...what });
  say();
}

/** Where the scale stands for the minutes there are. */
export function standAt(tab: string, level: number): void {
  if (Math.abs((leaning.get(tab)?.level ?? level) - level) > 0.01) put(tab, { level });
}

/** Opens what rests from one piece up to but not including another, or folds it away again. */
export function openRest(tab: string, from: number, to: number): void {
  const next = new Set(leaning.get(tab)?.opened);
  const shut = next.has(from);
  for (let i = from; i < to; i++) if (shut) next.delete(i);
  else next.add(i);
  put(tab, { opened: next, hold: null });
}

export function letGo(tab: string): void {
  if (leaning.delete(tab)) say();
}

export const useLeaning = (tab: string): Leaning | undefined =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => leaning.get(tab),
  );
