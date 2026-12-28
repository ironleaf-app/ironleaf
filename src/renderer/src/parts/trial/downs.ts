// What has been put down on this PC, and which of it is on the desk again. Light: the frame and the line load it.

import { useSyncExternalStore } from 'react';
import type { PutDown } from '../../../../shared/put-down';
import type { Since } from '../../../../shared/put-down-news';
import { onNoteMoved } from '../../state/noteEvents';
import { showError } from '../../state/store';

/** One picked up: the sheet its strip stands on, and what had changed by then. */
export interface Picked { down: PutDown; tab: string; since: Record<string, Since> }

let all: PutDown[] | null = null;
let begun = false;
let asking = false;
let picked: Picked | null = null;
const heard = new Set<() => void>();
const tell = () => heard.forEach((fn) => fn());

const read = () =>
  window.nv.trial.downs().then((next) => {
    all = next;
    tell();
  }, showError);
function begin(): void {
  if (begun) return;
  begun = true;
  window.nv.trial.onDowns(() => void read());
  window.nv.on.vaultOpened(() => {
    picked = null;
    void read();
  });
  void read();
}
const follow = (fn: () => void) => {
  heard.add(fn);
  begin();
  return () => heard.delete(fn);
};

/** Newest first; null until they have been read. */
export const useDowns = (): PutDown[] | null => useSyncExternalStore(follow, () => all);
/** How many are put down, for the contents. Drawn again when it changes. */
export const usePutDownCount = (): number => useSyncExternalStore(follow, putDownCount);
/** The same, where nothing is being drawn. 0 until the list has been read. */
export function putDownCount(): number {
  begin();
  return all?.length ?? 0;
}

export const usePicked = (): Picked | null => useSyncExternalStore(follow, () => picked);
export const pickedNow = (): Picked | null => picked;
export function setPicked(next: Picked | null): void {
  picked = next;
  tell();
}

/** The slip that asks what was next is open. */
export const useAsking = (): boolean => useSyncExternalStore(follow, () => asking);
export function askPutDown(on = true): void {
  asking = on;
  tell();
}

// A try and a desk put down both stand for notes by their paths, so both follow a new name.
onNoteMoved((from, to) => void window.nv.trial.moved(from, to).catch(showError));
