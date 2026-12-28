// SPDX-License-Identifier: AGPL-3.0-or-later
// Markdown runs the lines of a paragraph together. People write "09:12 first call" under "09:15 second call" and mean two
// lines. Told apart from a paragraph an editor broke at its edge, whose lines are all long but the last. Pure.

const BEGUN = /^(?:\*\*[^*]{2,70}\*\*\s*:?$|\d{1,2}[:.]\d{2}\b|(?:day|week|step|stage|phase|part|item)\s+\d|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|[^:.!?]{2,28}:\s)/i;
export function ownLines(lines: readonly string[]): boolean {
  const said = lines.map((l) => l.trim()).filter(Boolean);
  return said.length > 1 && (said.slice(0, -1).some((t) => t.length < 45) || said.filter((t) => BEGUN.test(t)).length > said.length / 2);
}
