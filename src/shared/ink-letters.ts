// SPDX-License-Identifier: AGPL-3.0-or-later
// Which letter on a drawn page is which letter of the note as written: the marks (**, [[, the address of a link) are in
// the file and not on the page, and a few letters are on the page and not in the file.

/** Marks and tags blanked out, letter for letter, so what is left is what the page shows. */
const bare = (written: string): string =>
  written.replace(/<[^<>\n]{0,300}>|\]\([^)\n]{0,2000}\)|\[\[[^\]|\n]{0,400}\||==|\*\*|~~|`/g, (m) => '\u0000'.repeat(m.length));

const LOOK = 60;

/** For each letter written, where on the page it stands (or where it would, for a mark); one more at the end. */
export function lettersOf(written: string, shown: string): Int32Array {
  const from = bare(written);
  const out = new Int32Array(written.length + 1);
  let at = 0;
  for (let i = 0; i < from.length; i++) {
    out[i] = at;
    const c = from[i];
    if (c === '\u0000') continue;
    if (c === shown[at]) {
      at++;
      continue;
    }
    const space = /\s/.test(c);
    if (space && /\s/.test(shown[at] ?? '')) {
      at++;
      continue;
    }
    if (space) continue;
    // Out of step: the nearest place ahead on the page where this and the next letters agree again.
    const next = from.slice(i, i + 4);
    const ahead = shown.slice(at, at + LOOK).indexOf(next);
    if (ahead > 0 && next.length === 4 && !next.includes('\u0000')) {
      at += ahead;
      out[i] = at++;
    }
  }
  out[written.length] = at;
  return out;
}

/** The other way: the letter written that stands at `at` on the page. */
export function writtenAt(letters: Int32Array, at: number): number {
  let [lo, hi] = [0, letters.length - 1];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (letters[mid] < at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
