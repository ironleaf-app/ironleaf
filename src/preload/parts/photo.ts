// A picture read by an AI that can see: what the window may ask for.

import type { PictureSays } from '../../shared/photo/what';
import type { Ask, Hear } from './types';

export const photoApi = (ask: Ask, _hear: Hear) => ({
  /** Whether the AI chosen can look at a picture. */
  sees: () => ask<boolean>('photo:sees'),
  look: (path: string) => ask<PictureSays>('photo:look', path),
  stop: () => ask<void>('photo:stop'),
});
