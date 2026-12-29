// Seeing a project whole: what the line and the keys run. Each is met where it belongs: a step's own menu, the plan in
// pencil, the project's menu.

import type { Command } from '../../state/commands';
import { currentProject } from '../../state/templates';
import { NO_THREAD } from '../money/asked';
import { openAsked } from '../money/open';

export const handOver = (path: string): void => void openAsked('hand-over', path);
export const cutDown = (path: string): void => void openAsked('cut', path, 'It has too few steps left to cut any.');
export const watchBuilt = (path: string): void => void openAsked('film', path, 'There isn’t enough in its notes with a day on it to play yet.');
const when = () => !!currentProject();
export const WAYS_COMMANDS: Command[] = [
  { id: 'pull-thread', name: 'Pull one thread', keywords: 'what hangs from a step depends waits on dependency slip a week knock on who to tell', icon: 'branch', when, run: () => void openAsked('thread', currentProject()!, NO_THREAD) },
  { id: 'hand-over', name: 'Hand this project over', keywords: 'handover give project to somebody else new owner leaving take over what you know who to ask', icon: 'people', when, run: () => handOver(currentProject()!) },
  { id: 'cut-down', name: 'Cut this project down', keywords: 'less time than needed a third drop smaller scope trim shorten what nobody would miss', icon: 'minus', when, run: () => cutDown(currentProject()!) },
  { id: 'watch-built', name: 'Watch this project built', keywords: 'film movie play its life story from its notes last meeting look back', icon: 'play', when, run: () => watchBuilt(currentProject()!) },
];
