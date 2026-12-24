// SPDX-License-Identifier: AGPL-3.0-or-later
// True 4-column Split-Pane Binder:
// Notebooks rail | Coloured Section Tabs | Draggable Pages & Subpages | Live Note Editor Pane.
// Persists section tab colours and custom page order cleanly in `<sectionFolder>/.section.json`
// (with backwards-compatible fallback to legacy `section_color` / `binder_order` YAML frontmatter).

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  BINDER_COLOR_LABELS,
  BINDER_COLORS,
  buildBinderTree,
  flattenBinderPages,
  pageFileName,
  reorderPageList,
  setPageParentFrontmatter,
  type BinderColorToken,
  type BinderPageNode,
  type BinderSection,
  type BinderSectionMeta,
} from '../../../shared/binder';
import { cleanFileName } from '../../../shared/paths';
import { isPrivatePath } from '../../../shared/private';
import { Icon } from '../components/Icon';
import { NoteEditor } from '../editor/NoteEditor';
import { dropEditorCache, headerFor } from '../editor/tabCache';
import { isEnterKey } from '../lib/enterKey';
import { whereOf } from '../lib/openRules';
import * as A from '../state/actions';
import { openEntity } from '../state/entityNav';
import { showError, toast, useApp } from '../state/store';
import type { TabState } from '../state/workspace';
import { noteEditorHost } from './note/editorHost';
import { ViewHeader } from './ViewHeader';
import '../styles/stage2-declutter.css';

const BINDER_PAGE_MIME = 'application/x-nv-binder-page';

interface DragPagePayload {
  path: string;
  folder: string;
  fileName: string;
}

export function BinderPane({
  tabId,
  initialNotebook,
  embedded = false,
}: {
  tabId?: string;
  initialNotebook?: string;
  embedded?: boolean;
} = {}) {
  const notes = useApp((s) => s.notes);
  const folders = useApp((s) => s.folders);
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);

  // Per-section `.section.json` metadata map keyed by vault-relative section folder.
  const [sectionMeta, setSectionMeta] = useState<Record<string, BinderSectionMeta>>({});

  // Candidate section folders to read `.section.json` from (root + all non-private folders).
  const candidateFolders = useMemo(() => {
    const set = new Set<string>(['']);
    for (const f of folders) {
      if (f && !isPrivatePath(f) && !f.split('/').some((seg) => seg.startsWith('.'))) set.add(f);
    }
    for (const n of notes) {
      if (!n.path || isPrivatePath(n.path)) continue;
      const slash = n.path.lastIndexOf('/');
      if (slash > 0) {
        const dir = n.path.slice(0, slash);
        if (!dir.split('/').some((seg) => seg.startsWith('.'))) set.add(dir);
      }
    }
    return [...set].sort();
  }, [folders, notes]);

  const folderKey = useMemo(() => candidateFolders.join('\n'), [candidateFolders]);

  useEffect(() => {
    const api = window.nv?.binder;
    if (!api?.listSectionMeta) return;
    let alive = true;
    void api
      .listSectionMeta(candidateFolders)
      .then((loaded) => {
        if (alive && loaded) setSectionMeta((prev) => ({ ...prev, ...loaded }));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderKey, revision]);

  const tree = useMemo(() => buildBinderTree(notes, folders, sectionMeta), [notes, folders, sectionMeta]);

  const [selectedNotebookId, setSelectedNotebookId] = useState<string>(() => initialNotebook ?? '');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [selectedPagePath, setSelectedPagePath] = useState<string>('');
  const [filter, setFilter] = useState('');

  // Inline creation & rename states
  const [addingNotebook, setAddingNotebook] = useState(false);
  const [newNotebookName, setNewNotebookName] = useState('');
  const [addingSection, setAddingSection] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [renamingSectionId, setRenamingSectionId] = useState<string | null>(null);
  const [renameSectionValue, setRenameSectionValue] = useState('');
  const [addingPage, setAddingPage] = useState<{ parentTitle: string | null } | null>(null);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [busy, setBusy] = useState(false);

  // Drag-and-drop states (page reorder within section + page move across section tabs)
  const draggingRef = useRef<DragPagePayload | null>(null);
  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const [pageDrop, setPageDrop] = useState<{ path: string; position: 'before' | 'after' } | null>(null);
  const [sectionDropId, setSectionDropId] = useState<string | null>(null);

  // Dedicated synthetic tab id for the embedded live NoteEditor pane (cleaned up on unmount).
  const binderEditorTabId = useMemo(() => `binder-split:${tabId ?? 'embedded'}`, [tabId]);
  const editorMount = useMemo(() => ({}), []);
  useEffect(() => () => dropEditorCache(binderEditorTabId), [binderEditorTabId]);

  // Keep selected notebook valid as the vault updates; prefer the first non-empty notebook over empty asset/canvas folders.
  const activeNotebook = useMemo(() => {
    if (!tree.notebooks.length) return null;
    return tree.notebooks.find((n) => n.id === selectedNotebookId) ?? tree.notebooks.find((n) => n.pageCount > 0) ?? tree.notebooks[0];
  }, [tree.notebooks, selectedNotebookId]);

  useEffect(() => {
    if (activeNotebook && activeNotebook.id !== selectedNotebookId) {
      setSelectedNotebookId(activeNotebook.id);
    }
  }, [activeNotebook, selectedNotebookId]);

  // Keep selected section valid within the active notebook.
  const activeSection: BinderSection | null = useMemo(() => {
    if (!activeNotebook || !activeNotebook.sections.length) return null;
    return activeNotebook.sections.find((s) => s.id === selectedSectionId) ?? activeNotebook.sections[0];
  }, [activeNotebook, selectedSectionId]);

  useEffect(() => {
    if (activeSection && activeSection.id !== selectedSectionId) {
      setSelectedSectionId(activeSection.id);
    }
  }, [activeSection, selectedSectionId]);

  const flatSectionPages = useMemo(
    () => (activeSection ? flattenBinderPages(activeSection.pages) : []),
    [activeSection],
  );

  const visiblePages = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return flatSectionPages;
    return flatSectionPages.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.label.toLowerCase().includes(q) ||
        (p.parentTitle?.toLowerCase().includes(q) ?? false),
    );
  }, [flatSectionPages, filter]);

  // Keep selected page valid within the active section so the live editor pane always shows an existing note.
  const activePage: BinderPageNode | null = useMemo(() => {
    if (!flatSectionPages.length) return null;
    return flatSectionPages.find((p) => p.path === selectedPagePath) ?? flatSectionPages[0];
  }, [flatSectionPages, selectedPagePath]);

  useEffect(() => {
    const nextPath = activePage?.path ?? '';
    if (nextPath !== selectedPagePath) setSelectedPagePath(nextPath);
  }, [activePage, selectedPagePath]);

  const editorHeader = useMemo(
    () => (activePage ? headerFor(binderEditorTabId, activePage.path) : null),
    [binderEditorTabId, activePage],
  );
  const editorCallbacks = useMemo(
    () => (activePage ? noteEditorHost(activePage.path) : null),
    [activePage],
  );

  const persistSectionMeta = useCallback(
    async (sectionFolder: string, patch: Partial<BinderSectionMeta>) => {
      const api = window.nv?.binder;
      // Optimistically update local state so colour/order responds instantaneously.
      setSectionMeta((prev) => ({
        ...prev,
        [sectionFolder]: {
          ...prev[sectionFolder],
          ...patch,
          version: 1,
        },
      }));
      if (!api?.writeSectionMeta) return;
      const saved = await api.writeSectionMeta(sectionFolder, patch);
      setSectionMeta((prev) => ({ ...prev, [sectionFolder]: saved }));
    },
    [],
  );

  const openFullPage = (page: BinderPageNode, event: React.MouseEvent<HTMLButtonElement>) => {
    const where = event.shiftKey ? 'popout' : event.altKey ? 'beside' : whereOf(event);
    openEntity({ kind: 'note', path: page.path, title: page.title }, { where });
  };

  const handleSelectPage = (page: BinderPageNode, event: React.MouseEvent<HTMLButtonElement>) => {
    // Plain click selects into the split-pane live editor; modifier clicks open in tab / split / pop-out.
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
      openFullPage(page, event);
      return;
    }
    setSelectedPagePath(page.path);
  };

  const handleCreateNotebook = async () => {
    const clean = cleanFileName(newNotebookName, '', 80);
    if (!clean || !canEdit || busy) return;
    setBusy(true);
    try {
      const created = await window.nv.files.createFolder('', clean);
      setNewNotebookName('');
      setAddingNotebook(false);
      setSelectedNotebookId(created);
      toast(`Created binder ${clean}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSection = async () => {
    if (!activeNotebook || !canEdit || busy) return;
    const clean = cleanFileName(newSectionName, '', 80);
    if (!clean) return;
    setBusy(true);
    try {
      const created = await window.nv.files.createFolder(activeNotebook.folder, clean);
      setNewSectionName('');
      setAddingSection(false);
      setSelectedSectionId(created);
      toast(`Created section ${clean}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const startRenameSection = (sec: BinderSection) => {
    if (!canEdit || sec.isRoot || !sec.folder) return;
    setRenamingSectionId(sec.id);
    setRenameSectionValue(sec.folder.split('/').pop() ?? sec.name);
  };

  const commitRenameSection = async (sec: BinderSection) => {
    const raw = renameSectionValue.trim();
    setRenamingSectionId(null);
    if (!canEdit || busy || sec.isRoot || !sec.folder) return;
    const clean = cleanFileName(raw, '', 80);
    const currentLeaf = sec.folder.split('/').pop() ?? sec.name;
    if (!clean || clean === currentLeaf) return;
    const parent = sec.folder.includes('/') ? sec.folder.slice(0, sec.folder.lastIndexOf('/')) : '';
    const nextFolder = parent ? `${parent}/${clean}` : clean;
    setBusy(true);
    try {
      const moved = await A.movePath(sec.folder, nextFolder);
      if (moved) {
        setSectionMeta((prev) => {
          const existing = prev[sec.folder];
          if (!existing) return prev;
          const next = { ...prev };
          delete next[sec.folder];
          next[moved] = existing;
          return next;
        });
        if (selectedSectionId === sec.id) setSelectedSectionId(moved);
        if (selectedPagePath.startsWith(`${sec.folder}/`)) {
          setSelectedPagePath(`${moved}${selectedPagePath.slice(sec.folder.length)}`);
        }
        toast(`Renamed section to ${clean}.`);
      }
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePage = async () => {
    if (!activeSection || !addingPage || !canEdit || busy) return;
    const title = cleanFileName(newPageTitle, 'Untitled', 80);
    setBusy(true);
    try {
      let body = `# ${title}\n\n`;
      if (addingPage.parentTitle) {
        body = setPageParentFrontmatter(body, addingPage.parentTitle);
      }
      const createdPath = await window.nv.files.create(activeSection.folder, title, '.md', body);
      setNewPageTitle('');
      setAddingPage(null);
      // Select the newly created page directly in the live split-pane editor instead of closing Binder.
      setSelectedPagePath(createdPath);
      const currentOrder = flatSectionPages.map((p) => pageFileName(p.path));
      const createdFile = pageFileName(createdPath);
      if (!currentOrder.includes(createdFile)) {
        await persistSectionMeta(activeSection.folder, { order: [...currentOrder, createdFile] }).catch(() => undefined);
      }
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  /** Saves section tab colour cleanly into `<sectionFolder>/.section.json` (works even for empty sections!). */
  const handleChangeSectionColor = async (color: BinderColorToken) => {
    if (!activeSection || !canEdit || busy) return;
    setBusy(true);
    try {
      await persistSectionMeta(activeSection.folder, { color });
      toast(`Section colour set to ${BINDER_COLOR_LABELS[color].toLowerCase()}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  // ── HTML5 Drag-and-Drop: reorder within section + move across section tabs ─────────────────────

  const readDragPayload = (e: DragEvent): DragPagePayload | null => {
    if (draggingRef.current) return draggingRef.current;
    const raw = e.dataTransfer.getData(BINDER_PAGE_MIME);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as DragPagePayload;
      if (parsed && typeof parsed.path === 'string' && typeof parsed.fileName === 'string') return parsed;
    } catch {
      return null;
    }
    return null;
  };

  const clearDragState = () => {
    draggingRef.current = null;
    setDraggingPath(null);
    setPageDrop(null);
    setSectionDropId(null);
  };

  const handlePageDragStart = (e: DragEvent, page: BinderPageNode) => {
    if (!canEdit) return;
    const payload: DragPagePayload = {
      path: page.path,
      folder: page.folder,
      fileName: pageFileName(page.path),
    };
    draggingRef.current = payload;
    setDraggingPath(page.path);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(BINDER_PAGE_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', page.title);
  };

  const handlePageDragOver = (e: DragEvent, targetPage: BinderPageNode) => {
    if (!canEdit) return;
    if (!draggingRef.current && !e.dataTransfer.types.includes(BINDER_PAGE_MIME)) return;
    if (draggingRef.current?.path === targetPage.path) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const pos: 'before' | 'after' = e.clientY >= rect.top + rect.height / 2 ? 'after' : 'before';
    setPageDrop((prev) => (prev?.path === targetPage.path && prev.position === pos ? prev : { path: targetPage.path, position: pos }));
  };

  const handlePageDrop = async (e: DragEvent, targetPage: BinderPageNode) => {
    e.preventDefault();
    const payload = readDragPayload(e);
    const pos = pageDrop?.path === targetPage.path ? pageDrop.position : 'before';
    clearDragState();
    if (!payload || !activeSection || !canEdit || payload.path === targetPage.path) return;

    const currentNames = flatSectionPages.map((p) => pageFileName(p.path));
    const targetFile = pageFileName(targetPage.path);

    if (payload.folder === activeSection.folder) {
      // Reorder within the same section and persist to `<sectionFolder>/.section.json`.
      const nextOrder = reorderPageList(currentNames, payload.fileName, targetFile, pos);
      try {
        await persistSectionMeta(activeSection.folder, { order: nextOrder });
      } catch (err) {
        showError(err);
      }
      return;
    }

    // Dropped onto a page from another section: move into this section and place at target position.
    await movePageToSection(payload, activeSection, { targetFile, position: pos });
  };

  const movePageToSection = async (
    payload: DragPagePayload,
    targetSection: BinderSection,
    placement?: { targetFile: string; position: 'before' | 'after' },
  ) => {
    if (!canEdit || busy || payload.folder === targetSection.folder) return;
    const destPath = targetSection.folder ? `${targetSection.folder}/${payload.fileName}` : payload.fileName;
    setBusy(true);
    try {
      const movedPath = await A.movePath(payload.path, destPath);
      if (!movedPath) return;
      const movedFile = pageFileName(movedPath);

      // Remove from source section's custom order if present.
      const srcMeta = sectionMeta[payload.folder];
      if (srcMeta?.order?.length) {
        const cleaned = srcMeta.order.filter((n) => n.toLowerCase() !== payload.fileName.toLowerCase());
        await persistSectionMeta(payload.folder, { order: cleaned }).catch(() => undefined);
      }

      // Update destination section's custom order in `.section.json`.
      const destExisting = flattenBinderPages(targetSection.pages).map((p) => pageFileName(p.path));
      const destOrder = placement
        ? reorderPageList(destExisting, movedFile, placement.targetFile, placement.position)
        : [...destExisting.filter((n) => n.toLowerCase() !== movedFile.toLowerCase()), movedFile];
      await persistSectionMeta(targetSection.folder, { order: destOrder }).catch(() => undefined);

      setSelectedSectionId(targetSection.id);
      setSelectedPagePath(movedPath);
      toast(`Moved page to ${targetSection.name}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleSectionDragOver = (e: DragEvent, targetSec: BinderSection) => {
    if (!canEdit) return;
    if (!draggingRef.current && !e.dataTransfer.types.includes(BINDER_PAGE_MIME)) return;
    if (draggingRef.current?.folder === targetSec.folder) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setSectionDropId(targetSec.id);
  };

  const handleSectionDrop = async (e: DragEvent, targetSec: BinderSection) => {
    e.preventDefault();
    const payload = readDragPayload(e);
    clearDragState();
    if (!payload) return;
    await movePageToSection(payload, targetSec);
  };

  const shell = (
    <section className={`bn-shell is-split${embedded ? ' is-embedded' : ''}`} aria-label="Binder">
      {/* Column 1: Notebooks rail */}
      <aside className="bn-col bn-rail" aria-label="Notebooks">
        <div className="bn-col-head">
          <h2>Binders</h2>
          {canEdit && (
            <button
              type="button"
              className="icon-button"
              title="New binder folder"
              aria-label="New binder folder"
              onClick={() => {
                setAddingNotebook((v) => !v);
                setNewNotebookName('');
              }}
            >
              <Icon name="plus" size={15} />
            </button>
          )}
        </div>

        {addingNotebook && canEdit && (
          <div className="bn-inline-form">
            <input
              type="text"
              className="input bn-input"
              placeholder="Binder name"
              aria-label="Binder name"
              value={newNotebookName}
              autoFocus
              onChange={(e) => setNewNotebookName(e.target.value)}
              onKeyDown={(e) => {
                if (isEnterKey(e)) void handleCreateNotebook();
                if (e.key === 'Escape') setAddingNotebook(false);
              }}
            />
            <div className="bn-inline-actions">
              <button type="button" className="button" onClick={() => setAddingNotebook(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="button primary"
                disabled={busy || !newNotebookName.trim()}
                onClick={() => void handleCreateNotebook()}
              >
                Create
              </button>
            </div>
          </div>
        )}

        <ul className="bn-list">
          {tree.notebooks.map((nb) => {
            const active = activeNotebook?.id === nb.id;
            return (
              <li key={nb.id || '__vault__'}>
                <button
                  type="button"
                  className={`bn-nb-btn${active ? ' is-active' : ''}`}
                  aria-current={active ? 'true' : undefined}
                  onClick={() => {
                    setSelectedNotebookId(nb.id);
                    setAddingPage(null);
                    setRenamingSectionId(null);
                  }}
                >
                  <Icon name="book" size={15} />
                  <span className="bn-item-label">{nb.name}</span>
                  <span className="bn-count">{nb.pageCount}</span>
                </button>
              </li>
            );
          })}
        </ul>

        {!tree.notebooks.length && (
          <p className="bn-empty">Create a folder or note to start your first binder.</p>
        )}
      </aside>

      {/* Column 2: Coloured Section Tabs (supports inline rename + drop target for moving pages) */}
      <aside className="bn-col bn-sections" aria-label="Sections">
        <div className="bn-col-head">
          <h2>{activeNotebook ? activeNotebook.name : 'Sections'}</h2>
          {canEdit && activeNotebook && (
            <button
              type="button"
              className="icon-button"
              title="New section"
              aria-label="New section"
              onClick={() => {
                setAddingSection((v) => !v);
                setNewSectionName('');
              }}
            >
              <Icon name="folderPlus" size={15} />
            </button>
          )}
        </div>

        {addingSection && activeNotebook && canEdit && (
          <div className="bn-inline-form">
            <input
              type="text"
              className="input bn-input"
              placeholder="Section name"
              aria-label="Section name"
              value={newSectionName}
              autoFocus
              onChange={(e) => setNewSectionName(e.target.value)}
              onKeyDown={(e) => {
                if (isEnterKey(e)) void handleCreateSection();
                if (e.key === 'Escape') setAddingSection(false);
              }}
            />
            <div className="bn-inline-actions">
              <button type="button" className="button" onClick={() => setAddingSection(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="button primary"
                disabled={busy || !newSectionName.trim()}
                onClick={() => void handleCreateSection()}
              >
                Add
              </button>
            </div>
          </div>
        )}

        <ul className="bn-list bn-tab-list">
          {(activeNotebook?.sections ?? []).map((sec) => {
            const active = activeSection?.id === sec.id;
            const isRenaming = renamingSectionId === sec.id;
            const isDropTarget = sectionDropId === sec.id;
            return (
              <li
                key={sec.id}
                className={`bn-tab-wrap${active ? ' is-active' : ''}`}
                onDragOver={(e) => handleSectionDragOver(e, sec)}
                onDragLeave={() => setSectionDropId((id) => (id === sec.id ? null : id))}
                onDrop={(e) => void handleSectionDrop(e, sec)}
              >
                {isRenaming ? (
                  <div className="bn-tab-rename-form">
                    <input
                      type="text"
                      className="input bn-tab-rename-input"
                      aria-label={`Rename section ${sec.name}`}
                      value={renameSectionValue}
                      autoFocus
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setRenameSectionValue(e.target.value)}
                      onBlur={() => void commitRenameSection(sec)}
                      onKeyDown={(e) => {
                        if (isEnterKey(e)) {
                          e.preventDefault();
                          void commitRenameSection(sec);
                        } else if (e.key === 'Escape') {
                          setRenamingSectionId(null);
                        }
                      }}
                    />
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className={`bn-tab${active ? ' is-active' : ''}${isDropTarget ? ' is-drop-target' : ''}`}
                      data-color={sec.color}
                      aria-current={active ? 'page' : undefined}
                      title={sec.isRoot ? sec.name : `${sec.name} (double-click to rename, drop a page here to move it)`}
                      onClick={() => {
                        setSelectedSectionId(sec.id);
                        setAddingPage(null);
                      }}
                      onDoubleClick={() => startRenameSection(sec)}
                    >
                      <span className="bn-tab-ribbon" aria-hidden="true" />
                      <span className="bn-item-label">{sec.name}</span>
                      <span className="bn-count">{sec.pageCount}</span>
                    </button>
                    {canEdit && !sec.isRoot && sec.folder && (
                      <button
                        type="button"
                        className="icon-button bn-tab-rename-btn"
                        title={`Rename ${sec.name}`}
                        aria-label={`Rename section ${sec.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          startRenameSection(sec);
                        }}
                      >
                        <Icon name="pencil" size={13} />
                      </button>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>

        {activeSection && canEdit && (
          <div className="bn-color-bar" role="group" aria-label="Section tab colour">
            <span className="bn-color-label">Tab colour</span>
            <div className="bn-swatches">
              {BINDER_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`bn-swatch${activeSection.color === color ? ' is-active' : ''}`}
                  data-color={color}
                  title={BINDER_COLOR_LABELS[color]}
                  aria-label={`Set section colour to ${BINDER_COLOR_LABELS[color]}`}
                  aria-pressed={activeSection.color === color}
                  disabled={busy}
                  onClick={() => void handleChangeSectionColor(color)}
                />
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* Column 3: Draggable Pages & Nested Subpages */}
      <div className="bn-col bn-pages" aria-label="Pages">
        <div className="bn-pages-head" data-color={activeSection?.color ?? 'leaf'}>
          <div className="bn-pages-title-group">
            <h3>{activeSection ? activeSection.name : 'Pages'}</h3>
            <span className="bn-pages-meta">
              {activeSection ? `${activeSection.pageCount} ${activeSection.pageCount === 1 ? 'page' : 'pages'}` : 'No section chosen'}
            </span>
          </div>
          <div className="bn-pages-actions">
            <input
              type="search"
              className="input bn-filter"
              placeholder="Filter pages"
              aria-label="Filter pages in this section"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            {canEdit && activeSection && (
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  setAddingPage({ parentTitle: null });
                  setNewPageTitle('');
                }}
              >
                <Icon name="filePlus" size={14} />
                <span>New page</span>
              </button>
            )}
          </div>
        </div>

        {addingPage && activeSection && canEdit && (
          <div className="bn-inline-form bn-page-form">
            <div className="bn-page-form-label">
              {addingPage.parentTitle ? `New subpage under ${addingPage.parentTitle}` : `New page in ${activeSection.name}`}
            </div>
            <div className="bn-page-form-row">
              <input
                type="text"
                className="input bn-input"
                placeholder="Page title"
                aria-label="Page title"
                value={newPageTitle}
                autoFocus
                onChange={(e) => setNewPageTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (isEnterKey(e)) void handleCreatePage();
                  if (e.key === 'Escape') setAddingPage(null);
                }}
              />
              <button type="button" className="button" onClick={() => setAddingPage(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() => void handleCreatePage()}
              >
                Create
              </button>
            </div>
          </div>
        )}

        <ul className="bn-page-list">
          {visiblePages.map((page) => {
            const depth = Math.min(page.depth, 4);
            const selected = activePage?.path === page.path;
            const isDragging = draggingPath === page.path;
            const dropClass =
              pageDrop?.path === page.path
                ? pageDrop.position === 'before'
                  ? ' is-drop-before'
                  : ' is-drop-after'
                : '';
            return (
              <li
                key={page.path}
                className={`bn-page-row${selected ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}${dropClass}`}
                data-depth={depth}
                draggable={canEdit}
                onDragStart={(e) => handlePageDragStart(e, page)}
                onDragEnd={clearDragState}
                onDragOver={(e) => handlePageDragOver(e, page)}
                onDragLeave={() => setPageDrop((cur) => (cur?.path === page.path ? null : cur))}
                onDrop={(e) => void handlePageDrop(e, page)}
              >
                {canEdit && (
                  <span className="bn-drag-grip" aria-hidden="true" title="Drag to reorder or drop onto another section">
                    <Icon name="more" size={12} />
                  </span>
                )}
                <button
                  type="button"
                  className="bn-page-open"
                  aria-current={selected ? 'true' : undefined}
                  title={`Select ${page.title} (double-click or Ctrl+click to open full page)`}
                  onClick={(e) => handleSelectPage(page, e)}
                  onDoubleClick={(e) => openFullPage(page, e)}
                >
                  {depth > 0 && <span className="bn-sub-branch" aria-hidden="true" />}
                  <Icon name="notes" size={14} />
                  <span className="bn-page-title">{page.label}</span>
                  {page.children.length > 0 && (
                    <span className="bn-sub-badge">
                      {page.children.length} {page.children.length === 1 ? 'subpage' : 'subpages'}
                    </span>
                  )}
                </button>
                {canEdit && (
                  <button
                    type="button"
                    className="bn-sub-add"
                    title={`Add subpage under ${page.title}`}
                    aria-label={`Add subpage under ${page.title}`}
                    onClick={() => {
                      setAddingPage({ parentTitle: page.title });
                      setNewPageTitle('');
                    }}
                  >
                    <Icon name="plus" size={13} />
                    <span>Subpage</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        {!visiblePages.length && (
          <div className="bn-pages-empty">
            <p>{filter.trim() ? 'No pages match your filter.' : 'This section has no pages yet.'}</p>
            {canEdit && activeSection && !filter.trim() && (
              <button
                type="button"
                className="button"
                onClick={() => {
                  setAddingPage({ parentTitle: null });
                  setNewPageTitle('');
                }}
              >
                <Icon name="filePlus" size={14} />
                <span>Add the first page</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Column 4: Live Split-Pane Note Editor */}
      <section className="bn-col bn-editor-pane" aria-label="Selected page">
        {activePage && editorHeader && editorCallbacks ? (
          <>
            <header className="bn-editor-head">
              <div className="bn-editor-title-wrap">
                <span className="bn-editor-crumb">
                  {activeNotebook ? activeNotebook.name : 'Vault'}
                  {activeSection ? ` / ${activeSection.name}` : ''}
                </span>
                <h3 className="bn-editor-title">{activePage.label}</h3>
              </div>
              <div className="bn-editor-actions">
                <button
                  type="button"
                  className="button"
                  title="Open full page (Ctrl+click for new tab, Alt+click for split)"
                  onClick={(e) => openFullPage(activePage, e)}
                >
                  <Icon name="external" size={14} />
                  <span>Open full page</span>
                </button>
              </div>
            </header>
            <div className="bn-editor-body">
              <NoteEditor
                key={activePage.path}
                tabId={binderEditorTabId}
                path={activePage.path}
                mode="live"
                header={editorHeader}
                mount={editorMount}
                canEdit={canEdit && !isPrivatePath(activePage.path)}
                focusOnOpen={false}
                callbacks={editorCallbacks}
              />
            </div>
          </>
        ) : (
          <div className="bn-editor-empty">
            <Icon name="notes" size={24} />
            <p>Select a page to read and edit it right here, or add a new page to this section.</p>
          </div>
        )}
      </section>
    </section>
  );

  return shell;
}

export function BinderView({
  tab,
  initialNotebook,
  embedded = false,
}: {
  tab?: TabState;
  initialNotebook?: string;
  embedded?: boolean;
} = {}) {
  if (embedded) return <BinderPane tabId={tab?.id} initialNotebook={initialNotebook} embedded />;
  return (
    <>
      {tab && <ViewHeader tab={tab} title="Binder" />}
      <div className="vscroll">
        <div className="bn-page">
          <BinderPane tabId={tab?.id} initialNotebook={initialNotebook} />
        </div>
      </div>
    </>
  );
}
