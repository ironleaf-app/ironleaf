// A page pushed out: it fills the window up to the contents and the line. Nothing lies beside it, the one that was open
// with it folds to its edge, and its words run the whole way across. It stays so for every page until it is put back.

import { useSyncExternalStore } from 'react';
import { isProjectProps } from '../../../shared/project-file';
import { setWorkspace } from '../state/layout';
import { isFree } from '../state/notebooks';
import { paperOf } from '../state/paper';
import { getState, prefs, savePrefs, toast } from '../state/store';
import * as W from '../state/workspace';

/** What the desk shows now: whether two pages are open, and whether pushing the one in front out would change anything. */
let now = { two: false, gains: false };
export const showing = (two: boolean, gains: boolean): void => void (now = { two, gains });

/** Its words keep to a column of their own, and stop short of the sheet's edges. */
export function hasColumn(tab: W.TabState): boolean {
  if (tab.type === 'ask' || tab.type === 'loose') return true;
  if (tab.type !== 'note' || isFree(tab.path)) return false;
  const props = getState().byPath.get(tab.path ?? '')?.props;
  return !(tab.mode === 'page' && isProjectProps(props)) && !(props && paperOf(props));
}

/** Pushes the page in front out, or puts every page back as it was. */
export function pushOut(): void {
  const on = prefs().pushOut;
  if (!now.gains) return void toast('This page fills the window already.');
  if (now.two) setWorkspace((ws) => W.alone(ws, W.activeTab(ws).id));
  if (!on || !now.two) void savePrefs({ pushOut: !on });
}

// ── Columns with nothing in them ──

const hollow = new Set<string>();
const listeners = new Set<() => void>();
const keyOf = (tab: Pick<W.TabState, 'type' | 'path'>): string => `${tab.type}\n${tab.path ?? ''}`;
/** What lies near a page turned out to be nothing, or to be something after all: an empty column takes no room. */
export function setHollow(tab: Pick<W.TabState, 'type' | 'path'>, nothing: boolean): void {
  const key = keyOf(tab);
  if (hollow.has(key) === nothing) return;
  if (nothing) hollow.add(key);
  else hollow.delete(key);
  for (const fn of listeners) fn();
}
export const useHollow = (tab: Pick<W.TabState, 'type' | 'path'>): boolean => useSyncExternalStore((fn) => (listeners.add(fn), () => listeners.delete(fn)), () => hollow.has(keyOf(tab)));
