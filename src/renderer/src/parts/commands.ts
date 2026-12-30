// Every part's commands, in the order they are listed.

import type { Command } from '../state/commands';
import { LEAN_COMMANDS, LEAN_INSERTS } from './lean/commands';
import { SUMS_COMMANDS, SUMS_INSERTS } from './sums/commands';
import { PEN_COMMANDS, PEN_INSERTS } from './pen/commands';
import { STORY_COMMANDS, STORY_INSERTS } from './story/commands';
import { SEND_COMMANDS, SEND_INSERTS } from './send/commands';
import { DAYS_COMMANDS, DAYS_INSERTS } from './days/commands';
import { TRIAL_COMMANDS, TRIAL_INSERTS } from './trial/commands';
import { MAKE_COMMANDS, MAKE_INSERTS } from './make/commands';
import { AGAIN_COMMANDS } from './again/commands';
import { CARRY_COMMANDS } from './carry/commands';
import { MONEY_COMMANDS } from './money/commands';
import { MARGIN_COMMANDS } from './margins/commands';
import { BEFORE_COMMANDS } from './before/commands';
import { BACK_COMMANDS } from './back/commands';
import { VOICE_COMMANDS } from './voice/commands';
import { READER_COMMANDS } from './readers/commands';
import { MEETS_COMMANDS } from './meets/commands';
import { DAY_COMMANDS } from './day/commands';
import { FIGURE_COMMANDS, FIGURE_INSERTS } from './figure/commands';
import { NOTICED_COMMANDS } from './noticed/commands';
import { WAYS_COMMANDS } from './ways/commands';
import { NOTEBOOK_COMMANDS } from './notebooks/commands';

export const PART_COMMANDS: Command[] = [...NOTEBOOK_COMMANDS, ...MONEY_COMMANDS, ...FIGURE_COMMANDS, ...CARRY_COMMANDS, ...AGAIN_COMMANDS, ...LEAN_COMMANDS, ...SUMS_COMMANDS, ...PEN_COMMANDS, ...STORY_COMMANDS, ...SEND_COMMANDS, ...DAYS_COMMANDS, ...TRIAL_COMMANDS, ...MAKE_COMMANDS, ...NOTICED_COMMANDS, ...MARGIN_COMMANDS, ...BACK_COMMANDS, ...VOICE_COMMANDS, ...READER_COMMANDS, ...BEFORE_COMMANDS, ...MEETS_COMMANDS, ...DAY_COMMANDS, ...WAYS_COMMANDS];
export const PART_INSERTS: string[] = [...FIGURE_INSERTS, ...LEAN_INSERTS, ...SUMS_INSERTS, ...PEN_INSERTS, ...STORY_INSERTS, ...SEND_INSERTS, ...DAYS_INSERTS, ...TRIAL_INSERTS, ...MAKE_INSERTS];
