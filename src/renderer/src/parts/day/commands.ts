// The day: what is started by hand from anywhere.

import type { Command } from '../../state/commands';
import { beforeLeaving } from './leave';
import { readMeTheWeek } from './week';

export const DAY_COMMANDS: Command[] = [
  { id: 'read-week', name: 'Read me the week', keywords: 'aloud listen voice weekly summary hear spoken late coming decided waiting', icon: 'audio', run: () => void readMeTheWeek() },
  { id: 'before-leaving', name: 'What to take with me today', keywords: 'before you leave the house door bring pack carry return papers out trip meeting', icon: 'forward', run: () => void beforeLeaving() },
];
