// SPDX-License-Identifier: AGPL-3.0-or-later
// Export a whiteboard (whole board, a single frame, or the current selection) to standalone SVG,
// high-DPI PNG bytes, or print-ready PDF HTML.

import type { CanvasBoard, CanvasEdge, CanvasNode } from '../../../../../shared/project-canvas';
import { bounds, edgePath, facing, type Rect } from '../geometry';
import { inkData, inkShape, isInk } from '../ink';
import {
  boardMeta,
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
  nodesInsideFrame,
  votesForNode,
} from './model';
import { shapeAnchor, shapeGeometry } from './shapes';

export interface ExportPalette {
  bg: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  edge: string;
  ink: string;
  accent: string;
  fontUi: string;
  presets: Record<string, string>;
}

export const LIGHT_FALLBACK_PALETTE: ExportPalette = {
  bg: '#f2f4f7',
  surface: '#ffffff',
  border: '#ccd4df',
  text: '#141a2e',
  textMuted: '#565e70',
  edge: '#6d7588',
  ink: '#141a2e',
  accent: '#357553',
  fontUi: 'system-ui, -apple-system, sans-serif',
  presets: {
    '1': '#c4473a',
    '2': '#d07a2c',
    '3': '#c9a227',
    '4': '#4b8a55',
    '5': '#3b8a99',
    '6': '#7b55a8',
  },
};

/** Reads the active app theme's resolved tokens so exported files match the screen. */
export function readExportPalette(): ExportPalette {
  if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') return LIGHT_FALLBACK_PALETTE;
  const s = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    bg: pick('--bg-side', LIGHT_FALLBACK_PALETTE.bg),
    surface: pick('--bg-raised', LIGHT_FALLBACK_PALETTE.surface),
    border: pick('--canvas-card-border', LIGHT_FALLBACK_PALETTE.border),
    text: pick('--text-strong', LIGHT_FALLBACK_PALETTE.text),
    textMuted: pick('--text-muted', LIGHT_FALLBACK_PALETTE.textMuted),
    edge: pick('--canvas-edge', LIGHT_FALLBACK_PALETTE.edge),
    ink: pick('--draw-ink', pick('--text-strong', LIGHT_FALLBACK_PALETTE.ink)),
    accent: pick('--accent', LIGHT_FALLBACK_PALETTE.accent),
    fontUi: pick('--font-ui', LIGHT_FALLBACK_PALETTE.fontUi),
    presets: {
      '1': pick('--canvas-1', LIGHT_FALLBACK_PALETTE.presets['1']),
      '2': pick('--canvas-2', LIGHT_FALLBACK_PALETTE.presets['2']),
      '3': pick('--canvas-3', LIGHT_FALLBACK_PALETTE.presets['3']),
      '4': pick('--canvas-4', LIGHT_FALLBACK_PALETTE.presets['4']),
      '5': pick('--canvas-5', LIGHT_FALLBACK_PALETTE.presets['5']),
      '6': pick('--canvas-6', LIGHT_FALLBACK_PALETTE.presets['6']),
    },
  };
}

export type ExportScope = 'all' | 'selection' | 'frame';
export type ExportBackground = 'theme' | 'white' | 'transparent';

export interface ExportOptions {
  scope: ExportScope;
  selectedIds?: Set<string>;
  frameId?: string;
  background?: ExportBackground;
  palette?: ExportPalette;
  padding?: number;
}

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Simple word wrapper for SVG `<text>` lines. */
function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const out: string[] = [];
  const paragraphs = text.replace(/\r/g, '').split('\n');
  for (const para of paragraphs) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (candidate.length <= maxChars || !line) {
        line = candidate;
      } else {
        out.push(line);
        line = w;
        if (out.length >= maxLines) return out;
      }
    }
    if (line) out.push(line);
    if (out.length >= maxLines) return out.slice(0, maxLines);
  }
  return out.slice(0, maxLines);
}

const FONT_PX: Record<string, number> = { s: 13, m: 15, l: 19, xl: 25 };

function resolveColour(key: string | undefined, palette: ExportPalette): string | undefined {
  if (!key) return undefined;
  if (palette.presets[key]) return palette.presets[key];
  if (/^#[0-9a-f]{3,8}$/i.test(key)) return key;
  return undefined;
}

/** Selects the nodes, edges, and bounding box for the chosen export scope. */
export function selectExportSlice(
  board: CanvasBoard,
  opts: Pick<ExportOptions, 'scope' | 'selectedIds' | 'frameId'>,
): { nodes: CanvasNode[]; edges: CanvasEdge[]; box: Rect } {
  let nodes: CanvasNode[] = board.nodes;
  let clipBox: Rect | null = null;

  if (opts.scope === 'frame' && opts.frameId) {
    const frame = board.nodes.find((n) => n.id === opts.frameId);
    if (frame) {
      const inside = nodesInsideFrame(board.nodes, frame);
      nodes = [frame, ...inside];
      clipBox = { x: frame.x, y: frame.y - 36, width: frame.width, height: frame.height + 36 };
    }
  } else if (opts.scope === 'selection' && opts.selectedIds?.size) {
    const picked = new Set(opts.selectedIds);
    // Include items inside any selected frame/group.
    for (const n of board.nodes) {
      if (picked.has(n.id) && n.type === 'group') {
        for (const child of nodesInsideFrame(board.nodes, n)) picked.add(child.id);
      }
    }
    nodes = board.nodes.filter((n) => picked.has(n.id));
  }

  const ids = new Set(nodes.map((n) => n.id));
  const edges = board.edges.filter((e) => {
    if (opts.scope === 'selection' && opts.selectedIds?.has(e.id)) return true;
    return ids.has(e.fromNode) && ids.has(e.toNode);
  });

  if (!nodes.length) {
    return { nodes: [], edges: [], box: { x: 0, y: 0, width: 800, height: 500 } };
  }
  const b = clipBox ?? bounds(nodes.map((n) => (n.type === 'group' ? { x: n.x, y: n.y - 34, width: n.width, height: n.height + 34 } : n)));
  return { nodes, edges, box: b };
}

function renderTextBlock(
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: { size: number; align: 'left' | 'centre' | 'right'; colour: string; bold?: boolean; valign: 'top' | 'middle'; font: string },
): string {
  if (!text.trim()) return '';
  const charW = opts.size * 0.54;
  const maxChars = Math.max(8, Math.floor(w / charW));
  const lineH = opts.size * 1.38;
  const maxLines = Math.max(1, Math.floor(h / lineH));
  const lines = wrapText(text, maxChars, maxLines);
  const blockH = lines.length * lineH;
  const startY = opts.valign === 'middle' ? y + (h - blockH) / 2 + opts.size * 0.85 : y + opts.size * 0.95;
  const anchor = opts.align === 'left' ? 'start' : opts.align === 'right' ? 'end' : 'middle';
  const tx = opts.align === 'left' ? x : opts.align === 'right' ? x + w : x + w / 2;
  const weight = opts.bold ? ' font-weight="650"' : '';
  const tspans = lines
    .map((line, i) => `<tspan x="${Math.round(tx)}" dy="${i === 0 ? 0 : Math.round(lineH)}">${esc(line || ' ')}</tspan>`)
    .join('');
  return `<text x="${Math.round(tx)}" y="${Math.round(startY)}" text-anchor="${anchor}" fill="${esc(opts.colour)}" font-family="${esc(opts.font)}" font-size="${opts.size}"${weight}>${tspans}</text>`;
}

/** Generates a complete standalone SVG string for the requested board slice. */
export function boardToSvg(board: CanvasBoard, opts: ExportOptions): { svg: string; width: number; height: number } {
  // Always use a crisp light-surface palette when exporting onto white paper (including PDFs),
  // even if the app is currently in Dark mode, so dark ink remains readable against white.
  const palette =
    opts.background === 'white'
      ? { ...LIGHT_FALLBACK_PALETTE, fontUi: opts.palette?.fontUi ?? LIGHT_FALLBACK_PALETTE.fontUi }
      : (opts.palette ?? readExportPalette());
  const pad = opts.padding ?? 48;
  const { nodes, edges, box } = selectExportSlice(board, opts);
  const byId = new Map(board.nodes.map((n) => [n.id, n]));
  const vx = Math.floor(box.x - pad);
  const vy = Math.floor(box.y - pad);
  const vw = Math.max(200, Math.ceil(box.width + pad * 2));
  const vh = Math.max(160, Math.ceil(box.height + pad * 2));

  const bgFill = opts.background === 'transparent' ? '' : opts.background === 'white' ? '#ffffff' : palette.bg;
  const parts: string[] = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="${vx} ${vy} ${vw} ${vh}">`,
    `<defs>`,
    `<marker id="il-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke"/></marker>`,
    `<marker id="il-dot" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6"><circle cx="5" cy="5" r="3.5" fill="context-stroke"/></marker>`,
    `</defs>`,
  );
  if (bgFill) {
    parts.push(`<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${esc(bgFill)}"/>`);
  }

  // Layer 1: Frames & groups
  for (const n of nodes.filter((x) => x.type === 'group')) {
    const col = resolveColour(n.color, palette) ?? palette.border;
    const frame = isFrame(n);
    const label = n.label || (frame ? 'Frame' : 'Group');
    parts.push(
      `<g>`,
      `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="10" fill="${esc(palette.surface)}" fill-opacity="${frame ? '0.68' : '0.35'}" stroke="${esc(col)}" stroke-width="${frame ? '1.8' : '1.4'}"${frame ? '' : ' stroke-dasharray="6 4"'}/>`,
      `<text x="${n.x + 4}" y="${n.y - 10}" fill="${esc(resolveColour(n.color, palette) ?? palette.text)}" font-family="${esc(palette.fontUi)}" font-size="15" font-weight="650">${esc(label)}</text>`,
      `</g>`,
    );
  }

  // Layer 2: Edges
  for (const e of edges) {
    const from = byId.get(e.fromNode);
    const to = byId.get(e.toNode);
    if (!from || !to) continue;
    const fs = e.fromSide ?? facing(from, { x: to.x + to.width / 2, y: to.y + to.height / 2 });
    const ts = e.toSide ?? facing(to, { x: from.x + from.width / 2, y: from.y + from.height / 2 });
    const a = shapeAnchor(from, fs, nodeRotation(from), nodeMeta(from)?.shape);
    const b = shapeAnchor(to, ts, nodeRotation(to), nodeMeta(to)?.shape);
    const { d, mid } = edgePath(a, fs, b, ts, edgeLineStyle(e));
    const stroke = resolveColour(e.color, palette) ?? palette.edge;
    const dash = edgeIsDashed(e) ? ' stroke-dasharray="7 5"' : '';
    const fe = edgeEndOf(e, 'from');
    const te = edgeEndOf(e, 'to');
    const mStart = fe === 'arrow' ? ' marker-start="url(#il-arrow)"' : fe === 'dot' ? ' marker-start="url(#il-dot)"' : '';
    const mEnd = te === 'arrow' ? ' marker-end="url(#il-arrow)"' : te === 'dot' ? ' marker-end="url(#il-dot)"' : '';
    parts.push(`<path d="${d}" fill="none" stroke="${esc(stroke)}" stroke-width="2.2" stroke-linecap="round"${dash}${mStart}${mEnd}/>`);
    if (e.label) {
      const lw = Math.max(44, e.label.length * 7.8 + 18);
      parts.push(
        `<rect x="${Math.round(mid.x - lw / 2)}" y="${Math.round(mid.y - 13)}" width="${Math.round(lw)}" height="26" rx="6" fill="${esc(palette.surface)}" stroke="${esc(palette.border)}" stroke-width="1"/>`,
        `<text x="${Math.round(mid.x)}" y="${Math.round(mid.y + 4)}" text-anchor="middle" fill="${esc(palette.text)}" font-family="${esc(palette.fontUi)}" font-size="13">${esc(e.label)}</text>`,
      );
    }
  }

  // Layer 3: Shapes, tables, free text, stickies, cards
  const voting = boardMeta(board).voting;
  for (const n of nodes.filter((x) => x.type !== 'group' && !isInk(x))) {
    const m = nodeMeta(n);
    const rot = nodeRotation(n);
    const cx = n.x + n.width / 2;
    const cy = n.y + n.height / 2;
    const openG = rot ? `<g transform="rotate(${rot} ${cx} ${cy})">` : '<g>';
    parts.push(openG);

    if (isShape(n)) {
      const kind = m?.shape ?? 'rectangle';
      const geom = shapeGeometry(kind, n.width, n.height, 2);
      const fillKey = m?.fill ?? 'surface';
      const fillMode = m?.fillMode ?? 'soft';
      const resolvedFill = resolveColour(fillKey, palette);
      let fill = palette.surface;
      let fillOpacity = '1';
      if (fillMode === 'none' || fillKey === 'none') {
        fill = 'none';
      } else if (resolvedFill) {
        fill = resolvedFill;
        fillOpacity = fillMode === 'solid' ? '0.92' : '0.22';
      }
      const strokeKey = m?.stroke ?? 'default';
      const stroke = strokeKey === 'none' ? 'none' : resolveColour(strokeKey, palette) ?? palette.border;
      const dash = m?.strokeStyle === 'dashed' ? ' stroke-dasharray="7 5"' : '';
      parts.push(`<g transform="translate(${n.x} ${n.y})">`);
      parts.push(`<path d="${geom.body}" fill="${esc(fill)}" fill-opacity="${fillOpacity}" stroke="${esc(stroke)}" stroke-width="2"${dash}/>`);
      if (geom.detail) {
        parts.push(`<path d="${geom.detail}" fill="none" stroke="${esc(stroke)}" stroke-width="1.6"${dash}/>`);
      }
      parts.push(`</g>`);
      const textColour = fillMode === 'solid' && resolvedFill ? '#ffffff' : palette.text;
      const ix = n.x + n.width * geom.inset.left;
      const iy = n.y + n.height * geom.inset.top;
      const iw = n.width * (1 - geom.inset.left - geom.inset.right);
      const ih = n.height * (1 - geom.inset.top - geom.inset.bottom);
      parts.push(
        renderTextBlock(n.text ?? '', ix, iy, iw, ih, {
          size: FONT_PX[m?.textSize ?? 'm'] ?? 15,
          align: m?.textAlign ?? 'centre',
          colour: textColour,
          valign: 'middle',
          font: palette.fontUi,
        }),
      );
    } else if (isFreeText(n)) {
      const colour = resolveColour(n.color, palette) ?? palette.text;
      parts.push(
        renderTextBlock(n.text ?? '', n.x + 6, n.y + 4, n.width - 12, n.height - 8, {
          size: FONT_PX[m?.textSize ?? 'l'] ?? 19,
          align: m?.textAlign ?? 'left',
          colour,
          bold: m?.bold,
          valign: 'top',
          font: palette.fontUi,
        }),
      );
    } else if (isTable(n)) {
      const tbl = m!.table!;
      const rows = tbl.rows;
      const colCount = Math.max(1, ...rows.map((r) => r.length));
      const colW = n.width / colCount;
      const charsPerLine = Math.max(8, Math.floor((colW - 16) / 7.2));
      const rowHeights = rows.map((row) => {
        let lines = 1;
        for (let c = 0; c < colCount; c++) {
          const cellLines = wrapText(row[c] ?? '', charsPerLine, 6).length;
          if (cellLines > lines) lines = cellLines;
        }
        return lines === 1 ? 34 : 14 + lines * 18;
      });
      const tableH = rowHeights.reduce((a, b) => a + b, 0);
      const accent = resolveColour(n.color, palette) ?? palette.border;
      parts.push(`<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${tableH}" rx="8" fill="${esc(palette.surface)}" stroke="${esc(accent)}" stroke-width="1.5"/>`);
      if (tbl.headers && rows.length > 0) {
        parts.push(`<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${rowHeights[0]}" rx="8" fill="${esc(palette.bg)}"/>`);
      }
      let curY = n.y;
      for (let r = 1; r < rows.length; r++) {
        curY += rowHeights[r - 1];
        parts.push(`<line x1="${n.x}" y1="${Math.round(curY)}" x2="${n.x + n.width}" y2="${Math.round(curY)}" stroke="${esc(palette.border)}" stroke-width="1"/>`);
      }
      for (let c = 1; c < colCount; c++) {
        const lx = Math.round(n.x + c * colW);
        parts.push(`<line x1="${lx}" y1="${n.y}" x2="${lx}" y2="${n.y + tableH}" stroke="${esc(palette.border)}" stroke-width="1"/>`);
      }
      let rowY = n.y;
      rows.forEach((row, r) => {
        const rh = rowHeights[r];
        row.forEach((cell, c) => {
          parts.push(
            renderTextBlock(cell, n.x + c * colW + 8, rowY + 4, colW - 16, rh - 8, {
              size: 13,
              align: 'left',
              colour: palette.text,
              bold: tbl.headers && r === 0,
              valign: 'middle',
              font: palette.fontUi,
            }),
          );
        });
        rowY += rh;
      });
    } else if (isSticky(n)) {
      const col = resolveColour(n.color, palette) ?? palette.presets['3'];
      parts.push(
        `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="6" fill="${esc(palette.surface)}"/>`,
        `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="6" fill="${esc(col)}" fill-opacity="0.28" stroke="${esc(col)}" stroke-opacity="0.55" stroke-width="1.2"/>`,
        renderTextBlock(n.text ?? '', n.x + 14, n.y + 14, n.width - 28, n.height - 28, {
          size: 15,
          align: 'left',
          colour: palette.text,
          valign: 'top',
          font: palette.fontUi,
        }),
      );
    } else {
      const col = resolveColour(n.color, palette) ?? palette.border;
      const bodyText = n.type === 'file' ? (n.file?.split('/').pop() ?? 'File') : n.type === 'link' ? (n.url ?? 'Link') : (n.text ?? '');
      parts.push(
        `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="8" fill="${esc(palette.surface)}" stroke="${esc(col)}" stroke-width="1.5"/>`,
        renderTextBlock(bodyText, n.x + 14, n.y + 14, n.width - 28, n.height - 28, {
          size: 14,
          align: 'left',
          colour: palette.text,
          valign: 'top',
          font: palette.fontUi,
        }),
      );
    }

    // Revealed vote count pill on the node
    if (voting && !voting.hidden) {
      const count = votesForNode(voting, n.id);
      if (count > 0) {
        const bx = n.x + n.width - 34;
        const by = n.y + n.height - 12;
        parts.push(
          `<rect x="${bx}" y="${by}" width="32" height="22" rx="11" fill="${esc(palette.accent)}"/>`,
          `<text x="${bx + 16}" y="${by + 15}" text-anchor="middle" fill="#ffffff" font-family="${esc(palette.fontUi)}" font-size="12" font-weight="650">${count}</text>`,
        );
      }
    }

    parts.push('</g>');
  }

  // Layer 4: Ink strokes
  for (const n of nodes.filter(isInk)) {
    const d = inkData(n);
    if (!d) continue;
    const shape = inkShape(d);
    const colour = resolveColour(n.color, palette) ?? palette.ink;
    if (shape.kind === 'fill') {
      parts.push(`<g transform="translate(${n.x} ${n.y})"><path d="${shape.d}" fill="${esc(colour)}"/></g>`);
    } else {
      parts.push(`<g transform="translate(${n.x} ${n.y})"><path d="${shape.d}" fill="none" stroke="${esc(colour)}" stroke-opacity="0.34" stroke-width="${d.size}" stroke-linecap="round" stroke-linejoin="round"/></g>`);
    }
  }

  parts.push('</svg>');
  return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${parts.join('\n')}\n`, width: vw, height: vh };
}

/** Rasterises an exported SVG string to PNG bytes at the given pixel ratio (default 2×). */
export async function svgToPngBytes(svgMarkup: string, width: number, height: number, scale = 2): Promise<Uint8Array> {
  const maxDim = 4096;
  const clampedScale = Math.min(scale, maxDim / Math.max(width, height, 1));
  const outW = Math.max(1, Math.round(width * clampedScale));
  const outH = Math.max(1, Math.round(height * clampedScale));
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not render whiteboard image.'));
      i.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, outW, outH);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode PNG.'))), 'image/png');
    });
    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Wraps one or more exported SVG slices in a clean print-ready HTML document for `export:brand-pdf`. */
export function exportPdfHtml(title: string, pages: { label?: string; svg: string; width: number; height: number }[]): string {
  const first = pages[0];
  const landscape = first ? first.width >= first.height : true;
  const sections = pages
    .map(
      (p) =>
        `<section class="sheet">${p.label ? `<h1>${esc(p.label)}</h1>` : ''}<div class="art">${p.svg.replace(/^<\?xml[^>]*>\s*/i, '')}</div></section>`,
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>
  @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 12mm; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #141a2e; font-family: system-ui, -apple-system, sans-serif; }
  .sheet { page-break-after: always; display: flex; flex-direction: column; height: calc(100vh - 2mm); box-sizing: border-box; }
  .sheet:last-child { page-break-after: auto; }
  h1 { margin: 0 0 8px; font-size: 15px; font-weight: 600; color: #3d4356; }
  .art { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
  .art svg { max-width: 100%; max-height: 100%; width: auto; height: auto; }
</style>
</head>
<body>
${sections}
</body>
</html>`;
}
