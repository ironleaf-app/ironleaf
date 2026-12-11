// Dashboards library: saved dashboards first and large with crisp live previews drawn from
// your own notes, followed by templates. Templates needing extra data show one concise line
// and an example look instead of repeating "Choose data".

import { useEffect, useMemo, useState } from 'react';
import { dashboardSections, layouts, type DashboardLayout } from '../../../shared/dashboard';
import { friendlyDate, type DashQueryCache, type DashSnapshot } from '../../../shared/dash-query';
import { buildTemplateDashboard, DASH_TEMPLATES, templateNeedsSummary, type DashTemplateId } from '../../../shared/dash-templates';
import { createWidgetBoard, readDashboardV2, type DashboardV2 } from '../../../shared/dash-widgets';
import { readBoardText } from '../../../shared/project-canvas';
import type { ListedFile } from '../../../shared/types';
import { plural } from '../../../shared/words';
import { DashboardMap } from '../components/DashboardMap';
import { prompt } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/PageHead';
import { showRowMenu } from '../components/rowMenus';
import { openPath, renamePath, titleOf, trashPath, whereOf } from '../state/actions';
import { buildDashboard } from '../state/dashboardBuilder';
import { dashPrefsRemoved, dashPrefsRenamed, isDashboardPinned, setStartDashboard, togglePinDashboard, useDashPrefs, useDashSnapshot } from '../state/dashState';
import { docs } from '../state/docs';
import { fileMenu } from '../state/menus';
import { getState, loadFiles, showError, toast, useApp } from '../state/store';
import { DashMiniPreview } from './dash/DashMiniPreview';

function DashboardCardItem({
  file,
  pinned,
  isStart,
  canEdit,
  snapshot,
  cache,
}: {
  file: ListedFile;
  pinned: boolean;
  isStart: boolean;
  canEdit: boolean;
  snapshot: DashSnapshot;
  cache: DashQueryCache;
}) {
  const [preview, setPreview] = useState<ReturnType<typeof readBoardText> | null>();
  const path = file.rel;
  const name = titleOf(path);

  useEffect(() => {
    let active = true;
    let close = () => {};
    void docs
      .acquire(path)
      .then((text) => {
        if (!active) {
          docs.release(path);
          return;
        }
        setPreview(readBoardText(text));
        const stop = docs.subscribe(path, (next) => setPreview(readBoardText(next)));
        close = () => {
          stop();
          docs.release(path);
        };
      })
      .catch(() => {
        if (active) setPreview(null);
      });
    return () => {
      active = false;
      close();
    };
  }, [path]);

  const board = preview && !preview.damaged ? preview.board : undefined;
  const v2 = readDashboardV2(board);
  const sections = board && !v2 ? dashboardSections(board) : [];
  const layout = board?.dashboardLayout as DashboardLayout | undefined;
  const metaParts = v2
    ? [plural(v2.widgets.length, 'widget'), friendlyDate(file.mtime)]
    : [
        layout && Object.hasOwn(layouts, layout) ? layouts[layout] : undefined,
        sections.length > 0 ? plural(sections.length, 'source') : undefined,
        friendlyDate(file.mtime),
      ].filter(Boolean);

  async function handleRename() {
    if (!canEdit) return;
    const answer = await prompt('Rename dashboard', { value: name, ok: 'Rename' });
    if (!answer?.trim() || answer.trim() === name) return;
    const moved = await renamePath(path, answer.trim());
    if (moved) {
      dashPrefsRenamed(path, moved);
      toast(`Renamed to “${titleOf(moved)}”.`);
    }
  }

  async function handleDuplicate() {
    if (!canEdit) return;
    try {
      const copy = await window.nv.files.duplicate(path);
      await loadFiles();
      toast(`Duplicated “${name}”.`, { label: 'Open', run: () => openPath(copy, { where: 'tab', reuse: true }) });
    } catch (err) {
      showError(err);
    }
  }

  async function handleDelete() {
    if (!canEdit) return;
    const ok = await trashPath(path);
    if (ok) dashPrefsRemoved(path);
  }

  return (
    <article
      className={`biz-dash-card${pinned ? ' is-pinned' : ''}${isStart ? ' is-start' : ''}`}
      onContextMenu={(e) => showRowMenu(e, fileMenu(path))}
    >
      <button
        type="button"
        className="biz-dash-card-preview"
        aria-label={`Open ${name}`}
        onClick={(e) => openPath(path, { where: whereOf(e), reuse: true })}
      >
        {v2 ? (
          <DashMiniPreview v2={v2} snapshot={snapshot} cache={cache} />
        ) : board?.nodes.length ? (
          <DashboardMap board={board} />
        ) : (
          <span className="biz-dash-mini-empty" role="status">
            {preview === undefined ? 'Loading preview…' : 'No cards yet.'}
          </span>
        )}
      </button>

      <div className="biz-dash-card-body">
        <div className="biz-dash-card-head">
          <h2>{name}</h2>
          <div className="biz-dash-card-badges">
            {pinned && <span className="biz-dash-badge">Pinned</span>}
            {isStart && <span className="biz-dash-badge is-accent">Start page</span>}
          </div>
        </div>
        <p className="biz-dash-card-meta">{metaParts.join(' · ')}</p>

        <div className="biz-dash-card-actions">
          <button
            type="button"
            className="btn pri"
            onClick={(e) => openPath(path, { where: whereOf(e), reuse: true })}
          >
            Open dashboard
          </button>

          <div className="biz-dash-card-tools" role="group" aria-label={`Actions for ${name}`}>
            <button
              type="button"
              className="icon-button"
              aria-label={pinned ? `Unpin ${name}` : `Pin ${name}`}
              title={pinned ? 'Unpin' : 'Pin to top'}
              aria-pressed={pinned}
              onClick={() => {
                const now = togglePinDashboard(path);
                toast(now ? `Pinned “${name}”.` : `Unpinned “${name}”.`);
              }}
            >
              <Icon name="pin" size={14} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={isStart ? `Remove ${name} as start page` : `Set ${name} as start page`}
              title={isStart ? 'Remove as start page' : 'Set as start page'}
              aria-pressed={isStart}
              onClick={() => {
                setStartDashboard(isStart ? null : path);
                toast(isStart ? 'Start page reset to Today.' : `“${name}” is now your start page.`);
              }}
            >
              <Icon name="home" size={14} />
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Rename ${name}`}
                  title="Rename"
                  onClick={() => void handleRename()}
                >
                  <Icon name="edit" size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Duplicate ${name}`}
                  title="Duplicate"
                  onClick={() => void handleDuplicate()}
                >
                  <Icon name="copy" size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Delete ${name}`}
                  title="Delete"
                  onClick={() => void handleDelete()}
                >
                  <Icon name="trash" size={14} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function TemplatesGallery({
  compact = false,
  snapshot,
  cache,
}: {
  compact?: boolean;
  snapshot: DashSnapshot;
  cache: DashQueryCache;
}) {
  const notes = useApp((s) => s.notes);
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);
  const [creating, setCreating] = useState<string | null>(null);

  const tags = useMemo(() => [...new Set(notes.flatMap((n) => n.tags))], [notes]);

  const templatePreviews = useMemo(() => {
    const map = new Map<DashTemplateId, DashboardV2>();
    for (const tpl of DASH_TEMPLATES) {
      map.set(tpl.id, buildTemplateDashboard(tpl.id, { notes, folders, tags }));
    }
    return map;
  }, [notes, folders, tags]);

  async function createFromTemplate(id: DashTemplateId, label: string) {
    if (!canEdit || creating) return;
    const root = getState().vault?.path;
    if (!root) return;
    setCreating(id);
    try {
      const v2 = buildTemplateDashboard(id, { notes, folders, tags });
      const board = createWidgetBoard(v2);
      const created = await window.nv.files.create('Dashboards', label, '.canvas', JSON.stringify(board, null, 2));
      await loadFiles();
      if (getState().vault?.path === root) openPath(created, { where: 'current', reuse: true });
    } catch (err) {
      showError(err);
    } finally {
      setCreating(null);
    }
  }

  return (
    <section className={`biz-dash-templates${compact ? ' is-compact' : ''}`} aria-labelledby="dash-tpl-heading">
      <div className="biz-dash-section-head">
        <div>
          <h2 id="dash-tpl-heading">{compact ? 'Start from a template' : 'Pick a dashboard to start with'}</h2>
          <p>Filled from your own notes, projects and tasks. Open any template and edit it to suit.</p>
        </div>
      </div>

      <div className="biz-dash-tpl-grid">
        {DASH_TEMPLATES.map((tpl) => {
          const previewV2 = templatePreviews.get(tpl.id)!;
          const needs = templateNeedsSummary(tpl.id, previewV2);
          return (
            <button
              key={tpl.id}
              type="button"
              className={`biz-dash-tpl-card${needs ? ' is-example' : ''}`}
              disabled={!canEdit || !!creating}
              aria-busy={creating === tpl.id}
              onClick={() => void createFromTemplate(tpl.id, tpl.name)}
            >
              <span className="biz-dash-tpl-preview">
                <DashMiniPreview v2={previewV2} snapshot={snapshot} cache={cache} />
              </span>
              <span className="biz-dash-tpl-copy">
                <span className="biz-dash-tpl-head">
                  <span className="biz-dash-tpl-title">{tpl.name}</span>
                  {needs && <span className="biz-dash-tpl-tag">Example</span>}
                </span>
                <span className="biz-dash-tpl-words">
                  {creating === tpl.id ? 'Creating dashboard…' : tpl.description}
                </span>
                {needs && <span className="biz-dash-tpl-needs">{needs}</span>}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          className="biz-dash-tpl-card is-own"
          disabled={!canEdit}
          onClick={() => buildDashboard()}
        >
          <span className="biz-dash-tpl-preview is-blank" aria-hidden="true">
            <span className="biz-dash-tpl-blank-plus">
              <Icon name="plus" size={20} />
            </span>
          </span>
          <span className="biz-dash-tpl-copy">
            <span className="biz-dash-tpl-title">Build your own</span>
            <span className="biz-dash-tpl-words">Choose what you want to see and arrange widgets your way.</span>
          </span>
        </button>
      </div>
    </section>
  );
}

const EMPTY_VIEW_PATHS: string[] = [];

export default function DashboardsPage() {
  const files = useApp((s) => s.files);
  const root = useApp((s) => s.vault?.path);
  const canEdit = useApp((s) => s.canEdit);
  const dashPrefs = useDashPrefs();
  const [query, setQuery] = useState('');
  const { snapshot, cache } = useDashSnapshot(EMPTY_VIEW_PATHS);

  useEffect(() => {
    if (root) void loadFiles().catch(showError);
  }, [root]);

  const saved = useMemo(() => {
    return files
      // The Dashboards folder, and a business setup's own (kept in its Views folder).
      .filter((file) => /^Dashboards\/.*\.canvas$/i.test(file.rel) || /\/Views\/[^/]*dashboard\.canvas$/i.test(file.rel))
      .sort((a, b) => {
        const ap = isDashboardPinned(a.rel) ? 1 : 0;
        const bp = isDashboardPinned(b.rel) ? 1 : 0;
        if (ap !== bp) return bp - ap;
        return b.mtime - a.mtime || a.rel.localeCompare(b.rel);
      });
  }, [files, dashPrefs.pinned]);

  const showSearch = saved.length >= 7;
  const search = showSearch ? query.trim().toLowerCase() : '';
  const matches = useMemo(
    () => (search ? saved.filter((f) => titleOf(f.rel).toLowerCase().includes(search)) : saved),
    [saved, search],
  );

  return (
    <div className="nv-page-scroll dashboard-reader biz-dash-library">
      <div className="nv-page full dashboard-workspace dashboard-library-page">
        <PageHead
          icon="views"
          title="Dashboards"
          count={saved.length}
          className="dashboard-heading"
          lead="Live charts, numbers, task lists and boards built from your own notes."
          actions={
            canEdit && (
              <button type="button" className="btn pri" onClick={() => buildDashboard()}>
                <Icon name="plus" size={16} /> Build a dashboard
              </button>
            )
          }
        />

        {saved.length === 0 ? (
          <TemplatesGallery snapshot={snapshot} cache={cache} />
        ) : (
          <>
            {showSearch && (
              <div className="biz-dash-lib-controls">
                <input
                  type="search"
                  className="input dashboard-library-search"
                  aria-label="Find a dashboard"
                  placeholder="Find a dashboard"
                  value={query}
                  onChange={(e) => setQuery(e.currentTarget.value)}
                />
              </div>
            )}

            {matches.length > 0 ? (
              <section className={`biz-dash-gallery${matches.length === 1 ? ' is-single' : ''}`} aria-label="Your dashboards">
                {matches.map((file) => (
                  <DashboardCardItem
                    key={file.rel}
                    file={file}
                    pinned={isDashboardPinned(file.rel)}
                    isStart={dashPrefs.startPage === file.rel}
                    canEdit={canEdit}
                    snapshot={snapshot}
                    cache={cache}
                  />
                ))}
              </section>
            ) : (
              <p role="status" className="biz-dash-empty">No dashboard matches your search.</p>
            )}

            <TemplatesGallery compact snapshot={snapshot} cache={cache} />
          </>
        )}
      </div>
    </div>
  );
}
