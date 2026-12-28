// What a project's own notes say that its page doesn't yet (projects:checks), and what was left alone on this PC.

import { useEffect, useState } from 'react';
import type { ProjectCheckState } from '../../../shared/project-checks';
import { useApp } from './store';

/** This project's checks, re-read whenever the notes change (the revision tick) or the project is edited. */
export function useProjectCheckState(path: string, version: string): ProjectCheckState | null {
  const revision = useApp((s) => s.revision);
  const [state, setState] = useState<ProjectCheckState | null>(null);
  useEffect(() => {
    let live = true;
    window.nv.projects
      .checks()
      .then((all) => live && setState(all.find((s) => s.path === path) ?? null), () => live && setState(null));
    return () => void (live = false);
  }, [path, revision, version]);
  return state;
}

const storeKey = (path: string) => `nv:project-checks:${path}`;
const listeners = new Set<() => void>();
const readDismissed = (path: string): Set<string> => {
  try {
    const raw = localStorage.getItem(storeKey(path));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
};
const writeDismissed = (path: string, keys: Set<string>) => {
  try {
    localStorage.setItem(storeKey(path), JSON.stringify([...keys].slice(0, 500)));
  } catch {
    // Not kept: the lines show again next time.
  }
  listeners.forEach((fn) => fn());
};

/** The proposal keys left alone on this PC (read fresh: dismissing anywhere updates everywhere). */
export function readDismissedKeys(path: string): Set<string> {
  return readDismissed(path);
}

export function useDismissedKeys(path: string): { has(key: string): boolean; dismiss(key: string): void; dismissAll(keys: string[]): void; restore(keys: string[]): void } {
  const [, setN] = useState(0);
  useEffect(() => {
    const fn = () => setN((n) => n + 1);
    listeners.add(fn);
    const onStorage = (e: StorageEvent) => e.key === storeKey(path) && setN((n) => n + 1);
    window.addEventListener('storage', onStorage);
    return () => void (listeners.delete(fn), window.removeEventListener('storage', onStorage));
  }, [path]);
  return {
    has: (key) => readDismissed(path).has(key),
    dismiss: (key) => {
      const keys = readDismissed(path);
      keys.add(key);
      writeDismissed(path, keys);
    },
    dismissAll: (keys) => writeDismissed(path, new Set([...readDismissed(path), ...keys])),
    restore: (keys) => {
      const left = readDismissed(path);
      keys.forEach((k) => left.delete(k));
      writeDismissed(path, left);
    },
  };
}
