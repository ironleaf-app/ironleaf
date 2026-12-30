// The notebooks among the notes (shared/notebooks.ts), one list for the whole window: the contents, the tabs along the
// top of a page and the pages down its side all read this. What was found last time, and where the person was in each, is
// kept on this PC, so a page opens with its tabs already there and a notebook opens where it was left.

import { useMemo, useSyncExternalStore } from 'react';
import type { BinderSectionMeta } from '../../../shared/binder';
import { isMachineryTop } from '../../../shared/fewer-folders';
import { countPages, isFreePage, notebookFolders, notebookOf, openNotebook, pagesIn, type Notebook, type NotebookSection } from '../../../shared/notebooks';
import { isPrivatePath } from '../../../shared/private';
import { readProps } from '../../../shared/frontmatter';
import { dailyPageTitle } from '../../../shared/notes-list';
import { saidName, setAside } from '../desk/work/notes';
import { getAreas } from './areas';
import { docs } from './docs';
import { onNoteMoved, onNoteRemoved } from './noteEvents';
import { getState, subscribe, useApp } from './store';

type Metas = Record<string, BinderSectionMeta>;
interface Kept {
  metas: Metas;
  /** The notebook open last. */
  last?: string;
  /** The section open last in each notebook, and the page open last in each section. */
  at: Record<string, string>;
  /** Pages whose own pages are folded away under them. */
  shut: string[];
  /** What is beside a page is shown in a notebook too: asked for, since the pages are down its side already. */
  beside?: boolean;
  /** The pages are not down the side, but behind a button. */
  noList?: boolean;
}
const EMPTY: Kept = { metas: {}, at: {}, shut: [] };

let vault = '';
let kept: Kept = EMPTY;
let version = 0;
/** Whether the folders have been asked since these notes were opened. */
let read = false;
const listeners = new Set<() => void>();
const keyOf = (path: string): string => `nv-notebooks:${path}`;

let saving = 0;
function change(next: Kept): void {
  kept = next;
  version++;
  for (const fn of listeners) fn();
  if (!vault) return;
  const [key, words] = [keyOf(vault), kept];
  clearTimeout(saving);
  saving = window.setTimeout(() => {
    try {
      localStorage.setItem(key, JSON.stringify(words));
    } catch {
      // No room for it on this PC: the folders are read again next time.
    }
  }, 250);
}

function recall(path: string): Kept {
  try {
    const was = JSON.parse(localStorage.getItem(keyOf(path)) ?? 'null') as Partial<Kept> | null;
    if (was && typeof was === 'object') return { metas: was.metas ?? {}, last: was.last, at: was.at ?? {}, shut: Array.isArray(was.shut) ? was.shut : [], beside: was.beside === true, noList: was.noList === true };
  } catch {
    // Nothing kept, or not in one piece.
  }
  return EMPTY;
}

const same = (a: Metas, b: Metas): boolean => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

let asking: Promise<void> | null = null;
let stale = false;
/** What is kept beside the pages, read again: when a folder comes or goes, and when the person comes back to the window,
 *  since another PC or another app may have written it meanwhile. */
export function readNotebooks(): Promise<void> {
  if (asking) {
    stale = true;
    return asking;
  }
  const [mine, folders] = [vault, getState().folders];
  if (!mine || !folders.length) return Promise.resolve();
  asking = window.nv.binder
    .listSectionMeta(folders.filter((f) => !isPrivatePath(f)))
    .then((found) => {
      if (mine !== vault) return;
      const first = !read;
      read = true;
      if (!same(found, kept.metas)) change({ ...kept, metas: found });
      else if (first) change(kept);
    }, () => undefined)
    .finally(() => {
      asking = null;
      if (stale) {
        stale = false;
        void readNotebooks();
      }
    });
  return asking;
}

let folders: readonly string[] | null = null;
let soon = 0;
function look(): void {
  const s = getState();
  const at = s.vault?.path ?? '';
  if (at !== vault) {
    vault = at;
    read = false;
    folders = null;
    kept = at ? recall(at) : EMPTY;
    version++;
    for (const fn of listeners) fn();
  }
  if (!at || s.folders === folders) return;
  folders = s.folders;
  clearTimeout(soon);
  soon = window.setTimeout(() => void readNotebooks(), read ? 120 : 0);
}
subscribe(look);
look();
if (typeof window !== 'undefined') window.addEventListener?.('focus', () => void readNotebooks());

// ── Which folders are notebooks ──

/** Folders the app or an area of the person's has a use for: an order kept in one doesn't make it a notebook. */
function hasUse(top: string): boolean {
  const low = top.toLowerCase();
  if (/^(?:projects|people|meetings|clients|inbox)$/.test(low)) return true;
  if ((getAreas()?.areas ?? []).some((a) => a.folder.split('/')[0].toLowerCase() === low)) return true;
  return !!getState().settings && isMachineryTop(top, { ...setAside(), areas: [] });
}

/** Whether a folder may be made a notebook: anything of the person's own but what the app keeps its things in. */
export const canBeNotebook = (top: string): boolean =>
  !top.includes('/') && !isPrivatePath(top) && !/^(?:projects|people|meetings|clients|inbox|from onenote)$/i.test(top) && (!getState().settings || !isMachineryTop(top, { ...setAside(), areas: [] }));

let books: { of: unknown[]; list: string[] } | null = null;
/** The notebooks' folders, by name. */
export function notebooks(): string[] {
  const s = getState();
  const of = [kept.metas, s.folders, s.settings, getAreas()];
  if (!books || books.of.some((x, i) => x !== of[i])) {
    // Before the folders have been listed, those found last time stand.
    const list = notebookFolders(s.folders.length ? s.folders : Object.keys(kept.metas), kept.metas, hasUse);
    books = { of, list: books && books.list.join('\n') === list.join('\n') ? books.list : list };
  }
  return books.list;
}

/** The notebook a page or a folder is in. */
export const notebookAt = (path: string | undefined): string | null => (path ? notebookOf(path, notebooks()) : null);

const laid = new Map<string, { of: unknown[]; book: Notebook }>();
/** A notebook laid out as it stands now. */
export function notebook(folder: string): Notebook {
  const s = getState();
  const all = notebooks();
  const of = [s.notes, s.files, s.folders, kept.metas, all];
  const had = laid.get(folder);
  if (had && had.of.every((x, i) => x === of[i])) return had.book;
  const notes = s.notes.filter((n) => n.path.startsWith(`${folder}/`)).map((n) => ({ path: n.path, title: n.title, label: saidPage(n), mtime: n.mtime, props: n.props }));
  const book = openNotebook(folder, { notes, files: s.files, folders: s.folders, metas: kept.metas, notebooks: all });
  if (laid.size > 24) laid.clear();
  laid.set(folder, { of, book });
  return book;
}

/** A page's name down the side: a day by its day; a date somebody wrote in it stays, since it is what tells two apart. */
export const saidPage = (n: { title: string; label?: string }): string => {
  const day = dailyPageTitle(n.title);
  return day || (/^\d{4}-/.test(n.title) ? saidName({ title: n.title, label: n.label }) : (n.label ?? n.title));
};

const watch = (fn: () => void) => {
  listeners.add(fn);
  const off = subscribe(fn);
  return () => (listeners.delete(fn), off());
};
export const useNotebooks = (): string[] => useSyncExternalStore(watch, notebooks);
export const useNotebook = (folder: string | null): Notebook | null => useSyncExternalStore(watch, () => (folder ? notebook(folder) : null));
export const useNotebookAt = (path: string | undefined): string | null => useSyncExternalStore(watch, () => notebookAt(path));

/** How many pages each has, and how many notes are in none. */
export function usePageCounts(): Map<string, number> {
  const files = useApp((s) => s.files);
  const all = useNotebooks();
  return useMemo(() => countPages(files.map((f) => f.rel), all), [files, all]);
}

// ── Where the person was ──

export const lastNotebook = (): string | null => {
  const all = notebooks();
  return kept.last && all.includes(kept.last) ? kept.last : (all[0] ?? null);
};
export const useLastNotebook = (): string | null => useSyncExternalStore(watch, lastNotebook);

/** A page was opened, or a section with none in it. */
export function wasAt(path: string): void {
  const book = notebookAt(path);
  if (!book) return;
  const section = /\.(?:md|canvas)$/i.test(path) ? path.slice(0, path.lastIndexOf('/')) : path;
  const page = section === path ? undefined : path;
  if (kept.last === book && kept.at[book] === section && (!page || kept.at[`${section}\n`] === page)) return;
  change({ ...kept, last: book, at: { ...kept.at, [book]: section, ...(page ? { [`${section}\n`]: page } : {}) } });
}
/** The page a section opens on: the one open last, else its first. */
export function pageToOpen(section: NotebookSection): string | null {
  const all = pagesIn(section);
  const was = kept.at[`${section.folder}\n`];
  return (all.find((p) => p.path === was) ?? all[0])?.path ?? null;
}
/** The section a notebook opens on. */
export const sectionToOpen = (book: Notebook): NotebookSection | null => book.sections.find((s) => s.folder === kept.at[book.folder]) ?? book.sections.find((s) => s.count) ?? book.sections[0] ?? null;

export const useFolded = (): readonly string[] => useSyncExternalStore(watch, () => kept.shut);
export function foldPage(path: string, shut: boolean): void {
  const rest = kept.shut.filter((p) => p !== path);
  change({ ...kept, shut: shut ? [...rest, path].slice(-400) : rest });
}

export const useBookBeside = (): boolean => useSyncExternalStore(watch, () => !!kept.beside);
export const showBookBeside = (beside: boolean): void => change({ ...kept, beside });
export const bookBeside = (): boolean => !!kept.beside;
export const useNoList = (): boolean => useSyncExternalStore(watch, () => !!kept.noList);
export const noList = (): boolean => !!kept.noList;
export const hideList = (noList: boolean): void => change({ ...kept, noList });

/** What is kept of a folder changed here at once, before it is on disk. */
export const metaNow = (folder: string): BinderSectionMeta | undefined => kept.metas[folder];
export function metaIs(folder: string, meta: BinderSectionMeta | null): void {
  const { [folder]: _, ...rest } = kept.metas;
  change({ ...kept, metas: meta ? { ...rest, [folder]: meta } : rest });
}
/** Whether the folders have been looked at yet: until then nothing says there are no notebooks. */
export const useNotebooksRead = (): boolean => useSyncExternalStore(watch, () => read);

// ── Following what is renamed, moved or deleted ──

const under = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`) || path === `${folder}\n`;
onNoteMoved((from, to) => {
  const follow = (path: string) => (under(path, from) ? `${to}${path.slice(from.length)}` : path);
  const metas = Object.fromEntries(Object.entries(kept.metas).map(([f, m]) => [follow(f), m]));
  // A page renamed keeps its place among the others.
  const [a, b] = [from.lastIndexOf('/'), to.lastIndexOf('/')];
  const folder = from.slice(0, Math.max(0, a));
  const order = metas[folder]?.order;
  const [was, now] = [from.slice(a + 1), to.slice(b + 1)];
  if (order && folder === to.slice(0, Math.max(0, b)) && order.includes(was)) {
    const next = order.map((n) => (n === was ? now : n));
    metas[folder] = { ...metas[folder], order: next };
    void window.nv.binder.writeSectionMeta(folder, { order: next }).catch(() => undefined);
  }
  const at = Object.fromEntries(Object.entries(kept.at).map(([k, v]) => [follow(k), follow(v)]));
  change({ ...kept, metas, at, last: kept.last && follow(kept.last), shut: kept.shut.map(follow) });
});
onNoteRemoved((path) => {
  if (!Object.keys(kept.metas).some((f) => under(f, path))) return;
  change({ ...kept, metas: Object.fromEntries(Object.entries(kept.metas).filter(([f]) => !under(f, path))) });
});

/** Whether a note is laid out freely: by its own words while it is open, else by what is known of it. */
export function isFree(path: string | null | undefined): boolean {
  if (!path) return false;
  const text = docs.text(path);
  return isFreePage(text === undefined ? getState().byPath.get(path)?.props : (readProps(text) as Record<string, unknown>));
}
