// Working numbers, answers typed with =, graphs and solving: what the window may ask for.

import type { NamedNumber, Near, NoteSet, Written } from '../../shared/sums-api';
import type { Ask, Hear } from './types';

export const sumsApi = (ask: Ask, _hear: Hear) => ({
  /** The notes with working numbers that this one's stand on, or are used by; `extra` are notes its unsaved words name. */
  near: (path: string, extra: string[] = []) => ask<Near>('sums:near', path, extra),
  /** Every number with a name, in any note. */
  named: () => ask<NamedNumber[]>('sums:named'),
  /** Writes numbers in notes that aren't open, and says which it could. */
  write: (sets: NoteSet[]) => ask<Written>('sums:write', sets),
  back: (id: string) => ask<Written>('sums:back', id),
});
