// SPDX-License-Identifier: AGPL-3.0-or-later
// Taking back one press and nothing else: what was written in the note since stays. Pure; tests/meetings-more.test.mjs.

/** The note without what a press wrote, `was` turned into `next`; null when those words have themselves been changed since,
 *  or stand in it twice, so nobody can tell which to take out. */
export function takenBack(now: string, was: string, next: string): string | null {
  if (now === next) return was;
  let a = 0;
  while (a < was.length && a < next.length && was[a] === next[a]) a++;
  let z = 0;
  while (z < was.length - a && z < next.length - a && was[was.length - 1 - z] === next[next.length - 1 - z]) z++;
  // Whole lines, so that a word or two put in is found where it was put and nowhere else.
  const from = next.lastIndexOf('\n', a - 1) + 1;
  const rest = next.indexOf('\n', next.length - z);
  const to = rest < 0 ? next.length : rest;
  const wrote = next.slice(from, to);
  const at = now.indexOf(wrote);
  if (!wrote.trim() || at < 0 || now.indexOf(wrote, at + 1) >= 0) return null;
  return now.slice(0, at) + was.slice(from, was.length - (next.length - to)) + now.slice(at + wrote.length);
}
