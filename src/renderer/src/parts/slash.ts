// What / offers from the parts.

import type { SlashItem } from '../editor/slash';
import { LEAN_SLASH } from './lean/slash';
import { SUMS_SLASH } from './sums/slash';
import { PEN_SLASH } from './pen/slash';
import { STORY_SLASH } from './story/slash';
import { SEND_SLASH } from './send/slash';
import { DAYS_SLASH } from './days/slash';
import { TRIAL_SLASH } from './trial/slash';
import { MAKE_SLASH } from './make/slash';
import { FIGURE_SLASH } from './figure/slash';

export const PART_SLASH: SlashItem[] = [...FIGURE_SLASH, ...LEAN_SLASH, ...SUMS_SLASH, ...PEN_SLASH, ...STORY_SLASH, ...SEND_SLASH, ...DAYS_SLASH, ...TRIAL_SLASH, ...MAKE_SLASH];
