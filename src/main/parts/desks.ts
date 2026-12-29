// Where each project's pages lay when it was left (src/shared/desks.ts), kept for this PC only.

import path from 'node:path';
import { cleanDesks, movedDesks, type Desks } from '../../shared/desks';
import { isPrivatePath } from '../../shared/private';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

export function registerDesks(handle: PartHandle, host: PartHost): void {
  const kept = new KeptFile<Desks>(() => path.join(host.dataDir, 'desks', `${host.libraryKey()}.json`), cleanDesks);
  handle('desks:all', () => kept.read());
  /** One project's, as it lies now; nothing there takes it off. */
  handle('desks:keep', async (project, desk) => {
    const at = String(project ?? '');
    if (!at || isPrivatePath(at)) return;
    await kept.change((all) => {
      const { [at]: _, ...rest } = all;
      return cleanDesks(desk ? { ...rest, [at]: desk } : rest);
    });
  });
  handle('desks:moved', async (from, to) => void (await kept.change((all) => movedDesks(all, String(from), String(to)))));
}
