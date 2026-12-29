// The next one like it: what the window may ask for.

import type { Voiced, Drafted, WeekFacts } from '../../shared/again';
import type { Ask, Hear } from './types';

export interface NextNote {
  key: string;
  name: string;
  next: string;
  beat: string;
  title: string;
  open: string[];
  last: { path: string; title: string; day: string };
  /** It tells how things went, so it can be written from the week. */
  update: { project: string | null; days: number } | null;
}

export const againApi = (ask: Ask, _hear: Hear) => ({
  /** What comes in step and is due about now. */
  due: () => ask<NextNote[]>('again:due'),
  /** Makes the next one, begun from the last few: of a run, or of what a note is one of. */
  start: (of: { key: string; week?: WeekFacts } | { path: string }) => ask<{ path: string; made: boolean; from: number; open: number; put?: Drafted['put'] }>('again:start', of),
  /** A drafted update put the way its last ones are put, by the AI: the new words, to be written by the window. */
  voice: (path: string, text: string) => ask<Voiced>('again:voice', path, text),
  voiceStop: () => ask<void>('again:voice-stop'),
  undo: (path: string, text: string) => ask<void>('again:undo', path, text),
  /** Not wanted: for that day, or ever. */
  leave: (key: string, day: string | null) => ask<void>('again:leave', key, day),
});
