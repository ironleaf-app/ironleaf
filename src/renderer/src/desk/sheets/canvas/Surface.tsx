// The paper and everything on it. Moving and zooming change one transform (view.ts); this draws again only when the
// canvas changes or the window has gone past what is drawn, and then only what is in it and a little way round it.

import { memo, startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { wikilinkFromClick } from '../../../lib/markdownRender';
import * as A from '../../../state/actions';
import { CardEditor } from '../../../views/canvas/CardEditor';
import { cardTitle } from '../../../views/canvas/cardText';
import { edgePath, type LineStyle, type Point, type Rect, type Side } from '../../../views/canvas/geometry';
import { centreLine, inkData, inkShape } from '../../../views/canvas/ink';
import { fitGroupLabels, levels, OVERVIEW_BELOW, styleZoom, type LabelFit } from '../../../views/canvas/navigation';
import { edgeIsDashed, edgeLineStyle, isFrame, nodeRotation } from '../../../views/canvas/whiteboard/model';
import { visibleBoard } from '../../../views/canvas/whiteboard/viewport';
import { isEnterKey } from '../../../lib/enterKey';
import { Tool } from '../../kit/parts';
import { addCard, drop, TAKES } from './adding';
import { useCanvas, type Canvas, type Editing } from './board';
import { enter, finish, rename, typed } from './changing';
import { ALWAYS, Face, kindOf, PlainWords, Shape, Sticky, TypeIn, useHeld } from './faces';
import { placeRing, press, thingAt, twoFingers, wheel } from './hands';
import { edgeEnds, endOf, inkOf, paperOf, portOf, type CEdge, type CNode } from './look';
import { onContextMenu } from './menus';
import { ADDABLE, addToSection, editableWords, type Addable } from './projects';
import { Pins } from './Together';

// ── A card ──

function Edit({ c, node, kind }: { c: Canvas; node: CNode; kind: Editing }) {
  const change = (text: string, height: number) => typed(c, node, text, height);
  const done = (text: string) => finish(c, node, text);
  const box = <TypeIn node={node} onChange={change} onDone={done} />;
  const face = kindOf(node);
  if (face === 'shape') return <Shape node={node}>{box}</Shape>;
  if (face === 'words') return <PlainWords node={node}>{box}</PlainWords>;
  if (face === 'sticky') return <Sticky node={node}>{box}</Sticky>;
  return <CardEditor source={kind === 'note' ? { kind, path: node.file! } : { kind: 'text', text: kind === 'bound' ? editableWords(node)! : (node.text ?? '') }} from={c.path} singleLine={kind === 'bound' && node.neuralvault?.part !== 'notes'} onChange={kind === 'text' ? change : undefined} onDone={done} />;
}

const Card = memo(function Card({ c, node, far, on, editing }: { c: Canvas; node: CNode; far: boolean; on: boolean; editing?: Editing }) {
  const kind = kindOf(node);
  const turned = nodeRotation(node);
  const ref = useRef<HTMLDivElement>(null);
  // Let go, a card shows its beginning again.
  useEffect(() => void (on || ref.current?.querySelector('.cv-in')?.scrollTo(0, 0)), [on]);
  return (
    <div ref={ref} className="cv-card" data-id={node.id} data-kind={kind} data-on={on || undefined} data-writing={editing} data-far={(far && !ALWAYS.has(kind)) || undefined} data-coloured={!!paperOf(node.color) || undefined} style={{ width: node.width, height: kind === 'table' ? undefined : node.height, translate: `${node.x}px ${node.y}px`, rotate: turned ? `${turned}deg` : undefined, ['--paper' as string]: paperOf(node.color) }}>
      {editing ? <Edit c={c} node={node} kind={editing} /> : far && !ALWAYS.has(kind) ? <b>{cardTitle(node)}</b> : <Face c={c} node={node} />}
    </div>
  );
});

// ── Groups and frames ──

function Name({ value, onDone, name }: { value: string; onDone(next: string): void; name: string }) {
  return (
    <input
      autoFocus
      defaultValue={value}
      aria-label={name}
      placeholder={name}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => onDone(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') e.currentTarget.value = value;
        if (isEnterKey(e) || e.key === 'Escape') e.currentTarget.blur();
      }}
    />
  );
}
const Group = memo(function Group({ c, node, on, naming, fit }: { c: Canvas; node: CNode; on: boolean; naming: boolean; fit?: LabelFit }) {
  const b = node.neuralvault;
  const held = useHeld(c, node);
  const section = b?.part === 'group' && c.canEdit && b.section in ADDABLE ? (b.section as Addable) : null;
  return (
    <section className="cv-group" data-id={node.id} data-kind={isFrame(node) ? 'frame' : 'group'} data-on={on || undefined} style={{ width: node.width, height: node.height, translate: `${node.x}px ${node.y}px`, ['--line' as string]: inkOf(node.color), ['--paper' as string]: paperOf(node.color) }}>
      {(naming || fit?.place !== 'none') && (
        <header data-name data-place={naming ? 'above' : (fit?.place ?? 'above')} style={{ scale: String(fit?.scale ?? 1), maxWidth: naming ? undefined : fit?.max }}>
          {naming ? <Name value={node.label ?? ''} name="Its name" onDone={(v) => rename(c, node.id, v)} /> : <b>{node.label || (isFrame(node) ? 'Frame' : 'Group')}</b>}
          {held !== null && <small>{held}</small>}
          {section && <Tool icon="plus" size={14} name={ADDABLE[section]} onClick={() => void addToSection(c, section)} />}
        </header>
      )}
    </section>
  );
});

// ── Lines ──

const OUT: Record<Side, [number, number]> = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
/** An arrowhead or a dot where a line ends; the line runs into the side it meets, or straight at it. */
function end(kind: string, at: Point, side: Side, from: Point, style: LineStyle): string {
  if (kind === 'dot') return `M${at.x - 5} ${at.y}a5 5 0 1 0 10 0a5 5 0 1 0 -10 0`;
  if (kind !== 'arrow') return '';
  const far = Math.hypot(from.x - at.x, from.y - at.y) || 1;
  const [x, y] = style === 'straight' ? [(from.x - at.x) / far, (from.y - at.y) / far] : OUT[side];
  return `M${at.x} ${at.y}L${at.x + x * 12 - y * 5.5} ${at.y + y * 12 + x * 5.5}L${at.x + x * 9} ${at.y + y * 9}L${at.x + x * 12 + y * 5.5} ${at.y + y * 12 - x * 5.5}Z`;
}
const Line = memo(function Line({ edge, from, to, on }: { edge: CEdge; from: CNode; to: CNode; on: boolean }) {
  const { a, as, b, bs } = edgeEnds(edge, from, to);
  const style = edgeLineStyle(edge);
  const { d } = edgePath(a, as, b, bs, style);
  const heads = end(endOf(edge, 'from'), a, as, b, style) + end(endOf(edge, 'to'), b, bs, a, style);
  return (
    <g className="cv-line" data-id={edge.id} data-on={on || undefined} style={{ color: inkOf(edge.color) }}>
      <path d={d} />
      <path d={d} data-dashed={edgeIsDashed(edge) || undefined} />
      {heads && <path d={heads} />}
    </g>
  );
});
const middle = (e: CEdge, from: CNode, to: CNode) => {
  const { a, as, b, bs } = edgeEnds(e, from, to);
  return edgePath(a, as, b, bs, edgeLineStyle(e)).mid;
};

// ── Ink ──

/** Each stroke's drawing, worked out once: moving a stroke keeps its points, so this stays. */
const drawn = new WeakMap<object, { d: string; hit: string; size: number; tool: string } | null>();
function strokeOf(n: CNode) {
  const key = n.nvInk as object | undefined;
  if (!key || typeof key !== 'object') return null;
  if (!drawn.has(key)) {
    const d = inkData(n);
    drawn.set(key, d && { d: inkShape(d).d, hit: centreLine(d.points), size: d.size, tool: d.tool });
  }
  return drawn.get(key)!;
}
const Stroke = memo(function Stroke({ node, on }: { node: CNode; on: boolean }) {
  const s = strokeOf(node);
  if (!s) return null;
  return (
    <g data-id={node.id} data-on={on || undefined} transform={`translate(${node.x} ${node.y})`}>
      <path d={s.d} data-tool={s.tool} strokeWidth={s.tool === 'highlighter' ? s.size : undefined} style={{ ['--ink-now' as string]: s.tool === 'highlighter' ? paperOf(node.color) : inkOf(node.color) }} />
      <path d={s.hit} strokeWidth={Math.max(14, s.size + 10)} />
    </g>
  );
});

// ── The paper ──

interface Window {
  seen: Rect;
  k: number;
}
const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
const NAME_PX = 8.4;

export const Surface = memo(function Surface({ c, card }: { c: Canvas; card?: string }) {
  const surface = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const live = useRef<SVGPathElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const board = useCanvas(c, (s) => s.board);
  const byId = useCanvas(c, (s) => s.byId);
  const chosen = useCanvas(c, (s) => (s.presenting === null ? s.chosen : NOTHING));
  const editing = useCanvas(c, (s) => s.editing);
  const naming = useCanvas(c, (s) => s.naming);
  const tool = useCanvas(c, (s) => s.tool);
  const presenting = useCanvas(c, (s) => s.presenting !== null);
  const linking = useCanvas(c, (s) => s.linking);
  const guides = useCanvas(c, (s) => s.guides);
  const box = useCanvas(c, (s) => s.box);
  const dropping = useCanvas(c, (s) => s.dropping);
  const [win, setWin] = useState<Window>(() => ({ seen: c.view.seen(0.6), k: c.view.at.k }));

  useLayoutEffect(() => {
    const el = surface.current!;
    const off = c.view.attach(el, world.current!, dots.current!);
    let now: Window = { seen: c.view.seen(0.6), k: c.view.at.k };
    setWin(now);
    const quiet = c.view.on((settled) => {
      const { k } = c.view.at;
      const flips = k < OVERVIEW_BELOW !== now.k < OVERVIEW_BELOW;
      const past = !inside(c.view.seen(), now.seen);
      if (!flips && !past && !(settled && (styleZoom(k) !== styleZoom(now.k) || k > now.k * 1.8))) return;
      now = { seen: c.view.seen(0.6), k };
      const next = now;
      startTransition(() => setWin(next));
    });
    const onWheel = (e: WheelEvent) => wheel(c, e);
    el.addEventListener('wheel', onWheel, { passive: true });
    const fingers = twoFingers(c, el);
    const close = c.open(card);
    return () => {
      close();
      fingers();
      el.removeEventListener('wheel', onWheel);
      quiet();
      off();
    };
    // `card` is only the first thing looked at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c]);

  const far = win.k < OVERVIEW_BELOW;
  const seen = useMemo(() => (board ? visibleBoard(board, byId, win.seen, chosen, editing?.id ?? naming) : null), [board, byId, win, chosen, editing, naming]);
  const names = useMemo(() => {
    if (!seen?.groups.length) return new Map<string, LabelFit>();
    return fitGroupLabels(seen.groups.map((g) => ({ id: g.id, x: g.x, y: g.y, width: g.width, height: g.height, natural: (g.label || 'Group').length * NAME_PX + (g.neuralvault ? 62 : 6), least: 72 })), [...seen.groups, ...seen.cards], win.k);
  }, [seen, win.k]);
  const isDoc = board?.neuralvault?.kind === 'doc';
  const lines = (seen?.edges ?? []).flatMap((e) => {
    const from = byId.get(e.fromNode);
    const to = byId.get(e.toNode);
    return from && to && !(isDoc && e.neuralvault?.auto === 'section') ? [{ e, from, to }] : [];
  });
  const from = linking && byId.get(linking.from);

  return (
    <div
      ref={surface}
      className="cv-surface"
      tabIndex={0}
      role="application"
      aria-label={`The canvas ${c.name}`}
      data-page-scroll
      data-tool={tool}
      data-presenting={presenting || undefined}
      data-far={far || undefined}
      data-dropping={dropping || undefined}
      onPointerDown={(e) => press(c, e, live.current, ring.current)}
      onPointerMove={(e) => {
        c.pointer = c.view.toWorld(e.clientX, e.clientY);
        if (tool === 'eraser') placeRing(c, ring.current, e);
      }}
      onPointerLeave={() => {
        c.pointer = null;
        if (ring.current) ring.current.hidden = true;
      }}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onClick={(e) => {
        const to = wikilinkFromClick(e);
        if (to === null) return;
        e.preventDefault();
        void A.openLink(to, thingAt(c, e.target).node?.file ?? c.path, e.ctrlKey || e.metaKey ? 'beside' : 'current');
      }}
      onDoubleClick={(e) => {
        if (tool !== 'select' || presenting || (e.target as Element).closest('button, a, input, textarea, .cm-editor')) return;
        const { node, edge } = thingAt(c, e.target);
        if (edge) return c.canEdit ? c.set({ naming: edge.id }) : undefined;
        if (node && (node.type !== 'group' || (e.target as Element).closest('[data-name]') || chosen.has(node.id))) return enter(c, node, e.ctrlKey || e.metaKey);
        if (c.canEdit) addCard(c, c.view.toWorld(e.clientX, e.clientY));
      }}
      onContextMenu={(e) => onContextMenu(c, e)}
      onDragOver={(e) => {
        if (!c.canEdit || !TAKES.some((t) => e.dataTransfer.types.includes(t))) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        if (!dropping) c.set({ dropping: true });
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && c.set({ dropping: false })}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        c.set({ dropping: false });
        void drop(c, e.dataTransfer, c.view.toWorld(e.clientX, e.clientY));
      }}
    >
      <div ref={dots} className="cv-dots" />
      <div ref={world} className="cv-world" style={{ ['--k' as string]: styleZoom(win.k), ['--name' as string]: levels(win.k).labelScale }}>
        {seen?.groups.map((n) => <Group key={n.id} c={c} node={n} on={chosen.has(n.id)} naming={naming === n.id} fit={names.get(n.id)} />)}
        <svg className="cv-lines" width="1" height="1" aria-hidden="true">
          {lines.map(({ e, from: f, to }) => <Line key={e.id} edge={e} from={f} to={to} on={chosen.has(e.id)} />)}
          {from && <path className="cv-line-new" d={edgePath(portOf(from, linking.side), linking.side, linking.to, 'left', 'straight').d} />}
        </svg>
        {seen?.cards.map((n) => <Card key={n.id} c={c} node={n} far={far} on={chosen.has(n.id)} editing={editing?.id === n.id ? editing.kind : undefined} />)}
        {!far && lines.map(({ e, from: f, to }) => {
          if (!e.label && naming !== e.id) return null;
          const at = middle(e, f, to);
          return <span key={e.id} className="cv-line-name" data-id={e.id} style={{ translate: `calc(${at.x}px - 50%) calc(${at.y}px - 50%)`, color: inkOf(e.color) }}>{naming === e.id ? <Name value={e.label ?? ''} name="Its name" onDone={(v) => rename(c, e.id, v)} /> : e.label}</span>;
        })}
        <svg className="cv-ink-all" width="1" height="1" aria-hidden="true">
          {seen?.ink.map((n) => <Stroke key={n.id} node={n} on={chosen.has(n.id)} />)}
          <path ref={live} />
          {guides.map((g, i) => <line key={i} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} />)}
        </svg>
        <Pins c={c} />
        {box && <div className="cv-box" data-kind={box.kind} style={{ width: box.width, height: box.height, translate: `${box.x}px ${box.y}px` }} />}
      </div>
      <div ref={ring} className="cv-ring" hidden />
      {board && !board.nodes.length && <p className="cv-empty">Double-click anywhere to write, or drop notes and pictures here.</p>}
    </div>
  );
});
const NOTHING: Set<string> = new Set();
