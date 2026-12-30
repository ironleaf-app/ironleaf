// What can be done to a notebook, its sections and its pages. All of it is folders, files and what is kept beside them
// (state/notebooks.ts), and each thing done has one Undo that puts it all back.

import { reorderPageList, pageFileName, type BinderColorToken, type BinderSectionMeta } from '../../../../shared/binder';
import { isoDay } from '../../../../shared/days';
import { templateFor } from '../../../../shared/folder-templates';
import { isPagePath, nextColour, pageBeside, pagesIn, sectionOf, type Notebook, type NotebookPage, type NotebookSection } from '../../../../shared/notebooks';
import { NOTE_TYPE, typeOfNote } from '../../../../shared/note-types';
import { paperStart } from '../../../../shared/paper-lines';
import { cleanFileName } from '../../../../shared/paths';
import { setNoteProp } from '../../../../shared/views';
import { handOver, holdKeys, letGo } from '../../lib/typeAhead';
import * as A from '../../state/actions';
import { getWorkspace, setWorkspace } from '../../state/layout';
import { onNoteMoved, onNoteRemoved } from '../../state/noteEvents';
import { getNoteTypes, notesTabPath } from '../../state/noteTypes';
import { canBeNotebook, lastNotebook, metaIs, metaNow, notebook, notebookAt, notebooks, pageToOpen, sectionToOpen } from '../../state/notebooks';
import { setProp } from '../../state/savedViews';
import { getState, loadFiles, loadNotes, prefs, showError } from '../../state/store';
import * as W from '../../state/workspace';
import { markWriteFirst, takePropose } from '../../state/writeFirst';
import { PATHS } from '../paths';
import { offer } from '../work/jobs';

type Where = W.Where;

/** Kept beside a folder's pages: shown at once, then on disk; put back as it was if it can't be written. */
async function keep(folder: string, patch: Partial<BinderSectionMeta>): Promise<void> {
  const was = metaNow(folder);
  metaIs(folder, { ...was, ...patch, version: 1 });
  try {
    metaIs(folder, await window.nv.binder.writeSectionMeta(folder, patch));
  } catch (err) {
    metaIs(folder, was ?? null);
    throw err;
  }
}
const tried = async <T>(run: () => Promise<T>): Promise<T | null> => run().catch((err) => (showError(err), null));

const orderOf = (section: NotebookSection): string[] => pagesIn(section).map((p) => pageFileName(p.path));

// ── Going about ──

/** The tab of a section with nothing in it, and of the notebooks when there are none. */
export const openSection = (folder: string, where: Where = 'turn'): void => setWorkspace((ws) => W.open(ws, { type: 'binder', path: folder }, where));

export function goSection(section: NotebookSection, where: Where = 'turn'): void {
  const page = pageToOpen(section);
  if (page) A.openPath(page, { where });
  else openSection(section.folder, where);
}
export function goNotebook(folder: string, where: Where = 'turn'): void {
  const section = sectionToOpen(notebook(folder));
  if (section) goSection(section, where);
  else openSection(folder, where);
}
/** The notebook open last, where it was left; every note while there is no notebook. */
export function openNotebooks(where: Where = 'turn'): void {
  const last = lastNotebook();
  if (last) goNotebook(last, where);
  else setWorkspace((ws) => W.open(ws, { type: 'type', path: notesTabPath('') }, where));
}
/** A folder of a notebook, asked for from elsewhere: the section it is, or the notebook. */
export function openFolderIn(folder: string, where: Where = 'turn'): void {
  const book = notebookAt(folder);
  if (!book) return;
  const section = notebook(book).sections.find((s) => s.folder === folder);
  if (section && folder !== book) goSection(section, where);
  else goNotebook(book, where);
}
/** The page before or after the one open, on into the next section. */
export function pageAlong(path: string, by: 1 | -1): string | null {
  const book = notebookAt(path);
  if (!book) return null;
  const all = notebook(book).sections.flatMap(pagesIn);
  const at = all.findIndex((p) => p.path === path);
  return at < 0 ? null : (all[at + by]?.path ?? null);
}

// ── Pages ──

export interface PageAsk {
  /** Laid out freely: click anywhere and type. */
  free?: boolean;
  under?: NotebookPage;
  where?: Where;
}

function startOf(folder: string, ask: PageAsk): string {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  let words = setNoteProp(ask.free ? '' : paperStart(prefs().newPaper), 'created', `${isoDay(now)}T${time}`);
  if (ask.free) words = setNoteProp(words, 'page', 'free');
  if (ask.under) words = setNoteProp(words, 'parent', ask.under.title);
  // A section called Meetings would make a meeting of it.
  const kind = typeOfNote({ path: `${folder}/Page.md` }, getNoteTypes(), prefs().templatesFolder);
  return kind && kind !== NOTE_TYPE ? setNoteProp(words, 'type', NOTE_TYPE) : words;
}

/** A page at the end of a section, open and ready for its name. One left with nothing on it leaves nothing behind. */
export async function newPage(section: NotebookSection, ask: PageAsk = {}): Promise<string | null> {
  const { folder } = section;
  const from = ask.free || ask.under ? undefined : templateFor(prefs().folderTemplates, folder);
  holdKeys();
  try {
    const made = from ? await (await import('../../state/startFrom')).noteFrom(from, { folder, where: ask.where }) : undefined;
    if (made === null) return letGo(), null;
    const path = made ?? (await window.nv.files.create(folder, 'Untitled', '.md', startOf(folder, ask)));
    // It is on the list as it opens, not a moment later.
    await Promise.all([loadNotes(), loadFiles()]);
    await keep(folder, { order: [...orderOf(section).filter((n) => n !== pageFileName(path)), pageFileName(path)] });
    if (!made) {
      markWriteFirst(path);
      // It has a home already.
      takePropose(path);
      A.openMade(path, 'Untitled', ask.where ?? 'turn');
      handOver();
    }
    return path;
  } catch (err) {
    letGo();
    showError(err);
    return null;
  }
}

const parentIs = (page: string, title: string | null) => setProp(page, 'parent', title, { quiet: true });

/**
 * A page put somewhere else: before or after another, under the page that one is under; or at the end of a section. The
 * pages under it go with it.
 */
export async function putPage(page: NotebookPage, to: NotebookSection, beside?: { page: NotebookPage; side: 'before' | 'after' }): Promise<string | null> {
  const from = page.folder;
  const [wasThere, wasHere] = [metaNow(to.folder)?.order ?? orderOf(to), metaNow(from)?.order];
  const all = pagesIn(to);
  const mother = beside ? (all.find((p) => p.children.includes(beside.page)) ?? null) : null;
  const under = (p: NotebookPage): NotebookPage[] => p.children.flatMap((c) => [c, ...under(c)]);
  const family = [page, ...under(page)];
  if (beside && family.includes(beside.page)) return null;
  return tried(async () => {
    const moved: { from: string; to: string }[] = [];
    if (from !== to.folder)
      for (const p of family) {
        const at = await A.movePath(p.path, `${to.folder}/${pageFileName(p.path)}`);
        if (!at) {
          if (p === page) return null;
          continue;
        }
        moved.push({ from: p.path, to: at });
      }
    const now = moved[0]?.to ?? page.path;
    const file = pageFileName(now);
    const along = moved.slice(1).map((m) => pageFileName(m.to));
    const names = orderOf(to).filter((n) => !along.includes(n));
    await keep(to.folder, { order: [...(beside ? reorderPageList(names, file, pageFileName(beside.page.path), beside.side) : [...names.filter((n) => n !== file), file]), ...along] });
    const motherWas = page.parentTitle;
    const motherNow = mother?.title ?? null;
    if (motherWas !== motherNow) await parentIs(now, motherNow);
    offer(from === to.folder ? `Moved “${page.label}”.` : `Moved “${page.label}” to ${to.name}.`, async () => {
      for (const m of moved.toReversed()) await A.movePath(m.to, m.from);
      if (motherWas !== motherNow) await parentIs(page.path, motherWas);
      await keep(to.folder, { order: wasThere });
      if (from !== to.folder && wasHere) await keep(from, { order: wasHere });
    });
    return now;
  });
}

/** A page as the notebooks have it, or a note that is in none of them yet. */
export function pageAt(path: string): NotebookPage {
  const book = notebookAt(path);
  const had = book && notebook(book).sections.flatMap(pagesIn).find((p) => p.path === path);
  const title = getState().byPath.get(path)?.title ?? A.titleOf(path);
  return had || { path, title, label: title, folder: A.folderOf(path), parentTitle: null, order: null, mtime: 0, depth: 0, children: [] };
}
/** What is let go on a section or between its pages: pages and notes of the person's, or files from the PC. */
export async function takeIn(what: DataTransfer, to: NotebookSection, beside?: { page: NotebookPage; side: 'before' | 'after' }): Promise<void> {
  const paths = what.getData(PATHS).split('\n').filter(Boolean);
  const outside = [...what.files].map((f) => window.nv.files.pathOf(f)).filter(Boolean);
  if (!paths.length && outside.length) return void (await tried(() => window.nv.files.importPaths(outside, to.folder).then(() => Promise.all([loadFiles(), loadNotes()]))));
  let next = beside;
  for (const path of paths) {
    const now = isPagePath(path) ? await putPage(pageAt(path), sectionNow(to), next) : await A.movePath(path, `${to.folder}/${A.nameOf(path)}`);
    // Several let go together stay together.
    if (now && next && isPagePath(now)) next = { page: pageAt(now), side: 'after' };
  }
}
const sectionNow = (s: NotebookSection): NotebookSection => notebook(notebookAt(s.folder) ?? s.folder).sections.find((x) => x.folder === s.folder) ?? s;

/** One place up or down among the pages it stands with; past the end, into the next section. */
export function stepPage(page: NotebookPage, book: Notebook, by: 1 | -1): Promise<string | null> {
  const section = sectionOf(page.path, book)!;
  const mother = pagesIn(section).find((p) => p.children.includes(page));
  const peers = mother?.children ?? section.pages;
  const next = peers[peers.indexOf(page) + by];
  if (next) return putPage(page, section, { page: next, side: by > 0 ? 'after' : 'before' });
  if (mother) return Promise.resolve(null);
  const other = book.sections[book.sections.indexOf(section) + by];
  if (!other) return Promise.resolve(null);
  const top = other.pages[0];
  return putPage(page, other, by > 0 && top ? { page: top, side: 'before' } : undefined);
}

/** Under the page above it, or out from under the one it is under. */
export async function nestPage(page: NotebookPage, section: NotebookSection, deeper: boolean): Promise<void> {
  const all = pagesIn(section);
  const mother = all.find((p) => p.children.includes(page));
  const peers = mother?.children ?? section.pages;
  const to = deeper ? peers[peers.indexOf(page) - 1] : mother && all.find((p) => p.children.includes(mother));
  if (deeper ? !to : !mother) return;
  const was = page.parentTitle;
  const order = metaNow(section.folder)?.order;
  await tried(async () => {
    if (!(await parentIs(page.path, to?.title ?? null))) return;
    // Out from under it, it stands just after it.
    if (!deeper && mother) await keep(section.folder, { order: reorderPageList(orderOf(section), pageFileName(page.path), pageFileName(mother.path), 'after') });
    offer(deeper ? `“${page.label}” is under “${to!.label}”.` : `“${page.label}” is a page of its own again.`, async () => {
      await parentIs(page.path, was);
      if (order) await keep(section.folder, { order });
    });
  });
}

// ── Sections ──

const freeName = (inside: string, name: string): string => {
  const had = new Set(getState().folders.map((f) => f.toLowerCase()));
  for (let n = 1; ; n++) {
    const tried = n > 1 ? `${name} ${n}` : name;
    if (!had.has(`${inside}/${tried}`.replace(/^\//, '').toLowerCase())) return tried;
  }
};

/** A section at the end of a notebook, with its first page open. */
export const newSection = (book: Notebook, name: string): Promise<string | null> =>
  tried(async () => {
    const clean = cleanFileName(name, '', 80);
    if (!clean) return null;
    const folder = await window.nv.files.createFolder(book.folder, freeName(book.folder, clean));
    const last = Math.max(0, ...book.sections.map((s) => metaNow(s.folder)?.sectionOrder ?? 0), book.sections.length);
    await keep(folder, { color: nextColour(book), sectionOrder: last + 1 });
    await loadFiles();
    const made = notebook(book.folder).sections.find((s) => s.folder === folder);
    if (made) await newPage(made);
    return folder;
  });

export const colourSection = (section: NotebookSection, color: BinderColorToken): Promise<unknown> =>
  tried(async () => {
    const was = section.colour;
    if (was === color && section.chosen) return;
    await keep(section.folder, { color });
    offer(`${section.name} has a new colour.`, () => keep(section.folder, { color: was }));
  });

/** A section put before another, or last. */
export const putSection = (book: Notebook, section: NotebookSection, before: NotebookSection | null): Promise<unknown> =>
  tried(async () => {
    const was = book.sections.map((s) => ({ folder: s.folder, sectionOrder: metaNow(s.folder)?.sectionOrder, color: s.colour }));
    const rest = book.sections.filter((s) => s !== section);
    const at = before ? rest.indexOf(before) : rest.length;
    if (at < 0 || book.sections[at] === section) return;
    const next = [...rest.slice(0, at), section, ...rest.slice(at)];
    // Each keeps the colour it is known by, which until now may have come from where it stood.
    await Promise.all(next.map((s, i) => keep(s.folder, { sectionOrder: i + 1, color: s.colour })));
    offer(`Moved ${section.name}.`, () => Promise.all(was.map((s, i) => keep(s.folder, { sectionOrder: s.sectionOrder ?? i + 1 }))));
  });

/** A section, or a whole notebook, under another name. */
export const renameFolder = (folder: string, name: string): Promise<string | null> =>
  tried(async () => {
    const clean = cleanFileName(name, '', 80);
    if (!clean || clean === A.nameOf(folder)) return null;
    const colour = notebookAt(folder) === folder ? null : (notebook(notebookAt(folder)!).sections.find((s) => s.folder === folder) ?? null);
    const to = await A.movePath(folder, [...folder.split('/').slice(0, -1), clean].join('/'));
    if (to && colour && !colour.chosen) await keep(to, { color: colour.colour });
    if (to) offer(`Now called “${A.nameOf(to)}”.`, () => A.movePath(to, folder));
    return to;
  });

// ── Notebooks ──

/** A notebook with one section and one page, ready to be written in. */
export const newNotebook = (name: string): Promise<string | null> =>
  tried(async () => {
    const clean = cleanFileName(name, '', 80);
    if (!clean) return null;
    const folder = await window.nv.files.createFolder('', freeName('', clean));
    await keep(folder, { notebook: true });
    await loadFiles();
    await newSection(notebook(folder), 'Notes');
    return folder;
  });

/** A folder made a notebook, or only a folder again. Nothing in it moves. */
export const isNotebook = (folder: string, is: boolean): Promise<unknown> =>
  tried(async () => {
    const was = metaNow(folder)?.notebook ?? !is;
    await keep(folder, { notebook: is });
    if (is) goNotebook(folder);
    offer(is ? `“${A.nameOf(folder)}” is a notebook. The folders in it are its sections.` : `“${A.nameOf(folder)}” is a folder again.`, () => keep(folder, { notebook: was }));
  });

// A page renamed is still the one its pages are under.
onNoteMoved((from, to) => {
  const book = /\.md$/i.test(from) ? notebookAt(from) : null;
  const page = book && notebook(book).sections.flatMap(pagesIn).find((p) => p.path === from);
  if (!page || !page.children.length || A.folderOf(from) !== A.folderOf(to)) return;
  const under = page.children.map((c) => c.path);
  setTimeout(async () => {
    const title = getState().byPath.get(to)?.title ?? A.titleOf(to);
    for (const p of under) await parentIs(p, title);
  }, 400);
});

// The page in front deleted: the one beside it takes its place, so the notebook stays open where it was.
onNoteRemoved((path) => {
  const open = W.activeTab(getWorkspace()).path;
  const book = notebookAt(open);
  if (!open || !book || (open !== path && !open.startsWith(`${path}/`)) || book === path || book.startsWith(`${path}/`)) return;
  const all = notebook(book);
  const section = all.sections.find((s) => s.folder === (isPagePath(open) ? A.folderOf(open) : open));
  if (!section) return;
  if (open === path) {
    const next = pageBeside(path, section);
    return next ? A.openPath(next.path, { where: 'instead' }) : openSection(section.folder, 'instead');
  }
  const rest = all.sections.filter((s) => !(s.folder === path || s.folder.startsWith(`${path}/`)));
  const to = rest[Math.max(0, all.sections.indexOf(section) - 1)];
  if (to) goSection(to, 'instead');
  else openSection(book, 'instead');
});

/** The folders that could be a notebook and are not one yet: the person's own at the top, with something in them. */
export const couldBe = (): string[] => {
  const all = notebooks();
  return getState().folders.filter((f) => canBeNotebook(f) && !all.includes(f)).sort((a, b) => a.localeCompare(b, 'en-AU', { numeric: true }));
};

