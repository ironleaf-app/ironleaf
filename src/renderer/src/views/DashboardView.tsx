// The door to a dashboard: a report page, the older kind (cards on a canvas), or the canvas itself when that is asked for.

import { useEffect, useState, type ComponentType } from 'react';
import { readDashboardV2 } from '../../../shared/dash-widgets';
import { readBoardText } from '../../../shared/project-canvas';
import { Btn, None, SheetPage, Wait } from '../desk/kit/parts';
import { Older } from '../desk/sheets/dashboard/Older';
import { Report } from '../desk/sheets/dashboard/Report';
import { useViewFile } from '../desk/sheets/view/useViewFile';
import { titleOf } from '../state/actions';
import { setStartDashboard, useDashPrefs } from '../state/dashState';
import { fileMenu } from '../state/menus';
import type { TabState } from '../state/workspace';
import { WorkflowFilters, type WorkflowFilterValues } from './canvas/workflowFilters';
import { ViewHeader } from './ViewHeader';

export function DashboardView({ tab, CanvasView, initiallyEditing = false }: { tab: TabState; CanvasView: ComponentType<{ tab: TabState; onRead?(card?: string): void; initialCard?: string }>; initiallyEditing?: boolean }) {
  const filters = useState<WorkflowFilterValues>(() => new Map());
  const path = tab.path!;
  const { text, failed } = useViewFile(path);
  const { startPage } = useDashPrefs();
  // Opened at a card: its canvas, with that card picked.
  const asked = tab.navParams?.nodeId ?? (tab.section?.startsWith('card:') ? tab.section.slice(5) : undefined);
  // Until a person chooses, the file says which it is. A dashboard opens as one wherever it is kept.
  const [canvas, setCanvas] = useState<{ card?: string } | false | undefined>(asked ? { card: asked } : undefined);
  useEffect(() => {
    if (asked) setCanvas({ card: asked });
  }, [asked, tab.navParams?.nonce]);
  const board = text === null ? null : readBoardText(text);
  const v2 = board && !board.damaged ? readDashboardV2(board.board) : null;

  if (canvas || (canvas === undefined && initiallyEditing && board && !v2)) {
    return (
      <WorkflowFilters.Provider value={filters}>
        <ViewHeader tab={tab} menu={() => fileMenu(path)} />
        <CanvasView tab={tab} onRead={() => setCanvas(false)} initialCard={canvas ? canvas.card : undefined} />
      </WorkflowFilters.Provider>
    );
  }
  if (v2) return <Report key={path} tab={tab} path={path} board={board!.board} v2={v2} onCanvas={board!.board.nodes.length ? () => setCanvas({}) : undefined} />;
  if (board && !board.damaged) return <WorkflowFilters.Provider value={filters}><Older tab={tab} path={path} board={board.board} onCanvas={(card) => setCanvas({ card })} /></WorkflowFilters.Provider>;
  return (
    <SheetPage tab={tab} title={titleOf(path)} menu={() => fileMenu(path)}>
      {failed ? <None title="This dashboard can’t be opened" act={startPage === path && <Btn onClick={() => setStartDashboard(null)}>Open on Today from now on</Btn>}>{failed}</None> : board ? <None title="This dashboard can’t be read" act={<Btn onClick={() => setCanvas({})}>Open its canvas</Btn>}>Its canvas has ways to get it back.</None> : <Wait lines={6} name="Opening the dashboard" />}
    </SheetPage>
  );
}
