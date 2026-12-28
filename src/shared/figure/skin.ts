// SPDX-License-Identifier: AGPL-3.0-or-later
// How figures are drawn in one style: its colours, its letters, how heavy its lines are and how its shapes are filled.
// Made from a document's theme, or from the look the window is wearing. Pure.

import { contrast, fromLch, toLch } from '../looks';

export interface SkinFace {
  /** The CSS font-family list. */
  css: string;
  /** Its widths in measure.ts. */
  key: string;
  /** The weight that is its bold. */
  bold: number;
}

export interface Skin {
  paper: string;
  /** A box a little off the paper. */
  soft: string;
  ink: string;
  muted: string;
  line: string;
  hair: string;
  accent: string;
  onAccent: string;
  /** Up to six colours told apart at a glance; the first is the accent. */
  series: string[];
  /** Behind words somebody marked. */
  mark: string;
  good: string;
  warn: string;
  bad: string;
  faces: Record<'head' | 'body' | 'label' | 'mono', SkinFace>;
  /** Corners, in points. */
  r: number;
  /** A line's weight, in points. */
  sw: number;
  /** solid: filled shapes. line: outlines, the way a drawing is. hatch: outlines filled with hatching. */
  fill: 'solid' | 'line' | 'hatch';
  /** Small labels in capitals. */
  caps: boolean;
  /** The size of its words, for a page held in the hand (1) or a slide across a room (about 1.5). */
  scale: number;
  dark: boolean;
}

export interface SkinIn {
  paper: string;
  ink: string;
  accent: string;
  /** The style's own series; worked out from the accent when it has none. */
  series?: string[];
  faces: Skin['faces'];
  r?: number;
  sw?: number;
  fill?: Skin['fill'];
  caps?: boolean;
  scale?: number;
}

const mix = (a: string, b: string, t: number): string => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) + (parseInt(b.slice(i, i + 2), 16) - parseInt(a.slice(i, i + 2), 16)) * t).toString(16).padStart(2, '0')).join('')}`;
export { mix };

/** A colour moved in lightness until it stands off the paper. */
export function standing(hex: string, paper: string, least: number): string {
  const [l, c, h] = toLch(hex);
  const dark = toLch(paper)[0] < 0.55;
  let at = l;
  for (let i = 0; i < 60 && contrast(fromLch([at, c, h]), paper) < least; i++) at += dark ? 0.012 : -0.012;
  return fromLch([Math.min(1, Math.max(0, at)), c, h]);
}

/** Black or white, whichever is read on it. */
export const inkOn = (hex: string): string => (contrast(hex, '#ffffff') >= 4.2 || contrast(hex, '#ffffff') >= contrast(hex, '#14171c') ? '#ffffff' : '#14171c');

/** Six colours from one: far enough round to be told apart, near enough in strength to belong together, then a grey. */
export function seriesOf(accent: string, paper: string): string[] {
  const [l, c, h] = toLch(accent);
  const dark = toLch(paper)[0] < 0.55;
  const s = Math.min(Math.max(c, 0.055), 0.13);
  const base = dark ? Math.max(l, 0.72) : Math.min(l, 0.58);
  const at = (turn: number, dl: number, k = 1) => standing(fromLch([base + dl, s * k, (h + turn + 360) % 360]), paper, 2.3);
  // Across the wheel first, so two series are never two of the same.
  return [standing(accent, paper, 3), at(170, dark ? 0.02 : 0.2, 1.1), at(-62, dark ? 0.08 : 0.14, 0.85), standing(fromLch([dark ? 0.7 : 0.6, 0.012, h]), paper, 2.6), at(58, dark ? -0.02 : 0.04, 0.9), at(115, dark ? 0.05 : 0.08, 0.7)];
}

export function skinOf(i: SkinIn): Skin {
  const dark = toLch(i.paper)[0] < 0.55;
  const state = (h: number, c: number, l: number) => standing(fromLch([dark ? l + 0.28 : l, c, h]), i.paper, 3.6);
  return {
    paper: i.paper,
    soft: mix(i.paper, i.ink, dark ? 0.09 : 0.045),
    ink: i.ink,
    muted: standing(mix(i.ink, i.paper, dark ? 0.28 : 0.34), i.paper, 4.6),
    line: mix(i.ink, i.paper, dark ? 0.55 : 0.66),
    hair: mix(i.ink, i.paper, dark ? 0.76 : 0.86),
    accent: standing(i.accent, i.paper, 3),
    onAccent: inkOn(standing(i.accent, i.paper, 3)),
    series: (i.series?.length ? i.series.map((c) => standing(c, i.paper, 2.6)) : seriesOf(i.accent, i.paper)).slice(0, 6),
    mark: dark ? mix(i.paper, '#f2c94c', 0.32) : '#fdf0b8',
    good: state(155, 0.095, 0.5),
    warn: state(72, 0.12, 0.62),
    bad: state(28, 0.16, 0.5),
    faces: i.faces,
    r: i.r ?? 1.5,
    sw: i.sw ?? 0.75,
    fill: i.fill ?? 'solid',
    caps: i.caps ?? false,
    scale: i.scale ?? 1,
    dark,
  };
}

/** How a filled shape is drawn in this style: its fill, its edge, its hatching, and the ink for words on it. */
export function filled(skin: Skin, colour: string, quiet = false): { fill?: string; stroke?: string; sw?: number; hatch?: string; on: string } {
  if (skin.fill === 'line') return quiet ? { fill: skin.paper, stroke: colour, sw: skin.sw, on: skin.ink } : { fill: skin.dark ? mix(skin.paper, skin.ink, 0.13) : mix(skin.paper, colour, 0.16), stroke: colour, sw: skin.sw * 1.3, on: skin.ink };
  if (skin.fill === 'hatch') return quiet ? { fill: skin.paper, stroke: colour, sw: skin.sw, on: skin.ink } : { fill: skin.paper, stroke: colour, sw: skin.sw, hatch: mix(colour, skin.paper, 0.25), on: skin.ink };
  const fill = quiet ? mix(skin.paper, colour, skin.dark ? 0.26 : 0.16) : colour;
  return { fill, on: quiet ? skin.ink : inkOn(fill) };
}

/** The faces a figure falls back to when nothing says otherwise. */
export const PLAIN_FACES: Skin['faces'] = {
  head: { css: 'Geist, Arial, sans-serif', key: 'geist', bold: 650 },
  body: { css: 'Geist, Arial, sans-serif', key: 'geist', bold: 650 },
  label: { css: 'Geist, Arial, sans-serif', key: 'geist', bold: 650 },
  mono: { css: "Consolas, 'Liberation Mono', monospace", key: 'mono', bold: 700 },
};
/** The faces Word, PowerPoint and Excel can count on. */
export const OFFICE_FACES: Skin['faces'] = {
  head: { css: 'Arial, sans-serif', key: 'arial', bold: 700 },
  body: { css: 'Arial, sans-serif', key: 'arial', bold: 700 },
  label: { css: 'Arial, sans-serif', key: 'arial', bold: 700 },
  mono: { css: "Consolas, 'Liberation Mono', monospace", key: 'mono', bold: 700 },
};
