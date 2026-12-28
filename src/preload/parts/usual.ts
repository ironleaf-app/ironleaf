// What a project is missing, told by the finished ones like it: what the window may ask for.

import type { Ask, Hear } from './types';

export interface Usual {
  key: string;
  words: string;
  in: { path: string; name: string }[];
  of: number;
  after?: string;
  before?: number;
}

export const usualApi = (ask: Ask, _hear: Hear) => ({
  missing: (path: string) => ask<{ found: Usual[]; past: number }>('usual:missing', path),
  /** Has the AI compare it with them; how many it found. */
  look: (path: string) => ask<number>('usual:look', path),
  stop: () => ask<void>('usual:stop'),
  leave: (path: string, key: string) => ask<void>('usual:leave', path, key),
});
