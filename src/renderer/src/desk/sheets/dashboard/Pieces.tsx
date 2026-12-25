// The page itself: pieces on twelve columns, each as tall as what it says, a hairline over it and space around it.
// Where it can be changed, a piece's one button is also its grip: pressed for what can be done, dragged (or arrows) to
// move it, and its corner (or Shift and arrows) sizes it. There is no separate editing mode.

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { gridRowCount, moveWidget, nudgeWidgetByKey, resizeWidget, sortWidgetsReading } from '../../../../../shared/dash-grid';
import type { DashQueryCache, DashSnapshot } from '../../../../../shared/dash-query';
import { WIDGET_KIND_INFO, type DashboardWidget, type DashFilterBarState } from '../../../../../shared/dash-widgets';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { Tool } from '../../kit/parts';
import { chartOf, figuresOf } from './chart';
import { saysItsName } from './Figures';
import type { Found } from './Found';
import { PieceBody } from './Piece';

export interface PiecesProps {
  widgets: DashboardWidget[];
  from: string;
  snapshot: DashSnapshot;
  cache: DashQueryCache;
  filters: DashFilterBarState;
  onFound(found: Found): void;
  onChanged(): void;
  /** Where it can be changed: the new order, a piece's settings, and its menu. */
  edit?: { move(next: DashboardWidget[]): void; set(w: DashboardWidget): void; menu(w: DashboardWidget): MenuItem[] };
}
interface Ghost {
  x: number;
  y: number;
  w: number;
  h: number;
}
const LINE = 64;

export function Pieces({ widgets, from, snapshot, cache, filters, onFound, onChanged, edit }: PiecesProps) {
  const grid = useRef<HTMLDivElement>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  // A size being tried shows at once, and is kept when the corner is let go.
  const [trial, setTrial] = useState<DashboardWidget[] | null>(null);
  const shown = sortWidgetsReading(trial ?? widgets);
  const rows = gridRowCount(shown);

  /** The width of a column with its gap, and where each line of the grid starts. */
  const lines = () => {
    const el = grid.current!;
    const css = getComputedStyle(el);
    const gap = parseFloat(css.columnGap) || 0;
    let y = 0;
    return { col: (el.clientWidth + gap) / 12, tops: [0, ...css.gridTemplateRows.split(' ').map((r) => (y += parseFloat(r) || 0))] };
  };
  const carry = (w: DashboardWidget) => (e: PointerEvent<HTMLButtonElement>) => {
    // On a narrow sheet the pieces flow in the order they are read, with no corners, and there is nowhere to drag one to.
    if (e.button || !grid.current!.querySelector('.rc-corner')?.checkVisibility()) return;
    const grip = e.currentTarget;
    const el = grip.closest<HTMLElement>('.rc-piece')!;
    const [x0, y0, left, top] = [e.clientX, e.clientY, el.offsetLeft, el.offsetTop];
    const { col, tops } = lines();
    let to: Ghost | null = null;
    grip.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => {
      const [dx, dy] = [ev.clientX - x0, ev.clientY - y0];
      if (!to && Math.hypot(dx, dy) < 6) return;
      const y = tops.reduce((best, t, i) => (Math.abs(t - top - dy) < Math.abs(tops[best] - top - dy) ? i : best), 0);
      to = { x: Math.max(0, Math.min(12 - w.w, Math.round((left + dx) / col))), y, w: w.w, h: w.h };
      el.dataset.held = '';
      el.style.translate = `${dx}px ${dy}px`;
      setGhost((g) => (g && to && g.x === to.x && g.y === to.y ? g : to));
    };
    const up = (ev: Event) => {
      grip.removeEventListener('pointermove', move);
      el.style.translate = '';
      delete el.dataset.held;
      setGhost(null);
      if (!to) return;
      // The click that ends a drag opens no menu.
      grip.addEventListener('click', (c) => c.stopImmediatePropagation(), { capture: true, once: true });
      if (ev.type === 'pointerup' && (to.x !== w.x || to.y !== w.y)) edit!.move(moveWidget(widgets, w.id, to.x, to.y));
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up, { once: true });
    grip.addEventListener('pointercancel', up, { once: true });
  };
  const size = (w: DashboardWidget) => (e: PointerEvent<HTMLElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const [x0, y0] = [e.clientX, e.clientY];
    const { col } = lines();
    let next: DashboardWidget[] | null = null;
    el.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => setTrial((next = resizeWidget(widgets, w.id, w.w + Math.round((ev.clientX - x0) / col), w.h + Math.round((ev.clientY - y0) / LINE))));
    const up = () => {
      el.removeEventListener('pointermove', move);
      if (next) edit!.move(next);
      setTrial(null);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up, { once: true });
  };
  const keys = (w: DashboardWidget) => (e: KeyboardEvent<HTMLElement>) => {
    if (!e.key.startsWith('Arrow') || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    edit!.move(nudgeWidgetByKey(widgets, w.id, e.key as 'ArrowLeft', e.shiftKey));
  };

  return (
    <div ref={grid} className="rc-report" style={{ '--rows': rows + (ghost && ghost.y >= rows ? 1 : 0) } as CSSProperties}>
      {shown.map((w) => {
        const usual = w.title === WIDGET_KIND_INFO[w.kind].label;
        const drawn = w.kind === 'chart' && !w.needsSetup ? chartOf({ piece: w, snapshot, cache, filters }) : null;
        const chart = drawn?.data.points.length ? drawn : null;
        // A figure says its own name, under its number.
        const plain = w.kind === 'divider' || saysItsName(w) || ((w.kind === 'text' || w.kind === 'picture' || w.kind === 'buttons') && usual);
        return (
          <section key={w.id} className="rc-piece" data-kind={w.kind} data-half={w.w <= 6 || undefined} aria-label={w.title} style={{ '--x': w.x + 1, '--y': w.y + 1, '--w': w.w, '--h': w.h } as CSSProperties} onContextMenu={(e) => edit && !(e.target as HTMLElement).closest('.rc-grid, .d-row, input, a') && (e.preventDefault(), openMenu(e, edit.menu(w)))}>
            {!plain && (
              <header>
                <h2>{chart ? <button type="button" title="See the figures" onClick={() => onFound(figuresOf(w, chart))}>{chart.says}</button> : w.title}</h2>
                {chart && <p>{w.title}</p>}
                {w.kind === 'heading' && (w.markdown || w.subtitle) && <p>{w.markdown || w.subtitle}</p>}
                {w.ignoreFilters && WIDGET_KIND_INFO[w.kind].dataBacked && <p>Not narrowed by the words above</p>}
              </header>
            )}
            <PieceBody piece={w} from={from} snapshot={snapshot} cache={cache} filters={filters} onFound={onFound} onChanged={onChanged} onSet={edit && (() => edit.set(w))} />
            {edit && (
              <>
                <Tool icon="more" name={`${w.title}: press for more, drag to move`} className="rc-grip" data-grip={w.id} onPointerDown={carry(w)} onKeyDown={keys(w)} onClick={(e) => openMenu(e.currentTarget, edit.menu(w))} />
                <i className="rc-corner" title="Drag for its size" onPointerDown={size(w)} />
              </>
            )}
          </section>
        );
      })}
      {ghost && <i className="rc-ghost" style={{ '--x': ghost.x + 1, '--y': ghost.y + 1, '--w': ghost.w, '--h': ghost.h } as CSSProperties} />}
    </div>
  );
}
