// What later notes say about the questions still open: what the window may ask for.

import type { Ask, Hear } from './types';

export interface OpenQuestion {
  path: string;
  line: number;
  raw: string;
  what: string;
  day: string;
}
export interface FoundAnswer {
  path: string;
  raw: string;
  answer: string;
  by: { path: string; title: string; day: string; line: number; words: string };
}

export const answersApi = (ask: Ask, _hear: Hear) => ({
  /** What was found before and still stands. */
  found: (of: readonly OpenQuestion[]) => ask<FoundAnswer[]>('answers:found', of),
  /** Has the AI read the lines that may answer them. */
  look: (of: readonly OpenQuestion[]) => ask<{ found: FoundAnswer[]; asked: number }>('answers:look', of),
  stop: () => ask<void>('answers:stop'),
  /** That isn't the answer. */
  no: (f: FoundAnswer) => ask<void>('answers:no', f),
});
