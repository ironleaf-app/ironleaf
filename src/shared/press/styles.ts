// SPDX-License-Identifier: AGPL-3.0-or-later
// The styles a design can wear. Each is a whole way of laying a page out, not a coat of paint: its letters, its paper, its
// frame and title block, how a section begins, how a cover is built and how its figures are filled. Pure.

import { contrast, readable, toLch } from '../looks';
import { mix, skinOf, type Skin, type SkinFace } from '../figure/skin';

export type FaceId = 'geist' | 'serif' | 'besley' | 'familjen' | 'caslon' | 'instrument' | 'newsreader' | 'vollkorn' | 'figtree' | 'jetbrains' | 'courier';

/** The letters, under names of their own: the window's are a little larger or smaller than drawn, and a page's lines are
 *  measured. Each with its widths (figure/measure.ts), the file it is in (resources/design-fonts), and what stands in
 *  for it in Word and PowerPoint, which only have what every computer has. */
export const FACES: Record<FaceId, { css: string; key: string; bold: number; name: string; files: { file: string; italic?: string; weights: string }; office: 'arial' | 'georgia' | 'consolas' }> = {
  geist: { css: "'Press Geist', 'Helvetica Neue', Arial, sans-serif", key: 'geist', bold: 620, name: 'Geist', files: { file: 'geist-latin', weights: '100 900' }, office: 'arial' },
  serif: { css: "'Press Serif', Georgia, serif", key: 'serif', bold: 620, name: 'Source Serif 4', files: { file: 'source-serif-4-latin', italic: 'source-serif-italic', weights: '200 900' }, office: 'georgia' },
  besley: { css: "'Press Besley', Georgia, serif", key: 'besley', bold: 650, name: 'Besley', files: { file: 'besley', weights: '400 900' }, office: 'georgia' },
  familjen: { css: "'Press Familjen', 'Helvetica Neue', Arial, sans-serif", key: 'familjen', bold: 680, name: 'Familjen Grotesk', files: { file: 'familjen-grotesk', weights: '400 700' }, office: 'arial' },
  caslon: { css: "'Press Caslon', Georgia, serif", key: 'caslon', bold: 600, name: 'Libre Caslon Condensed', files: { file: 'caslon-condensed', weights: '400 700' }, office: 'georgia' },
  instrument: { css: "'Press Instrument', 'Helvetica Neue', Arial, sans-serif", key: 'instrument', bold: 640, name: 'Instrument Sans', files: { file: 'instrument-sans', italic: 'instrument-sans-italic', weights: '400 700' }, office: 'arial' },
  newsreader: { css: "'Press Newsreader', Georgia, serif", key: 'newsreader', bold: 620, name: 'Newsreader', files: { file: 'newsreader', italic: 'newsreader-italic', weights: '200 800' }, office: 'georgia' },
  vollkorn: { css: "'Press Vollkorn', Georgia, serif", key: 'vollkorn', bold: 680, name: 'Vollkorn', files: { file: 'vollkorn', italic: 'vollkorn-italic', weights: '400 900' }, office: 'georgia' },
  figtree: { css: "'Press Figtree', 'Helvetica Neue', Arial, sans-serif", key: 'figtree', bold: 660, name: 'Figtree', files: { file: 'figtree', italic: 'figtree-italic', weights: '300 900' }, office: 'arial' },
  jetbrains: { css: "'Press JetBrains', Consolas, monospace", key: 'mono', bold: 680, name: 'JetBrains Mono', files: { file: 'jetbrains-mono', weights: '100 800' }, office: 'consolas' },
  courier: { css: "'Press Courier', 'Courier New', monospace", key: 'mono', bold: 700, name: 'Courier Prime', files: { file: 'courier-prime', weights: '400' }, office: 'consolas' },
};
const OFFICE: Record<'arial' | 'georgia' | 'consolas', SkinFace> = {
  arial: { css: 'Arial, sans-serif', key: 'arial', bold: 700 },
  georgia: { css: 'Georgia, serif', key: 'georgia', bold: 700 },
  consolas: { css: "Consolas, 'Courier New', monospace", key: 'mono', bold: 700 },
};

export type Shelf = 'Drawn on squares' | 'For the office' | 'For print and show';
export interface Style {
  id: string;
  name: string;
  /** What it is good for, in one line. */
  line: string;
  shelf: Shelf;
  paper: string;
  ink: string;
  accent: string;
  /** The same style on white, for a printer: only the ones on a dark or coloured sheet have one. */
  day?: { paper: string; ink: string; accent: string };
  series?: string[];
  head: FaceId;
  body: FaceId;
  label: FaceId;
  mono: FaceId;
  /** Headlines in the heavy weight. */
  heavy: boolean;
  /** How big headlines are, against the usual. */
  big: number;
  caps?: boolean;
  r: number;
  sw: number;
  fill: Skin['fill'];
  ground?: { kind: 'grid' | 'dots' | 'ruled'; step: number; every: number };
  /** zones: a drawing's frame, lettered and numbered, with a title block. line: one thin frame. */
  frame?: 'zones' | 'line';
  cover: 'stack' | 'band' | 'drawing' | 'split' | 'numbers' | 'masthead';
  /** How a section begins. */
  start: 'number' | 'rule' | 'bar' | 'plain' | 'tab';
  /** Section names stand in the margin beside their words. */
  side?: boolean;
  /** Set in two columns where the page allows. */
  two?: boolean;
  /** Boxes behind numbers and callouts, or only rules. */
  boxed?: boolean;
}

export const STYLES: Style[] = [
  { id: 'blueprint', name: 'Blueprint', line: 'White lines on blue squares, framed and numbered like a drawing', shelf: 'Drawn on squares', paper: '#123f7d', ink: '#f2f7ff', accent: '#ffd166', day: { paper: '#ffffff', ink: '#10305c', accent: '#1b57a6' }, series: ['#ffd166', '#9ecbff', '#8fe0c0', '#ffffff', '#ffb59e', '#c9b8ff'], head: 'familjen', body: 'geist', label: 'geist', mono: 'jetbrains', heavy: true, big: 1.05, r: 0, sw: 0.75, fill: 'line', ground: { kind: 'grid', step: 8.504, every: 5 }, frame: 'zones', cover: 'drawing', start: 'number', boxed: true },
  { id: 'nightplan', name: 'Night plan', line: 'Copper lines on deep slate squares', shelf: 'Drawn on squares', paper: '#17212b', ink: '#eef2f4', accent: '#f0a05a', day: { paper: '#ffffff', ink: '#1a2530', accent: '#b45f1c' }, series: ['#f0a05a', '#7cc4d6', '#d9d2c3', '#b6d67c', '#e58f9c', '#a9a4e8'], head: 'geist', body: 'geist', label: 'geist', mono: 'jetbrains', heavy: true, big: 1, r: 0, sw: 0.75, fill: 'line', ground: { kind: 'grid', step: 8.504, every: 5 }, frame: 'zones', cover: 'drawing', start: 'number', boxed: true },
  { id: 'drafting', name: 'Drafting table', line: 'Typed on warm paper, hatched in red pencil', shelf: 'Drawn on squares', paper: '#fcfbf6', ink: '#1e2227', accent: '#c2412c', head: 'courier', body: 'geist', label: 'geist', mono: 'courier', heavy: false, big: 0.92, r: 0, sw: 0.75, fill: 'hatch', ground: { kind: 'grid', step: 14.173, every: 1 }, frame: 'zones', cover: 'drawing', start: 'number' },
  { id: 'schematic', name: 'Schematic', line: 'Green ink on engineer’s graph paper', shelf: 'Drawn on squares', paper: '#f1f6ee', ink: '#15352a', accent: '#0f7a54', head: 'familjen', body: 'geist', label: 'geist', mono: 'jetbrains', heavy: true, big: 1, r: 0, sw: 0.75, fill: 'line', ground: { kind: 'grid', step: 7.087, every: 10 }, frame: 'line', cover: 'drawing', start: 'tab' },
  { id: 'notebook', name: 'Lab book', line: 'Blue ink in a squared notebook', shelf: 'Drawn on squares', paper: '#fefefc', ink: '#1c2a4a', accent: '#2a4fb0', head: 'besley', body: 'serif', label: 'geist', mono: 'courier', heavy: true, big: 0.95, r: 0, sw: 0.75, fill: 'hatch', ground: { kind: 'grid', step: 14.173, every: 1 }, cover: 'stack', start: 'rule', side: true },
  { id: 'technical', name: 'Technical', line: 'Numbered sections, exact tables, one blue', shelf: 'For the office', paper: '#ffffff', ink: '#15191f', accent: '#1b57a6', head: 'geist', body: 'geist', label: 'geist', mono: 'jetbrains', heavy: true, big: 0.96, r: 1.5, sw: 0.75, fill: 'solid', cover: 'stack', start: 'number', boxed: true },
  { id: 'boardroom', name: 'Boardroom', line: 'Navy and brass, for the people who decide', shelf: 'For the office', paper: '#ffffff', ink: '#14202e', accent: '#17365c', series: ['#17365c', '#b58a3c', '#6d8fb3', '#8b8f95', '#3f7a70', '#a35a4a'], head: 'serif', body: 'instrument', label: 'instrument', mono: 'jetbrains', heavy: true, big: 1, r: 0, sw: 0.75, fill: 'solid', cover: 'band', start: 'rule', boxed: true },
  { id: 'swiss', name: 'Swiss', line: 'One red, one grid, and headlines that hold the page', shelf: 'For the office', paper: '#ffffff', ink: '#111111', accent: '#d8261c', series: ['#111111', '#d8261c', '#8c8c8c', '#c7c2b8', '#5b6f80', '#e58f7a'], head: 'geist', body: 'geist', label: 'geist', mono: 'jetbrains', heavy: true, big: 1.25, r: 0, sw: 1, fill: 'solid', cover: 'split', start: 'rule', side: true },
  { id: 'datasheet', name: 'Data sheet', line: 'Dense and exact, two columns, black bars', shelf: 'For the office', paper: '#ffffff', ink: '#101418', accent: '#0b6b8a', head: 'instrument', body: 'instrument', label: 'instrument', mono: 'jetbrains', heavy: true, big: 0.9, r: 0, sw: 0.75, fill: 'solid', cover: 'stack', start: 'bar', two: true, boxed: true },
  { id: 'quiet', name: 'Quiet', line: 'A light serif with room around it', shelf: 'For the office', paper: '#fffefb', ink: '#23262a', accent: '#2f6f62', head: 'newsreader', body: 'newsreader', label: 'instrument', mono: 'jetbrains', heavy: false, big: 1.12, r: 2, sw: 0.6, fill: 'solid', cover: 'stack', start: 'plain' },
  { id: 'editorial', name: 'Editorial', line: 'Serif headlines and a calm column to read', shelf: 'For print and show', paper: '#ffffff', ink: '#17191c', accent: '#a4372a', head: 'serif', body: 'serif', label: 'geist', mono: 'jetbrains', heavy: true, big: 1.15, r: 0, sw: 0.75, fill: 'solid', cover: 'stack', start: 'rule', side: true },
  { id: 'display', name: 'Display', line: 'Full colour and very large words', shelf: 'For print and show', paper: '#fbf7f0', ink: '#1a1714', accent: '#c8431f', series: ['#c8431f', '#1f4e79', '#e0a03a', '#7c776f', '#2f7a68', '#7a4b7c'], head: 'familjen', body: 'figtree', label: 'figtree', mono: 'jetbrains', heavy: true, big: 1.35, r: 0, sw: 1, fill: 'solid', cover: 'band', start: 'plain', boxed: true },
  { id: 'annual', name: 'Annual report', line: 'Deep green, tall numbers, wide pages', shelf: 'For print and show', paper: '#fdfcf8', ink: '#16241f', accent: '#1d5b46', series: ['#1d5b46', '#c79a3b', '#7fa79a', '#8d8a80', '#a8553a', '#4c6a8a'], head: 'caslon', body: 'instrument', label: 'instrument', mono: 'jetbrains', heavy: false, big: 1.45, r: 0, sw: 0.75, fill: 'solid', cover: 'numbers', start: 'rule', boxed: true },
  { id: 'broadsheet', name: 'Broadsheet', line: 'A newspaper: nameplate, columns and rules', shelf: 'For print and show', paper: '#fbf9f3', ink: '#1b1a18', accent: '#8c1d18', head: 'vollkorn', body: 'serif', label: 'vollkorn', mono: 'courier', heavy: true, big: 1.1, r: 0, sw: 0.75, fill: 'hatch', cover: 'masthead', start: 'rule', two: true },
  { id: 'terminal', name: 'Terminal', line: 'Green on black, one width of letter', shelf: 'For print and show', paper: '#0e1512', ink: '#d9f2e3', accent: '#5fe3a1', day: { paper: '#ffffff', ink: '#12241b', accent: '#0f7a4c' }, series: ['#5fe3a1', '#f2c14e', '#7ab8f5', '#c4d3ca', '#f28b82', '#c9a7f5'], head: 'jetbrains', body: 'jetbrains', label: 'jetbrains', mono: 'jetbrains', heavy: true, big: 0.82, r: 0, sw: 0.75, fill: 'line', cover: 'stack', start: 'tab' },
];
export const STYLE_SHELVES = [...new Set(STYLES.map((s) => s.shelf))];
export const styleOf = (id: unknown): Style => STYLES.find((s) => s.id === id) ?? STYLES[0];

export interface Dress {
  /** The person's own colour in place of the style's. */
  accent?: string | null;
  /** On white, for a printer. */
  day?: boolean;
  /** With only the letters every computer has: for Word, PowerPoint and Excel. */
  office?: boolean;
  scale?: number;
}
/** The style's colours and letters, dressed for where it is going. */
export function dressed(style: Style, d: Dress = {}): Skin {
  const base = d.day && style.day ? { ...style, ...style.day, series: undefined } : style;
  // Somebody's own colour takes the accent's place, lightened or deepened until small words in it read on the sheet.
  const own = d.accent && /^#[0-9a-f]{6}$/i.test(d.accent) && toLch(d.accent)[1] > 0.02 ? readable(toLch(d.accent), [base.paper], 4.5, contrast(base.paper, '#000000') > contrast(base.paper, '#ffffff')) : null;
  const face = (id: FaceId): SkinFace => (d.office ? OFFICE[FACES[id].office] : { css: FACES[id].css, key: FACES[id].key, bold: FACES[id].bold });
  const skin = skinOf({ paper: base.paper, ink: base.ink, accent: own ?? base.accent, series: own ? undefined : base.series, faces: { head: face(style.head), body: face(style.body), label: face(style.label), mono: face(style.mono) }, r: style.r, sw: style.sw, fill: style.fill, caps: style.caps, scale: d.scale ?? 1 });
  return skin;
}
/** The squares behind a page, in this skin. */
export function groundOf(style: Style, skin: Skin, w: number, h: number, day = false) {
  if (!style.ground || (day && !!style.day)) return null;
  const { kind, step, every } = style.ground;
  const strong = style.id === 'schematic' ? 0.17 : skin.dark ? 0.22 : 0.1;
  return { k: 'ground' as const, x: 0, y: 0, w, h, kind, step, every, fine: mix(skin.paper, style.id === 'notebook' ? '#4a78c8' : skin.ink, every > 1 ? strong * 0.5 : strong), strong: mix(skin.paper, skin.ink, strong) };
}
/** Whether an accent can carry white or dark words across a whole band. */
export const bandInk = (skin: Skin, band: string): string => (contrast(band, skin.paper) >= 4.5 ? skin.paper : skin.onAccent);
