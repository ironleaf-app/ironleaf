// SPDX-License-Identifier: AGPL-3.0-or-later
// Reactive state for the Ironleaf 6.0 Studio Navigator's Files pane mode:
// 'sections' (colour-tabbed notebook sections & pages) vs 'tree' (full folder & Markdown file tree).

import { useSyncExternalStore } from 'react';
import { showSide } from './fit';
import { setWorkspace } from './layout';

export type StudioFilesMode = 'sections' | 'tree';

const STORAGE_KEY = 'nv.studio.filesMode';

function readInitialMode(): StudioFilesMode {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'tree' ? 'tree' : 'sections';
  } catch {
    return 'sections';
  }
}

let filesMode: StudioFilesMode = readInitialMode();
const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of listeners) fn();
}

export function getStudioFilesMode(): StudioFilesMode {
  return filesMode;
}

export function setStudioFilesMode(next: StudioFilesMode): void {
  if (filesMode === next) return;
  filesMode = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* storage unavailable */
  }
  notify();
}

export function useStudioFilesMode(): StudioFilesMode {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => filesMode,
  );
}

/** Opens the left Navigator pane on Places (unfolding from icon rail if needed). */
export function openStudioPlaces(): void {
  setWorkspace((ws) => ({ ...ws, left: { ...ws.left, open: true, rail: false, panel: 'home' } }));
  showSide('left', 'home');
}

/** Opens the left Navigator pane directly on colour-tabbed Sections & Pages. */
export function openStudioSections(): void {
  setStudioFilesMode('sections');
  setWorkspace((ws) => ({ ...ws, left: { ...ws.left, open: true, rail: false, panel: 'files' } }));
  showSide('left', 'files');
}

/** Opens the left Navigator pane directly on the full File Tree. */
export function openStudioTree(): void {
  setStudioFilesMode('tree');
  setWorkspace((ws) => ({ ...ws, left: { ...ws.left, open: true, rail: false, panel: 'files' } }));
  showSide('left', 'files');
}
