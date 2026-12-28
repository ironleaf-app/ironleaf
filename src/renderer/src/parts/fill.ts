// What comes alive on a drawn page once it is in the window.

import { fillLean } from './lean/fill';
import { fillSums } from './sums/fill';
import { fillPen } from './pen/fill';
import { fillStory } from './story/fill';
import { fillSend } from './send/fill';
import { fillDays } from './days/fill';
import { fillTrial } from './trial/fill';
import { fillMake } from './make/fill';
import { fillFigure } from './figure/fill';

/** Resolves when what paper has to wait for is drawn. */
export function fillParts(root: HTMLElement, depth: number): Promise<void> {
  fillLean(root, depth);
  fillSums(root, depth);
  const drawn = fillPen(root, depth);
  fillStory(root, depth);
  fillSend(root, depth);
  fillDays(root, depth);
  fillTrial(root, depth);
  fillMake(root, depth);
  return Promise.all([drawn, fillFigure(root, depth)]).then(() => undefined);
}
