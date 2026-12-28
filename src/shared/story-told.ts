// What the window is told about a note's lines, and what it says of a paste.

import type { LineStory } from './line-story';
import type { Pasted } from './line-source';

export interface NoteTold {
  /** The oldest copy the stories go back to; null when the note has none. */
  oldest: number | null;
  copies: number;
  /** When the note's file last changed, for one with no copies. */
  changed: number | null;
  /** One for each line of the words that were asked about; null for an empty line. */
  of: (LineStory | null)[];
  pasted: Pasted[];
}

/** Words that came in with a paste: a mark for each line that is mostly theirs (src/shared/line-source.ts). */
export interface PasteSeen {
  lines: string[];
  /** The note they were copied in, when that was one of yours. */
  note?: string;
}

/** Several notes put back as they were, which one Undo takes back. */
export interface PutBack {
  /** For the Undo; null when nothing was put back. */
  id: string | null;
  /** The notes that went back, and the ones that couldn't. */
  done: string[];
  failed: { path: string; why: string }[];
}
export interface Undone {
  /** Notes made again by putting them back: they go to the bin. */
  made: string[];
  /** Notes changed since, which stay as they are. */
  kept: string[];
}
