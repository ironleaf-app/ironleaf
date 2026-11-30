import { useEffect, useState } from 'react';
import { readBoardText } from '../../../shared/project-canvas';
import { PageHead } from '../components/PageHead';
import { openDashboards, openLink, openPath } from '../state/actions';
import { docs } from '../state/docs';
import { errorMessage } from '../lib/errors';
import type { TabState } from '../state/workspace';
import { CardFace } from './canvas/CardFace';
import { CanvasView } from './CanvasView';
import { ViewHeader } from './ViewHeader';

export default function DashboardView({ tab }: { tab: TabState }) {
  const path = tab.path!;
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof readBoardText>>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let acquired = false;
    let unsubscribe = () => {};
    void docs.acquire(path).then(text => {
      if (!active) { docs.release(path); return; }
      acquired = true;
      setResult(readBoardText(text));
      unsubscribe = docs.subscribe(path, next => setResult(readBoardText(next)));
    }).catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; unsubscribe(); if (acquired) docs.release(path); };
  }, [path]);
  if (editing) return <><div className="dashboard-return"><button className="btn" onClick={() => setEditing(false)}>View dashboard</button></div><CanvasView tab={tab} /></>;
  return <><ViewHeader tab={tab} /><div className="nv-page-scroll dashboard-reader" tabIndex={0} role="region" aria-label="Dashboard viewer"><div className="nv-page full">
    <PageHead title={path.split('/').pop()?.replace(/\.canvas$/i,'')} actions={<>
      <button className="btn" onClick={() => openDashboards()}>All dashboards</button>
      <button className="btn pri" onClick={() => setEditing(true)}>Open canvas</button>
    </>} />
    {error ? <p role="alert">{error}</p> : !result ? <p>Opening dashboard…</p> : result.damaged ? <p role="alert">This dashboard could not be read. Open its canvas for recovery options.</p> :
    <div className="dashboard-reader-grid">{[...result.board.nodes].sort((a,b) => a.y-b.y || a.x-b.x).map(n =>
      <section className="card dashboard-reader-card" key={n.id}>
        {n.type === 'file' && n.file && <button className="text-button" onClick={() => openPath(n.file!, {where:'tab'})}>Open {n.file.split('/').pop()}</button>}
        {n.type === 'group' ? <h2>{n.label || 'Group'}</h2> : <CardFace node={n} board={path} onOpen={target => void openLink(target, path, 'tab')} />}
      </section>)}
      {!result.board.nodes.length && <p>Open the canvas to add a source.</p>}
    </div>}
  </div></div></>;
}
