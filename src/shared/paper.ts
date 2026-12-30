// SPDX-License-Identifier: AGPL-3.0-or-later
// A note laid out as pages (9.0): the paper it is on, its margins, and the words along the top and bottom of every page.
// Kept in the note as plain words among its details, so it goes where the note goes and anyone can read it:
//
//   paper: A4, sideways, narrow margins
//   paper top: "Winter menu plan | | {date}"
//   paper bottom: "| Page {page} of {pages}"
//
// A note with no `paper` is one long page on the screen, and is printed on the paper chosen in Settings.
// Pure: the page view, print, PDF, Word and the tests all read it here.

export type PaperSize = 'a4' | 'letter' | 'legal' | 'a5' | 'a3';
export type PaperMargins = 'normal' | 'narrow' | 'wide';

export interface Paper {
  size: PaperSize;
  sideways: boolean;
  margins: PaperMargins;
  /** Left, middle and right along the top, and along the bottom. */
  top: [string, string, string];
  bottom: [string, string, string];
  /** The first page goes without them, as a cover does. */
  plainFirst: boolean;
}

/** Millimetres, standing up. */
export const PAPERS: Record<PaperSize, { name: string; say: string; w: number; h: number }> = {
  a4: { name: 'A4', say: '210 by 297 mm', w: 210, h: 297 },
  letter: { name: 'Letter', say: '8.5 by 11 inches', w: 215.9, h: 279.4 },
  legal: { name: 'Legal', say: '8.5 by 14 inches', w: 215.9, h: 355.6 },
  a5: { name: 'A5', say: '148 by 210 mm', w: 148, h: 210 },
  a3: { name: 'A3', say: '297 by 420 mm', w: 297, h: 420 },
};
/** Millimetres: along the sides, and along the top and bottom. */
export const MARGINS: Record<PaperMargins, { name: string; x: number; y: number }> = {
  narrow: { name: 'Narrow', x: 13, y: 15 },
  normal: { name: 'Normal', x: 25, y: 25 },
  wide: { name: 'Wide', x: 40, y: 32 },
};

export const PAPER_KEY = 'paper';
export const TOP_KEY = 'paper top';
export const BOTTOM_KEY = 'paper bottom';
export const isPaperKey = (key: string): boolean => /^paper(?:[ _-](?:top|bottom|lines|colou?r))?$/i.test(key.trim());

export const plainPaper = (size: PaperSize = 'a4'): Paper => ({ size, sideways: false, margins: 'normal', top: ['', '', ''], bottom: ['', '', ''], plainFirst: false });

export const PAPER_SIZES = Object.keys(PAPERS) as PaperSize[];

function three(value: unknown): [string, string, string] {
  const said = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const parts = said.split('|').map((x) => x.trim());
  // One lot of words with no bars stands on the left at the top of a page, as it was typed.
  return [parts[0] ?? '', parts[1] ?? '', parts.slice(2).join(' ').trim()];
}
const bar = (words: readonly string[]): string => {
  const clean = words.map((w) => w.replace(/\s*\|\s*/g, ' ').replace(/\s+/g, ' ').trim());
  while (clean.length && !clean.at(-1)) clean.pop();
  return clean.join(' | ').trim();
};

const find = (props: Record<string, unknown>, key: string): unknown => props[key] ?? props[Object.keys(props).find((k) => k.trim().toLowerCase().replace(/[_-]/g, ' ') === key) ?? ''];

/** The paper a note says it is on; null when it says nothing. `otherwise` gives what it leaves out. */
export function readPaper(props: Record<string, unknown> | null | undefined, otherwise: PaperSize = 'a4'): Paper | null {
  const said = props ? find(props, PAPER_KEY) : undefined;
  if (said === undefined || said === null || said === false || said === '') return null;
  const words = String(said).toLowerCase();
  const size = PAPER_SIZES.find((s) => new RegExp(`(?:^|[^a-z0-9])${s}(?:$|[^a-z0-9])`).test(words)) ?? otherwise;
  return {
    size,
    sideways: /\b(?:sideways|landscape)\b/.test(words),
    margins: /\bnarrow\b/.test(words) ? 'narrow' : /\bwide\b/.test(words) ? 'wide' : 'normal',
    top: three(find(props!, TOP_KEY)),
    bottom: three(find(props!, BOTTOM_KEY)),
    plainFirst: /\bfirst page plain\b/.test(words),
  };
}

/** What the note's details hold for this paper: null for one it need not have. */
export function paperProps(p: Paper): Record<string, string | null> {
  const words = [PAPERS[p.size].name, ...(p.sideways ? ['sideways'] : []), ...(p.margins === 'normal' ? [] : [`${p.margins} margins`]), ...(p.plainFirst ? ['first page plain'] : [])];
  return { [PAPER_KEY]: words.join(', '), [TOP_KEY]: bar(p.top) || null, [BOTTOM_KEY]: bar(p.bottom) || null };
}

const PX = 96 / 25.4;
export interface PaperBox {
  w: number;
  h: number;
  /** The margin along the sides, and along the top and bottom. */
  x: number;
  y: number;
}
/** The paper in the screen's own pixels, 96 to the inch: what a printed page is drawn at. */
export function paperBox(p: Paper): PaperBox {
  const { w, h } = PAPERS[p.size];
  const [wide, tall] = p.sideways ? [h, w] : [w, h];
  const m = MARGINS[p.margins];
  // Small paper keeps its words by giving up margin.
  const most = Math.min(wide, tall) / 7;
  return { w: Math.round(wide * PX), h: Math.round(tall * PX), x: Math.round(Math.min(m.x, most) * PX), y: Math.round(Math.min(m.y, most) * PX) };
}

export interface PageFacts {
  page: number;
  pages: number;
  title: string;
  date: string;
}
/** What can stand in the words along the top and bottom, and what each is called. */
export const PAGE_WORDS = [
  { id: 'page', name: 'Page number' },
  { id: 'pages', name: 'Number of pages' },
  { id: 'title', name: 'Name of the note' },
  { id: 'date', name: 'Today’s date' },
] as const;
const FACT = /\{(page|pages|title|date)\}/gi;
export const fillPage = (words: string, facts: PageFacts): string => words.replace(FACT, (_, k: string) => String(facts[k.toLowerCase() as keyof PageFacts]));
/** The words cut where a number that changes stands, for a program that counts its own pages. */
export function pagePieces(words: string, facts: Omit<PageFacts, 'page' | 'pages'>): (string | { of: 'page' | 'pages' })[] {
  const out: (string | { of: 'page' | 'pages' })[] = [];
  let at = 0;
  for (const m of words.matchAll(FACT)) {
    if (m.index > at) out.push(words.slice(at, m.index));
    const k = m[1].toLowerCase();
    out.push(k === 'page' || k === 'pages' ? { of: k } : facts[k as 'title' | 'date']);
    at = m.index + m[0].length;
  }
  if (at < words.length) out.push(words.slice(at));
  return out;
}
export const wordsOn = (p: Paper, page: number): { top: [string, string, string] | null; bottom: [string, string, string] | null } => {
  const bare = p.plainFirst && page === 1;
  return { top: !bare && p.top.some(Boolean) ? p.top : null, bottom: !bare && p.bottom.some(Boolean) ? p.bottom : null };
};

// ── Where a page ends ──

export interface Unit {
  top: number;
  bottom: number;
  /** Never parted from what is before it: a heading from its first line, a table's first row from its headings. */
  held?: boolean;
  /** The room something from the page before takes again above it: a table's headings. */
  again?: number;
  /** A page starts here whatever room is left. */
  fresh?: boolean;
}
/** Which units each page starts with, for pages `room` tall. */
export function pageStarts(units: readonly Unit[], room: number): number[] {
  if (!units.length) return [];
  const starts = [0];
  let first = 0;
  for (let i = 1; i < units.length; i++) {
    const over = units[i].bottom - units[first].top + (units[first].again ?? 0) > room + 0.5;
    if (!units[i].fresh && !over) continue;
    let at = i;
    if (!units[i].fresh) while (at > first + 1 && units[at].held) at--;
    // Held together for longer than a page: part it where the page ends.
    if (units[at].held && !units[i].fresh) at = i;
    starts.push(at);
    first = at;
    i = at;
  }
  return starts;
}

/**
 * Where a page laid out freely is cut into sheets `room` tall: between two things on it (a box, a drawing) where that leaves
 * the sheet at least half full, else between two lines of a box, else straight across. A sheet begins just above the next
 * thing there is, so none is empty. The first begins at the top.
 */
export function cutsOf(whole: readonly Span[], lines: readonly Span[], tall: number, room: number): number[] {
  const cuts = [0];
  const clear = (over: readonly Span[], y: number): number => {
    const cut = over.filter((s) => s.top < y - 0.5 && s.bottom > y + 0.5);
    return cut.length ? clear(over, Math.min(...cut.map((s) => s.top))) : y;
  };
  for (let at = 0; tall - at > room + 0.5; ) {
    const end = at + room;
    const [box, line] = [clear(whole, end), clear(lines, end)];
    const cut = box > at + room / 2 ? box : line > at + room / 4 ? line : end;
    const next = Math.min(...[...whole, ...lines].filter((s) => s.bottom > cut + 0.5).map((s) => s.top));
    if (!Number.isFinite(next)) break;
    at = Math.max(cut, next - 24);
    cuts.push(at);
  }
  return cuts;
}
export interface Span {
  top: number;
  bottom: number;
}

/**
 * Where in the words as written the page's own words have got to: `said` is what stands on the page before it. Every mark and
 * tag between is stepped over, by finding the page's letters one after another in the line.
 */
export function placeOf(written: string, said: string): number {
  const bare = written.replace(/<[^<>\n]*>|\]\([^)\n]*\)|\[\[[^\]|\n]*\||==|\*\*|~~|`/g, (m) => '\u0000'.repeat(m.length));
  let at = 0;
  for (const c of said.replace(/\s+/g, '')) {
    const next = bare.indexOf(c, at);
    if (next < 0) continue;
    // A letter far ahead is one the page draws and the line doesn't hold (a bullet's number, a ligature).
    if (next - at > 400) continue;
    at = next + 1;
  }
  while (at < written.length && (/[\s\u0000]/.test(bare[at] ?? ''))) at++;
  return at;
}
