// Write as a book: the contents on the left page, the page being written on the right. Chapters and pages are put in
// order by dragging, or with Alt and the arrows, and the foot of each page leads to the next.

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { BINDER_COLOR_LABELS, BINDER_COLORS } from '../../../../shared/binder';
import { isPrivatePath } from '../../../../shared/private';
import { prompt } from '../../components/Dialogs';
import { openMenu, type MenuItem } from '../../components/Menu';
import { NoteEditor } from '../../editor/NoteEditor';
import { dropEditorCache, headerFor } from '../../editor/tabCache';
import * as A from '../../state/actions';
import { fileMenu } from '../../state/menus';
import { useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { noteEditorHost } from '../../views/note/editorHost';
import { ViewHeader } from '../../views/ViewHeader';
import { Btn, Find, None, Pick, Row, Rows, Tool } from '../kit/parts';
import { pagesOf, useBooks, type Chapter, type Page } from './binder/book';
import { called } from './places/parts';
import { many, some } from './today/say';

const PAGE = 'application/x-nv-binder-page';
const LAST = 'd-book';

function Written({ page, tabId, canEdit }: { page: Page; tabId: string; canEdit: boolean }) {
  const header = useMemo(() => headerFor(tabId, page.path), [tabId, page.path]);
  const host = useMemo(() => noteEditorHost(page.path), [page.path]);
  const mount = useMemo(() => ({}), []);
  return (
    <>
      {header && createPortal(<div className="n-head"><h2 className="d-title n-title">{called(page.label)}</h2></div>, header)}
      <NoteEditor key={page.path} tabId={tabId} path={page.path} mode="live" header={header} mount={mount} canEdit={canEdit && !isPrivatePath(page.path)} focusOnOpen={false} callbacks={host} />
    </>
  );
}

export function BinderSheet({ tab }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const { books, keep, put, newPage, newFolder, rename } = useBooks();
  const [bookId, setBookId] = useState(() => localStorage.getItem(LAST));
  const [path, setPath] = useState('');
  const [query, setQuery] = useState('');
  /** On a narrow sheet: the page, or the contents. */
  const [turned, setTurned] = useState(false);
  const [over, setOver] = useState<{ id: string; side?: 'before' | 'after' } | null>(null);
  const held = useRef<Page | null>(null);
  const tabId = `binder-split:${tab.id}`;
  useEffect(() => () => dropEditorCache(tabId), [tabId]);

  // The one last open, else the one most like a book: the most chapters.
  const book = books.find((b) => b.id === bookId) ?? books.filter((b) => b.id && b.pageCount).sort((a, b) => b.sections.length - a.sections.length)[0] ?? books[0];
  const chapters = book?.sections ?? [];
  const all = chapters.flatMap((c) => pagesOf(c).map((page) => ({ page, chapter: c })));
  const now = Math.max(0, all.findIndex((x) => x.page.path === path));
  const at = all[now];
  const go = (to: string | null | undefined) => {
    if (!to) return;
    setPath(to);
    setTurned(true);
  };
  const openBook = (id: string) => {
    localStorage.setItem(LAST, id);
    setBookId(id);
    setPath('');
    setTurned(false);
  };
  const chapterName = (c: Chapter) => (c.isRoot ? (chapters.length > 1 ? 'Before the chapters' : 'Pages') : c.name);
  const asked = (title: string, value: string, ok: string, then: (name: string) => void) => void prompt(title, { value, ok }).then((name) => name?.trim() && then(name));
  const addPage = (to: Chapter | undefined, under?: Page) => to && asked(under ? `What is the page under “${under.label}” called?` : 'What is the page called?', '', 'Add the page', (name) => void newPage(to, name, under).then(go));
  const addChapter = () => book && asked('What is the chapter called?', '', 'Add the chapter', (name) => void newFolder(book.folder, name));
  const addBook = () => asked('What is the book called?', '', 'Start the book', (name) => void newFolder('', name).then((id) => id && openBook(id)));

  const step = (page: Page, by: 1 | -1) => {
    const i = all.findIndex((x) => x.page.path === page.path);
    const next = all[i + by];
    if (!next) return;
    const here = all[i].chapter;
    // Past the end of a chapter, a page goes into the next one.
    if (next.chapter === here) void put(page, here, { page: next.page, side: by > 0 ? 'after' : 'before' });
    else void put(page, next.chapter, { page: next.page, side: by > 0 ? 'before' : 'after' }).then((p) => p && page.path === path && setPath(p));
  };
  const stepChapter = (c: Chapter, by: 1 | -1) => {
    const named = chapters.filter((x) => !x.isRoot);
    const i = named.indexOf(c);
    const next = [...named];
    next.splice(i, 1);
    next.splice(i + by, 0, c);
    next.forEach((x, n) => keep(x.folder, { sectionOrder: n + 1 }));
  };
  const pageMenu = (page: Page, chapter: Chapter): MenuItem[] => [
    { label: 'Open it on its own', icon: 'external', run: () => A.openPath(page.path, { where: 'tab' }) },
    { label: 'Add a page under it', icon: 'filePlus', disabled: !canEdit, run: () => addPage(chapter, page) },
    { label: 'Move up', icon: 'chevronUp', hotkey: 'Alt+Up', disabled: !canEdit, run: () => step(page, -1) },
    { label: 'Move down', icon: 'chevronDown', hotkey: 'Alt+Down', disabled: !canEdit, run: () => step(page, 1) },
    { label: 'Put in', icon: 'layers', disabled: !canEdit || chapters.length < 2, submenu: chapters.map((c) => ({ label: chapterName(c), checked: c === chapter, run: () => void put(page, c) })) },
    { separator: true },
    ...fileMenu(page.path),
  ];
  const chapterMenu = (c: Chapter): MenuItem[] => {
    const named = chapters.filter((x) => !x.isRoot);
    return [
      { label: 'Add a page', icon: 'filePlus', disabled: !canEdit, run: () => addPage(c) },
      { label: 'Colour', icon: 'palette', disabled: !canEdit, submenu: BINDER_COLORS.map((color) => ({ label: BINDER_COLOR_LABELS[color], checked: c.chosen && c.color === color, run: () => keep(c.folder, { color }) })) },
      ...(c.isRoot ? [] : ([
        { label: 'Rename the chapter', icon: 'edit', disabled: !canEdit, run: () => asked('What is the chapter called?', c.folder.split('/').pop()!, 'Rename', (name) => void rename(c, name).then((to) => to && path.startsWith(`${c.folder}/`) && setPath(to + path.slice(c.folder.length)))) },
        { label: 'Move up', icon: 'chevronUp', disabled: !canEdit || named[0] === c, run: () => stepChapter(c, -1) },
        { label: 'Move down', icon: 'chevronDown', disabled: !canEdit || named[named.length - 1] === c, run: () => stepChapter(c, 1) },
      ] as MenuItem[])),
    ];
  };

  // ── Dragging a page: before or after another, or into a chapter ──
  const spot = (e: DragEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
    const chapter = chapters.find((c) => c.id === (e.target as HTMLElement).closest<HTMLElement>('[data-chapter]')?.dataset.chapter);
    const target = all.find((x) => x.page.path === row?.dataset.id);
    if (!row || !target) return chapter && { chapter, id: chapter.id };
    const box = row.getBoundingClientRect();
    return { chapter: target.chapter, page: target.page, id: target.page.path, side: e.clientY > box.top + box.height / 2 ? ('after' as const) : ('before' as const) };
  };
  const drag = {
    onDragOver: (e: DragEvent) => {
      if (!held.current) return;
      e.preventDefault();
      const to = spot(e);
      setOver((was) => (!to ? null : was?.id === to.id && was.side === to.side ? was : { id: to.id, side: to.side }));
    },
    onDragEnd: () => ((held.current = null), setOver(null)),
    onDrop: (e: DragEvent) => {
      const page = held.current;
      const to = spot(e);
      held.current = null;
      setOver(null);
      if (!page || !to) return;
      e.preventDefault();
      if (to.page?.path !== page.path) void put(page, to.chapter, to.page && { page: to.page, side: to.side! }).then((p) => p && page.path === path && setPath(p));
    },
  };
  const words = query.trim().toLowerCase();
  const menu = (): MenuItem[] => [
    { label: 'New page', icon: 'filePlus', disabled: !canEdit || !at, run: () => addPage(at?.chapter) },
    { label: 'New chapter', icon: 'folderPlus', disabled: !canEdit || !book, run: addChapter },
    { label: 'New book', icon: 'book', disabled: !canEdit, run: addBook },
  ];
  return (
    <>
      <ViewHeader tab={tab} menu={menu} hideName>
        {at && <Tool icon="external" name="Open this page on its own" onClick={(e) => A.openPath(at.page.path, { where: A.whereOf(e) === 'current' ? 'tab' : A.whereOf(e) })} />}
      </ViewHeader>
      {!book ? (
        <div className="d-page"><None title="No books yet." act={<Btn kind="main" disabled={!canEdit} onClick={addBook}>Start a book</Btn>}>A book is a folder of notes, with chapters and pages in the order you put them.</None></div>
      ) : (
        <div className="pl-book" data-turned={turned || undefined}>
          <nav className="pl-contents d-scroll" aria-label="Contents" onDragOver={drag.onDragOver} onDragEnd={drag.onDragEnd} onDrop={drag.onDrop} onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)} onKeyDownCapture={(e: KeyboardEvent) => {
            const on = all.find((x) => x.page.path === (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id);
            if (!e.altKey || !on || !canEdit || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            e.preventDefault();
            e.stopPropagation();
            step(on.page, e.key === 'ArrowUp' ? -1 : 1);
          }}>
            <h1 className="d-title"><Pick name="Which book" menu={() => [...books.map((b) => ({ label: b.id ? b.name : 'Loose pages', hint: String(b.pageCount), checked: b === book, run: () => openBook(b.id) })), { separator: true }, { label: 'New book', icon: 'plus', disabled: !canEdit, run: addBook }]}>{book.id ? book.name : 'Loose pages'}</Pick></h1>
            <p className="d-lede">{some(book.pageCount, 'page', 'pages', true)}{chapters.filter((c) => !c.isRoot).length ? ` in ${many(chapters.filter((c) => !c.isRoot).length)} ${chapters.filter((c) => !c.isRoot).length === 1 ? 'chapter' : 'chapters'}` : ''}.</p>
            {all.length > 12 && <div className="d-bar"><Find value={query} onChange={setQuery} placeholder="Find a page" /></div>}
            {chapters.map((c) => {
              const pages = pagesOf(c).filter((p) => !words || called(p.label).toLowerCase().includes(words));
              if (words && !pages.length) return null;
              return (
                <section key={c.id} data-chapter={c.id} data-colour={c.chosen ? c.color : undefined} data-over={over?.id === c.id || undefined}>
                  <header onContextMenu={(e) => (e.preventDefault(), openMenu(e, chapterMenu(c)))}>
                    <h2>{chapterName(c)}</h2>
                    <Tool icon="more" name={`More for ${chapterName(c)}`} onClick={(e) => openMenu(e.currentTarget, chapterMenu(c))} />
                  </header>
                  <Rows name={chapterName(c)}>
                    {pages.map((p) => (
                      <Row
                        key={p.path}
                        name={<span style={{ paddingInlineStart: `${Math.min(p.depth, 4) * 1.25}em` }}>{called(p.label)}</span>}
                        on={p === at?.page}
                        data={{ 'data-id': p.path, 'data-over': over?.id === p.path ? over.side : undefined }}
                        onOpen={(e) => (A.whereOf(e) === 'current' ? go(p.path) : A.openPath(p.path, { where: A.whereOf(e) }))}
                        menu={() => pageMenu(p, c)}
                        drag={canEdit ? (e) => {
                          held.current = p;
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData(PAGE, p.path);
                        } : undefined}
                      />
                    ))}
                  </Rows>
                  {!pages.length && <button type="button" className="pl-add" disabled={!canEdit} onClick={() => addPage(c)}>Add its first page</button>}
                </section>
              );
            })}
            {canEdit && <div className="pl-acts"><Btn onClick={() => addPage(at?.chapter ?? chapters[0])}>New page</Btn><Btn kind="quiet" onClick={addChapter}>New chapter</Btn></div>}
          </nav>
          <section className="pl-open n-page" aria-label="The page">
            {at ? (
              <>
                <button type="button" className="d-link pl-back" onClick={() => setTurned(false)}>Contents</button>
                <Written page={at.page} tabId={tabId} canEdit={canEdit} />
                <footer className="pl-turn">
                  {all[now - 1] && <button type="button" onClick={() => go(all[now - 1].page.path)}><small>Before</small>{called(all[now - 1].page.label)}</button>}
                  <span className="d-gap" />
                  {all[now + 1] && <button type="button" data-next onClick={() => go(all[now + 1].page.path)}><small>Next</small>{called(all[now + 1].page.label)}</button>}
                </footer>
              </>
            ) : (
              <None title="Nothing written yet." act={<Btn kind="main" disabled={!canEdit} onClick={() => addPage(chapters[0])}>Write the first page</Btn>} />
            )}
          </section>
        </div>
      )}
    </>
  );
}
