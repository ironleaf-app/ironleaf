// SPDX-License-Identifier: AGPL-3.0-or-later
// Floating Layers drawer for the whiteboard: lists every item in visual stacking order
// (top to bottom) with filter, click-to-select, zoom-to, lock/unlock, and z-order controls.

import { useMemo, useState } from 'react';
import type { CanvasNode } from '../../../../../shared/project-canvas';
import { Icon, type IconName } from '../../../components/Icon';
import { isInk } from '../ink';
import { isFrame, isFreeText, isShape, isSticky, isTable, nodeMeta } from './model';
import type { BoardOp } from './ops';
import { SHAPE_BY_KIND } from './shapes';

export interface LayersPanelProps {
  nodes: CanvasNode[];
  selected: Set<string>;
  canEdit: boolean;
  onSelect(id: string, additive: boolean): void;
  onFocusNode(node: CanvasNode): void;
  onOp(op: BoardOp): void;
  onClose(): void;
}

function layerMeta(node: CanvasNode): { label: string; kind: string; icon: IconName } {
  if (isFrame(node)) return { label: node.label?.trim() || 'Frame', kind: 'Frame', icon: 'frame' };
  if (node.type === 'group') return { label: node.label?.trim() || 'Group', kind: 'Group', icon: 'layers' };
  if (isInk(node)) return { label: 'Ink stroke', kind: 'Drawing', icon: 'pencil' };
  if (isTable(node)) {
    const firstCell = nodeMeta(node)?.table?.rows?.[0]?.[0]?.trim();
    return { label: firstCell || 'Table', kind: 'Table', icon: 'table' };
  }
  if (isShape(node)) {
    const sp = nodeMeta(node)?.shape ?? 'rectangle';
    const words = (node.text ?? '').replace(/\s+/g, ' ').trim();
    return { label: words || SHAPE_BY_KIND[sp].label, kind: SHAPE_BY_KIND[sp].label, icon: 'diagram' };
  }
  if (isFreeText(node)) {
    const words = (node.text ?? '').replace(/\s+/g, ' ').trim();
    return { label: words || 'Text', kind: 'Text', icon: 'text' };
  }
  if (isSticky(node)) {
    const words = (node.text ?? '').replace(/\s+/g, ' ').trim();
    return { label: words || 'Sticky note', kind: 'Sticky', icon: 'notes' };
  }
  if (node.type === 'file') {
    const leaf = node.file?.split('/').pop()?.replace(/\.md$/i, '') ?? 'File';
    return { label: leaf, kind: 'Note or file', icon: 'file' };
  }
  if (node.type === 'link') {
    return { label: node.url ?? 'Link', kind: 'Link', icon: 'link' };
  }
  const words = (node.text ?? '').replace(/\s+/g, ' ').trim();
  return { label: words || 'Card', kind: 'Card', icon: 'file' };
}

export function LayersPanel({ nodes, selected, canEdit, onSelect, onFocusNode, onOp, onClose }: LayersPanelProps) {
  const [filter, setFilter] = useState('');

  // Top-most layer first (reverse of DOM draw order).
  const ordered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return nodes
      .toReversed()
      .map((node) => ({ node, ...layerMeta(node) }))
      .filter((row) => !q || `${row.label} ${row.kind}`.toLowerCase().includes(q));
  }, [nodes, filter]);

  return (
    <aside className="wb-layers-panel" aria-label="Board layers" onPointerDown={(e) => e.stopPropagation()}>
      <div className="wb-layers-head">
        <div className="wb-layers-title">
          <Icon name="layers" size={14} />
          <span>Layers</span>
          <span className="wb-layers-count">{nodes.length}</span>
        </div>
        <button type="button" className="wb-icon-btn" title="Close layers" aria-label="Close layers" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>

      <div className="wb-layers-search">
        <Icon name="search" size={13} />
        <input
          type="search"
          value={filter}
          placeholder="Filter layers"
          aria-label="Filter layers"
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>

      <ul className="wb-layers-list" aria-label="Board items">
        {ordered.length === 0 ? (
          <li className="wb-layers-empty">{nodes.length === 0 ? 'Nothing on the board yet.' : 'No layer matches that filter.'}</li>
        ) : (
          ordered.map(({ node, label, kind, icon }) => {
            const isSel = selected.has(node.id);
            const isLocked = node.nvLocked === true;
            return (
              <li key={node.id} className={`wb-layer-row${isSel ? ' is-selected' : ''}${isLocked ? ' is-locked' : ''}`}>
                <button
                  type="button"
                  aria-pressed={isSel}
                  className="wb-layer-main"
                  onClick={(e) => onSelect(node.id, e.shiftKey || e.ctrlKey || e.metaKey)}
                  onDoubleClick={() => onFocusNode(node)}
                  title={`${label} (${kind}): double-click to zoom`}
                >
                  <Icon name={icon} size={13} />
                  <span className="wb-layer-text">
                    <span className="wb-layer-name">{label}</span>
                    <span className="wb-layer-kind">{kind}</span>
                  </span>
                </button>
                {canEdit && (
                  <div className="wb-layer-acts">
                    <button
                      type="button"
                      className="wb-layer-act"
                      title="Bring forward"
                      aria-label={`Bring ${label} forward`}
                      onClick={() => onOp({ type: 'reorder-nodes', ids: [node.id], to: 'forward' })}
                    >
                      <Icon name="chevronDown" size={12} className="flip" />
                    </button>
                    <button
                      type="button"
                      className="wb-layer-act"
                      title="Send backward"
                      aria-label={`Send ${label} backward`}
                      onClick={() => onOp({ type: 'reorder-nodes', ids: [node.id], to: 'backward' })}
                    >
                      <Icon name="chevronDown" size={12} />
                    </button>
                    <button
                      type="button"
                      className={`wb-layer-act${isLocked ? ' is-on' : ''}`}
                      title={isLocked ? 'Unlock' : 'Lock'}
                      aria-label={isLocked ? `Unlock ${label}` : `Lock ${label}`}
                      onClick={() =>
                        onOp({
                          type: 'update-nodes',
                          patches: [{ id: node.id, patch: { nvLocked: isLocked ? undefined : true } }],
                        })
                      }
                    >
                      <Icon name="lock" size={12} />
                    </button>
                  </div>
                )}
              </li>
            );
          })
        )}
      </ul>
    </aside>
  );
}
