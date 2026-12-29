// What today needs with you, asked for by its line on Today or by hand: read as it stands now, with where each was last seen.

import type { Leaving } from '../../../../shared/noticed/day/leave';
import { showError, toast } from '../../state/store';
import { openSlip } from '../noticed/open';

export async function beforeLeaving(): Promise<void> {
  const back = document.activeElement as HTMLElement | null;
  try {
    const of = await window.nv.noticed.ask<Leaving>('leave');
    if (!of?.take.length) return toast(of ? 'Nothing written for today says to bring anything.' : 'Nothing still to come today is written down as being somewhere else.');
    openSlip({ by: 'leave', key: 'leave', words: 'Before you leave', rank: 0, on: [], about: [], from: of.take.map((t) => t.from), acts: [] }, { is: 'slip', label: '', slip: 'leave', with: of }, back);
  } catch (e) {
    showError(e);
  }
}
