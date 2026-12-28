// Figures: how one reads on a drawn page. The words are kept beside the drawing, which live.ts puts in once it is in a window.

import type { ReadPart } from '../types';

export const figureRead: ReadPart = {
  fences: { figure: (source, line, esc, info) => `<figure class="x-fig" data-line="${line}" data-src="${esc(source)}" data-info="${esc((info ?? '').replace(/^figure\s*/i, ''))}"></figure>` },
};
