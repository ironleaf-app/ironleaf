// SPDX-License-Identifier: AGPL-3.0-or-later
// Live Colour-Tabbed Sections & Pages Navigator mounted directly inside the Left Navigator pane.
// Reads real `<sectionFolder>/.section.json` colours and page order via `window.nv.binder`,
// auto-syncs to the open note, and opens any page live in the editor right beside the navigator.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BINDER_COLOR_LABELS,
  BINDER_COLORS,
  buildBinderTree,
  flattenBinderPages,
  type BinderColorToken,
  type BinderPageNode,
  type BinderSection,
  type BinderSectionMeta,
} from '../../../shared/binder';
import { cleanFileName } from '../../../shared/paths';
import { isPrivatePath } from '../../../shared/private';
import { Icon } from '../components/Icon';
import { openMenu, type MenuItem } from '../components/Menu';
import { isEnterKey } from '../lib/enterKey';
import { whereOf } from '../lib/openRules';
import * as A from '../state/actions';
import { useWorkspace } from '../state/layout';
import { showError, toast, useApp } from '../state/store';
import { activeTab } from '../state/workspace';
import '../styles/stage2-declutter.css';

export function StudioSectionsPanel() {
  const notes = useApp((s) => s.notes);
  const folders = useApp((s) => s.folders);
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const ws = useWorkspace();
  const currentTab = activeTab(ws);
  const activeNotePath = currentTab.type === 'note' ? (currentTab.path ?? '') : '';

  const [sectionMeta, setSectionMeta] = useState<Record<string, BinderSectionMeta>>({});
  const [selectedNotebookId, setSelectedNotebookId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [filter, setFilter] = useState('');
  const [addingSection, setAddingSection] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [addingPage, setAddingPage] = useState(false);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [busy, setBusy] = useState(false);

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

  // Follow the currently open note into its notebook and section automatically when switching tabs/notes.
  useEffect(() => {
    if (!activeNotePath || !tree.notebooks.length) return;
    for (const nb of tree.notebooks) {
      for (const sec of nb.sections) {
        const flat = flattenBinderPages(sec.pages);
        if (flat.some((p) => p.path === activeNotePath)) {
          setSelectedNotebookId(nb.id);
          setSelectedSectionId(sec.id);
          return;
        }
      }
    }
  }, [activeNotePath, tree.notebooks]);

  const activeNotebook = useMemo(() => {
    if (!tree.notebooks.length) return null;
    return tree.notebooks.find((n) => n.id === selectedNotebookId) ?? tree.notebooks.find((n) => n.pageCount > 0) ?? tree.notebooks[0];
  }, [tree.notebooks, selectedNotebookId]);

  const activeSection: BinderSection | null = useMemo(() => {
    if (!activeNotebook || !activeNotebook.sections.length) return null;
    return activeNotebook.sections.find((s) => s.id === selectedSectionId) ?? activeNotebook.sections[0];
  }, [activeNotebook, selectedSectionId]);

  const flatPages = useMemo(() => (activeSection ? flattenBinderPages(activeSection.pages) : []), [activeSection]);

  const visiblePages = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return flatPages;
    return flatPages.filter(
      (p) => p.title.toLowerCase().includes(q) || p.label.toLowerCase().includes(q),
    );
  }, [flatPages, filter]);

  const persistSectionMeta = useCallback(async (sectionFolder: string, patch: Partial<BinderSectionMeta>) => {
    setSectionMeta((prev) => ({
      ...prev,
      [sectionFolder]: { ...prev[sectionFolder], ...patch, version: 1 },
    }));
    const api = window.nv?.binder;
    if (!api?.writeSectionMeta) return;
    try {
      const saved = await api.writeSectionMeta(sectionFolder, patch);
      setSectionMeta((prev) => ({ ...prev, [sectionFolder]: saved }));
    } catch (err) {
      showError(err);
    }
  }, []);

  const openSectionMenu = (e: React.MouseEvent, sec: BinderSection) => {
    e.preventDefault();
    const colourItems: MenuItem[] = BINDER_COLORS.map((c: BinderColorToken) => ({
      label: BINDER_COLOR_LABELS[c],
      checked: sec.color === c || undefined,
      disabled: !canEdit,
      run: () => void persistSectionMeta(sec.folder, { color: c }),
    }));
    openMenu(e, [
      { label: 'New page in section', icon: 'filePlus', disabled: !canEdit, run: () => { setSelectedSectionId(sec.id); setAddingPage(true); } },
      { label: 'Section colour', icon: 'palette', submenu: colourItems },
      { separator: true },
      { label: 'Open full Binder', icon: 'book', run: () => A.openBinder() },
    ]);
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

  const handleCreatePage = async () => {
    if (!activeSection || !canEdit || busy) return;
    const clean = cleanFileName(newPageTitle, 'Untitled page', 120);
    setBusy(true);
    try {
      const rel = await window.nv.files.create(activeSection.folder, clean, '.md', `# ${clean}\n\n`);
      setNewPageTitle('');
      setAddingPage(false);
      A.openPath(rel, { where: 'current' });
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const openPage = (page: BinderPageNode, e: React.MouseEvent<HTMLButtonElement>) => {
    const where = e.altKey ? 'right' : whereOf(e);
    A.openPath(page.path, { where, reuse: where === 'current' });
  };

  return (
    <div className="studio-sec-panel">
      <div className="studio-sec-nb-row">
        <select
          className="select studio-sec-nb-select"
          aria-label="Choose notebook"
          value={activeNotebook?.id ?? ''}
          onChange={(e) => {
            setSelectedNotebookId(e.target.value);
            setSelectedSectionId('');
          }}
        >
          {tree.notebooks.map((nb) => (
            <option key={nb.id} value={nb.id}>
              {nb.name} ({nb.pageCount})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="studio-sec-icon-btn"
          title="Open full split-pane Binder"
          aria-label="Open full Binder"
          onClick={() => A.openBinder()}
        >
          <Icon name="external" size={14} />
        </button>
      </div>

      <div className="studio-sec-block">
        <div className="studio-sec-head">
          <span>Sections</span>
          {canEdit && (
            <button
              type="button"
              className="studio-sec-add"
              title="New section"
              onClick={() => setAddingSection((v) => !v)}
            >
              <Icon name="plus" size={13} />
            </button>
          )}
        </div>

        {addingSection && (
          <div className="studio-sec-inline-form">
            <input
              type="text"
              className="input studio-sec-input"
              placeholder="Section name"
              value={newSectionName}
              autoFocus
              onChange={(e) => setNewSectionName(e.target.value)}
              onKeyDown={(e) => {
                if (isEnterKey(e)) void handleCreateSection();
                else if (e.key === 'Escape') {
                  setAddingSection(false);
                  setNewSectionName('');
                }
              }}
            />
          </div>
        )}

        <div className="studio-sec-list" role="tablist" aria-label="Notebook sections">
          {(activeNotebook?.sections ?? []).map((sec) => {
            const selected = sec.id === activeSection?.id;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={selected}
                data-color={sec.color}
                className={`studio-sec-tab bn-col-${sec.color}${selected ? ' is-active' : ''}`}
                onClick={() => setSelectedSectionId(sec.id)}
                onContextMenu={(e) => openSectionMenu(e, sec)}
                title={`${sec.name} · right-click for colour`}
              >
                <span className="studio-sec-tab-name clip">{sec.name}</span>
                <span className="studio-sec-count">{sec.pageCount}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="studio-sec-pages">
        <div className="studio-sec-head">
          <span className="clip">{activeSection?.name ?? 'Pages'}</span>
          {canEdit && activeSection && (
            <button
              type="button"
              className="studio-sec-add"
              title="New page in this section"
              onClick={() => setAddingPage((v) => !v)}
            >
              <Icon name="plus" size={13} />
            </button>
          )}
        </div>

        {flatPages.length > 5 && (
          <input
            type="search"
            className="input studio-sec-filter"
            placeholder="Filter pages…"
            aria-label="Filter pages in section"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        )}

        {addingPage && (
          <div className="studio-sec-inline-form">
            <input
              type="text"
              className="input studio-sec-input"
              placeholder="Page title"
              value={newPageTitle}
              autoFocus
              onChange={(e) => setNewPageTitle(e.target.value)}
              onKeyDown={(e) => {
                if (isEnterKey(e)) void handleCreatePage();
                else if (e.key === 'Escape') {
                  setAddingPage(false);
                  setNewPageTitle('');
                }
              }}
            />
          </div>
        )}

        <div className="studio-sec-page-list">
          {visiblePages.length === 0 ? (
            <p className="studio-sec-empty">
              {filter.trim() ? 'No matching pages.' : 'No pages in this section yet.'}
            </p>
          ) : (
            visiblePages.map((page) => {
              const isOpen = page.path === activeNotePath;
              return (
                <button
                  key={page.path}
                  type="button"
                  className={`studio-page-row${isOpen ? ' is-active' : ''}${page.depth > 0 ? ' is-subpage' : ''}`}
                  aria-current={isOpen ? 'page' : undefined}
                  title={`${page.title} (Ctrl+click new tab, Alt+click split right)`}
                  onClick={(e) => openPage(page, e)}
                >
                  <Icon name="notes" size={13} className="studio-page-icon" />
                  <span className="studio-page-title clip">{page.title}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
