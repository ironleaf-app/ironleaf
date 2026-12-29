// Where each project's pages lay when it was left: what the window may ask for.

import type { Desks, ProjectDesk } from '../../shared/desks';
import type { Ask } from './types';

export const desksApi = (ask: Ask) => ({
  all: () => ask<Desks>('desks:all'),
  keep: (project: string, desk: ProjectDesk | null) => ask<void>('desks:keep', project, desk),
  moved: (from: string, to: string) => ask<void>('desks:moved', from, to),
});
