// Which steps of a project do nothing towards the sentence that says when it is done: what the window may ask for.

import type { Strays } from '../../shared/done-when';
import type { Ask, Hear } from './types';

export const servesApi = (ask: Ask, _hear: Hear) => ({
  /** Asks the AI, unless it was asked of the same steps before. */
  look: (path: string) => ask<Strays>('serves:look', path),
  stop: () => ask<void>('serves:stop'),
  belongs: (path: string, key: string, back = false) => ask<void>('serves:belongs', path, key, back),
});
