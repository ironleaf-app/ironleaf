// Try it in pencil, and Put it down: what the line, the keys and the menus run.

import type { Command } from '../../state/commands';
import { POPOUT } from '../../lib/popout';
import { openSingle } from '../../state/actions';
import { getWorkspace } from '../../state/layout';
import { activeGroup } from '../../state/workspace';
import { askPutDown } from './downs';
import { openTrial, projectInFront } from './open';

/** With nothing on the desk there is nothing to put down, only what was. */
const something = () => activeGroup(getWorkspace()).tabs.some((t) => t.type !== 'empty' && t.type !== 'put-down');

export const TRIAL_COMMANDS: Command[] = [
  { id: 'try-in-pencil', name: 'Try it in pencil', keywords: 'what if scenario try a change plan b simulate forecast late slip push back budget project', icon: 'pencil', run: () => openTrial(projectInFront()) },
  { id: 'put-down', name: 'Put this down', keywords: 'park pause save my desk interrupted back in a minute later clear the desk', hotkey: 'Mod+Alt+P', icon: 'pause', when: () => !POPOUT, run: () => (something() ? askPutDown() : openSingle('put-down', 'current')) },
  { id: 'put-down-page', name: 'What you put down', keywords: 'pick it up pick up resume where was i carry on parked paused put down', icon: 'play', run: () => openSingle('put-down', 'current') },
];

/** None: a try and a desk put down are kept beside the notes, so there is nothing for Insert to put in one. */
export const TRIAL_INSERTS: string[] = [];
