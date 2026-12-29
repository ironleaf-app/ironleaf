// SPDX-License-Identifier: AGPL-3.0-or-later
// Letters put in place of others in a page. Pure.

export interface Changing {
  from: number;
  /** The same as `from`: nothing is taken. */
  to: number;
  words: string;
}
export const changed = (text: string, ...all: readonly Changing[]): string =>
  all.toSorted((a, b) => b.from - a.from || b.to - a.to).reduce((t, c) => t.slice(0, c.from) + c.words + t.slice(c.to), text);
