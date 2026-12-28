// Whose words are shown under a meeting's note: chosen on the bar at its top, followed by the list at its foot.

import { useSyncExternalStore } from 'react';

export interface Only {
  path: string;
  name: string;
  /** Everyone it stands for, as the lines name them. */
  who: readonly string[];
}

let only: Only | null = null;
const listeners = new Set<() => void>();
const listen = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function hearOnly(next: Only | null): void {
  only = next;
  listeners.forEach((fn) => fn());
}
export const useOnly = (path: string): Only | null => useSyncExternalStore(listen, () => (only?.path === path ? only : null));
