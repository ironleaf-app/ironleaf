// The notes as books: a folder at the top is a book, the folders in it its chapters, the notes in those its pages, in an
// order kept beside them (src/shared/binder.ts).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildBinderTree, emptyChapters, flattenBinderPages, pageFileName, reorderPageList, setPageParentFrontmatter, type BinderPageNode, type BinderSection, type BinderSectionMeta } from '../../../../../shared/binder';
import { cleanFileName } from '../../../../../shared/paths';
import { isPrivatePath } from '../../../../../shared/private';
import * as A from '../../../state/actions';
import { showError, useApp, usePrefs } from '../../../state/store';

export type Page = BinderPageNode;
export type Chapter = BinderSection;
export const pagesOf = (c: Chapter): Page[] => flattenBinderPages(c.pages);

export function useBooks() {
  const notes = useApp((s) => s.notes);
  const folders = useApp((s) => s.folders);
  const files = useApp((s) => s.files);
  const revision = useApp((s) => s.revision);
  const [kept, setKept] = useState<Record<string, BinderSectionMeta>>({});
  const places = useMemo(() => {
    const all = new Set(['', ...folders, ...notes.map((n) => n.path.slice(0, Math.max(0, n.path.lastIndexOf('/'))))]);
    return [...all].filter((f) => !isPrivatePath(f) && !f.split('/').some((s) => s.startsWith('.'))).sort();
  }, [folders, notes]);
  useEffect(() => {
    let live = true;
    window.nv.binder.listSectionMeta(places).then((found) => live && setKept((was) => ({ ...was, ...found })), () => undefined);
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read again when a place comes or goes, not on every word
  }, [places.join('\n'), revision]);
  const { templatesFolder } = usePrefs();
  const books = useMemo(() => buildBinderTree(notes, emptyChapters(folders, files.map((f) => f.rel), kept), kept).notebooks.filter((b) => b.id !== templatesFolder), [notes, folders, files, kept, templatesFolder]);

  const keep = useCallback(async (folder: string, patch: Partial<BinderSectionMeta>) => {
    setKept((was) => ({ ...was, [folder]: { ...was[folder], ...patch, version: 1 } }));
    const saved = await window.nv.binder.writeSectionMeta(folder, patch);
    setKept((was) => ({ ...was, [folder]: saved }));
  }, []);

  return {
    books,
    keep: (folder: string, patch: Partial<BinderSectionMeta>) => void keep(folder, patch).catch(showError),

    /** A page put before or after another, or at the end of a chapter; it moves folder when the chapter is another one. */
    put: async (page: Page, to: Chapter, beside?: { page: Page; side: 'before' | 'after' }): Promise<string | null> => {
      try {
        let path: string | null = page.path;
        if (page.folder !== to.folder) {
          path = await A.movePath(page.path, to.folder ? `${to.folder}/${pageFileName(page.path)}` : pageFileName(page.path));
          if (!path) return null;
          const left = kept[page.folder]?.order?.filter((n) => n.toLowerCase() !== pageFileName(page.path).toLowerCase());
          if (left) await keep(page.folder, { order: left });
        }
        const file = pageFileName(path);
        const names = pagesOf(to).map((p) => pageFileName(p.path));
        await keep(to.folder, { order: beside ? reorderPageList(names, file, pageFileName(beside.page.path), beside.side) : [...names.filter((n) => n !== file), file] });
        return path;
      } catch (err) {
        showError(err);
        return null;
      }
    },

    newPage: async (to: Chapter, name: string, under?: Page): Promise<string | null> => {
      const title = cleanFileName(name, 'Untitled', 80);
      try {
        const path = await window.nv.files.create(to.folder, title, '.md', under ? setPageParentFrontmatter(`# ${title}\n\n`, under.title) : `# ${title}\n\n`);
        await keep(to.folder, { order: [...pagesOf(to).map((p) => pageFileName(p.path)), pageFileName(path)] });
        return path;
      } catch (err) {
        showError(err);
        return null;
      }
    },

    /** A book, or a chapter in one. */
    newFolder: async (inside: string, name: string): Promise<string | null> => {
      const clean = cleanFileName(name, '', 80);
      return clean ? window.nv.files.createFolder(inside, clean).catch((err) => (showError(err), null)) : null;
    },

    rename: async (chapter: Chapter, name: string): Promise<string | null> => {
      const clean = cleanFileName(name, '', 80);
      const to = [...chapter.folder.split('/').slice(0, -1), clean].join('/');
      if (!clean || to === chapter.folder) return null;
      const moved = await A.movePath(chapter.folder, to);
      if (moved) setKept(({ [chapter.folder]: meta, ...rest }) => (meta ? { ...rest, [moved]: meta } : rest));
      return moved;
    },
  };
}
