// What is being done to each note's parts: the steps taken, one after another, over the words as they were read. Nothing
// is written until it is kept. The steps are held while the app is open, so going to look at something else loses
// nothing; and when the note changes underneath, the same steps are taken again over how it is now.

import { useEffect, useSyncExternalStore } from 'react';
import { based, linksOf, startDraft, take, type Around, type Draft, type Job, type Step } from '../../../../../shared/mould';
import { isoDay } from '../../../../../shared/journal';
import { projectsFolder } from '../../../../../shared/project-file';
import { docs } from '../../../state/docs';
import { getState, useApp } from '../../../state/store';

interface Held {
  draft: Draft;
  steps: Step[];
}
interface Line {
  past: Held[];
  now: Held;
  next: Held[];
  /** Steps that could no longer be taken when the note changed. */
  missed: number;
}

const lines = new Map<string, Line>();
const heard = new Set<() => void>();
const tell = (): void => heard.forEach((h) => h());
const hear = (h: () => void) => (heard.add(h), () => void heard.delete(h));

export const around = (): Around => {
  const s = getState();
  const top = [...new Set(s.notes.flatMap((n) => (n.path.includes('/') ? [n.path.slice(0, n.path.indexOf('/'))] : [])))];
  return { today: isoDay(new Date()), taken: (p) => s.byPath.has(p), projects: projectsFolder(top) };
};

const again = (path: string, text: string, steps: readonly Step[]): { now: Held; missed: number } => {
  let draft = startDraft(path, text);
  const done: Step[] = [];
  for (const s of steps) {
    const next = take(draft, s, around());
    if (!next) continue;
    draft = next;
    done.push(s);
  }
  return { now: { draft, steps: done }, missed: steps.length - done.length };
};

/** The words of the notes some steps bring in or add to, as they are now. */
async function freshened(steps: readonly Step[]): Promise<Step[]> {
  return Promise.all(steps.map(async (s) => {
    const from = s.op === 'send' ? s.to : s.op === 'bring' ? s.from : null;
    return from && (s.op === 'send' || s.op === 'bring') ? { ...s, text: await window.nv.notes.read(from).catch(() => s.text) } : s;
  }));
}

export async function reread(path: string, all = false): Promise<void> {
  await docs.settle();
  const text = await window.nv.notes.read(path);
  const line = lines.get(path);
  if (line && line.now.draft.was === text && !all) return;
  const steps = line ? (all ? await freshened(line.now.steps) : line.now.steps) : [];
  lines.set(path, { past: [], next: [], ...again(path, text, steps) });
  tell();
}

/** Steps taken one after another from there, and those that could be. */
function onFrom(draft: Draft, steps: readonly Step[]): { draft: Draft; done: Step[] } {
  const done: Step[] = [];
  for (const s of steps) {
    const next = take(draft, s, around());
    if (next) {
      done.push(based(draft, s));
      draft = next;
    }
  }
  return { draft, done };
}
/** Some steps laid out ready to be looked at, unless something is being done to the note already. */
export async function layOut(path: string, steps: readonly Step[]): Promise<void> {
  await reread(path);
  const at = lines.get(path)!;
  if (at.now.steps.length) return;
  const { draft, done } = onFrom(at.now.draft, steps);
  lines.set(path, { past: [at.now], now: { draft, steps: done }, next: [], missed: 0 });
  tell();
}
/** The other notes with a link into what has moved, as they will be once it follows. */
export async function linksInto(draft: Draft): Promise<Job['files']> {
  if (!Object.keys(draft.others).length) return [];
  const from = new Set((await window.nv.index.backlinks(draft.path)).flatMap((b) => (b.context.includes('#') && /\.md$/i.test(b.source) ? [b.source] : [])));
  const notes = await Promise.all([...from].slice(0, 150).map(async (path) => ({ path, text: await window.nv.notes.read(path).catch(() => '') })));
  return linksOf(draft, notes);
}

export interface Kept {
  draft: Draft;
  steps: readonly Step[];
  missed: number;
  canUndo: boolean;
  canRedo: boolean;
  /** Takes some steps as one; false when none could be. */
  go(...steps: Step[]): boolean;
  /** Takes steps already carried out somewhere else. */
  put(draft: Draft, steps: readonly Step[]): void;
  undo(): void;
  redo(): void;
  /** Back to the note as it is. */
  drop(): void;
}

export function useKept(path: string | undefined): Kept | null {
  const mtime = useApp((s) => (path ? s.byPath.get(path)?.mtime : 0));
  const line = useSyncExternalStore(hear, () => (path ? lines.get(path) : undefined));
  useEffect(() => {
    if (path && mtime) void reread(path).catch(() => undefined);
  }, [path, mtime]);
  if (!path || !line) return null;
  const set = (next: Line) => (lines.set(path, next), tell());
  const put = (draft: Draft, steps: readonly Step[]) => {
    const at = lines.get(path)!;
    set({ past: [...at.past, at.now].slice(-100), now: { draft, steps: [...at.now.steps, ...steps] }, next: [], missed: 0 });
  };
  return {
    draft: line.now.draft,
    steps: line.now.steps,
    missed: line.missed,
    canUndo: line.past.length > 0,
    canRedo: line.next.length > 0,
    put,
    go: (...steps) => {
      const { draft, done } = onFrom(lines.get(path)!.now.draft, steps);
      if (done.length) put(draft, done);
      return done.length > 0;
    },
    undo: () => {
      const at = lines.get(path)!;
      if (at.past.length) set({ past: at.past.slice(0, -1), now: at.past.at(-1)!, next: [at.now, ...at.next], missed: 0 });
    },
    redo: () => {
      const at = lines.get(path)!;
      if (at.next.length) set({ past: [...at.past, at.now], now: at.next[0], next: at.next.slice(1), missed: 0 });
    },
    drop: () => {
      const at = lines.get(path)!;
      set({ past: [], next: [], missed: 0, now: { draft: startDraft(path, at.now.draft.was), steps: [] } });
    },
  };
}
/** A job is written: nothing is waiting any more. */
export const finished = (path: string): void => void lines.delete(path);
