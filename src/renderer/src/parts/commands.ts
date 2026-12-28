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
import { FIGURE_COMMANDS, FIGURE_INSERTS } from './figure/commands';

export const PART_COMMANDS: Command[] = [...FIGURE_COMMANDS, ...CARRY_COMMANDS, ...AGAIN_COMMANDS, ...LEAN_COMMANDS, ...SUMS_COMMANDS, ...PEN_COMMANDS, ...STORY_COMMANDS, ...SEND_COMMANDS, ...DAYS_COMMANDS, ...TRIAL_COMMANDS, ...MAKE_COMMANDS];
export const PART_INSERTS: string[] = [...FIGURE_INSERTS, ...LEAN_INSERTS, ...SUMS_INSERTS, ...PEN_INSERTS, ...STORY_INSERTS, ...SEND_INSERTS, ...DAYS_INSERTS, ...TRIAL_INSERTS, ...MAKE_INSERTS];
