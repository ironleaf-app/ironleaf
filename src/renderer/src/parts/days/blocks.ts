// Days that keep their meaning has no block of its own: its words are found in the lines as they are written (editor.ts, readMarks.ts).

import type { BlockMaker } from '../types';

export const DAYS_BLOCKS: Record<string, BlockMaker> = {};
