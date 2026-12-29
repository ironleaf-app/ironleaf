// What is noticed in the notes without being asked: what the window may ask for.

import type { Hours, NoticedBy } from '../../shared/noticed';
import type { Ask, Hear } from './types';

export const noticedApi = (ask: Ask, _hear: Hear) => ({
  /** Everything there is to notice, the most worth seeing first. `hours`: the time somebody said they have. */
  all: (hours?: Hours) => ask<NoticedBy[]>('noticed:all', hours),
  /** Not this one. `back`: after all. */
  not: (key: string, back?: boolean) => ask<void>('noticed:not', key, back),
  /** Not this kind any more. `on`: again. */
  off: (id: string, on?: boolean) => ask<void>('noticed:off', id, on),
  /** What one of the readings says about one thing (shared/noticed/asks), asked for by hand. */
  ask: <T>(what: string, about?: string) => ask<T | null>('noticed:ask', what, about),
  /** Every kind there is, and whether it is looked for. */
  kinds: () => ask<{ id: string; name: string; on: boolean }[]>('noticed:kinds'),
});
