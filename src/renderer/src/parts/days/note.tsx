// Days that keep their meaning, and Checked until: what they add to a note's sheet and to its menu.

import { lazy, useEffect } from 'react';
import { prefs, savePrefs, showError, usePrefs } from '../../state/store';
import type { NotePart, NotePlace } from '../types';
import { CheckedAbove, CheckedHead } from './Check';
import { checkMenu } from './checking';
import { tell } from './known';

const Tip = lazy(() => import('./Tip'));

function DayWords(at: NotePlace) {
  const on = usePrefs().dayWords;
  // The page being written hears of the switch here.
  useEffect(tell, [on]);
  return on ? <Tip {...at} /> : null;
}

export const daysNote: NotePart = {
  Above: CheckedAbove,
  Head: CheckedHead,
  Over: DayWords,
  menu: ({ path, canEdit }) => ({
    view: [{ label: 'Say which day was meant', icon: 'calendar', checked: prefs().dayWords, run: () => void savePrefs({ dayWords: !prefs().dayWords }).catch(showError) }],
    page: [checkMenu(path, canEdit)],
  }),
};
