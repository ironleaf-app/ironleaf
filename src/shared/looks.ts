// SPDX-License-Identifier: AGPL-3.0-or-later
// Looks: how the whole window is dressed. A look is a handful of choices (the paper, the desk it lies on, the ink, one
// colour to press, a set of letters, corners, room, what the desk is covered in, how sheets lie). Twenty-eight come with
// Ironleaf; any of them can be changed a piece at a time and kept under a name of the person's own.
//
// Everything the window is drawn with is worked out from those choices here, for day and for night, and held to a
// contrast that can be read: whatever colour is picked, words on it are at least 4.5 to 1. Pure: choices in, the window's
// tokens out (desk/css/tokens.css has the same names, and is what the house look is drawn with untouched).

import { COVERS, coverOf, type Cover } from './look-covers';

export { COVERS, type Cover };

// ── Colour ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Lightness 0 to 1, strength from 0, hue in degrees (OKLCH: equal steps look equal). */
type Lch = readonly [l: number, c: number, h: number];

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const channels = (hex: string) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function toLch(hex: string): Lch {
  const [r, g, b] = channels(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
}

/** The nearest colour a screen can show: too strong for its lightness, it is made paler, never another hue. */
export function fromLch([l, c, h]: Lch): string {
  const light = clamp(l, 0, 1);
  const rgb = (strength: number) => {
    const a = strength * Math.cos((h * Math.PI) / 180);
    const b = strength * Math.sin((h * Math.PI) / 180);
    const [x, y, z] = [light + 0.3963377774 * a + 0.2158037573 * b, light - 0.1055613458 * a - 0.0638541728 * b, light - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
    return [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
  };
  const fits = (v: number[]) => v.every((n) => n > -0.0005 && n < 1.0005);
  let [lo, hi] = [0, c];
  if (!fits(rgb(c))) for (let i = 0; i < 18; i++) fits(rgb((lo + hi) / 2)) ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
  else lo = c;
  return `#${rgb(lo).map((v) => Math.round(clamp(toGamma(clamp(v, 0, 1)), 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`;
}

const lum = (hex: string) => {
  const [r, g, b] = channels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The colour moved away from what it lies on, no further than it takes to be read on all of it. */
export function readable(want: Lch, grounds: readonly string[], least: number, darker: boolean): string {
  const ok = (l: number) => grounds.every((g) => contrast(fromLch([l, want[1], want[2]]), g) >= least);
  if (ok(want[0])) return fromLch(want);
  let [near, far] = [want[0], darker ? 0 : 1];
  if (!ok(far)) return darker ? '#000000' : '#ffffff';
  for (let i = 0; i < 16; i++) ok((near + far) / 2) ? (far = (near + far) / 2) : (near = (near + far) / 2);
  return fromLch([far, want[1], want[2]]);
}

// ── What a look is made of ───────────────────────────────────────────────────────────────────────────────────────────

export type LettersId = 'ironleaf' | 'plain' | 'clear' | 'typewriter' | 'book' | 'news' | 'drafting' | 'soft' | 'code';
export type Corners = 'square' | 'crisp' | 'soft' | 'round';
export type Roominess = 'roomy' | 'regular' | 'close';
export type Edges = 'shadow' | 'line';

export interface Colours {
  /** The sheets. */
  paper: string;
  /** What they lie on. */
  desk: string;
  ink: string;
  /** What you can press, and where you are. */
  accent: string;
}

export interface LookParts extends Colours {
  /** The same four after dark. One left out is worked out from its day colour. */
  night: Partial<Colours>;
  letters: LettersId;
  corners: Corners;
  room: Roominess;
  cover: Cover;
  edges: Edges;
}

/** Which shelf of the Look page it lies on. */
export type LookShelf = 'drawing' | 'paper' | 'pattern';
export const SHELVES: readonly { id: LookShelf; name: string }[] = [
  { id: 'paper', name: 'Paper and ink' },
  { id: 'drawing', name: 'The drawing office' },
  { id: 'pattern', name: 'Patterns' },
];

export interface Look {
  id: string;
  name: string;
  /** One line under the name. */
  say: string;
  /** Paper and ink unless it says otherwise. */
  shelf?: LookShelf;
  parts: LookParts;
}
/** One a person made: what it started as, so it can be put back. */
export interface OwnLook extends Look {
  from: string;
}

export interface Letters {
  id: LettersId;
  name: string;
  say: string;
  head: string;
  prose: string;
  fact: string;
  mono: string;
}

const SLAB = "Rockwell, 'Roboto Slab', Georgia, serif";
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Segoe UI', system-ui, sans-serif";
const MONO = "'Cascadia Mono', Consolas, ui-monospace, monospace";
const face = (name: string, rest: string) => `'${name}', ${rest}`;

/** Sets of letters: names, prose, facts and code, chosen to sit together. Every one is an open font that comes with
 *  Ironleaf (desk/css/letters.css). */
export const LETTERS: readonly Letters[] = [
  { id: 'ironleaf', name: 'Slab and book', say: 'A Clarendon for names, a book face to read.', head: face('Besley', SLAB), prose: face('Source Serif', SERIF), fact: face('iA Quattro', MONO), mono: face('iA Mono', MONO) },
  { id: 'plain', name: 'Plain', say: 'One quiet sans for everything.', head: face('Instrument Sans', SANS), prose: face('Instrument Sans', SANS), fact: face('Instrument Sans', SANS), mono: face('JetBrains Mono', MONO) },
  { id: 'clear', name: 'Clearest', say: 'Made so no two letters look alike.', head: face('Inclusive Sans', SANS), prose: face('Inclusive Sans', SANS), fact: face('Inclusive Sans', SANS), mono: face('iA Mono', MONO) },
  { id: 'typewriter', name: 'Typewriter', say: 'Every letter as wide as the next.', head: face('Courier Prime', MONO), prose: face('Courier Prime', MONO), fact: face('Courier Prime', MONO), mono: face('Courier Prime', MONO) },
  { id: 'book', name: 'Old book', say: 'Warm, dark and a little uneven, like an old press.', head: face('Vollkorn', SERIF), prose: face('Vollkorn', SERIF), fact: face('Alegreya Sans', SANS), mono: face('iA Mono', MONO) },
  { id: 'news', name: 'Newspaper', say: 'Tall headlines over narrow columns.', head: face('Libre Caslon Condensed', SERIF), prose: face('Newsreader', SERIF), fact: face('Sofia Sans', SANS), mono: face('iA Mono', MONO) },
  { id: 'drafting', name: 'Drawing office', say: 'Square shoulders, and figures that line up.', head: face('Familjen Grotesk', SANS), prose: face('Instrument Sans', SANS), fact: face('Red Hat Mono', MONO), mono: face('Red Hat Mono', MONO) },
  { id: 'soft', name: 'Friendly', say: 'Round and open.', head: face('Figtree', SANS), prose: face('Figtree', SANS), fact: face('Figtree', SANS), mono: face('JetBrains Mono', MONO) },
  { id: 'code', name: 'Code', say: 'A programmer’s letters, all through.', head: face('JetBrains Mono', MONO), prose: face('JetBrains Mono', MONO), fact: face('JetBrains Mono', MONO), mono: face('JetBrains Mono', MONO) },
];

export const CORNERS: readonly { id: Corners; name: string; px: readonly [number, number, number] }[] = [
  { id: 'square', name: 'Square', px: [0, 0, 0] },
  { id: 'crisp', name: 'Crisp', px: [2, 3, 4] },
  { id: 'soft', name: 'Soft', px: [4, 7, 11] },
  { id: 'round', name: 'Round', px: [6, 11, 18] },
];
/** The least height of a row, and the four wider spaces, in pixels. */
export const ROOMS: readonly { id: Roominess; name: string; row: number; space: readonly [number, number, number, number] }[] = [
  { id: 'roomy', name: 'Roomy', row: 44, space: [12, 18, 28, 44] },
  { id: 'regular', name: 'Regular', row: 38, space: [10, 15, 23, 36] },
  { id: 'close', name: 'Close', row: 33, space: [8, 12, 18, 28] },
];
export const EDGES: readonly { id: Edges; name: string }[] = [
  { id: 'shadow', name: 'Lifted' },
  { id: 'line', name: 'Flat' },
];

// ── The ones that come with it ───────────────────────────────────────────────────────────────────────────────────────────────────────

export const HOUSE = 'ironleaf';
export const LOOKS: readonly Look[] = [
  {
    id: HOUSE, name: 'Ironleaf', say: 'Linen paper, iron-gall ink and leaf green.',
    parts: { paper: '#f8f5ec', desk: '#e2dccd', ink: '#1b1d23', accent: '#235b45', night: { paper: '#1f2428', desk: '#14171a', ink: '#ebe6da', accent: '#82c4a0' }, letters: 'ironleaf', corners: 'crisp', room: 'roomy', cover: 'linen', edges: 'shadow' },
  },
  {
    id: 'daylight', name: 'Daylight', say: 'Clean white, cool grey and one clear blue.',
    parts: { paper: '#fdfdfd', desk: '#e6e9ed', ink: '#171a1f', accent: '#1d55b8', night: { paper: '#1f2226', desk: '#141619', ink: '#eceef1', accent: '#93b7ff' }, letters: 'plain', corners: 'soft', room: 'roomy', cover: 'plain', edges: 'line' },
  },
  {
    id: 'library', name: 'Library', say: 'Cream pages on dark walnut, bound in burgundy.',
    parts: { paper: '#f8f1e1', desk: '#443024', ink: '#2a1c15', accent: '#7c2742', night: { paper: '#2a211b', desk: '#17110d', ink: '#f0e4d2', accent: '#eb9db4' }, letters: 'book', corners: 'crisp', room: 'roomy', cover: 'linen', edges: 'shadow' },
  },
  {
    id: 'harbour', name: 'Harbour', say: 'Sailcloth and slate-blue water.',
    parts: { paper: '#f8faf9', desk: '#c6d3da', ink: '#14212b', accent: '#0d5a83', night: { paper: '#18252e', desk: '#0e171e', ink: '#e2ebef', accent: '#7fc6e8' }, letters: 'plain', corners: 'crisp', room: 'roomy', cover: 'linen', edges: 'shadow' },
  },
  {
    id: 'broadsheet', name: 'Broadsheet', say: 'Salmon newsprint and a tall black headline.',
    parts: { paper: '#fff3e8', desk: '#e9d3c1', ink: '#1f1a17', accent: '#0b5d66', night: { paper: '#26211e', desk: '#181412', ink: '#f6e7da', accent: '#7fcbd2' }, letters: 'news', corners: 'square', room: 'roomy', cover: 'plain', edges: 'line' },
  },
  {
    id: 'bushland', name: 'Bushland', say: 'Pale bark on deep eucalypt green.',
    parts: { paper: '#f6f5ea', desk: '#21382c', ink: '#18211b', accent: '#4b6714', night: { paper: '#1c2721', desk: '#0f1813', ink: '#e6eadb', accent: '#b9d27c' }, letters: 'ironleaf', corners: 'soft', room: 'roomy', cover: 'linen', edges: 'shadow' },
  },
  {
    id: 'red-earth', name: 'Red earth', say: 'River clay on ochre ground.',
    parts: { paper: '#fcf4e9', desk: '#87441f', ink: '#2c1a11', accent: '#8a4a10', night: { paper: '#2b1e17', desk: '#1a100b', ink: '#f3e4d4', accent: '#f1ab6b' }, letters: 'book', corners: 'soft', room: 'roomy', cover: 'linen', edges: 'shadow' },
  },
  {
    id: 'blueprint', name: 'Blueprint', say: 'A drawing office: white line on blue, and a grid.', shelf: 'drawing',
    parts: { paper: '#f4f8fc', desk: '#1c4a80', ink: '#10253d', accent: '#175ea8', night: { paper: '#112c4b', desk: '#0a1d35', ink: '#e4eefa', accent: '#86d1ff' }, letters: 'drafting', corners: 'square', room: 'roomy', cover: 'grid', edges: 'line' },
  },
  {
    id: 'manuscript', name: 'Manuscript', say: 'A typewriter, and plain white bond.',
    parts: { paper: '#fcfbf7', desk: '#cfccc3', ink: '#242424', accent: '#2f467c', night: { paper: '#242424', desk: '#171717', ink: '#e9e5db', accent: '#acc0f0' }, letters: 'typewriter', corners: 'square', room: 'roomy', cover: 'plain', edges: 'shadow' },
  },
  {
    id: 'dusk', name: 'Dusk', say: 'Plum ink on lilac paper, with round corners.',
    parts: { paper: '#fbf8fc', desk: '#d9cfe0', ink: '#291f31', accent: '#743a83', night: { paper: '#28202f', desk: '#19141e', ink: '#efe6f3', accent: '#dcacea' }, letters: 'soft', corners: 'round', room: 'roomy', cover: 'plain', edges: 'shadow' },
  },
  {
    id: 'carbon', name: 'Carbon', say: 'Graphite, code letters and one amber lamp.',
    parts: { paper: '#f7f7f5', desk: '#cbccca', ink: '#1a1b1c', accent: '#7f5200', night: { paper: '#17181a', desk: '#0c0d0e', ink: '#dfdfda', accent: '#ffb938' }, letters: 'code', corners: 'crisp', room: 'regular', cover: 'dots', edges: 'line' },
  },
  {
    id: 'clear', name: 'Clear', say: 'Black on white and the easiest letters to read.',
    parts: { paper: '#ffffff', desk: '#dededa', ink: '#000000', accent: '#0a459c', night: { paper: '#0f0f10', desk: '#000000', ink: '#ffffff', accent: '#ffd84d' }, letters: 'clear', corners: 'crisp', room: 'roomy', cover: 'plain', edges: 'line' },
  },
  // The drawing office: every way a drawing was ever copied, each on its own squares.
  {
    id: 'cyanotype', name: 'Cyanotype', say: 'The first blueprints: Prussian blue, graph squares, warm paper.', shelf: 'drawing',
    parts: { paper: '#f8f7f0', desk: '#133661', ink: '#0f2036', accent: '#1f558f', night: { paper: '#0f2745', desk: '#091a31', ink: '#e9eef2', accent: '#9ccbf2' }, letters: 'drafting', corners: 'square', room: 'roomy', cover: 'graph', edges: 'line' },
  },
  {
    id: 'whiteprint', name: 'Whiteprint', say: 'The same drawing the other way round: blue line on white.', shelf: 'drawing',
    parts: { paper: '#ffffff', desk: '#dfe8f3', ink: '#12294a', accent: '#1e4fa3', night: { paper: '#17243a', desk: '#0e1728', ink: '#e5ecf7', accent: '#96bbff' }, letters: 'drafting', corners: 'square', room: 'roomy', cover: 'graph', edges: 'line' },
  },
  {
    id: 'site-plan', name: 'Site plan', say: 'Teal ground, survey crosses and a surveyor’s orange.', shelf: 'drawing',
    parts: { paper: '#f6faf9', desk: '#0f4f57', ink: '#0f2528', accent: '#a34209', night: { paper: '#12302f', desk: '#0a1f20', ink: '#e2efec', accent: '#ffb27a' }, letters: 'drafting', corners: 'square', room: 'roomy', cover: 'cross', edges: 'line' },
  },
  {
    id: 'isometric', name: 'Isometric', say: 'Slate blue on three axes, for things drawn in the round.', shelf: 'drawing',
    parts: { paper: '#f7f9fc', desk: '#34486b', ink: '#172033', accent: '#355aa8', night: { paper: '#1c2740', desk: '#111a2d', ink: '#e4e9f4', accent: '#a5bfff' }, letters: 'soft', corners: 'crisp', room: 'roomy', cover: 'iso', edges: 'line' },
  },
  {
    id: 'cutting-mat', name: 'Cutting mat', say: 'Workshop green, ruled in squares, with a blade-yellow night.', shelf: 'drawing',
    parts: { paper: '#f8faf5', desk: '#14533f', ink: '#13231c', accent: '#1b6b4b', night: { paper: '#133328', desk: '#0a211a', ink: '#e6f0e8', accent: '#f2d25c' }, letters: 'plain', corners: 'crisp', room: 'roomy', cover: 'graph', edges: 'line' },
  },
  {
    id: 'brownprint', name: 'Brownprint', say: 'Van Dyke brown and cream: the sepia copies kept in the archive.', shelf: 'drawing',
    parts: { paper: '#fbf4e6', desk: '#4c2f20', ink: '#2b1a10', accent: '#8a4413', night: { paper: '#33221a', desk: '#1e130d', ink: '#f3e5d2', accent: '#efb27c' }, letters: 'book', corners: 'square', room: 'roomy', cover: 'grid', edges: 'line' },
  },
  {
    id: 'hectograph', name: 'Hectograph', say: 'Violet copying ink, straight off the jelly.', shelf: 'drawing',
    parts: { paper: '#fbf9fe', desk: '#46336f', ink: '#231a38', accent: '#5b3a9e', night: { paper: '#2a2044', desk: '#19122c', ink: '#ece5f8', accent: '#cbb2ff' }, letters: 'typewriter', corners: 'square', room: 'roomy', cover: 'grid', edges: 'line' },
  },
  {
    id: 'redline', name: 'Redline', say: 'A checker’s vermilion over fine squares.', shelf: 'drawing',
    parts: { paper: '#fdfaf6', desk: '#a5351f', ink: '#26150f', accent: '#1f4e79', night: { paper: '#331b15', desk: '#1f0f0b', ink: '#f6e6df', accent: '#9fd0f5' }, letters: 'drafting', corners: 'square', room: 'roomy', cover: 'grid', edges: 'line' },
  },
  {
    id: 'night-shift', name: 'Night shift', say: 'Black boards, thin squares and one cool lamp.', shelf: 'drawing',
    parts: { paper: '#f4f6f8', desk: '#20262e', ink: '#12161b', accent: '#0f6275', night: { paper: '#14191f', desk: '#0a0d11', ink: '#dfe6ec', accent: '#7fd4e6' }, letters: 'code', corners: 'square', room: 'regular', cover: 'graph', edges: 'line' },
  },
  {
    id: 'lab-book', name: 'Lab book', say: 'Pale green squares, numbered pages, pencil.', shelf: 'drawing',
    parts: { paper: '#fcfdf8', desk: '#d3e0cc', ink: '#1b2620', accent: '#2c6440', night: { paper: '#1e2822', desk: '#131a16', ink: '#e5ece2', accent: '#9bd3a6' }, letters: 'plain', corners: 'crisp', room: 'roomy', cover: 'graph', edges: 'line' },
  },
  // Patterns: grounds with a pattern of their own.
  {
    id: 'survey', name: 'Survey', say: 'Contour lines over olive country.', shelf: 'pattern',
    parts: { paper: '#faf8ee', desk: '#4a5232', ink: '#20230f', accent: '#8b3f12', night: { paper: '#272b1a', desk: '#171a0f', ink: '#ecead6', accent: '#f0b07a' }, letters: 'news', corners: 'crisp', room: 'roomy', cover: 'contour', edges: 'shadow' },
  },
  {
    id: 'sea-chart', name: 'Sea chart', say: 'Buff land, shoal blue and soundings.', shelf: 'pattern',
    parts: { paper: '#fdf8e8', desk: '#a9ccd8', ink: '#152a36', accent: '#7a2e5a', night: { paper: '#1b2b33', desk: '#101c22', ink: '#e7e6d6', accent: '#eaa6cd' }, letters: 'book', corners: 'crisp', room: 'roomy', cover: 'contour', edges: 'shadow' },
  },
  {
    id: 'mainboard', name: 'Mainboard', say: 'Solder-mask green, traces and copper.', shelf: 'pattern',
    parts: { paper: '#f7faf6', desk: '#0f4a37', ink: '#10231b', accent: '#8a4b12', night: { paper: '#0f2d23', desk: '#081b15', ink: '#dfeee6', accent: '#eeb380' }, letters: 'code', corners: 'crisp', room: 'regular', cover: 'board', edges: 'line' },
  },
  {
    id: 'honeycomb', name: 'Honeycomb', say: 'Warm wax, dark comb.', shelf: 'pattern',
    parts: { paper: '#fffaee', desk: '#edd49b', ink: '#2a2010', accent: '#7d4a00', night: { paper: '#2b2416', desk: '#19150c', ink: '#f4ead2', accent: '#f3c44f' }, letters: 'soft', corners: 'round', room: 'roomy', cover: 'hex', edges: 'shadow' },
  },
  {
    id: 'ledger', name: 'Ledger', say: 'Ruled account paper and banker’s blue.', shelf: 'pattern',
    parts: { paper: '#fbfaf0', desk: '#c9d6bd', ink: '#1d2419', accent: '#23557a', night: { paper: '#22281f', desk: '#151a13', ink: '#e9ead9', accent: '#9cc8ea' }, letters: 'ironleaf', corners: 'square', room: 'regular', cover: 'ruled', edges: 'line' },
  },
  {
    id: 'pinstripe', name: 'Pinstripe', say: 'Charcoal suiting, white shirt, one silk tie.', shelf: 'pattern',
    parts: { paper: '#fcfcfb', desk: '#373b43', ink: '#17191d', accent: '#93283f', night: { paper: '#22252b', desk: '#131519', ink: '#ececef', accent: '#f2a3b1' }, letters: 'news', corners: 'crisp', room: 'roomy', cover: 'twill', edges: 'shadow' },
  },
];

/** Colours to start from, by name. Anything else is a colour of the person's own. */
export const PAPERS: readonly (readonly [hex: string, name: string])[] = [['#f8f5ec', 'Linen'], ['#fdfdfd', 'White'], ['#f8f1e1', 'Cream'], ['#fff3e8', 'Salmon'], ['#f8faf9', 'Sailcloth'], ['#f4f8fc', 'Tracing blue'], ['#f3f7ee', 'Celery'], ['#fbf8fc', 'Lilac'], ['#fbf1f0', 'Blush'], ['#f3f2ee', 'Newsprint']];
export const DESKS: readonly (readonly [hex: string, name: string])[] = [['#e2dccd', 'Flax'], ['#e6e9ed', 'Cloud'], ['#cfccc3', 'Stone'], ['#c6d3da', 'Slate water'], ['#c3cfbf', 'Sage'], ['#d9cfe0', 'Lilac'], ['#e9d3c1', 'Salmon'], ['#443024', 'Walnut'], ['#21382c', 'Eucalypt'], ['#1c4a80', 'Blueprint'], ['#87441f', 'Ochre'], ['#2c2f33', 'Graphite']];
export const INKS: readonly (readonly [hex: string, name: string])[] = [['#1b1d23', 'Iron gall'], ['#000000', 'Black'], ['#2a1c15', 'Sepia'], ['#10253d', 'Blue-black'], ['#18211b', 'Bottle green'], ['#291f31', 'Plum']];
export const ACCENTS: readonly (readonly [hex: string, name: string])[] = [['#235b45', 'Leaf'], ['#4b6714', 'Moss'], ['#0b5d66', 'Teal'], ['#0d5a83', 'Harbour'], ['#1d55b8', 'Blue'], ['#3b3f9a', 'Indigo'], ['#743a83', 'Plum'], ['#8f2a5c', 'Raspberry'], ['#7c2742', 'Burgundy'], ['#8a4a10', 'Sienna'], ['#7f5200', 'Amber'], ['#3a3f46', 'Graphite']];

// ── Day into night ───────────────────────────────────────────────────────────────────────────────────────────────────

/** What a look is drawn from at one time of day, each colour kept to where it can do its job. */
function groundsOf(parts: LookParts, dark: boolean): Colours {
  const at = (role: keyof Colours): Lch => {
    const chosen = dark ? parts.night[role] : parts[role];
    if (chosen) return toLch(chosen);
    // A day colour after dark: the same hue, turned down (paper, desk) or up (ink, the colour to press).
    const [, c, h] = toLch(parts[role]);
    return role === 'paper' ? [0.255, Math.min(c * 1.1, 0.035), h] : role === 'desk' ? [0.19, Math.min(c * 0.6, 0.035), h] : role === 'ink' ? [0.925, Math.min(c, 0.02), h] : [0.78, Math.min(Math.max(c, 0.02), 0.13), h];
  };
  const [pl, pc, ph] = at('paper');
  const paper: Lch = dark ? [clamp(pl, 0.16, 0.32), Math.min(pc, 0.075), ph] : [clamp(pl, 0.93, 1), Math.min(pc, 0.045), ph];
  const [dl, dc, dh] = at('desk');
  // A desk half way between light and dark can carry neither ink: it goes to the nearer side. By day it is never as pale
  // as the paper, nor by night as light as it, so a sheet always shows where it ends.
  const desk: Lch = dark ? [clamp(dl, 0, paper[0] - 0.045), Math.min(dc, 0.07), dh] : [Math.min(dl > 0.46 && dl < 0.77 ? (dl < 0.62 ? 0.46 : 0.77) : dl, paper[0] - 0.04), dc, dh];
  const [il, ic, ih] = at('ink');
  const sheet = fromLch(paper);
  const ink = readable(dark ? [Math.max(il, 0.88), Math.min(ic, 0.04), ih] : [Math.min(il, 0.33), Math.min(ic, 0.07), ih], [sheet], 11, !dark);
  return { paper: sheet, desk: fromLch(desk), ink, accent: fromLch(at('accent')) };
}

const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [a, b].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Ink of a strength between the ink itself and the ground, as pale as it may be and still be read there. */
function paler(ink: string, grounds: readonly string[], least: number): string {
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 16; i++) {
    const t = (lo + hi) / 2;
    if (grounds.every((g) => contrast(mix(ink, grounds[0], t), g) >= least)) lo = t;
    else hi = t;
  }
  return mix(ink, grounds[0], lo);
}

/** Everything drawn on one ground: its inks, its ruled lines, what is chosen on it. */
function setOn(ground: string, ink: string, accent: string, dark: boolean) {
  const [l, c, h] = toLch(ground);
  const step = (by: number, more = 1) => fromLch([l + (dark ? by : -by), c * more + (dark ? 0.002 : 0.003), h]);
  const two = step(dark ? 0.034 : 0.024, 1.15);
  const three = step(dark ? 0.07 : 0.052, 1.35);
  const [, ac, ah] = toLch(accent);
  const wash = fromLch([l + (dark ? 0.095 : -0.07), Math.min(ac * 0.28, 0.032), ah]);
  const wash2 = fromLch([l + (dark ? 0.05 : -0.038), Math.min(ac * 0.2, 0.021), ah]);
  const all = [ground, two, three, wash, wash2];
  const leaf = readable(toLch(accent), all, 4.6, !dark);
  const [ll, lc, lh] = toLch(leaf);
  return {
    two, three, wash, wash2, all, leaf,
    leaf2: fromLch([ll + (dark ? 0.06 : -0.065), lc, lh]),
    rule: step(dark ? 0.125 : 0.155, 1.7),
    rule2: step(dark ? 0.058 : 0.085, 1.45),
    pick: fromLch([l + (dark ? 0.17 : -0.125), Math.min(ac * 0.5, 0.055), ah]),
    ink2: paler(ink, [ground, two, three], dark ? 8 : 7.6),
    ink3: paler(ink, all, 4.75),
    ink4: paler(ink, [ground], 3.3),
  };
}


/** Every colour of the window for one look at one time of day, by its token's name. */
export function lookColours(parts: LookParts, dark: boolean): Record<string, string> {
  const g = groundsOf(parts, dark);
  const on = setOn(g.paper, g.ink, g.accent, dark);
  const [pl] = toLch(g.paper);
  const at = (l: number, c: number, h: number) => fromLch([l, c, h]);

  // Late is always red. A look whose own colour is near it has its red moved round, so the two are never mistaken.
  const [, ac, ah] = toLch(on.leaf);
  const near = ac > 0.05 && apart(ah, 29) < 32;
  const redHue = near ? (apart(ah, 40) < apart(ah, 10) ? 12 : 36) : 29;
  const redWash = at(pl + (dark ? 0.085 : -0.065), 0.032, redHue);
  const red = readable([dark ? 0.76 : 0.47, dark ? 0.13 : 0.15, redHue], [...on.all, redWash], 4.6, !dark);
  const amber = readable([dark ? 0.79 : 0.5, 0.105, 78], on.all, 4.6, !dark);
  const [, ic, ih] = toLch(g.ink);
  const pencilWash = at(pl + (dark ? 0.045 : -0.05), Math.min(ic, 0.008), ih);
  const pencil = readable([dark ? 0.73 : 0.45, Math.min(ic + 0.006, 0.014), ih], [g.paper, on.two, pencilWash], 5.2, !dark);

  const marker = (h: number, c: number) => {
    // Your own highlighter: strong enough to find, and the words under it still read.
    let l = dark ? 0.46 : 0.915;
    while (contrast(at(l, c, h), g.ink) < (dark ? 5 : 9) && l > 0.2 && l < 0.99) l += dark ? -0.01 : 0.005;
    return at(l, c, h);
  };
  const paperHue = toLch(g.paper)[2];
  // Colours for words: each keeps its hue, as strong as the paper lets it be read.
  const words = (h: number, c: number) => readable([dark ? 0.8 : 0.49, dark ? c * 0.7 : c, h], on.all, 4.6, !dark);
  const draw = (l: number, c: number, h: number) => readable([dark ? l + 0.27 : l, c, h], [g.paper], 3.6, !dark);

  // What lies on the desk itself (the contents, the band along the top) has ink of its own: a dark desk takes light ink.
  const deskDark = toLch(g.desk)[0] < 0.62;
  const [, , iih] = toLch(g.paper);
  const deskInk = deskDark === dark ? readable([toLch(g.ink)[0], ic, ih], [g.desk], 9, !deskDark) : readable(deskDark ? [0.94, 0.02, iih] : [0.2, 0.02, ih], [g.desk], 7, !deskDark);
  const over = setOn(g.desk, deskInk, deskDark === dark ? on.leaf : fromLch([deskDark ? 0.84 : 0.4, Math.min(ac, 0.09), ah]), deskDark);
  const deskRed = readable([deskDark ? 0.78 : 0.46, deskDark ? 0.11 : 0.15, redHue], over.all, 4.6, !deskDark);
  const [dl, dc, dh] = toLch(g.desk);

  // A shadow takes its colour from the desk it falls on.
  const s = dark ? [0, 0, 0] : [1, 3, 5].map((i) => parseInt(at(Math.min(dl * 0.42, 0.36), Math.min(dc, 0.05), dh).slice(i, i + 2), 16));
  const shade = (a: number) => `rgb(${s.join(' ')} / ${a})`;
  const rim = dark ? (a: number) => `rgb(255 255 255 / ${a})` : shade;
  const lifts =
    parts.edges === 'line'
      ? [`0 0 0 1px ${on.rule}`, `0 0 0 1px ${on.rule}`, `0 0 0 1px ${on.rule}, 0 18px 44px -22px ${shade(dark ? 0.9 : 0.4)}`]
      : [
          `0 0 0 1px ${rim(dark ? 0.05 : 0.08)}, 0 1px 2px ${shade(dark ? 0.4 : 0.1)}`,
          `0 0 0 1px ${rim(dark ? 0.06 : 0.09)}, 0 1px 1px ${shade(dark ? 0.4 : 0.1)}, 0 12px 28px -16px ${shade(dark ? 0.8 : 0.42)}`,
          `0 0 0 1px ${rim(dark ? 0.09 : 0.11)}, 0 2px 4px ${shade(dark ? 0.4 : 0.1)}, 0 30px 60px -26px ${shade(dark ? 0.95 : 0.54)}`,
        ];
  const off = (day: number, night: number) => mix(g.desk, deskInk, deskDark ? night : day);
  const cover = coverOf(parts.cover, { faint: off(0.055, 0.07), line: off(0.1, 0.13), strong: off(0.17, 0.2), dark: deskDark });

  return {
    '--desk': g.desk,
    '--desk-2': at(dl - (dark ? 0.022 : 0.034), dc, dh),
    '--sheet': g.paper,
    '--sheet-2': on.two,
    '--sheet-3': on.three,
    '--rule': on.rule,
    '--rule-2': on.rule2,
    '--ink': g.ink,
    '--ink-2': on.ink2,
    '--ink-3': on.ink3,
    '--ink-4': on.ink4,
    '--leaf': on.leaf,
    '--leaf-2': on.leaf2,
    '--on-leaf': [g.paper, '#ffffff', '#101010'].find((c) => contrast(c, on.leaf) >= 4.6 && contrast(c, on.leaf2) >= 4.5) ?? '#ffffff',
    '--wash': on.wash,
    '--wash-2': on.wash2,
    '--red': red,
    '--red-wash': redWash,
    '--amber': amber,
    '--pencil': pencil,
    '--pencil-wash': pencilWash,
    '--hi': marker(97, dark ? 0.085 : 0.09),
    '--hi-green': marker(136, dark ? 0.07 : 0.06),
    '--hi-blue': marker(243, dark ? 0.06 : 0.038),
    '--hi-pink': marker(8, dark ? 0.075 : 0.045),
    '--hi-purple': marker(303, dark ? 0.07 : 0.042),
    '--hi-orange': marker(66, dark ? 0.08 : 0.07),
    '--hi-grey': marker(paperHue, dark ? 0.008 : 0.018),
    '--tx-grey': words(paperHue, 0.022),
    '--tx-red': words(28, 0.17),
    '--tx-orange': words(52, 0.13),
    '--tx-green': words(160, 0.09),
    '--tx-blue': words(250, 0.115),
    '--tx-purple': words(303, 0.14),
    '--tx-pink': words(0, 0.16),
    '--pick': on.pick,
    '--draw-ink': g.ink,
    '--draw-green': draw(0.44, 0.075, 160),
    '--draw-blue': draw(0.46, 0.09, 247),
    '--draw-orange': draw(0.58, 0.13, 55),
    '--draw-red': draw(0.47, 0.15, 29),
    '--grain': cover,
    '--lift-0': lifts[0],
    '--lift': lifts[1],
    '--lift-2': lifts[2],
    '--desk-ink': deskInk,
    '--desk-ink-2': over.ink2,
    '--desk-ink-3': over.ink3,
    '--desk-ink-4': over.ink4,
    // The desk with some of its own ink in it, so a strong colour never makes a brighter line.
    '--desk-rule': mix(g.desk, deskInk, deskDark ? 0.32 : 0.2),
    '--desk-rule-2': mix(g.desk, deskInk, deskDark ? 0.18 : 0.11),
    '--desk-hover': over.three,
    '--desk-wash': over.wash,
    '--desk-leaf': over.leaf,
    '--desk-red': deskRed,
  };
}

/** A colour as it would be drawn, were it chosen for this part at this time of day. */
export function drawnAs(parts: LookParts, role: keyof Colours, hex: string, dark: boolean): string {
  const night = { ...parts.night };
  delete night[role];
  const g = groundsOf({ ...parts, [role]: hex, night }, dark);
  return role === 'accent' ? setOn(g.paper, g.ink, g.accent, dark).leaf : g[role];
}

/** Everything else about it: letters, corners, room. */
export function lookShape(parts: LookParts): Record<string, string> {
  const letters = LETTERS.find((x) => x.id === parts.letters) ?? LETTERS[0];
  const corners = (CORNERS.find((x) => x.id === parts.corners) ?? CORNERS[1]).px;
  const room = ROOMS.find((x) => x.id === parts.room) ?? ROOMS[0];
  return {
    '--head': letters.head,
    '--prose': letters.prose,
    '--fact': letters.fact,
    '--mono': letters.mono,
    '--r-s': `${corners[0]}px`,
    '--r': `${corners[1]}px`,
    '--r-l': `${corners[2]}px`,
    '--row': `${room.row}px`,
    '--s-3': `${room.space[0]}px`,
    '--s-4': `${room.space[1]}px`,
    '--s-5': `${room.space[2]}px`,
    '--s-6': `${room.space[3]}px`,
  };
}

// ── What the person chose ────────────────────────────────────────────────────────────────────────────────────────────

/** The look in the preferences: which one, what was changed on it since, and the ones they made. */
export interface LookPrefs {
  look: string;
  lookChanges: Partial<LookParts>;
  looks: OwnLook[];
}

const PART_KEYS = ['paper', 'desk', 'ink', 'accent', 'night', 'letters', 'corners', 'room', 'cover', 'edges'] as const;
/** Looks from before, by the ones nearest them now. */
const BEFORE: Record<string, string> = { paper: 'broadsheet', forest: 'bushland', studio: 'manuscript', lagoon: 'harbour' };

export const lookNamed = (id: string, own: readonly OwnLook[] = []): Look | undefined => LOOKS.find((l) => l.id === id) ?? own.find((l) => l.id === id);

/** The look as it is drawn: the one chosen, with what was changed on it. */
export function partsOf(p: LookPrefs): LookParts {
  const base = (lookNamed(p.look, p.looks) ?? LOOKS[0]).parts;
  const c = p.lookChanges;
  // A colour changed by day changes the night with it, unless its own night was chosen too.
  const night: Partial<Colours> = { ...base.night };
  for (const role of ['paper', 'desk', 'ink', 'accent'] as const) if (c[role]) delete night[role];
  return { ...base, ...c, night: { ...night, ...c.night } };
}
export const isChanged = (p: LookPrefs): boolean => Object.keys(p.lookChanges).length > 0;

/** What the window wears: nothing at all for the house look, which the stylesheet already has. */
export function lookTokens(p: LookPrefs, dark: boolean): Record<string, string> | null {
  if (p.look === HOUSE && !isChanged(p)) return null;
  const parts = partsOf(p);
  const shape = lookShape(parts);
  // The house look with only its shape changed keeps the colours it was drawn with by hand.
  const colours = p.look !== HOUSE || PART_KEYS.some((k) => k in p.lookChanges && !['letters', 'corners', 'room'].includes(k));
  return colours ? { ...lookColours(parts, dark), ...shape } : shape;
}

/** A change to the look, with anything put back to what it was left out. */
export function withChange(p: LookPrefs, change: Partial<LookParts>): Partial<LookParts> {
  const base = (lookNamed(p.look, p.looks) ?? LOOKS[0]).parts;
  const next: Partial<LookParts> = { ...p.lookChanges, ...change };
  for (const k of PART_KEYS) if (k !== 'night' && next[k] === base[k]) delete next[k];
  if (next.night && !Object.keys(next.night).length) delete next.night;
  return next;
}

const one = <T extends string>(v: unknown, of: readonly { id: T }[]): T | undefined => of.find((x) => x.id === v)?.id;
function cleanColours(v: unknown): Partial<Colours> {
  const from = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const out: Partial<Colours> = {};
  for (const role of ['paper', 'desk', 'ink', 'accent'] as const) if (isHex(from[role])) out[role] = from[role].toLowerCase();
  return out;
}
/** Only what a look can be made of: colours as six figures, and choices from the lists. A look can come from a file
 *  someone else made, and nothing in it is ever read as more than that. */
export function cleanParts(v: unknown): Partial<LookParts> {
  const from = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const out: Partial<LookParts> = cleanColours(from);
  const night = cleanColours(from.night);
  if (Object.keys(night).length) out.night = night;
  const [letters, corners, room, cover, edges] = [one(from.letters, LETTERS), one(from.corners, CORNERS), one(from.room, ROOMS), one(from.cover, COVERS), one(from.edges, EDGES)];
  return { ...out, ...(letters && { letters }), ...(corners && { corners }), ...(room && { room }), ...(cover && { cover }), ...(edges && { edges }) };
}
export const cleanLookName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : '');

function cleanOwn(v: unknown): OwnLook | null {
  const from = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const name = cleanLookName(from.name);
  if (!name || typeof from.id !== 'string' || !/^own-[a-z0-9]{4,24}$/.test(from.id)) return null;
  const start = lookNamed(typeof from.from === 'string' ? from.from : '') ?? LOOKS[0];
  const parts = cleanParts(from.parts);
  return { id: from.id, name, say: `Made from ${start.name}.`, from: start.id, parts: { ...start.parts, ...parts, night: parts.night ?? {} } };
}

export function cleanLookPrefs(p: Record<string, unknown>, current: LookPrefs): LookPrefs {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(p, k);
  const looks = has('looks') && Array.isArray(p.looks) ? p.looks.slice(0, 60).map(cleanOwn).filter((x): x is OwnLook => !!x).filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i) : current.looks;
  const asked = typeof p.look === 'string' ? (BEFORE[p.look] ?? p.look) : current.look;
  const look = lookNamed(asked, looks) ? asked : lookNamed(current.look, looks) ? current.look : HOUSE;
  // Another look starts clean, unless what is changed on it came with it.
  const lookChanges = has('lookChanges') ? cleanParts(p.lookChanges) : look === current.look ? current.lookChanges : {};
  return { look, looks, lookChanges };
}

// ── In a file ────────────────────────────────────────────────────────────────────────────────────────────────────────

const KIND = 'ironleaf-look';
/** A look as a small file to give to someone. */
export const lookFile = (look: Pick<Look, 'name' | 'parts'>): string => `${JSON.stringify({ kind: KIND, version: 1, name: look.name, parts: look.parts }, null, 2)}\n`;

/** A look out of a file, or null when it isn't one. What it leaves out is the house look's. */
export function readLookFile(text: string): { name: string; parts: LookParts } | null {
  if (text.length > 20_000) return null;
  try {
    const v = JSON.parse(text) as Record<string, unknown>;
    const parts = cleanParts(v?.parts);
    if (v?.kind !== KIND || !parts.paper || !parts.accent) return null;
    return { name: cleanLookName(v.name) || 'A look', parts: { ...LOOKS[0].parts, ...parts, night: parts.night ?? {} } };
  } catch {
    return null;
  }
}
