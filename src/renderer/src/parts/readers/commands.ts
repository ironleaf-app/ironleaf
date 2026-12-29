// One page, another reader: what the line and the keys run.

import type { Command } from '../../state/commands';
import { getState } from '../../state/store';
import { makeOneFor } from './open';

export const READER_COMMANDS: Command[] = [
  { id: 'make-one-for', name: 'Make one for somebody…', keywords: 'reader version audience for client customer builder plain summary same page another person sister copy', icon: 'person', note: true, when: () => getState().canEdit, run: ({ path }) => path && makeOneFor(path) },
];
