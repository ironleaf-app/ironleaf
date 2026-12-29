// Empty your head: what the window may ask for.

import type { HeadHomes, HeadItem, HeadSaid } from '../../shared/head';
import type { PictureFact } from '../../shared/photo/what';
import type { Ask, Hear } from './types';

export const headApi = (ask: Ask, _hear: Hear) => ({
  /** The notes that hold what has no project: today's, ideas, questions, shopping. */
  homes: () => ask<HeadHomes>('head:homes'),
  /** Puts every line where it goes, all of it or none. */
  put: (items: readonly HeadItem[], /** Words they were taken out of, kept whole as a note first. */ keep?: { title: string; text: string }, /** What a label says, for the page of the thing it is on or a new one. */ label?: { path?: string; title?: string; picture: string; facts: readonly PictureFact[] }) => ask<{ id: string; words: string; places: { path: string; name: string; n: number }[] }>('head:put', items, keep, label),
  /** What the AI would call each line, by its place on the page. */
  check: (lines: readonly { line: number; text: string }[]) => ask<Record<number, HeadSaid>>('head:check', lines),
  stop: () => ask<void>('head:stop'),
  undo: (id: string) => ask<void>('head:undo', id),
});
