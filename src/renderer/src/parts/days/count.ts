// How many lines have gone by, for any page that wants to say so. Counted quietly a little after the window opens, and
// again when a line is dealt with.

import { useSyncExternalStore } from 'react';

let count: number | null = null;
let asked = false;
const heard = new Set<() => void>();

/** What was last counted. Null: not counted yet. */
export const goneByCount = (): number | null => count;

export function goneByIs(n: number): void {
  if (n === count) return;
  count = n;
  heard.forEach((f) => f());
}

const ask = () => void window.nv.days.gone().then((of) => goneByIs(of.length), () => undefined);
function listen(run: () => void): () => void {
  heard.add(run);
  if (!asked) {
    asked = true;
    window.nv.days.onChanged(ask);
    requestIdleCallback(ask, { timeout: 4000 });
  }
  return () => heard.delete(run);
}
export const useGoneByCount = (): number | null => useSyncExternalStore(listen, goneByCount);
