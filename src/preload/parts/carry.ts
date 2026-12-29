// Carry it through: a day that moved, and the other places that still say the old one. What the window may ask for.

import type { Carry, CarryChange, Moved } from '../../shared/carry';
import type { Ask, Hear } from './types';

export const carryApi = (ask: Ask, hear: Hear) => ({
  /** Days that moved and are still said the old way somewhere, the latest first. */
  waiting: () => ask<Carry[]>('carry:waiting'),
  /** The days that moved just now. */
  latest: () => ask<Carry[]>('carry:latest'),
  /** Leaves the other places as they are. */
  leave: (moved: Moved) => ask<void>('carry:leave', moved),
  /** Changes lines that still say what they said. Gives back what was changed, so it can be taken back. */
  put: (changes: readonly CarryChange[]) => ask<{ did: CarryChange[]; left: number }>('carry:put', changes),
  /** A day moved just now, and it is said elsewhere. */
  /** `at`: when the change was written. */
  onFound: (fn: (at: number) => void) => hear<number>('carry:found', fn),
  onChanged: (fn: () => void) => hear<void>('carry:changed', fn),
});
