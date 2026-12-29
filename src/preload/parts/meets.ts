// Meetings against what the notes already settled, and long notes: what the window may ask for.

import type { Against } from '../../shared/meets/against';
import type { Ran } from '../../shared/meets/agenda-clock';
import type { Stage } from '../../shared/meets/turned';
import type { Heard } from '../../shared/meets/stood';
import type { Stale } from '../../shared/meets/summary';
import type { Ask, Hear } from './types';

export const meetsApi = (ask: Ask, _hear: Hear) => ({
  /** The lines of a meeting's note, or of what is being said in it, that go against something settled. `ask`: some are only
   *  half sure, and an AI could judge. */
  against: (path: string, text: string) => ask<{ of: Against[]; ask: boolean }>('meets:against', path, text),
  /** Has the AI judge those. True: it found one, so ask again. */
  judge: (path: string, text: string) => ask<boolean>('meets:against-judge', path, text),
  /** Those two are about different things. `back`: after all. */
  notSame: (key: string, back?: boolean) => ask<void>('meets:not-same', key, back),
  /** How the time went on its agenda, and the minutes each thing took the last time, by its words. */
  clock: (path: string) => ask<{ ran: Ran | null; last: Record<string, number> }>('meets:clock', path),
  keepClock: (path: string, ran: Ran) => ask<void>('meets:clock-keep', path, ran),
  /** One subject through time, oldest first. `ask`: an AI could look for a turn the words alone don't show. */
  turned: (subject: string, from: string) => ask<{ stages: Stage[]; ask: boolean }>('meets:turned', subject, from),
  turnedAsk: (subject: string, from: string) => ask<Stage[]>('meets:turned-ask', subject, from),
  /** Where the summary at a note's top no longer holds, with the line as it was and as it is. */
  summary: (path: string, text: string) => ask<Stale[]>('meets:summary', path, text),
  /** It still holds. `back`: after all, look again. */
  holds: (path: string, key: string, back?: boolean) => ask<void>('meets:summary-holds', path, key, back),
  /** The sentence said again by the AI; null when there is none or it can't. */
  summaryFix: (path: string, of: Stale) => ask<string | null>('meets:summary-fix', path, of),
  /** Who wanted each decision of these meetings and who didn't, where they say so and its line doesn't yet. */
  stood: (paths: readonly string[]) => ask<Heard[]>('meets:stood', paths),
  moved: (from: string, to: string) => ask<void>('meets:moved', from, to),
});
