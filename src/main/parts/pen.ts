// Ink on a note: the file it is kept in, read and written for the window.

import { isPrivatePath } from '../../shared/private';
import { readInkFile, writeInkFile } from '../note-ink';
import type { PartHandle, PartHost } from './host';

export function registerPen(handle: PartHandle, host: PartHost): void {
  const root = () => {
    const at = host.root();
    if (!at) throw new Error('Open a notes folder first.');
    return at;
  };
  handle('pen:read', (note) => readInkFile(root(), note));
  handle('pen:write', async (note, text) => {
    if (typeof note !== 'string' || (typeof text !== 'string' && text !== null)) throw new Error('This note can’t be drawn on.');
    if (isPrivatePath(note)) throw new Error('A private note can’t be drawn on: the drawing would be kept in the open.');
    await host.mayWrite();
    await writeInkFile(root(), note, text);
  });
}
