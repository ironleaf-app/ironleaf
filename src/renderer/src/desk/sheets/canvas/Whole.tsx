// A canvas: an endless sheet of paper to lay notes, pictures, words, ink and arrows on. The paper fills the sheet; the
// tools are a slim row at its foot, what can be done with the chosen thing stands beside it, the rest is in the menu.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAccount } from '../../../components/account/accountState';
import * as A from '../../../state/actions';
import { updateDocCanvas } from '../../../state/docKind';
import { useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { framesInOrder } from '../../../views/canvas/whiteboard/model';
import { ViewHeader } from '../../../views/ViewHeader';
import { Btn, Pick, Tool } from '../../kit/parts';
import { openMenu } from '../../../components/Menu';
import { useProjectCloser } from '../projects/closing';
import { copy, paste } from './adding';
import { Beside } from './Beside';
import { Canvas, useCanvas, useKeysBack } from './board';
import { present, remove } from './changing';
import { HereNow } from '../note/Here';
import { isTyping, onKey, onKeyUp } from './keys';
import { canvasMenu } from './menus';
import { follow, groupedBy, projectOf, tidy } from './projects';
import { Slips } from './Slips';
import { Surface } from './Surface';
import { Thread, Timer, Voting } from './Together';
import { Corner, Finding, SmallMap, Tools } from './Tools';
import { Way } from './Way';

/** Where a canvas comes from: a project, a document, or every project. */
function Whose({ c }: { c: Canvas }) {
  const m = useCanvas(c, (s) => s.board?.neuralvault);
  const project = useCanvas(c, (s) => s.project?.project.name);
  const by = useCanvas(c, (s) => groupedBy(s.board));
  if (!m) return null;
  return (
    <p className="cv-whose">
      {m.kind === 'project' && <><span>Drawn from the project</span><button type="button" className="d-link" onClick={(e) => A.openPath(projectOf(c)!, { where: A.whereOf(e), mode: 'page' })}>{project ?? A.titleOf(m.project)}</button></>}
      {m.kind === 'doc' && <><span>Drawn from</span><button type="button" className="d-link" onClick={(e) => A.openPath(m.doc, { where: A.whereOf(e) })}>{A.titleOf(m.doc)}</button><Btn kind="quiet" disabled={!c.canEdit} onClick={() => void updateDocCanvas(m.doc)}>Update it</Btn></>}
      {m.kind === 'portfolio' && <><span>Every project,</span><Pick name="Columns" menu={() => [{ label: 'By status', checked: by === 'status', run: () => tidy(c, 'status') }, { label: 'By health', checked: by === 'health', run: () => tidy(c, 'health') }]}>by {by}</Pick></>}
    </p>
  );
}

/** A file that can't be read as a canvas: nothing is written over it until the person says so. */
function Damaged({ c }: { c: Canvas }) {
  const damaged = useCanvas(c, (s) => s.damaged);
  const [shown, setShown] = useState(false);
  if (!damaged) return null;
  return (
    <div className="cv-damaged" role="alert">
      <div><p><b>This canvas is damaged, so it can’t be changed.</b> The file is exactly as it was: {damaged.reason}.</p><Btn onClick={() => setShown(!shown)}>{shown ? 'Hide the file' : 'Show the file as it is'}</Btn><Btn kind="main" onClick={() => void c.startOver()}>Keep a copy and start over</Btn></div>
      {shown && <pre className="d-scroll">{damaged.text.slice(0, 4000)}</pre>}
    </div>
  );
}

/** One frame at a time, full window. */
function Presenting({ c }: { c: Canvas }) {
  const at = useCanvas(c, (s) => s.presenting);
  const board = useCanvas(c, (s) => s.board);
  if (at === null || !board) return null;
  const frames = framesInOrder(board);
  return (
    <div className="cv-slip cv-presenting" role="toolbar" aria-label="Presenting">
      <Tool icon="back" name="The one before" disabled={at <= 0} onClick={() => present(c, at - 1)} />
      <Btn kind="quiet" disabled={frames.length < 2} onClick={(e) => openMenu(e.currentTarget, frames.map((f, i) => ({ label: f.label || `Frame ${i + 1}`, checked: i === at, run: () => present(c, i) })))}>{frames[at]?.label ?? c.name}</Btn>
      {frames.length > 1 && <span className="cv-say">{at + 1} of {frames.length}</span>}
      <Tool icon="forward" name="The next one" disabled={at >= frames.length - 1} onClick={() => present(c, at + 1)} />
      <Btn onClick={() => c.set({ presenting: null })}>Finish</Btn>
    </div>
  );
}

/** `onRead`: the canvas behind a dashboard, with the way back to it (the dashboard draws the head). */
export function CanvasView({ tab, onRead, initialCard }: { tab: TabState; onRead?(card?: string): void; initialCard?: string }) {
  const c = useMemo(() => new Canvas(tab.path!, tab.id), [tab.path, tab.id]);
  const account = useAccount();
  const { closer, requestDone } = useProjectCloser();
  const revision = useApp((s) => s.revision);
  const bound = useCanvas(c, (s) => s.board?.neuralvault?.kind);
  const presenting = useCanvas(c, (s) => s.presenting !== null);
  const map = useCanvas(c, (s) => s.map);
  const timer = useCanvas(c, (s) => s.timer);
  const said = useCanvas(c, (s) => s.chosen);
  c.me = account?.profile?.name || account?.profile?.email.split('@')[0] || 'You';
  c.askDone = requestDone;
  useEffect(() => follow(c), [c, bound, revision]);
  useKeysBack(c);
  // Presenting lies over the whole window, not only this sheet.
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!presenting || !el) return;
    el.popover = 'manual';
    el.showPopover();
    return () => {
      el.hidePopover();
      el.popover = null;
    };
  }, [presenting]);
  // Opened from a search or a comment, it shows that card; asked again while it is open, it goes to the next one.
  const asked = tab.navParams?.nodeId ?? initialCard;
  useEffect(() => {
    const card = c.node(asked);
    if (!card) return;
    c.set({ chosen: new Set([card.id]) });
    c.view.fit([card], true);
  }, [c, asked, tab.navParams?.nonce]);
  const menu = () => canvasMenu(c);
  const clip = (e: React.ClipboardEvent, cut?: boolean) => {
    if (isTyping(e.target) || !copy(c, e.clipboardData)) return;
    e.preventDefault();
    if (cut) remove(c);
  };
  return (
    <div
      ref={root}
      className="cv"
      data-presenting={presenting || undefined}
      data-own-zoom
      data-own-keys
      onKeyDown={(e) => onKey(c, e)}
      onKeyUp={(e) => onKeyUp(c, e.key)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onKeyUp(c, 'blur')}
      onCopy={clip}
      onCut={(e) => clip(e, true)}
      onPaste={(e) => {
        if (isTyping(e.target)) return;
        e.preventDefault();
        void paste(c, e.clipboardData);
      }}
    >
      {!onRead && <ViewHeader tab={tab} menu={menu} crumb={<Way path={c.path} canEdit={c.canEdit} />}><HereNow path={c.path} /></ViewHeader>}
      <Damaged c={c} />
      <div className="cv-room">
        <Surface c={c} card={asked} />
        <Whose c={c} />
        {onRead && <div className="cv-slip cv-door"><Btn kind="quiet" onClick={() => onRead(said.size === 1 ? [...said][0] : initialCard)}>Dashboard view</Btn><Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, menu())} /></div>}
        <Beside c={c} />
        {!presenting && <><Tools c={c} /><Corner view={c.view} all={() => c.board?.nodes ?? []} chosen={c.chosenNodes} name="cards" />{map && <SmallMap c={c} />}<Finding c={c} /></>}
        <div className="cv-top">{timer && <Timer c={c} />}{!presenting && <Voting c={c} />}</div>
        <Thread c={c} />
        <Presenting c={c} />
      </div>
      <Slips c={c} />
      {closer}
    </div>
  );
}
