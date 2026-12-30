// SPDX-License-Identifier: AGPL-3.0-or-later
// The paper a note is written on: ruled, squared or dotted, white or tinted. Kept as two of the note's own details,
// `paper lines: ruled` and `paper colour: cream`.

export const PAPER_LINES = [
  { id: 'plain', name: 'Plain' },
  { id: 'ruled', name: 'Ruled' },
  { id: 'narrow', name: 'Narrow ruled' },
  { id: 'squared', name: 'Squared' },
  { id: 'dotted', name: 'Dotted' },
] as const;
export const PAPER_COLOURS = [
  { id: 'white', name: 'White' },
  { id: 'cream', name: 'Cream' },
  { id: 'yellow', name: 'Yellow' },
  { id: 'green', name: 'Green' },
  { id: 'blue', name: 'Blue' },
  { id: 'grey', name: 'Grey' },
] as const;
export type PaperLines = (typeof PAPER_LINES)[number]['id'];
export type PaperColour = (typeof PAPER_COLOURS)[number]['id'];

export const LINES_KEY = 'paper lines';
export const COLOUR_KEY = 'paper colour';

export interface PaperLook {
  lines: PaperLines;
  colour: PaperColour;
}
export const PLAIN: PaperLook = { lines: 'plain', colour: 'white' };

const said = (head: string, key: string): string => {
  const line = new RegExp(`^${key.replace(' ', '[ _-]')}[ \\t]*:[ \\t]*(["']?)([a-z ]{1,24})\\1[ \\t]*$`, 'im').exec(head);
  return line ? line[2].trim().toLowerCase() : '';
};

/** What the note's own details say. Anything they don't say, or say in a way we don't know, is plain and white. */
export function paperLook(text: string): PaperLook {
  if (!text.startsWith('---')) return PLAIN;
  const end = text.slice(0, 20_000).search(/\n(?:---|\.\.\.)[ \t]*\r?(?:\n|$)/);
  if (end < 0) return PLAIN;
  const head = text.slice(0, end + 1).replace(/\r/g, '');
  // A page laid out freely has paper of its own.
  if (said(head, 'page') === 'free') return PLAIN;
  const [lines, colour] = [said(head, LINES_KEY).replace(/ ruled$/, ''), said(head, COLOUR_KEY) || said(head, 'paper color')];
  return { lines: PAPER_LINES.find((l) => l.id === lines)?.id ?? 'plain', colour: PAPER_COLOURS.find((c) => c.id === (colour === 'gray' ? 'grey' : colour))?.id ?? 'white' };
}

/** A paper kept in the settings: whatever isn't one is plain and white. */
export function cleanLook(v: unknown): PaperLook {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<PaperLook>;
  return { lines: PAPER_LINES.find((l) => l.id === o.lines)?.id ?? 'plain', colour: PAPER_COLOURS.find((c) => c.id === o.colour)?.id ?? 'white' };
}

/** What a new note begins with to be on this paper. */
export function paperStart(look: PaperLook): string {
  const said = Object.entries(lookDetails(look)).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}\n`);
  return said.length ? `---\n${said.join('')}---\n` : '';
}

/** The details to write: a plain white page needs none. */
export const lookDetails = (look: PaperLook): Record<string, string | undefined> => ({
  [LINES_KEY]: look.lines === 'plain' ? undefined : look.lines === 'narrow' ? 'narrow ruled' : look.lines,
  [COLOUR_KEY]: look.colour === 'white' ? undefined : look.colour,
});

/**
 * The heights the rules are drawn at, down a page from `top` to `bottom`: one under every row of words, exactly, and the
 * space between, above and below ruled as evenly as it divides. `rows` are the feet of the letters, in order.
 */
export function rulesAt(rows: readonly number[], pitch: number, top: number, bottom: number): number[] {
  const out: number[] = [];
  if (!(pitch > 2) || !(bottom > top) || (bottom - top) / pitch > 20_000) return out;
  if (!rows.length) {
    for (let y = top + pitch; y < bottom; y += pitch) out.push(y);
    return out;
  }
  for (let y = rows[0] - pitch; y > top; y -= pitch) out.unshift(y);
  rows.forEach((y, i) => {
    const was = rows[i - 1];
    if (was !== undefined) {
      const steps = Math.round((y - was) / pitch);
      for (let n = 1; n < steps; n++) out.push(was + ((y - was) * n) / steps);
      if (y - was < 1) return;
    }
    out.push(y);
  });
  for (let y = rows[rows.length - 1] + pitch; y < bottom; y += pitch) out.push(y);
  return out;
}
