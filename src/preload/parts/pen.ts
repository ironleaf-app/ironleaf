// Ink on a note: what the window may ask for.

import type { Ask, Hear } from './types';

export const penApi = (ask: Ask, _hear: Hear) => ({
  /** The words of a note's ink file; null when nothing is drawn on it. */
  read: (note: string) => ask<string | null>('pen:read', note),
  /** Keeps the ink, or with null takes its file away. */
  write: (note: string, text: string | null) => ask<void>('pen:write', note, text),
});
