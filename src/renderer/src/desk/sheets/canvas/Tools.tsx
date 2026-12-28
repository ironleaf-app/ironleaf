// The tools at the foot of the paper, what the one in hand can do above them, the zoom in the corner, finding, and a
// small map for those who ask for one.

import { useEffect, useMemo, useRef, useState } from 'react';
import { openMenu } from '../../../components/Menu';
import { isEnterKey } from '../../../lib/enterKey';
import { formatHotkey } from '../../../lib/hotkeys';
import { cardTitle, cardWords } from '../../../views/canvas/cardText';
import { bounds, driftedAway, type Rect } from '../../../views/canvas/geometry';
import { HIGHLIGHT_SIZES, isInk, PEN_SIZES } from '../../../views/canvas/ink';
import { SHAPE_BY_KIND, SHAPE_LIST } from '../../../views/canvas/whiteboard/shapes';
import { Btn, Find, Tool } from '../../kit/parts';
import { LeftOut } from '../notebook/LeftOut';
import { addFile, addFromPc, addMenu } from './adding';
import { Colours, walk } from './Beside';
import { useCanvas, type Canvas, type Tool as Hand } from './board';
import { inkOf, paperOf } from './look';
import type { Viewer } from './view';

/** The hands' own marks, drawn like the rest of the icons. */
export const MARKS = {
  select: 'M6.2 3.8l12.3 7.6-5.5 1.5-2.7 5.2z',
  write: 'M5 6.5V4.8h14v1.7M12 4.8v14.4M9.2 19.2h5.6',
  card: 'M4.8 4.8h14.4v9.4l-5 5H4.8zM14.2 19.2v-5h5',
  line: 'M5 19L18.6 5.4M10.4 5.4h8.2v8.2',
  pen: 'M4.6 19.4l1.1-4.3L16 4.8a1.7 1.7 0 0 1 2.4 0l.8.8a1.7 1.7 0 0 1 0 2.4L8.9 18.3zM14.2 6.6l3.2 3.2',
  highlighter: 'M8.2 13.2l7.6-8.6 4 3.6-7.6 8.4-3.4.4zM8.8 17l-2.2 2.4H4.2l2.2-3.6M12 9l4 3.6',
  eraser: 'M9.4 19.4h10M4.9 13.9l8.6-8.6a1.7 1.7 0 0 1 2.4 0l3.3 3.3a1.7 1.7 0 0 1 0 2.4l-8.4 8.4H9.1l-4.2-4.2a.9.9 0 0 1 0-1.3zM9.3 9.5l5.7 5.7',
} as const;
export const Mark = ({ d, size = 19 }: { d: string; size?: number }) => <svg className="cv-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

const HANDS: [keyof typeof MARKS, string, string][] = [['select', 'Choose and move', 'V'], ['write', 'Write on the paper', 'T'], ['card', 'Card', 'N'], ['line', 'Arrow from one card to another', 'L'], ['pen', 'Pen', 'P'], ['eraser', 'Eraser', 'E']];

/** How thick: the line itself, drawn that thick. */
export const Widths = ({ of, value, onPick }: { of: readonly number[]; value: number; onPick(n: number): void }) => (
  <span className="cv-widths" role="group" aria-label="How thick">{of.map((n, i) => <button key={n} type="button" title={['Fine', 'Medium', 'Thick'][i + (of.length < 3 ? 1 : 0)]} aria-label={['Fine', 'Medium', 'Thick'][i + (of.length < 3 ? 1 : 0)]} aria-pressed={value === n} onClick={() => onPick(n)}><i style={{ height: Math.min(14, Math.max(1.5, n * (of.length < 3 ? 0.55 : 1))) }} /></button>)}</span>
);

function Options({ c, tool }: { c: Canvas; tool: Hand }) {
  const paper = useCanvas(c, (s) => s.paper);
  const shape = useCanvas(c, (s) => s.shape);
  const pen = useCanvas(c, (s) => s.pen);
  const marker = useCanvas(c, (s) => s.marker);
  if (tool === 'card') return <><Colours of="paper" value={paper} onPick={(k) => c.set({ paper: k })} plain="Plain paper" /><span className="cv-say">{paper ? 'A sticky' : 'A card'}: press where it goes</span></>;
  if (tool === 'shape') return <><span className="cv-shapes" role="group" aria-label="Shape">{SHAPE_LIST.map((s) => <button key={s.kind} type="button" className="d-tool" title={s.label} aria-label={s.label} aria-pressed={shape === s.kind} onClick={() => c.set({ shape: s.kind })}><Mark d={s.icon} /></button>)}</span></>;
  if (tool === 'pen' || tool === 'highlighter') {
    const own = tool === 'pen' ? pen : marker;
    const set = (patch: Partial<typeof own>) => c.set(tool === 'pen' ? { pen: { ...pen, ...patch } } : { marker: { ...marker, ...patch } });
    return (
      <>
        <button type="button" className="cv-pick" aria-pressed={tool === 'pen'} onClick={() => c.setTool('pen')}>Pen</button>
        <button type="button" className="cv-pick" aria-pressed={tool === 'highlighter'} onClick={() => c.setTool('highlighter')}>Highlighter</button>
        <i />
        <Colours of={tool === 'pen' ? 'ink' : 'paper'} value={own.colour} plain={tool === 'pen' ? 'Black ink' : 'Pencil grey'} onPick={(k) => set({ colour: k || undefined })} />
        <i />
        <Widths of={tool === 'pen' ? PEN_SIZES : HIGHLIGHT_SIZES} value={own.size} onPick={(size) => set({ size })} />
      </>
    );
  }
  const say: Partial<Record<Hand, string>> = { write: 'Press where the words go', line: 'Drag from one card to another', eraser: 'Rub over ink to take it off', frame: 'Drag a frame round what belongs together', comment: 'Press what you want to talk about' };
  return say[tool] ? <span className="cv-say">{say[tool]}</span> : null;
}

export function Tools({ c }: { c: Canvas }) {
  const tool = useCanvas(c, (s) => s.tool);
  const shape = useCanvas(c, (s) => s.shape);
  const undo = useCanvas(c, (s) => s.undo);
  const redo = useCanvas(c, (s) => s.redo);
  const paper = useCanvas(c, (s) => s.paper);
  const pen = useCanvas(c, (s) => s.pen.colour);
  const pick = (t: Hand) => c.setTool(tool === t && t !== 'select' ? 'select' : t, false);
  const now = tool === 'highlighter' ? 'pen' : tool;
  if (!c.canEdit) return null;
  return (
    <div className="cv-foot">
      <LeftOut path={c.path} />
      {tool !== 'select' && tool !== 'hand' && <div className="cv-slip cv-options" role="toolbar" aria-label="How it works" onKeyDown={walk}><Options c={c} tool={tool} /></div>}
      <div className="cv-slip cv-tools" role="toolbar" aria-label="Tools" onKeyDown={walk}>
        {HANDS.map(([t, name, key]) => <button key={t} type="button" className="d-tool" title={`${name} (${key})`} aria-label={name} aria-pressed={now === t} data-hand={t} style={t === 'card' ? { ['--c' as string]: paperOf(paper) } : t === 'pen' ? { ['--c' as string]: inkOf(pen) } : undefined} onClick={() => pick(t)}><Mark d={MARKS[t === 'pen' && tool === 'highlighter' ? 'highlighter' : t]} /></button>)}
        <Tool icon="image" size={18} name="Picture" onClick={(e) => openMenu(e.currentTarget, [{ label: 'From this PC…', run: () => addFromPc(c) }, { label: 'From your notes…', run: () => void addFile(c, 'media') }])} />
        {!['select', 'hand', 'write', 'card', 'line', 'pen', 'highlighter', 'eraser'].includes(tool) && <button type="button" className="d-tool" aria-pressed title="The tool in hand" aria-label="The tool in hand" onClick={() => c.setTool('select')}>{tool === 'shape' ? <Mark d={SHAPE_BY_KIND[shape].icon} /> : tool === 'frame' ? 'Frame' : 'Comment'}</button>}
        <Tool icon="plus" size={18} name="Anything else" onClick={(e) => openMenu(e.currentTarget, addMenu(c))} />
        <i />
        <Tool icon="undo" size={17} name={`Undo (${formatHotkey('Mod+Z')})`} disabled={!undo} onClick={c.undo} />
        <Tool icon="undo" size={17} className="cv-again" name={`Do it again (${formatHotkey('Mod+Shift+Z')})`} disabled={!redo} onClick={c.redo} />
      </div>
    </div>
  );
}

/** How big it is, and all of it. When everything has drifted off, the way back. */
export function Corner({ view, all, chosen, name }: { view: Viewer; all(): Rect[]; chosen(): Rect[]; name: string }) {
  const words = useRef<HTMLButtonElement>(null);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    let was = '';
    const say = (settled: boolean) => {
      const now = `${Math.round(view.at.k * 100)}%`;
      if (words.current && was !== now) words.current.textContent = was = now;
      if (settled) setLost(!!all().length && driftedAway(all(), view.at, view.size));
    };
    say(false);
    return view.on(say);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  const fit = () => view.fit(all(), true);
  return (
    <div className="cv-corner">
      {lost && <Btn onClick={fit}>Back to your {name}</Btn>}
      <div className="cv-slip" role="toolbar" aria-label="How close" onKeyDown={walk}>
        <Tool icon="minus" name="Further away (−)" onClick={() => view.zoom(0.8, undefined, undefined, true)} />
        <button ref={words} type="button" className="d-tool cv-word" title="How close" onClick={(e) => openMenu(e.currentTarget, [
          { label: 'Show everything', icon: 'fit', hotkey: 'Shift+1', run: fit },
          { label: 'Show what’s chosen', icon: 'eye', hotkey: 'Shift+2', disabled: !chosen().length, run: () => view.fit(chosen(), true, 2) },
          { separator: true },
          ...[50, 100, 150, 200].map((n) => ({ label: `${n}%`, hotkey: n === 100 ? 'Shift+0' : undefined, run: () => view.zoomTo(n / 100) })),
        ])}>100%</button>
        <Tool icon="plus" name="Closer (+)" onClick={() => view.zoom(1.25, undefined, undefined, true)} />
        <Tool icon="fit" name="Show everything (Shift+1)" onClick={fit} />
      </div>
    </div>
  );
}

export function Finding({ c }: { c: Canvas }) {
  const finding = useCanvas(c, (s) => s.finding);
  const board = useCanvas(c, (s) => s.board);
  const words = finding?.words.trim().toLowerCase() ?? '';
  const hits = useMemo(() => (words && board ? board.nodes.filter((n) => !isInk(n) && cardWords(n).includes(words)) : []), [words, board]);
  const at = hits.length ? ((finding!.at % hits.length) + hits.length) % hits.length : 0;
  const now = hits[at]?.id;
  useEffect(() => {
    if (now) c.lookAt(now);
  }, [c, now]);
  if (!finding) return null;
  const go = (step: number) => c.set({ finding: { ...finding, at: at + step } });
  const shut = () => {
    c.set({ finding: null });
    c.focus();
  };
  return (
    <div className="cv-slip cv-find" role="search" onKeyDown={(e) => {
      e.stopPropagation();
      if (e.key === 'Escape') shut();
      else if (isEnterKey(e)) go(e.shiftKey ? -1 : 1);
      else return;
      e.preventDefault();
    }}>
      <Find value={finding.words} onChange={(v) => c.set({ finding: { words: v, at: 0 } })} placeholder="Find on this canvas" autoFocus />
      <span className="cv-say" aria-live="polite">{words && (hits.length ? `${at + 1} of ${hits.length}` : 'Nothing')}</span>
      <Tool icon="chevronUp" name="The one before" disabled={hits.length < 2} onClick={() => go(-1)} />
      <Tool icon="chevronDown" name="The next one" disabled={hits.length < 2} onClick={() => go(1)} />
      <Tool icon="close" name="Close" onClick={shut} />
    </div>
  );
}

const MAP = { width: 190, height: 124 };
/** All of it, small. Press or drag in it to go there. */
export function SmallMap({ c }: { c: Canvas }) {
  const board = useCanvas(c, (s) => s.board);
  const frame = useRef<SVGRectElement>(null);
  const box = useMemo(() => {
    const b = bounds(board?.nodes.length ? board.nodes : [{ x: 0, y: 0, width: 1000, height: 700 }]);
    const more = Math.max(b.width, b.height) * 0.12;
    return { x: b.x - more, y: b.y - more, width: b.width + more * 2, height: b.height + more * 2 };
  }, [board]);
  useEffect(() => {
    const place = () => {
      const r = c.view.seen();
      for (const k of ['x', 'y', 'width', 'height'] as const) frame.current?.setAttribute(k, String(r[k]));
    };
    place();
    return c.view.on(place);
  }, [c, box]);
  const go = (e: React.PointerEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM();
    if (!m || !(e.buttons & 1)) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const { size } = c.view;
    c.view.set((v) => ({ ...v, x: size.width / 2 - p.x * v.k, y: size.height / 2 - p.y * v.k }));
  };
  return (
    <svg className="cv-slip cv-map" {...MAP} viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} role="img" aria-label="The whole canvas, small" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={go}>
      {board?.nodes.map((n) => <rect key={n.id} x={n.x} y={n.y} width={n.width} height={n.height} data-kind={isInk(n) ? 'ink' : n.type} style={{ ['--paper' as string]: paperOf(n.color) }}><title>{cardTitle(n)}</title></rect>)}
      <rect ref={frame} data-kind="here" />
    </svg>
  );
}
