// Ink drawn on a page: each group a small drawing of its own, put where its words are. The highlighter lies under the
// words, the pens over them. Moving a group never draws it again.

import { outward, piecesOf, type Piece, type Stand } from '../../../../shared/ink-layout';
import { strokePath } from '../../../../shared/ink-outline';
import type { InkGroup, Stroke } from '../../../../shared/note-ink';
import { lookColours, partsOf } from '../../../../shared/looks';
import { prefs } from '../../state/store';
import type { Ink } from './ink';
import type { Page } from './page';

const SVG = 'http://www.w3.org/2000/svg';

/** The colour of ink, as the page has it now. */
export const inkColour = (s: Pick<Stroke, 'tool' | 'ink'>): string => (s.tool === 'highlighter' ? `var(--hi${s.ink === 'yellow' ? '' : `-${s.ink}`})` : s.ink === 'ink' ? 'var(--ink)' : `var(--tx-${s.ink})`);

let day: { of: string; inks: [string, string][] } = { of: '', inks: [] };
/** Gives a drawing the inks of the day, whatever the window is wearing: it lies on something that stays light. */
export function byDay(svg: SVGSVGElement, is: boolean): void {
  if (!is && svg.dataset.day === undefined) return;
  const { look, lookChanges, looks } = prefs();
  const of = JSON.stringify([look, lookChanges]);
  if (day.of !== of) day = { of, inks: Object.entries(lookColours(partsOf({ look, lookChanges, looks }), false)).filter(([name]) => /^--(ink$|tx-|hi)/.test(name)) };
  if (is) svg.dataset.day = '';
  else delete svg.dataset.day;
  for (const [name, value] of day.inks) if (is) svg.style.setProperty(name, value);
  else svg.style.removeProperty(name);
}

const paths = new WeakMap<Stroke, string>();
/** The stroke's outline, worked out once. */
export function outlineOf(s: Stroke): string {
  let d = paths.get(s);
  if (d === undefined) paths.set(s, (d = strokePath(s.dots, s.wide, s.tool === 'highlighter' || s.mark !== undefined)));
  return d;
}

/** One piece as SVG, in its sheet's own lengths. */
export function drawPiece(piece: Piece, at: { left: number; top: number; zoom: number }): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  for (const s of piece.strokes) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', outlineOf(s));
    path.style.fill = inkColour(s);
    svg.append(path);
  }
  placePiece(svg, piece, at);
  return svg;
}
function placePiece(svg: SVGSVGElement, piece: Piece, at: { left: number; top: number; zoom: number }): void {
  const n = (x: number) => Math.round(x * 1000) / 1000;
  svg.style.transform = `translate(${n((piece.left - at.left) / at.zoom)}px, ${n((piece.top - at.top) / at.zoom)}px) scale(${n(piece.across / at.zoom)}, ${n(piece.down / at.zoom)})`;
}

export interface Drawn {
  group: InkGroup;
  stand: Stand;
  pieces: Piece[];
  /** The sizes it was worked out from. While they stay, so do its outlines. */
  size: string;
}
const sizeOf = (s: Stand): string => [s.em, (s.foot ?? 0) - s.rows[0].top, ...s.rows.flatMap((r) => [r.right - r.left, r.bottom - r.top])].map((n) => Math.round(n * 10)).join();

/** The highlighter's, the pens', and the highlighter's again on a picture. */
interface Layers {
  under: HTMLElement;
  day: HTMLElement;
  over: HTMLElement;
}

interface Kept {
  strokes: Piece['strokes'][];
  svgs: SVGSVGElement[];
}

export class Board {
  /** What is drawn now, by group. */
  drawn = new Map<string, Drawn>();
  private kept = new Map<string, Kept>();
  private layers = new Map<HTMLElement, Layers>();
  /** Groups not to draw for now: in the hand, or still to come while the ink plays. */
  hidden: ReadonlySet<string> = new Set();

  constructor(
    readonly page: Page,
    readonly ink: Ink,
  ) {}

  /** Works out where everything stands. Reads the page and changes nothing. */
  measure(): Map<string, Drawn> {
    const next = new Map<string, Drawn>();
    for (const group of this.ink.groups) {
      const found = this.ink.found.get(group.id);
      const stand = found && this.page.stand(found.tie);
      if (!found || !stand?.rows.length) continue;
      const [pieces, size, was] = [piecesOf(group, found.tie.on, stand), sizeOf(stand), this.drawn.get(group.id)];
      if (was?.group === group && was.size === size && was.pieces.length === pieces.length) pieces.forEach((p, i) => (p.strokes = was.pieces[i].strokes));
      next.set(group.id, { group, stand, pieces, size });
    }
    return next;
  }

  /** Puts it all there. */
  draw(next: Map<string, Drawn>): void {
    this.drawn = next;
    const places = new Map<HTMLElement, { left: number; top: number; zoom: number }>();
    for (const [id, was] of this.kept) if (!next.has(id) || this.hidden.has(id)) this.drop(id, was);
    for (const [id, one] of next) {
      if (this.hidden.has(id)) continue;
      const sheet = this.page.sheet(one.stand);
      let at = places.get(sheet);
      if (!at) places.set(sheet, (at = placeOf(sheet, this.page.scroller)));
      const layers = this.layer(sheet);
      const kept = this.kept.get(id);
      const lost = !!this.ink.found.get(id)?.lost;
      // Ink drawn from its words is drawn anew when they change size; any other keeps its drawing and is only moved.
      if (kept && kept.svgs.length === one.pieces.length && one.pieces.every((p, i) => p.strokes === kept.strokes[i]) && kept.svgs[0].parentElement?.parentElement === sheet) {
        kept.svgs.forEach((svg, i) => (placePiece(svg, one.pieces[i], at), svg.toggleAttribute('data-lost', lost)));
        continue;
      }
      if (kept) this.drop(id, kept);
      const svgs = one.pieces.map((p) => drawPiece(p, at));
      const { day: isDay = false } = one.stand;
      for (const svg of svgs) byDay(svg, isDay), svg.toggleAttribute('data-lost', lost);
      layers[one.group.strokes[0].tool !== 'highlighter' ? 'over' : isDay ? 'day' : 'under'].append(...svgs);
      this.kept.set(id, { strokes: one.pieces.map((p) => p.strokes), svgs });
    }
  }
  now(): void {
    this.draw(this.measure());
  }

  /** The drawings of a group, for Play. */
  svgs(id: string): readonly SVGSVGElement[] {
    return this.kept.get(id)?.svgs ?? [];
  }
  private drop(id: string, kept: Kept): void {
    for (const svg of kept.svgs) svg.remove();
    this.kept.delete(id);
  }

  private layer(sheet: HTMLElement): Layers {
    let has = this.layers.get(sheet);
    if (!has?.over.isConnected) {
      const make = (which: string) => {
        const el = document.createElement('div');
        el.className = `x-pen-layer x-pen-${which}`;
        sheet.append(el);
        return el;
      };
      this.layers.set(sheet, (has = { under: make('under'), day: make('day'), over: make('over') }));
    }
    return has;
  }

  /** A group's strokes as they stand on the page, with which of its strokes each is part of. */
  strokesOf(id: string): { stroke: number; dots: Stroke['dots']; half: number }[] {
    const one = this.drawn.get(id);
    if (!one) return [];
    return one.pieces.flatMap((p) => p.strokes.map((s, i) => ({ stroke: one.pieces.length > 1 || one.group.strokes[0].mark ? one.group.strokes.findIndex((g) => g.at === s.at && g.ink === s.ink) : i, dots: outward(s.dots, p), half: (s.wide * p.down) / 2 })));
  }

  destroy(): void {
    for (const all of this.layers.values()) for (const el of Object.values(all) as HTMLElement[]) el.remove();
    this.layers.clear();
    this.kept.clear();
  }
}

/** Where a sheet's own nought is in the window, and how much larger than life the sheet is shown. */
export function placeOf(sheet: HTMLElement, scroller: HTMLElement): { left: number; top: number; zoom: number } {
  const box = sheet.getBoundingClientRect();
  const zoom = sheet.currentCSSZoom || 1;
  if (sheet !== scroller) return { left: box.left + sheet.clientLeft * zoom, top: box.top + sheet.clientTop * zoom, zoom };
  return { left: box.left + sheet.clientLeft - sheet.scrollLeft, top: box.top + sheet.clientTop - sheet.scrollTop, zoom: 1 };
}
