// A drawing: one sheet of ink, with the same tools and manner as a canvas. A slim row at its foot, the inks above the
// one in hand, what can be done with the chosen thing beside it, everything else in the menu.

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { COLOUR_WORDS, DRAW_COLOURS, elementSvg, type DrawColour, type DrawElement } from '../../../../shared/drawing';
import { openMenu, type MenuItem } from '../../components/Menu';
import { formatHotkey } from '../../lib/hotkeys';
import { ViewHeader } from '../../views/ViewHeader';
import { Btn, Tool as Button, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { Text, usePlaced, walk } from './canvas/Beside';
import { useCanvas, useKeysBack } from './canvas/board';
import { placeRing, twoFingers, wheel } from './canvas/hands';
import { Corner, Mark, MARKS, Widths } from './canvas/Tools';
import { Way } from './canvas/Way';
import { boxOf, Sketch, WIDTHS, type Tool } from './drawing/sketch';

const HANDS: [Tool, string, string, string][] = [
  ['select', 'Choose and move', 'V', MARKS.select], ['write', 'Write on the sheet', 'T', MARKS.write], ['pen', 'Pen', 'P', MARKS.pen], ['eraser', 'Eraser', 'E', MARKS.eraser],
  ['arrow', 'Arrow', 'A', MARKS.line], ['line', 'Straight line', 'L', 'M5 19L19 5'], ['rect', 'Box', 'R', 'M4.5 6.5h15v11h-15z'], ['ellipse', 'Round', 'O', 'M12 6c4.6 0 8 2.6 8 6s-3.4 6-8 6-8-2.6-8-6 3.4-6 8-6z'],
];

const Drawn = memo(({ el, by, going }: { el: DrawElement; by?: { x: number; y: number } | null; going?: boolean }) => {
  const __html = useMemo(() => elementSvg(el, 'css'), [el]);
  return <g data-going={going || undefined} transform={by ? `translate(${by.x} ${by.y})` : undefined} dangerouslySetInnerHTML={{ __html }} />;
});

function Paper({ s }: { s: Sketch }) {
  const surface = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const { ready, elements, chosen, tool, draft, box, by, going, words } = useCanvas(s, (x) => x);
  useLayoutEffect(() => {
    const el = surface.current!;
    const turned = (e: WheelEvent) => wheel(s, e);
    el.addEventListener('wheel', turned, { passive: true });
    const offs = [s.view.attach(el, world.current!, dots.current!), twoFingers(s, el), s.open(), () => el.removeEventListener('wheel', turned)];
    return () => offs.forEach((off) => off());
  }, [s]);
  return (
    <div ref={surface} className="cv-surface" tabIndex={0} role="application" data-tool={tool} data-page-scroll
      aria-label={`The drawing ${s.name}: ${elements.length === 1 ? 'one thing' : `${elements.length} things`} on it${chosen.size ? `, ${chosen.size} chosen` : ''}`}
      onPointerDown={(e) => s.press(e, ring.current)}
      onPointerMove={(e) => tool === 'eraser' && placeRing(s, ring.current, e)}
      onPointerLeave={() => ring.current && (ring.current.hidden = true)}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onDoubleClick={(e) => tool === 'select' && !(e.target as Element).closest('textarea') && s.write(s.chosen()[0], s.view.toWorld(e.clientX, e.clientY))}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(e, menuOf(s));
      }}
    >
      <div ref={dots} className="cv-dots" />
      <div ref={world} className="cv-world">
        <svg className="cv-ink-sheet" width="1" height="1" aria-hidden="true">
          {elements.map((el) => el.id !== words?.id && <Drawn key={el.id} el={el} by={by && chosen.has(el.id) ? by : null} going={going.has(el.id)} />)}
          {draft && <Drawn el={draft} />}
        </svg>
        {box && <div className="cv-box" data-kind="choose" style={{ width: box.w, height: box.h, translate: `${box.x}px ${box.y}px` }} />}
        {words && <textarea className="cv-written" autoFocus aria-label="Words on the drawing" value={words.text} rows={1} style={{ translate: `${words.x}px ${words.y}px`, fontSize: words.size, color: `var(--draw-${words.colour}, ${words.colour})` }} onChange={(e) => s.set({ words: { ...words, text: e.target.value } })} onBlur={s.keepWords} onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') s.set({ words: null });
          else if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          s.keepWords();
          s.focus();
        }} />}
      </div>
      <div ref={ring} className="cv-ring" hidden />
      {ready && !elements.length && !draft && !words && <p className="cv-empty">Draw with the pen, or take a shape from the foot of the sheet.</p>}
    </div>
  );
}

const Inks = ({ value, onPick }: { value: DrawColour; onPick(c: DrawColour): void }) => (
  <span className="cv-colours" role="group" aria-label="Ink" data-of="ink">{DRAW_COLOURS.map((k) => <button key={k} type="button" title={COLOUR_WORDS[k]} aria-label={COLOUR_WORDS[k]} aria-pressed={value === k} style={{ ['--c' as string]: `var(--draw-${k})` }} onClick={() => onPick(k)} />)}</span>
);

function Tools({ s }: { s: Sketch }) {
  const { tool, colour, width, fill, undo, redo } = useCanvas(s, (x) => x);
  if (!s.canEdit) return null;
  return (
    <div className="cv-foot">
      {!['select', 'hand', 'eraser'].includes(tool) && (
        <div className="cv-slip cv-options" role="toolbar" aria-label="How it draws" onKeyDown={walk}>
          <Inks value={colour} onPick={(c) => s.look({ colour: c })} /><i />
          <Widths of={WIDTHS} value={width} onPick={(n) => s.look({ width: n })} />
          {(tool === 'rect' || tool === 'ellipse') && <><i /><Text on={fill} name="Filled in" onClick={() => s.look({ fill: !fill })}>Filled in</Text></>}
        </div>
      )}
      <div className="cv-slip cv-tools" role="toolbar" aria-label="Tools" onKeyDown={walk}>
        {HANDS.map(([t, name, key, d]) => <button key={t} type="button" className="d-tool" title={`${name} (${key})`} aria-label={name} aria-pressed={tool === t} data-hand={t} style={{ ['--c' as string]: `var(--draw-${colour})` }} onClick={() => s.setTool(t, false)}><Mark d={d} /></button>)}
        <i />
        <Button icon="undo" size={17} name={`Undo (${formatHotkey('Mod+Z')})`} disabled={!undo} onClick={s.undo} />
        <Button icon="undo" size={17} className="cv-again" name={`Do it again (${formatHotkey('Mod+Shift+Z')})`} disabled={!redo} onClick={s.redo} />
      </div>
    </div>
  );
}

function Beside({ s }: { s: Sketch }) {
  const { elements, chosen, by, box, going, words } = useCanvas(s, (x) => x);
  const frame = useRef<HTMLDivElement>(null);
  const slip = useRef<HTMLDivElement>(null);
  const on = elements.filter((el) => chosen.has(el.id));
  const round = on.length && !by && !box && !words && !going.size ? boxOf(on) : null;
  usePlaced(s.view, round, frame, slip);
  if (!round) return null;
  const [one] = on;
  const width = one.kind === 'text' ? WIDTHS[[16, 22, 32].indexOf(one.size)] : one.width;
  return (
    <>
      <div ref={frame} className="cv-round" data-plain />
      {s.canEdit && (
        <div ref={slip} className="cv-slip cv-beside" role="toolbar" aria-label={on.length === 1 ? 'The chosen thing' : `${on.length} things`} onKeyDown={walk}>
          <div>
            {on.length === 1 && one.kind === 'text' && <Btn kind="quiet" onClick={() => s.write(one)}>Write</Btn>}
            <Inks value={one.colour} onPick={(c) => s.look({ colour: c })} />
            <Widths of={WIDTHS} value={width} onPick={(n) => s.look({ width: n })} />
            {on.every((el) => el.kind === 'rect' || el.kind === 'ellipse') && <Text on={'fill' in one && one.fill} name="Filled in" onClick={() => s.look({ fill: !('fill' in one && one.fill) })}>Filled in</Text>}
            <Button icon="trash" name="Delete" onClick={s.remove} />
            <Button icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, menuOf(s))} />
          </div>
        </div>
      )}
    </>
  );
}

function menuOf(s: Sketch): MenuItem[] {
  const some = s.state.chosen.size > 0;
  return [
    ...(some && s.canEdit ? [
      { label: 'Duplicate', icon: 'copy' as const, hotkey: 'Mod+D', run: s.duplicate },
      { label: 'Order', icon: 'layers' as const, submenu: [{ label: 'To the front', run: () => s.order(true) }, { label: 'To the back', run: () => s.order(false) }] },
      { label: 'Delete', icon: 'trash' as const, hotkey: 'Delete', danger: true, run: s.remove },
      { separator: true as const },
    ] : []),
    { label: 'Choose everything', icon: 'check', hotkey: 'Mod+A', run: () => s.set({ tool: 'select', chosen: new Set(s.state.elements.map((el) => el.id)) }) },
    { label: 'Show everything', icon: 'fit', hotkey: 'Shift+1', run: () => s.fit() },
    { separator: true },
    { label: 'Turn the handwriting into a note', icon: 'notes', run: () => void s.toNote() },
    { label: 'Save as a picture…', icon: 'image', run: () => void s.saveAs('png') },
    { label: 'Save as an SVG…', icon: 'download', run: () => void s.saveAs('svg') },
  ];
}

export function DrawingSheet({ tab }: SheetProps) {
  const s = useMemo(() => new Sketch(tab.path!, tab.id), [tab.path, tab.id]);
  const ready = useCanvas(s, (x) => x.ready);
  const problem = useCanvas(s, (x) => x.problem);
  useEffect(() => () => s.letGo(), [s]);
  useKeysBack(s);
  return (
    <div className="cv cv-sketch" data-own-zoom data-own-keys onKeyDown={(e) => s.key(e)} onKeyUp={(e) => e.key === ' ' && s.letGo()} onBlur={() => s.letGo()}>
      <ViewHeader tab={tab} menu={() => menuOf(s)} crumb={<Way path={s.path} canEdit={s.canEdit} />} />
      {problem && <div className="cv-damaged" role="alert"><p><b>This drawing can’t be read, so it can’t be changed.</b> The file is exactly as it was: {problem}</p></div>}
      <div className="cv-room">
        <Paper s={s} />
        {!ready && <div className="d-fill"><Wait lines={3} name="Opening the drawing" /></div>}
        <Beside s={s} />
        <Tools s={s} />
        <Corner view={s.view} all={s.all} chosen={() => (s.state.chosen.size ? [boxOf(s.chosen())!] : [])} name="drawing" />
      </div>
    </div>
  );
}
