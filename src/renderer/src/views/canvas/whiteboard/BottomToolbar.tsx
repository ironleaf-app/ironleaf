// SPDX-License-Identifier: AGPL-3.0-or-later
// One clear bottom toolbar for the whiteboard:
// Select (V), Hand (H), Sticky (S), Shape (R), Text (T), Line (L), Pen (P), Frame (F), More, Undo, Redo.

import { Icon } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { HIGHLIGHT_SIZES, PEN_SIZES } from '../ink';
import { BOARD_PRESETS, PRESET_LABELS, type ShapeKind } from './model';
import { SHAPE_BY_KIND, SHAPE_LIST } from './shapes';

export type WhiteboardTool =
  | 'select'
  | 'hand'
  | 'sticky'
  | 'shape'
  | 'text'
  | 'line'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'frame'
  | 'comment';

export interface BottomToolbarProps {
  tool: WhiteboardTool;
  activeShape: ShapeKind;
  stickyColour: string;
  shapeFlyoutOpen: boolean;
  canEdit: boolean;
  damaged: boolean;
  canUndo: boolean;
  canRedo: boolean;
  penColour: string | undefined;
  hlColour: string | undefined;
  penSize: number;
  hlSize: number;
  inkColour(c?: string): string;
  onTool(tool: WhiteboardTool): void;
  onToggleShapeFlyout(open?: boolean): void;
  onPickShape(shape: ShapeKind): void;
  onPickStickyColour(colour: string): void;
  onAddStickyQuick(colour: string): void;
  onPenColour(c: string | undefined): void;
  onHlColour(c: string | undefined): void;
  onPenSize(s: number): void;
  onHlSize(s: number): void;
  onUndo(): void;
  onRedo(): void;
  moreItems(): MenuItem[];
}

function BarIcon({ kind, shape }: { kind: 'select' | 'hand' | 'line' | 'eraser'; shape?: ShapeKind }) {
  void shape;
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === 'select' && <path d="M5 3.5 L18.5 12 L12.2 13.4 L9.2 19.5 Z" />}
      {kind === 'hand' && <path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12m0-6.5V4.5a1.5 1.5 0 0 1 3 0V12m0-6a1.5 1.5 0 0 1 3 0v7c0 4-2.5 7-6.5 7S7 18 5.5 15.5L4 13a1.5 1.5 0 0 1 2.6-1.5L8 13" />}
      {kind === 'line' && <path d="M5 19L19 5M12 5h7v7" />}
      {kind === 'eraser' && (
        <>
          <path d="M8.5 19.5 L3.8 14.8 a1.6 1.6 0 0 1 0-2.3 L12.6 3.7 a1.6 1.6 0 0 1 2.3 0 L20.3 9.1 a1.6 1.6 0 0 1 0 2.3 L12.3 19.5 Z" />
          <path d="M8.2 8.2 L15.8 15.8" />
          <path d="M8.5 19.5 H20" />
        </>
      )}
    </svg>
  );
}

const PRESET_VARS: Record<string, string> = {
  '1': 'var(--canvas-1)',
  '2': 'var(--canvas-2)',
  '3': 'var(--canvas-3)',
  '4': 'var(--canvas-4)',
  '5': 'var(--canvas-5)',
  '6': 'var(--canvas-6)',
};

export function BottomToolbar({
  tool,
  activeShape,
  stickyColour,
  shapeFlyoutOpen,
  canEdit,
  damaged,
  canUndo,
  canRedo,
  penColour,
  hlColour,
  penSize,
  hlSize,
  inkColour,
  onTool,
  onToggleShapeFlyout,
  onPickShape,
  onPickStickyColour,
  onAddStickyQuick,
  onPenColour,
  onHlColour,
  onPenSize,
  onHlSize,
  onUndo,
  onRedo,
  moreItems,
}: BottomToolbarProps) {
  const locked = !canEdit || damaged;
  const inInkMode = tool === 'pen' || tool === 'highlighter' || tool === 'eraser';

  return (
    <div className="wb-bottom-dock" onPointerDown={(e) => e.stopPropagation()}>
      {/* Shape flyout above the bar */}
      {shapeFlyoutOpen && !locked && (
        <div className="wb-subbar wb-shape-flyout" role="toolbar" aria-label="Choose a shape">
          {SHAPE_LIST.map((sp) => (
            <button
              key={sp.kind}
              type="button"
              className={`wb-shape-tile${activeShape === sp.kind && tool === 'shape' ? ' active' : ''}`}
              title={sp.label}
              aria-label={sp.label}
              onClick={() => {
                onPickShape(sp.kind);
                onToggleShapeFlyout(false);
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d={sp.icon} />
              </svg>
              <span>{sp.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Sticky colour sub-bar */}
      {tool === 'sticky' && !locked && (
        <div className="wb-subbar wb-sticky-subbar" role="toolbar" aria-label="Sticky note colour">
          <span className="wb-subbar-hint">Click the board to place a sticky</span>
          <div className="wb-swatch-row">
            {BOARD_PRESETS.map((k) => (
              <button
                key={k}
                type="button"
                title={PRESET_LABELS[k]}
                aria-label={`${PRESET_LABELS[k]} sticky`}
                className={`cv-swatch${stickyColour === k ? ' on' : ''}`}
                style={{ background: PRESET_VARS[k] }}
                onClick={() => onPickStickyColour(k)}
              />
            ))}
          </div>
          <button type="button" className="wb-mini-pill" onClick={() => onAddStickyQuick(stickyColour)}>
            Place now
          </button>
        </div>
      )}

      {/* Pen / Highlighter / Eraser sub-bar */}
      {inInkMode && !locked && (
        <div className="wb-subbar wb-ink-subbar" role="toolbar" aria-label="Drawing options">
          <div className="wb-ink-modes">
            <button type="button" className={`wb-mini-pill${tool === 'pen' ? ' active' : ''}`} onClick={() => onTool('pen')}>
              Pen
            </button>
            <button type="button" className={`wb-mini-pill${tool === 'highlighter' ? ' active' : ''}`} onClick={() => onTool('highlighter')}>
              Highlighter
            </button>
            <button type="button" className={`wb-mini-pill${tool === 'eraser' ? ' active' : ''}`} onClick={() => onTool('eraser')}>
              Eraser
            </button>
          </div>
          {tool !== 'eraser' ? (
            <>
              <span className="canvas-toolbar-sep" />
              {[undefined, ...BOARD_PRESETS].map((k) => {
                const now = tool === 'pen' ? penColour : hlColour;
                return (
                  <button
                    key={k ?? 'ink'}
                    type="button"
                    className={`cv-ink-swatch${now === k ? ' on' : ''}`}
                    title={k ? PRESET_LABELS[k] : 'Ink'}
                    aria-label={k ? PRESET_LABELS[k] : 'Ink'}
                    aria-pressed={now === k}
                    style={{ ['--ink' as string]: inkColour(k) }}
                    onClick={() => (tool === 'pen' ? onPenColour(k) : onHlColour(k))}
                  />
                );
              })}
              <span className="canvas-toolbar-sep" />
              {(tool === 'pen' ? PEN_SIZES : HIGHLIGHT_SIZES).map((w, i) => {
                const now = tool === 'pen' ? penSize : hlSize;
                const label = ['Fine', 'Medium', 'Bold'][tool === 'pen' ? i : i + 1];
                return (
                  <button
                    key={w}
                    type="button"
                    className={`cv-ink-size${now === w ? ' on' : ''}`}
                    title={label}
                    aria-label={label}
                    aria-pressed={now === w}
                    onClick={() => (tool === 'pen' ? onPenSize(w) : onHlSize(w))}
                  >
                    <span
                      className={`cv-ink-dot is-${tool}`}
                      style={{
                        ['--dot' as string]: `${Math.min(18, tool === 'pen' ? w * 1.6 + 2 : w * 0.6)}px`,
                        ['--ink' as string]: inkColour(tool === 'pen' ? penColour : hlColour),
                      }}
                    />
                  </button>
                );
              })}
            </>
          ) : (
            <span className="wb-subbar-hint">Drag across strokes to rub them out</span>
          )}
        </div>
      )}

      {/* Hint bar for active placement tools */}
      {(tool === 'line' || tool === 'frame' || tool === 'text' || tool === 'comment') && !locked && (
        <div className="wb-subbar wb-hint-subbar" role="note">
          {tool === 'line' && 'Drag from any shape or card to connect it · Esc to stop'}
          {tool === 'frame' && 'Drag on the board to draw a named frame · Hold Shift for a square'}
          {tool === 'text' && 'Click anywhere on the board to write free text'}
          {tool === 'comment' && 'Click any item or spot on the board to pin a comment'}
        </div>
      )}

      {/* Main bottom toolbar */}
      <div className="canvas-toolbar cv-toolbar wb-main-bar" role="toolbar" aria-label="Whiteboard tools">
        <button
          type="button"
          className={tool === 'select' ? 'active' : ''}
          aria-pressed={tool === 'select'}
          data-key="V"
          title="Select and move (V)"
          onClick={() => onTool('select')}
        >
          <BarIcon kind="select" />
          <span>Select</span>
        </button>

        <button
          type="button"
          className={tool === 'hand' ? 'active' : ''}
          aria-pressed={tool === 'hand'}
          data-key="H"
          title="Hand: drag to pan (H or hold Space)"
          onClick={() => onTool('hand')}
        >
          <BarIcon kind="hand" />
          <span>Hand</span>
        </button>

        <span className="canvas-toolbar-sep" />

        <button
          type="button"
          className={tool === 'sticky' ? 'active' : ''}
          aria-pressed={tool === 'sticky'}
          disabled={locked}
          data-key="S"
          title="Sticky note (S)"
          onClick={() => onTool(tool === 'sticky' ? 'select' : 'sticky')}
        >
          <span className="cv-sticky-icon" />
          <span>Sticky</span>
        </button>

        <button
          type="button"
          className={tool === 'shape' || shapeFlyoutOpen ? 'active' : ''}
          aria-pressed={tool === 'shape'}
          aria-expanded={shapeFlyoutOpen}
          disabled={locked}
          data-key="R"
          title={`Shape: ${SHAPE_BY_KIND[activeShape].label} (R)`}
          onClick={() => {
            if (tool === 'shape') {
              onToggleShapeFlyout(!shapeFlyoutOpen);
            } else {
              onTool('shape');
              onToggleShapeFlyout(true);
            }
          }}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d={SHAPE_BY_KIND[activeShape].icon} />
          </svg>
          <span>Shape</span>
        </button>

        <button
          type="button"
          className={tool === 'text' ? 'active' : ''}
          aria-pressed={tool === 'text'}
          disabled={locked}
          data-key="T"
          title="Free text (T)"
          onClick={() => onTool(tool === 'text' ? 'select' : 'text')}
        >
          <Icon name="text" size={17} />
          <span>Text</span>
        </button>

        <button
          type="button"
          className={tool === 'line' ? 'active' : ''}
          aria-pressed={tool === 'line'}
          disabled={locked}
          data-key="L"
          title="Line and arrow (L)"
          onClick={() => onTool(tool === 'line' ? 'select' : 'line')}
        >
          <BarIcon kind="line" />
          <span>Line</span>
        </button>

        <button
          type="button"
          className={inInkMode ? 'active' : ''}
          aria-pressed={inInkMode}
          disabled={locked}
          data-key="P"
          title="Pen, highlighter and eraser (P)"
          onClick={() => onTool(inInkMode ? 'select' : 'pen')}
        >
          <Icon name="pencil" size={17} />
          <span>Pen</span>
        </button>

        <button
          type="button"
          className={tool === 'frame' ? 'active' : ''}
          aria-pressed={tool === 'frame'}
          disabled={locked}
          data-key="F"
          title="Frame section (F)"
          onClick={() => onTool(tool === 'frame' ? 'select' : 'frame')}
        >
          <Icon name="frame" size={17} />
          <span>Frame</span>
        </button>

        <button
          type="button"
          title="More: tables, cards, notes, templates, workshop tools, present, save as"
          onClick={(e) => openMenu(e.currentTarget, moreItems())}
        >
          <Icon name="more" size={17} />
          <span>More</span>
        </button>

        <span className="canvas-toolbar-sep" />

        <button type="button" data-key="Ctrl+Z" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={onUndo}>
          <Icon name="undo" size={17} />
        </button>
        <button type="button" data-key="Ctrl+Shift+Z" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={onRedo}>
          <Icon name="undo" size={17} className="flip-x" />
        </button>
      </div>
    </div>
  );
}
