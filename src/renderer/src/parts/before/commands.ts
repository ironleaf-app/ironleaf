// Before it goes: what the line, the keys and the menus run.

import type { Command } from '../../state/commands';
import { beforeItGoes } from './open';

export const BEFORE_COMMANDS: Command[] = [
  { id: 'before-it-goes', name: 'Before it goes', keywords: 'check before sending share review what will they ask questions say the hard part first bury buried shorter proofread reader', icon: 'send', note: true, outward: true, run: (c) => c.path && beforeItGoes(c.path) },
];
