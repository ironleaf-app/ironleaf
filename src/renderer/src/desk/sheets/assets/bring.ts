// Files brought in, and the collections they are kept in.

import type { MenuItem } from '../../../components/Menu';
import { choose, prompt } from '../../../components/Dialogs';
import { showError, toast } from '../../../state/store';
import { getAssets, reloadAssets, setAssets, type Section } from '../../../views/assets/store';
import { many } from '../today/say';

export const files = (n: number, start = false) => `${many(n, start)} ${n === 1 ? 'file' : 'files'}`;
export const show = (section: Section) => setAssets({ section, selected: null });

/** Copied in, each only once: one already here is offered instead of a second copy. */
export async function bringIn(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const { section, kind } = getAssets();
  try {
    const checked = await window.nv.assets.check(paths);
    if (!checked.length) return void toast('Only files can be added here, up to 500 MB each. A folder comes in through Import.');
    const twice = checked.filter((c) => c.duplicateOf);
    let duplicates: 'keep' | 'existing' = 'existing';
    if (twice.length) {
      const answer = await choose(
        twice.length === 1 ? `“${twice[0].name}” is already here` : `${twice.length} of these are already here`,
        [{ id: 'keep', label: 'Keep both' }, { id: 'existing', label: twice.length === 1 ? 'Use the one here' : 'Use the ones here', primary: true }],
        'The same file, by what is in it.',
      );
      if (answer === null) return;
      duplicates = answer === 'keep' ? 'keep' : 'existing';
    }
    const { added, reused } = await window.nv.assets.add(paths, { duplicates, ...(section.kind === 'collection' ? { collection: section.name } : section.kind === 'area' ? { area: section.id } : {}), ...(kind !== 'all' ? { kind } : {}) });
    await reloadAssets();
    if (added[0] ?? reused[0]) setAssets({ selected: added[0] ?? reused[0], query: '' });
    toast(added.length ? `${files(added.length, true)} copied in. The ${added.length === 1 ? 'original stays' : 'originals stay'} where ${added.length === 1 ? 'it was' : 'they were'}.` : 'Already here, so nothing was copied.');
  } catch (err) {
    showError(err);
  }
}
export const pickFiles = () => void window.nv.assets.pick().then((p) => bringIn(p ?? []), showError);

export function collectionMenu(name: string): MenuItem[] {
  const change = (action: Parameters<typeof window.nv.assets.collections>[0], then: Section) => window.nv.assets.collections(action).then(() => (show(then), reloadAssets()), showError);
  return [
    { label: `Rename ${name}`, icon: 'edit', run: () => void prompt('Rename the collection', { value: name, ok: 'Rename' }).then((to) => void (to && to !== name && change({ kind: 'rename', name, to }, { kind: 'collection', name: to }))) },
    { label: `Take ${name} apart`, icon: 'close', hint: 'The files stay', run: () => void change({ kind: 'remove', name }, { kind: 'all' }) },
  ];
}
export const newCollection = () =>
  void prompt('What is the collection called?', { ok: 'Make it', message: 'A collection groups files without moving them. A file can be in several.' }).then(async (name) => {
    if (!name?.trim()) return;
    await window.nv.assets.collections({ kind: 'add', name: name.trim() }).catch(showError);
    await reloadAssets();
    show({ kind: 'collection', name: name.trim() });
  });
