// SPDX-License-Identifier: AGPL-3.0-or-later
export * from './spec';
export * from './skin';
export { toSvg, firstLine, headAt, type Drawing, type Ink, type WordsInk, Sheet } from './ink';
export { drawFigure, missing } from './draw';
export { readFigure, writeFigure, fromGrid, gridAt, amount, whenIs, spanIs, plainWords, numberCols, FIGURE_LANG, type Grid } from './text';
export { bare, figureBlock, shownAs, waysToShow } from './block';
export { figurePage } from './page';
export { FIGURE_SAMPLES } from './samples';
export { learn, widthOf, wrap } from './measure';
export { findFigures, fromMermaid, kindsOf, others, turned, type FoundFigure } from './find';
