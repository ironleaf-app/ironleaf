import { useEffect, useMemo, useRef, useState } from 'react';
import { composeDashboard, layouts, metricChoices, type DashboardLayout } from '../../../shared/dashboard';
import { dashboardSources, type Source } from '../state/dashboardBuilder';
import { getState, showError, useApp } from '../state/store';
import { openPath } from '../state/actions';
import { DashboardMap } from './DashboardMap';
import { Icon } from './Icon';

export function DashboardStudio({ initialFile, onClose }: { initialFile?: string; onClose(): void }) {
  const root = useApp((s) => s.vault?.path);
  const [openedRoot] = useState(root);
  useEffect(() => {
    if (root !== openedRoot) onClose();
  }, [root, openedRoot, onClose]);
  const revision = useApp((s) => s.revision);
  const choices = useMemo(dashboardSources, [root, revision]);
  const [selected, setSelected] = useState<Source[]>(() =>
    choices.filter((s) => s.kind + ':' + s.value === initialFile || (s.value === initialFile && (s.kind === 'file' || s.kind === 'project'))),
  );
  const [layout, setLayout] = useState<DashboardLayout>('briefing');
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(40);
  const [busy, setBusy] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    modal.current?.showModal();
    modal.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
  }, []);
  const matches = choices.filter((s) => (s.label + ' ' + s.detail).toLowerCase().includes(query.toLowerCase()));
  const board = composeDashboard(selected, layout);
  const title = name.trim() || (selected[0]?.label || 'Workspace') + ' dashboard';
  async function save() {
    if (busy || !selected.length || !root || getState().vault?.path !== root || !getState().canEdit) return;
    setBusy(true);
    try {
      const path = await window.nv.files.create('Dashboards', title, '.canvas', JSON.stringify(board, null, 2));
      onClose();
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
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id="studio-title">Build a dashboard</h2>
        <button className="btn" disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </header>
      <div className="dash-workbench">
        <section>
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
          <div className="dash-catalog">
            {matches.slice(0, limit).map((s) => {
              const checked = selected.includes(s) || selected.some((t) => s.kind === t.kind && s.value === t.value);
              return (
                <label key={s.kind + ':' + s.value}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => setSelected(checked ? selected.filter((t) => s.kind !== t.kind || s.value !== t.value) : [...selected, s])}
                  />
                  <span>
                    {s.label}
                    <small>{s.detail}</small>
                  </span>
                </label>
              );
            })}
            {!matches.length && <p>No matching sources.</p>}
            {matches.length > limit && (
              <button className="btn" onClick={() => setLimit(limit + 40)}>
                Show more sources
              </button>
            )}
          </div>
        </section>
        <section>
          <label>
            Dashboard name
            <input className="input" value={name} placeholder={title} onChange={(e) => setName(e.target.value)} />
          </label>
          <fieldset>
            <legend>Composition</legend>
            {(Object.keys(layouts) as DashboardLayout[]).map((key) => (
              <label key={key}>
                <input type="radio" checked={layout === key} name="layout" onChange={() => setLayout(key)} />
                {layouts[key]}
              </label>
            ))}
          </fieldset>
          <p>
            {layout === 'briefing'
              ? 'Lead with the first source and read the supporting detail below.'
              : layout === 'comparison'
                ? 'Line sources up side by side to compare them.'
                : 'Connect sources in order, from the first step to the last.'}
          </p>
          <DashboardMap board={board} />
          <ol className="dash-selected">
            {selected.map((s, i) => (
              <li key={s.kind + ':' + s.value}>
                <span>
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
                </span>
                <button
                  className="btn"
                  disabled={!i}
                  aria-label={'Move ' + s.label + ' earlier'}
                  onClick={() => {
                    const next = selected.slice();
                    [next[i - 1], next[i]] = [s, next[i - 1]];
                    setSelected(next);
                  }}
                >
                  ↑
                </button>
                <button className="btn" aria-label={'Remove ' + s.label} onClick={() => setSelected(selected.filter((t) => t !== s))}>
                  ×
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <footer>
        <span>
          {board.nodes.length} cards · {board.edges.length} connections
        </span>
        <button className="btn pri" disabled={!selected.length || busy} onClick={() => void save()}>
          <Icon name="grid" /> Build dashboard
        </button>
      </footer>
    </dialog>
  );
}
