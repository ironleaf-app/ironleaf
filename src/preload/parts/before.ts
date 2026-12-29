// Before it goes: what the window may ask about a page on its way to somebody.

import type { Cut } from '../../shared/before/shorter';
import type { BackHit, BeforeCloser, BeforeKnows, BeforePage } from '../../shared/before/types';
import type { Ask, Hear } from './types';

export const beforeApi = (ask: Ask, _hear: Hear) => ({
  /** What the notes know that bears on it: no AI. */
  know: (p: BeforePage) => ask<BeforeKnows | null>('before:know', p),
  /** The AI reads it as its reader will. */
  closer: (p: BeforePage) => ask<BeforeCloser>('before:closer', p),
  /** The AI goes through its lines: which to keep, drop or put shorter. */
  shorter: (p: BeforePage) => ask<Cut[]>('before:shorter', p),
  /** Pages with these words on their back. */
  backs: (words: string) => ask<BackHit[]>('before:backs', words),
  stop: () => ask<void>('before:stop'),
  /** These words as a note of their own, beside the one they came from. */
  copy: (p: BeforePage, name: string) => ask<string | null>('before:copy', p, name),
});
