// What the slip, the band and the commands share: the notes on screen, the line whose story is open, and which notes
// show who wrote what.

import { useSyncExternalStore } from 'react';
import { showError } from '../../state/store';
import type { NotePlace } from '../types';

let line: { tab: string; line: number } | null = null;
let shown: ReadonlySet<string> = new Set();
let day: { iso: string; path?: string } | null = null;
const places = new Map<string, NotePlace>();
const heard = new Set<() => void>();
const hear = (fn: () => void) => (heard.add(fn), () => void heard.delete(fn));
const tell = () => heard.forEach((fn) => fn());

/** The note a sheet shows, once it is there. Private notes and project pages never are. */
export const placeIn = (tab: string): NotePlace | undefined => places.get(tab);
export const placeOver = (el: Element | null): NotePlace | undefined => [...places.values()].find((p) => el && p.within.current?.contains(el));
export function setPlace(at: NotePlace): () => void {
  places.set(at.tabId, at);
  return () => void (places.get(at.tabId) === at && places.delete(at.tabId));
}

export const openLine = (tab: string, at: number): void => ((line = { tab, line: at }), tell());
export const closeLine = (): void => ((line = null), tell());
export const useOpenLine = (tab: string): number | null => useSyncExternalStore(hear, () => (line?.tab === tab ? line.line : null));

export const isShown = (path: string): boolean => shown.has(path);
export const useShown = (path: string): boolean => useSyncExternalStore(hear, () => shown.has(path));
export function show(path: string, on = !shown.has(path)): void {
  const next = new Set(shown);
  if (on) next.add(path);
  else next.delete(path);
  shown = next;
  tell();
}

/** The day Rewind opens on, when it was asked for one. */
export const askDay = (iso: string, path?: string): void => ((day = { iso, ...(path && { path }) }), tell());
export const useAsked = () => useSyncExternalStore(hear, () => day);
export const takeAsked = (): void => void (day = null);

/** Something said to the main side that may fail, said when it does. */
export const tried = <T,>(p: Promise<T>): Promise<T | null> => p.catch((e: unknown) => (showError(e), null));
