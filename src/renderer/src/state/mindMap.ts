// Which tab shows its note as a mind map (3.1 wave A, #18; views/MindMapView.tsx draws it over the note).

import { useSyncExternalStore } from 'react';

let open: { tabId: string; path: string } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function openMindMap(tabId: string, path: string): void {
  open = { tabId, path };
  emit();
}

export function closeMindMap(): void {
  open = null;
  emit();
}

export function useMindMap(tabId: string, path: string): boolean {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => open?.tabId === tabId && open.path === path,
  );
}
