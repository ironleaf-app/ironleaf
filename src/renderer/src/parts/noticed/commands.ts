// What is noticed, begun by hand: only what nobody has to wait to be asked.

import type { Command } from '../../state/commands';
import { getState } from '../../state/store';
import { titleOf } from '../../state/actions';
import { currentProject } from '../../state/templates';
import { openSlip } from './open';

/** The one sentence that says when the open project is finished. */
function sayDoneWhen(): void {
  const path = currentProject();
  if (!path) return;
  const name = getState().byPath.get(path)?.label ?? titleOf(path);
  const act = { is: 'slip' as const, label: 'Say when', slip: 'done-when', with: { path, name } };
  openSlip({ by: 'done-when', key: `done-when\n${path}`, words: name, rank: 0, on: [], about: [path], from: [], acts: [act] }, act, null);
}

export const NOTICED_COMMANDS: Command[] = [
  { id: 'done-when', name: 'Say when this project is done', keywords: 'done finished definition goal outcome end complete sentence', icon: 'check', when: () => getState().canEdit && !!currentProject(), run: sayDoneWhen },
];
