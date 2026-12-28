// What is known of the days in the notes that are open: asked for once, kept while they are, and asked again when they are
// saved or the day changes. Everything heavy waits until a note has a word that leans.

import { mayLean } from '../../../../shared/day-words';
import { isoDay } from '../../../../shared/days';
import type { LeaningWord, NoteDays } from '../../../../shared/written-on';
import { getState, prefs } from '../../state/store';

export interface Known {
  days: NoteDays | null;
  /** Its words changed since it was checked. */
  changed: boolean;
}

const NONE: Known = { days: null, changed: false };
const kept = new Map<string, { at: number; known: Known }>();
const asking = new Set<string>();
const heard = new Set<() => void>();
export const tell = () => heard.forEach((f) => f());

export const today = (): string => isoDay(new Date());

/** Calls back when more is known, or it is another day. */
export function onKnown(run: () => void): () => void {
  heard.add(run);
  return () => heard.delete(run);
}
let day = today();
const newDay = () => {
  if (day === today()) return;
  day = today();
  kept.clear();
  tell();
};
window.addEventListener('focus', newDay);
setInterval(newDay, 60_000);

const savedAt = (path: string) => getState().byPath.get(path)?.mtime ?? 0;

export function knownOf(path: string): Known {
  const have = kept.get(path);
  if (have?.at !== savedAt(path)) learn(path);
  return have?.known ?? NONE;
}

export function learn(path: string): void {
  if (asking.has(path) || !window.nv.days) return;
  asking.add(path);
  const at = savedAt(path);
  void window.nv.days.note(path).then(
    (known) => {
      const was = kept.get(path);
      kept.set(path, { at, known });
      asking.delete(path);
      if (JSON.stringify(was?.known) !== JSON.stringify(known)) tell();
    },
    () => (kept.set(path, { at, known: NONE }), asking.delete(path)),
  );
}

/** The words in a note that lean on a day gone by. None while the switch is off. */
export async function wordsIn(path: string, text: string): Promise<LeaningWord[]> {
  if (!prefs().dayWords || !mayLean(text)) return [];
  const { days } = knownOf(path);
  const { leaningWords } = await import('../../../../shared/written-on');
  return leaningWords(text, days, today());
}
export const idOf = (w: LeaningWord): string => `${w.line}:${w.from}`;
