// The week read out: asked for from Today, the weekly review or a command, and read on a small bar over the desk.

import { useSyncExternalStore } from 'react';
import type { WeekSaid } from '../../../../shared/noticed/day/week';
import type { Well } from '../../../../shared/noticed/day/went-well';
import { isReading, readAloud } from '../../lib/ironleafAi';
import { showError, toast } from '../../state/store';
import { openSlip } from '../noticed/open';

let told: WeekSaid | null = null;
const heard = new Set<() => void>();
const set = (next: WeekSaid | null) => ((told = next), heard.forEach((h) => h()));
export const useWeekSaid = (): WeekSaid | null => useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => told);
export const stopWeek = (): void => set(null);

export async function readMeTheWeek(): Promise<void> {
  try {
    // One voice at a time.
    if (isReading()) await readAloud('');
    const got = await window.nv.noticed.ask<WeekSaid>('week');
    if (got) set(got);
  } catch (e) {
    showError(e);
  }
}

/** What went well since a day, to send to somebody. The review keeps it in its own note. */
export async function showWell(from: string): Promise<void> {
  try {
    const of = await window.nv.noticed.ask<Well[]>('well', from);
    if (!of?.length) return toast('Nothing finished this week stands out yet. Something long, late or waited for will, once it is ticked.');
    openSlip({ by: 'went-well', key: 'went-well', words: 'What went well', rank: 0, on: [], about: [], from: of.map((w) => w.from), acts: [] }, { is: 'slip', label: '', slip: 'went-well', with: { of, from } }, document.activeElement as HTMLElement | null);
  } catch (e) {
    showError(e);
  }
}
