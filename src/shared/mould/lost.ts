// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether anything somebody wrote has gone. The words of a page before a change are looked for in what there is after it,
// wherever they now stand, so moving and reshaping can be told from losing. Pure.

/** The words of a line, without the marks around them. */
const wordsOf = (line: string): string[] =>
  line
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // The number of a point is its place, not a word.
    .replace(/^(\s*)\d+[.)](?=\s|$)/, '$1- ')
    // A tick is a mark, and a link to a heading follows the heading.
    .replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[.\]\s/, '$1')
    .replace(/\[\[[^\]|]*#[^\]|]*\|?/g, ' ')
    .toLowerCase()
    .normalize('NFKC')
    .match(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu) ?? [];

/** The lines that say something no longer said anywhere, as they were written. A heading is a name, and naming is somebody's
 *  own choice: only what stands under it is looked for. */
export function lostLines(was: string, now: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const w of now.flatMap((t) => wordsOf(t))) left.set(w, (left.get(w) ?? 0) + 1);
  const out: string[] = [];
  let fence = false;
  const all = was.replace(/\r\n/g, '\n').split('\n');
  for (const [i, whole] of all.entries()) {
    // What a table calls its first column has no place in a list made of it.
    const line = whole.includes('|') && /^\s*\|?\s*:?-+:?\s*(?:\|[-\s:|]*)?$/.test(all[i + 1] ?? '') ? whole.replace(/^\s*\|?[^|]*\|/, '|') : whole;
    if (/^\s*(?:`{3,}|~{3,})/.test(line)) {
      fence = !fence;
      continue;
    }
    if (!fence && /^ {0,3}#{1,6}\s/.test(line)) continue;
    let gone = false;
    for (const w of wordsOf(line)) {
      const n = left.get(w) ?? 0;
      if (n > 0) left.set(w, n - 1);
      else gone = true;
    }
    if (gone && whole.trim()) out.push(whole.trim());
  }
  return out;
}
