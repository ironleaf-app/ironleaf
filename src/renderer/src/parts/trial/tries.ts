// The tries kept on this PC, by project: read once when something first asks, and again when they change.

import { useSyncExternalStore } from 'react';
import { isoOf } from '../../../../shared/hub';
import type { Trial } from '../../../../shared/trial';
import { showError } from '../../state/store';

type All = Record<string, Trial[]>;
let all: All | null = null;
let begun = false;
const heard = new Set<() => void>();
const NONE: Trial[] = [];

const read = () =>
  window.nv.trial.tries().then((next) => {
    all = next;
    heard.forEach((fn) => fn());
  }, showError);
function begin(fn: () => void): () => void {
  heard.add(fn);
  if (!begun) {
    begun = true;
    window.nv.trial.onTries(() => void read());
    void read();
  }
  return () => heard.delete(fn);
}

/** A project's tries; null until they have been read. */
export const useTries = (path: string): Trial[] | null => useSyncExternalStore(begin, () => all && (all[path] ?? NONE));
/** The same, for what asks once and isn't drawn. */
export async function readTries(path: string): Promise<Trial[]> {
  if (!all) await read();
  return all?.[path] ?? NONE;
}
/** Shown at once, and written behind. */
export function saveTries(path: string, tries: Trial[]): void {
  all = { ...all, [path]: tries };
  heard.forEach((fn) => fn());
  void window.nv.trial.saveTries(path, tries).catch(showError);
}
export const newTry = (changes: Trial['changes'] = []): Trial => ({ id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: '', made: isoOf(new Date()), changes });

/** The try to show first, asked for by whatever made it; read once. */
let asked = '';
export const askTry = (id: string): void => void (asked = id);
export const takeAskedTry = (tries: readonly Trial[]): string | null => {
  const id = tries.some((t) => t.id === asked) ? asked : null;
  if (id) asked = '';
  return id;
};
