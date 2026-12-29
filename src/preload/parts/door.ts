// The focus timer and its door, kept so a restart finds them as they were: what the window may ask for.

import type { Door } from '../../shared/door';
import type { Ask, Hear } from './types';

export const doorApi = (ask: Ask, _hear: Hear) => ({
  get: () => ask<Door>('door:get'),
  put: (door: Door) => ask<void>('door:put', door),
});
