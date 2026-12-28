// Life modules in the window (Wave 5, 24 Oct 2026; src/shared/life-modules.ts): which are on, their pages' openers, and
// the switches. A module's page is one tab, "module:<id>#<part>"; switched off, its tabs close (it adds no screens while
// off) and everything it holds stays where it is.

import { useSyncExternalStore } from 'react';
import { moduleInfo, moduleOn, partOn, withSwitch, type ModuleSwitches } from '../../../shared/life-modules';
import { getWorkspace, setWorkspace } from './layout';
import { getState, savePrefs, showError, toast, usePrefs } from './store';
import * as W from './workspace';
import { moduleOfTab, withModuleOpen } from './module-tabs';
import { roomOf, roomPart, type RoomPlace } from '../lib/openRules';
export { moduleOfTab, moduleTabPath, partOfTab } from './module-tabs';

export function useModules(): ModuleSwitches {
  return usePrefs().modules;
}
export const useModuleOn = (id: string) => moduleOn(useModules(), id);
export const usePartOn = (id: string, part: string) => partOn(useModules(), id, part);
export const modulesNow = (): ModuleSwitches => getState().settings?.prefs.modules ?? {};

/** A pack asked for while switched off (5 Nov 2026, h3 dead buttons: openModule and the Meetings opener said nothing —
 *  Project Money's "Open Finance" and the palette's "Open Meetings" did nothing with the pack off): said plainly, with
 *  the one step. Switching it on opens where asked; nothing is moved or made. Every opener to an off pack comes through
 *  here, so the words stay the same. */
export function offerPack(id: string, open: () => void): void {
  const info = moduleInfo(id);
  if (!info) return toast('That pack is switched off.');
  toast(`${info.name} is switched off.`, { label: `Switch on ${info.name}`, run: () => void setModule(id, true).then(open, showError) });
}

/** A module's page: brought forward when open (at the part asked for), else opened where asked.
 *  Switched off, a pack offers to switch on instead of opening nothing; Meetings opens either way, on its own page,
 *  and a meeting or a series there is its note. */
export function openModule(id: string, part?: string, where: W.Where = 'current'): void {
  if (id !== 'meetings' && !moduleOn(modulesNow(), id)) return offerPack(id, () => openModule(id, part, where));
  if (id === 'meetings') {
    const note = /^(?:meeting|series):(.+)$/.exec(part ?? '')?.[1];
    if (note) return void import('./actions').then((A) => A.openPath(decodeURIComponent(note), { where }));
    const path = part ? `meetings:#${part}` : 'meetings:';
    // The part goes with it: the page may have been turned to another since.
    const place = { type: 'meetings' as const, path, ...(part ? { section: part } : {}) };
    const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'meetings');
    if (existing && where === 'current') {
      if (existing.t.path === path) return setWorkspace((ws) => W.activate(part ? W.setTabSection(ws, existing.t.id, part) : ws, existing.g.id, existing.t.id));
      if (existing.t.pinned) return setWorkspace((ws) => W.activate(W.updateTab(ws, existing.t.id, { path, section: part }), existing.g.id, existing.t.id));
      return setWorkspace((ws) => W.open(W.activate(ws, existing.g.id, existing.t.id), place, 'current'));
    }
    return setWorkspace((ws) => W.open(ws, place, where));
  }
  // Asked for the module itself: its first part, in the tab already open on another page (state/module-tabs.ts).
  setWorkspace((ws) => withModuleOpen(ws, id, part, where));
}

/** A record note in its room (3.1 links): a trip in Travel, an album in Memories, a goal in Goals, a meeting in
 *  Meetings… by its type, at its own page there when the room has one. False when no room holds its type. */
export function openInRoom(path: string, where: W.Where = 'current'): boolean {
  const type = getState().byPath.get(path)?.props?.type;
  const place = roomOf(typeof type === 'string' ? type : null);
  if (!place) return false;
  openModule(place.module, roomPart(place, path), where);
  return true;
}

/** The room a note belongs in, for "Open in {room}" (null when none). */
export function roomOfPath(path: string): RoomPlace | null {
  const type = getState().byPath.get(path)?.props?.type;
  return roomOf(typeof type === 'string' ? type : null);
}

let switchSave = Promise.resolve();

/** Apply each switch to the latest settings, including when two are clicked before the first save returns. */
export function setModule(id: string, on: boolean, part?: string): Promise<void> {
  if (!moduleInfo(id)) return Promise.resolve();
  const next = switchSave.then(async () => {
    await savePrefs({ modules: withSwitch(modulesNow(), id, on, part) });
    if (!on && !part) {
      const tabs = W.groups(getWorkspace().root).flatMap((g) => g.tabs).filter((t) => moduleOfTab(t) === id);
      for (const t of tabs) setWorkspace((ws) => W.closeTab(ws, t.id));
    }
    moduleChanged();
  });
  switchSave = next.catch(() => {});
  return next;
}

/** Something a module holds changed (an entry logged, an event added): its parts read again. */
let tick = 0;
const listeners = new Set<() => void>();
export function moduleChanged(): void {
  tick++;
  listeners.forEach((fn) => fn());
}
export function useModuleTick(): number {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => tick,
  );
}

// What a module holds changed on the main side (an assistant's or agent's call, a reminder said), or a Windows notice
// asked for a module's page: the window follows.
if (typeof window !== 'undefined' && window.nv?.modules) {
  window.nv.modules.onChanged(() => moduleChanged());
  window.nv.modules.onOpen((id) => openModule(id));
}
