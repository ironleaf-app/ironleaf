// Days that keep their meaning, Gone by, and Checked until: what the window may ask for.

import type { GoneLine } from '../../shared/gone-by';
import type { NoteDays } from '../../shared/written-on';
import type { Ask, Hear } from './types';

export const daysApi = (ask: Ask, hear: Hear) => ({
  /** When a note's lines were written, as far as is known, and whether its words changed since it was checked. */
  note: (path: string) => ask<{ days: NoteDays | null; changed: boolean }>('days:note', path),
  /** Every line that has gone by, the latest first. */
  gone: () => ask<GoneLine[]>('days:gone'),
  /** Puts a line aside for three months or for good; null brings it back. */
  aside: (path: string, key: string, until: 'rest' | 'never' | null) => ask<void>('days:aside', path, key, until),
  /** Remembers the words a note had when it was checked, so a change since can be told. */
  checked: (path: string, on: string, text: string) => ask<void>('days:checked', path, on, text),
  /** Your own name, when your notes say it. */
  me: () => ask<string | null>('days:me'),
  onChanged: (fn: () => void) => hear<void>('days:changed', fn),
});
