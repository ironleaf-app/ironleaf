// Bookmarks: notes, files, folders, headings and searches kept to hand, in groups if the person wants, per folder of notes.

import { useSyncExternalStore } from 'react';
import { newId } from './workspace';
import { toast } from './store';

export type Bookmark =
  | { id: string; type: 'file'; path: string; title?: string }
  | { id: string; type: 'folder'; path: string; title?: string }
  | { id: string; type: 'heading'; path: string; heading: string; title?: string }
  | { id: string; type: 'search'; query: string; title?: string }
  | { id: string; type: 'group'; title: string; items: Bookmark[] };

let items: Bookmark[] = [];
const listeners = new Set<() => void>();

function set(next: Bookmark[]): void {
  items = next;
  for (const fn of listeners) fn();
  void window.nv.state.save('bookmarks', items).catch(() => toast('Bookmarks could not be saved on this PC just now. They may not be there next time.'));
}

export function useBookmarks(): Bookmark[] {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => items,
  );
}

export async function loadBookmarks(): Promise<void> {
  const saved = await window.nv.state.load<Bookmark[]>('bookmarks').catch(() => null);
  items = Array.isArray(saved) ? saved.filter((b) => b && typeof b.id === 'string' && typeof b.type === 'string') : [];
  for (const fn of listeners) fn();
}

const flat = (list: Bookmark[]): Bookmark[] => list.flatMap((b) => (b.type === 'group' ? [b, ...flat(b.items)] : [b]));

export function isBookmarked(path: string): boolean {
  return flat(items).some((b) => (b.type === 'file' || b.type === 'folder') && b.path === path);
}

type NewBookmark = { type: 'file'; path: string; title?: string } | { type: 'folder'; path: string; title?: string } | { type: 'heading'; path: string; heading: string; title?: string } | { type: 'search'; query: string; title?: string } | { type: 'group'; title: string; items: Bookmark[] };

/** `group`: in that group rather than at the end of the list. */
export function addBookmark(b: NewBookmark, group?: string | null): void {
  // Found first (W5-21): the same page, heading or search is never stacked twice.
  const same = (x: Bookmark): boolean =>
    (b.type === 'file' && x.type === 'file' && x.path === b.path) ||
    (b.type === 'folder' && x.type === 'folder' && x.path === b.path) ||
    (b.type === 'heading' && x.type === 'heading' && x.path === b.path && x.heading === b.heading) ||
    (b.type === 'search' && x.type === 'search' && x.query === b.query);
  if (b.type !== 'group' && flat(items).some(same)) return;
  const made = { ...b, id: newId('b') } as Bookmark;
  set(group ? items.map((g) => (g.id === group && g.type === 'group' ? { ...g, items: [...g.items, made] } : g)) : [...items, made]);
}

export function toggleBookmark(path: string, type: 'file' | 'folder' = 'file'): boolean {
  if (isBookmarked(path)) {
    set(removeWhere(items, (b) => (b.type === 'file' || b.type === 'folder') && b.path === path));
    return false;
  }
  addBookmark({ type, path });
  return true;
}

function removeWhere(list: Bookmark[], test: (b: Bookmark) => boolean): Bookmark[] {
  return list.filter((b) => !test(b)).map((b) => (b.type === 'group' ? { ...b, items: removeWhere(b.items, test) } : b));
}

export function removeBookmark(id: string): void {
  set(removeWhere(items, (b) => b.id === id));
}

export function renameBookmark(id: string, title: string): void {
  const walk = (list: Bookmark[]): Bookmark[] => list.map((b) => (b.id === id ? { ...b, title } : b.type === 'group' ? { ...b, items: walk(b.items) } : b));
  set(walk(items));
}

/** The list with one put before another, or at the end of its group or of them all. */
function placed(list: Bookmark[], item: Bookmark, beforeId: string | null, groupId: string | null): Bookmark[] {
  const put = (of: Bookmark[], inGroup: boolean): Bookmark[] => {
    if ((groupId === null && !inGroup) || inGroup) {
      const at = beforeId ? of.findIndex((b) => b.id === beforeId) : -1;
      if (at >= 0) return [...of.slice(0, at), item, ...of.slice(at)];
    }
    return of.map((b) => (b.type === 'group' && b.id === groupId ? { ...b, items: beforeId ? put(b.items, true) : [...b.items, item] } : b.type === 'group' ? { ...b, items: put(b.items, true) } : b));
  };
  const next = put(list, false);
  return flat(next).some((b) => b.id === item.id) ? next : [...next, item];
}

/** Moves a bookmark before another (or to the end of a group). */
export function moveBookmark(id: string, beforeId: string | null, groupId: string | null = null): void {
  const item = flat(items).find((b) => b.id === id);
  if (item) set(placed(removeWhere(items, (b) => b.id === id), item, beforeId, groupId));
}

/** One just removed, back where it was. */
export function putBackBookmark(b: Bookmark, beforeId: string | null, groupId: string | null): void {
  if (!flat(items).some((x) => x.id === b.id)) set(placed(items, b, beforeId, groupId));
}

/** A file or folder moved: bookmarks follow it. */
export function bookmarksRenamed(from: string, to: string): void {
  const move = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
  let changed = false;
  const walk = (list: Bookmark[]): Bookmark[] =>
    list.map((b) => {
      if (b.type === 'group') return { ...b, items: walk(b.items) };
      if ((b.type === 'file' || b.type === 'folder' || b.type === 'heading') && move(b.path) !== b.path) {
        changed = true;
        return { ...b, path: move(b.path) };
      }
      return b;
    });
  const next = walk(items);
  if (changed) set(next);
}

// They live with the notes, so a change made on another computer is read again here.
try {
  window.nv.on.stateChanged((names) => void (names.includes('bookmarks') && loadBookmarks()));
} catch {
  // A window without the app behind it (a test page): nothing to hear.
}
