// How the parts read on a drawn page.

import type { MarkdownIt } from 'markdown-it';
import type { ReadPart } from './types';
import { leanRead } from './lean/read';
import { sumsRead } from './sums/read';
import { penRead } from './pen/read';
import { storyRead } from './story/read';
import { sendRead } from './send/read';
import { daysRead } from './days/read';
import { trialRead } from './trial/read';
import { makeRead } from './make/read';
import { figureRead } from './figure/read';

const READS: readonly ReadPart[] = [leanRead, sumsRead, penRead, storyRead, sendRead, daysRead, trialRead, makeRead, figureRead];

export const PART_FENCES: NonNullable<ReadPart['fences']> = Object.assign({}, ...READS.map((r) => r.fences ?? {}));
export const partWordRules = (md: MarkdownIt): void => READS.forEach((r) => r.words?.(md));
