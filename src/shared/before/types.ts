// SPDX-License-Identifier: AGPL-3.0-or-later
// What the two sides of the app say to each other about a page on its way to somebody.

import type { Knows } from './asks';

/** The page as it stands in the window: it may not be saved yet. */
export interface BeforePage {
  /** Its note; '' for a letter that is only being written. */
  path: string;
  title: string;
  text: string;
  /** Whom it is for, once somebody has said. */
  who?: string | null;
}
export interface BeforeKnows extends Knows {
  /** Everybody it may be for. */
  known: string[];
}
export interface BeforeAnswer {
  path: string;
  title: string;
  day: string;
  line: number;
  /** The line as it was said, and as it would go into the page. */
  words: string;
  put: string;
}
export interface BeforeAsk {
  q: string;
  /** The sentence it comes out of, by its key. */
  at: string;
  answer: BeforeAnswer | null;
}
export interface BeforeCloser {
  /** The sentence to put first, by its key. */
  first: string | null;
  asks: BeforeAsk[];
}

/** A page whose back has the words looked for, and the lines they are in. */
export interface BackHit {
  path: string;
  title: string;
  lines: string[];
}
