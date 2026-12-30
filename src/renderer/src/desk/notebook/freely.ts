// A page made a free one, or an ordinary one again: the same words in the same file, with Undo.

import { halved, inOneBox, inOneColumn } from '../../../../shared/free-page';
import { readInk } from '../../../../shared/note-ink';
import { setNoteProp } from '../../../../shared/views';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { showError, toast } from '../../state/store';
import { offer } from '../work/jobs';

/** Handwriting on the bare paper belongs to no words, so it can't go with any. */
const drawnOnPaper = async (path: string): Promise<boolean> => {
  const file = await window.nv.pen.read(path).catch(() => null);
  return !!file && readInk(file).groups.some((g) => g.tie.on === 'page');
};

export async function freely(path: string, free: boolean): Promise<void> {
  try {
    const was = await docs.readThrough(path);
    const [head, body] = halved(was);
    const now = setNoteProp(head + (free ? inOneBox(body) : inOneColumn(body)), 'page', free ? 'free' : null);
    await docs.writeThrough(path, now, 'freely');
    const drawn = !free && (await drawnOnPaper(path)) ? ' What you drew beside them stayed where it was.' : '';
    offer(free ? `“${A.titleOf(path)}” is a free page: click anywhere on it and type.` : `“${A.titleOf(path)}” is an ordinary page again, its boxes one under the other.${drawn}`, async () => {
      if ((await docs.readThrough(path)) !== now) return toast('The page has changed since, so it was left as it is.');
      await docs.writeThrough(path, was, 'freely');
    });
  } catch (err) {
    showError(err);
  }
}
