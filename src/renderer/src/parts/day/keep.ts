// A page made from what was noticed, kept as a note in Reviews: one more of the same name stands beside the first.

import * as A from '../../state/actions';
import { getState, showError, toast } from '../../state/store';

export async function keepPage({ title, text }: { title: string; text: string }): Promise<boolean> {
  if (!getState().canEdit) return toast('These notes can only be read here.'), false;
  try {
    const path = await window.nv.notes.create(`Reviews/${title}.md`, text);
    toast('Kept as a note in Reviews.', { label: 'Undo', run: () => void window.nv.files.trash(path).then(() => toast('The note is gone again.'), showError) }, 8000, { label: 'Open it', run: () => void A.openPath(path) });
    return true;
  } catch (e) {
    showError(e);
    return false;
  }
}
/** A link to the note something stands on. */
export const linkOf = (path: string, title: string): string => `[[${path.replace(/\.md$/i, '')}|${title.replace(/[[\]|]/g, ' ').replace(/^\d{4}-\d\d-\d\d\s+/, '').trim() || A.titleOf(path)}]]`;
