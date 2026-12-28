// What was chosen for each note's design, kept on this computer, with every step to go back through.

import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanRecipe, type Recipe } from '../../../../../shared/press';

const KEY = 'nv-designs';
const MOST = 200;

const all = (): Record<string, unknown> => {
  try {
    const got: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return got && typeof got === 'object' && !Array.isArray(got) ? (got as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
export const keptFor = (path: string | undefined): Recipe | null => {
  const got = path ? all()[path] : undefined;
  return got ? cleanRecipe(got) : null;
};
export function keep(path: string, recipe: Recipe | null): void {
  const { [path]: _was, ...rest } = all();
  const next = recipe ? { ...rest, [path]: recipe } : rest;
  localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(next).slice(-MOST))));
}

const STYLE = 'nv-design-style';
export const lastStyle = (): string => localStorage.getItem(STYLE) ?? 'blueprint';
export const wearStyle = (id: string): void => localStorage.setItem(STYLE, id);

interface Steps {
  past: Recipe[];
  now: Recipe | null;
  next: Recipe[];
}
/** The recipe of the note at `path`, and the steps there and back. Changes of one kind that follow each other closely
 *  (`same`: typing in one box) are one step. */
export function useRecipe(path: string | undefined) {
  const [steps, setSteps] = useState<Steps>(() => ({ past: [], now: keptFor(path), next: [] }));
  const last = useRef({ same: '', at: 0 });
  const of = useRef(path);
  useEffect(() => {
    if (of.current === path) return;
    of.current = path;
    setSteps({ past: [], now: keptFor(path), next: [] });
  }, [path]);
  useEffect(() => {
    if (path && of.current === path && steps.now) keep(path, steps.now);
  }, [path, steps.now]);
  const set = useCallback((change: (was: Recipe) => Recipe, same = '') => {
    const now = Date.now();
    const joined = !!same && last.current.same === same && now - last.current.at < 1500;
    last.current = { same, at: now };
    setSteps((s) => {
      if (!s.now) return s;
      const next = change(s.now);
      return next === s.now ? s : { past: joined ? s.past : [...s.past, s.now].slice(-100), now: next, next: [] };
    });
  }, []);
  const begin = useCallback((recipe: Recipe) => setSteps((s) => ({ past: s.now ? [...s.past, s.now].slice(-100) : [], now: recipe, next: [] })), []);
  const undo = useCallback(() => (last.current.same = '', setSteps((s) => (s.past.length ? { past: s.past.slice(0, -1), now: s.past.at(-1)!, next: s.now ? [s.now, ...s.next] : s.next } : s))), []);
  const redo = useCallback(() => (last.current.same = '', setSteps((s) => (s.next.length ? { past: s.now ? [...s.past, s.now] : s.past, now: s.next[0], next: s.next.slice(1) } : s))), []);
  return { recipe: steps.now, set, begin, undo, redo, canUndo: steps.past.length > 0, canRedo: steps.next.length > 0 };
}
export type Kept = ReturnType<typeof useRecipe>;
