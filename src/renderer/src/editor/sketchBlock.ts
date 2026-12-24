// SPDX-License-Identifier: AGPL-3.0-or-later
// A sketch in any note (3.1 wave D, 9 Dec 2026, item #28; upgraded Phase 6 with inline freehand stylus ink):
// a drawing (.nvdraw, src/shared/drawing.ts) embedded on its own line, ![[Kitchen layout.nvdraw]], shows in Live
// Preview as the drawing itself, following light and dark, with "Draw inline" for direct pressure-sensitive
// stylus/pen/highlighter/eraser drawing right inside the note and "Open full canvas" to open it beside the note.

import { WidgetType, type EditorView } from '@codemirror/view';
import {
  addPoint,
  arrowHead,
  DRAW_PALETTE,
  DrawHistory,
  drawingBounds,
  drawingToSvg,
  hitTest,
  isDrawingPath,
  newDrawingText,
  newId,
  parseDrawing,
  serializeDrawing,
  strokeOutline,
  type DrawElement,
  type NamedColour,
  type StrokeElement,
} from '../../../shared/drawing';
import { errorMessage } from '../lib/errors';
import { linkTarget } from '../lib/links';
import { resolveFile } from '../lib/resolve';
import * as A from '../state/actions';
import { docs } from '../state/docs';
import { getState, toast } from '../state/store';

export type InlineInkTool = 'pen' | 'highlighter' | 'eraser';

export interface InlineSketchCmd {
  action: 'activate' | 'config' | 'convert' | 'clear';
  file?: string;
  tool?: InlineInkTool;
  colour?: NamedColour;
  width?: number;
}

const INLINE_SKETCH_CMD_EVENT = 'nv-inline-sketch-cmd';
const pendingInlineAutoOpen = new Map<string, { tool?: InlineInkTool; colour?: NamedColour; width?: number }>();

/** Broadcasts a live command from the Studio Draw ribbon to mounted inline sketch canvases. */
export function dispatchInlineSketchCmd(cmd: InlineSketchCmd): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent<InlineSketchCmd>(INLINE_SKETCH_CMD_EVENT, { detail: cmd }));
}

export interface InlineInkSwatch {
  colour: NamedColour;
  label: string;
  token: string;
}

/** Five architectural ink swatches mapped cleanly onto `.nvdraw` named colours and CSS tokens. */
export const INLINE_INK_SWATCHES: readonly InlineInkSwatch[] = [
  { colour: 'ink', label: 'Graphite', token: '--draw-ink' },
  { colour: 'green', label: 'Forest emerald', token: '--draw-green' },
  { colour: 'blue', label: 'Cobalt', token: '--draw-blue' },
  { colour: 'orange', label: 'Amber', token: '--draw-orange' },
  { colour: 'red', label: 'Terracotta', token: '--draw-red' },
];

export const INLINE_INK_WIDTHS: readonly { id: 'thin' | 'medium' | 'thick'; label: string; width: number }[] = [
  { id: 'thin', label: 'Thin', width: 2.5 },
  { id: 'medium', label: 'Medium', width: 4.5 },
  { id: 'thick', label: 'Thick', width: 8.5 },
];

export interface InlineSketchState {
  elements: DrawElement[];
  highlighters: Set<string>;
  extra: Record<string, unknown>;
  version: number;
}

const PALM_REJECTION_MS = 600;
const HIGHLIGHTER_WIDTH_MULT = 3.2;

/** Parses raw `.nvdraw` JSON text into an editable inline sketch state preserving highlighter metadata. */
export function loadInlineSketchState(rawText: string): InlineSketchState {
  const parsed = parseDrawing(rawText);
  const extra: Record<string, unknown> = { ...(parsed.extra ?? {}) };
  const rawHl = Array.isArray(extra.highlighters) ? extra.highlighters : [];
  const validIds = new Set(parsed.elements.map((e) => e.id));
  const highlighters = new Set(rawHl.filter((id): id is string => typeof id === 'string' && validIds.has(id)));
  return { elements: parsed.elements, highlighters, extra, version: parsed.version };
}

/** Serializes an `InlineSketchState` back to portable `.nvdraw` JSON compatible with `DrawingView`. */
export function serializeInlineSketchState(state: InlineSketchState): string {
  const validIds = new Set(state.elements.map((e) => e.id));
  const keptHl = [...state.highlighters].filter((id) => validIds.has(id));
  const nextExtra: Record<string, unknown> = { ...state.extra };
  if (keptHl.length) nextExtra.highlighters = keptHl;
  else delete nextExtra.highlighters;
  return serializeDrawing({
    elements: state.elements,
    version: state.version,
    ...(Object.keys(nextExtra).length ? { extra: nextExtra } : {}),
  });
}

/** Pure helper appending a freehand stroke (pen or highlighter) to an inline sketch state. */
export function appendInlineStroke(
  state: InlineSketchState,
  points: readonly [number, number, number][],
  opts: { colour: NamedColour; width: number; highlighter?: boolean },
): InlineSketchState {
  if (!points.length) return state;
  const taken = new Set(state.elements.map((e) => e.id));
  const id = newId(taken);
  const stroke: StrokeElement = {
    id,
    kind: 'stroke',
    colour: opts.colour,
    width: opts.highlighter ? Math.min(48, opts.width * HIGHLIGHTER_WIDTH_MULT) : opts.width,
    points: points.map(([x, y, p]) => [x, y, p]),
  };
  const nextHighlighters = new Set(state.highlighters);
  if (opts.highlighter) nextHighlighters.add(id);
  return {
    ...state,
    elements: [...state.elements, stroke],
    highlighters: nextHighlighters,
  };
}

/** Pure hit-test eraser removing any strokes/elements intersecting `(x, y)` within `radius`. */
export function eraseInlineSketchAt(
  state: InlineSketchState,
  x: number,
  y: number,
  radius = 10,
): { state: InlineSketchState; erased: number } {
  const kept: DrawElement[] = [];
  let erased = 0;
  for (const el of state.elements) {
    if (hitTest(el, x, y, radius)) erased++;
    else kept.push(el);
  }
  if (!erased) return { state, erased: 0 };
  const validIds = new Set(kept.map((e) => e.id));
  const nextHl = new Set([...state.highlighters].filter((id) => validIds.has(id)));
  return { state: { ...state, elements: kept, highlighters: nextHl }, erased };
}

/** Palm rejection rule: ignore touch contact while a stylus pen is active or just lifted. */
export function isPalmTouchRejected(pointerType: string, activePen: boolean, lastPenAt: number, now: number): boolean {
  if (pointerType !== 'touch') return false;
  return activePen || (lastPenAt > 0 && now - lastPenAt < PALM_REJECTION_MS);
}

/** W3C Pointer Events check for stylus barrel eraser button or inverted pen eraser tip. */
export function isStylusEraserEvent(ev: { pointerType?: string; button?: number; buttons?: number }): boolean {
  return ev.pointerType === 'pen' && (ev.button === 5 || ((ev.buttons ?? 0) & 32) !== 0);
}

/** Clean fallback Markdown when converting an inline sketch to text without an image recogniser. */
export function sketchToFallbackMarkdown(file: string, elements: readonly DrawElement[]): string {
  const name = (file.split('/').pop() ?? file).replace(/\.nvdraw$/i, '');
  const textEls = elements.filter((e) => e.kind === 'text').map((e) => e.text.trim()).filter(Boolean);
  if (textEls.length) {
    return `> **${name} notes**\n>\n${textEls.map((line) => `> - ${line.replace(/\n/g, ' ')}`).join('\n')}`;
  }
  const strokeCount = elements.filter((e) => e.kind === 'stroke').length;
  return `> **${name} notes**: ${strokeCount} ${strokeCount === 1 ? 'ink stroke' : 'ink strokes'} captured from [[${file}]].`;
}

/** The drawing's picture, kept a short while so typing in the note never reads the file again. */
const cache = new Map<string, { at: number; version: number; svg: string; empty: boolean; state: InlineSketchState }>();

interface Viewport {
  originX: number;
  originY: number;
  scale: number;
  width: number;
  height: number;
}

function computeViewport(elements: readonly DrawElement[], cssWidth: number, cssHeight: number): Viewport {
  const w = Math.max(240, cssWidth);
  const h = Math.max(220, cssHeight);
  const b = drawingBounds([...elements]);
  if (!b) return { originX: 0, originY: 0, scale: 1, width: w, height: h };
  const pad = 28;
  const fitX = (w - pad * 2) / Math.max(1, b.w);
  const fitY = (h - pad * 2) / Math.max(1, b.h);
  const scale = Math.min(1, Math.max(0.25, Math.min(fitX, fitY)));
  const originX = b.x - (w / scale - b.w) / 2;
  const originY = b.y - (h / scale - b.h) / 2;
  return { originX, originY, scale, width: w, height: h };
}

function resolveCanvasColour(canvas: HTMLCanvasElement, colour: string): string {
  const dark = typeof document !== 'undefined' && document.documentElement?.dataset?.theme === 'dark';
  const swatch = INLINE_INK_SWATCHES.find((s) => s.colour === colour);
  if (swatch && typeof getComputedStyle === 'function') {
    const cssVal = getComputedStyle(canvas).getPropertyValue(swatch.token).trim();
    if (cssVal) return cssVal;
  }
  if (colour in DRAW_PALETTE.light) {
    return DRAW_PALETTE[dark ? 'dark' : 'light'][colour as NamedColour];
  }
  return /^#[0-9a-f]{6}$/i.test(colour) ? colour : DRAW_PALETTE[dark ? 'dark' : 'light'].ink;
}

function drawElementOnCanvas(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  el: DrawElement,
  isHighlighter: boolean,
  dark: boolean,
): void {
  const fill = resolveCanvasColour(canvas, el.colour);
  ctx.save();
  if (isHighlighter) {
    ctx.globalAlpha = 0.34;
    ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
  }
  switch (el.kind) {
    case 'stroke': {
      const pathStr = strokeOutline(el.points, el.width);
      if (pathStr && typeof Path2D !== 'undefined') {
        ctx.fillStyle = fill;
        ctx.fill(new Path2D(pathStr));
      } else if (el.points.length) {
        ctx.strokeStyle = fill;
        ctx.lineWidth = el.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(el.points[0]![0], el.points[0]![1]);
        for (let i = 1; i < el.points.length; i++) ctx.lineTo(el.points[i]![0], el.points[i]![1]);
        ctx.stroke();
      }
      break;
    }
    case 'rect': {
      ctx.strokeStyle = fill;
      ctx.lineWidth = el.width;
      ctx.lineJoin = 'round';
      if (el.fill) {
        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = fill;
        ctx.fillRect(el.x, el.y, el.w, el.h);
        ctx.restore();
      }
      ctx.strokeRect(el.x, el.y, el.w, el.h);
      break;
    }
    case 'ellipse': {
      ctx.strokeStyle = fill;
      ctx.lineWidth = el.width;
      ctx.beginPath();
      ctx.ellipse(el.x + el.w / 2, el.y + el.h / 2, Math.max(0.5, el.w / 2), Math.max(0.5, el.h / 2), 0, 0, Math.PI * 2);
      if (el.fill) {
        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.restore();
      }
      ctx.stroke();
      break;
    }
    case 'line':
    case 'arrow': {
      ctx.strokeStyle = fill;
      ctx.lineWidth = el.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(el.x1, el.y1);
      ctx.lineTo(el.x2, el.y2);
      if (el.kind === 'arrow') {
        const [a, b] = arrowHead(el);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(el.x2, el.y2);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      break;
    }
    case 'text': {
      ctx.fillStyle = fill;
      ctx.font = `${el.size}px Geist, system-ui, sans-serif`;
      ctx.textBaseline = 'top';
      el.text.split('\n').forEach((line, idx) => {
        ctx.fillText(line, el.x, el.y + idx * el.size * 1.3);
      });
      break;
    }
  }
  ctx.restore();
}

export class SketchWidget extends WidgetType {
  constructor(
    readonly file: string,
    readonly version: number,
  ) {
    super();
  }
  eq(other: SketchWidget) {
    return other.file === this.file && other.version === this.version;
  }
  get estimatedHeight() {
    return 240;
  }
  toDOM(view?: EditorView) {
    const box = document.createElement('div');
    box.className = 'cm-nv-embed is-block nv-sketch';
    box.setAttribute('role', 'figure');
    box.setAttribute('aria-label', `Sketch: ${this.file.split('/').pop()}`);

    // Keep art as child[0] for preview layout and test stability.
    const art = document.createElement('div');
    art.className = 'nv-sketch-art';

    const bar = document.createElement('div');
    bar.className = 'nv-sketch-bar';
    const name = document.createElement('span');
    name.className = 'nv-sketch-name';
    name.textContent = (this.file.split('/').pop() ?? '').replace(/\.nvdraw$/i, '');

    const barActions = document.createElement('div');
    barActions.className = 'nv-sketch-actions';

    const inlineToggle = document.createElement('button');
    inlineToggle.type = 'button';
    inlineToggle.className = 'nv-sketch-draw nv-sketch-inline-btn';
    inlineToggle.textContent = 'Draw inline';
    inlineToggle.title = 'Sketch directly inside this note with stylus or mouse';
    inlineToggle.setAttribute('aria-pressed', 'false');

    const openFull = document.createElement('button');
    openFull.type = 'button';
    openFull.className = 'nv-sketch-draw';
    openFull.textContent = 'Open full canvas';
    openFull.title = 'Open the sketch beside the note in the full drawing view';

    inlineToggle.addEventListener('mousedown', (e) => e.preventDefault());
    openFull.addEventListener('mousedown', (e) => e.preventDefault());
    openFull.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      A.openPath(this.file, { where: 'right' });
    });

    barActions.append(inlineToggle, openFull);
    bar.append(name, barActions);

    // Inline drawing stage & compact floating ink toolbar (hidden until Draw inline is toggled on).
    const stage = document.createElement('div');
    stage.className = 'nv-sketch-stage';

    const inkBar = document.createElement('div');
    inkBar.className = 'nv-sketch-ink-bar';
    inkBar.setAttribute('role', 'toolbar');
    inkBar.setAttribute('aria-label', 'Inline ink tools');

    const canvas = document.createElement('canvas');
    canvas.className = 'nv-sketch-canvas';
    canvas.setAttribute('aria-label', `Inline drawing surface for ${name.textContent}`);

    stage.append(inkBar, canvas);
    box.append(art, stage, bar);

    let sketchState: InlineSketchState = { elements: [], highlighters: new Set(), extra: {}, version: 1 };
    let drawingMode = false;
    let activeTool: InlineInkTool = 'pen';
    let activeColour: NamedColour = 'ink';
    let activeWidth = INLINE_INK_WIDTHS[1]!.width;
    let viewport: Viewport = { originX: 0, originY: 0, scale: 1, width: 640, height: 280 };
    let liveStroke: StrokeElement | null = null;
    let liveHighlighter = false;
    let activePointerId: number | null = null;
    let activePenPointerId: number | null = null;
    let lastPenAt = 0;
    let barrelErasing = false;
    let converting = false;
    const history = new DrawHistory(120);
    const hlHistoryUndo: Set<string>[] = [];
    const hlHistoryRedo: Set<string>[] = [];

    const showPreview = (svg: string, empty: boolean) => {
      art.innerHTML = empty ? '<span class="nv-sketch-empty">An empty sketch. Choose Draw inline to start.</span>' : svg;
    };

    const refreshPreviewFromState = () => {
      const svg = drawingToSvg(sketchState.elements, { look: 'css', margin: 16 });
      const empty = !sketchState.elements.length;
      cache.set(this.file, { at: Date.now(), version: this.version, svg, empty, state: sketchState });
      showPreview(svg, empty);
    };

    const persistState = async () => {
      const serialized = serializeInlineSketchState(sketchState);
      refreshPreviewFromState();
      try {
        if (docs.text(this.file) !== undefined) {
          docs.update(this.file, serialized, 'inline-sketch');
        }
        await window.nv.files.writeText(this.file, serialized);
      } catch (err) {
        toast(errorMessage(err) || 'Could not save the inline sketch.');
      }
    };

    const renderCanvas = () => {
      if (!drawingMode || typeof canvas.getContext !== 'function') return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : { width: 640, height: 280 };
      const cssW = Math.max(240, Math.round(rect.width || 640));
      const cssH = Math.max(220, Math.round(rect.height || 280));
      const dpr = Math.max(1, Math.min(3, (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      viewport = { ...viewport, width: cssW, height: cssH };
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      ctx.scale(viewport.scale, viewport.scale);
      ctx.translate(-viewport.originX, -viewport.originY);
      const dark = typeof document !== 'undefined' && document.documentElement?.dataset?.theme === 'dark';
      for (const el of sketchState.elements) {
        drawElementOnCanvas(ctx, canvas, el, sketchState.highlighters.has(el.id), dark);
      }
      if (liveStroke) {
        drawElementOnCanvas(ctx, canvas, liveStroke, liveHighlighter, dark);
      }
      ctx.restore();
    };

    // Build compact floating ink toolbar controls.
    const toolButtons = new Map<InlineInkTool, HTMLButtonElement>();
    const swatchButtons = new Map<NamedColour, HTMLButtonElement>();
    const widthButtons = new Map<number, HTMLButtonElement>();
    let undoBtn!: HTMLButtonElement;
    let redoBtn!: HTMLButtonElement;
    let clearBtn!: HTMLButtonElement;
    let convertBtn!: HTMLButtonElement;

    const syncToolbarState = () => {
      for (const [tool, btn] of toolButtons) {
        if (activeTool === tool) btn.classList.add('is-active');
        else btn.classList.remove('is-active');
        btn.setAttribute('aria-pressed', activeTool === tool ? 'true' : 'false');
      }
      for (const [col, btn] of swatchButtons) {
        if (activeColour === col) btn.classList.add('is-active');
        else btn.classList.remove('is-active');
        btn.setAttribute('aria-pressed', activeColour === col ? 'true' : 'false');
      }
      for (const [w, btn] of widthButtons) {
        if (activeWidth === w) btn.classList.add('is-active');
        else btn.classList.remove('is-active');
        btn.setAttribute('aria-pressed', activeWidth === w ? 'true' : 'false');
      }
      if (undoBtn) undoBtn.disabled = !history.canUndo;
      if (redoBtn) redoBtn.disabled = !history.canRedo;
      if (clearBtn) clearBtn.disabled = sketchState.elements.length === 0;
      if (convertBtn) convertBtn.disabled = converting || sketchState.elements.length === 0;
      if (activeTool === 'eraser') canvas.classList.add('is-eraser');
      else canvas.classList.remove('is-eraser');
    };

    const mkInkBtn = (label: string, title: string, cls = 'nv-sketch-ink-btn') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = cls;
      btn.textContent = label;
      btn.title = title;
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      return btn;
    };

    const toolsGroup = document.createElement('div');
    toolsGroup.className = 'nv-sketch-ink-group';
    for (const [tool, label] of [
      ['pen', 'Pen'],
      ['highlighter', 'Highlighter'],
      ['eraser', 'Eraser'],
    ] as const) {
      const btn = mkInkBtn(label, label);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        activeTool = tool;
        syncToolbarState();
      });
      toolButtons.set(tool, btn);
      toolsGroup.appendChild(btn);
    }

    const sep1 = document.createElement('span');
    sep1.className = 'nv-sketch-ink-sep';

    const swatchesGroup = document.createElement('div');
    swatchesGroup.className = 'nv-sketch-ink-group';
    swatchesGroup.setAttribute('role', 'group');
    swatchesGroup.setAttribute('aria-label', 'Ink colour');
    for (const sw of INLINE_INK_SWATCHES) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'nv-sketch-swatch';
      dot.dataset.inkColour = sw.colour;
      dot.title = sw.label;
      dot.setAttribute('aria-label', sw.label);
      dot.addEventListener('mousedown', (e) => e.preventDefault());
      dot.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        activeColour = sw.colour;
        if (activeTool === 'eraser') activeTool = 'pen';
        syncToolbarState();
      });
      swatchButtons.set(sw.colour, dot);
      swatchesGroup.appendChild(dot);
    }

    const sep2 = document.createElement('span');
    sep2.className = 'nv-sketch-ink-sep';

    const widthGroup = document.createElement('div');
    widthGroup.className = 'nv-sketch-ink-group';
    for (const w of INLINE_INK_WIDTHS) {
      const btn = mkInkBtn(w.label, `${w.label} stroke width`, 'nv-sketch-ink-btn is-compact');
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        activeWidth = w.width;
        syncToolbarState();
      });
      widthButtons.set(w.width, btn);
      widthGroup.appendChild(btn);
    }

    const sep3 = document.createElement('span');
    sep3.className = 'nv-sketch-ink-sep';

    const actionsGroup = document.createElement('div');
    actionsGroup.className = 'nv-sketch-ink-group';

    undoBtn = mkInkBtn('Undo', 'Undo last stroke');
    undoBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const prev = history.undo(sketchState.elements);
      if (!prev) return;
      hlHistoryRedo.push(new Set(sketchState.highlighters));
      const prevHl = hlHistoryUndo.pop() ?? new Set<string>();
      sketchState = { ...sketchState, elements: prev, highlighters: prevHl };
      syncToolbarState();
      renderCanvas();
      void persistState();
    });

    redoBtn = mkInkBtn('Redo', 'Redo undone stroke');
    redoBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const next = history.redo(sketchState.elements);
      if (!next) return;
      hlHistoryUndo.push(new Set(sketchState.highlighters));
      const nextHl = hlHistoryRedo.pop() ?? new Set<string>();
      sketchState = { ...sketchState, elements: next, highlighters: nextHl };
      syncToolbarState();
      renderCanvas();
      void persistState();
    });

    clearBtn = mkInkBtn('Clear', 'Clear all strokes in this sketch');
    clearBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!sketchState.elements.length) return;
      history.push(sketchState.elements);
      hlHistoryUndo.push(new Set(sketchState.highlighters));
      hlHistoryRedo.length = 0;
      sketchState = { ...sketchState, elements: [], highlighters: new Set() };
      syncToolbarState();
      renderCanvas();
      void persistState();
    });

    convertBtn = mkInkBtn('Convert to text', 'Recognise handwritten ink and insert Markdown below this sketch');
    convertBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (converting || !sketchState.elements.length) return;
      converting = true;
      convertBtn.textContent = 'Converting...';
      syncToolbarState();
      void (async () => {
        try {
          let markdown = '';
          const pngBase64 = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : '';
          const inkBridge = (window.nv as unknown as { ink?: { toMarkdown?: (p: string, page: number, png?: string) => Promise<{ markdown?: string }> } })?.ink;
          if (pngBase64 && inkBridge && typeof inkBridge.toMarkdown === 'function') {
            const res = await inkBridge.toMarkdown(this.file, 1, pngBase64).catch(() => null);
            if (res?.markdown?.trim()) markdown = res.markdown.trim();
          }
          if (!markdown) {
            markdown = sketchToFallbackMarkdown(this.file, sketchState.elements);
          }
          if (view) {
            const pos = view.posAtDOM(box);
            const line = view.state.doc.lineAt(pos);
            const insert = `\n\n${markdown}\n`;
            view.dispatch({
              changes: { from: line.to, to: line.to, insert },
              selection: { anchor: line.to + insert.length },
              userEvent: 'input.sketch-to-text',
            });
            toast('Inserted converted text below the sketch.');
          } else {
            await navigator.clipboard?.writeText(markdown).catch(() => undefined);
            toast('Copied converted text to clipboard.');
          }
        } catch (err) {
          toast(errorMessage(err) || 'Could not convert sketch to text.');
        } finally {
          converting = false;
          convertBtn.textContent = 'Convert to text';
          syncToolbarState();
        }
      })();
    });

    actionsGroup.append(undoBtn, redoBtn, clearBtn, convertBtn);
    inkBar.append(toolsGroup, sep1, swatchesGroup, sep2, widthGroup, sep3, actionsGroup);

    const pushUndoSnapshot = () => {
      history.push(sketchState.elements);
      hlHistoryUndo.push(new Set(sketchState.highlighters));
      hlHistoryRedo.length = 0;
    };

    const toScenePoint = (clientX: number, clientY: number): [number, number] => {
      const rect = canvas.getBoundingClientRect();
      const x = viewport.originX + (clientX - rect.left) / viewport.scale;
      const y = viewport.originY + (clientY - rect.top) / viewport.scale;
      return [x, y];
    };

    const pressureOf = (ev: PointerEvent): number => (ev.pointerType === 'mouse' || !ev.pressure ? 0.5 : ev.pressure);

    const eraseAtClient = (clientX: number, clientY: number, pushed: { done: boolean }) => {
      const [sx, sy] = toScenePoint(clientX, clientY);
      const radius = Math.max(8, 12 / viewport.scale);
      const res = eraseInlineSketchAt(sketchState, sx, sy, radius);
      if (res.erased > 0) {
        if (!pushed.done) {
          pushUndoSnapshot();
          pushed.done = true;
        }
        sketchState = res.state;
        syncToolbarState();
        renderCanvas();
      }
    };

    let eraseSnapshot = { done: false };

    canvas.addEventListener('pointerdown', (ev) => {
      if (!drawingMode || !getState().canEdit) return;
      const now = Date.now();
      if (ev.pointerType === 'pen') {
        activePenPointerId = ev.pointerId;
        lastPenAt = now;
      }
      if (isPalmTouchRejected(ev.pointerType, activePenPointerId !== null, lastPenAt, now)) return;
      if (ev.button !== 0 && !isStylusEraserEvent(ev)) return;

      ev.preventDefault();
      ev.stopPropagation();
      activePointerId = ev.pointerId;
      barrelErasing = isStylusEraserEvent(ev);
      if (typeof canvas.setPointerCapture === 'function') {
        try {
          canvas.setPointerCapture(ev.pointerId);
        } catch {
          // Pointer capture unavailable in synthetic test events.
        }
      }

      if (activeTool === 'eraser' || barrelErasing) {
        eraseSnapshot = { done: false };
        eraseAtClient(ev.clientX, ev.clientY, eraseSnapshot);
        return;
      }

      const [sx, sy] = toScenePoint(ev.clientX, ev.clientY);
      liveHighlighter = activeTool === 'highlighter';
      liveStroke = {
        id: newId(new Set(sketchState.elements.map((e) => e.id))),
        kind: 'stroke',
        colour: activeColour,
        width: liveHighlighter ? Math.min(48, activeWidth * HIGHLIGHTER_WIDTH_MULT) : activeWidth,
        points: [[sx, sy, pressureOf(ev)]],
      };
      renderCanvas();
    });

    canvas.addEventListener('pointermove', (ev) => {
      if (activePointerId !== ev.pointerId) return;
      if (ev.pointerType === 'pen') lastPenAt = Date.now();
      ev.preventDefault();
      const samples = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : [ev];
      const list = samples.length ? samples : [ev];
      if (activeTool === 'eraser' || barrelErasing) {
        for (const s of list) eraseAtClient(s.clientX, s.clientY, eraseSnapshot);
        return;
      }
      if (!liveStroke) return;
      for (const s of list) {
        const [sx, sy] = toScenePoint(s.clientX, s.clientY);
        liveStroke = { ...liveStroke, points: addPoint(liveStroke.points, sx, sy, pressureOf(s), 0.75) };
      }
      renderCanvas();
    });

    const finishPointer = (ev: PointerEvent) => {
      if (ev.pointerType === 'pen' && activePenPointerId === ev.pointerId) {
        activePenPointerId = null;
        lastPenAt = Date.now();
      }
      if (activePointerId !== ev.pointerId) return;
      activePointerId = null;
      const wasErasing = activeTool === 'eraser' || barrelErasing;
      barrelErasing = false;
      if (wasErasing) {
        if (eraseSnapshot.done) {
          eraseSnapshot = { done: false };
          void persistState();
        }
        return;
      }
      if (liveStroke && liveStroke.points.length) {
        pushUndoSnapshot();
        sketchState = appendInlineStroke(sketchState, liveStroke.points, {
          colour: activeColour,
          width: activeWidth,
          highlighter: liveHighlighter,
        });
        liveStroke = null;
        syncToolbarState();
        renderCanvas();
        void persistState();
      } else {
        liveStroke = null;
      }
    };

    canvas.addEventListener('pointerup', finishPointer);
    canvas.addEventListener('pointercancel', finishPointer);

    const setInlineDrawMode = (on: boolean) => {
      if (on && !getState().canEdit) return;
      drawingMode = on;
      if (on) {
        box.classList.add('is-inline-drawing');
        inlineToggle.classList.add('is-active');
        inlineToggle.textContent = 'Done drawing';
        inlineToggle.setAttribute('aria-pressed', 'true');
        const rect = typeof box.getBoundingClientRect === 'function' ? box.getBoundingClientRect() : { width: 640 };
        viewport = computeViewport(sketchState.elements, Math.max(240, rect.width - 24), 280);
        syncToolbarState();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            renderCanvas();
            view?.requestMeasure();
          });
        } else {
          renderCanvas();
        }
      } else {
        box.classList.remove('is-inline-drawing');
        inlineToggle.classList.remove('is-active');
        inlineToggle.textContent = 'Draw inline';
        inlineToggle.setAttribute('aria-pressed', 'false');
        refreshPreviewFromState();
        view?.requestMeasure();
      }
    };

    inlineToggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setInlineDrawMode(!drawingMode);
    });

    // Kept only for the same version: a sketch just saved is read again at once (3.1 review, 9 Dec 2026).
    const kept = cache.get(this.file);
    if (kept && kept.version === this.version && Date.now() - kept.at < 4000) {
      sketchState = kept.state;
      showPreview(kept.svg, kept.empty);
      syncToolbarState();
    } else {
      void window.nv.files
        .readText(this.file)
        .then(
          (text) => {
            sketchState = loadInlineSketchState(text);
            const svg = drawingToSvg(sketchState.elements, { look: 'css', margin: 16 });
            cache.set(this.file, { at: Date.now(), version: this.version, svg, empty: !sketchState.elements.length, state: sketchState });
            showPreview(svg, !sketchState.elements.length);
            syncToolbarState();
            if (drawingMode) renderCanvas();
          },
          () => showPreview('', true),
        )
        // A file that isn't a drawing (or is damaged) says so rather than showing nothing.
        .catch(() => {
          art.innerHTML = '<span class="nv-sketch-empty">This sketch can’t be read. Choose Open full canvas to see why.</span>';
        });
    }

    // A double-click on the drawing preview enters inline draw mode directly.
    art.addEventListener('dblclick', () => setInlineDrawMode(true));

    // Listen for live Draw ribbon commands (tool, ink colour, stroke width, clear, convert).
    const onRibbonCmd = (ev: Event) => {
      if (!box.isConnected) {
        window.removeEventListener(INLINE_SKETCH_CMD_EVENT, onRibbonCmd);
        return;
      }
      const cmd = (ev as CustomEvent<InlineSketchCmd>).detail;
      if (!cmd) return;
      if (cmd.file && cmd.file !== this.file) return;
      if (cmd.tool) activeTool = cmd.tool;
      if (cmd.colour) activeColour = cmd.colour;
      if (typeof cmd.width === 'number') activeWidth = cmd.width;
      if (cmd.action === 'activate') {
        setInlineDrawMode(true);
        box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (cmd.action === 'config') {
        syncToolbarState();
      } else if (cmd.action === 'clear' && drawingMode) {
        clearBtn.click();
      } else if (cmd.action === 'convert') {
        if (!drawingMode) setInlineDrawMode(true);
        convertBtn.click();
      }
    };
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener(INLINE_SKETCH_CMD_EVENT, onRibbonCmd);
    }

    const autoCfg = pendingInlineAutoOpen.get(this.file);
    if (autoCfg) {
      pendingInlineAutoOpen.delete(this.file);
      if (autoCfg.tool) activeTool = autoCfg.tool;
      if (autoCfg.colour) activeColour = autoCfg.colour;
      if (typeof autoCfg.width === 'number') activeWidth = autoCfg.width;
      setInlineDrawMode(true);
    }
    return box;
  }
  ignoreEvent() {
    return true;
  }
}

/** The widget for a block embed when it names a drawing, else null (the usual embed is made). */
export function sketchWidget(target: string, from: string | undefined, version: number): SketchWidget | null {
  if (!/\.nvdraw$/i.test(target.split('#')[0])) return null;
  const file = resolveFile(target.split('#')[0], from);
  return file && isDrawingPath(file) ? new SketchWidget(file, version) : null;
}

/** Inserts a live inline stylus drawing canvas directly inside the active note (without splitting away). */
export async function insertInlineSketch(
  view: EditorView,
  opts?: { tool?: InlineInkTool; colour?: NamedColour; width?: number },
): Promise<void> {
  const note = A.activePath();
  if (!note || !/\.md$/i.test(note)) {
    toast('Open a note first, then draw inline on it.');
    return;
  }
  // If this note already has a mounted inline sketch widget, engage it right away instead of creating duplicates.
  const existing = view.dom.querySelector<HTMLElement>('.nv-sketch');
  if (existing) {
    dispatchInlineSketchCmd({ action: 'activate', tool: opts?.tool, colour: opts?.colour, width: opts?.width });
    return;
  }
  const folder = note.includes('/') ? note.slice(0, note.lastIndexOf('/')) : '';
  const title = (note.split('/').pop() ?? 'Note').replace(/\.md$/i, '');
  try {
    const rel = await window.nv.files.create(folder, `${title} ink`, '.nvdraw', newDrawingText());
    pendingInlineAutoOpen.set(rel, opts ?? { tool: 'pen', colour: 'ink', width: 4.5 });
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const embed = `![[${linkTarget(rel, note)}]]`;
    const insert = line.text.trim() ? `\n\n${embed}\n` : `${embed}\n`;
    view.dispatch({ changes: { from: line.to, to: line.to, insert }, selection: { anchor: line.to + insert.length } });
  } catch (err) {
    toast(errorMessage(err) || 'The inline ink canvas wasn’t made.');
  }
}

/** "Sketch": a new drawing beside the note, embedded on a line of its own below the caret, opened beside it to draw. */
export async function insertSketch(view: EditorView): Promise<void> {
  const note = A.activePath();
  if (!note || !/\.md$/i.test(note)) {
    toast('Open a note first, then add a sketch to it.');
    return;
  }
  const folder = note.includes('/') ? note.slice(0, note.lastIndexOf('/')) : '';
  const title = (note.split('/').pop() ?? 'Note').replace(/\.md$/i, '');
  try {
    const rel = await window.nv.files.create(folder, `${title} sketch`, '.nvdraw', newDrawingText());
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const embed = `![[${linkTarget(rel, note)}]]`;
    const insert = line.text.trim() ? `\n\n${embed}\n` : `${embed}\n`;
    view.dispatch({ changes: { from: line.to, insert }, selection: { anchor: line.to + insert.length } });
    A.openPath(rel, { where: 'right' });
  } catch (err) {
    toast(errorMessage(err) || 'The sketch wasn’t made.');
  }
}
