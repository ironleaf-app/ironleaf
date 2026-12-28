// Try it in pencil, on a note's sheet: a project open as a note has it in its menu, as its own page does.

import type { NotePart } from '../types';
import { isProject, trialItem } from './open';

export const trialNote: NotePart = { menu: ({ path }) => (isProject(path) ? { view: [trialItem(path)] } : {}) };
