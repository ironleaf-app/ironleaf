// What the contents remember between visits, in Ironleaf's own data for these notes (never among them): the open
// folders, the parts folded shut, and whether the app's own folders show. One saved object; a change touches only its
// own fields, and what is saved in it by others is left as it is.

import { useEffect, useSyncExternalStore } from 'react';

export interface ExplorerMemory {
  /** The open folders. */
  expanded?: string[];
  /** Parts folded shut: 'packs', 'folders'. */
  shut?: string[];
  /** Templates, attachments and the packs' own folders too. */
  everything?: boolean;
}

let memory: ExplorerMemory = {};
let loaded = false;
let loading: Promise<void> | null = null;
let timer = 0;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());

function load(): Promise<void> {
  loading ??= window.nv.state
    .load<ExplorerMemory>('explorer')
    .catch(() => null)
    .then((saved) => {
      const was: ExplorerMemory = saved && typeof saved === 'object' ? saved : {};
      // Anything changed before the saved state arrived is added to it, never put in its place.
      const both = (x?: string[], y?: string[]) => (x || y ? [...new Set([...(x ?? []), ...(y ?? [])])] : undefined);
      memory = { ...was, ...memory, expanded: both(was.expanded, memory.expanded), shut: both(was.shut, memory.shut) };
      loaded = true;
      tell();
    });
  return loading;
}

/** Changes some of what's remembered, and saves it a moment later. */
export function rememberExplorer(change: Partial<ExplorerMemory> | ((m: ExplorerMemory) => Partial<ExplorerMemory>)): void {
  memory = { ...memory, ...(typeof change === 'function' ? change(memory) : change) };
  // Notes kept for years stay quick to open: the folders opened last are the ones remembered.
  if (memory.expanded && memory.expanded.length > 600) memory.expanded = memory.expanded.slice(-600);
  tell();
  if (!loaded) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => void window.nv.state.save('explorer', memory).catch(() => undefined), 400);
}

const watch = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** The remembered state (read again when it changes), and whether it has been read yet. */
export function useExplorerMemory(): [ExplorerMemory, boolean] {
  const m = useSyncExternalStore(watch, () => memory);
  useEffect(() => void load(), []);
  return [m, loaded];
}
