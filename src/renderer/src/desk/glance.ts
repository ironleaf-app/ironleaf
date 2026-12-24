// A look before opening: the row a list has under the pointer or the keyboard, shown beside the list where there is
// desk to spare.

import { useSyncExternalStore } from 'react';

export interface Glance {
  path: string;
  line?: number;
}

const at = new Map<string, Glance>();
const listeners = new Set<() => void>();
let timer = 0;

export function setGlance(tab: string, to: Glance | null): void {
  clearTimeout(timer);
  const same = at.get(tab);
  if (same?.path === to?.path && same?.line === to?.line) return;
  timer = window.setTimeout(() => {
    if (to) at.set(tab, to);
    else at.delete(tab);
    listeners.forEach((l) => l());
  }, same ? 160 : 0);
}

/** Lists with nothing in them: there is nothing to show beside one, so the list has the desk to itself. */
const bare = new Set<string>();
export function setBare(tab: string, empty: boolean): void {
  if (bare.has(tab) === empty) return;
  if (empty) bare.add(tab);
  else bare.delete(tab);
  listeners.forEach((l) => l());
}
const listen = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const useBare = (tab: string): boolean => useSyncExternalStore(listen, () => bare.has(tab));

export const useGlance = (tab: string): Glance | undefined => useSyncExternalStore(listen, () => at.get(tab));
