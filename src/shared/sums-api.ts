// What the window and the side that reads files say to each other about working numbers.

import type { NumberText, Sheet } from './sums';

/** One number of a closed note, written anew. `was` is what must still stand there, or the note is left alone. */
export interface NumberSet {
  i: number;
  was: NumberText;
  now: NumberText;
}
export interface NoteSet {
  path: string;
  numbers: NumberSet[];
}
export interface Written {
  /** To put them back with. */
  id: string;
  done: string[];
  left: { path: string; why: string }[];
}
export interface NamedNumber {
  path: string;
  title: string;
  name: string;
  written: string;
}
export type Near = Sheet[];
