// SPDX-License-Identifier: AGPL-3.0-or-later
// Direct Vector Ink Annotation overlay & toolbar for PDF pages.
// Captures high-Hz coalesced stylus/pointer strokes with variable-width calligraphic pressure outlines,
// palm rejection, hardware tail/barrel eraser support, per-page Undo/Redo, 1-click marked-up PDF export,
// and Ink -> Markdown recognition.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildMarkedUpPdf,
  emptyInkDocument,
  eraseStrokesNear,
  INK_COLOR_LABELS,
  INK_COLOR_RGB,
  INK_COLOR_TOKENS,
  markedUpPdfPathFor,
  newInkStrokeId,
  normalizeInkPoint,
  sanitizeInkDocument,
  simplifyInkPoints,
  strokeOutlineToSvgPath,
  type InkColorToken,
  type InkDocument,
  type InkPoint,
  type InkStroke,
  type InkTool,
} from '../../../../shared/ink-annotations';
import { openMenu } from '../../components/Menu';
import { Btn, Pick, PickOne, Tool } from '../../desk/kit/parts';
import { fileUrl } from '../../lib/resolve';
import * as A from '../../state/actions';
import { showError, toast } from '../../state/store';

export type InkActiveTool = InkTool | 'eraser';

interface InkBridge {
  read(sourcePath: string): Promise<InkDocument | null>;
  save(sourcePath: string, doc: InkDocument): Promise<InkDocument>;
  exportPdf?(sourcePath: string, doc?: InkDocument): Promise<{ ok: boolean; path: string; pagesAnnotated: number; strokeCount: number }>;
  toMarkdown?(sourcePath: string, pageNumber: number, imagePngBase64?: string): Promise<{ ok: boolean; markdown: string; lines: string[]; source: string }>;
}

function getInkBridge(): InkBridge | null {
  const nv = typeof window !== 'undefined' ? (window as unknown as { nv?: { ink?: InkBridge } }).nv : undefined;
  return nv?.ink && typeof nv.ink.read === 'function' && typeof nv.ink.save === 'function' ? nv.ink : null;
}

/** True when a stylus hardware tail or barrel eraser button is pressed (`buttons === 32` or `button === 5`). */
export function isStylusEraserEvent(ev: { pointerType?: string; buttons?: number; button?: number }): boolean {
  if (ev.pointerType && ev.pointerType !== 'pen') return false;
  const buttons = ev.buttons ?? 0;
  return buttons === 32 || (buttons & 32) !== 0 || ev.button === 5;
}

/** True when touch input should be ignored so palm/fingers scroll/pinch while stylus writes. */
export function shouldRejectPalmEvent(
  ev: { pointerType?: string },
  state: { penOnly: boolean; penDetected: boolean },
): boolean {
  return ev.pointerType === 'touch' && (state.penOnly || state.penDetected);
}

/** Renders one page's calligraphic ink strokes to an offscreen PNG data URL + raw PNG bytes for OCR / vision AI. */
async function renderPageInkToPng(strokes: readonly InkStroke[], width = 1200, height = 1600): Promise<{ dataUrl: string; bytes: Uint8Array } | null> {
  if (typeof document === 'undefined' || !strokes.length) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  for (const stroke of strokes) {
    const d = strokeOutlineToSvgPath(stroke, width, height);
    if (!d) continue;
    const [r, g, b] = INK_COLOR_RGB[stroke.colorToken] ?? INK_COLOR_RGB.ink;
    ctx.save();
    ctx.fillStyle = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
    if (stroke.tool === 'highlighter') {
      ctx.globalAlpha = 0.36;
      ctx.globalCompositeOperation = 'multiply';
    }
    if (typeof Path2D !== 'undefined') {
      ctx.fill(new Path2D(d));
    }
    ctx.restore();
  }
  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { dataUrl, bytes };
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
  penOnly: boolean;
  setPenOnly: (on: boolean) => void;
  penDetected: boolean;
  markPenDetected: () => void;
  saving: boolean;
  exporting: boolean;
  converting: boolean;
  canUndo: (pageNumber: number) => boolean;
  canRedo: (pageNumber: number) => boolean;
  addStroke: (pageNumber: number, stroke: InkStroke) => void;
  eraseAt: (pageNumber: number, nx: number, ny: number, radius?: number) => void;
  undoPage: (pageNumber: number) => void;
  redoPage: (pageNumber: number) => void;
  clearPage: (pageNumber: number) => void;
  exportMarkedUpPdf: () => Promise<void>;
  convertPageInkToMarkdown: (pageNumber: number) => Promise<void>;
  totalStrokes: number;
}

/** Manages loading, editing, per-page undo/redo history, palm rejection, PDF export, Ink->Markdown, and persistence. */
export function usePdfInk(pdfPath: string, canEdit: boolean): PdfInkState {
  const [doc, setDoc] = useState<InkDocument>(() => emptyInkDocument(pdfPath));
  const [tool, setTool] = useState<InkActiveTool>('pen');
  const [color, setColor] = useState<InkColorToken>('ink');
  const [penWidth, setPenWidth] = useState<number>(3.5);
  const [penOnly, setPenOnly] = useState<boolean>(false);
  const [penDetected, setPenDetected] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [converting, setConverting] = useState(false);
  const [undoDepth, setUndoDepth] = useState<Record<number, number>>({});
  const [redoDepth, setRedoDepth] = useState<Record<number, number>>({});

  const historyRef = useRef<Map<number, InkStroke[][]>>(new Map());
  const redoRef = useRef<Map<number, InkStroke[][]>>(new Map());
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const docRef = useRef<InkDocument>(doc);
  docRef.current = doc;

  useEffect(() => {
    let alive = true;
    historyRef.current.clear();
    redoRef.current.clear();
    setUndoDepth({});
    setRedoDepth({});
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
    if (stack.length > 50) stack.shift();
    historyRef.current.set(pageNumber, stack);
    redoRef.current.delete(pageNumber);
    setUndoDepth((d) => ({ ...d, [pageNumber]: stack.length }));
    setRedoDepth((d) => (d[pageNumber] ? { ...d, [pageNumber]: 0 } : d));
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
      const currentStrokes = docRef.current.pages[pageNumber] ?? [];
      const redoStack = redoRef.current.get(pageNumber) ?? [];
      redoStack.push(currentStrokes);
      if (redoStack.length > 50) redoStack.shift();
      redoRef.current.set(pageNumber, redoStack);

      const previous = stack.pop()!;
      setUndoDepth((d) => ({ ...d, [pageNumber]: stack.length }));
      setRedoDepth((d) => ({ ...d, [pageNumber]: redoStack.length }));
      commitPage(pageNumber, previous, false);
    },
    [canEdit, commitPage],
  );

  const redoPage = useCallback(
    (pageNumber: number) => {
      if (!canEdit) return;
      const redoStack = redoRef.current.get(pageNumber);
      if (!redoStack || !redoStack.length) return;
      const currentStrokes = docRef.current.pages[pageNumber] ?? [];
      const undoStack = historyRef.current.get(pageNumber) ?? [];
      undoStack.push(currentStrokes);
      if (undoStack.length > 50) undoStack.shift();
      historyRef.current.set(pageNumber, undoStack);

      const next = redoStack.pop()!;
      setUndoDepth((d) => ({ ...d, [pageNumber]: undoStack.length }));
      setRedoDepth((d) => ({ ...d, [pageNumber]: redoStack.length }));
      commitPage(pageNumber, next, false);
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

  const markPenDetected = useCallback(() => {
    setPenDetected(true);
  }, []);

  const exportMarkedUpPdf = useCallback(async () => {
    if (exporting) return;
    const currentDoc = docRef.current;
    const strokeCount = Object.values(currentDoc.pages).reduce((s, l) => s + l.length, 0);
    if (!strokeCount) {
      toast('Draw at least one ink stroke before exporting.');
      return;
    }
    setExporting(true);
    try {
      const bridge = getInkBridge();
      if (bridge?.exportPdf) {
        const res = await bridge.exportPdf(pdfPath, currentDoc);
        toast(`Saved marked-up PDF to ${res.path}.`, {
          label: 'Open',
          run: () => A.openPath(res.path, { where: 'tab' }),
        });
        return;
      }

      // Renderer fallback when preload doesn't yet expose `ink.exportPdf`: build the vector PDF locally.
      let sourceBytes = new Uint8Array(0);
      try {
        const resp = await fetch(fileUrl(pdfPath));
        if (resp.ok) sourceBytes = new Uint8Array(await resp.arrayBuffer());
      } catch {
        // Build standalone annotated vector PDF when source bytes aren't fetchable.
      }
      const built = buildMarkedUpPdf(sourceBytes, currentDoc);
      const outName = markedUpPdfPathFor(pdfPath).split('/').pop() ?? 'marked-up.pdf';
      if (window.nv?.files?.saveAttachment) {
        const savedRel = await window.nv.files.saveAttachment(outName, built.bytes, pdfPath);
        toast(`Exported marked-up PDF: ${savedRel}`, {
          label: 'Open',
          run: () => A.openPath(savedRel, { where: 'tab' }),
        });
      } else {
        const blob = new Blob([built.bytes.slice()], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = outName;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast(`Downloaded ${outName}.`);
      }
    } catch (err) {
      showError(err);
    } finally {
      setExporting(false);
    }
  }, [exporting, pdfPath]);

  const convertPageInkToMarkdown = useCallback(
    async (pageNumber: number) => {
      if (converting) return;
      const pageStrokes = docRef.current.pages[pageNumber] ?? [];
      if (!pageStrokes.length) {
        toast(`Page ${pageNumber} has no ink strokes to convert yet.`);
        return;
      }
      setConverting(true);
      try {
        const rendered = await renderPageInkToPng(pageStrokes);
        const bridge = getInkBridge();
        let markdown = '';

        if (bridge?.toMarkdown) {
          const res = await bridge.toMarkdown(pdfPath, pageNumber, rendered?.dataUrl);
          markdown = res.markdown;
        } else if (rendered && window.nv?.files?.saveAttachment && window.nv?.ocr?.copyImageText) {
          const tempRel = await window.nv.files.saveAttachment(
            `${pdfPath.split('/').pop()?.replace(/\.pdf$/i, '') || 'page'}-p${pageNumber}-ink.png`,
            rendered.bytes,
            pdfPath,
          );
          const ocr = await window.nv.ocr.copyImageText(tempRel).catch(() => null);
          if (ocr?.lines?.length) {
            markdown = `## Page ${pageNumber} ink notes\n\n${ocr.lines.map((l) => `- ${l}`).join('\n')}`;
          }
        }

        if (!markdown.trim()) {
          markdown = `## Page ${pageNumber} ink notes\n\n- ${pageStrokes.length} ${pageStrokes.length === 1 ? 'ink annotation' : 'ink annotations'} on [[${pdfPath}#page=${pageNumber}]]`;
        }

        await navigator.clipboard?.writeText(markdown).catch(() => undefined);
        toast(`Copied Page ${pageNumber} ink notes as Markdown.`);
      } catch (err) {
        showError(err);
      } finally {
        setConverting(false);
      }
    },
    [converting, pdfPath],
  );

  const canUndo = useCallback((pageNumber: number) => (undoDepth[pageNumber] ?? 0) > 0, [undoDepth]);
  const canRedo = useCallback((pageNumber: number) => (redoDepth[pageNumber] ?? 0) > 0, [redoDepth]);

  const totalStrokes = Object.values(doc.pages).reduce((sum, list) => sum + list.length, 0);

  return {
    doc,
    tool,
    setTool,
    color,
    setColor,
    penWidth,
    setPenWidth,
    penOnly,
    setPenOnly,
    penDetected,
    markPenDetected,
    saving,
    exporting,
    converting,
    canUndo,
    canRedo,
    addStroke,
    eraseAt,
    undoPage,
    redoPage,
    clearPage,
    exportMarkedUpPdf,
    convertPageInkToMarkdown,
    totalStrokes,
  };
}

/** Ink on a page is the same by day and by night, as it is in the copy saved with the drawing in it: the paper stays white. */
const inkOf = (t: InkColorToken) => `rgb(${(INK_COLOR_RGB[t] ?? INK_COLOR_RGB.ink).map((c) => Math.round(c * 255)).join(' ')})`;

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

  // Keyboard shortcuts for Undo (Ctrl+Z) and Redo (Ctrl+Y / Ctrl+Shift+Z) while in ink mode.
  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.matches('input, textarea') || target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        if (!ink.canUndo(currentPage)) return;
        e.preventDefault();
        ink.undoPage(currentPage);
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        if (!ink.canRedo(currentPage)) return;
        e.preventDefault();
        ink.redoPage(currentPage);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, currentPage, ink]);

  const penOnly = ink.penOnly || ink.penDetected;
  return (
    <div className="pl-pdf-line" role="toolbar" aria-label="Drawing on it">
      <PickOne name="Draw with" value={ink.tool} onChange={ink.setTool} of={[{ id: 'pen', label: 'Pen' }, { id: 'highlighter', label: 'Highlighter' }, { id: 'eraser', label: 'Eraser' }]} />
      {ink.tool !== 'eraser' && (
        <span className="pl-inks" role="group" aria-label="Ink">
          {INK_COLOR_TOKENS.map((t) => <button key={t} type="button" title={INK_COLOR_LABELS[t]} aria-label={`Ink: ${INK_COLOR_LABELS[t].toLowerCase()}`} aria-pressed={ink.color === t} style={{ background: inkOf(t) }} onClick={() => ink.setColor(t)} />)}
        </span>
      )}
      {ink.tool === 'pen' && <Pick name="How thick" menu={() => PEN_WIDTHS.map((w) => ({ label: w.label, checked: ink.penWidth === w.value, run: () => ink.setPenWidth(w.value) }))}>{PEN_WIDTHS.find((w) => w.value === ink.penWidth)?.label ?? 'Medium'}</Pick>}
      <span className="d-gap" />
      <span className="d-count" role="status">{ink.saving ? 'Saving' : ink.converting ? 'Reading your writing' : ink.exporting ? 'Making the copy' : ''}</span>
      <Tool icon="undo" name="Undo (Ctrl+Z)" disabled={!canEdit || !ink.canUndo(currentPage)} onClick={() => ink.undoPage(currentPage)} />
      <Tool icon="undo" className="pl-flip" name="Redo (Ctrl+Y)" disabled={!canEdit || !ink.canRedo(currentPage)} onClick={() => ink.redoPage(currentPage)} />
      <Tool icon="more" name="More for drawing" onClick={(e) => openMenu(e.currentTarget, [
        { label: 'Turn the writing on this page into words', icon: 'text', disabled: ink.converting || !pageStrokes.length, run: () => void ink.convertPageInkToMarkdown(currentPage) },
        { label: 'Save a copy of the PDF with the drawing in it', icon: 'download', disabled: ink.exporting || !ink.totalStrokes, run: () => void ink.exportMarkedUpPdf() },
        { label: 'Only the pen draws, fingers move the page', icon: 'pencil', checked: penOnly, run: () => ink.setPenOnly(!ink.penOnly) },
        { separator: true },
        { label: 'Rub out this page', icon: 'trash', danger: true, disabled: !canEdit || !pageStrokes.length, run: () => ink.clearPage(currentPage) },
      ])} />
      <Btn kind="quiet" onClick={onClose}>Done</Btn>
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

/** Transparent SVG calligraphic vector ink layer stacked directly over one PDF page. */
export function PdfInkOverlay({ pageNumber, width, height, active, canEdit, ink }: PdfInkOverlayProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const draftPathRef = useRef<SVGPathElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const hardwareErasingRef = useRef<boolean>(false);
  const draftStrokeRef = useRef<InkStroke | null>(null);
  const draftPointsRef = useRef<InkPoint[]>([]);

  const strokes = ink.doc.pages[pageNumber] ?? [];
  const interactive = active && canEdit;
  const palmRejection = ink.penOnly || ink.penDetected;

  const pointFromClient = (clientX: number, clientY: number, pointerType: string, rawPressure: number): InkPoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const pressure = pointerType === 'pen' && rawPressure > 0 ? rawPressure : 0.5;
    return normalizeInkPoint(clientX - rect.left, clientY - rect.top, rect.width, rect.height, pressure);
  };

  const syncDraftDom = (stroke: InkStroke | null) => {
    const el = draftPathRef.current;
    if (!el) return;
    if (!stroke || !stroke.points.length) {
      el.setAttribute('d', '');
      return;
    }
    el.setAttribute('fill', inkOf(stroke.colorToken));
    el.toggleAttribute('data-wash', stroke.tool === 'highlighter');
    el.setAttribute('d', strokeOutlineToSvgPath(stroke, width, height));
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    if (e.pointerType === 'pen' && !ink.penDetected) {
      ink.markPenDetected();
    }
    // Palm rejection: let fingers scroll/pinch while pen writes.
    if (shouldRejectPalmEvent(e, { penOnly: ink.penOnly, penDetected: ink.penDetected })) {
      return;
    }

    const hwEraser = isStylusEraserEvent(e);
    if (e.button !== 0 && !hwEraser) return;

    e.preventDefault();
    e.stopPropagation();
    const pt = pointFromClient(e.clientX, e.clientY, e.pointerType, e.pressure);
    if (!pt) return;
    pointerIdRef.current = e.pointerId;
    hardwareErasingRef.current = hwEraser;
    svgRef.current?.setPointerCapture?.(e.pointerId);

    if (ink.tool === 'eraser' || hwEraser) {
      ink.eraseAt(pageNumber, pt[0], pt[1]);
      return;
    }

    const widthVal = ink.tool === 'highlighter' ? 18 : ink.penWidth;
    draftPointsRef.current = [pt];
    const draft: InkStroke = {
      id: newInkStrokeId(strokes.map((s) => s.id)),
      tool: ink.tool,
      colorToken: ink.color,
      width: widthVal,
      points: [pt],
      createdAt: Date.now(),
    };
    draftStrokeRef.current = draft;
    syncDraftDom(draft);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || pointerIdRef.current !== e.pointerId) return;
    if (shouldRejectPalmEvent(e, { penOnly: ink.penOnly, penDetected: ink.penDetected })) {
      return;
    }
    e.preventDefault();

    const nativeEv = e.nativeEvent as PointerEvent;
    const coalesced = typeof nativeEv.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : [];
    const samples = coalesced.length ? coalesced : [nativeEv];

    const erasing = ink.tool === 'eraser' || hardwareErasingRef.current || isStylusEraserEvent(e);
    if (erasing) {
      for (const sample of samples) {
        const pt = pointFromClient(sample.clientX, sample.clientY, sample.pointerType, sample.pressure);
        if (pt) ink.eraseAt(pageNumber, pt[0], pt[1]);
      }
      return;
    }

    const draft = draftStrokeRef.current;
    if (!draft) return;

    const pts = draftPointsRef.current;
    let added = false;
    for (const sample of samples) {
      const pt = pointFromClient(sample.clientX, sample.clientY, sample.pointerType, sample.pressure);
      if (!pt) continue;
      const prev = pts[pts.length - 1];
      if (prev && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 0.0009) continue;
      pts.push(pt);
      added = true;
    }
    if (!added) return;

    // Direct SVG DOM path update during drag — avoids full React tree re-render on every pointermove!
    draft.points = pts;
    syncDraftDom(draft);
  };

  const finishStroke = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    hardwareErasingRef.current = false;
    try {
      svgRef.current?.releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture already ended.
    }
    const draft = draftStrokeRef.current;
    draftStrokeRef.current = null;
    const rawPoints = draftPointsRef.current;
    draftPointsRef.current = [];
    syncDraftDom(null);
    if (!draft || !rawPoints.length) return;
    const simplified = simplifyInkPoints(rawPoints, 0.0014);
    const finalized: InkStroke = { ...draft, points: simplified };
    if (finalized.points.length) {
      ink.addStroke(pageNumber, finalized);
    }
  };

  if (!interactive && !strokes.length) return null;

  return (
    <svg
      ref={svgRef}
      className="rd-ink"
      data-with={interactive ? ink.tool : undefined}
      data-fingers={palmRejection || undefined}
      width={width}
      height={height}
      viewBox={`0 0 ${Math.max(1, width)} ${Math.max(1, height)}`}
      aria-label={interactive ? `Page ${pageNumber}, to draw on` : undefined}
      aria-hidden={!interactive}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
    >
      {strokes.map((stroke) => (
        <path
          key={stroke.id}
          fill={inkOf(stroke.colorToken)}
          data-wash={stroke.tool === 'highlighter' ? '' : undefined}
          d={strokeOutlineToSvgPath(stroke, width, height)}
        />
      ))}
      <path ref={draftPathRef} d="" />
    </svg>
  );
}
