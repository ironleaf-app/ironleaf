// Full-page Business Setups studio (src/shared/biz-setups.ts): thirteen Australian small-business
// starts with bespoke token-styled SVG artwork, true live visual previews (boards, folders,
// checklists and live dashboard), three shaping questions, progress feedback and a designed
// business home screen with safe one-click Undo.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BIZ_SETUP_CATEGORIES,
  BIZ_SETUPS,
  bizSetupById,
  planBizSetup,
  type BizSetup,
  type BizSetupCategory,
  type BizSetupFile,
  type BizSetupOptions,
  type BizTeamSize,
} from '../../../shared/biz-setups';
import { readDashboardV2, type DashboardWidget } from '../../../shared/dash-widgets';
import { readProps } from '../../../shared/frontmatter';
import { readBoardText } from '../../../shared/project-canvas';
import { cleanStarterFolder } from '../../../shared/starter-templates';
import { readView } from '../../../shared/views';
import { plural } from '../../../shared/words';
import { isEnterKey } from '../lib/enterKey';
import { errorMessage } from '../lib/errors';
import { useEscape } from '../lib/useEscape';
import * as A from '../state/actions';
import { startBizSetup, undoBizSetup, type BizSetupResult } from '../state/bizSetups';
import { todayIso } from '../state/starterTemplates';
import { useApp } from '../state/store';
import { BizSetupArt } from './BizSetupArt';
import { Icon } from './Icon';
import { PageHead } from './PageHead';

type PreviewTab = 'board' | 'structure' | 'checklists' | 'dashboard';

interface PreviewBoardCol {
  name: string;
  cards: { title: string; meta: string[] }[];
}

interface PreviewCheck {
  title: string;
  repeat: string;
  items: string[];
}

interface PreviewTemplate {
  title: string;
  fields: string[];
}

interface PreviewCalendarItem {
  day: string;
  title: string;
  stage: string;
}

interface SetupVisualPreview {
  folders: string[];
  boardTitle: string;
  boardCols: PreviewBoardCol[];
  calendarItems: PreviewCalendarItem[];
  templates: PreviewTemplate[];
  checklists: PreviewCheck[];
  widgets: DashboardWidget[];
  nextSteps: string[];
}

function stripExt(rel: string): string {
  const leaf = rel.split('/').pop() ?? rel;
  return leaf.replace(/\.(view\.json|canvas|md)$/i, '');
}

function shortDayLabel(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mo = months[Math.max(0, Math.min(11, Number(m[2]) - 1))];
  return `${Number(m[3])} ${mo}`;
}

/** Extracts true miniature preview data directly from the setup's planned files. */
function buildVisualPreview(setup: BizSetup, folder: string, options: BizSetupOptions): SetupVisualPreview {
  const today = todayIso();
  const sample = planBizSetup(setup.id, folder, today, [], true, options);
  const files = sample.files;

  // Top-level folders the setup creates (ignoring Examples and Setup manifest)
  const folders: string[] = [];
  const addFolder = (name: string) => {
    if (name && name !== 'Examples' && !folders.includes(name)) folders.push(name);
  };
  for (const f of files) {
    if (!f.path.endsWith('.view.json') || f.path.includes('/Examples/')) continue;
    const { def } = readView(f.text);
    if (def.source.kind === 'folder' && def.source.value?.startsWith(`${sample.folder}/`)) {
      addFolder(def.source.value.slice(sample.folder.length + 1).split('/')[0]);
    }
  }
  for (const f of files) {
    if (f.path.endsWith('Setup manifest.md') || f.path.includes('/Examples/')) continue;
    const rel = f.path.startsWith(`${sample.folder}/`) ? f.path.slice(sample.folder.length + 1) : f.path;
    if (rel.includes('/')) addFolder(rel.split('/')[0]);
  }

  // Parse example notes by path for live miniature board & calendar previews
  const exNotes = files
    .filter((f) => f.path.startsWith(`${sample.folder}/Examples/`) && f.path.endsWith('.md'))
    .map((f) => ({ path: f.path, title: stripExt(f.path), props: readProps(f.text) }));

  // Find primary board view (from Examples views so it matches example paths)
  const boardFile =
    files.find((f) => f.path.includes('/Examples/Views/') && f.path.endsWith('.view.json') && readView(f.text).def.layout === 'board') ??
    files.find((f) => f.path.endsWith('.view.json') && readView(f.text).def.layout === 'board');

  let boardTitle = 'Board';
  const boardCols: PreviewBoardCol[] = [];
  if (boardFile) {
    boardTitle = stripExt(boardFile.path);
    const { def } = readView(boardFile.text);
    const srcFolder = def.source.kind === 'folder' ? def.source.value : '';
    const matching = exNotes.filter((n) => n.path.startsWith(`${srcFolder}/`));
    const cols = def.groupOrder.length ? def.groupOrder : ['To do', 'Doing', 'Done'];
    for (const col of cols) {
      const cards = matching
        .filter((n) => String(n.props[def.groupBy ?? ''] ?? '') === col)
        .map((n) => {
          const meta: string[] = [];
          for (const p of def.cardProps.slice(0, 2)) {
            const raw = n.props[p];
            if (raw === undefined || raw === null || raw === '') continue;
            const clean = String(raw).replace(/\[\[|\]\]/g, '');
            meta.push(/^\d{4}-\d{2}-\d{2}/.test(clean) ? shortDayLabel(clean) : clean);
          }
          return { title: n.title, meta };
        });
      boardCols.push({ name: col, cards });
    }
  } else {
    // Fallback for setups whose primary views are tables (e.g. General team)
    const tableFile = files.find((f) => f.path.includes('/Examples/Views/') && f.path.endsWith('.view.json'));
    if (tableFile) {
      boardTitle = stripExt(tableFile.path);
      const { def } = readView(tableFile.text);
      const srcFolder = def.source.kind === 'folder' ? def.source.value : '';
      const matching = exNotes.filter((n) => n.path.startsWith(`${srcFolder}/`));
      boardCols.push({
        name: 'Records',
        cards: matching.slice(0, 4).map((n) => ({
          title: n.title,
          meta: def.columns
            .slice(0, 2)
            .map((c) => String(n.props[c] ?? '').replace(/\[\[|\]\]/g, ''))
            .filter(Boolean),
        })),
      });
    }
  }

  // Calendar items
  const calFile = files.find((f) => f.path.includes('/Examples/Views/') && f.path.endsWith('.view.json') && readView(f.text).def.layout === 'calendar');
  const calendarItems: PreviewCalendarItem[] = [];
  if (calFile) {
    const { def } = readView(calFile.text);
    const srcFolder = def.source.kind === 'folder' ? def.source.value : '';
    const dateKey = def.dateProp ?? 'due';
    const matching = exNotes
      .filter((n) => n.path.startsWith(`${srcFolder}/`) && /^\d{4}-\d{2}-\d{2}/.test(String(n.props[dateKey] ?? '')))
      .sort((a, b) => String(a.props[dateKey]).localeCompare(String(b.props[dateKey])));
    for (const n of matching.slice(0, 4)) {
      calendarItems.push({
        day: shortDayLabel(String(n.props[dateKey])),
        title: n.title,
        stage: String(n.props.stage ?? n.props.status ?? ''),
      });
    }
  }

  // Templates
  const templates: PreviewTemplate[] = files
    .filter((f) => f.path.startsWith(`${sample.folder}/Templates/`) && f.path.endsWith('.md'))
    .map((f) => {
      const props = readProps(f.text);
      return {
        title: stripExt(f.path),
        fields: Object.keys(props).filter((k) => k !== 'type'),
      };
    });

  // Checklists
  const checklists: PreviewCheck[] = files
    .filter((f) => f.path.endsWith('.md') && /checklist/i.test(f.path) && !f.path.includes('/Examples/'))
    .map((f) => {
      const props = readProps(f.text);
      const items = f.text
        .split('\n')
        .filter((l) => /^- \[[ x]\]\s+/.test(l))
        .map((l) => l.replace(/^- \[[ x]\]\s+/, '').trim());
      return {
        title: stripExt(f.path),
        repeat: typeof props.repeat === 'string' ? props.repeat : 'Checklist',
        items: items.slice(0, 5),
      };
    });

  // Dashboard widgets
  const dashFile = files.find((f) => f.path.endsWith('.canvas') && !f.path.includes('/Examples/'));
  let widgets: DashboardWidget[] = [];
  if (dashFile) {
    const parsed = readBoardText(dashFile.text);
    const v2 = readDashboardV2(parsed.board);
    if (v2) widgets = v2.widgets;
  }

  // Next steps from Start here
  const startFile = files.find((f) => f.path === `${sample.folder}/Start here.md`);
  const nextSteps = startFile
    ? startFile.text
        .split('\n')
        .filter((l) => /^- \[[ x]\]\s+/.test(l))
        .map((l) => l.replace(/^- \[[ x]\]\s+/, '').trim())
    : [];

  return { folders, boardTitle, boardCols, calendarItems, templates, checklists, widgets, nextSteps };
}

function widgetMiniKind(w: DashboardWidget): 'number' | 'chart' | 'board' | 'list' | 'actions' {
  if (w.kind === 'number') return 'number';
  if (w.kind === 'chart') return 'chart';
  if (w.kind === 'board') return 'board';
  if (w.kind === 'buttons') return 'actions';
  return 'list';
}

function setupFilesSummary(files: BizSetupFile[]): { views: number; templates: number; checklists: number; dashboards: number } {
  let views = 0;
  let templates = 0;
  let checklists = 0;
  let dashboards = 0;
  for (const f of files) {
    if (f.path.includes('/Examples/') || f.path.endsWith('Setup manifest.md')) continue;
    if (f.path.endsWith('.view.json')) views++;
    else if (f.path.includes('/Templates/')) templates++;
    else if (f.path.endsWith('.canvas')) dashboards++;
    else if (/checklist/i.test(f.path)) checklists++;
  }
  return { views, templates, checklists, dashboards };
}

const TEAM_SIZES: { id: BizTeamSize; label: string }[] = [
  { id: 'solo', label: 'Just me' },
  { id: 'small', label: '2 to 10 people' },
  { id: 'growing', label: '10 or more' },
];

export function BizSetupPicker({ setup, onClose }: { setup?: string; onClose(): void }) {
  const first = bizSetupById(setup ?? '') ?? BIZ_SETUPS[0];
  const [picked, setPicked] = useState(first.id);
  const [category, setCategory] = useState<'All' | BizSetupCategory>('All');
  const [query, setQuery] = useState('');
  const [previewTab, setPreviewTab] = useState<PreviewTab>('board');

  // Three short shaping questions
  const [businessName, setBusinessName] = useState('');
  const [folder, setFolder] = useState(first.folder);
  const [folderEdited, setFolderEdited] = useState(false);
  const [teamSize, setTeamSize] = useState<BizTeamSize>('small');
  const [partBoards, setPartBoards] = useState(true);
  const [partTemplates, setPartTemplates] = useState(true);
  const [partChecklists, setPartChecklists] = useState(true);
  const [partDashboard, setPartDashboard] = useState(true);
  const [examples, setExamples] = useState(false);

  // Run state: browsing -> running -> done (designed business home)
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<BizSetupResult | null>(null);
  const [undoing, setUndoing] = useState(false);

  const current = bizSetupById(picked) ?? first;
  const notes = useApp((s) => s.notes);
  const files = useApp((s) => s.files);
  const gridRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    if (!busy && !undoing) onClose();
  }, [busy, undoing, onClose]);
  useEscape(close);

  const selectSetup = (next: BizSetup) => {
    setPicked(next.id);
    setErrorMsg(null);
    if (!folderEdited && !businessName.trim()) {
      setFolder(next.folder);
    }
  };

  const handleBusinessNameChange = (val: string) => {
    setBusinessName(val);
    setErrorMsg(null);
    if (!folderEdited) {
      const cleaned = cleanStarterFolder(val, current.folder);
      setFolder(cleaned);
    }
  };

  const filteredSetups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BIZ_SETUPS.filter((s) => {
      if (category !== 'All' && s.category !== category) return false;
      if (!q) return true;
      return `${s.name} ${s.category} ${s.words} ${s.highlights.join(' ')}`.toLowerCase().includes(q);
    });
  }, [category, query]);

  const setupOptions = useMemo<BizSetupOptions>(
    () => ({
      businessName: businessName.trim() || undefined,
      teamSize,
      parts: {
        boards: partBoards,
        templates: partTemplates,
        checklists: partChecklists,
        dashboard: partDashboard,
      },
    }),
    [businessName, teamSize, partBoards, partTemplates, partChecklists, partDashboard],
  );

  const existing = useMemo(() => [...notes.map((n) => n.path), ...files.map((f) => f.rel)], [notes, files]);

  const plan = useMemo(() => {
    try {
      return planBizSetup(picked, folder.trim() || current.folder, todayIso(), existing, examples, setupOptions);
    } catch {
      return null;
    }
  }, [picked, folder, current.folder, existing, examples, setupOptions]);

  const preview = useMemo(
    () => buildVisualPreview(current, folder.trim() || current.folder, setupOptions),
    [current, folder, setupOptions],
  );

  const summary = useMemo(() => (plan ? setupFilesSummary(plan.files) : null), [plan]);

  useEffect(() => {
    gridRef.current?.querySelector<HTMLButtonElement>('.bz-card.is-picked')?.focus();
  }, []);

  const moveFocus = (index: number) => {
    if (!filteredSetups.length) return;
    const next = filteredSetups[(index + filteredSetups.length) % filteredSetups.length];
    selectSetup(next);
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLButtonElement>(`[data-setup="${next.id}"]`)?.focus());
  };

  const runSetup = async () => {
    const targetFolder = folder.trim();
    if (!targetFolder) {
      setErrorMsg('Give your setup a folder name first.');
      return;
    }
    if (plan && plan.files.length === 0) {
      setErrorMsg(`Everything from ${current.name} is already in “${plan.folder}”. Pick another folder name to create a fresh copy.`);
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setProgress({ done: 0, total: plan?.files.length ?? 1, label: 'Preparing folders…' });
    try {
      const res = await startBizSetup(picked, targetFolder, examples, {
        options: setupOptions,
        openImmediately: false,
        onProgress: (done, total, label) => setProgress({ done, total, label }),
      });
      setBusy(false);
      setProgress(null);
      if (res) setResult(res);
    } catch (err) {
      setBusy(false);
      setProgress(null);
      setErrorMsg(errorMessage(err) || 'Could not finish creating the setup files. Check folder permissions and try again.');
    }
  };

  const openCreated = (target?: string) => {
    if (!target) return;
    A.openPath(target, { where: 'tab' });
    onClose();
  };

  const handleUndo = async () => {
    if (!result || undoing) return;
    setUndoing(true);
    const ok = await undoBizSetup(result.made);
    setUndoing(false);
    if (ok) {
      setResult(null);
    }
  };

  const canBuild = !busy && !!folder.trim() && (plan?.files.length ?? 0) > 0;
  const activeIndex = filteredSetups.findIndex((s) => s.id === picked);

  return (
    <div className="bz-page" role="dialog" aria-modal="true" aria-labelledby="bz-page-title">
      <div className="bz-page-inner">
        <PageHead
          icon="briefcase"
          title={<span id="bz-page-title">{result ? result.businessName : 'Set up for a business'}</span>}
          count={result ? undefined : BIZ_SETUPS.length}
          lead={
            result
              ? `Ready in “${result.folder}”. Nothing you already had was changed.`
              : 'Pick your kind of work to preview and build the folders, boards, templates, checklists and live dashboard for it. Nothing you already have is changed.'
          }
          actions={
            <button type="button" className="btn" disabled={busy || undoing} onClick={close}>
              <Icon name="close" size={14} />
              <span>{result ? 'Done' : 'Close'}</span>
            </button>
          }
        />

        {/* Phase 2: Progress view */}
        {busy && progress && (
          <section className="bz-progress-stage" aria-live="polite" aria-busy="true">
            <div className="bz-progress-card">
              <div className="bz-progress-art">
                <BizSetupArt id={current.id} />
              </div>
              <h2>Setting up {businessName.trim() || current.name}…</h2>
              <p className="bz-progress-step">Creating {progress.label}</p>
              <div className="bz-progress-track" role="progressbar" aria-valuenow={progress.done} aria-valuemin={0} aria-valuemax={Math.max(1, progress.total)}>
                <div
                  className="bz-progress-fill"
                  style={{ width: `${Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%` }}
                />
              </div>
              <p className="bz-progress-meta">
                {progress.done} of {progress.total} ready. Nothing already in your vault is overwritten.
              </p>
            </div>
          </section>
        )}

        {/* Phase 3: Designed Business Home finish screen */}
        {!busy && result && (
          <section className="bz-home-stage">
            <div className="bz-home-hero">
              <div className="bz-home-hero-copy">
                <span className="bz-home-pill">{result.setupName}</span>
                <h2>{result.businessName} is ready</h2>
                <p>
                  Created {plural(result.made.length, 'item', 'items')} in “{result.folder}”
                  {result.skipped.length > 0 ? ` and left ${plural(result.skipped.length, 'existing item', 'existing items')} untouched` : ''}.
                </p>
                <div className="bz-home-hero-actions">
                  {result.boardPath && (
                    <button type="button" className="btn bz-hero-pri" onClick={() => openCreated(result.boardPath)}>
                      <Icon name="views" size={15} />
                      <span>Open main board</span>
                    </button>
                  )}
                  {result.dashboardPath && (
                    <button type="button" className="btn bz-hero-ghost" onClick={() => openCreated(result.dashboardPath)}>
                      <Icon name="grid" size={15} />
                      <span>Open live dashboard</span>
                    </button>
                  )}
                  {result.startHerePath && (
                    <button type="button" className="btn bz-hero-ghost" onClick={() => openCreated(result.startHerePath)}>
                      <Icon name="file" size={15} />
                      <span>Read Start here</span>
                    </button>
                  )}
                </div>
              </div>
              <div className="bz-home-hero-art">
                <BizSetupArt id={result.id} />
              </div>
            </div>

            <div className="bz-home-grid">
              <div className="bz-home-panel">
                <h3>Jump straight in</h3>
                <div className="bz-home-doors">
                  {result.boardPath && (
                    <button type="button" className="bz-door-card" onClick={() => openCreated(result.boardPath)}>
                      <span className="bz-door-icon"><Icon name="views" size={18} /></span>
                      <span className="bz-door-words">
                        <strong>{stripExt(result.boardPath)}</strong>
                        <span>Move jobs and records across stages</span>
                      </span>
                    </button>
                  )}
                  {result.calendarPath && (
                    <button type="button" className="bz-door-card" onClick={() => openCreated(result.calendarPath)}>
                      <span className="bz-door-icon"><Icon name="calendar" size={18} /></span>
                      <span className="bz-door-words">
                        <strong>{stripExt(result.calendarPath)}</strong>
                        <span>Every due date and deadline on one sheet</span>
                      </span>
                    </button>
                  )}
                  {result.dashboardPath && (
                    <button type="button" className="bz-door-card" onClick={() => openCreated(result.dashboardPath)}>
                      <span className="bz-door-icon"><Icon name="grid" size={18} /></span>
                      <span className="bz-door-words">
                        <strong>{stripExt(result.dashboardPath)}</strong>
                        <span>Live totals, stage chart and upcoming dates</span>
                      </span>
                    </button>
                  )}
                  {result.startHerePath && (
                    <button type="button" className="bz-door-card" onClick={() => openCreated(result.startHerePath)}>
                      <span className="bz-door-icon"><Icon name="book" size={18} /></span>
                      <span className="bz-door-words">
                        <strong>Start here</strong>
                        <span>Your business home guide and checklists</span>
                      </span>
                    </button>
                  )}
                </div>
              </div>

              <div className="bz-home-panel">
                <h3>Suggested next steps</h3>
                <ol className="bz-home-steps">
                  {(preview.nextSteps.length ? preview.nextSteps : [
                    'Open the main board and add your first real record.',
                    'Check the repeating checklists and adjust dates for your team.',
                    'Pin your live dashboard so it stays one click away.',
                  ]).map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="bz-home-summary">
              <div className="bz-home-stat">
                <span className="bz-home-stat-n">{preview.folders.length}</span>
                <span className="bz-home-stat-label">Structured folders in “{result.folder}”</span>
              </div>
              <div className="bz-home-stat">
                <span className="bz-home-stat-n">{preview.templates.length}</span>
                <span className="bz-home-stat-label">Reusable note templates ready</span>
              </div>
              <div className="bz-home-stat">
                <span className="bz-home-stat-n">{preview.checklists.length}</span>
                <span className="bz-home-stat-label">Repeating checklists included</span>
              </div>
              <div className="bz-home-stat">
                <span className="bz-home-stat-n">{result.dashboardPath ? 'Live' : 'Optional'}</span>
                <span className="bz-home-stat-label">Dashboard connected to your folders</span>
              </div>
            </div>

            <div className="bz-undo-bar">
              <div>
                <strong>Need to roll this back?</strong>
                <span> Undo moves only the {plural(result.made.length, 'file', 'files')} created just now to the Bin. Anything else in your vault stays untouched.</span>
              </div>
              <button type="button" className="btn" disabled={undoing || result.made.length === 0} onClick={() => void handleUndo()}>
                <Icon name="undo" size={14} />
                <span>{undoing ? 'Undoing…' : 'Undo setup'}</span>
              </button>
            </div>
          </section>
        )}

        {/* Phase 1: Full-page Browse + True Visual Preview + Customise Studio */}
        {!busy && !result && (
          <div className="bz-layout">
            {/* Left / main catalogue of 13 Australian business setups */}
            <section className="bz-catalogue" aria-label="Choose your kind of business">
              <div className="bz-filter-bar">
                <div className="bz-cat-pills" role="tablist" aria-label="Business categories">
                  {(['All', ...BIZ_SETUP_CATEGORIES] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={category === cat}
                      className={`bz-cat-pill${category === cat ? ' is-active' : ''}`}
                      onClick={() => setCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="bz-search">
                  <Icon name="search" size={14} />
                  <input
                    type="search"
                    value={query}
                    placeholder="Find your trade or work"
                    aria-label="Find your trade or work"
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
              </div>

              {filteredSetups.length === 0 ? (
                <div className="bz-empty-filter">
                  <p>No business setup matches “{query.trim()}”.</p>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      setQuery('');
                      setCategory('All');
                    }}
                  >
                    Show all setups
                  </button>
                </div>
              ) : (
                <div
                  className="bz-grid"
                  ref={gridRef}
                  role="radiogroup"
                  aria-label="Business setups"
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      moveFocus(activeIndex + 1);
                    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      moveFocus(activeIndex - 1);
                    } else if (e.key === 'Home') {
                      e.preventDefault();
                      moveFocus(0);
                    } else if (e.key === 'End') {
                      e.preventDefault();
                      moveFocus(filteredSetups.length - 1);
                    }
                  }}
                >
                  {filteredSetups.map((t) => {
                    const isPicked = picked === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        data-setup={t.id}
                        aria-checked={isPicked}
                        className={`bz-card${isPicked ? ' is-picked' : ''}`}
                        onClick={() => selectSetup(t)}
                      >
                        <div className="bz-card-art">
                          <BizSetupArt id={t.id} />
                          {isPicked && (
                            <span className="bz-card-badge" aria-hidden="true">
                              <Icon name="check" size={12} />
                            </span>
                          )}
                        </div>
                        <div className="bz-card-body">
                          <span className="bz-card-title">{t.name}</span>
                          <span className="bz-card-words">{t.words}</span>
                          <div className="bz-card-tags">
                            {t.highlights.slice(0, 3).map((h) => (
                              <span key={h} className="bz-tag">{h}</span>
                            ))}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right workbench: True visual preview + 3 shaping questions + pinned Set up footer */}
            <aside className="bz-workbench" aria-label="Preview and customise">
              <div className="bz-workbench-scroll">
                <div className="bz-wb-head">
                  <div>
                    <h2>{current.name}</h2>
                    <p className="bz-wb-sub">{current.words}</p>
                  </div>
                </div>

              {/* True Visual Preview */}
              <div className="bz-preview-box">
                <div className="bz-preview-head">
                  <span className="bz-preview-title">What you get</span>
                  <div className="bz-preview-tabs" role="tablist" aria-label="Preview parts">
                    {(
                      [
                        ['board', 'Board & calendar'],
                        ['structure', 'Folders & templates'],
                        ['checklists', 'Checklists'],
                        ['dashboard', 'Dashboard'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={previewTab === id}
                        className={`bz-ptab${previewTab === id ? ' is-active' : ''}`}
                        onClick={() => setPreviewTab(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bz-preview-stage">
                  {previewTab === 'board' && (
                    <div className="bz-pv-board-wrap">
                      {!partBoards ? (
                        <p className="bz-pv-off">Boards and calendar are turned off below. Turn them on to include them.</p>
                      ) : (
                        <>
                          <div className="bz-pv-caption">{preview.boardTitle}</div>
                          <div className="bz-mini-board">
                            {preview.boardCols.slice(0, 4).map((col) => (
                              <div key={col.name} className="bz-mini-col">
                                <div className="bz-mini-col-head">
                                  <span>{col.name}</span>
                                  <span className="bz-mini-col-n">{col.cards.length}</span>
                                </div>
                                <div className="bz-mini-col-cards">
                                  {col.cards.slice(0, 2).map((card) => (
                                    <div key={card.title} className="bz-mini-card">
                                      <span className="bz-mini-card-title">{card.title}</span>
                                      {card.meta.length > 0 && (
                                        <span className="bz-mini-card-meta">{card.meta.join(' · ')}</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                          {preview.calendarItems.length > 0 && (
                            <div className="bz-mini-cal">
                              <span className="bz-pv-caption">Upcoming on the calendar</span>
                              <div className="bz-mini-cal-row">
                                {preview.calendarItems.slice(0, 3).map((item) => (
                                  <div key={`${item.day}-${item.title}`} className="bz-mini-cal-chip">
                                    <span className="bz-mini-cal-day">{item.day}</span>
                                    <span className="bz-mini-cal-name">{item.title}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {previewTab === 'structure' && (
                    <div className="bz-pv-struct">
                      <div className="bz-pv-tree">
                        <span className="bz-pv-caption">Folders</span>
                        <div className="bz-tree-root">
                          <Icon name="folder" size={14} />
                          <strong>{folder.trim() || current.folder}</strong>
                        </div>
                        <ul className="bz-tree-list">
                          {preview.folders.map((dir) => (
                            <li key={dir}>
                              <Icon name="folder" size={13} />
                              <span>{dir}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="bz-pv-templates">
                        <span className="bz-pv-caption">Templates</span>
                        {!partTemplates ? (
                          <p className="bz-pv-off">Note templates are turned off below.</p>
                        ) : (
                          <div className="bz-tpl-mini-list">
                            {preview.templates.map((tpl) => (
                              <div key={tpl.title} className="bz-tpl-mini">
                                <strong>{tpl.title}</strong>
                                <div className="bz-tpl-mini-fields">
                                  {tpl.fields.slice(0, 5).map((fld) => (
                                    <span key={fld} className="bz-field-chip">{fld}</span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {previewTab === 'checklists' && (
                    <div className="bz-pv-checks">
                      {!partChecklists ? (
                        <p className="bz-pv-off">Checklists are turned off below.</p>
                      ) : (
                        preview.checklists.slice(0, 2).map((chk) => (
                          <div key={chk.title} className="bz-mini-check">
                            <div className="bz-mini-check-head">
                              <strong>{chk.title}</strong>
                              <span className="bz-tag">{chk.repeat}</span>
                            </div>
                            <ul>
                              {chk.items.slice(0, 4).map((item) => (
                                <li key={item}>
                                  <span className="bz-mini-box" aria-hidden="true" />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {previewTab === 'dashboard' && (
                    <div className="bz-pv-dash">
                      {!partDashboard ? (
                        <p className="bz-pv-off">The live dashboard is turned off below.</p>
                      ) : (
                        <>
                          <span className="bz-pv-caption">Live dashboard widgets filled from your notes</span>
                          <div className="bz-mini-dash">
                            {preview.widgets.slice(0, 6).map((w) => {
                              const kind = widgetMiniKind(w);
                              return (
                                <div key={w.id} className={`bz-mini-widget is-${kind}`}>
                                  <span className="bz-mini-widget-title">{w.title}</span>
                                  {kind === 'number' && <span className="bz-mini-widget-num">Live</span>}
                                  {kind === 'chart' && (
                                    <div className="bz-mini-bars" aria-hidden="true">
                                      <span style={{ height: '42%' }} />
                                      <span style={{ height: '78%' }} />
                                      <span style={{ height: '58%' }} />
                                      <span style={{ height: '92%' }} />
                                    </div>
                                  )}
                                  {kind === 'list' && (
                                    <div className="bz-mini-lines" aria-hidden="true">
                                      <span />
                                      <span />
                                      <span />
                                    </div>
                                  )}
                                  {kind === 'board' && (
                                    <div className="bz-mini-lanes" aria-hidden="true">
                                      <span />
                                      <span />
                                      <span />
                                    </div>
                                  )}
                                  {kind === 'actions' && (
                                    <div className="bz-mini-act-pills" aria-hidden="true">
                                      <span />
                                      <span />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Three short shaping questions */}
              <div className="bz-questions">
                <div className="bz-q-row">
                  <label className="bz-field">
                    <span>Business name</span>
                    <input
                      type="text"
                      value={businessName}
                      placeholder={`e.g. ${current.name}`}
                      aria-label="Business name"
                      onChange={(e) => handleBusinessNameChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (isEnterKey(e) && canBuild) {
                          e.preventDefault();
                          void runSetup();
                        }
                      }}
                    />
                  </label>
                  <label className="bz-field">
                    <span>Folder</span>
                    <input
                      type="text"
                      value={folder}
                      placeholder={current.folder}
                      aria-label="Folder name"
                      spellCheck={false}
                      onChange={(e) => {
                        setFolderEdited(true);
                        setFolder(e.target.value);
                        setErrorMsg(null);
                      }}
                      onKeyDown={(e) => {
                        if (isEnterKey(e) && canBuild) {
                          e.preventDefault();
                          void runSetup();
                        }
                      }}
                    />
                  </label>
                </div>

                <div className="bz-q-block">
                  <span className="bz-q-label">How many people</span>
                  <div className="bz-seg" role="radiogroup" aria-label="Team size">
                    {TEAM_SIZES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={teamSize === s.id}
                        className={`bz-seg-btn${teamSize === s.id ? ' is-active' : ''}`}
                        onClick={() => setTeamSize(s.id)}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bz-q-block">
                  <span className="bz-q-label">Parts to include</span>
                  <div className="bz-part-grid">
                    <label className="bz-part-chip">
                      <input type="checkbox" checked={partBoards} onChange={(e) => setPartBoards(e.target.checked)} />
                      <span>Boards and calendar</span>
                    </label>
                    <label className="bz-part-chip">
                      <input type="checkbox" checked={partTemplates} onChange={(e) => setPartTemplates(e.target.checked)} />
                      <span>Note templates</span>
                    </label>
                    <label className="bz-part-chip">
                      <input type="checkbox" checked={partChecklists} onChange={(e) => setPartChecklists(e.target.checked)} />
                      <span>Checklists</span>
                    </label>
                    <label className="bz-part-chip">
                      <input type="checkbox" checked={partDashboard} onChange={(e) => setPartDashboard(e.target.checked)} />
                      <span>Live dashboard</span>
                    </label>
                  </div>
                </div>

                <label className="bz-examples">
                  <input type="checkbox" checked={examples} onChange={(e) => setExamples(e.target.checked)} disabled={busy} />
                  <span>Add examples so I can see how it works</span>
                </label>
              </div>

              {plan && plan.skipped.length > 0 && (
                <p className="bz-notice" role="status">
                  {plan.files.length === 0
                    ? `Everything in this setup already exists in “${plan.folder}”. Choose another folder name to create a fresh copy.`
                    : `Existing notes in “${plan.folder}” are left untouched; only the missing parts are added.`}
                </p>
              )}

              {errorMsg && (
                <div className="bz-error" role="alert">
                  <Icon name="warning" size={15} />
                  <span>{errorMsg}</span>
                </div>
              )}
              </div>

              <div className="bz-submit-row">
                {summary && (
                  <span className="bz-summary-line">
                    {[
                      summary.views ? plural(summary.views, 'view', 'views') : '',
                      summary.templates ? plural(summary.templates, 'template', 'templates') : '',
                      summary.checklists ? plural(summary.checklists, 'checklist', 'checklists') : '',
                      summary.dashboards ? '1 dashboard' : '',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                )}
                <button type="button" className="btn pri bz-start-btn" disabled={!canBuild} onClick={() => void runSetup()}>
                  {busy ? 'Making…' : 'Set up'}
                </button>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
