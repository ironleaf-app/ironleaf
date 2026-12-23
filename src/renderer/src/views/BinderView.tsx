// SPDX-License-Identifier: AGPL-3.0-or-later
// Tactile 3-column Notebook Binder view:
// Notebooks rail | Coloured Section Tabs | Pages & nested Subpages list.
// Backed 100% by plain vault folders and portable YAML frontmatter (`section_color`, `parent`, `binder_order`).

import { useEffect, useMemo, useState } from 'react';
import {
  BINDER_COLOR_LABELS,
  BINDER_COLORS,
  buildBinderTree,
  flattenBinderPages,
  setPageParentFrontmatter,
  setSectionColorMeta,
  type BinderColorToken,
  type BinderPageNode,
  type BinderSection,
} from '../../../shared/binder';
import { cleanFileName } from '../../../shared/paths';
import { Icon } from '../components/Icon';
import { isEnterKey } from '../lib/enterKey';
import { whereOf } from '../lib/openRules';
import { docs } from '../state/docs';
import { openEntity } from '../state/entityNav';
import { showError, toast, useApp } from '../state/store';

export function BinderView({ initialNotebook }: { initialNotebook?: string } = {}) {
  const notes = useApp((s) => s.notes);
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);

  const tree = useMemo(() => buildBinderTree(notes, folders), [notes, folders]);

  const [selectedNotebookId, setSelectedNotebookId] = useState<string>(() => initialNotebook ?? '');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [filter, setFilter] = useState('');

  // Inline creation states
  const [addingNotebook, setAddingNotebook] = useState(false);
  const [newNotebookName, setNewNotebookName] = useState('');
  const [addingSection, setAddingSection] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [addingPage, setAddingPage] = useState<{ parentTitle: string | null } | null>(null);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [busy, setBusy] = useState(false);

  // Keep selected notebook valid as the vault updates.
  const activeNotebook = useMemo(() => {
    if (!tree.notebooks.length) return null;
    return tree.notebooks.find((n) => n.id === selectedNotebookId) ?? tree.notebooks[0];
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

  const visiblePages = useMemo(() => {
    if (!activeSection) return [];
    const flat = flattenBinderPages(activeSection.pages);
    const q = filter.trim().toLowerCase();
    if (!q) return flat;
    return flat.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.label.toLowerCase().includes(q) ||
        (p.parentTitle?.toLowerCase().includes(q) ?? false),
    );
  }, [activeSection, filter]);

  const openPage = (page: BinderPageNode, event: React.MouseEvent<HTMLButtonElement>) => {
    const where = event.shiftKey ? 'popout' : event.altKey ? 'beside' : whereOf(event);
    openEntity({ kind: 'note', path: page.path, title: page.title }, { where });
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
      toast(`Created notebook ${clean}.`);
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

  const handleCreatePage = async () => {
    if (!activeSection || !addingPage || !canEdit || busy) return;
    const title = cleanFileName(newPageTitle, 'Untitled', 80);
    setBusy(true);
    try {
      let body = `# ${title}\n\n`;
      if (addingPage.parentTitle) {
        body = setPageParentFrontmatter(body, addingPage.parentTitle);
      }
      if (activeSection.pageCount === 0) {
        body = setSectionColorMeta(body, activeSection.color);
      }
      const createdPath = await window.nv.files.create(activeSection.folder, title, '.md', body);
      setNewPageTitle('');
      setAddingPage(null);
      openEntity({ kind: 'note', path: createdPath, title }, { where: 'current' });
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleChangeSectionColor = async (color: BinderColorToken) => {
    if (!activeSection || !canEdit || busy) return;
    const firstPage = flattenBinderPages(activeSection.pages)[0];
    if (!firstPage) {
      toast('Add a page to this section first to save its tab colour.');
      return;
    }
    setBusy(true);
    try {
      const current = await docs.readThrough(firstPage.path);
      const next = setSectionColorMeta(current, color);
      if (next !== current) {
        await docs.writeThrough(firstPage.path, next, 'binder-color');
      }
      toast(`Section colour set to ${BINDER_COLOR_LABELS[color].toLowerCase()}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bn-shell" aria-label="Notebook binder">
      {/* Column 1: Notebooks rail */}
      <aside className="bn-col bn-rail" aria-label="Notebooks">
        <div className="bn-col-head">
          <h2>Notebooks</h2>
          {canEdit && (
            <button
              type="button"
              className="icon-button"
              title="New notebook"
              aria-label="New notebook"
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
              placeholder="Notebook name"
              aria-label="Notebook name"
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
          <p className="bn-empty">Create a folder or note to start your first notebook.</p>
        )}
      </aside>

      {/* Column 2: Coloured Section Tabs */}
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
            return (
              <li key={sec.id}>
                <button
                  type="button"
                  className={`bn-tab${active ? ' is-active' : ''}`}
                  data-color={sec.color}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    setSelectedSectionId(sec.id);
                    setAddingPage(null);
                  }}
                >
                  <span className="bn-tab-ribbon" aria-hidden="true" />
                  <span className="bn-item-label">{sec.name}</span>
                  <span className="bn-count">{sec.pageCount}</span>
                </button>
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

      {/* Column 3: Pages & Nested Subpages */}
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
            return (
              <li key={page.path} className="bn-page-row" data-depth={depth}>
                <button
                  type="button"
                  className="bn-page-open"
                  title={`Open ${page.title}`}
                  onClick={(e) => openPage(page, e)}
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
    </section>
  );
}
