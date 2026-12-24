// A canvas file: the endless paper (canvas/), or a dashboard when that is what the file holds.

import { lazy, Suspense, useEffect, useState } from 'react';
import { readBoardText } from '../../../../shared/project-canvas';
import { docs } from '../../state/docs';
import { ViewHeader } from '../../views/ViewHeader';
import { isDashboardBoard } from '../../views/canvas/whiteboard/model';
import { Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';

const CanvasView = lazy(() => import('./canvas/Whole').then((m) => ({ default: m.CanvasView })));
const DashboardView = lazy(() => import('../../views/DashboardView').then((m) => ({ default: m.DashboardView })));

export function CanvasSheet({ tab }: SheetProps) {
  const path = tab.path!;
  const sure = /^Dashboards\//i.test(path);
  const [is, setIs] = useState<{ path: string; dashboard: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    // What it is is settled when it opens: a figure put on a canvas later doesn't turn the paper into a dashboard.
    docs.acquire(path).then((text) => {
      if (alive) setIs({ path, dashboard: isDashboardBoard(path, readBoardText(text).board) });
      docs.release(path);
    }, () => alive && setIs({ path, dashboard: false }));
    return () => void (alive = false);
  }, [path]);
  const wait = (name: string) => <><ViewHeader tab={tab} /><Wait name={name} /></>;
  if (sure || (is?.path === path && is.dashboard)) return <Suspense fallback={wait('Opening the dashboard')}><DashboardView CanvasView={CanvasView} key={path} tab={tab} initiallyEditing={!sure} /></Suspense>;
  return is?.path === path ? <Suspense fallback={wait('Opening the canvas')}><CanvasView key={path} tab={tab} /></Suspense> : wait('Opening the canvas');
}
