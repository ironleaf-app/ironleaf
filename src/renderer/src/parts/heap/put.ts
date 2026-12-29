// Lines put away, each where it goes, and the one Undo that takes every one of them back.

import type { HeadItem } from '../../../../shared/head';
import { lifeChanged } from '../../state/life';
import { showError, toast } from '../../state/store';

export async function putAway(items: readonly HeadItem[], keep?: { title: string; text: string }): Promise<void> {
  const done = await window.nv.head.put(items, keep);
  toast(done.words, { label: 'Undo', run: () => void window.nv.head.undo(done.id).then(() => (lifeChanged(), toast('Taken out of your notes again.')), showError) }, 9000);
  lifeChanged();
}
