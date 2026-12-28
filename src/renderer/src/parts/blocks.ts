// The parts' ``` blocks, drawn while writing.

import type { BlockMaker } from './types';
import { LEAN_BLOCKS } from './lean/blocks';
import { SUMS_BLOCKS } from './sums/blocks';
import { PEN_BLOCKS } from './pen/blocks';
import { STORY_BLOCKS } from './story/blocks';
import { SEND_BLOCKS } from './send/blocks';
import { DAYS_BLOCKS } from './days/blocks';
import { TRIAL_BLOCKS } from './trial/blocks';
import { MAKE_BLOCKS } from './make/blocks';
import { FIGURE_BLOCKS } from './figure/blocks';

export const PART_BLOCKS: Record<string, BlockMaker> = { ...LEAN_BLOCKS, ...SUMS_BLOCKS, ...PEN_BLOCKS, ...STORY_BLOCKS, ...SEND_BLOCKS, ...DAYS_BLOCKS, ...TRIAL_BLOCKS, ...MAKE_BLOCKS, ...FIGURE_BLOCKS };
