// The look being worn: what the preferences say, and every way it is changed. The window follows by itself (lib/wear.ts).

import { useSyncExternalStore } from 'react';
import { HOUSE, LOOKS, isChanged, lookFile, lookNamed, partsOf, readLookFile, withChange, type Colours, type LookParts, type LookPrefs, type OwnLook } from '../../../../../shared/looks';
import { prompt } from '../../../components/Dialogs';
import { onWorn } from '../../../lib/wear';
import { prefs, savePrefs, showError, toast, usePrefs } from '../../../state/store';

const now = (): LookPrefs => {
  const { look, lookChanges, looks } = prefs();
  return { look, lookChanges, looks };
};
const save = (patch: Partial<LookPrefs>): void => void savePrefs(patch).catch(showError);
const baseOf = (p: LookPrefs) => lookNamed(p.look, p.looks) ?? LOOKS[0];

/** Dark or light as the window is drawn now, whichever way that was decided. */
export const useDark = (): boolean => useSyncExternalStore(onWorn, () => document.documentElement.dataset.theme === 'dark');

export function useLook() {
  const { look, lookChanges, looks } = usePrefs();
  const p = { look, lookChanges, looks };
  return { ...p, base: baseOf(p), parts: partsOf(p), changed: isChanged(p), own: looks.some((l) => l.id === look) };
}

export const wearLook = (look: string): void => save({ look, lookChanges: {} });
export const changeLook = (change: Partial<LookParts>): void => save({ lookChanges: withChange(now(), change) });
export const putBack = (): void => save({ lookChanges: {} });

/** One of the colours to start from: the night's follows it. */
export function pickColour(role: keyof Colours, hex: string): void {
  const night = { ...now().lookChanges.night };
  delete night[role];
  changeLook({ [role]: hex, night });
}
/** A colour of their own, for the time of day it was chosen at. */
export const mixColour = (role: keyof Colours, hex: string, dark: boolean): void => changeLook(dark ? { night: { ...now().lookChanges.night, [role]: hex } } : { [role]: hex });

const newId = () => `own-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
const add = (name: string, parts: LookParts, from: string): void => {
  const own: OwnLook = { id: newId(), name, say: '', from, parts };
  save({ look: own.id, lookChanges: {}, looks: [...now().looks, own] });
  toast(`Kept as “${name}”.`);
};

export async function keepAsOwn(): Promise<void> {
  const p = now();
  const base = baseOf(p);
  const name = (await prompt('What should this look be called?', { value: `My ${base.name.replace(/^My /, '')}`, ok: 'Keep' }))?.trim();
  if (name) add(name, partsOf(now()), 'from' in base ? (base as OwnLook).from : base.id);
}
/** What was changed on a look of their own, kept in it. */
export function keepInOwn(): void {
  const p = now();
  save({ looks: p.looks.map((l) => (l.id === p.look ? { ...l, parts: partsOf(p) } : l)), lookChanges: {} });
}
export async function renameOwn(id: string): Promise<void> {
  const look = now().looks.find((l) => l.id === id);
  const name = look && (await prompt('What should this look be called?', { value: look.name, ok: 'Rename' }))?.trim();
  if (name) save({ looks: now().looks.map((l) => (l.id === id ? { ...l, name } : l)) });
}
export function removeOwn(id: string): void {
  const before = now();
  const gone = before.looks.find((l) => l.id === id);
  if (!gone) return;
  save({ looks: before.looks.filter((l) => l.id !== id), ...(before.look === id ? { look: gone.from || HOUSE, lookChanges: {} } : {}) });
  toast(`“${gone.name}” is gone.`, { label: 'Undo', run: () => save(before) });
}

export function saveAsFile(name: string, parts: LookParts): void {
  const url = URL.createObjectURL(new Blob([lookFile({ name, parts })], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: `${name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Look'}.look.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function openLookFile(file: File): Promise<void> {
  const got = file.size < 20_000 ? readLookFile(await file.text()) : null;
  if (got) add(got.name, got.parts, HOUSE);
  else toast('That file isn’t a look saved from Ironleaf.');
}
