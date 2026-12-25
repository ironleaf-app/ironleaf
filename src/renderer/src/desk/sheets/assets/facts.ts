// What is known about a file, changed from its row or from the page beside it.

import type { AssetDetails, AssetEntry, AssetPatch } from '../../../../../shared/assets';
import { prompt } from '../../../components/Dialogs';
import type { MenuItem } from '../../../components/Menu';
import { showError } from '../../../state/store';
import { patchAsset, reloadAssets } from '../../../views/assets/store';

export async function saveFile(a: Pick<AssetEntry, 'path'>, patch: AssetPatch): Promise<AssetDetails | null> {
  try {
    const d = await window.nv.assets.update(a.path, patch);
    patchAsset(a.path, { kind: d.kind, description: d.description, alt: d.alt, tags: d.tags, collections: d.collections, role: d.role });
    void reloadAssets();
    return d;
  } catch (err) {
    showError(err);
    return null;
  }
}

type Labelled = 'tags' | 'collections';
const has = (a: AssetEntry, of: Labelled, one: string) => a[of].some((x) => x.toLowerCase() === one.toLowerCase());

/** The ones it could be given, then a new one. */
export const addLabel = (a: AssetEntry, of: Labelled, known: readonly string[], save: (patch: AssetPatch) => void): MenuItem[] => [
  ...known.filter((l) => !has(a, of, l)).slice(0, 14).map((l): MenuItem => ({ label: l, run: () => save({ [of]: [...a[of], l] }) })),
  { label: of === 'tags' ? 'A new tag' : 'A new collection', icon: 'plus', run: () => void prompt(of === 'tags' ? 'What tag?' : 'What is the collection called?', { ok: 'Add' }).then((l) => void (l?.trim() && save({ [of]: [...a[of], l.trim().replace(/^#+/, '')] }))) },
];

/** The ones it has, ticked, to take off; then the ones it could be given. */
export const labelMenu = (a: AssetEntry, of: Labelled, known: readonly string[]): MenuItem[] => {
  const save = (patch: AssetPatch) => void saveFile(a, patch);
  return [...a[of].map((l): MenuItem => ({ label: l, checked: true, run: () => save({ [of]: a[of].filter((x) => x !== l) }) })), { separator: true }, ...addLabel(a, of, known, save)];
};
