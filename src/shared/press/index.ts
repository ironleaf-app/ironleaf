// SPDX-License-Identifier: AGPL-3.0-or-later
// Design: a note made into something to hand over, in any of its kinds and styles (docs/DESIGN.md).

export { storyOf, figuresIn, wordsOf, type Story, type Part, type Block, type FigureBlock, type TableBlock, type Run } from './story';
export { STYLES, STYLE_SHELVES, styleOf, dressed, FACES, type Style, type FaceId } from './styles';
export { KINDS, KIND_SHELVES, kindOf, type DocKind } from './kinds';
export { makePages } from './make';
export { orderOf, planOf, partWords, figureId } from './plan';
export { pageSvg, printHtml, faceRules, facesOf } from './html';
export { styleChip } from './chip';
export { SAMPLE } from './sample';
export { sayFigure } from './say';
export { fitsFor, type Fit } from './fits';
export { askDesign, outlineOf, pressSystem, pressAsk, readSuggestion, type Suggestion } from './ask';
export { lumped, sectioned, type Section } from './sections';
export { cleanRecipe, PLAIN_RECIPE } from './recipe';
export { savesAs, FILES, isFileKind, type FileKind } from './files';
export type { Made, Page, Recipe, MakeExtra, Check, DesignInput } from './made';
