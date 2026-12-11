// Gentle dashboard builder replacing the raw file checklist:
// Step 1: "What do you want to see?" (job template, tasks, projects, notes, saved views, packs, or blank).
// Step 2: Pick a focus and name it, with a live miniature widget preview before creating.

import { useEffect, useMemo, useRef, useState } from 'react';
import { appendDashboard, composeDashboard, type DashboardLayout } from '../../../shared/dashboard';
import { addWidgetToGrid } from '../../../shared/dash-grid';
import { buildTemplateDashboard, DASH_TEMPLATES, type DashTemplateId } from '../../../shared/dash-templates';
import {
  createDefaultWidget,
  createWidgetBoard,
  EMPTY_DASH_FILTERS,
  newWidgetId,
  readDashboardV2,
  writeDashboardV2,
  type DashboardV2,
  type DashboardWidget,
} from '../../../shared/dash-widgets';
import { readBoardText } from '../../../shared/project-canvas';
import { isViewPath, viewName } from '../../../shared/views';
import { openPath, titleOf } from '../state/actions';
import { dashboardSources, offerDashboardUndo, type Source } from '../state/dashboardBuilder';
import { useDashSnapshot } from '../state/dashState';
import { docs } from '../state/docs';
import { getState, loadFiles, showError, useApp } from '../state/store';
import { DashMiniPreview } from '../views/dash/DashMiniPreview';
import { Icon, type IconName } from './Icon';

type GoalChoice = 'template' | 'tasks' | 'projects' | 'notes' | 'views' | 'packs' | 'blank';

const GOALS: { id: GoalChoice; label: string; words: string; icon: IconName }[] = [
  { id: 'template', label: 'Start from a template', words: 'Eight ready-made dashboards by job, filled from your notes.', icon: 'grid' },
  { id: 'tasks', label: 'Track tasks and workload', words: 'Open tasks, late counts, completion progress and who has what.', icon: 'task' },
  { id: 'projects', label: 'Monitor projects', words: 'Project status, key dates, timeline and next actions.', icon: 'briefcase' },
  { id: 'notes', label: 'Slice a folder or tag', words: 'Charts, tables and boards over any folder or #tag.', icon: 'folder' },
  { id: 'views', label: 'Bring saved views together', words: 'Embed live tables, charts and boards from your saved views.', icon: 'views' },
  { id: 'packs', label: 'Packs and budgets', words: 'Quick actions and live cards from your active packs.', icon: 'wallet' },
  { id: 'blank', label: 'Blank dashboard', words: 'An empty 12-column page ready for your own widgets.', icon: 'plus' },
];

export function DashboardStudio({ initialFile, target, onClose }: { initialFile?: string; target?: string; onClose(): void }) {
  const root = useApp((s) => s.vault?.path);
  const notes = useApp((s) => s.notes);
  const folders = useApp((s) => s.folders);
  const files = useApp((s) => s.files);
  const revision = useApp((s) => s.revision);
  const [openedRoot] = useState(root);
  const modal = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (root !== openedRoot) onClose();
  }, [root, openedRoot, onClose]);

  useEffect(() => {
    modal.current?.showModal();
  }, []);

  const allSources = useMemo(() => dashboardSources().filter((s) => s.kind !== 'file' || s.value !== target), [root, revision, target]);
  const tags = useMemo(() => [...new Set(notes.flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b)), [notes]);
  const savedViews = useMemo(() => files.filter((f) => isViewPath(f.rel)).map((f) => ({ path: f.rel, name: viewName(f.rel) })), [files]);
  const projects = useMemo(() => allSources.filter((s) => s.kind === 'project'), [allSources]);
  const packs = useMemo(() => allSources.filter((s) => s.kind === 'pack' || s.kind === 'budget'), [allSources]);

  // Pre-seed goal from initialFile when launched from a project, pack or note menu.
  const initialGoal = useMemo<GoalChoice>(() => {
    if (!initialFile) return 'template';
    if (initialFile.startsWith('pack:') || initialFile.startsWith('budget:')) return 'packs';
    if (initialFile.startsWith('folder:') || initialFile.startsWith('tag:')) return 'notes';
    if (projects.some((p) => p.value === initialFile || `project:${p.value}` === initialFile)) return 'projects';
    if (isViewPath(initialFile)) return 'views';
    return 'notes';
  }, [initialFile, projects]);

  const [goal, setGoal] = useState<GoalChoice>(initialGoal);
  const [templateId, setTemplateId] = useState<DashTemplateId>('my-day');
  const [pickedFolder, setPickedFolder] = useState<string>(() => (initialFile?.startsWith('folder:') ? initialFile.slice(7) : folders[0] ?? ''));
  const [pickedTag, setPickedTag] = useState<string>(() => (initialFile?.startsWith('tag:') ? initialFile.slice(4) : tags[0] ?? ''));
  const [noteScope, setNoteScope] = useState<'folder' | 'tag'>(() => (initialFile?.startsWith('tag:') ? 'tag' : 'folder'));
  const [pickedProjects, setPickedProjects] = useState<string[]>(() => {
    if (!initialFile) return [];
    const hit = projects.find((p) => p.value === initialFile || `project:${p.value}` === initialFile);
    return hit ? [hit.value] : [];
  });
  const [pickedViews, setPickedViews] = useState<string[]>(() => (initialFile && isViewPath(initialFile) ? [initialFile] : []));
  const [pickedPacks, setPickedPacks] = useState<Source[]>(() => {
    if (!initialFile) return [];
    return packs.filter((p) => `${p.kind}:${p.value}` === initialFile);
  });
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const { snapshot, cache } = useDashSnapshot(pickedViews);

  // Build preview DashboardV2 from the person's choices
  const previewV2 = useMemo<DashboardV2>(() => {
    if (goal === 'template') {
      return buildTemplateDashboard(templateId, { notes, folders, tags });
    }
    if (goal === 'blank') {
      return { version: 1, widgets: [], filters: { ...EMPTY_DASH_FILTERS } };
    }
    if (goal === 'tasks') {
      return {
        version: 1,
        filters: { ...EMPTY_DASH_FILTERS },
        widgets: [
          createDefaultWidget('number', { id: newWidgetId('b'), title: 'Open tasks', x: 0, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'open', measure: 'count' } }),
          createDefaultWidget('number', { id: newWidgetId('b'), title: 'Overdue tasks', x: 4, y: 0, w: 4, h: 2, lowerIsBetter: true, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', measure: 'count' } }),
          createDefaultWidget('progress', { id: newWidgetId('b'), title: 'Completion', x: 8, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'all' } }),
          createDefaultWidget('tasks', { id: newWidgetId('b'), title: 'Task list', x: 0, y: 2, w: 7, h: 6, data: { source: 'tasks', taskStatus: 'open', limit: 15 } }),
          createDefaultWidget('workload', { id: newWidgetId('b'), title: 'People and workload', x: 7, y: 2, w: 5, h: 6, data: { source: 'tasks', taskStatus: 'open' } }),
        ],
      };
    }
    if (goal === 'projects') {
      const filters = pickedProjects.length === 1 ? [{ prop: 'project', op: 'is' as const, value: pickedProjects[0] }] : [];
      const widgets: DashboardWidget[] = [
        createDefaultWidget('number', { id: newWidgetId('b'), title: 'Active projects', x: 0, y: 0, w: 4, h: 2, data: { source: 'projects', measure: 'count' } }),
        createDefaultWidget('number', { id: newWidgetId('b'), title: 'Open actions', x: 4, y: 0, w: 4, h: 2, data: { source: 'tasks', taskStatus: 'open', filters, measure: 'count' } }),
        createDefaultWidget('number', { id: newWidgetId('b'), title: 'Overdue actions', x: 8, y: 0, w: 4, h: 2, lowerIsBetter: true, data: { source: 'tasks', taskStatus: 'open', taskWhen: 'overdue', filters, measure: 'count' } }),
        createDefaultWidget('tasks', { id: newWidgetId('b'), title: 'Next actions', x: 0, y: 2, w: 6, h: 5, data: { source: 'tasks', taskStatus: 'open', filters, limit: 15 } }),
        createDefaultWidget('progress', { id: newWidgetId('b'), title: 'Project progress', x: 6, y: 2, w: 6, h: 5, data: { source: 'tasks', taskStatus: 'all', groupBy: 'project', filters } }),
        createDefaultWidget('timeline', { id: newWidgetId('b'), title: 'Project timeline', x: 0, y: 6, w: 12, h: 4, data: { source: 'projects', dateProp: 'due', groupBy: 'status' } }),
      ];
      return { version: 1, filters: { ...EMPTY_DASH_FILTERS }, widgets };
    }
    if (goal === 'notes') {
      const noteSource =
        noteScope === 'folder' && pickedFolder
          ? { kind: 'folder' as const, value: pickedFolder }
          : noteScope === 'tag' && pickedTag
            ? { kind: 'tag' as const, value: pickedTag }
            : { kind: 'all' as const };
      const label = noteSource.kind === 'folder' ? noteSource.value : noteSource.kind === 'tag' ? `#${noteSource.value}` : 'All notes';
      return {
        version: 1,
        filters: { ...EMPTY_DASH_FILTERS },
        widgets: [
          createDefaultWidget('number', { id: newWidgetId('b'), title: `${label} count`, x: 0, y: 0, w: 4, h: 2, data: { source: 'notes', noteSource, measure: 'count' }, showDelta: true }),
          createDefaultWidget('chart', { id: newWidgetId('b'), title: `${label} by status`, x: 4, y: 0, w: 8, h: 4, chartType: 'bar', data: { source: 'notes', noteSource, groupBy: 'status', measure: 'count' } }),
          createDefaultWidget('recent', { id: newWidgetId('b'), title: 'Recent changes', x: 0, y: 2, w: 4, h: 4, data: { source: 'notes', noteSource, limit: 10 } }),
          createDefaultWidget('table', { id: newWidgetId('b'), title: `${label} table`, x: 0, y: 6, w: 12, h: 4, data: { source: 'notes', noteSource, columns: ['status', 'owner', 'due'], limit: 20 } }),
        ],
      };
    }
    if (goal === 'views') {
      const chosen = pickedViews.length ? pickedViews : savedViews.slice(0, 2).map((v) => v.path);
      const widgets: DashboardWidget[] = [];
      let y = 0;
      for (const vp of chosen) {
        const label = viewName(vp);
        widgets.push(
          createDefaultWidget('table', { id: newWidgetId('b'), title: label, x: 0, y, w: 8, h: 4, data: { source: 'view', viewPath: vp, limit: 15 } }),
          createDefaultWidget('chart', { id: newWidgetId('b'), title: `${label} chart`, x: 8, y, w: 4, h: 4, chartType: 'donut', data: { source: 'view', viewPath: vp, groupBy: 'status', measure: 'count' } }),
        );
        y += 4;
      }
      return { version: 1, filters: { ...EMPTY_DASH_FILTERS }, widgets };
    }
    // Packs fallback preview
    return {
      version: 1,
      filters: { ...EMPTY_DASH_FILTERS },
      widgets: pickedPacks.map((p, i) =>
        createDefaultWidget('buttons', {
          id: newWidgetId('b'),
          title: p.label,
          x: (i % 2) * 6,
          y: Math.floor(i / 2) * 3,
          w: 6,
          h: 3,
          buttons: [{ id: newWidgetId('btn'), label: `Open ${p.label}`, action: 'command', target: `open-pack:${p.value}` }],
        }),
      ),
    };
  }, [goal, templateId, notes, folders, tags, pickedProjects, noteScope, pickedFolder, pickedTag, pickedViews, savedViews, pickedPacks]);

  const suggestedTitle = useMemo(() => {
    if (target) return titleOf(target);
    if (goal === 'template') return DASH_TEMPLATES.find((t) => t.id === templateId)?.name ?? 'Dashboard';
    if (goal === 'tasks') return 'Tasks and workload';
    if (goal === 'projects') return pickedProjects.length === 1 ? `${titleOf(pickedProjects[0])} dashboard` : 'Projects overview';
    if (goal === 'notes') return noteScope === 'folder' && pickedFolder ? `${pickedFolder.split('/').pop()} dashboard` : noteScope === 'tag' && pickedTag ? `${pickedTag} dashboard` : 'Notes dashboard';
    if (goal === 'views') return pickedViews.length === 1 ? `${viewName(pickedViews[0])} dashboard` : 'Saved views dashboard';
    if (goal === 'packs') return pickedPacks[0]?.label ? `${pickedPacks[0].label} dashboard` : 'Packs dashboard';
    return 'New dashboard';
  }, [target, goal, templateId, pickedProjects, noteScope, pickedFolder, pickedTag, pickedViews, pickedPacks]);

  const finalTitle = name.trim() || suggestedTitle;

  function closeStudio() {
    modal.current?.close();
    onClose();
  }

  async function save() {
    if (busy || !root || getState().vault?.path !== root || !getState().canEdit) return;
    setBusy(true);
    try {
      if (target) {
        const before = await docs.readThrough(target);
        if (getState().vault?.path !== root) return;
        const latest = readBoardText(before);
        if (latest.damaged) throw new Error('The dashboard needs recovery before you can add to it.');
        const existingV2 = readDashboardV2(latest.board);
        let nextBoard;
        if (existingV2) {
          let mergedWidgets = existingV2.widgets;
          for (const w of previewV2.widgets) mergedWidgets = addWidgetToGrid(mergedWidgets, w);
          nextBoard = writeDashboardV2(latest.board, { ...existingV2, widgets: mergedWidgets });
        } else {
          // Legacy dashboard append
          const layout = (latest.board.dashboardLayout as DashboardLayout) || 'briefing';
          const legacySources: Source[] = goal === 'packs' && pickedPacks.length
            ? pickedPacks
            : goal === 'projects' && pickedProjects.length
              ? projects.filter((p) => pickedProjects.includes(p.value))
              : goal === 'notes' && noteScope === 'folder' && pickedFolder
                ? [{ kind: 'folder', value: pickedFolder, label: pickedFolder, detail: 'Folder' }]
                : goal === 'notes' && noteScope === 'tag' && pickedTag
                  ? [{ kind: 'tag', value: pickedTag, label: `#${pickedTag}`, detail: 'Tag' }]
                  : [];
          if (legacySources.length) {
            nextBoard = appendDashboard(latest.board, composeDashboard(legacySources, layout), `${crypto.randomUUID()}-`);
          } else {
            nextBoard = writeDashboardV2(latest.board, previewV2);
          }
        }
        const after = JSON.stringify(nextBoard, null, 2);
        const saved = await docs.writeThrough(target, after, 'dashboard-studio');
        if (saved?.ok === false) throw new Error('The dashboard changed while saving. Try again.');
        closeStudio();
        offerDashboardUndo(target, root, before, after, 'Added to dashboard.', 'Removed added items.');
        return;
      }

      // Create new dashboard
      const board = goal === 'packs' && pickedPacks.length
        ? composeDashboard(pickedPacks, 'briefing')
        : createWidgetBoard(previewV2);
      const created = await window.nv.files.create('Dashboards', finalTitle, '.canvas', JSON.stringify(board, null, 2));
      await loadFiles();
      closeStudio();
      if (getState().vault?.path === root) openPath(created, { where: 'tab' });
    } catch (err) {
      setBusy(false);
      showError(err);
    }
  }

  const q = search.trim().toLowerCase();

  return (
    <dialog
      ref={modal}
      className="dash-studio biz-dash-studio"
      aria-labelledby="studio-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) closeStudio();
      }}
      onClick={(e) => {
        if (e.target === modal.current && !busy) closeStudio();
      }}
    >
      <header className="biz-dash-studio-head">
        <div>
          <h2 id="studio-title">{target ? 'Add to dashboard' : 'What do you want to see?'}</h2>
          <p className="biz-dash-studio-sub">Pick a starting point and customise anything on the page afterwards.</p>
        </div>
        <button type="button" className="icon-button" aria-label="Close builder" disabled={busy} onClick={closeStudio}>
          <Icon name="close" size={16} />
        </button>
      </header>

      <div className="biz-dash-studio-body">
        <nav className="biz-dash-studio-goals" aria-label="Dashboard starting points">
          {GOALS.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`biz-dash-goal-btn${goal === g.id ? ' is-active' : ''}`}
              aria-pressed={goal === g.id}
              onClick={() => {
                setGoal(g.id);
                setSearch('');
              }}
            >
              <Icon name={g.icon} size={18} />
              <span>
                <strong>{g.label}</strong>
                <small>{g.words}</small>
              </span>
            </button>
          ))}
        </nav>

        <section className="biz-dash-studio-pick" aria-label="Choose details">
          {goal === 'template' && (
            <div className="biz-dash-studio-tpls">
              {DASH_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={`biz-dash-pick-card${templateId === tpl.id ? ' is-active' : ''}`}
                  aria-pressed={templateId === tpl.id}
                  onClick={() => setTemplateId(tpl.id)}
                >
                  <span>
                    <strong>{tpl.name}</strong>
                    <small>{tpl.description}</small>
                  </span>
                </button>
              ))}
            </div>
          )}

          {goal === 'tasks' && (
            <div className="biz-dash-studio-note">
              <h3>Tasks and team workload</h3>
              <p>Creates live widgets for open tasks, overdue counts, completion progress, a deduplicated task list and people workload.</p>
            </div>
          )}

          {goal === 'projects' && (
            <div className="biz-dash-studio-list">
              <p>Leave all unticked to monitor every project, or pick specific projects to focus on.</p>
              {projects.length === 0 ? (
                <p className="biz-dash-empty">No project files yet. The dashboard will still show your tasks and fill in as soon as you create a project.</p>
              ) : (
                <>
                  <input type="search" className="input" placeholder="Filter projects" value={search} onChange={(e) => setSearch(e.currentTarget.value)} />
                  <ul className="biz-dash-check-list">
                    {projects
                      .filter((p) => !q || p.label.toLowerCase().includes(q))
                      .map((p) => {
                        const checked = pickedProjects.includes(p.value);
                        return (
                          <li key={p.value}>
                            <label>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => setPickedProjects(checked ? pickedProjects.filter((x) => x !== p.value) : [...pickedProjects, p.value])}
                              />
                              <span>{p.label}</span>
                            </label>
                          </li>
                        );
                      })}
                  </ul>
                </>
              )}
            </div>
          )}

          {goal === 'notes' && (
            <div className="biz-dash-studio-list">
              <div className="biz-dash-seg" role="group" aria-label="Group notes by">
                <button type="button" className="chip" aria-pressed={noteScope === 'folder'} onClick={() => setNoteScope('folder')}>
                  By folder
                </button>
                <button type="button" className="chip" aria-pressed={noteScope === 'tag'} onClick={() => setNoteScope('tag')}>
                  By tag
                </button>
              </div>
              {noteScope === 'folder' ? (
                <label className="biz-dash-field">
                  <span>Choose a folder</span>
                  <select className="select" value={pickedFolder} onChange={(e) => setPickedFolder(e.currentTarget.value)}>
                    <option value="">All notes</option>
                    {folders.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="biz-dash-field">
                  <span>Choose a tag</span>
                  <select className="select" value={pickedTag} onChange={(e) => setPickedTag(e.currentTarget.value)}>
                    <option value="">All notes</option>
                    {tags.map((t) => (
                      <option key={t} value={t}>
                        #{t}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {goal === 'views' && (
            <div className="biz-dash-studio-list">
              {savedViews.length === 0 ? (
                <p className="biz-dash-empty">You haven’t created any saved views yet. Create one from Views or start from a template instead.</p>
              ) : (
                <ul className="biz-dash-check-list">
                  {savedViews.map((v) => {
                    const checked = pickedViews.includes(v.path);
                    return (
                      <li key={v.path}>
                        <label>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setPickedViews(checked ? pickedViews.filter((x) => x !== v.path) : [...pickedViews, v.path])}
                          />
                          <span>{v.name}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {goal === 'packs' && (
            <div className="biz-dash-studio-list">
              {packs.length === 0 ? (
                <p className="biz-dash-empty">No packs are switched on yet. Turn packs on in Settings to add them here.</p>
              ) : (
                <ul className="biz-dash-check-list">
                  {packs.map((p) => {
                    const key = `${p.kind}:${p.value}`;
                    const checked = pickedPacks.some((x) => `${x.kind}:${x.value}` === key);
                    return (
                      <li key={key}>
                        <label>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setPickedPacks(checked ? pickedPacks.filter((x) => `${x.kind}:${x.value}` !== key) : [...pickedPacks, p])}
                          />
                          <span>{p.label}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {goal === 'blank' && (
            <div className="biz-dash-studio-note">
              <h3>Blank 12-column dashboard</h3>
              <p>Starts clean with no widgets. Switch on Edit to add numbers, charts, task lists, boards, calendars, timelines and more.</p>
            </div>
          )}
        </section>

        <aside className="biz-dash-studio-side" aria-label="Preview and name">
          {!target && (
            <label className="biz-dash-field">
              <span>Dashboard name</span>
              <input
                type="text"
                className="input"
                placeholder={suggestedTitle}
                value={name}
                onChange={(e) => setName(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void save();
                  }
                }}
              />
            </label>
          )}
          <div className="biz-dash-preview-label">Layout preview ({previewV2.widgets.length} {previewV2.widgets.length === 1 ? 'widget' : 'widgets'})</div>
          <div className="biz-dash-studio-mini">
            <DashMiniPreview v2={previewV2} snapshot={snapshot} cache={cache} />
          </div>
        </aside>
      </div>

      <footer className="biz-dash-studio-foot">
        <button type="button" className="btn" disabled={busy} onClick={closeStudio}>
          Cancel
        </button>
        <button
          type="button"
          className="btn pri"
          disabled={busy || (goal === 'packs' && pickedPacks.length === 0)}
          onClick={() => void save()}
        >
          <Icon name="grid" size={15} /> {target ? 'Add to dashboard' : 'Build dashboard'}
        </button>
      </footer>
    </dialog>
  );
}
