// Meetings and long notes, as the line and the menus run them.

import type { Command } from '../../state/commands';
import { askBeside } from './beside';
import { splitNote } from './split';
import { askStood } from './stood';
import { askTurned } from './turned';

export const MEETS_COMMANDS: Command[] = [
  {
    id: 'two-notes',
    name: 'Two notes side by side, only what differs',
    keywords: 'compare diff difference versions two notes against each other disagree which is right same',
    icon: 'splitRight',
    run: (c) => void askBeside(c.tab.type === 'note' ? c.path ?? undefined : undefined, 'beside'),
  },
  {
    id: 'split-note',
    name: 'Divide this note by its subjects',
    keywords: 'split a long note into several notes come apart too long three subjects separate break up',
    icon: 'layers',
    run: (c) => void splitNote(c.tab.type === 'note' ? c.path : null),
  },
  {
    id: 'who-spoke-for-it',
    name: 'Who spoke for this decision',
    keywords: 'who wanted it who was against dissent objection disagreed voted for and against why decision reasons minutes',
    icon: 'people',
    run: (c) => void askStood(c.tab.type === 'note' ? c.tab.id : null),
  },
  {
    id: 'how-it-changed',
    name: 'How this changed',
    keywords: 'what changed my mind changed your mind through time over time used to think thought before opinion turned decision history of a subject',
    icon: 'history',
    run: (c) => void askTurned(c.tab.type === 'note' ? c.tab.id : null),
  },
];
