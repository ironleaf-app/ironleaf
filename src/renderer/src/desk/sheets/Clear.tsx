// An empty desk: Today (or the start page chosen in Settings), or, when that is off, a clear sheet with what was open last.

import { lazy, Suspense, useEffect, useMemo } from 'react';
import * as A from '../../state/actions';
import { useDashPrefs } from '../../state/dashState';
import { getWorkspace } from '../../state/layout';
import { newNoteOfType } from '../../state/noteTypes';
import { useApp, usePrefs } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, Row, Rows, SheetPage, Wait } from '../kit/parts';
import { TodaySheet } from './Today';

const DashboardView = lazy(() => import('../../views/DashboardView').then((m) => ({ default: m.DashboardView })));
/** The start page's canvas opens as the file's own sheet. */
function ItsCanvas({ tab }: { tab: TabState }) {
  useEffect(() => A.openPath(tab.path!, { where: 'current' }), [tab.path]);
  return null;
}

export function ClearSheet({ tab }: { tab: TabState }) {
  const home = usePrefs().home;
  const canEdit = useApp((s) => s.canEdit);
  const files = useApp((s) => s.files);
  const start = useDashPrefs().startPage;
  const last = useMemo(() => getWorkspace().recent.filter((p) => files.some((f) => f.rel === p)).slice(0, 8), [files]);
  if (start && files.some((f) => f.rel === start)) return <Suspense fallback={<Wait lines={6} name="Opening your start page" />}><DashboardView tab={{ ...tab, path: start }} CanvasView={ItsCanvas} /></Suspense>;
  if (home) return <TodaySheet tab={tab} />;
  return (
    <SheetPage tab={tab} room="narrow" title="A clear desk" lede={last.length ? 'Open one of the last few, or start something.' : 'Start something, or find it on the line below.'} acts={<Btn kind="main" disabled={!canEdit} onClick={() => void newNoteOfType()}>New note</Btn>}>
      <Rows name="Open last">{last.map((p) => <Row key={p} name={A.displayName(p)} onOpen={(e) => A.openPath(p, { where: A.whereOf(e) })} />)}</Rows>
    </SheetPage>
  );
}
