// A will for your notes: what the window may ask for.

import type { WillPart, WillPerson, WillStands } from '../../shared/will';
import type { Ask, Hear } from './types';

export const willApi = (ask: Ask, hear: Hear) => ({
  read: () => ask<WillStands>('will:read'),
  count: (gets: WillPart[]) => ask<{ notes: number; files: number }>('will:count', gets),
  from: (name: string) => ask<void>('will:from', name),
  save: (person: WillPerson) => ask<void>('will:save', person),
  off: (id: string) => ask<void>('will:off', id),
  back: (id: string) => ask<void>('will:back', id),
  words: (id: string) => ask<string | null>('will:words', id),
  moved: (from: string, to: string) => ask<void>('will:moved', from, to),
  /** Asks where, and writes the one file; null when nowhere was chosen. */
  seal: (id: string) => ask<{ file: string; words: string; kept: boolean; notes: number; files: number; left: string[] } | null>('will:seal', id),
  onChanged: (fn: () => void) => hear('will:changed', fn),
});
