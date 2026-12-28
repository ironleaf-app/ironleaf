// What can be done with a file, the same from the page beside the list, the row's menu and the keys: open it, show it in
// its folder, rename it (links in notes changed to match), delete it (asked first, saying where it is used), put it in
// a note, copy its link.

import { BRAND_ROLES, isPicture, kitId, type AssetDetails, type AssetEntry, type BrandAction, type BrandKit, type BrandRole, type BrandSection, type NamedBrandKit } from '../../../../shared/assets';
import { confirm, prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { setWorkspace } from '../../state/layout';
import { getState, loadFiles, loadNotes, showError, toast } from '../../state/store';
import * as W from '../../state/workspace';
import { joinNames, plural } from '../../../../shared/words';
import { copyLink, insertIntoNote, noteTarget } from './insert';
import { getAssets, patchAsset, reloadAssets, setAssets } from './store';
import { forgetThumb } from './thumbs';

export const openAsset = (a: AssetEntry, where: W.Where = 'tab'): void => A.openPath(a.path, { where, reuse: true });

export async function renameAsset(a: AssetEntry): Promise<void> {
  const dot = a.name.lastIndexOf('.');
  const name = await prompt('What should it be called?', { value: a.name, ok: 'Rename', select: [0, dot > 0 ? dot : a.name.length], message: 'Notes that show it are changed to match.' });
  if (!name || name === a.name) return;
  const next = await A.renamePath(a.path, name);
  if (next) {
    setAssets({ selected: next });
    await reloadAssets();
  }
}

/** The file back where it was, with what was known about it: that is forgotten when a file goes. */
async function bringBack(a: AssetEntry, binId: string, known: AssetDetails | null): Promise<void> {
  const at = await A.restoreBinItem(binId, a.path);
  if (known) {
    const { kind, inferred, description, alt, tags, collections, role } = known;
    await window.nv.assets.update(at, { ...(kind !== inferred ? { kind } : {}), description: description ?? null, alt: alt ?? null, tags, collections, role: role ?? null });
  }
  await Promise.all([loadNotes(), loadFiles(), reloadAssets()]);
}

export async function deleteAsset(a: AssetEntry): Promise<void> {
  const details = await window.nv.assets.details(a.path).catch(() => null);
  const used = details?.usedIn ?? [];
  const where = ['note', 'canvas', 'project'].flatMap((kind) => {
    const n = used.filter((u) => u.kind === kind).length;
    return n ? [plural(n, kind)] : [];
  });
  const role = a.role ? BRAND_ROLES.find((r) => r.id === a.role)?.label : '';
  const message = [
    where.length ? `It is used in ${joinNames(where)}, which will show it as missing.` : '',
    role ? `It is the ${role.toLowerCase()} in your brand kit.` : '',
    'It stays in Recently deleted for 30 days.',
  ].filter(Boolean).join(' ');
  if (!(await confirm(`Delete “${a.name}”?`, { message, ok: 'Delete', danger: true }))) return;
  try {
    const binId = await window.nv.files.trash(a.path);
    setWorkspace((ws) => W.removed(ws, (p) => p !== a.path));
    if (getAssets().selected === a.path) setAssets({ selected: null });
    forgetThumb(a);
    await Promise.all([loadNotes(), loadFiles(), reloadAssets()]);
    toast(`Deleted “${a.name}”. It stays in Recently deleted for 30 days.`, { label: 'Undo', run: () => void bringBack(a, binId, details).then(() => toast(`“${a.name}” is back.`), showError) }, 9000);
  } catch (err) {
    showError(err);
  }
}

/** Gives an asset a brand role (or none). */
export async function setRole(a: AssetEntry, role: BrandRole | null): Promise<void> {
  try {
    const d = await window.nv.assets.update(a.path, { role });
    patchAsset(a.path, { role: d.role });
    await reloadAssets();
  } catch (err) {
    showError(err);
  }
}

/** Adds a colour to the default kit (named by its hex until the person names it). */
export async function addBrandColour(hex: string): Promise<void> {
  const listing = getAssets().listing;
  const brand = listing?.brand;
  if (!brand) return;
  if (brand.colours.some((c) => c.hex.toLowerCase() === hex.toLowerCase())) {
    toast(`${hex} is already in your brand kit.`);
    return;
  }
  await saveBrand({ ...brand, colours: [...brand.colours, { name: hex, hex }] });
  const multi = (listing.kits?.length ?? 0) > 1;
  toast(`${hex} is in ${multi && brand.name ? `the ${brand.name} kit` : 'your brand kit'} now.`, { label: 'See the kit', run: () => setAssets({ section: { kind: 'brand' }, selected: null }) });
}

export async function saveBrand(brand: BrandKit): Promise<void> {
  try {
    const next = await window.nv.assets.setBrand(brand);
    const l = getAssets().listing;
    if (!l) return;
    // The default kit's content, kept as one in both places (a first save makes the one kit).
    const kits = l.kits ?? [];
    const whole = kits.length ? kits.map((k) => (k.id === l.brandDefault ? { ...next, id: k.id } : k)) : [{ ...next, id: kitId(next.name) }];
    setAssets({ listing: { ...l, brand: next, kits: whole, brandDefault: l.brandDefault || whole[0]?.id || '' } });
  } catch (err) {
    showError(err);
  }
}

/** The listing's kits kept as one with the window's copy after a kit change. */
function patchBrand(section: BrandSection): void {
  const l = getAssets().listing;
  if (l) setAssets({ listing: { ...l, brand: section.brand, kits: section.kits, brandDefault: section.brandDefault, brandAreas: section.brandAreas, brandProjects: section.brandProjects } });
}

/** A change to the kits, kept as one with the window's copy. */
async function changeKits(action: BrandAction): Promise<(BrandSection & { kit?: NamedBrandKit }) | null> {
  try {
    const section = await window.nv.assets.brands(action);
    patchBrand(section);
    return section;
  } catch (err) {
    showError(err);
    return null;
  }
}

/** Saves one kit's content (or the default's, when the vault holds none yet). */
export async function saveKit(id: string | null, kit: BrandKit): Promise<void> {
  if (!id) return saveBrand(kit);
  await changeKits({ kind: 'save', id, kit });
}

/** A new empty kit by its name (the default when it is the first). */
export async function addKit(name: string): Promise<NamedBrandKit | null> {
  return (await changeKits({ kind: 'add', name }))?.kit ?? null;
}

/** A kit gone (its areas and projects fall back to what covers them). Asked first by the caller. */
export async function removeKit(id: string): Promise<void> {
  await changeKits({ kind: 'remove', id });
}

/** The kit covering what nothing else chooses. */
export async function setDefaultKit(id: string): Promise<void> {
  await changeKits({ kind: 'default', id });
}

/** An area's kit (or no brand, with null). */
export async function setAreaKit(area: string, kit: string | null): Promise<void> {
  await changeKits({ kind: 'area', area, kit });
}

/** An area handed back to the default. */
export async function clearAreaKit(area: string): Promise<void> {
  await changeKits({ kind: 'area-clear', area });
}

/** A project's own kit. */
export async function setProjectKit(project: string, kit: string): Promise<void> {
  await changeKits({ kind: 'project', project, kit });
}

/** A project handed back to its area. */
export async function clearProjectKit(project: string): Promise<void> {
  await changeKits({ kind: 'project-clear', project });
}

export function assetMenu(a: AssetEntry): MenuItem[] {
  const canEdit = getState().canEdit;
  const target = noteTarget();
  return [
    { label: 'Open', icon: 'forward', run: () => openAsset(a) },
    { label: 'Open in its program', icon: 'external', run: () => void A.openInDefaultApp(a.path) },
    { label: target ? `Put in “${A.titleOf(target.path)}”` : 'Put in a note', icon: 'plus', disabled: !canEdit, run: () => void insertIntoNote(a) },
    { label: 'Copy a link to it', icon: 'link', run: () => void copyLink(a) },
    { label: 'Show in its folder', icon: 'reveal', run: () => void A.revealInSystem(a.path) },
    ...(isPicture(a.name)
      ? [{ label: 'In the brand kit', icon: 'spark', disabled: !canEdit, submenu: [{ label: 'Not in it', checked: !a.role, run: () => void setRole(a, null) }, ...BRAND_ROLES.map((r) => ({ label: r.label, checked: a.role === r.id, run: () => void setRole(a, r.id) }))] } as MenuItem]
      : []),
    { label: 'Rename', icon: 'edit', disabled: !canEdit, run: () => void renameAsset(a) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void deleteAsset(a) },
  ];
}
