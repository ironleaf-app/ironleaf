// A page of a PDF put into a note, `![[plan.pdf#page=2]]`, as it stands on a drawn page. Pure and light: Reading,
// previews, embeds and tests all load it.

import type { ReadPart } from '../types';

export const penRead: ReadPart = {};

/** The page a link to a PDF asks for, or null when it asks for the whole of it. */
export function pdfPageOf(part: string | undefined): number | null {
  const m = /^page=(\d{1,5})$/i.exec(part?.trim() ?? '');
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

/** The box fill.ts draws the page in. `esc` makes a value safe inside HTML. */
export const pdfPageBox = (file: string, page: number, esc: (s: string) => string): string => `<span class="x-pen-pdf" data-file="${esc(file)}" data-page="${page}"></span>`;
