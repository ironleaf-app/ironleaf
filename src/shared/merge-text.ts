// Two sets of words on one note, put together (3.1 QA, 10 Dec 2026). A note open in two windows (a pop-out and the
// main window) each typed into, one straight after the other: the second window's save was based on words from
// before the first window's last change reached it, so it came back a conflict copy beside the note, and the words
// differed between the windows. When the two changes touch different places in the note, or both only add words at
// the same spot, both now land; when they change the same words, it is a conflict as before (both kept, nothing
// lost). Pure, so the tests drive it as it is.

/** The one stretch of `base` a change replaced, and what it put there. */
interface Edit {
  from: number;
  to: number;
  insert: string;
}

function editOf(base: string, next: string): Edit | null {
  if (base === next) return null;
  const max = Math.min(base.length, next.length);
  let start = 0;
  while (start < max && base.charCodeAt(start) === next.charCodeAt(start)) start++;
  let end = 0;
  while (end < max - start && base.charCodeAt(base.length - 1 - end) === next.charCodeAt(next.length - 1 - end)) end++;
  return { from: start, to: base.length - end, insert: next.slice(start, next.length - end) };
}

/**
 * Both changes made to `base`, or null when they touch the same place (a real conflict). `mine` is this window's
 * words, `theirs` what is on disk now. Each side counts as one change (the stretch from its first to its last
 * difference), so two changes far apart merge and two in the same stretch never guess.
 */
export function mergeEdits(base: string, mine: string, theirs: string): string | null {
  if (mine === theirs) return mine;
  const a = editOf(base, mine);
  const b = editOf(base, theirs);
  if (!a) return theirs;
  if (!b) return mine;
  // Both only typed, at the same spot (the usual case: words added at the end in one window, then in the other):
  // both kept, the words already on disk first, since they were typed first. Nothing is removed, so nothing is lost.
  // Only when the two can be told apart (3.1 round 5): when one side's words already hold the other's, both would say
  // them twice ("hellohello world"), and words with no space or line break between run together ("foobar"). Those
  // are a clash: both kept in a conflict copy, never guessed.
  if (a.from === a.to && b.from === b.to && a.from === b.from) {
    if (a.insert.startsWith(b.insert) || b.insert.startsWith(a.insert)) return null;
    if (!/\s$/.test(b.insert) && !/^\s/.test(a.insert)) return null;
    return base.slice(0, a.from) + b.insert + a.insert + base.slice(a.from);
  }
  // Otherwise strictly apart: one ends before the other starts. Changes that meet or overlap where something was
  // removed or replaced have no order to read, so they stay a conflict.
  const [first, second] = a.from <= b.from ? [a, b] : [b, a];
  if (first.to >= second.from) return null;
  return base.slice(0, first.from) + first.insert + base.slice(first.to, second.from) + second.insert + base.slice(second.to);
}
