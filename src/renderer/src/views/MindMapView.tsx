// The note as a mind map (3.1 wave A, #18): its title in the middle, its headings and list items as branches to both
// sides (src/shared/mind-map.ts lays them out). Drag to pan, wheel or the buttons to zoom, the dot at a branch's end
// folds it, and a click on any node goes to its line in the note. Drawn over the note, in the palette's colours.

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent as RWheelEvent } from 'react';
import { labelWidth, layoutMap, mindTree, type PlacedNode } from '../../../shared/mind-map';
import { Icon } from '../components/Icon';
import { closeMindMap } from '../state/mindMap';

interface Props {
  path: string;
  title: string;
  text: string;
  onJump(line: number): void;
}

const BRANCHES = 6;

function curve(a: PlacedNode, b: PlacedNode): string {
  const ax = a.side === 0 ? (b.side > 0 ? a.x + a.w : a.x) : a.side > 0 ? a.x + a.w : a.x;
  const ay = a.y + a.h / 2;
  const bx = b.side > 0 ? b.x : b.x + b.w;
  const by = b.y + b.h / 2;
  const mx = (ax + bx) / 2;
  return `M${ax},${ay} C${mx},${ay} ${mx},${by} ${bx},${by}`;
}

/**
 * Measures labels in the fonts the map draws them in, so no branch name is cut short. The sizes come from the
 * type tokens; a window that cannot measure falls back to the shared estimate.
 */
function measurer(): (label: string, depth: number) => number {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return labelWidth;
  const css = getComputedStyle(document.documentElement);
  const family = getComputedStyle(document.body).fontFamily;
  const size = (name: string, fallback: number) => parseFloat(css.getPropertyValue(name)) || fallback;
  const fonts = [`700 ${size('--fs-card', 17)}px ${family}`, `650 ${size('--fs-md', 14)}px ${family}`, `400 ${size('--fs-small', 13)}px ${family}`];
  // Room for the padding either side, the border and the task tick some labels carry.
  const pad = [48, 34, 40];
  return (label, depth) => {
    const d = Math.min(depth, 2);
    ctx.font = fonts[d];
    const w = Math.ceil(ctx.measureText(label).width + pad[d]);
    return Math.max(depth === 0 ? 120 : 40, Math.min(depth === 0 ? 420 : 320, w));
  };
}

export function MindMapView({ path, title, text, onJump }: Props) {
  const [folded, setFolded] = useState<Set<number>>(() => new Set());
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  // 3.2: set once the person moves the map themselves, so a later resize never drags it from under them.
  const touched = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const tree = useMemo(() => mindTree(text, title), [text, title]);
  const measure = useMemo(measurer, []);
  const placed = useMemo(() => layoutMap(tree, folded, measure), [tree, folded, measure]);
  const bounds = useMemo(() => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of placed) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x + p.w + 24);
      y1 = Math.max(y1, p.y + p.h);
    }
    return { x0, y0, x1, y1 };
  }, [placed]);

  const fit = () => {
    touched.current = false;
    const el = box.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    const k = Math.min(1.6, Math.max(0.3, Math.min((w - 80) / (bounds.x1 - bounds.x0 + 48), (h - 120) / (bounds.y1 - bounds.y0 + 48))));
    setView({ k, x: w / 2 - ((bounds.x0 + bounds.x1) / 2) * k, y: h / 2 + 20 - ((bounds.y0 + bounds.y1) / 2) * k });
  };
  // Fitted when it opens and when the note's shape changes, after paint so the canvas holds its size.
  useEffect(() => {
    const id = requestAnimationFrame(() => fit());
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree]);
  // 3.2: a resize refits a map nobody moved yet, so the map always fills its canvas, however it opened.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (!touched.current) fit();
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMindMap();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  // From the keyboard (3.1 QA, 10 Dec 2026): opening the map put focus nowhere, so Tab started from the top of the
  // window. Focus lands on the note's own branch; Tab walks the branches and the bar, and leaving goes back to where
  // focus was (the note's words).
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    const host = layer.current?.parentElement ?? null;
    requestAnimationFrame(() => layer.current?.querySelector<HTMLElement>('.mm-node .mm-label')?.focus({ preventScroll: true }));
    return () => {
      // Back to where focus was; opened from Ctrl+K (gone by now), back into the note's words.
      const back = was && was.isConnected && was !== document.body ? was : host?.querySelector<HTMLElement>('.cm-content');
      requestAnimationFrame(() => back?.focus({ preventScroll: true }));
    };
  }, []);

  const zoomBy = (f: number, cx?: number, cy?: number) => {
    // 3.2: the person's own zoom and pan stand; a later resize leaves them alone.
    touched.current = true;
    setView((v) => {
      const el = box.current;
      const px = cx ?? (el ? el.clientWidth / 2 : 0);
      const py = cy ?? (el ? el.clientHeight / 2 : 0);
      const k = Math.min(2.5, Math.max(0.2, v.k * f));
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
    });
  };
  const wheel = (e: RWheelEvent) => {
    const r = box.current!.getBoundingClientRect();
    zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
  };
  const down = (e: RPointerEvent) => {
    if ((e.target as HTMLElement).closest('button, .mm-node')) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.moved = true;
    touched.current = true;
    setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
  };
  const up = () => {
    drag.current = null;
  };
  const toggle = (line: number) =>
    setFolded((f) => {
      const next = new Set(f);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });
  const count = placed.length - 1;

  return (
    <div ref={layer} className="mm-layer" role="dialog" aria-label={`${title} as a mind map`}>
      <div className="mm-bar">
        <span className="mm-dot" aria-hidden="true" />
        <h2>{title}</h2>
        <span className="mm-sub">
          Mind map · {count} {count === 1 ? 'branch' : 'branches'}
        </span>
        <span className="mm-spacer" />
        <span className="mm-hint">Click a branch to go to it · drag to move · the dot folds</span>
        <button type="button" className="icon-button" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / 1.2)}>
          <Icon name="zoomOut" size={15} />
        </button>
        <button type="button" className="icon-button" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1.2)}>
          <Icon name="zoomIn" size={15} />
        </button>
        <button type="button" className="text-button" onClick={fit}>
          <Icon name="fit" size={14} /> Fit
        </button>
        <button type="button" className="text-button" onClick={() => setFolded(new Set(placed.filter((p) => p.depth === 1 && p.node.children.length).map((p) => p.node.line)))}>
          Fold all
        </button>
        <button type="button" className="text-button" disabled={!folded.size} onClick={() => setFolded(new Set())}>
          Open all
        </button>
        <button type="button" className="button small" onClick={closeMindMap}>
          <Icon name="close" size={13} /> Back to the note
        </button>
      </div>
      <div ref={box} className="mm-canvas" onWheel={wheel} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <svg className="mm-svg" width="100%" height="100%" aria-hidden="true">
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {placed.map((p) => p.parent && <path key={`e${p.node.line}`} className={`mm-edge b${(p.branch % BRANCHES) + 1} d${Math.min(p.depth, 3)}`} d={curve(p.parent, p)} />)}
          </g>
        </svg>
        <div className="mm-nodes" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          {placed.map((p) => (
            <div key={`n${p.node.line}`} className={`mm-node d${Math.min(p.depth, 3)} k-${p.node.kind}${p.depth ? ` b${(p.branch % BRANCHES) + 1}` : ''}${p.side < 0 ? ' is-left' : ''}`} style={{ left: p.x, top: p.y, width: p.w, height: p.h }}>
              <button type="button" className="mm-label" title={p.node.line >= 0 ? 'Go to this line' : 'Back to the note'} onClick={() => (p.node.line >= 0 ? onJump(p.node.line) : closeMindMap())}>
                {(p.node.kind === 'task' || p.node.kind === 'done') && <Icon name={p.node.kind === 'done' ? 'check' : 'task'} size={12} />}
                <span title={p.node.label}>{p.node.label}</span>
              </button>
              {p.depth > 0 && p.node.children.length > 0 && (
                <button type="button" className={`mm-fold${p.folded ? ' is-folded' : ''}`} aria-label={p.folded ? `Open (${p.hidden} more)` : 'Fold this branch'} title={p.folded ? `Open (${p.hidden} more)` : 'Fold'} onClick={() => toggle(p.node.line)}>
                  {p.folded ? p.hidden : ''}
                </button>
              )}
            </div>
          ))}
        </div>
        {count === 0 && (
          <div className="mm-empty">
            <p>This note has no headings or lists to map yet.</p>
          </div>
        )}
      </div>
      <span className="mm-path" hidden>
        {path}
      </span>
    </div>
  );
}
