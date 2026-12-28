// The next one like it: what the line and the menus run.

import type { Command } from '../../state/commands';

export const AGAIN_COMMANDS: Command[] = [
  { id: 'again', name: 'Start the next one like this', keywords: 'recurring repeat weekly monthly again same as last time previous meeting note copy template next in series', icon: 'forward', note: true, run: (c) => void (c.path && import('./again').then((m) => m.startLike(c.path!))) },
];
