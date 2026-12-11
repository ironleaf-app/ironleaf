// SPDX-License-Identifier: AGPL-3.0-or-later
// Floating selection bar above selected whiteboard items (shapes, free text, tables, stickies,
// frames, cards, and edges) for quick inline formatting and actions.

import { useState } from 'react';
import type { CanvasEdge, CanvasNode } from '../../../../../shared/project-canvas';
import { Icon } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import type { LineStyle } from '../geometry';
import {
  BOARD_PRESETS,
  edgeEndOf,
  edgeIsDashed,
  edgeLineStyle,
  isFrame,
  isFreeText,
  isShape,
  isSticky,
  isTable,
  nodeMeta,
  nodeRotation,
  PRESET_LABELS,
  TEXT_SIZE_LABELS,
  type EdgeEnd,
  type FillMode,
  type TextAlign,
  type TextSize,
} from './model';
import type { BoardOp } from './ops';
import { SHAPE_BY_KIND, SHAPE_LIST } from './shapes';

const PRESET_VARS: Record<string, string> = {
  '1': 'var(--canvas-1)',
  '2': 'var(--canvas-2)',
  '3': 'var(--canvas-3)',
  '4': 'var(--canvas-4)',
  '5': 'var(--canvas-5)',
  '6': 'var(--canvas-6)',
};

export interface WhiteboardSelectionBarProps {
  nodes: CanvasNode[];
  pos: { x: number; y: number };
  surfaceWidth: number;
  canEdit: boolean;
  onOp(op: BoardOp): void;
  onEdit(node: CanvasNode): void;
  onOpen(node: CanvasNode): void;
  onFitContent(ids: Set<string>): void;
  onGroup(): void;
  onArrange(anchor: HTMLElement): void;
  onComment(node: CanvasNode): void;
  onPresentFrame?(frame: CanvasNode): void;
  onExportFrame?(frame: CanvasNode): void;
  onConvertStickies?(kind: 'tasks' | 'notes'): void;
  onSortStickies?(by: 'colour' | 'votes' | 'grid'): void;
  onGroupStickiesByTheme?(): void;
  groupingThemes?: boolean;
  hasCopiedStyle?: boolean;
  onCopyStyle?(): void;
  onPasteStyle?(): void;
  onZoomTo(): void;
  onDelete(): void;
  canEditCard(node: CanvasNode): boolean;
  canOpenCard(node: CanvasNode): boolean;
  canFitCard(node: CanvasNode): boolean;
}

export function WhiteboardSelectionBar({
  nodes,
  pos,
  surfaceWidth,
  canEdit,
  onOp,
  onEdit,
  onOpen,
  onFitContent,
  onGroup,
  onArrange,
  onComment,
  onPresentFrame,
  onExportFrame,
  onConvertStickies,
  onSortStickies,
  onGroupStickiesByTheme,
  groupingThemes = false,
  hasCopiedStyle = false,
  onCopyStyle,
  onPasteStyle,
  onZoomTo,
  onDelete,
  canEditCard,
  canOpenCard,
  canFitCard,
}: WhiteboardSelectionBarProps) {
  const [panel, setPanel] = useState<'none' | 'fill' | 'stroke' | 'shape' | 'colour'>('none');
  if (!nodes.length || !canEdit) return null;

  const single = nodes.length === 1 ? nodes[0] : null;
  const allShapes = nodes.every(isShape);
  const allFreeText = nodes.every(isFreeText);
  const allStickies = nodes.every(isSticky);
  const singleTable = single && isTable(single) ? single : null;
  const singleFrame = single && isFrame(single) ? single : null;
  const singleMeta = single ? nodeMeta(single) : null;
  const allLocked = nodes.every((n) => n.nvLocked === true);
  const ids = nodes.map((n) => n.id);

  const patchAll = (ironleaf: Record<string, unknown>, patch?: Partial<CanvasNode>) => {
    onOp({
      type: 'update-nodes',
      patches: ids.map((id) => ({ id, ...(patch ? { patch } : {}), ironleaf })),
    });
  };

  const setFill = (fill: string, fillMode?: FillMode) => {
    const color = BOARD_PRESETS.includes(fill as (typeof BOARD_PRESETS)[number]) ? fill : undefined;
    const mode = fillMode ?? (fill === 'none' ? 'none' : singleMeta?.fillMode === 'solid' ? 'solid' : 'soft');
    onOp({
      type: 'update-nodes',
      patches: ids.map((id) => ({
        id,
        patch: { color },
        ironleaf: { fill, fillMode: mode },
      })),
    });
  };

  const setStroke = (stroke: string) => patchAll({ stroke });

  const left = Math.max(8, Math.min(surfaceWidth - 460, pos.x));
  const top = Math.max(8, pos.y);

  return (
    <div
      className="canvas-selection-bar cv-bar wb-sel-bar"
      style={{ left, top }}
      role="toolbar"
      aria-label="Selection formatting"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Shape-specific controls */}
      {allShapes && (
        <>
          <button
            type="button"
            className={panel === 'shape' ? 'active' : ''}
            title="Change shape"
            onClick={() => setPanel((p) => (p === 'shape' ? 'none' : 'shape'))}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d={SHAPE_BY_KIND[singleMeta?.shape ?? 'rectangle'].icon} />
            </svg>
          </button>
          <button
            type="button"
            className={panel === 'fill' ? 'active' : ''}
            title="Fill colour"
            onClick={() => setPanel((p) => (p === 'fill' ? 'none' : 'fill'))}
          >
            <span
              className="cv-swatch-now"
              style={{
                background:
                  singleMeta?.fill === 'none'
                    ? 'transparent'
                    : PRESET_VARS[singleMeta?.fill ?? ''] ?? 'var(--bg-raised)',
              }}
            />
          </button>
          <button
            type="button"
            className={panel === 'stroke' ? 'active' : ''}
            title="Outline colour and style"
            onClick={() => setPanel((p) => (p === 'stroke' ? 'none' : 'stroke'))}
          >
            <span
              className="wb-stroke-ring"
              style={{ borderColor: PRESET_VARS[singleMeta?.stroke ?? ''] ?? 'var(--text-muted)' }}
            />
          </button>
        </>
      )}

      {/* Standard colour swatch for non-shapes */}
      {!allShapes && (
        <button
          type="button"
          className={panel === 'colour' ? 'active' : ''}
          title="Colour"
          onClick={() => setPanel((p) => (p === 'colour' ? 'none' : 'colour'))}
        >
          <span
            className="cv-swatch-now"
            style={{ background: PRESET_VARS[single?.color ?? ''] ?? 'var(--bg-raised)' }}
          />
        </button>
      )}

      {/* Text size & alignment for shapes and free text */}
      {(allShapes || allFreeText) && (
        <>
          <span className="wb-bar-sep" />
          <button
            type="button"
            title="Text size"
            onClick={(e) =>
              openMenu(
                e.currentTarget,
                (['s', 'm', 'l', 'xl'] as TextSize[]).map((sz) => ({
                  label: TEXT_SIZE_LABELS[sz],
                  checked: (singleMeta?.textSize ?? (allFreeText ? 'l' : 'm')) === sz,
                  run: () => patchAll({ textSize: sz }),
                })),
              )
            }
          >
            <span className="wb-bar-text-label">{(singleMeta?.textSize ?? (allFreeText ? 'l' : 'm')) === 'xl' ? 'XL' : (singleMeta?.textSize ?? (allFreeText ? 'l' : 'm')) === 'l' ? 'L' : (singleMeta?.textSize ?? 'm') === 's' ? 'S' : 'M'}</span>
          </button>
          <button
            type="button"
            title="Text alignment"
            onClick={(e) =>
              openMenu(
                e.currentTarget,
                (
                  [
                    ['left', 'Align left'],
                    ['centre', 'Align centre'],
                    ['right', 'Align right'],
                  ] as [TextAlign, string][]
                ).map(([al, label]) => ({
                  label,
                  checked: (singleMeta?.textAlign ?? (allFreeText ? 'left' : 'centre')) === al,
                  run: () => patchAll({ textAlign: al }),
                })),
              )
            }
          >
            <Icon name="outline" size={15} />
          </button>
          {allFreeText && (
            <button
              type="button"
              className={singleMeta?.bold ? 'active' : ''}
              title="Bold"
              onClick={() => patchAll({ bold: !singleMeta?.bold })}
            >
              <Icon name="bold" size={15} />
            </button>
          )}
        </>
      )}

      {/* Table quick controls */}
      {singleTable && (
        <>
          <span className="wb-bar-sep" />
          <button
            type="button"
            title="Add row"
            onClick={() => onOp({ type: 'table-edit', id: singleTable.id, action: 'add-row' })}
          >
            <span className="wb-bar-word">+Row</span>
          </button>
          <button
            type="button"
            title="Add column"
            onClick={() => onOp({ type: 'table-edit', id: singleTable.id, action: 'add-col' })}
          >
            <span className="wb-bar-word">+Col</span>
          </button>
          <button
            type="button"
            className={nodeMeta(singleTable)?.table?.headers ? 'active' : ''}
            title="Toggle header row"
            onClick={() => onOp({ type: 'table-edit', id: singleTable.id, action: 'toggle-headers' })}
          >
            <span className="wb-bar-word">Header</span>
          </button>
        </>
      )}

      {/* Frame quick controls */}
      {singleFrame && (
        <>
          <span className="wb-bar-sep" />
          {onPresentFrame && (
            <button type="button" title="Present from this frame" onClick={() => onPresentFrame(singleFrame)}>
              <Icon name="present" size={15} />
            </button>
          )}
          {onExportFrame && (
            <button type="button" title="Save this frame as PNG, SVG or PDF" onClick={() => onExportFrame(singleFrame)}>
              <Icon name="download" size={15} />
            </button>
          )}
        </>
      )}

      {/* Sticky batch actions */}
      {allStickies && nodes.length >= 1 && (
        <>
          <span className="wb-bar-sep" />
          <button
            type="button"
            title="Workshop actions for selected stickies"
            onClick={(e) => {
              const items: MenuItem[] = [];
              if (nodes.length >= 2 && onSortStickies) {
                items.push(
                  { heading: 'Organise stickies' },
                  { label: 'Sort by colour', icon: 'palette', run: () => onSortStickies('colour') },
                  { label: 'Sort by votes', icon: 'sort', run: () => onSortStickies('votes') },
                  { label: 'Tidy into grid', icon: 'grid', run: () => onSortStickies('grid') },
                  ...(onGroupStickiesByTheme
                    ? [{ label: groupingThemes ? 'Grouping by theme…' : 'Group by theme with AI', icon: 'sparkle' as const, disabled: groupingThemes, run: () => onGroupStickiesByTheme() }]
                    : []),
                  { separator: true },
                );
              }
              if (onConvertStickies) {
                items.push(
                  { heading: 'Turn into' },
                  { label: nodes.length === 1 ? 'Turn into a task' : `Turn ${nodes.length} stickies into tasks`, icon: 'task', run: () => onConvertStickies('tasks') },
                  { label: nodes.length === 1 ? 'Turn into a note' : `Turn ${nodes.length} stickies into notes`, icon: 'filePlus', run: () => onConvertStickies('notes') },
                );
              }
              openMenu(e.currentTarget, items);
            }}
          >
            <Icon name="spark" size={15} />
            <span className="cv-bar-word">Stickies</span>
          </button>
        </>
      )}

      {/* Edit / Open / Fit for single cards */}
      {single && !singleTable && !singleFrame && canEditCard(single) && (
        <button type="button" title="Edit (Enter)" onClick={() => onEdit(single)}>
          <Icon name="edit" size={15} />
        </button>
      )}
      {single && canOpenCard(single) && (
        <button type="button" title="Open" onClick={() => onOpen(single)}>
          <Icon name="external" size={15} />
        </button>
      )}
      {nodes.some(canFitCard) && !allShapes && !singleTable && (
        <button
          type="button"
          title="Fit card to its contents"
          onClick={() => onFitContent(new Set(nodes.filter(canFitCard).map((n) => n.id)))}
        >
          <Icon name="expand" size={15} />
        </button>
      )}

      {/* Rotate 90° / Reset for shapes, free text, stickies */}
      {single && (isShape(single) || isFreeText(single) || isSticky(single)) && nodeRotation(single) !== 0 && (
        <button
          type="button"
          title="Reset rotation to 0°"
          onClick={() => patchAll({ rotation: undefined })}
        >
          <span className="wb-bar-word">{Math.round(nodeRotation(single))}°</span>
        </button>
      )}

      {nodes.length > 1 && (
        <>
          <button type="button" title="Put in a group (G)" onClick={onGroup}>
            <Icon name="frame" size={15} />
          </button>
          <button type="button" title="Arrange" onClick={(e) => onArrange(e.currentTarget)}>
            <Icon name="layers" size={15} />
            <span className="cv-bar-word">Arrange</span>
          </button>
        </>
      )}

      {single && onCopyStyle && (
        <button type="button" title="Copy style (Ctrl+Alt+C)" aria-label="Copy style" onClick={onCopyStyle}>
          <Icon name="palette" size={15} />
        </button>
      )}
      {hasCopiedStyle && onPasteStyle && (
        <button type="button" className="active" title="Paste copied style (Ctrl+Alt+V)" aria-label="Paste style" onClick={onPasteStyle}>
          <span className="wb-bar-word">Paste style</span>
        </button>
      )}

      {single && (
        <button type="button" title="Add comment" onClick={() => onComment(single)}>
          <Icon name="chat" size={15} />
        </button>
      )}

      <button
        type="button"
        title={allLocked ? 'Unlock' : 'Lock in place'}
        className={allLocked ? 'active' : ''}
        onClick={() =>
          onOp({
            type: 'update-nodes',
            patches: ids.map((id) => ({ id, patch: { nvLocked: allLocked ? undefined : true } })),
          })
        }
      >
        <Icon name="lock" size={15} />
      </button>

      <button type="button" title="Zoom to selection (Shift+2)" onClick={onZoomTo}>
        <Icon name="fit" size={15} />
      </button>

      <button type="button" title="Delete (Delete)" className="danger" onClick={onDelete}>
        <Icon name="trash" size={15} />
      </button>

      {/* Pop-down panels */}
      {panel === 'shape' && allShapes && (
        <div className="wb-bar-popover wb-shape-grid-pop" role="menu" aria-label="Shape kind">
          {SHAPE_LIST.map((sp) => (
            <button
              key={sp.kind}
              type="button"
              className={`wb-shape-opt${singleMeta?.shape === sp.kind ? ' active' : ''}`}
              title={sp.label}
              aria-label={sp.label}
              onClick={() => {
                patchAll({ shape: sp.kind });
                setPanel('none');
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d={sp.icon} />
              </svg>
            </button>
          ))}
        </div>
      )}

      {panel === 'fill' && allShapes && (
        <div className="wb-bar-popover wb-swatch-pop" role="menu" aria-label="Fill colour">
          <div className="wb-swatch-row">
            <button type="button" title="No fill" aria-label="No fill" className="cv-swatch none" onClick={() => setFill('none', 'none')} />
            <button type="button" title="Surface" aria-label="Surface fill" className="cv-swatch wb-sw-surface" onClick={() => setFill('surface', 'soft')} />
            {BOARD_PRESETS.map((k) => (
              <button
                key={k}
                type="button"
                title={PRESET_LABELS[k]}
                aria-label={PRESET_LABELS[k]}
                className={`cv-swatch${singleMeta?.fill === k ? ' on' : ''}`}
                style={{ background: PRESET_VARS[k] }}
                onClick={() => setFill(k)}
              />
            ))}
          </div>
          <div className="wb-mode-row">
            {(['soft', 'solid', 'none'] as FillMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`wb-mini-pill${(singleMeta?.fillMode ?? 'soft') === mode ? ' active' : ''}`}
                onClick={() => setFill(mode === 'none' ? 'none' : singleMeta?.fill && singleMeta.fill !== 'none' ? singleMeta.fill : 'surface', mode)}
              >
                {mode === 'soft' ? 'Soft' : mode === 'solid' ? 'Solid' : 'Empty'}
              </button>
            ))}
          </div>
        </div>
      )}

      {panel === 'stroke' && allShapes && (
        <div className="wb-bar-popover wb-swatch-pop" role="menu" aria-label="Outline">
          <div className="wb-swatch-row">
            <button type="button" title="No outline" aria-label="No outline" className="cv-swatch none" onClick={() => setStroke('none')} />
            <button type="button" title="Default outline" aria-label="Default outline" className="cv-swatch wb-sw-surface" onClick={() => setStroke('default')} />
            {BOARD_PRESETS.map((k) => (
              <button
                key={k}
                type="button"
                title={PRESET_LABELS[k]}
                aria-label={PRESET_LABELS[k]}
                className={`cv-swatch${singleMeta?.stroke === k ? ' on' : ''}`}
                style={{ background: PRESET_VARS[k] }}
                onClick={() => setStroke(k)}
              />
            ))}
          </div>
          <div className="wb-mode-row">
            <button
              type="button"
              className={`wb-mini-pill${(singleMeta?.strokeStyle ?? 'solid') === 'solid' ? ' active' : ''}`}
              onClick={() => patchAll({ strokeStyle: 'solid' })}
            >
              Solid
            </button>
            <button
              type="button"
              className={`wb-mini-pill${singleMeta?.strokeStyle === 'dashed' ? ' active' : ''}`}
              onClick={() => patchAll({ strokeStyle: 'dashed' })}
            >
              Dashed
            </button>
          </div>
        </div>
      )}

      {panel === 'colour' && !allShapes && (
        <div className="wb-bar-popover wb-swatch-pop" role="menu" aria-label="Colour">
          <div className="wb-swatch-row">
            <button
              type="button"
              title="No colour"
              aria-label="No colour"
              className="cv-swatch none"
              onClick={() => {
                onOp({ type: 'set-colour', ids, color: undefined });
                setPanel('none');
              }}
            />
            {BOARD_PRESETS.map((k) => (
              <button
                key={k}
                type="button"
                title={PRESET_LABELS[k]}
                aria-label={PRESET_LABELS[k]}
                className={`cv-swatch${single?.color === k ? ' on' : ''}`}
                style={{ background: PRESET_VARS[k] }}
                onClick={() => {
                  onOp({ type: 'set-colour', ids, color: k });
                  setPanel('none');
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Edge Selection Bar (with straight/elbow/curved, dashed, start/end none/arrow/dot, label, colour) ────────────

export interface EdgeSelectionBarProps {
  edge: CanvasEdge;
  pos: { x: number; y: number };
  surfaceWidth: number;
  onEditLabel(): void;
  onOp(op: BoardOp): void;
  onDelete(): void;
}

const END_LABELS: Record<EdgeEnd, string> = { none: 'None', arrow: 'Arrow', dot: 'Dot' };

export function EdgeSelectionBar({ edge, pos, surfaceWidth, onEditLabel, onOp, onDelete }: EdgeSelectionBarProps) {
  const style = edgeLineStyle(edge);
  const dashed = edgeIsDashed(edge);
  const fromEnd = edgeEndOf(edge, 'from');
  const toEnd = edgeEndOf(edge, 'to');

  const setLine = (s: LineStyle) =>
    onOp({
      type: 'update-edge',
      id: edge.id,
      patch: { nvLine: s === 'curved' ? undefined : s },
      ironleaf: { line: s },
    });

  const setEnd = (which: 'from' | 'to', end: EdgeEnd) => {
    const stdEnd: 'none' | 'arrow' = end === 'arrow' ? 'arrow' : 'none';
    onOp({
      type: 'update-edge',
      id: edge.id,
      patch: which === 'from' ? { fromEnd: stdEnd } : { toEnd: stdEnd },
      ironleaf: which === 'from' ? { fromEnd: end } : { toEnd: end },
    });
  };

  return (
    <div
      className="canvas-selection-bar cv-bar wb-sel-bar"
      style={{ left: Math.max(8, Math.min(surfaceWidth - 360, pos.x - 140)), top: Math.max(8, pos.y - 56) }}
      role="toolbar"
      aria-label="Connector formatting"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button type="button" title="Edit label" onClick={onEditLabel}>
        <Icon name="text" size={15} />
      </button>
      {(['straight', 'elbow', 'curved'] as LineStyle[]).map((s) => (
        <button
          key={s}
          type="button"
          title={s === 'curved' ? 'Curved' : s === 'straight' ? 'Straight' : 'Elbow'}
          className={style === s ? 'active' : ''}
          onClick={() => setLine(s)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            {s === 'curved' ? <path d="M2 13 C 8 13, 8 3, 14 3" /> : s === 'straight' ? <path d="M2 13 L 14 3" /> : <path d="M2 13 H 8 V 3 H 14" />}
          </svg>
        </button>
      ))}
      <button
        type="button"
        title="Dashed line"
        className={dashed ? 'active' : ''}
        onClick={() =>
          onOp({
            type: 'update-edge',
            id: edge.id,
            patch: { nvDash: dashed ? undefined : true },
            ironleaf: { dashed: !dashed },
          })
        }
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeDasharray="2.5 3" aria-hidden="true">
          <path d="M2 8 H 14" />
        </svg>
      </button>
      <button
        type="button"
        title="Start and end caps"
        onClick={(e) =>
          openMenu(e.currentTarget, [
            { heading: 'Start end' },
            ...(['none', 'arrow', 'dot'] as EdgeEnd[]).map((end) => ({
              label: END_LABELS[end],
              checked: fromEnd === end,
              run: () => setEnd('from', end),
            })),
            { separator: true },
            { heading: 'Finish end' },
            ...(['none', 'arrow', 'dot'] as EdgeEnd[]).map((end) => ({
              label: END_LABELS[end],
              checked: toEnd === end,
              run: () => setEnd('to', end),
            })),
          ])
        }
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 8 H 13 M 9.5 4.5 L 13 8 L 9.5 11.5" />
        </svg>
      </button>
      <button
        type="button"
        title="Line colour"
        onClick={(e) =>
          openMenu(e.currentTarget, [
            { label: 'Default', run: () => onOp({ type: 'set-colour', ids: [edge.id], color: undefined }) },
            ...BOARD_PRESETS.map((k) => ({
              label: PRESET_LABELS[k],
              run: () => onOp({ type: 'set-colour', ids: [edge.id], color: k }),
            })),
          ])
        }
      >
        <span className="cv-swatch-now" style={{ background: PRESET_VARS[edge.color ?? ''] ?? 'var(--canvas-edge)' }} />
      </button>
      <button type="button" title="Delete line" className="danger" onClick={onDelete}>
        <Icon name="trash" size={15} />
      </button>
    </div>
  );
}
