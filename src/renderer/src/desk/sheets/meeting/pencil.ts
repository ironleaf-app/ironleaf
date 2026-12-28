// What the assistant wrote into a meeting's note, in pencil until the person keeps it: line by line, so a line they
// change is theirs from then on. Remembered on this PC, never in the note.

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { docs } from '../../../state/docs';
import { onNoteMoved } from '../../../state/noteEvents';
import type { JobView } from '../../../state/recorder';
import { getState } from '../../../state/store';
import { put } from './note';

/** The parts a write-up fills. The agenda, the person's own notes and what was said are never in pencil. */
const FILLED = /^(summary|decisions?|actions?|open|open questions|questions|key figures|discussion)$/i;

let all: Record<string, string[]> = {};
let shelf = '';
const listeners = new Set<() => void>();
/** The pencil of the notes folder that is open. */
function kept(): typeof all {
  const here = `meeting-pencil:${getState().vault?.path ?? ''}`;
  if (shelf !== here) {
    shelf = here;
    try {
      all = JSON.parse(localStorage.getItem(here) ?? '{}');
    } catch {
      all = {};
    }
  }
  return all;
}
function set(path: string, lines: string[] | null): void {
  const { [path]: _, ...rest } = kept();
  all = lines?.length ? { ...rest, [path]: lines } : rest;
  localStorage.setItem(shelf, JSON.stringify(all));
  listeners.forEach((fn) => fn());
}
onNoteMoved((from, to) => {
  const lines = kept()[from];
  if (!lines) return;
  set(from, null);
  set(to, lines);
});

/** The lines of the filled parts, by their number in the note. */
export function filledLines(text: string): { line: number; raw: string }[] {
  let inside = false;
  return text.split('\n').flatMap((said, line) => {
    const raw = said.trimEnd();
    const head = /^##\s+(.*)$/.exec(raw);
    if (head) inside = FILLED.test(head[1]);
    return inside && !head && raw ? [{ line, raw }] : [];
  });
}

/** The lines of a note still in pencil. */
export function usePencil(path: string): string[] | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    () => kept()[path] ?? null,
  );
}

/** Which of these lines are still as they were pencilled. */
export function stillPencil<T extends { raw: string }>(lines: readonly T[], pencil: readonly string[] | null): T[] {
  const left = [...(pencil ?? [])];
  return lines.filter((l) => {
    const at = left.indexOf(l.raw);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  });
}

/** Puts in pencil what has just been written into a note. */
export function pencilIn(path: string, before: string, after: string): void {
  const now = filledLines(after);
  const same = new Set(stillPencil(now, filledLines(before).map((l) => l.raw)));
  const was = stillPencil(now, kept()[path] ?? null).map((l) => l.raw);
  set(path, [...was, ...now.filter((l) => !same.has(l)).map((l) => l.raw)]);
}

/** A voice in it got its name: the lines that say so are the same lines still. */
export function pencilFollows(path: string, before: string, after: string): void {
  const [was, now] = [filledLines(before), filledLines(after)];
  const lines = kept()[path];
  if (lines && was.length === now.length) set(path, lines.map((raw) => now[was.findIndex((l) => l.raw === raw)]?.raw ?? raw));
}

/** Kept: it is the person's now. Answers how to put it back in pencil. */
export function keepPencil(path: string): () => void {
  const was = kept()[path] ?? null;
  set(path, null);
  return () => set(path, was);
}

/** Takes the pencilled lines out again, and any part they leave empty. */
export async function rubOut(path: string, back?: () => void): Promise<void> {
  const text = await docs.readThrough(path);
  const was = kept()[path];
  const gone = new Set(stillPencil(filledLines(text), was).map((l) => l.line));
  const left = text.split('\n').filter((_, i) => !gone.has(i));
  const next = left.filter((l, i) => {
    const head = /^##\s+(.*?)\s*$/.exec(l);
    if (!head || !FILLED.test(head[1])) return true;
    const after = left.slice(i + 1).find((x) => x.trim());
    return after !== undefined && !after.startsWith('## ');
  });
  set(path, null);
  await put(path, next.join('\n').replace(/\n{3,}/g, '\n\n'), 'Rubbed out.', () => (set(path, was), back?.()));
}

/** Watches the recordings being written up, wherever the person is, so what lands in their notes lands in pencil. */
export function usePencilledRecordings(jobs: readonly JobView[]): void {
  const before = useRef(new Map<string, string | null>());
  useEffect(() => {
    for (const { id, note, working } of jobs) {
      if (working && !before.current.has(id)) {
        before.current.set(id, null);
        docs.readThrough(note).then((t) => before.current.set(id, t), () => undefined);
      } else if (!working && before.current.has(id)) {
        const was = before.current.get(id);
        before.current.delete(id);
        if (typeof was === 'string') void docs.readThrough(note).then((now) => pencilIn(note, was, now), () => undefined);
      }
    }
  }, [jobs]);
}
