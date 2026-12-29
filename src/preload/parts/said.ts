// What the notes already say that somebody would want told: what the window may ask for.

import type { Half } from '../../shared/half';
import type { WeekFacts } from '../../shared/again';
import type { Promised } from '../../shared/promised';
import type { Decided } from '../../shared/decided';
import type { RaiseItem } from '../../shared/raise';
import type { MovedSince, ThenNow } from '../../shared/then-now';
import type { TwoAnswers } from '../../shared/two-answers';
import type { Ask, Hear } from './types';

export const saidApi = (ask: Ask, _hear: Hear) => ({
  /** What the person said they would do and hasn't yet, soonest first. */
  promises: () => ask<Promised[]>('said:promises'),
  /** One fact, two answers: the latest first. */
  twoAnswers: () => ask<TwoAnswers[]>('said:two-answers'),
  /** A project as it was first agreed (or on a day since) against the project as it is. Null: no plan then, or no change. */
  thenNow: (path: string, from?: string) => ask<ThenNow | null>('said:then-now', path, from),
  /** What moved while nobody was here, from a day on. */
  movedSince: (from: string) => ask<MovedSince>('said:moved-since', from),
  /** The notes stopped in the middle of, where each was left and what it waits for. */
  half: () => ask<Half[]>('said:half'),
  /** What was settled and which days moved since a day, of one project or of all. */
  week: (since: string, project: string | null) => ask<Pick<WeekFacts, 'moved' | 'decided'>>('said:week', since, project),
  /** What there is to raise with whoever a note is with, or null when it is with nobody. */
  talk: (path: string) => ask<{ who: string[]; items: RaiseItem[] } | null>('said:talk', path),
  /** One more to raise, written on their card. */
  raise: (card: string, words: string) => ask<void>('said:raise', card, words),
  /** A question asked, with no line of its own to tick. */
  talked: (key: string, back?: boolean) => ask<void>('said:talked', key, back),
  /** What was settled before about what a paragraph is about. */
  decided: (path: string, words: string) => ask<Decided | null>('said:decided', path, words),
  /** Not about this: it isn't brought up again. */
  notThat: (key: string, back?: boolean) => ask<void>('said:not-that', key, back),
  /** Both are right, or it was said. `back`: ask again. */
  settle: (key: string, back?: boolean) => ask<void>('said:settle', key, back),
  /** Kept, or never one. `back`: after all. */
  gone: (key: string, back?: boolean) => ask<void>('said:gone', key, back),
});
