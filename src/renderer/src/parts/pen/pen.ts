// The pens in the tray, and which note has one out. Light: the whole app may ask.

import { useSyncExternalStore } from 'react';
import type { ShapeKind } from '../../../../shared/tidy-shape';

export type Tool = 'pen' | 'marker' | 'rubber' | 'lasso' | 'shape';
export interface Nib {
  ink: string;
  wide: number;
}
export interface PenState {
  /** The tab being drawn on. */
  out: string | null;
  /** Taken up by touching the page with a real pen: the mouse and fingers go on as they were. */
  penOnly: boolean;
  tool: Tool;
  which: number;
  pens: readonly Nib[];
  marker: Nib;
  shape: ShapeKind;
  /** What is being chosen for a note: its paper, or the pages of a PDF to put in it. */
  asking: { tab: string; for: 'paper' } | { tab: string; for: 'pdf'; file: string } | null;
}

/** Hundredths of a letter's height. */
export const NIBS = [{ name: 'Fine', wide: 7 }, { name: 'Medium', wide: 11 }, { name: 'Broad', wide: 17 }, { name: 'Bold', wide: 27 }] as const;
export const MARKER_NIBS = [{ name: 'Narrow', wide: 70 }, { name: 'As tall as the words', wide: 118 }, { name: 'Wide', wide: 170 }] as const;

const KEY = 'ironleaf-pens';
const NEW: PenState = { out: null, penOnly: false, tool: 'pen', which: 0, pens: [{ ink: 'ink', wide: 11 }, { ink: 'red', wide: 11 }, { ink: 'blue', wide: 17 }], marker: { ink: 'yellow', wide: 118 }, shape: 'arrow', asking: null };

function remembered(): PenState {
  try {
    const was = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<PenState> | null;
    const nib = (n: unknown): n is Nib => !!n && typeof (n as Nib).ink === 'string' && /^[a-z]{3,8}$/.test((n as Nib).ink) && typeof (n as Nib).wide === 'number';
    return { ...NEW, ...(was?.pens?.length === 3 && was.pens.every(nib) ? { pens: was.pens } : {}), ...(nib(was?.marker) ? { marker: was.marker } : {}) };
  } catch {
    return NEW;
  }
}

let now = remembered();
const heard = new Set<() => void>();
export const penNow = (): PenState => now;
export function setPen(next: Partial<PenState>): void {
  const was = now;
  now = { ...now, ...next };
  if (now.pens !== was.pens || now.marker !== was.marker) localStorage.setItem(KEY, JSON.stringify({ pens: now.pens, marker: now.marker }));
  for (const fn of [...heard]) fn();
}
export function onPen(fn: () => void): () => void {
  heard.add(fn);
  return () => void heard.delete(fn);
}
export const usePen = (): PenState => useSyncExternalStore(onPen, penNow);

export const takePen = (tab: string, tool?: Tool): void => setPen({ out: tab, penOnly: false, ...(tool ? { tool } : {}) });
export const putPenAway = (): void => setPen({ out: null, penOnly: false, tool: now.tool === 'rubber' || now.tool === 'lasso' ? 'pen' : now.tool });
export const nibNow = (s: PenState = now): Nib => (s.tool === 'marker' ? s.marker : s.pens[s.which]);
export function changeNib(change: Partial<Nib>): void {
  if (now.tool === 'marker') setPen({ marker: { ...now.marker, ...change } });
  else setPen({ pens: now.pens.map((p, i) => (i === now.which ? { ...p, ...change } : p)) });
}

/** What a page with ink on it can be asked to do from the bar and the keys. */
export interface Drawing {
  undo(): void;
  redo(): void;
  play(): void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly playing: boolean;
  readonly any: boolean;
  /** How many strokes the lasso holds, and what can be done with them. */
  readonly held: number;
  inkHeld(ink: string): void;
  copyHeld(): void;
  rubHeld(): void;
  ringChosen(): void;
  /** How many drawings have lost their line. */
  readonly lost: number;
  showLost(): void;
  keepLost(): void;
  rubLost(): void;
}
const drawings = new Map<string, Drawing>();
/** The page of a tab says it is there, and again whenever what can be done has changed. */
export function drawingIs(tab: string, d: Drawing | null): void {
  if (d) drawings.set(tab, d);
  else if (!drawings.delete(tab)) return;
  now = { ...now };
  for (const fn of [...heard]) fn();
}
export const drawingOf = (tab: string): Drawing | undefined => drawings.get(tab);
