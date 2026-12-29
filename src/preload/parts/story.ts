// Where a line came from, and Rewind: what the window may ask for.

import type { Library } from '../../shared/rewind';
import type { NoteTold, PasteSeen, PutBack, Undone } from '../../shared/story-told';
import type { Standing } from '../../shared/stood';
import type { Ask, Hear } from './types';

export const storyApi = (ask: Ask, hear: Hear) => ({
  /** The story of each line of a note, for its words as they are on the page. */
  note: (path: string, text: string) => ask<NoteTold>('story:note', path, text),
  /** What a line an AI wrote stands on: its words now first, then as they were before. */
  stands: (path: string, wordings: string[]) => ask<Standing>('story:stands', path, wordings),
  /** Lines that came in with a paste: where from is read from the clipboard and kept on this PC. */
  pasted: (path: string, seen: PasteSeen) => ask<void>('story:pasted', path, seen),
  /** Every note's copies, by time, for Rewind. */
  library: () => ask<Library | null>('story:library'),
  /** What a note said in one of its copies. */
  read: (path: string, at: number) => ask<string>('story:read', path, at),
  putBack: (items: { path: string; at: number }[]) => ask<PutBack>('story:put-back', items),
  undo: (id: string) => ask<Undone>('story:undo', id),
  /** A copy made into a note of its own; its path. */
  copyOut: (path: string, at: number, name: string) => ask<string>('story:copy-out', path, at, name),
  /** A copy was kept, or the first reading of them all is done. */
  onChanged: (fn: () => void) => hear<void>('story:changed', fn),
});
