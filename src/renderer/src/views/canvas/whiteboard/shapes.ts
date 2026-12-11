// SPDX-License-Identifier: AGPL-3.0-or-later
// Twelve whiteboard shapes rendered cleanly at any size (viewBox 0 0 W H) with accurate rotated side anchors.

import type { Point, Rect, Side } from '../geometry';
import type { ShapeKind } from './model';

export interface ShapeSpec {
  kind: ShapeKind;
  label: string;
  defaultSize: { width: number; height: number };
  /** 24x24 preview icon path for toolbar & menus. */
  icon: string;
}

export const SHAPE_LIST: ShapeSpec[] = [
  { kind: 'rectangle', label: 'Rectangle', defaultSize: { width: 220, height: 120 }, icon: 'M3.5 5.5h17v13h-17z' },
  { kind: 'rounded', label: 'Rounded rectangle', defaultSize: { width: 220, height: 120 }, icon: 'M6.5 5.5h11a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3z' },
  { kind: 'circle', label: 'Circle', defaultSize: { width: 160, height: 160 }, icon: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 1 0 0-17z' },
  { kind: 'diamond', label: 'Diamond', defaultSize: { width: 180, height: 140 }, icon: 'M12 3.5L20.5 12 12 20.5 3.5 12z' },
  { kind: 'triangle', label: 'Triangle', defaultSize: { width: 180, height: 150 }, icon: 'M12 4L20.5 19.5H3.5z' },
  { kind: 'pill', label: 'Pill', defaultSize: { width: 200, height: 80 }, icon: 'M8 6.5h8a5.5 5.5 0 0 1 0 11H8a5.5 5.5 0 0 1 0-11z' },
  { kind: 'hexagon', label: 'Hexagon', defaultSize: { width: 200, height: 140 }, icon: 'M7 4.5h10l4 7.5-4 7.5H7l-4-7.5z' },
  { kind: 'parallelogram', label: 'Parallelogram', defaultSize: { width: 220, height: 120 }, icon: 'M6.5 5.5h14l-3 13h-14z' },
  { kind: 'cylinder', label: 'Cylinder', defaultSize: { width: 160, height: 180 }, icon: 'M5 7c0-1.9 3.1-3.5 7-3.5s7 1.6 7 3.5v10c0 1.9-3.1 3.5-7 3.5s-7-1.6-7-3.5V7zm0 0c0 1.9 3.1 3.5 7 3.5s7-1.6 7-3.5' },
  { kind: 'speech-bubble', label: 'Speech bubble', defaultSize: { width: 240, height: 140 }, icon: 'M5.5 4.5h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5V16.5h0a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z' },
  { kind: 'star', label: 'Star', defaultSize: { width: 160, height: 160 }, icon: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9-4.3-4.1 5.9-.8z' },
  { kind: 'arrow', label: 'Arrow', defaultSize: { width: 220, height: 110 }, icon: 'M3.5 9h10V5.5L20.5 12l-7 6.5V15h-10z' },
];

export const SHAPE_BY_KIND: Record<ShapeKind, ShapeSpec> = Object.fromEntries(SHAPE_LIST.map((s) => [s.kind, s])) as Record<ShapeKind, ShapeSpec>;

export interface ShapeGeometry {
  /** Primary filled/stroked shape path. */
  body: string;
  /** Optional secondary stroke detail (e.g. cylinder top ellipse rim). */
  detail?: string;
  /** Safe padding (fraction of width/height) for keeping text inside the shape. */
  inset: { top: number; right: number; bottom: number; left: number };
}

const r = (n: number) => Math.round(n * 10) / 10;

/** Generates exact SVG geometry for a shape at `(width, height)`, inset slightly so stroke never clips. */
export function shapeGeometry(kind: ShapeKind, width: number, height: number, pad = 2): ShapeGeometry {
  const w = Math.max(20, width);
  const h = Math.max(20, height);
  const p = pad;
  const x0 = p;
  const y0 = p;
  const x1 = w - p;
  const y1 = h - p;
  const iw = x1 - x0;
  const ih = y1 - y0;
  const cx = w / 2;
  const cy = h / 2;

  switch (kind) {
    case 'rectangle':
      return {
        body: `M ${r(x0)} ${r(y0)} H ${r(x1)} V ${r(y1)} H ${r(x0)} Z`,
        inset: { top: 0.08, right: 0.08, bottom: 0.08, left: 0.08 },
      };
    case 'rounded': {
      const rad = Math.min(18, iw * 0.2, ih * 0.2);
      return {
        body: `M ${r(x0 + rad)} ${r(y0)} H ${r(x1 - rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x1)} ${r(y0 + rad)} V ${r(y1 - rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x1 - rad)} ${r(y1)} H ${r(x0 + rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x0)} ${r(y1 - rad)} V ${r(y0 + rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x0 + rad)} ${r(y0)} Z`,
        inset: { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 },
      };
    }
    case 'circle': {
      const rx = iw / 2;
      const ry = ih / 2;
      return {
        body: `M ${r(cx - rx)} ${r(cy)} A ${r(rx)} ${r(ry)} 0 1 0 ${r(cx + rx)} ${r(cy)} A ${r(rx)} ${r(ry)} 0 1 0 ${r(cx - rx)} ${r(cy)} Z`,
        inset: { top: 0.18, right: 0.18, bottom: 0.18, left: 0.18 },
      };
    }
    case 'diamond':
      return {
        body: `M ${r(cx)} ${r(y0)} L ${r(x1)} ${r(cy)} L ${r(cx)} ${r(y1)} L ${r(x0)} ${r(cy)} Z`,
        inset: { top: 0.24, right: 0.24, bottom: 0.24, left: 0.24 },
      };
    case 'triangle':
      return {
        body: `M ${r(cx)} ${r(y0)} L ${r(x1)} ${r(y1)} L ${r(x0)} ${r(y1)} Z`,
        inset: { top: 0.36, right: 0.2, bottom: 0.1, left: 0.2 },
      };
    case 'pill': {
      const rad = Math.min(iw / 2, ih / 2);
      return {
        body: `M ${r(x0 + rad)} ${r(y0)} H ${r(x1 - rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x1 - rad)} ${r(y1)} H ${r(x0 + rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x0 + rad)} ${r(y0)} Z`,
        inset: { top: 0.12, right: 0.16, bottom: 0.12, left: 0.16 },
      };
    }
    case 'hexagon': {
      const dx = Math.min(iw * 0.22, ih * 0.5);
      return {
        body: `M ${r(x0 + dx)} ${r(y0)} H ${r(x1 - dx)} L ${r(x1)} ${r(cy)} L ${r(x1 - dx)} ${r(y1)} H ${r(x0 + dx)} L ${r(x0)} ${r(cy)} Z`,
        inset: { top: 0.12, right: 0.2, bottom: 0.12, left: 0.2 },
      };
    }
    case 'parallelogram': {
      const skew = Math.min(iw * 0.22, ih * 0.45);
      return {
        body: `M ${r(x0 + skew)} ${r(y0)} H ${r(x1)} L ${r(x1 - skew)} ${r(y1)} H ${r(x0)} Z`,
        inset: { top: 0.1, right: 0.18, bottom: 0.1, left: 0.18 },
      };
    }
    case 'cylinder': {
      const ry = Math.min(ih * 0.16, 26);
      const rx = iw / 2;
      const topY = y0 + ry;
      const botY = y1 - ry;
      return {
        body: `M ${r(x0)} ${r(topY)} A ${r(rx)} ${r(ry)} 0 1 1 ${r(x1)} ${r(topY)} V ${r(botY)} A ${r(rx)} ${r(ry)} 0 1 1 ${r(x0)} ${r(botY)} Z`,
        detail: `M ${r(x0)} ${r(topY)} A ${r(rx)} ${r(ry)} 0 0 0 ${r(x1)} ${r(topY)}`,
        inset: { top: 0.26, right: 0.1, bottom: 0.14, left: 0.1 },
      };
    }
    case 'speech-bubble': {
      const tailH = Math.min(24, ih * 0.22);
      const bodyBot = y1 - tailH;
      const rad = Math.min(14, iw * 0.15, (bodyBot - y0) * 0.25);
      const tailLeft = x0 + Math.max(rad + 8, iw * 0.18);
      const tailRight = tailLeft + Math.min(26, iw * 0.16);
      const tailTip = Math.max(x0 + 6, tailLeft - 10);
      return {
        body: `M ${r(x0 + rad)} ${r(y0)} H ${r(x1 - rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x1)} ${r(y0 + rad)} V ${r(bodyBot - rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x1 - rad)} ${r(bodyBot)} H ${r(tailRight)} L ${r(tailTip)} ${r(y1)} L ${r(tailLeft)} ${r(bodyBot)} H ${r(x0 + rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x0)} ${r(bodyBot - rad)} V ${r(y0 + rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(x0 + rad)} ${r(y0)} Z`,
        inset: { top: 0.1, right: 0.1, bottom: 0.28, left: 0.1 },
      };
    }
    case 'star': {
      const rx = iw / 2;
      const ry = ih / 2;
      const irx = rx * 0.42;
      const iry = ry * 0.42;
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = cx + Math.cos(angle) * (i % 2 === 0 ? rx : irx);
        const py = cy + Math.sin(angle) * (i % 2 === 0 ? ry : iry);
        pts.push(`${i === 0 ? 'M' : 'L'} ${r(px)} ${r(py)}`);
      }
      return {
        body: `${pts.join(' ')} Z`,
        inset: { top: 0.28, right: 0.26, bottom: 0.26, left: 0.26 },
      };
    }
    case 'arrow': {
      const shaftTop = y0 + ih * 0.24;
      const shaftBot = y1 - ih * 0.24;
      const headX = x1 - Math.min(iw * 0.38, ih * 0.65);
      return {
        body: `M ${r(x0)} ${r(shaftTop)} H ${r(headX)} V ${r(y0)} L ${r(x1)} ${r(cy)} L ${r(headX)} ${r(y1)} V ${r(shaftBot)} H ${r(x0)} Z`,
        inset: { top: 0.24, right: 0.28, bottom: 0.24, left: 0.08 },
      };
    }
  }
}

/** Rotates point `p` around `centre` by `deg` clockwise degrees. */
export function rotatePoint(p: Point, centre: Point, deg: number): Point {
  if (!deg) return p;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - centre.x;
  const dy = p.y - centre.y;
  return { x: centre.x + dx * cos - dy * sin, y: centre.y + dx * sin + dy * cos };
}

/** Side anchor of a node, honouring shape geometry (e.g. triangle) and clockwise rotation. */
export function shapeAnchor(rect: Rect, side: Side, rotation = 0, shape?: ShapeKind): Point {
  const centre = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  let base: Point;
  if (shape === 'triangle' && (side === 'left' || side === 'right')) {
    base = {
      x: side === 'left' ? rect.x + rect.width * 0.25 : rect.x + rect.width * 0.75,
      y: rect.y + rect.height * 0.5,
    };
  } else {
    base =
      side === 'top'
        ? { x: centre.x, y: rect.y }
        : side === 'bottom'
          ? { x: centre.x, y: rect.y + rect.height }
          : side === 'left'
            ? { x: rect.x, y: centre.y }
            : { x: rect.x + rect.width, y: centre.y };
  }
  return rotatePoint(base, centre, rotation);
}
