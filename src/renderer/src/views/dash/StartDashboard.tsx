// Renders a user's chosen start-page dashboard inside an empty tab.

import { useEffect, useState } from 'react';
import { readDashboardV2 } from '../../../../shared/dash-widgets';
import { readBoardText } from '../../../../shared/project-canvas';
import { docs } from '../../state/docs';
import { openPath } from '../../state/actions';
import { setStartDashboard } from '../../state/dashState';
import { DashGridBoard } from './DashGridBoard';

export function StartDashboard({ path }: { path: string }) {
  const [result, setResult] = useState<ReturnType<typeof readBoardText>>();

  useEffect(() => {
    let active = true;
    let release = () => {};
    void docs
      .acquire(path)
      .then((text) => {
        if (!active) {
          docs.release(path);
          return;
        }
        setResult(readBoardText(text));
        const unsub = docs.subscribe(path, (next) => setResult(readBoardText(next)));
        release = () => {
          unsub();
          docs.release(path);
        };
      })
      .catch(() => {
        if (active) setResult({ board: { nodes: [], edges: [] }, damaged: true, reason: '' });
      });
    return () => {
      active = false;
      release();
    };
  }, [path]);

  const v2 = result && !result.damaged ? readDashboardV2(result.board) : null;
  if (!result) return <p className="biz-dash-empty" role="status">Opening start dashboard…</p>;
  if (result.damaged) {
    return (
      <div className="biz-dash-empty">
        <p>This start dashboard couldn’t be opened.</p>
        <button type="button" className="btn pri" onClick={() => setStartDashboard(null)}>
          Use Today as start page
        </button>
      </div>
    );
  }
  if (v2) {
    return <DashGridBoard path={path} board={result.board} v2={v2} compactStartPage />;
  }
  return (
    <div className="biz-dash-empty">
      <p>Your start dashboard uses the earlier canvas layout.</p>
      <button type="button" className="btn pri" onClick={() => openPath(path, { where: 'current', reuse: true })}>
        Open dashboard
      </button>
    </div>
  );
}
