// SPDX-License-Identifier: AGPL-3.0-or-later
// A line of a Markdown table: where one cell ends and the next begins. A bar written "\|" is part of the words, and the
// bar of a [[note|name]] belongs to the link, as people write it. Every reader of a table splits its lines here, so a
// page, what is published and what is sent all have the same cells.

const LINK = /\[\[[^[\]\n]*\]\]/g;

/** Where the bars stand that part one cell from the next, the two outer ones as well. */
export function barsOf(line: string): number[] {
  const inLink = [...line.matchAll(LINK)].map((m) => [m.index, m.index + m[0].length] as const);
  const out: number[] = [];
  for (let i = line.indexOf('|'); i >= 0; i = line.indexOf('|', i + 1)) if (line[i - 1] !== '\\' && !inLink.some(([a, b]) => i > a && i < b)) out.push(i);
  return out;
}

/** The cells as written, to be written back: "\|" kept, and the bar in a link given one. */
export function splitRow(line: string): string[] {
  const s = line.trim();
  const bars = barsOf(s);
  const cuts = [...(bars[0] === 0 ? [] : [-1]), ...bars];
  if (cuts.length < 2 || cuts.at(-1) !== s.length - 1) cuts.push(s.length);
  return cuts.slice(1).map((at, i) => s.slice(cuts[i] + 1, at).trim().replace(LINK, (l) => l.replace(/(?<!\\)\|/g, '\\|')));
}

/** The cells as they read. */
export const rowCells = (line: string): string[] => splitRow(line).map((c) => c.replace(/\\\|/g, '|').trim());
