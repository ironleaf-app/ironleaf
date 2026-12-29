// A talk put in order (src/main/parts/spoken.ts).

import type { Ask, Hear } from './types';

export const spokenApi = (ask: Ask, _hear: Hear) => ({
  /** Which sentences go together and in what order, by number. */
  order: (path: string, sentences: string) => ask<string>('spoken:order', path, sentences),
  stop: () => ask<void>('spoken:stop'),
});
