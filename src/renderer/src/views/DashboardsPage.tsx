import { useEffect, useState } from 'react';
import { dashboardSections, layouts, type DashboardLayout } from '../../../shared/dashboard';
import { formatDate } from '../../../shared/dates';
import { readBoardText } from '../../../shared/project-canvas';
import type { ListedFile } from '../../../shared/types';
import { plural } from '../../../shared/words';
import { DashboardMap } from '../components/DashboardMap';
import { PageHead } from '../components/PageHead';
import { Icon } from '../components/Icon';
import { openPath, titleOf } from '../state/actions';
import { buildDashboard } from '../state/dashboardBuilder';
import { docs } from '../state/docs';
import { loadFiles, showError, useApp, usePrefs } from '../state/store';

function RecentDashboard({ file }: { file: ListedFile }) {
  const [preview, setPreview] = useState<ReturnType<typeof readBoardText> | null>();
  const { dateFormat } = usePrefs();
  const path = file.rel;
  useEffect(() => {
    let active = true;
    let close = () => {};
    void docs.acquire(path).then((text) => {
      if (!active) {
        docs.release(path);
        return;
      }
      setPreview(readBoardText(text));
      const stop = docs.subscribe(path, (next) => setPreview(readBoardText(next)));
      close = () => { stop(); docs.release(path); };
    }).catch(() => {
      if (active) setPreview(null);
    });
    return () => { active = false; close(); };
  }, [path]);
  const board = preview && !preview.damaged ? preview.board : undefined;
  const sections = board ? dashboardSections(board) : [];
  const layout = board?.dashboardLayout as DashboardLayout | undefined;
  const modified = new Date(file.mtime);
  return (
    <article className="dashboard-recent">
      <div className="dashboard-recent-content">
        <p className="dashboard-recent-label">Recently updated</p>
        <h2>{titleOf(path)}</h2>
        <p>{[layout && Object.hasOwn(layouts, layout) ? layouts[layout] : undefined, sections.length > 0 ? plural(sections.length, 'source') : undefined, formatDate(dateFormat, modified)].filter(Boolean).join(' · ')}</p>
        {sections.length > 0 && (
          <ul aria-label="Sources">
            {sections.map(({ id, cards: [card] }) => <li key={id}>{String(card.dashboardGroupTitle || card.dashboardTitle || card.label || (card.file && titleOf(card.file)) || 'Canvas card')}</li>)}
          </ul>
        )}
        <button type="button" className="btn" onClick={() => openPath(path, { where: 'tab', reuse: true })}>Open dashboard <Icon name="forward" size={16} /></button>
      </div>
      <div className="dashboard-recent-preview">
        {board?.nodes.length ? <DashboardMap board={board} /> : (
          <p role="status">{preview === undefined ? 'Loading layout…' : board ? 'This dashboard has no cards yet.' : 'Layout preview unavailable.'}</p>
        )}
      </div>
    </article>
  );
}

export default function DashboardsPage() {
  const files = useApp((s) => s.files);
  const root = useApp((s) => s.vault?.path);
  const canEdit = useApp((s) => s.canEdit);
  const { dateFormat } = usePrefs();
  const [query, setQuery] = useState('');
  useEffect(() => { if (root) void loadFiles().catch(showError); }, [root]);
  const saved = files.filter((file) => /^Dashboards\/.*\.canvas$/i.test(file.rel)).sort((a, b) => b.mtime - a.mtime || a.rel.localeCompare(b.rel));
  const search = query.trim().toLowerCase();
  const recent = !search ? saved[0] : undefined;
  const matches = saved.filter((file) => file !== recent && titleOf(file.rel).toLowerCase().includes(search));
  return (
    <div className="nv-page-scroll dashboard-reader">
      <div className="nv-page full dashboard-workspace dashboard-library-page">
        <PageHead icon="views" title="Dashboards" count={saved.length} className="dashboard-heading" lead="Bring live projects, budgets and notes together."
          actions={canEdit && <button type="button" className="btn pri" onClick={() => buildDashboard()}><Icon name="plus" size={16} /> Build a dashboard</button>} />
        {saved.length === 0 ? (
          <section className="dashboard-blank">
            <Icon name="canvas" size={32} />
            <h2>No saved dashboards yet</h2>
            <p>Start with a project and add the budget, notes or pack views you want to see beside it.</p>
          </section>
        ) : (
          <>
            <input type="search" className="input dashboard-library-search" aria-label="Find a dashboard" placeholder="Find a dashboard" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
            {recent && <RecentDashboard key={recent.rel} file={recent} />}
            {matches.length > 0 && (
              <section className="dashboard-library-collection">
                <h2>{recent ? 'Other dashboards' : 'Search results'}</h2>
                <ul className="dashboard-library">
                  {matches.map((file) => <li key={file.rel}>
                    <button type="button" className="dashboard-entry" onClick={() => openPath(file.rel, { where: 'tab', reuse: true })}>
                      <Icon name="views" size={20} /><span><strong>{titleOf(file.rel)}</strong><small>{formatDate(dateFormat, new Date(file.mtime))}</small></span><Icon name="forward" size={16} />
                    </button>
                  </li>)}
                </ul>
              </section>
            )}
            {!recent && matches.length === 0 && <p role="status">No dashboard matches your search.</p>}
          </>
        )}
      </div>
    </div>
  );
}
