// The last day somebody was here, kept on this PC, so that coming back after days away is known. Only a press or a key counts:
// a window left open is nobody.

import { useSyncExternalStore } from 'react';
import { awayBetween } from '../../../../shared/back';
import { daysApart, isoOf } from '../../../../shared/hub';
import { holidayOn } from '../../../../shared/holidays';
import { readDay } from '../../../../shared/timeline';
import { readSaid } from './ahead';

const LAST = 'nv:here';
const BACK = 'nv:back';
export interface Back {
  from: string;
  to: string;
  /** The day of coming back. */
  on: string;
  /** The whole day was asked for. */
  whole?: boolean;
}
const listeners = new Set<() => void>();
const read = (): Back | null => { try { const b = JSON.parse(localStorage.getItem(BACK) ?? 'null') as Back | null; return b?.from && b.to && b.on ? b : null; } catch { return null; } };
let back: Back | null = read();
const keep = (b: Back | null) => { back = b; if (b) localStorage.setItem(BACK, JSON.stringify(b)); else localStorage.removeItem(BACK); listeners.forEach((l) => l()); };

/** Looks at the last day here against today. */
function look(): void {
  const today = isoOf(Date.now());
  const last = localStorage.getItem(LAST);
  if (last === today || back?.on === today) return;
  const works = readSaid().works ?? [1, 2, 3, 4, 5];
  const gap = awayBetween(last, today, works, (iso) => { const d = readDay(iso); return d !== null && !!holidayOn(d); });
  if (gap) keep({ ...gap, on: today });
  // The day after coming back it is over.
  else if (back && daysApart(back.on, today) > 1) keep(null);
}
let marked = '';
function mark(): void {
  const today = isoOf(Date.now());
  if (marked === today) return;
  look();
  marked = today;
  localStorage.setItem(LAST, today);
}
look();
for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, mark, { capture: true, passive: true });
window.addEventListener('focus', look);

export const wholeDay = (whole: boolean): void => { if (back) keep({ ...back, whole }); };
export const useBack = (): Back | null => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => back);
