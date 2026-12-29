// Carry it through: what the line and the menus run.

import type { Command } from '../../state/commands';
import { openCarryWaiting } from './carry';

export const CARRY_COMMANDS: Command[] = [
  { id: 'carry', name: 'Carry a change through', keywords: 'moved day figure price rate amount total sum old date still says changed deadline rescheduled update everywhere other places new day', icon: 'calendar', run: () => void openCarryWaiting() },
];
