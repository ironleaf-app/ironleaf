// Blocks of your own, tabs, and a table you can filter: what the window may ask for.

import type { BlockCode, BlockFound, BlockNote } from '../../shared/block-note';
import type { Ask, Hear } from './types';

export const makeApi = (ask: Ask, _hear: Hear) => ({
  /** The block of this name nearest a note, or the one that came with Ironleaf; null when there is none. */
  find: (name: string, from: string): Promise<BlockFound | null> => ask('make:find', name, from),
  /** Every block kept in the notes, and the ones that came with Ironleaf that aren't yet. */
  all: (): Promise<{ mine: BlockFound[]; ready: BlockFound[] }> => ask('make:all'),
  /** The person said this code may run on this PC. */
  allow: (code: BlockCode, name: string): Promise<void> => ask('make:allow', code, name),
  /** Written on this PC: kept in its note (or a new one) and let run. Gives back the note's path. */
  save: (path: string | null, name: string, note: BlockNote): Promise<string> => ask('make:save', path, name, note),
  /** One that came with Ironleaf, written to the Blocks folder the first time. */
  keep: (name: string): Promise<string | null> => ask('make:keep', name),
});
