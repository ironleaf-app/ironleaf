// What stands beside the chosen thing: its handles, and a slip with the few things done to it most. The rest is under
// More, which is the same menu as a right click. Both follow the paper without being drawn again.

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { plural } from '../../../../../shared/words';
import { Icon } from '../../../components/Icon';
import { openMenu } from '../../../components/Menu';
import { bounds, edgePath, HANDLES, type Rect, type Side } from '../../../views/canvas/geometry';
import { isInk } from '../../../views/canvas/ink';
import { cardTitle } from '../../../views/canvas/cardText';
import { edgeLineStyle, framesInOrder, isFrame, isFreeText, isShape, isSticky, isTable, nodeMeta, nodeRotation, type TextAlign, type TextSize } from '../../../views/canvas/whiteboard/model';
import { Btn, Tool } from '../../kit/parts';
import { useCanvas, type Canvas } from './board';
import { arrange, canOpen, colour, editKind, open, present, remove, style, write } from './changing';
import { join, stretch, turn } from './hands';
import { edgeEnds, INKS, inkOf, locked, PAPERS, paperOf, type CNode } from './look';
import { arrangeMenu, cardMenu, lineMenu, stickyMenu } from './menus';
import { isBoundCard } from './projects';
import type { Viewer } from './view';

/** One row of colours, as paper or as ink; '' is plain. */
export function Colours({ of, value, onPick, plain = 'Plain' }: { of: 'paper' | 'ink'; value?: string; onPick(next: string): void; plain?: string }) {
  const paint = of === 'paper' ? paperOf : inkOf;
  return (
    <span className="cv-colours" role="group" aria-label={of === 'paper' ? 'Paper' : 'Ink'} data-of={of}>
      {[['', plain] as const, ...(of === 'paper' ? PAPERS : INKS)].map(([k, name]) => <button key={k} type="button" title={name} aria-label={name} aria-pressed={(value ?? '') === k} style={{ ['--c' as string]: paint(k) }} onClick={() => onPick(k)} />)}
    </span>
  );
}
export const Text = ({ on, name, children, onClick }: { on?: boolean; name: string; children: ReactNode; onClick(): void }) => <button type="button" className="d-tool cv-word" title={name} aria-label={name} aria-pressed={on} onClick={onClick}>{children}</button>;

const SIZES: [TextSize, string][] = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Extra large']];
const SIDES: [TextAlign, string][] = [['left', 'Left'], ['centre', 'Middle'], ['right', 'Right']];

/** The second row: what a shape or words look like. */
function Look({ c, nodes }: { c: Canvas; nodes: CNode[] }) {
  const m = nodeMeta(nodes[0]);
  const shapes = nodes.every(isShape);
  const words = nodes.every((n) => isShape(n) || isFreeText(n) || isSticky(n));
  const free = nodes.every(isFreeText);
  const sticky = nodes.every(isSticky);
  const plain = <Colours of={free ? 'ink' : 'paper'} value={nodes[0].color} onPick={(k) => colour(c, k || (sticky ? '3' : undefined))} plain={free ? 'Black ink' : 'Plain paper'} />;
  if (!words) return <p>{plain}</p>;
  return (
    <>
      {shapes ? (
        <>
          <p><small>Fill</small><Colours of="paper" value={m?.fillMode === 'none' ? undefined : m?.fill === 'surface' ? '' : m?.fill} onPick={(k) => style(c, { fill: k || 'surface', fillMode: m?.fillMode === 'none' ? 'soft' : (m?.fillMode ?? 'soft') }, { color: k || undefined })} /><Text on={m?.fillMode === 'solid'} name="Full colour" onClick={() => style(c, { fillMode: m?.fillMode === 'solid' ? 'soft' : 'solid' })}>Full</Text><Text on={m?.fillMode === 'none'} name="No fill" onClick={() => style(c, { fillMode: m?.fillMode === 'none' ? 'soft' : 'none' })}>None</Text></p>
          <p><small>Line</small><Colours of="ink" value={m?.stroke === 'default' ? '' : m?.stroke} onPick={(k) => style(c, { stroke: k || 'default' })} plain="Plain ink" /><Text on={m?.strokeStyle === 'dashed'} name="Dashed line" onClick={() => style(c, { strokeStyle: m?.strokeStyle === 'dashed' ? 'solid' : 'dashed' })}>Dashed</Text><Text on={m?.stroke === 'none'} name="No line" onClick={() => style(c, { stroke: m?.stroke === 'none' ? 'default' : 'none' })}>None</Text></p>
        </>
      ) : <p><small>{free ? 'Ink' : 'Paper'}</small>{plain}</p>}
      <p>
        <small>Words</small>
        {SIZES.map(([k, name]) => <Text key={k} on={m?.textSize === k} name={`${name} words`} onClick={() => style(c, { textSize: k })}>{k === 'xl' ? 'XL' : k === 's' ? 'S' : k === 'm' ? 'M' : 'L'}</Text>)}
        {!sticky && <><i />{SIDES.map(([k, name]) => <Text key={k} on={(m?.textAlign ?? (free ? 'left' : 'centre')) === k} name={`Words to the ${name.toLowerCase()}`} onClick={() => style(c, { textAlign: k })}>{name}</Text>)}<i /><Text on={!!m?.bold} name="Bold" onClick={() => style(c, { bold: !m?.bold || undefined })}><b>Bold</b></Text></>}
      </p>
    </>
  );
}

/** Keeps a frame round something on the paper, and the slip beside it, as the paper moves. */
export function usePlaced(view: Viewer, box: Rect | null, frame: RefObject<HTMLElement | null>, slip: RefObject<HTMLElement | null>, room = 14) {
  useLayoutEffect(() => {
    if (!box) return;
    const place = () => {
      const { x, y, k } = view.at;
      const r = { x: box.x * k + x, y: box.y * k + y, width: box.width * k, height: box.height * k };
      if (frame.current) Object.assign(frame.current.style, { transform: `translate(${r.x}px, ${r.y}px)`, width: `${r.width}px`, height: `${r.height}px` });
      const el = slip.current;
      if (!el) return;
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      const above = r.y - h - room;
      const below = r.y + r.height + 14;
      const top = above > 8 ? above : below + h < view.size.height - 64 ? below : Math.max(8, Math.min(view.size.height - h - 72, r.y + 10));
      el.style.transform = `translate(${Math.round(Math.max(8, Math.min(view.size.width - w - 8, r.x + r.width / 2 - w / 2)))}px, ${Math.round(top)}px)`;
    };
    place();
    return view.on(place);
  });
}

export function Beside({ c }: { c: Canvas }) {
  const board = useCanvas(c, (s) => s.board);
  const chosen = useCanvas(c, (s) => s.chosen);
  const hide = useCanvas(c, (s) => s.presenting !== null || !!s.box || !!s.linking || !!s.naming || !!s.editing || s.thread !== null);
  const drawing = useCanvas(c, (s) => s.tool !== 'select' && s.tool !== 'hand');
  const [more, setMore] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const slip = useRef<HTMLDivElement>(null);
  const nodes = board && chosen.size ? board.nodes.filter((n) => chosen.has(n.id)) : [];
  const edge = !nodes.length && chosen.size === 1 ? board?.edges.find((e) => chosen.has(e.id)) : undefined;
  const one = nodes.length === 1 ? nodes[0] : undefined;
  const ends = edge && c.node(edge.fromNode) && c.node(edge.toNode) ? edgeEnds(edge, c.node(edge.fromNode)!, c.node(edge.toNode)!) : null;
  const mid = ends && edgePath(ends.a, ends.as, ends.b, ends.bs, edgeLineStyle(edge!)).mid;
  const box: Rect | null = nodes.length ? bounds(nodes) : mid ? { ...mid, width: 0, height: 0 } : null;
  const show = !!box && !hide && !drawing;

  usePlaced(c.view, show ? box : null, frame, slip, one && canTurn(one) ? 38 : 14);
  if (!show || !box) return null;
  const can = c.canEdit;
  const held = nodes.length > 0 && nodes.every(locked);
  const menu = (at: HTMLElement) => openMenu(at, edge ? lineMenu(c, edge) : cardMenu(c, nodes[0]));
  const styled = can && nodes.length > 0 && !held && !nodes.some((n) => isBoundCard(n) || isTable(n) || n.neuralvault);
  const inky = nodes.length > 0 && nodes.every(isInk);
  return (
    <>
      {nodes.length > 0 && (
        <div ref={frame} className="cv-round" data-locked={held || undefined} style={{ ['--turn' as string]: one && nodeRotation(one) ? `${nodeRotation(one)}deg` : undefined }}>
          {can && !held && HANDLES.map((h) => <i key={h} data-side={h} onPointerDown={(e) => stretch(c, e, h)} />)}
          {can && one && !held && one.type !== 'group' && !isInk(one) && (['top', 'right', 'bottom', 'left'] as Side[]).map((side) => <button key={side} type="button" tabIndex={-1} data-join={side} title="Draw an arrow from here" aria-label={`Draw an arrow from its ${side}`} onPointerDown={(e) => join(c, e, one, side)} />)}
          {can && one && canTurn(one) && <button type="button" tabIndex={-1} data-turn title="Turn it (Shift goes in steps)" aria-label="Turn it" onPointerDown={(e) => turn(c, e, one)}><Icon name="refresh" size={15} /></button>}
        </div>
      )}
      <div ref={slip} className="cv-slip cv-beside" role="toolbar" aria-label={edge ? 'This line' : one ? cardTitle(one) || 'This card' : plural(nodes.length, 'thing')} onKeyDown={walk}>
        <div>
          {edge && can && <><Btn kind="quiet" onClick={() => c.set({ naming: edge.id })}>{edge.label ? 'Rename' : 'Name it'}</Btn><Colours of="ink" value={edge.color} onPick={(k) => colour(c, k || undefined)} /></>}
          {inky && can && <Colours of={nodes.every((n) => (n.nvInk as { tool?: string })?.tool === 'highlighter') ? 'paper' : 'ink'} value={nodes[0].color} onPick={(k) => colour(c, k || undefined)} />}
          {held && can && <Btn kind="quiet" onClick={() => c.change({ type: 'update-nodes', patches: nodes.map((n) => ({ id: n.id, patch: { nvLocked: undefined } })) })}>Unlock</Btn>}
          {one && canOpen(one) && <Btn kind="quiet" onClick={() => open(c, one)}>Open</Btn>}
          {one && can && editKind(one) && <Btn kind="quiet" onClick={() => write(c, one)}>Write</Btn>}
          {one && isFrame(one) && <Btn kind="quiet" onClick={() => present(c, framesInOrder(board!).findIndex((f) => f.id === one.id))}>Present</Btn>}
          {one && can && isTable(one) && <><Btn kind="quiet" onClick={() => c.change({ type: 'table-edit', id: one.id, action: 'add-row' })}>Add a row</Btn><Btn kind="quiet" onClick={() => c.change({ type: 'table-edit', id: one.id, action: 'add-col' })}>Add a column</Btn></>}
          {nodes.length > 1 && can && <><Btn kind="quiet" onClick={() => arrange(c, 'tidy')}>Tidy up</Btn><Btn kind="quiet" onClick={(e) => openMenu(e.currentTarget, arrangeMenu(c))}>Arrange</Btn></>}
          {nodes.length > 1 && can && nodes.every(isSticky) && <Btn kind="quiet" onClick={(e) => openMenu(e.currentTarget, stickyMenu(c, true))}>Stickies</Btn>}
          {styled && !inky && <Tool icon="palette" name="Colour and look" aria-pressed={more} aria-expanded={more} onClick={() => setMore(!more)} />}
          {can && !held && <Tool icon="trash" name="Delete" onClick={() => remove(c)} />}
          <Tool icon="more" name="More" onClick={(e) => menu(e.currentTarget)} />
        </div>
        {more && styled && !inky && <div className="cv-look"><Look c={c} nodes={nodes} /></div>}
      </div>
    </>
  );
}
const canTurn = (n: CNode) => !n.neuralvault && n.type !== 'group' && !isTable(n) && !isInk(n) && !locked(n);

/** Left and Right go along a row of tools. */
export function walk(e: React.KeyboardEvent<HTMLElement>) {
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (!step || (e.target as Element).closest('input')) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')];
  const at = all.indexOf(document.activeElement as HTMLElement);
  e.preventDefault();
  e.stopPropagation();
  all[(at + step + all.length) % all.length]?.focus();
}
