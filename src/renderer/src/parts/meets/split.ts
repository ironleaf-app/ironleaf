// A note that has become several subjects, laid out divided on the Arrange page: nothing is written until it is kept there.

import { subjectsOf } from '../../../../shared/meets/subjects';
import { around, layOut } from '../../desk/sheets/arrange/kept';
import { openArrange } from '../../desk/sheets/arrange/tab';
import { docs } from '../../state/docs';
import { showError, toast } from '../../state/store';

export async function splitNote(path: string | null | undefined): Promise<void> {
  if (!path) return toast('Open the note you want to divide first.');
  try {
    await docs.settle();
    const split = subjectsOf(path, await window.nv.notes.read(path), around());
    if (!split) return toast('Its words don’t fall into three subjects or more. Arrange lets you divide it by hand.', { label: 'Open Arrange', run: () => openArrange(path) });
    await layOut(path, split.steps);
    openArrange(path);
  } catch (e) {
    showError(e);
  }
}
