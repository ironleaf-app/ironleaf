// SPDX-License-Identifier: AGPL-3.0-or-later
// Direct Vector Ink Annotation overlay & toolbar for PDF pages.
// Captures stylus/pointer strokes with pressure sensitivity, normalizes to [0..1] page space,
// simplifies with Ramer-Douglas-Peucker, and auto-saves via `window.nv.ink` (with local fallback).

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  emptyInkDocument,
  eraseStrokesNear,
  INK_COLOR_LABELS,
  INK_COLOR_TOKENS,
  newInkStrokeId,
  normalizeInkPoint,
  renderedStrokeWidth,
  sanitizeInkDocument,
  simplifyInkPoints,
  strokeToSvgPath,
  type InkColorToken,
  type InkDocument,
  type InkPoint,
  type InkStroke,
  type InkTool,
} from '../../../../shared/ink-annotations';
import { Icon } from '../../components/Icon';
import { showError } from '../../state/store';

export type InkActiveTool = InkTool | 'eraser';

interface InkBridge {
  read(sourcePath: string): Promise<InkDocument | null>;
  save(sourcePath: string, doc: InkDocument): Promise<InkDocument>;
}

function getInkBridge(): InkBridge | null {
  const nv = typeof window !== 'undefined' ? (window as unknown as { nv?: { ink?: InkBridge } }).nv : undefined;
  return nv?.ink && typeof nv.ink.read === 'function' && typeof nv.ink.save === 'function' ? nv.ink : null;
}

function localKey(pdfPath: string): string {
  return `nv-pdf-ink:${pdfPath}`;
}

function readLocalFallback(pdfPath: string): InkDocument {
  try {
    const raw = localStorage.getItem(localKey(pdfPath));
    return raw ? sanitizeInkDocument(JSON.parse(raw), pdfPath) : emptyInkDocument(pdfPath);
  } catch {
    return emptyInkDocument(pdfPath);
  }
}

function writeLocalFallback(pdfPath: string, doc: InkDocument): void {
  try {
    localStorage.setItem(localKey(pdfPath), JSON.stringify(doc));
  } catch {
    // Storage full or unavailable; keep in memory.
  }
}

export interface PdfInkState {
  doc: InkDocument;
  tool: InkActiveTool;
  setTool: (tool: InkActiveTool) => void;
  color: InkColorToken;
  setColor: (color: InkColorToken) => void;
  penWidth: number;
  setPenWidth: (width: number) => void;
  saving: boolean;
  canUndo: (pageNumber: number) => boolean;
  addStroke: (pageNumber: number, stroke: InkStroke) => void;
  eraseAt: (pageNumber: number, nx: number, ny: number, radius?: number) => void;
  undoPage: (pageNumber: number) => void;
  clearPage: (pageNumber: number) => void;
  totalStrokes: number;
}

/** Manages loading, editing, per-page undo history, and debounced persistence of PDF ink annotations. */
export function usePdfInk(pdfPath: string, canEdit: boolean): PdfInkState {
  const [doc, setDoc] = useState<InkDocument>(() => emptyInkDocument(pdfPath));
  const [tool, setTool] = useState<InkActiveTool>('pen');
  const [color, setColor] = useState<InkColorToken>('ink');
  const [penWidth, setPenWidth] = useState<number>(3.5);
  const [saving, setSaving] = useState(false);
  const [undoDepth, setUndoDepth] = useState<Record<number, number>>({});

  const historyRef = useRef<Map<number, InkStroke[][]>>(new Map());
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const docRef = useRef<InkDocument>(doc);
  docRef.current = doc;

  useEffect(() => {
    let alive = true;
    historyRef.current.clear();
    setUndoDepth({});
    setDoc(emptyInkDocument(pdfPath));

    const bridge = getInkBridge();
    if (bridge) {
      void bridge
        .read(pdfPath)
        .then((loaded) => {
          if (alive) setDoc(sanitizeInkDocument(loaded, pdfPath));
        })
        .catch(() => {
          if (alive) setDoc(readLocalFallback(pdfPath));
        });
    } else {
      setDoc(readLocalFallback(pdfPath));
    }

    return () => {
      alive = false;
      clearTimeout(saveTimerRef.current);
    };
  }, [pdfPath]);

  const scheduleSave = useCallback(
    (next: InkDocument) => {
      if (!canEdit) return;
      clearTimeout(saveTimerRef.current);
      setSaving(true);
      saveTimerRef.current = setTimeout(() => {
        const bridge = getInkBridge();
        if (bridge) {
          void bridge
            .save(pdfPath, next)
            .catch((err) => {
              writeLocalFallback(pdfPath, next);
              showError(err);
            })
            .finally(() => setSaving(false));
        } else {
          writeLocalFallback(pdfPath, next);
          setSaving(false);
        }
      }, 280);
    },
    [pdfPath, canEdit],
  );

  const pushHistory = useCallback((pageNumber: number, prevStrokes: InkStroke[]) => {
    const stack = historyRef.current.get(pageNumber) ?? [];
    stack.push(prevStrokes);
    if (stack.length > 40) stack.shift();
    historyRef.current.set(pageNumber, stack);
    setUndoDepth((d) => ({ ...d, [pageNumber]: stack.length }));
  }, []);

  const commitPage = useCallback(
    (pageNumber: number, nextStrokes: InkStroke[], recordHistory: boolean) => {
      const prevDoc = docRef.current;
      const prevStrokes = prevDoc.pages[pageNumber] ?? [];
      if (recordHistory) pushHistory(pageNumber, prevStrokes);

      const nextPages: Record<number, InkStroke[]> = { ...prevDoc.pages };
      if (nextStrokes.length) nextPages[pageNumber] = nextStrokes;
      else delete nextPages[pageNumber];

      const nextDoc: InkDocument = { ...prevDoc, pages: nextPages };
      docRef.current = nextDoc;
      setDoc(nextDoc);
      scheduleSave(nextDoc);
    },
    [pushHistory, scheduleSave],
  );

  const addStroke = useCallback(
    (pageNumber: number, stroke: InkStroke) => {
      if (!canEdit) return;
      const prev = docRef.current.pages[pageNumber] ?? [];
      commitPage(pageNumber, [...prev, stroke], true);
    },
    [canEdit, commitPage],
  );

  const eraseAt = useCallback(
    (pageNumber: number, nx: number, ny: number, radius = 0.022) => {
      if (!canEdit) return;
      const prev = docRef.current.pages[pageNumber] ?? [];
      if (!prev.length) return;
      const remaining = eraseStrokesNear(prev, nx, ny, radius);
      if (remaining.length !== prev.length) {
        commitPage(pageNumber, remaining, true);
      }
    },
    [canEdit, commitPage],
  );

  const undoPage = useCallback(
    (pageNumber: number) => {
      if (!canEdit) return;
      const stack = historyRef.current.get(pageNumber);
      if (!stack || !stack.length) return;
      const previous = stack.pop()!;
      setUndoDepth((d) => ({ ...d, [pageNumber]: stack.length }));
      commitPage(pageNumber, previous, false);
    },
    [canEdit, commitPage],
  );

  const clearPage = useCallback(
    (pageNumber: number) => {
      if (!canEdit) return;
      const prev = docRef.current.pages[pageNumber] ?? [];
      if (!prev.length) return;
      commitPage(pageNumber, [], true);
    },
    [canEdit, commitPage],
  );

  const canUndo = useCallback((pageNumber: number) => (undoDepth[pageNumber] ?? 0) > 0, [undoDepth]);

  const totalStrokes = Object.values(doc.pages).reduce((sum, list) => sum + list.length, 0);

  return {
    doc,
    tool,
    setTool,
    color,
    setColor,
    penWidth,
    setPenWidth,
    saving,
    canUndo,
    addStroke,
    eraseAt,
    undoPage,
    clearPage,
    totalStrokes,
  };
}

const PEN_WIDTHS = [
  { label: 'Fine', value: 2.2 },
  { label: 'Medium', value: 3.5 },
  { label: 'Bold', value: 6 },
] as const;

export function PdfInkToolbar({
  ink,
  currentPage,
  canEdit,
  onClose,
}: {
  ink: PdfInkState;
  currentPage: number;
  canEdit: boolean;
  onClose: () => void;
}) {
  const pageStrokes = ink.doc.pages[currentPage] ?? [];
  return (
    <div className="ink-bar" role="toolbar" aria-label="PDF ink tools">
      <div className="ink-group" role="group" aria-label="Drawing tool">
        <button
          type="button"
          className={`ink-tool-btn${ink.tool === 'pen' ? ' is-active' : ''}`}
          aria-pressed={ink.tool === 'pen'}
          onClick={() => ink.setTool('pen')}
        >
          <Icon name="pencil" size={14} />
          <span>Pen</span>
        </button>
        <button
          type="button"
          className={`ink-tool-btn${ink.tool === 'highlighter' ? ' is-active' : ''}`}
          aria-pressed={ink.tool === 'highlighter'}
          onClick={() => ink.setTool('highlighter')}
        >
          <Icon name="highlight" size={14} />
          <span>Highlighter</span>
        </button>
        <button
          type="button"
          className={`ink-tool-btn${ink.tool === 'eraser' ? ' is-active' : ''}`}
          aria-pressed={ink.tool === 'eraser'}
          onClick={() => ink.setTool('eraser')}
        >
          <Icon name="scissors" size={14} />
          <span>Eraser</span>
        </button>
      </div>

      <span className="ink-sep" aria-hidden="true" />

      <div className="ink-group" role="group" aria-label="Ink colour">
        {INK_COLOR_TOKENS.map((token) => (
          <button
            key={token}
            type="button"
            className={`ink-swatch${ink.color === token ? ' is-active' : ''}`}
            data-color={token}
            title={INK_COLOR_LABELS[token]}
            aria-label={`Ink colour ${INK_COLOR_LABELS[token]}`}
            aria-pressed={ink.color === token}
            disabled={ink.tool === 'eraser'}
            onClick={() => ink.setColor(token)}
          />
        ))}
      </div>

      {ink.tool === 'pen' && (
        <>
          <span className="ink-sep" aria-hidden="true" />
          <div className="ink-group" role="group" aria-label="Pen width">
            {PEN_WIDTHS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={`ink-size-btn${ink.penWidth === opt.value ? ' is-active' : ''}`}
                aria-pressed={ink.penWidth === opt.value}
                onClick={() => ink.setPenWidth(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </>
      )}

      <span className="ink-spacer" />

      <span className="ink-status" role="status">
        {ink.saving ? 'Saving ink...' : pageStrokes.length ? `Page ${currentPage}: ${pageStrokes.length} ${pageStrokes.length === 1 ? 'stroke' : 'strokes'}` : `Page ${currentPage}`}
      </span>

      <button
        type="button"
        className="ink-tool-btn"
        disabled={!canEdit || !ink.canUndo(currentPage)}
        title="Undo last ink change on this page"
        onClick={() => ink.undoPage(currentPage)}
      >
        <Icon name="undo" size={14} />
        <span>Undo</span>
      </button>

      <button
        type="button"
        className="ink-tool-btn"
        disabled={!canEdit || pageStrokes.length === 0}
        title="Clear ink on this page"
        onClick={() => ink.clearPage(currentPage)}
      >
        <Icon name="trash" size={14} />
        <span>Clear page</span>
      </button>

      <button type="button" className="icon-button" title="Exit ink mode" aria-label="Exit ink mode" onClick={onClose}>
        <Icon name="close" size={15} />
      </button>
    </div>
  );
}

export interface PdfInkOverlayProps {
  pageNumber: number;
  width: number;
  height: number;
  active: boolean;
  canEdit: boolean;
  ink: PdfInkState;
}

/** Transparent SVG vector ink layer stacked directly over one PDF page. */
export function PdfInkOverlay({ pageNumber, width, height, active, canEdit, ink }: PdfInkOverlayProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const draftPointsRef = useRef<InkPoint[]>([]);
  const [draftStroke, setDraftStroke] = useState<InkStroke | null>(null);

  const strokes = ink.doc.pages[pageNumber] ?? [];
  const interactive = active && canEdit;

  const pointFromEvent = (e: React.PointerEvent<SVGSVGElement>): InkPoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    return normalizeInkPoint(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, pressure);
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = pointFromEvent(e);
    if (!pt) return;
    pointerIdRef.current = e.pointerId;
    svgRef.current?.setPointerCapture?.(e.pointerId);

    if (ink.tool === 'eraser') {
      ink.eraseAt(pageNumber, pt[0], pt[1]);
      return;
    }

    const widthVal = ink.tool === 'highlighter' ? 18 : ink.penWidth;
    draftPointsRef.current = [pt];
    setDraftStroke({
      id: newInkStrokeId(strokes.map((s) => s.id)),
      tool: ink.tool,
      colorToken: ink.color,
      width: widthVal,
      points: [pt],
      createdAt: Date.now(),
    });
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const pt = pointFromEvent(e);
    if (!pt) return;

    if (ink.tool === 'eraser') {
      ink.eraseAt(pageNumber, pt[0], pt[1]);
      return;
    }

    const pts = draftPointsRef.current;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 0.0012) return;
    const nextPts = [...pts, pt];
    draftPointsRef.current = nextPts;
    setDraftStroke((cur) => (cur ? { ...cur, points: nextPts } : null));
  };

  const finishStroke = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    try {
      svgRef.current?.releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture already ended.
    }
    if (!draftStroke) return;
    const simplified = simplifyInkPoints(draftPointsRef.current, 0.0018);
    const finalized: InkStroke = { ...draftStroke, points: simplified };
    draftPointsRef.current = [];
    setDraftStroke(null);
    if (finalized.points.length) {
      ink.addStroke(pageNumber, finalized);
    }
  };

  if (!interactive && !strokes.length) return null;

  const rendered = draftStroke ? [...strokes, draftStroke] : strokes;

  return (
    <svg
      ref={svgRef}
      className={`pdfv-ink-overlay${interactive ? ' is-active' : ' is-passive'}${interactive && ink.tool === 'eraser' ? ' is-eraser' : ''}`}
      width={width}
      height={height}
      viewBox={`0 0 ${Math.max(1, width)} ${Math.max(1, height)}`}
      aria-label={interactive ? `Ink annotation layer for page ${pageNumber}` : undefined}
      aria-hidden={!interactive}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
    >
      {rendered.map((stroke) => (
        <path
          key={stroke.id}
          className={`ink-stroke is-${stroke.tool}`}
          data-color={stroke.colorToken}
          d={strokeToSvgPath(stroke, width, height)}
          strokeWidth={renderedStrokeWidth(stroke, width)}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
