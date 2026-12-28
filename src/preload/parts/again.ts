// The next one like it: what the window may ask for.

import type { Ask, Hear } from './types';

export interface NextNote {
  key: string;
  name: string;
  next: string;
  beat: string;
  title: string;
  open: string[];
  last: { path: string; title: string };
}

export const againApi = (ask: Ask, _hear: Hear) => ({
  /** What comes in step and is due about now. */
  due: () => ask<NextNote[]>('again:due'),
  /** Makes the next one, begun from the last few: of a run, or of what a note is one of. */
  start: (of: { key: string } | { path: string }) => ask<{ path: string; made: boolean; from: number; open: number }>('again:start', of),
  undo: (path: string, text: string) => ask<void>('again:undo', path, text),
  /** Not wanted: for that day, or ever. */
  leave: (key: string, day: string | null) => ask<void>('again:leave', key, day),
});
