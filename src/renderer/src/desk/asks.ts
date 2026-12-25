// Questions to begin with, asked with one press: on the Ask page, and on the desk beside whatever is in front.

import { useEffect, useState } from 'react';
import { ASK_SETUP, dayFacts, type DayFacts } from '../../../shared/search-ask-87';
import { askInChat, setUpProjectsFromFolder } from '../state/chat';
import { focusLine } from './lineFocus';

/** The day as it stands, for questions that fit it. Nothing is read until it is wanted. */
export function useDayFacts(on: boolean): DayFacts | null {
  const [day, setDay] = useState<DayFacts | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void Promise.all([window.nv.today.data().catch(() => null), window.nv.calendar.today().catch(() => null)]).then(([today, calendar]) => live && setDay(dayFacts(today, calendar, Date.now())));
    return () => void (live = false);
  }, [on]);
  return day;
}

/** Asked as it stands, or put in the line when it wants finishing. */
export function begin(words: string, note?: string): void {
  if (words === ASK_SETUP) return void setUpProjectsFromFolder();
  if (words.endsWith('…')) return focusLine(words.slice(0, -1));
  askInChat(words, note);
}
