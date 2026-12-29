// What the AI has read: what the window may ask for.

import type { SeenItem, SeenRow } from '../../shared/ai-seen';
import type { Ask, Hear } from './types';

export const seenApi = (ask: Ask, hear: Hear) => ({
  /** Every note and file an assistant or another program has read, the newest first, and since when it is written down. */
  all: () => ask<{ since: number; rows: SeenRow[] }>('seen:all'),
  /** What one note was read for. */
  one: (path: string) => ask<SeenItem | null>('seen:one', path),
  /** Keeps a note from every AI, or lets it be read again. */
  never: (path: string, on: boolean) => ask<void>('seen:never', path, on),
  moved: (from: string, to: string) => ask<void>('seen:moved', from, to),
  forget: () => ask<void>('seen:forget'),
  onChanged: (fn: () => void) => hear('seen:changed', fn),
});
