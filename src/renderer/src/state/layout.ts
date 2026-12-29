// The desk as it lies now, the desks before it (Back) and after it (Forward), and the open editors. Remembered per vault.

import { useSyncExternalStore } from 'react';
import type { EditorView } from '@codemirror/view';
import { isPrivatePath } from '../../../shared/private';
import { POPOUT } from '../lib/popout';
import { onNoteMoved } from './noteEvents';
import { armRestore } from './pageScroll';
import { getState } from './store';
import { activeGroup, activeTab, defaultWorkspace, groups, open as openPlace, removed, renamed, restore, withoutPrivate, type TabState, type ViewType, type Workspace } from './workspace';

let ws: Workspace = defaultWorkspace();
let loaded = false;
const listeners = new Set<() => void>();
const changeListeners = new Set<(prev: Workspace, next: Workspace) => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

export function getWorkspace(): Workspace {
  return ws;
}

export function useWorkspace(): Workspace {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => ws,
  );
}

/**
 * Focus leaves a page before the page goes (3.1.1 speed, 10 Dec 2026). A click on a list row focuses the row, and
 * when the page holding it is taken down with the focus still inside, Chromium settles the focus in the middle of
 * React's removal and works out the whole page's styles again there and then, half-changed. Opening a note from the
 * Notes list spent a third of its time doing that. Let go here, before anything changes, it costs nothing: the
 * focus ends on the page body either way, and the new page takes it as it always did (the editor, or its heading).
 * A box or editor being typed in keeps its caret unless another kind of page takes its place.
 */
function releaseLeavingFocus(next: Workspace): void {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return;
  const holder = active.closest<HTMLElement>('[data-sheet]');
  if (!holder) return;
  const after = groups(next.root).flatMap((g) => g.tabs).find((t) => t.id === holder.dataset.sheet);
  // An empty sheet stands for a page (desk/stand.ts), and is drawn as it: that page is still there.
  if (!after || (after.type !== holder.dataset.type && after.type !== 'empty')) return active.blur();
  if (after.type === 'empty') return;
  // Words being written keep their caret while the same note stays (a rename moves its path with the caret in it); a
  // title box lets go when the note under it changes, so its rename is saved before the page goes.
  const typing = active.isContentEditable || active.matches('input, textarea, select');
  if ((after.path ?? '') !== (holder.dataset.path ?? '') && (!typing || !active.closest('.cm-editor'))) active.blur();
}

// ── Back and Forward ────────────────────────────────────────────────────────────────────────────────────────────────
// The whole desk goes back, not one sheet of it: which sheets lay there, in their order, and which was in front.

interface Desk {
  tabs: TabState[];
  active: string;
}
const DESKS = 60;
let past: Desk[] = [];
let ahead: Desk[] = [];
let travelling = false;

const deskOf = (w: Workspace): Desk => {
  const g = activeGroup(w);
  return { tabs: g.tabs, active: g.active };
};
const laid = (d: Desk): Workspace => {
  const g = activeGroup(ws);
  return { ...ws, root: { ...g, tabs: d.tabs, active: d.active }, activeGroup: g.id };
};

function travel(from: Desk[], to: Desk[]): boolean {
  const desk = from.pop();
  if (!desk) return false;
  to.push(deskOf(ws));
  // A note deleted since is not laid out again.
  const known = new Set(getState().files.map((f) => f.rel));
  const next = removed(laid(desk), (p) => known.has(p) || isPrivatePath(p));
  travelling = true;
  try {
    for (const t of desk.tabs) armRestore(t.id);
    setWorkspace(next);
  } finally {
    travelling = false;
  }
  return true;
}
export const goBack = (): boolean => travel(past, ahead);
export const goForward = (): boolean => travel(ahead, past);
export const canGo = (): { back: boolean; forward: boolean } => ({ back: past.length > 0, forward: ahead.length > 0 });

/** Private notes locked: no desk behind or ahead still shows one. */
export function forgetPrivateDesks(): void {
  const clean = (d: Desk): Desk | null => {
    const tabs = d.tabs.filter((t) => !isPrivatePath(t.path));
    return tabs.length ? { tabs, active: tabs.some((t) => t.id === d.active) ? d.active : tabs[tabs.length - 1].id } : null;
  };
  past = past.map(clean).filter((d) => d !== null);
  ahead = ahead.map(clean).filter((d) => d !== null);
}

// A note renamed or moved keeps its place on every desk.
onNoteMoved((from, to) => {
  const move = (d: Desk): Desk => deskOf(renamed(laid(d), from, to));
  past = past.map(move);
  ahead = ahead.map(move);
});

export function setWorkspace(next: Workspace | ((w: Workspace) => Workspace)): void {
  const value = typeof next === 'function' ? next(ws) : next;
  if (value === ws) return;
  const prev = ws;
  releaseLeavingFocus(value);
  if (loaded && !travelling && value.nav !== prev.nav) {
    past = [...past.slice(1 - DESKS), deskOf(prev)];
    ahead = [];
  }
  ws = value;
  for (const fn of listeners) fn();
  for (const fn of changeListeners) fn(prev, value);
  // A pop-out window keeps no layout of its own (3.1 wave C): the main window's saved tabs stay as they are.
  if (!loaded || POPOUT) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void window.nv.state.save('workspace', withoutPrivate(ws)).catch(() => {}), 800);
}

/** The layout saved for this folder of notes, or a fresh one. */
export async function loadWorkspace(): Promise<void> {
  loaded = false;
  past = [];
  ahead = [];
  if (POPOUT) {
    // A pop-out (3.1 wave C, lib/popout.ts): one page, both sides shut.
    const base = defaultWorkspace();
    ws = openPlace({ ...base, left: { ...base.left, open: false }, right: { ...base.right, open: false } }, { type: POPOUT.type as ViewType, ...(POPOUT.path ? { path: POPOUT.path } : {}) }, 'current');
    loaded = true;
    for (const fn of listeners) fn();
    return;
  }
  const saved = restore(await window.nv.state.load('workspace').catch(() => null));
  ws = saved ?? defaultWorkspace();
  loaded = true;
  for (const fn of listeners) fn();
}

export async function saveWorkspaceNow(): Promise<void> {
  clearTimeout(saveTimer);
  if (loaded && !POPOUT) await window.nv.state.save('workspace', withoutPrivate(ws)).catch(() => {});
}

/** What a note tab offers to commands (formatting, templates, links) and to panels (outline, auto-link). */
export interface NoteEditor {
  path: string;
  view(): EditorView | null;
  getText(): string;
  /** Turns each phrase into a link to its note, trying its line first, as one change; a note with no phrase to carry
   *  it goes in a "See also" line at the foot. How many were made. */
  makeLinks(links: readonly { phrase: string; title: string; target: string; line?: number }[]): number;
  insertAtCursor(text: string): void;
  /** Goes to a line (from 0); with `span`, lights that many more lines after it for a moment (a cited passage). */
  scrollToLine(line: number, span?: number): void;
  focus(): void;
}

const editors = new Map<string, NoteEditor>();
const editorListeners = new Set<() => void>();
let editorsVersion = 0;

export function registerEditor(tabId: string, editor: NoteEditor | null): void {
  if (editor) editors.set(tabId, editor);
  else editors.delete(tabId);
  editorsVersion++;
  for (const fn of editorListeners) fn();
}

/** The back of a page while a tab is turned over: what is typed, and every command that changes words, is for it then. */
export const backEditors = new Map<string, EditorView>();

export function editorFor(tabId: string): NoteEditor | undefined {
  return editors.get(tabId);
}

/** The editors showing a note (in any tab), the active tab's first. */
export function editorsOf(path: string): NoteEditor[] {
  const active = editors.get(activeTab(getWorkspace()).id);
  const all = [...editors.values()].filter((e) => e.path === path);
  return active?.path === path ? [active, ...all.filter((e) => e !== active)] : all;
}

/** Bumps when an editor appears or goes, for panels that follow the active one. */
export function useEditorsVersion(): number {
  return useSyncExternalStore(
    (fn) => {
      editorListeners.add(fn);
      return () => editorListeners.delete(fn);
    },
    () => editorsVersion,
  );
}

/** Where to go once a note's editor is ready: a line or a heading (from search, backlinks, links to headings). */
const pendingReveal = new Map<string, { line?: number; heading?: string; span?: number }>();

const revealListeners = new Set<(path: string) => void>();

export function revealLater(path: string, where: { line?: number; heading?: string; span?: number }): void {
  pendingReveal.set(path, where);
  for (const fn of revealListeners) fn(path);
}

/** Told when a place is asked for in a file, for a tab already showing it (a PDF taking a [[file.pdf#page=4]] link). */
export function onReveal(fn: (path: string) => void): () => void {
  revealListeners.add(fn);
  return () => revealListeners.delete(fn);
}

export function takeReveal(path: string): { line?: number; heading?: string; span?: number } | undefined {
  const where = pendingReveal.get(path);
  pendingReveal.delete(path);
  return where;
}
