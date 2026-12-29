// Money, facts and the home: what the line and the menus run.

import type { Command } from '../../state/commands';
import { currentProject } from '../../state/templates';
import { openAsked } from './open';

export const MONEY_COMMANDS: Command[] = [
  { id: 'took', name: 'What the last ones like it took', keywords: 'finished projects cost price promise how long days hours money before estimate past similar quote', icon: 'history', when: () => !!currentProject(), run: () => void openAsked('took', currentProject()!) },
  { id: 'delay-cost', name: 'What a delay costs', keywords: 'late project week running costs hire rent overrun money', icon: 'history', when: () => !!currentProject(), run: () => void openAsked('delay', currentProject()!, 'It isn’t running late, or its notes don’t say what it pays while it runs.') },
];
