import { useEffect, useMemo, useRef, useState } from 'react';
import { appendDashboard, composeDashboard, dashboardActionChoices, dashboardSections, layouts, metricChoices, type DashboardLayout } from '../../../shared/dashboard';
import { readBoardText } from '../../../shared/project-canvas';
import { dashboardSources, offerDashboardUndo, type Source } from '../state/dashboardBuilder';
import { getState, showError, useApp } from '../state/store';
import { openPath, titleOf } from '../state/actions';
import { docs } from '../state/docs';
import { DashboardMap } from './DashboardMap';
import { DashboardActionOptions } from './DashboardActionDialog';
import { Icon, type IconName } from './Icon';

const sources: Record<Source['kind'], { label: string; icon: IconName }> = {
  project: { label: 'Projects', icon: 'layers' },
  pack: { label: 'Packs', icon: 'grid' },
  budget: { label: 'Budgets', icon: 'wallet' },
  file: { label: 'Files', icon: 'file' },
  folder: { label: 'Folders', icon: 'folder' },
  tag: { label: 'Tags', icon: 'tag' },
};

const compositions: Record<DashboardLayout, { description: string; icon: IconName }> = {
  briefing: { description: 'Lead with one source, then add supporting detail.', icon: 'notes' },
  comparison: { description: 'Put sources beside each other.', icon: 'views' },
  sequence: { description: 'Connect the steps in order.', icon: 'timeline' },
};

export function DashboardStudio({ initialFile, target, onClose }: { initialFile?: string; target?: string; onClose(): void }) {
  const root = useApp((s) => s.vault?.path);
  const [openedRoot] = useState(root);
  useEffect(() => {
    if (root !== openedRoot) onClose();
  }, [root, openedRoot, onClose]);
  const revision = useApp((s) => s.revision);
  const choices = useMemo(() => dashboardSources().filter((source) => source.kind !== 'file' || source.value !== target), [root, revision, target]);
  const [selected, setSelected] = useState<Source[]>(() =>
    // 3.1 (9 Dec 2026): a ready-made dashboard opens with several sources chosen, one per line, in their order.
    (initialFile ?? '').split('\n').flatMap((want) => choices.filter((s) => s.kind + ':' + s.value === want || (s.value === want && (s.kind === 'file' || s.kind === 'project')))),
  );
  const [layout, setLayout] = useState<DashboardLayout>('briefing');
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [sourceKind, setSourceKind] = useState<Source['kind'] | 'all'>('all');
  const [limit, setLimit] = useState(40);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<'dashboard' | 'canvas'>('dashboard');
  const [savedText, setSavedText] = useState(() => target ? docs.text(target) : undefined);
  const [prefix] = useState(() => crypto.randomUUID() + '-');
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => target ? docs.subscribe(target, setSavedText) : undefined, [target]);
  useEffect(() => {
    modal.current?.showModal();
    modal.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
  }, []);
  const availableKinds = new Set(choices.map((source) => source.kind));
  const search = query.trim().toLocaleLowerCase();
  const matches = choices.filter((s) => (sourceKind === 'all' || s.kind === sourceKind) && (s.label + ' ' + s.detail).toLocaleLowerCase().includes(search));
  const selectedKeys = new Set(selected.map((source) => source.kind + ':' + source.value));
  const saved = savedText === undefined ? undefined : readBoardText(savedText);
  const existing = saved && !saved.damaged ? saved.board : undefined;
  const savedLayout = existing?.dashboardLayout;
  const composition = typeof savedLayout === 'string' && Object.hasOwn(layouts, savedLayout) ? savedLayout as DashboardLayout : layout;
  const addition = composeDashboard(selected, composition);
  const board = existing ? appendDashboard(existing, addition, prefix) : addition;
  const existingSections = existing ? dashboardSections(existing) : [];
  const title = target ? titleOf(target) : name.trim() || (selected[0]?.label || 'Workspace') + ' dashboard';
  function filterBy(kind: Source['kind'] | 'all') {
    setSourceKind(kind);
    setLimit(40);
  }
  function closeStudio() {
    modal.current?.close();
    onClose();
  }
  function move(index: number, step: -1 | 1) {
    setSelected((previous) => {
      const nextIndex = index + step;
      if (nextIndex < 0 || nextIndex >= previous.length) return previous;
      const ordered = previous.slice();
      [ordered[index], ordered[nextIndex]] = [ordered[nextIndex], ordered[index]];
      return ordered;
    });
  }
  async function save() {
    if (busy || !selected.length || !root || getState().vault?.path !== root || !getState().canEdit) return;
    setBusy(true);
    try {
      if (target) {
        const before = await docs.readThrough(target);
        if (getState().vault?.path !== root) return;
        const latest = readBoardText(before);
        if (latest.damaged) throw new Error('The dashboard needs recovery before you can add sources.');
        const next = appendDashboard(latest.board, addition, prefix);
        const after = JSON.stringify(next, null, 2);
        const saved = await docs.writeThrough(target, after, 'dashboard-studio');
        if (saved?.ok === false) throw new Error('The dashboard changed while you were saving. Open it again before adding sources.');
        closeStudio();
        offerDashboardUndo(target, root, before, after, 'Dashboard sources added.', 'Dashboard sources removed.');
        return;
      }
      const path = await window.nv.files.create('Dashboards', title, '.canvas', JSON.stringify(board, null, 2));
      closeStudio();
      if (getState().vault?.path === root) openPath(path, { where: 'tab' });
    } catch (error) {
      setBusy(false);
      showError(error);
    }
  }
  return (
    <dialog
      ref={modal}
      className="dash-studio"
      aria-labelledby="studio-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) closeStudio();
      }}
    >
      <header>
        <h2 id="studio-title">{target ? 'Add dashboard sources' : 'Build a dashboard'}</h2>
        <button type="button" className="btn" disabled={busy} onClick={closeStudio}>
          Cancel
        </button>
      </header>
      <div className="dash-workbench">
        <section aria-label="Browse sources">
          <label>
            Sources
            <input
              type="search"
              className="input"
              placeholder="Search projects, packs, notes and tags"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(40);
              }}
            />
          </label>
          <div className="dash-source-filters" role="group" aria-label="Filter sources by type">
            <button type="button" className="chip" aria-pressed={sourceKind === 'all'} onClick={() => filterBy('all')}>All</button>
            {(Object.keys(sources) as Source['kind'][]).filter((kind) => availableKinds.has(kind)).map((kind) => (
              <button key={kind} type="button" className="chip" aria-pressed={sourceKind === kind} onClick={() => filterBy(kind)}>{sources[kind].label}</button>
            ))}
          </div>
          <div className="dash-catalog" aria-label="Matching sources">
            {matches.slice(0, limit).map((s) => {
              const checked = selectedKeys.has(s.kind + ':' + s.value);
              return (
                <label key={s.kind + ':' + s.value} className={checked ? 'is-selected' : undefined}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => setSelected(checked ? selected.filter((t) => s.kind !== t.kind || s.value !== t.value) : [...selected, s])}
                  />
                  <Icon name={sources[s.kind].icon} size={16} />
                  <span>
                    {s.label}
                    <small>{s.detail}</small>
                  </span>
                </label>
              );
            })}
            {!matches.length && <p className="dash-source-empty">No matching sources.</p>}
            {matches.length > limit && (
              <button className="btn" onClick={() => setLimit(limit + 40)}>
                Show more sources
              </button>
            )}
          </div>
        </section>
        <section aria-label="Compose dashboard">
          {!target && <label>
            Dashboard name
            <input className="input" value={name} placeholder={title} onChange={(e) => setName(e.target.value)} />
          </label>}
          {!target && <fieldset className="dash-compositions">
            <legend>Composition</legend>
            {(Object.keys(layouts) as DashboardLayout[]).map((key) => (
              <label key={key} className={layout === key ? 'is-selected' : undefined}>
                <input type="radio" checked={layout === key} name="layout" onChange={() => setLayout(key)} />
                <Icon name={compositions[key].icon} size={16} />
                <span><strong>{layouts[key]}</strong><small>{compositions[key].description}</small></span>
              </label>
            ))}
          </fieldset>}
          <section className="dash-preview" aria-label="Layout preview">
            <div className="dash-preview-switch" role="group" aria-label="Preview mode">
              <button type="button" className="chip" aria-pressed={preview === 'dashboard'} onClick={() => setPreview('dashboard')}><Icon name="views" size={15} /> Dashboard</button>
              <button type="button" className="chip" aria-pressed={preview === 'canvas'} onClick={() => setPreview('canvas')}><Icon name="canvas" size={15} /> Canvas</button>
            </div>
            {preview === 'canvas' ? <DashboardMap board={board} /> : (
              <div className="dash-reader-preview" data-layout={composition}>
                <h3>{title}</h3>
                {existingSections.map(({ id, cards }) => (
                  <section key={id}>
                    <h4>{String(cards[0].dashboardGroupTitle || cards[0].dashboardTitle || cards[0].label || cards[0].file || 'Canvas card')}</h4>
                    <p>{cards.length} {cards.length === 1 ? 'card' : 'cards'}</p>
                  </section>
                ))}
                {selected.length ? selected.map((source, index) => (
                  <section key={source.kind + ':' + source.value}>
                    <h4><Icon name={sources[source.kind].icon} size={16} /> {source.label}</h4>
                    <ul>
                      {addition.nodes.filter((card) => card.dashboardGroup === 'source-' + index).map((card) => (
                        <li key={card.id}>{source.kind === 'project' ? String(card.dashboardTitle) : source.detail}</li>
                      ))}
                    </ul>
                  </section>
                )) : <p>Choose sources to see how they will be arranged.</p>}
              </div>
            )}
          </section>
          {selected.length > 0 && <h3>Selected sources</h3>}
          <ol className="dash-selected" aria-label="Selected sources in order">
            {selected.map((s, i) => (
              <li key={s.kind + ':' + s.value}>
                <Icon name={sources[s.kind].icon} size={16} />
                <div className="dash-selected-detail">
                  {s.label}
                  {s.kind === 'pack' && metricChoices(s.value).length > 0 && (
                    <select
                      aria-label={s.label + ' insight'}
                      value={s.metric || ''}
                      onChange={(e) => setSelected(selected.map((item, index) => (index === i ? { ...item, metric: e.target.value || undefined } : item)))}
                    >
                      <option value="">Pack summary</option>
                      {metricChoices(s.value).map((tool) => (
                        <option key={tool.name} value={tool.name}>
                          {tool.title}
                        </option>
                      ))}
                    </select>
                  )}
                  {s.kind === 'pack' && dashboardActionChoices(s.value).length > 0 && (
                    <details className="dash-source-actions">
                      <summary>{s.actions?.length ? `${s.actions.length} pinned ${s.actions.length === 1 ? 'action' : 'actions'}` : 'Pin actions'}</summary>
                      <DashboardActionOptions pack={s.value} selected={s.actions ?? []}
                        onChange={(actions) => setSelected((current) => current.map((item) => item === s ? { ...item, actions } : item))} />
                    </details>
                  )}
                </div>
                <button type="button" className="icon-button" disabled={!i} aria-label={'Move ' + s.label + ' earlier'} onClick={() => move(i, -1)}>
                  <Icon name="chevronUp" size={14} />
                </button>
                <button type="button" className="icon-button" disabled={i === selected.length - 1} aria-label={'Move ' + s.label + ' later'} onClick={() => move(i, 1)}>
                  <Icon name="chevronDown" size={14} />
                </button>
                <button type="button" className="icon-button" aria-label={'Remove ' + s.label} onClick={() => setSelected(selected.filter((t) => t !== s))}>
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <footer>
        <span aria-live="polite">
          {board.nodes.length} {board.nodes.length === 1 ? 'card' : 'cards'} · {board.edges.length} {board.edges.length === 1 ? 'connection' : 'connections'}
        </span>
        <button className="btn pri" disabled={!selected.length || busy || (!!target && !existing)} onClick={() => void save()}>
          <Icon name="grid" /> {target ? 'Add sources' : 'Build dashboard'}
        </button>
      </footer>
    </dialog>
  );
}
