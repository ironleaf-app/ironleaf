// The two sides of the window from before the desk, as the rest of the app still asks for them: the left is the
// Contents (shown or put away), and the right is whatever used to sit there, now a sheet of its own (the conversation)
// or already in view (a note's neighbours, on the spare desk and at the note's foot).

import { useSyncExternalStore } from 'react';
import { focusLine } from '../desk/lineFocus';
import { getWorkspace, setWorkspace, useWorkspace } from './layout';
import { getState } from './store';
import { activeGroup, activeTab, closeTab, open, type LeftPanel, type RightPanel, type Workspace } from './workspace';

/** Narrower than this the Contents steps aside and opens over the desk when asked for. */
export const CONTENTS_FITS = 1060;

let width = typeof window === 'undefined' ? 1440 : window.innerWidth;
let over = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());
if (typeof window !== 'undefined')
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    if (width >= CONTENTS_FITS) over = false;
    notify();
  });

export type ContentsShow = 'docked' | 'over' | 'hidden';
export const contentsShown = (ws: Workspace = getWorkspace()): ContentsShow => (width < CONTENTS_FITS ? (over ? 'over' : 'hidden') : ws.left.open ? 'docked' : 'hidden');
export function useContents(): ContentsShow {
  const ws = useWorkspace();
  useSyncExternalStore((fn) => { listeners.add(fn); return () => void listeners.delete(fn); }, () => `${width}${over}`);
  return contentsShown(ws);
}

function showContents(on: boolean): void {
  if (width < CONTENTS_FITS) {
    over = on;
    return notify();
  }
  setWorkspace((ws) => (ws.left.open === on ? ws : { ...ws, left: { ...ws.left, open: on } }));
}

const talk = (ws: Workspace = getWorkspace()) => activeGroup(ws).tabs.find((t) => t.type === 'ask');

/** The conversation, laid beside what is in front (or brought forward). */
export function openTalk(): void {
  setWorkspace((ws) => open(ws, { type: 'ask' }, 'beside'));
}

/** The conversation with the line ready for a question: what every "Ask AI" does. */
export function openAsk(): void {
  openTalk();
  // With nobody to ask yet, the page says who could be.
  if (getState().settings?.ai.ready !== false) requestAnimationFrame(() => focusLine());
}

export function showSide(side: 'left', panel?: LeftPanel): void;
export function showSide(side: 'right', panel?: RightPanel): void;
export function showSide(side: 'left' | 'right', panel?: LeftPanel | RightPanel): void {
  if (side === 'left') return showContents(true);
  if (!panel || panel === 'chat') return openTalk();
  // A note's links, outline and tags are with the note itself now.
  void import('../components/NoteFoot').then((m) => m.goToNoteFoot());
}

export function hideSide(side: 'left' | 'right'): void {
  if (side === 'left') return showContents(false);
  const t = talk();
  if (t) setWorkspace((ws) => closeTab(ws, t.id));
}

export function toggleSide(side: 'left' | 'right'): void {
  if (side === 'left') return showContents(contentsShown() === 'hidden');
  toggleChat();
}

/** Ctrl+J: the conversation with the line ready for a question, or away again when it is the sheet in front. */
export function toggleChat(): void {
  if (activeTab(getWorkspace()).type === 'ask') {
    // The keys go back to the page that is in front again.
    const at = document.activeElement as HTMLElement | null;
    if (at?.closest('.d-line')) at.blur();
    return hideSide('right');
  }
  openAsk();
}
