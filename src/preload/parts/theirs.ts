// What the notes know of somebody about to be written to, and a message kept until a better moment.

import type { Letter } from '../../shared/letters';
import type { CalendarDay, Theirs } from '../../shared/theirs/reader';
import type { Ask, Hear } from './types';

export const theirsApi = (ask: Ask, _hear: Hear) => ({
  /** How they like things, when they are away and the time where they are. `days`: what is in the calendar. */
  of: (who: string, days: readonly CalendarDay[]) => ask<Theirs | null>('theirs:of', who, days),
  /** Keeps a message as a note with a reminder in it. */
  keep: (letter: Letter, at: number, folder: string) => ask<{ path: string; text: string }>('theirs:keep', letter, at, folder),
  /** Takes back a note made by `keep`, or one line put in a note, unless it has changed since. */
  unkeep: (path: string, was: string) => ask<boolean>('theirs:unkeep', path, was),
  /** Puts what they like on their own page. Null when it is there already, or they have no page. */
  like: (who: string, words: string) => ask<{ path: string; line: string } | null>('theirs:like', who, words),
});
