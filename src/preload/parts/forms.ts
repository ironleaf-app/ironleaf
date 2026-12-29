// A PDF form filled from the notes: what the window may ask for.

import type { FormAnswer } from '../../shared/noticed/find/form';
import type { Ask, Hear } from './types';

export const formsApi = (ask: Ask, _hear: Hear) => ({
  /** What the AI makes of the boxes nothing was found for, each from a line of the notes. */
  look: (asked: string) => ask<Record<string, FormAnswer>>('forms:look', asked),
  stop: () => ask<void>('forms:stop'),
  /** Keeps the filled copy beside the form. */
  save: (path: string, data: Uint8Array) => ask<string>('forms:save', path, data),
});
