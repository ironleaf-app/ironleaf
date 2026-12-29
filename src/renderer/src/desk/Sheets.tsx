// The desk: every sheet in its place (lay.ts works out where), the ones that don't fit folded to a spine, and what lies
// near the one in front where there is desk to spare.

import { memo, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type HTMLAttributes, type MouseEvent } from 'react';
import { Icon } from '../components/Icon';
import { openMenu } from '../components/Menu';
import * as A from '../state/actions';
import { setWorkspace, useWorkspace } from '../state/layout';
import { tabMenu } from '../state/menus';
import { wornAgain } from '../lib/wear';
import { usePaper } from '../parts/life-paper/worn';
import { savePrefs, useApp, usePrefs } from '../state/store';
import * as W from '../state/workspace';
import { useBare, useWhole } from './glance';
import { layDesk, roomFor, SPINE, type Lying, type Pile, WHOLE } from './lay';
import { sheetName } from './names';
import { besideOf, Nearby } from './Nearby';
import { Page } from './Page';
import { useStands } from './stand';

/** Sheets this far folded from the one in front are put down: their place is kept, their page is drawn again on return. */
const KEEP = 5;
export const PATHS = 'application/x-nv-paths';

let pressing = false;
/** A press in a sheet that isn't in front brings it forward once the press has done its work: coming forward makes room
 *  for it, and what was under the pointer would have moved before it was let go. */
function useForward(bring: () => void): HTMLAttributes<HTMLElement> {
  const late = useRef(0);
  const pressed = (e: MouseEvent) => {
    window.clearTimeout(late.current);
    pressing = false;
    if (!(e.target as Element).closest('.d-sheet-tools')) bring();
  };
  return {
    onPointerDownCapture: () => {
      pressing = true;
      const heard = new AbortController();
      const over = (e: PointerEvent) => {
        heard.abort();
        // A press that ends in no click (words chosen by dragging) still brings it forward. One that became a drag doesn't.
        late.current = window.setTimeout(() => {
          pressing = false;
          if (e.type === 'pointerup') bring();
        });
      };
      for (const end of ['pointerup', 'pointercancel'] as const) window.addEventListener(end, over, { capture: true, signal: heard.signal });
    },
    onClickCapture: pressed,
    onAuxClickCapture: pressed,
    onContextMenuCapture: pressed,
    onFocusCapture: () => void (pressing || bring()),
  };
}

const Sheet = memo(function Sheet({ tab, lying, front, live, only, away }: { tab: W.TabState; lying: Lying; front: boolean; live: boolean; only: boolean; away: boolean }) {
  // Its name follows the note's own title.
  useApp((s) => (tab.path ? s.byPath.get(tab.path)?.title : undefined));
  const name = sheetName(tab);
  const paper = usePaper(tab);
  const bring = () => setWorkspace((ws) => W.activate(ws, ws.activeGroup, tab.id));
  const forward = useForward(bring);
  const close = () => setWorkspace((ws) => W.closeTab(ws, tab.id));
  const menu = (e: MouseEvent) => {
    e.preventDefault();
    openMenu(e, tabMenu(tab));
  };
  // It lands where it lies the first time it is drawn; only a sheet that arrives later slides in.
  const [laid, setLaid] = useState(false);
  useLayoutEffect(() => setLaid(true), []);
  useLayoutEffect(() => { if (laid) wornAgain(); }, [paper]);
  return (
    <article
      className="d-sheet"
      data-sheet={tab.id}
      data-type={tab.type}
      data-path={tab.path ?? ''}
      data-front={front || undefined}
      data-folded={lying.folded || undefined}
      data-piled={lying.piled || undefined}
      data-paper={paper}
      data-laid={laid ? undefined : ''}
      aria-label={name}
      style={{ '--x': `${lying.x}px`, '--w': `${lying.width}px` } as React.CSSProperties}
      {...(front || lying.folded ? {} : forward)}
    >
      {lying.folded ? (
        <button type="button" className="d-spine" title={name} onClick={bring} onAuxClick={(e) => e.button === 1 && close()} onContextMenu={menu}>
          {tab.pinned && <Icon name="pin" size={13} />}
          <b>{name}</b>
        </button>
      ) : (
        <div className="d-sheet-tools">
          {away && <button type="button" title="Show what is beside this page" aria-label="Show what is beside this page" onClick={() => void savePrefs({ beside: true })}><Icon name="sidebarRight" size={15} /></button>}
          {tab.pinned && (
            <button type="button" title="Unpin" aria-label="Unpin this sheet" onClick={() => setWorkspace((ws) => W.setPinned(ws, tab.id, false))}>
              <Icon name="pin" size={14} />
            </button>
          )}
          {!only && (
            <button type="button" title="Put this sheet away" aria-label={`Put ${name} away`} onClick={close} onContextMenu={menu}>
              <Icon name="close" size={15} />
            </button>
          )}
        </div>
      )}
      {live && <Page tab={tab} focused={front} />}
    </article>
  );
});

/** The sheets past the last few edges, one on top of the other: named when it is pressed, nearest the desk first. */
function PileOf({ pile, tabs }: { pile: Pile; tabs: readonly W.TabState[] }) {
  const mine = pile.ids.map((id) => tabs.find((t) => t.id === id)).filter((t): t is W.TabState => !!t);
  if (pile.side === 'left') mine.reverse();
  const show = (e: MouseEvent<HTMLElement>) => {
    e.preventDefault();
    openMenu(e.currentTarget.querySelector('b') ?? e.currentTarget, [
      ...mine.map((t) => ({ label: sheetName(t), run: () => setWorkspace((ws) => W.activate(ws, ws.activeGroup, t.id)) })),
      { separator: true as const },
      { label: 'Put these away', run: () => setWorkspace((ws) => mine.filter((t) => !t.pinned).reduce((w, t) => W.closeTab(w, t.id), ws)) },
    ]);
  };
  return (
    <button type="button" className="d-pile" title={mine.map((t) => sheetName(t)).join('\n')} aria-haspopup="menu" style={{ '--x': `${pile.x}px`, '--w': `${SPINE}px` } as React.CSSProperties} onClick={show} onContextMenu={show}>
      <b>{mine.length} more</b>
    </button>
  );
}

export function Sheets() {
  const ws = useWorkspace();
  const group = W.activeGroup(ws);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [still, setStill] = useState(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer = 0;
    const read = () => {
      setWidth(el.clientWidth);
      // The window being resized: sheets keep up with it rather than gliding after it.
      setStill(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => setStill(false), 120);
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => {
      clearTimeout(timer);
      watch.disconnect();
    };
  }, []);

  const stands = useStands();
  const tabs = useMemo(() => group.tabs.map(stands), [group.tabs, stands]);
  const front = tabs.find((t) => t.id === group.active) ?? tabs[0];
  const bare = useBare(front.id);
  const whole = useWhole();
  const near = bare || whole.has(front.id) ? null : besideOf(front);
  const shown = usePrefs().beside;
  const { lay, away } = useMemo(() => {
    const sheets = tabs.map((t) => ({ id: t.id, room: whole.has(t.id) ? WHOLE : roomFor(t) }));
    const all = layDesk(sheets, front.id, width, near);
    return shown || !all.spare ? { lay: all, away: false } : { lay: layDesk(sheets, front.id, width, null), away: true };
  }, [tabs, front.id, width, near, whole, shown]);
  const at = tabs.indexOf(front);

  // A note dragged from the contents or a list, dropped on the desk, is laid down here.
  const onDrop = (e: DragEvent) => {
    const paths = e.dataTransfer.getData(PATHS).split('\n').filter(Boolean);
    if (!paths.length || (e.target as Element).closest('.cm-editor')) return;
    e.preventDefault();
    for (const p of paths.slice(0, 6)) A.openPath(p, { where: 'beside' });
  };
  return (
    <main
      ref={ref}
      className="d-desk"
      aria-label="Desk"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(PATHS) && !(e.target as Element).closest('.cm-editor')) e.preventDefault();
      }}
      onDrop={onDrop}
      data-still={still || undefined}
      data-near={(lay.spare && near) || undefined}
    >
      {width > 0 &&
        tabs.map((tab, i) => {
          const lying = lay.sheets.find((s) => s.id === tab.id);
          return lying && <Sheet key={tab.id} tab={tab} lying={lying} front={tab.id === front.id} live={!lying.folded || Math.abs(i - at) <= KEEP} only={tabs.length === 1 && (tab.type === 'today' || group.tabs[0].type === 'empty')} away={away && tab.id === front.id} />;
        })}
      {lay.piles.map((p) => <PileOf key={p.side} pile={p} tabs={tabs} />)}
      {lay.spare && near && <Nearby tab={front} x={lay.spare.x} width={lay.spare.width} />}
    </main>
  );
}
