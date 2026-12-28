// SPDX-License-Identifier: AGPL-3.0-or-later
// The blocks that come with Ironleaf, whole. Each is written as somebody would write their own, with nothing they can't use.

import type { BlockCode, BlockNote } from '../block-note';
import { colours } from './colours';
import { countdown } from './countdown';
import { decision } from './decision';
import { habits } from './habits';
import { loan } from './loan';
import { mood } from './mood';
import { READY_NAMES } from './names';
import { score } from './score';
import { timer } from './timer';
import { wheel } from './wheel';
import { who } from './who';

const CODE: Record<string, BlockCode> = { Countdown: countdown, Habits: habits, Decision: decision, Score: score, Timer: timer, 'Loan or savings': loan, Colours: colours, Mood: mood, 'Who brings what': who, Wheel: wheel };

export const READY_BLOCKS: readonly (BlockNote & { name: string })[] = READY_NAMES.map(({ name, about, starts }) => ({ name, about, starts, ...CODE[name] }));

export const readyBlock = (name: string): (BlockNote & { name: string }) | null => READY_BLOCKS.find((b) => b.name.toLowerCase() === name.trim().toLowerCase()) ?? null;
