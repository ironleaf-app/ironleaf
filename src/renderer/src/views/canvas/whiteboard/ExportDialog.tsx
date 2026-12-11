// SPDX-License-Identifier: AGPL-3.0-or-later
// Native <dialog> to save a whiteboard as PNG, SVG, or PDF (whole board, selection, or any frame).

import { useEffect, useRef, useState } from 'react';
import type { CanvasBoard, CanvasNode } from '../../../../../shared/project-canvas';
import { Icon } from '../../../components/Icon';
import { showError, toast } from '../../../state/store';
import {
  boardToSvg,
  exportPdfHtml,
  readExportPalette,
  selectExportSlice,
  svgToPngBytes,
  type ExportBackground,
  type ExportScope,
} from './export';
import { framesInOrder } from './model';

export type ExportFormat = 'png' | 'svg' | 'pdf';

export interface ExportDialogProps {
  board: CanvasBoard;
  boardName: string;
  selectedIds: Set<string>;
  initialScope?: ExportScope;
  initialFrameId?: string;
  onClose(): void;
}

export function ExportDialog({
  board,
  boardName,
  selectedIds,
  initialScope,
  initialFrameId,
  onClose,
}: ExportDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const saveBtnRef = useRef<HTMLButtonElement>(null);
  const pressedOutside = useRef(false);
  const frames: CanvasNode[] = framesInOrder(board);
  const hasSelection = selectedIds.size > 0;

  const [format, setFormat] = useState<ExportFormat>('png');
  const [scope, setScope] = useState<ExportScope>(
    initialScope ?? (initialFrameId ? 'frame' : hasSelection ? 'selection' : 'all'),
  );
  const [frameId, setFrameId] = useState<string>(initialFrameId ?? frames[0]?.id ?? '');
  const [background, setBackground] = useState<ExportBackground>('theme');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg || dlg.open) return;
    dlg.showModal();
    saveBtnRef.current?.focus();
  }, []);

  const isOutside = (clientX: number, clientY: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return false;
    return clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom;
  };

  const slice = selectExportSlice(board, { scope, selectedIds, frameId });

  const runExport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const palette = readExportPalette();
      const chosenFrame = frames.find((f) => f.id === frameId);
      const suffix =
        scope === 'frame' && chosenFrame?.label
          ? `${boardName} – ${chosenFrame.label}`
          : scope === 'selection'
            ? `${boardName} – Selection`
            : boardName;

      if (format === 'svg') {
        const { svg } = boardToSvg(board, { scope, selectedIds, frameId, background, palette });
        const file = await window.nv.exports.drawing(suffix, 'svg', svg);
        if (file) toast(`Saved ${suffix} as SVG.`, { label: 'Show', run: () => void window.nv.exports.reveal(file) });
      } else if (format === 'png') {
        const { svg, width, height } = boardToSvg(board, { scope, selectedIds, frameId, background, palette });
        const bytes = await svgToPngBytes(svg, width, height, 2);
        const file = await window.nv.exports.drawing(suffix, 'png', bytes);
        if (file) toast(`Saved ${suffix} as PNG.`, { label: 'Show', run: () => void window.nv.exports.reveal(file) });
      } else {
        // PDF: if exporting whole board with multiple named frames, render one crisp page per frame;
        // otherwise render the selected slice cleanly on a single fitted page.
        const pages =
          scope === 'all' && frames.length > 1
            ? frames.map((f, idx) => ({
                label: f.label || `Frame ${idx + 1}`,
                ...boardToSvg(board, { scope: 'frame', frameId: f.id, background: 'white', palette }),
              }))
            : [{ label: scope === 'frame' ? chosenFrame?.label : boardName, ...boardToSvg(board, { scope, selectedIds, frameId, background: 'white', palette }) }];
        const html = exportPdfHtml(suffix, pages);
        const file = await window.nv.exports.brandPdf(suffix, html);
        if (file) toast(`Saved ${suffix} as PDF.`, { label: 'Show', run: () => void window.nv.exports.reveal(file) });
      }
      onClose();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={ref}
      className="wb-dialog wb-export-dialog"
      aria-labelledby="wb-export-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOutside.current = isOutside(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pressedOutside.current && isOutside(e.clientX, e.clientY)) onClose();
        pressedOutside.current = false;
      }}
    >
      <div className="wb-dialog-head">
        <div>
          <h2 id="wb-export-title">Save whiteboard</h2>
          <p className="wb-dialog-sub">Export the whole board, a named frame, or what you selected.</p>
        </div>
        <button type="button" className="wb-icon-btn" title="Close (Esc)" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="wb-export-body">
        <fieldset className="wb-fieldset">
          <legend>Format</legend>
          <div className="wb-seg-group">
            {(
              [
                ['png', 'PNG image'],
                ['svg', 'SVG vector'],
                ['pdf', 'PDF document'],
              ] as [ExportFormat, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`wb-seg-btn${format === id ? ' active' : ''}`}
                aria-pressed={format === id}
                onClick={() => setFormat(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="wb-fieldset">
          <legend>What to include</legend>
          <div className="wb-seg-group">
            <button
              type="button"
              className={`wb-seg-btn${scope === 'all' ? ' active' : ''}`}
              aria-pressed={scope === 'all'}
              onClick={() => setScope('all')}
            >
              Whole board
            </button>
            <button
              type="button"
              className={`wb-seg-btn${scope === 'selection' ? ' active' : ''}`}
              aria-pressed={scope === 'selection'}
              disabled={!hasSelection}
              title={hasSelection ? 'Export only the selected items' : 'Select one or more items first'}
              onClick={() => setScope('selection')}
            >
              Selection ({selectedIds.size})
            </button>
            <button
              type="button"
              className={`wb-seg-btn${scope === 'frame' ? ' active' : ''}`}
              aria-pressed={scope === 'frame'}
              disabled={!frames.length}
              title={frames.length ? 'Export one frame and everything inside it' : 'Add a frame first'}
              onClick={() => setScope('frame')}
            >
              Frame
            </button>
          </div>

          {scope === 'frame' && frames.length > 0 && (
            <label className="wb-field">
              <span>Frame</span>
              <select value={frameId} onChange={(e) => setFrameId(e.target.value)}>
                {frames.map((f, i) => (
                  <option key={f.id} value={f.id}>
                    {f.label || `Frame ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}
        </fieldset>

        {format !== 'pdf' && (
          <fieldset className="wb-fieldset">
            <legend>Background</legend>
            <div className="wb-seg-group">
              {(
                [
                  ['theme', 'Board theme'],
                  ['white', 'White'],
                  ['transparent', 'Transparent'],
                ] as [ExportBackground, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`wb-seg-btn${background === id ? ' active' : ''}`}
                  aria-pressed={background === id}
                  onClick={() => setBackground(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <p className="wb-export-summary">
          {slice.nodes.length} {slice.nodes.length === 1 ? 'item' : 'items'} · {Math.round(slice.box.width)} × {Math.round(slice.box.height)} px
          {format === 'pdf' && scope === 'all' && frames.length > 1 ? ` · ${frames.length} frame pages` : ''}
        </p>
      </div>

      <div className="wb-dialog-foot">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button ref={saveBtnRef} type="button" className="btn pri" disabled={busy || !slice.nodes.length} onClick={() => void runExport()}>
          {busy ? 'Saving…' : format === 'png' ? 'Save as PNG' : format === 'svg' ? 'Save as SVG' : 'Save as PDF'}
        </button>
      </div>
    </dialog>
  );
}
