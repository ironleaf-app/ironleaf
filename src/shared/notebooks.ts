// SPDX-License-Identifier: AGPL-3.0-or-later
// Notebooks: a folder that says it is one, the folders in it its sections, the notes and canvases in those its pages.
// Nothing about a page changes by being in one. What makes the folder a notebook, and each section's colour, place and
// order of pages, is kept beside them in `.section.json` (binder.ts). docs/FORMAT.md says it for people.

import { BINDER_COLORS, buildSectionPages, compareOrderThenTitle, emptyChapters, flattenBinderPages, normalizeBinderColor, parseOrder, type BinderColorToken, type BinderNoteInput, type BinderPageNode, type BinderSectionMeta } from './binder';
import { isPrivatePath } from './private';

export { isFreePage } from './frontmatter';

export type Metas = Readonly<Record<string, BinderSectionMeta | null | undefined>>;
export type NotebookPage = BinderPageNode;

export interface NotebookSection {
  folder: string;
  name: string;
  colour: BinderColorToken;
  /** Somebody chose that colour; without it, it is one that differs from its neighbours'. */
  chosen: boolean;
  /** The pages that lie in the notebook's own folder, in no section. */
  loose: boolean;
  /** The topmost pages, each with those under it. */
  pages: NotebookPage[];
  count: number;
  /** What else lies in its folder: a PDF, a spreadsheet. */
  files: string[];
}

export interface Notebook {
  folder: string;
  name: string;
  sections: NotebookSection[];
  count: number;
}

/** Where what comes from OneNote is put, a folder for each notebook. */
export const ONENOTE_FOLDER = 'From OneNote';
/** What the pages in no section are called. */
export const LOOSE_NAME = 'Pages';

const folderOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const inside = (path: string, folder: string): boolean => path.startsWith(`${folder}/`);
const shut = (path: string): boolean => isPrivatePath(path) || path.split('/').some((s) => s.startsWith('.'));

/**
 * The folders that are notebooks. One says so itself. Those made before a folder could say so are known by what was kept
 * beside their pages: each folder of the OneNote move, and a top folder whose pages were put in an order. `own` are the
 * folders the app and the person's areas have a use for already, which are never taken for one.
 */
export function notebookFolders(folders: readonly string[], metas: Metas, own: (top: string) => boolean = () => false): string[] {
  const there = new Set(folders);
  const out = new Set<string>();
  const could = (folder: string) => there.has(folder) && !shut(folder);
  for (const [folder, meta] of Object.entries(metas)) if (meta?.notebook && could(folder)) out.add(folder);
  for (const folder of folders) {
    if (folderOf(folder) === ONENOTE_FOLDER && metas[folder]?.notebook === undefined && could(folder)) out.add(folder);
    const top = folder.split('/')[0];
    const meta = metas[folder];
    if (!meta || meta.notebook !== undefined || out.has(top) || metas[top]?.notebook === false || top === ONENOTE_FOLDER || own(top) || !could(top)) continue;
    if (![...out].some((n) => folder === n || inside(folder, n))) out.add(top);
  }
  return [...out].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'en-AU', { numeric: true }) || a.localeCompare(b));
}

/** The notebook a file or a folder is in, the nearest when one lies in another; a notebook is in itself. */
export function notebookOf(path: string, notebooks: readonly string[]): string | null {
  let best: string | null = null;
  for (const n of notebooks) if ((path === n || inside(path, n)) && (!best || n.length > best.length)) best = n;
  return best;
}

const PAGE = /\.(?:md|canvas)$/i;
export const isPagePath = (path: string): boolean => PAGE.test(path);

/** How many pages each notebook has, said without laying them all out. */
export function countPages(paths: Iterable<string>, notebooks: readonly string[]): Map<string, number> {
  const out = new Map(notebooks.map((n) => [n, 0]));
  if (!notebooks.length) return out;
  const known = new Map<string, string | null>();
  for (const path of paths) {
    if (!isPagePath(path)) continue;
    const folder = folderOf(path);
    let n = known.get(folder);
    if (n === undefined) known.set(folder, (n = notebookOf(folder, notebooks)));
    if (n !== null) out.set(n, out.get(n)! + 1);
  }
  return out;
}

export interface NotebookFrom {
  /** The notes, named as they are said. */
  notes: readonly BinderNoteInput[];
  /** Every file: the canvases are pages too, and the rest is told of. */
  files?: readonly { rel: string; kind: string; mtime?: number }[];
  folders?: readonly string[];
  metas?: Metas;
  /** All the notebooks, so one lying in this one keeps its own pages. */
  notebooks?: readonly string[];
}

/** A colour for each section nobody chose one for, in turn, never the one beside it. */
function coloured(chosen: readonly (BinderColorToken | null)[]): BinderColorToken[] {
  const out: BinderColorToken[] = [];
  chosen.forEach((c, i) => {
    if (c) return void out.push(c);
    const beside = new Set([out[i - 1], chosen[i + 1]]);
    let at = i;
    while (beside.has(BINDER_COLORS[at % BINDER_COLORS.length])) at++;
    out.push(BINDER_COLORS[at % BINDER_COLORS.length]);
  });
  return out;
}

/** One notebook laid out: its sections in their order, the pages of each in theirs. */
export function openNotebook(folder: string, from: NotebookFrom): Notebook {
  const metas = from.metas ?? {};
  const others = (from.notebooks ?? []).filter((n) => n !== folder && inside(n, folder));
  const mine = (path: string) => (path === folder || inside(path, folder)) && !shut(path) && !others.some((n) => path === n || inside(path, n));

  const pages = new Map<string, BinderNoteInput[]>();
  const rest = new Map<string, string[]>();
  const put = <T>(map: Map<string, T[]>, key: string, one: T) => void (map.get(key)?.push(one) ?? map.set(key, [one]));
  for (const n of from.notes) if (inside(n.path, folder) && mine(n.path)) put(pages, folderOf(n.path), n);
  const files = (from.files ?? []).filter((f) => inside(f.rel, folder) && mine(f.rel));
  for (const f of files) {
    if (f.kind === 'canvas') put(pages, folderOf(f.rel), { path: f.rel, title: nameOf(f.rel).replace(/\.canvas$/i, ''), mtime: f.mtime });
    else if (f.kind !== 'note') put(rest, folderOf(f.rel), f.rel);
  }
  const empty = emptyChapters((from.folders ?? []).filter((f) => f !== folder && mine(f)), files.map((f) => f.rel), metas);

  const made = [...new Set([...(pages.has(folder) ? [folder] : []), ...pages.keys(), ...empty])].map((f) => {
    const notes = pages.get(f) ?? [];
    const meta = metas[f];
    // An older notebook kept these in its pages' own properties.
    const said = [...notes].sort((a, b) => compareOrderThenTitle({ order: parseOrder(a.props?.binder_order), title: a.title }, { order: parseOrder(b.props?.binder_order), title: b.title }));
    const first = <T>(own: T | null | undefined, read: (n: BinderNoteInput) => T | null): T | null => own ?? said.reduce<T | null>((v, n) => v ?? read(n), null);
    return {
      folder: f,
      name: f === folder ? LOOSE_NAME : f.slice(folder.length + 1).split('/').join(' / '),
      loose: f === folder,
      colour: first(meta?.color, (n) => normalizeBinderColor(n.props?.section_color)),
      order: first(meta?.sectionOrder, (n) => parseOrder(n.props?.section_order)),
      pages: buildSectionPages(notes, f, meta?.order),
      count: notes.length,
      files: (rest.get(f) ?? []).sort((a, b) => a.localeCompare(b, 'en-AU', { numeric: true })),
    };
  });
  // Placed ones first in their places, then the pages in no section, then the rest by name.
  made.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || Number(b.loose) - Number(a.loose) || a.name.localeCompare(b.name, 'en-AU', { numeric: true }));
  const colours = coloured(made.map((s) => s.colour));
  const sections = made.map(({ colour, order: _, ...s }, i): NotebookSection => ({ ...s, colour: colours[i], chosen: !!colour }));
  return { folder, name: nameOf(folder), sections, count: sections.reduce((n, s) => n + s.count, 0) };
}

/** The pages of a section as they stand down the side, each under the one it belongs to. */
export const pagesIn = (section: NotebookSection): NotebookPage[] => flattenBinderPages(section.pages);

export const sectionOf = (path: string, book: Notebook): NotebookSection | null => book.sections.find((s) => s.folder === folderOf(path)) ?? null;

/** The page to open once this one is gone: the one after it in its section, else the one before. */
export function pageBeside(path: string, section: NotebookSection): NotebookPage | null {
  const all = pagesIn(section);
  const at = all.findIndex((p) => p.path === path);
  return at < 0 ? (all[0] ?? null) : (all[at + 1] ?? all[at - 1] ?? null);
}

/** The first colour no section of the notebook has, or the one longest unused. */
export function nextColour(book: Pick<Notebook, 'sections'> | null): BinderColorToken {
  const had = book?.sections.map((s) => s.colour) ?? [];
  return [...BINDER_COLORS].sort((a, b) => had.lastIndexOf(a) - had.lastIndexOf(b))[0];
}

/** Which of the tabs stand in the room there is, from their widths. What doesn't fit is behind a tab of its own at the end
 *  (`more` wide), and the open one always shows. */
export function tabsThatFit(widths: readonly number[], room: number, more: number, gap: number, open: number): number[] {
  const all = widths.map((_, i) => i);
  const long = (some: readonly number[]) => some.reduce((n, i) => n + widths[i] + gap, 0);
  if (long(all) <= room) return all;
  const out: number[] = [];
  const left = room - more - gap - (open >= 0 ? widths[open] + gap : 0);
  for (const i of all) {
    if (i === open) out.push(i);
    else if (long(out.filter((x) => x !== open)) + widths[i] + gap <= left) out.push(i);
    else {
      if (open > i) out.push(open);
      break;
    }
  }
  return out;
}

export interface Ticks {
  open: number;
  done: number;
}
/** The one small line under a page's name: what is left to do on it, else when it was last written in, else its day. */
export function pageSays(page: { free?: boolean; canvas?: boolean; mtime?: number; day?: string | null }, ticks: Ticks | undefined, now: Date): string {
  if (ticks?.open) return `${ticks.open} to do`;
  if (ticks?.done) return 'All done';
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ago = page.mtime ? Math.round((start(now) - start(new Date(page.mtime))) / 86_400_000) : NaN;
  if (page.free) return 'Free page';
  if (page.canvas) return 'Canvas';
  if (ago === 0) return 'Changed today';
  if (ago === 1) return 'Changed yesterday';
  const at = page.day ? new Date(`${page.day}T12:00:00`) : page.mtime ? new Date(page.mtime) : null;
  if (!at || Number.isNaN(at.getTime())) return '';
  return at.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
