// The older kind of dashboard, cards kept on a canvas: read down the page, a part for each thing it is about. One press
// makes it a report page; its canvas stays in the file.

import { useState, type MouseEvent } from 'react';
import { appendDashboard, dashboardSections } from '../../../../../shared/dashboard';
import { convertLegacyToWidgets, newWidgetId, writeDashboardV2 } from '../../../../../shared/dash-widgets';
import { isPrivatePath } from '../../../../../shared/private';
import { readBoardText, type CanvasBoard, type CanvasNode } from '../../../../../shared/project-canvas';
import { wikilinkFromClick } from '../../../lib/markdownRender';
import * as A from '../../../state/actions';
import { offerDashboardUndo, pickDashboardSource } from '../../../state/dashboardBuilder';
import { useDashSnapshot } from '../../../state/dashState';
import { docs } from '../../../state/docs';
import { fileMenu } from '../../../state/menus';
import { getState, showError, useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { cardTitle } from '../../../views/canvas/cardText';
import { Btn, None, Part, SheetPage } from '../../kit/parts';
import { isWide, Outline } from '../canvas/drawn';
import { kindOf, Still } from '../canvas/faces';
import { many } from '../today/say';
import { start } from './make';

const NO_VIEWS: string[] = [];
const named = (card: CanvasNode) => cardTitle(card) || 'Card';
/** On the canvas a card can be a frame, or not written on yet. Neither says anything here. */
const reads = (card: CanvasNode) => card.type !== 'group' && (card.type !== 'text' || !!card.text?.trim());

export function Older({ tab, path, board, onCanvas }: { tab: TabState; path: string; board: CanvasBoard; onCanvas(card?: string): void }) {
  const canEdit = useApp((s) => s.canEdit) && !isPrivatePath(path);
  const [busy, setBusy] = useState(false);
  const parts = dashboardSections({ ...board, nodes: board.nodes.filter(reads) });
  const { snapshot, loading } = useDashSnapshot(NO_VIEWS);
  // Where its projects stand, in a line.
  const about = snapshot.projectOptions.filter((p) => board.nodes.some((n) => n.dashboardPanel && n.file === p.path)).map((p) => p.name);
  const open = snapshot.tasks.filter((t) => !t.done && !!t.projectName && about.includes(t.projectName));
  const late = open.filter((t) => t.overdue).length;
  const stands = about.length > 0 && `${many(open.length, true)} open ${open.length === 1 ? 'task' : 'tasks'} in ${about.length === 1 ? about[0] : `its ${many(about.length)} projects`}${late ? `, ${many(late)} late` : ''}.`;

  /** Written over what the file holds now, with the way back. */
  const change = async (next: (now: CanvasBoard) => CanvasBoard | null, why: string, saved: string, undone: string) => {
    const root = getState().vault?.path;
    if (!root || busy) return;
    setBusy(true);
    try {
      const before = await docs.readThrough(path);
      const now = readBoardText(before);
      const made = now.damaged ? null : next(now.board);
      if (!made) return;
      const after = JSON.stringify(made, null, 2);
      if ((await docs.writeThrough(path, after, why))?.ok === false) throw new Error('The dashboard changed while it was being kept. Try again.');
      offerDashboardUndo(path, root, before, after, saved, undone);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };
  const follow = (e: MouseEvent) => {
    const to = wikilinkFromClick(e);
    if (to === null) return;
    e.preventDefault();
    void A.openLink(to, path, A.whereOf(e));
  };
  const add = async () => {
    const more = await pickDashboardSource();
    if (more) await change((now) => appendDashboard(now, more, `${newWidgetId('more')}-`), 'dashboard-sources', 'Added to this dashboard.', 'Took it off again.');
  };
  const own = () => [
    ...(canEdit ? [{ label: 'Add something to it', icon: 'plus' as const, run: () => void add() }] : []),
    { label: 'Open as a canvas', icon: 'canvas' as const, run: () => onCanvas() },
    ...(canEdit && !/^Dashboards\//i.test(path) ? [{ label: 'Keep a copy in Dashboards', icon: 'copy' as const, run: () => void start(A.titleOf(path), board) }] : []),
    { label: 'Every dashboard', icon: 'chart' as const, run: () => A.openDashboards('tab') },
    { separator: true as const },
    ...fileMenu(path),
  ];

  return (
    <SheetPage
      tab={tab}
      room="wide"
      title={A.titleOf(path)}
      lede={loading ? ' ' : parts.length ? stands || `The older kind of dashboard: ${many(board.nodes.length)} ${board.nodes.length === 1 ? 'card' : 'cards'} on a canvas.` : 'Nothing is on it yet.'}
      menu={own}
      acts={canEdit && parts.length > 0 && <Btn kind="main" disabled={busy} onClick={() => void change((now) => writeDashboardV2(now, convertLegacyToWidgets(now)), 'dashboard-convert', 'Made it a report page. Its cards are still in the menu.', 'Back to the cards it was.')}>Make it a report page</Btn>}
    >
      {parts.length === 0 && <None title="An empty dashboard" act={canEdit && <Btn kind="main" onClick={() => void add()}>Add something</Btn>}>A project, a note, a folder or a pack can be on it.</None>}
      <div className="rc-older" onClick={follow}>
        {parts.map(({ id, cards }) => {
          const [card] = cards;
          const name = String(card.dashboardGroupTitle || named(card));
          return (
            <div key={id} data-wide={cards.length > 1 || isWide(card) || undefined}>
              <Part name={card.file ? <button type="button" title={`Open ${A.titleOf(card.file)}`} onClick={(e) => A.openPath(card.file!, { where: A.whereOf(e), heading: card.subpath?.replace(/^#/, '') })}>{name}</button> : name}>
                <div className="rc-older">
                  {cards.map((c) => (
                    <article key={c.id} aria-label={named(c)} data-wide={isWide(c) || undefined}>
                      {named(c) !== name && <h3>{named(c)}</h3>}
                      {kindOf(c) === 'note' && !c.subpath ? <Outline path={c.file!} /> : <Still node={c} from={path} />}
                    </article>
                  ))}
                </div>
              </Part>
            </div>
          );
        })}
      </div>
    </SheetPage>
  );
}
