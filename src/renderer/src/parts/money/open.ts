// A slip of what is noticed, opened by hand: its reading is asked for there and then, about the project or the thing named.

import { ASKED } from './asked';
import { openSlip } from '../noticed/open';
import { showError, toast } from '../../state/store';

/** Opens a slip on what one of the readings says. `nothing` is said when there is nothing to open. */
export async function openAsked(what: keyof typeof ASKED, about = '', nothing = 'There is nothing to go by yet.'): Promise<void> {
  try {
    const got = await window.nv.noticed.ask(what, about);
    if (!got || (Array.isArray(got) && !got.length)) return toast(nothing);
    const words = ASKED[what];
    openSlip({ key: `${what}\n${about}`, by: what, words, rank: 0, on: [], about: [about], from: [], acts: [] }, { is: 'slip', label: words, slip: what, with: got }, document.activeElement instanceof HTMLElement ? document.activeElement : null);
  } catch (e) {
    showError(e);
  }
}
