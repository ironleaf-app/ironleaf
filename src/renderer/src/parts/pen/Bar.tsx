// The pen's own bar, in the place of the tools for writing while a pen is out: three pens, a highlighter, a rubber, a
// lasso and shapes; what can be undone; Play; and Done.

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { Btn } from '../../desk/kit/parts';
import { HIGHLIGHT_COLOURS } from '../../lib/highlights';
import { TEXT_COLOURS } from '../../../../shared/text-style';
import type { ShapeKind } from '../../../../shared/tidy-shape';
import { Line, Stroke } from './drawings';
import { walk } from './walk';
import { changeNib, drawingOf, MARKER_NIBS, NIBS, putPenAway, setPen, usePen, type Tool } from './pen';

const PEN_COLOURS = [{ id: 'ink', label: 'Ink', ink: 'var(--ink)' }, ...TEXT_COLOURS.map((c) => ({ id: c.id as string, label: c.label as string, ink: `var(--tx-${c.id})` }))];
const MARKER_COLOURS = HIGHLIGHT_COLOURS.map((c) => ({ id: c.id as string, label: c.label, ink: c.id === 'yellow' ? 'var(--hi)' : `var(--hi-${c.id})` }));
const SHAPES: { id: ShapeKind; name: string }[] = [{ id: 'line', name: 'Line' }, { id: 'arrow', name: 'Arrow' }, { id: 'oval', name: 'Circle or oval' }, { id: 'box', name: 'Rectangle' }, { id: 'triangle', name: 'Triangle' }, { id: 'tick', name: 'Tick' }, { id: 'bracket', name: 'Bracket beside lines' }];

function Button({ name, keys, on, disabled, onPress, children }: { name: string; keys?: string; on?: boolean; disabled?: boolean; onPress(): void; children: ReactNode }) {
  return (
    <button type="button" className="n-tool" title={keys ? `${name} (${keys})` : name} aria-label={name} aria-pressed={on} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  );
}

/** A button with a small sheet under it. */
function Drop({ name, words, children }: { name: string; words?: ReactNode; children(close: () => void): ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) (box.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? box.current?.querySelector<HTMLElement>('button'))?.focus();
  }, [open]);
  return (
    <>
      <button type="button" className="n-tool" data-drop={words ? 'wide' : 'narrow'} popoverTarget={id} aria-haspopup="dialog" aria-expanded={open} aria-label={name} title={name}>
        {words}
        <Icon name="chevronDown" size={12} />
      </button>
      <div ref={box} id={id} popover="auto" className="n-drop" role="dialog" aria-label={name} onToggle={(e) => setOpen(e.newState === 'open')} onKeyDown={walk}>
        {open && children(() => box.current?.hidePopover())}
      </div>
    </>
  );
}

function Colours({ of, now, onPick }: { of: typeof PEN_COLOURS; now?: string; onPick(id: string): void }) {
  return (
    <div className="n-swatches x-pen-inks" role="radiogroup" aria-label="Colour">
      {of.map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={now === c.id} aria-label={c.label} title={c.label} onClick={() => onPick(c.id)} style={{ ['--c' as string]: c.ink }}>
          <i />
        </button>
      ))}
    </div>
  );
}

const take = (tool: Tool) => setPen({ tool, penOnly: false });

/** The three pens and the highlighter. */
export function Tray() {
  const s = usePen();
  return (
    <>
      {s.pens.map((p, i) => (
        <Button key={i} name={`Pen ${i + 1}`} keys={String(i + 1)} on={s.tool === 'pen' && s.which === i} onPress={() => setPen({ tool: 'pen', which: i, penOnly: false })}>
          <Stroke nib={p} />
        </Button>
      ))}
      <Button name="Highlighter" keys="H" on={s.tool === 'marker'} onPress={() => take('marker')}>
        <Stroke nib={s.marker} marker />
      </Button>
    </>
  );
}

export default function Bar({ tab, onPaper }: { tab: string; onPaper(): void }) {
  const s = usePen();
  const d = drawingOf(tab);
  const marker = s.tool === 'marker';
  const nib = marker ? s.marker : s.pens[s.which];
  const held = d?.held ?? 0;
  const bar = useRef<HTMLDivElement>(null);
  // A note being read has no tools for the bar to take the place of: the words are scrolled by as much as it pushes them.
  useLayoutEffect(() => {
    const page = bar.current?.closest('.d-sheet')?.querySelector('.reading');
    const by = bar.current?.offsetHeight ?? 0;
    page?.scrollBy({ top: by, behavior: 'instant' });
    return () => page?.scrollBy({ top: -by, behavior: 'instant' });
  }, []);
  return (
    <div ref={bar} className="x-pen-bar" role="toolbar" aria-label="The pen">
      <div className="n-tool-group">
        <Tray />
        {(s.tool === 'pen' || marker || s.tool === 'shape') && (
          <Drop name={marker ? 'Colour and width of the highlighter' : `Colour and width of pen ${s.which + 1}`}>
            {(close) => (
              <>
                <Colours of={marker ? MARKER_COLOURS : PEN_COLOURS} now={nib.ink} onPick={(ink) => changeNib({ ink })} />
                <div role="radiogroup" aria-label="Width">
                  {(marker ? MARKER_NIBS : NIBS).map((n) => (
                    <button key={n.wide} type="button" role="radio" className="n-choice x-pen-width" aria-checked={nib.wide === n.wide} onClick={() => (changeNib({ wide: n.wide }), close())}>
                      <Stroke nib={{ ink: nib.ink, wide: n.wide }} marker={marker} />
                      {n.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </Drop>
        )}
      </div>
      <div className="n-tool-group">
        <Button name="Rubber: rubs out whole strokes" keys="R" on={s.tool === 'rubber'} onPress={() => take('rubber')}><Line of="rubber" /></Button>
        <Button name="Lasso: draw round strokes to move, copy or recolour them" keys="L" on={s.tool === 'lasso'} onPress={() => take('lasso')}><Line of="lasso" /></Button>
        <Button name={`Shape: ${SHAPES.find((x) => x.id === s.shape)!.name.toLowerCase()}`} keys="S" on={s.tool === 'shape'} onPress={() => take('shape')}><Line of={s.shape} /></Button>
        <Drop name="Shapes">
          {(close) => (
            <div role="radiogroup" aria-label="Shape">
              {SHAPES.map((x) => (
                <button key={x.id} type="button" role="radio" className="n-choice x-pen-shape" aria-checked={s.shape === x.id} onClick={() => (setPen({ tool: 'shape', shape: x.id, penOnly: false }), close())}>
                  <Line of={x.id} />
                  {x.name}
                </button>
              ))}
            </div>
          )}
        </Drop>
      </div>
      <div className="n-tool-group">
        <Button name="Undo" keys="Ctrl+Z" disabled={!d?.canUndo} onPress={() => d?.undo()}><Icon name="undo" size={17} /></Button>
        <Button name="Redo" keys="Ctrl+Shift+Z" disabled={!d?.canRedo} onPress={() => d?.redo()}><Icon name="redo" size={17} /></Button>
      </div>
      {held > 0 && d ? (
        <div className="x-pen-held">
          <span>{held === 1 ? '1 stroke' : `${held} strokes`}</span>
          <Drop name="Colour of what you picked up" words="Colour">{(close) => <Colours of={PEN_COLOURS} onPick={(ink) => (d.inkHeld(ink), close())} />}</Drop>
          <button type="button" className="n-tool" data-wide title="Make a copy (Ctrl+D)" onClick={() => d.copyHeld()}>Copy</button>
          <button type="button" className="n-tool" data-wide title="Rub out (Delete)" onClick={() => d.rubHeld()}>Rub out</button>
        </div>
      ) : (
        <>
          <div className="n-tool-group">
            <button type="button" className="n-tool" data-wide disabled={!d?.any} title={d?.playing ? 'Stop' : 'Draws it all again, in the order you drew it'} onClick={() => d?.play()}>
              <Icon name={d?.playing ? 'stop' : 'play'} size={17} />
              {d?.playing ? 'Stop' : 'Play'}
            </button>
            <button type="button" className="n-tool" data-wide title="Lines and colour of the paper" onClick={onPaper}>
              <Line of="paper" />
              Paper
            </button>
          </div>
          <p className="x-pen-hint">{s.tool === 'pen' ? 'Hold still to tidy a shape' : s.tool === 'lasso' ? 'Draw round some strokes' : ''}</p>
        </>
      )}
      <Btn onClick={() => putPenAway()} title="Put the pen away (Escape)">Done</Btn>
    </div>
  );
}

/** Drawn on lines that are no longer in the note. */
export function Lost({ tab }: { tab: string }) {
  usePen();
  const d = drawingOf(tab);
  if (!d?.lost) return null;
  return (
    <div className="x-pen-lost" role="status">
      <p>{d.lost === 1 ? '1 drawing has lost its line.' : `${d.lost} drawings have lost their lines.`}</p>
      <Btn onClick={() => d.showLost()}>Show</Btn>
      <Btn onClick={() => d.keepLost()} title="By the lines around it now">{d.lost === 1 ? 'Keep it there' : 'Keep them there'}</Btn>
      <Btn onClick={() => d.rubLost()}>Rub out</Btn>
    </div>
  );
}
