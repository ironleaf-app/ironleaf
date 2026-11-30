import { useEffect, useState } from 'react';
import { PageHead } from '../components/PageHead';
import { Icon } from '../components/Icon';
import { openPath } from '../state/actions';
import { buildDashboard } from '../state/dashboardBuilder';
import { loadFiles, showError, useApp } from '../state/store';

export default function DashboardsPage() {
  const files = useApp(s => s.files);
  const root = useApp(s => s.vault?.path);
  const canEdit = useApp(s => s.canEdit);
  const [query, setQuery] = useState('');
  useEffect(() => { if (root) void loadFiles().catch(showError); }, [root]);
  const saved = files.filter(f => /^Dashboards\/.*\.canvas$/i.test(f.rel)).sort((a,b) => b.mtime - a.mtime || a.rel.localeCompare(b.rel));
  const matches = saved.filter(f => f.rel.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="nv-page-scroll"><div className="nv-page full">
    <PageHead title="Dashboards" lead="Open a saved dashboard to see its sources together." actions={canEdit && <button className="btn pri" onClick={() => void buildDashboard()}>Build a dashboard</button>} />
    {saved.length > 0 && <input type="search" className="input" aria-label="Find a dashboard" placeholder="Find a dashboard" value={query} onChange={e => setQuery(e.target.value)} />}
    <div className="dashboard-library">{matches.map(f => <button key={f.rel} className="card dashboard-entry" onClick={() => openPath(f.rel, {where: 'tab'})}>
      <Icon name="grid" size={20}/><strong>{f.rel.split('/').pop()!.replace(/\.canvas$/i,'')}</strong><small>{f.rel}</small>
    </button>)}</div>
    {!matches.length && <p className="vsub">{saved.length ? 'No dashboard matches your search.' : 'Your saved dashboards appear here. Build one from a project, a budget or a pack.'}</p>}
  </div></div>;
}
