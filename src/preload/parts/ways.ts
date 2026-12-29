// Seeing a project whole: what the window may ask for that isn't simply read from the notes (window.nv.noticed.ask).

import type { CutPlan, How } from '../../shared/project-ways/cut';
import type { Ask, Hear } from './types';

export const waysApi = (ask: Ask, _hear: Hear) => ({
  /** The AI puts finished projects' steps in words for a new job: the ones it changed, by their place. */
  fit: (job: string, steps: string[], from: string[]) => ask<Record<number, string>>('ways:fit', job, steps, from),
  /** What the AI would leave out or do smaller, with its reasons, held to the plan. */
  cut: (plan: CutPlan, less: string) => ask<{ key: string; how: How; why: string }[]>('ways:cut', plan, less),
  /** Saves a project's film as a web page; null when nowhere was chosen. */
  film: (name: string, page: string) => ask<string | null>('ways:film', name, page),
  show: (file: string) => ask<void>('ways:show', file),
  stop: () => ask<void>('ways:stop'),
});
