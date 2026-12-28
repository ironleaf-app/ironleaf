// The notes kept at the top of the list, the same for everything that shows them.

import { useSyncExternalStore } from 'react';
import { togglePinned } from '../../../../../shared/notes-list';
import { showError } from '../../../state/store';

let pinned: readonly string[] = [];
let asked = false;
const listeners = new Set<() => void>();
const set = (next: readonly string[]) => {
  pinned = next;
  listeners.forEach((l) => l());
};
const listen = (l: () => void) => {
  listeners.add(l);
  if (!asked) {
    asked = true;
    window.nv.state.load<{ pinned?: string[] }>('notes-pinned').then((s) => Array.isArray(s?.pinned) && set(s.pinned.filter((p) => typeof p === 'string')), () => undefined);
  }
  return () => void listeners.delete(l);
};

export const usePins = (): readonly string[] => useSyncExternalStore(listen, () => pinned);
export function setPins(next: readonly string[]): void {
  set(next);
  void window.nv.state.save('notes-pinned', { pinned: next }).catch(showError);
}
export const flipPin = (path: string): void => setPins(togglePinned(pinned, path));
