// A note as a mind map, laid over the note: its title in the middle, its headings and lists as branches to both sides.
// Press a branch to go to its line; the mark at a branch's end folds it. Arrows walk the branches.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { labelWidth, layoutMap, mindTree, type MapNode, type PlacedNode } from '../../../shared/mind-map';
import { plural } from '../../../shared/words';
import { Icon } from '../components/Icon';
import { Btn } from '../desk/kit/parts';
import { pan, twoFingers, wheel, type OnPaper } from '../desk/sheets/canvas/hands';
import { Corner } from '../desk/sheets/canvas/Tools';
import { Viewer } from '../desk/sheets/canvas/view';
import { factWords } from '../desk/words';
import { closeMindMap } from '../state/mindMap';

/** The rows stand this much further apart than they are laid out, so a long branch can take two lines. */
const ROOM = 1.3;
const INKS = ['green', 'blue', 'orange', 'red', 'violet', 'ink'];

/** Each label's width in the hand it is drawn in: short ones on one line, long ones on two, never cut. */
function measurer(): (label: string, depth: number) => number {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return labelWidth;
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const fonts = [`600 ${token('--f-5')} ${token('--head')}`, `600 ${token('--f-3')} ${token('--head')}`, `400 ${token('--f-3')} ${token('--prose')}`];
  return (label, depth) => {
    ctx.font = fonts[Math.min(depth, 2)];
    const w = ctx.measureText(label).width;
    return Math.ceil(Math.max(Math.min(w + 2, depth ? 190 : 320), (w / 2) * 1.16) + (depth === 0 ? 36 : 16));
  };
}

/** The same branches with their days said in words. */
const said = (n: MapNode): MapNode => ({ ...n, label: factWords(n.label), children: n.children.map(said) });

function curve(a: PlacedNode, b: PlacedNode): string {
  const ax = b.side > 0 ? a.x + a.w : a.x;
  const bx = b.side > 0 ? b.x : b.x + b.w;
  const [ay, by] = [a, b].map((n) => n.y + n.h / 2);
  const mx = (ax + bx) / 2;
  return `M${ax},${ay} C${mx},${ay} ${mx},${by} ${bx},${by}`;
}

/** The branch an arrow goes to: out and back along a branch, up and down among those the same way out. */
function towards(key: string, at: PlacedNode, all: PlacedNode[]): PlacedNode | null | undefined {
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const row = all.filter((n) => n.depth === at.depth && n.side === at.side).sort((a, b) => a.y - b.y);
    return row[row.indexOf(at) + (key === 'ArrowDown' ? 1 : -1)];
  }
  const way = key === 'ArrowRight' ? 1 : -1;
  if (at.side === -way) return at.parent;
  const out = all.filter((n) => n.parent === at && n.side === way);
  return out[Math.floor((out.length - 1) / 2)];
}

export function MindMapView({ title, text, onJump }: { path: string; title: string; text: string; onJump(line: number): void }) {
  const [folded, setFolded] = useState<ReadonlySet<number>>(new Set());
  const [at, setAt] = useState(-1);
  const layer = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const paper = useRef<OnPaper>({ view: new Viewer(36), gesture: null });
  const { view } = paper.current;
  const measure = useMemo(measurer, []);
  const tree = useMemo(() => said(mindTree(text, title)), [text, title]);
  const placed = useMemo(() => layoutMap(tree, folded, measure).map((n) => Object.assign(n, { y: n.y * ROOM })), [tree, folded, measure]);
  const all = useRef(placed);
  all.current = placed;
  const things = () => all.current.map((n) => ({ x: n.x, y: n.y, width: n.w, height: n.h }));
  const inks = useMemo(() => new Map(placed.filter((n) => n.depth === 1).map((n, i) => [n.branch, INKS[i % INKS.length]])), [placed]);

  useLayoutEffect(() => {
    const el = surface.current!;
    const turned = (e: WheelEvent) => wheel(paper.current, e);
    el.addEventListener('wheel', turned, { passive: true });
    const offs = [view.attach(el, world.current!, dots.current!), twoFingers(paper.current, el), () => el.removeEventListener('wheel', turned)];
    view.fit(things());
    return () => offs.forEach((off) => off());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // From the note's words to the first branch, and back to them.
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    const page = layer.current!.closest('.d-sheet-body') ?? document;
    requestAnimationFrame(() => layer.current?.querySelector<HTMLElement>('[data-line="-1"]')?.focus({ preventScroll: true }));
    const key = (e: KeyboardEvent) => e.key === 'Escape' && closeMindMap();
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      const back = was?.isConnected && was !== document.body ? was : page.querySelector<HTMLElement>('.cm-content');
      requestAnimationFrame(() => back?.focus({ preventScroll: true }));
    };
  }, []);

  const go = (n: PlacedNode | null | undefined) => {
    if (!n) return;
    setAt(n.node.line);
    requestAnimationFrame(() => layer.current?.querySelector<HTMLElement>(`[data-line="${n.node.line}"]`)?.focus({ preventScroll: true }));
    const { x, y, width, height } = view.seen(-0.08);
    const dx = Math.min(0, n.x - x) || Math.max(0, n.x + n.w - x - width);
    const dy = Math.min(0, n.y - y) || Math.max(0, n.y + n.h - y - height);
    if (dx || dy) view.pan(-dx * view.at.k, -dy * view.at.k, true);
  };
  const fold = (n: PlacedNode) => {
    const next = new Set(folded);
    if (!next.delete(n.node.line)) next.add(n.node.line);
    setFolded(next);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const n = placed.find((p) => p.node.line === at);
    const does: Record<string, () => void> = { '+': () => view.zoom(1.25, undefined, undefined, true), '=': () => view.zoom(1.25, undefined, undefined, true), '-': () => view.zoom(0.8, undefined, undefined, true), '0': () => view.fit(things(), true) };
    if (n && e.key.startsWith('Arrow')) does[e.key] = () => (n.folded && e.key === (n.side > 0 ? 'ArrowRight' : 'ArrowLeft') ? fold(n) : go(towards(e.key, n, placed)));
    if (n?.node.children.length && n.depth) does[' '] = () => fold(n);
    if (!does[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    does[e.key]();
  };

  const branches = placed.length - 1;
  const canFold = placed.filter((n) => n.depth === 1 && n.node.children.length && !n.folded).map((n) => n.node.line);
  return (
    <div ref={layer} className="cv cv-mind" role="dialog" aria-label={`${title} as a mind map`} data-own-keys data-own-zoom onKeyDown={keys}>
      <header>
        <p className="d-lede">{branches ? `${plural(branches, 'branch', 'branches')}. Press one to go to its line.` : 'This note has no headings or lists to map yet.'}</p>
        <Btn kind="quiet" disabled={!folded.size && !canFold.length} onClick={() => setFolded(folded.size ? new Set() : new Set(canFold))}>{folded.size ? 'Open them all' : 'Fold them all'}</Btn>
        <Btn onClick={closeMindMap}>Back to the note</Btn>
      </header>
      <div className="cv-room">
        <div ref={surface} className="cv-surface" onPointerDown={(e) => (e.button === 0 || e.button === 1) && !(e.target as Element).closest('button') && pan(paper.current, e)}>
          <div ref={dots} className="cv-dots" />
          <div ref={world} className="cv-world">
            <svg width="1" height="1" aria-hidden="true">{placed.map((n) => n.parent && <path key={n.node.line} data-depth={Math.min(n.depth, 3)} style={{ stroke: `var(--draw-${inks.get(n.branch)})` }} d={curve(n.parent, n)} />)}</svg>
            {placed.map((n) => (
              <div key={n.node.line} className="cv-branch" data-depth={Math.min(n.depth, 2)} data-left={n.side < 0 || undefined} style={{ width: n.w, height: n.h, translate: `${n.x}px ${n.y}px`, ['--c' as string]: `var(--draw-${inks.get(n.branch)})` }}>
                <button type="button" data-line={n.node.line} data-done={n.node.kind === 'done' || undefined} tabIndex={n.node.line === at ? 0 : -1} aria-expanded={n.depth && n.node.children.length ? !n.folded : undefined} title={n.node.line >= 0 ? 'Go to this line' : 'Back to the note'} onFocus={() => setAt(n.node.line)} onClick={() => (n.node.line >= 0 ? onJump(n.node.line) : closeMindMap())}>
                  {(n.node.kind === 'task' || n.node.kind === 'done') && <Icon name={n.node.kind === 'done' ? 'check' : 'task'} size={13} />}
                  <span>{n.node.label}</span>
                </button>
                {n.depth > 0 && n.node.children.length > 0 && <button type="button" className="cv-fold" tabIndex={-1} aria-label={n.folded ? `Open ${n.hidden} more` : 'Fold this branch'} title={n.folded ? `Open ${n.hidden} more` : 'Fold it (Space)'} onClick={() => fold(n)}>{n.folded ? `+${n.hidden}` : '−'}</button>}
              </div>
            ))}
          </div>
        </div>
        <Corner view={view} all={things} chosen={() => []} name="map" />
      </div>
    </div>
  );
}
