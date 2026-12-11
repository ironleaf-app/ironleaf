// SPDX-License-Identifier: AGPL-3.0-or-later
// Interactive table card on the whiteboard: wraps cell text via field-sizing textareas, hugs the
// exact height of its rows (no empty bottom band), supports Tab / Shift+Tab / Enter cell movement,
// and provides a clean drag strip so the table can always be picked up and moved with a mouse.

import { memo, useLayoutEffect, useRef } from 'react';
import type { CanvasNode } from '../../../../../shared/project-canvas';
import { Icon } from '../../../components/Icon';
import { isEnterKey } from '../../../lib/enterKey';
import { nodeMeta } from './model';
import type { BoardOp } from './ops';

export interface TableCardProps {
  node: CanvasNode;
  canEdit: boolean;
  selected: boolean;
  onOp(op: BoardOp): void;
  onSelect?(): void;
  onSyncHeight?(height: number): void;
}

export const TableCard = memo(function TableCard({ node, canEdit, selected, onOp, onSelect, onSyncHeight }: TableCardProps) {
  const tbl = nodeMeta(node)?.table;
  const rootRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || !onSyncHeight) return;
    const report = () => {
      const h = Math.ceil(el.offsetHeight);
      if (h > 20 && Math.abs(h - node.height) > 2) onSyncHeight(h);
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [node.height, node.width, tbl?.rows.length, selected, onSyncHeight]);

  if (!tbl) return null;
  const rows = tbl.rows;
  const colCount = Math.max(1, ...rows.map((r) => r.length));

  const focusCell = (r: number, c: number) => {
    requestAnimationFrame(() => {
      const el = rootRef.current?.querySelector<HTMLTextAreaElement>(`textarea[data-rc="${r}:${c}"]`);
      el?.focus();
      el?.select();
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, r: number, c: number) => {
    e.stopPropagation();
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        if (c > 0) focusCell(r, c - 1);
        else if (r > 0) focusCell(r - 1, colCount - 1);
      } else {
        if (c + 1 < colCount) focusCell(r, c + 1);
        else if (r + 1 < rows.length) focusCell(r + 1, 0);
        else if (canEdit) {
          onOp({ type: 'table-edit', id: node.id, action: 'add-row' });
          focusCell(rows.length, 0);
        }
      }
      return;
    }
    if (isEnterKey(e) && !e.shiftKey) {
      e.preventDefault();
      if (r + 1 < rows.length) focusCell(r + 1, c);
      else if (canEdit) {
        onOp({ type: 'table-edit', id: node.id, action: 'add-row' });
        focusCell(rows.length, c);
      }
      return;
    }
    if (e.key === 'Escape') {
      (e.target as HTMLTextAreaElement).blur();
    }
  };

  return (
    <div ref={rootRef} className="wb-table-wrap">
      <div className="wb-table-grip" title="Drag to move table">
        <span className="wb-table-grip-dots" aria-hidden="true" />
      </div>
      <table ref={tableRef} className="wb-table">
        <tbody>
          {rows.map((row, r) => {
            const isHead = tbl.headers && r === 0;
            return (
              <tr key={r} className={isHead ? 'is-header' : undefined}>
                {Array.from({ length: colCount }, (_, c) => (
                  <td key={c} className="wb-table-cell">
                    <textarea
                      rows={1}
                      className="wb-table-input"
                      data-rc={`${r}:${c}`}
                      value={row[c] ?? ''}
                      readOnly={!canEdit}
                      placeholder={isHead ? `Column ${c + 1}` : ''}
                      aria-label={`Row ${r + 1}, column ${c + 1}`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (!selected) onSelect?.();
                      }}
                      onChange={(e) => onOp({ type: 'table-edit', id: node.id, action: 'set-cell', row: r, col: c, value: e.target.value })}
                      onKeyDown={(e) => handleKeyDown(e, r, c)}
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {selected && canEdit && (
        <div className="wb-table-foot" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="wb-table-act"
            title="Add row"
            onClick={() => onOp({ type: 'table-edit', id: node.id, action: 'add-row' })}
          >
            <Icon name="plus" size={12} />
            <span>Row</span>
          </button>
          <button
            type="button"
            className="wb-table-act"
            title="Remove last row"
            disabled={rows.length <= 1}
            onClick={() => onOp({ type: 'table-edit', id: node.id, action: 'remove-row' })}
          >
            <Icon name="minus" size={12} />
            <span>Row</span>
          </button>
          <button
            type="button"
            className="wb-table-act"
            title="Add column"
            onClick={() => onOp({ type: 'table-edit', id: node.id, action: 'add-col' })}
          >
            <Icon name="plus" size={12} />
            <span>Column</span>
          </button>
          <button
            type="button"
            className="wb-table-act"
            title="Remove last column"
            disabled={colCount <= 1}
            onClick={() => onOp({ type: 'table-edit', id: node.id, action: 'remove-col' })}
          >
            <Icon name="minus" size={12} />
            <span>Column</span>
          </button>
        </div>
      )}
    </div>
  );
});
