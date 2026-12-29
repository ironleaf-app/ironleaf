// SPDX-License-Identifier: AGPL-3.0-or-later
// What is said about a page made for one reader.

import type { PageChange } from './changed';

export interface ReaderKnown {
  name: string;
  is?: string;
  /** The page already made for them from this one. */
  made?: string;
}
export interface ReaderMade {
  path: string;
  text: string;
  /** Lines it has, lines that stayed behind, and those of them that looked like your own side's. */
  put: number;
  left: number;
  ours: number;
  /** Lines the AI never got to. */
  missed?: number;
  /** No AI chose them: every line is there. */
  whole?: true;
}
export interface PageMoved {
  path: string;
  title: string;
  changes: PageChange[];
}
