// How a project's plan went from day to day: when each step came in and when it was done, how often its day was put off,
// and how much was open on each day. Read from the plans kept of each day (src/main/parts/plans.ts). Pure.

import { isoOf } from '../hub';
import type { PlanCopy } from '../then-now';
import { rootsOf } from '../usual';

/** A day put off to a later one, and the day that was done on. */
export interface PutOff {
  on: string;
  from: string;
  to: string;
}
export interface StepStory {
  words: string;
  /** The day it was written down; null when it was there before anything was kept. */
  first: string | null;
  over: boolean;
  /** The day it was done, where that was seen. */
  done: string | null;
  due: string | null;
  off: PutOff[];
}
export interface PlanStory {
  /** The first day kept. */
  since: string;
  days: { day: string; open: number; done: number }[];
  /** The last day as first agreed, and each time it was put off. */
  due: string | null;
  dueOff: PutOff[];
  steps: ReadonlyMap<string, StepStory>;
}

/** What a step is known by, however it was written: its letters and figures. */
export const stepKey = (words: string): string => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Two lots of words for one thing: most of either is in the other. */
export function likeness(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const has = new Set(b);
  return a.filter((r) => has.has(r)).length / Math.max(a.length, b.length);
}
/** A day put off again: several goes at it in one day are one. */
export function putOffTo(off: readonly PutOff[], from: string, to: string, on: string): PutOff[] {
  const last = off.at(-1);
  const next = last?.on === on ? { ...last, to } : { on, from, to };
  const before = last?.on === on ? off.slice(0, -1) : [...off];
  return next.to > next.from ? [...before, next] : before;
}

const STEP = /^- \[(.)\] (.*?)(?: ⏱ \d+m)?(?: 📅 (\d{4}-\d{2}-\d{2}))?$/u;
const DUE = /^due: (\d{4}-\d{2}-\d{2})/m;

/** `copies` oldest first, each as `planOnly` leaves it. Null when no day of it had a step. */
export function planStory(copies: readonly PlanCopy[]): PlanStory | null {
  const byDay = new Map<string, string>();
  for (const c of copies) byDay.set(isoOf(c.at), c.text);
  const days: PlanStory['days'] = [];
  let steps = new Map<string, StepStory>();
  const gone = new Map<string, StepStory>();
  let due: string | null = null;
  let was: string | null = null;
  let dueOff: PutOff[] = [];
  for (const [day, text] of [...byDay].sort((a, b) => a[0].localeCompare(b[0]))) {
    const end = DUE.exec(text)?.[1] ?? null;
    due ??= end;
    if (was && end && end !== was) dueOff = putOffTo(dueOff, was, end, day);
    was = end ?? was;
    const now = new Map<string, { words: string; done: boolean; due: string | null }>();
    for (const line of text.split('\n')) {
      const m = line.startsWith('- [') ? STEP.exec(line) : null;
      const key = m && stepKey(m[2]);
      if (m && key && !now.has(key)) now.set(key, { words: m[2], done: m[1] === 'x', due: m[3] ?? null });
    }
    if (!now.size && !days.length) continue;
    const next = new Map<string, StepStory>();
    const left = [...steps].filter(([k]) => !now.has(k));
    for (const [key, s] of now) {
      let had = steps.get(key) ?? gone.get(key);
      if (!had && left.length) {
        // Put in other words the same day: its story goes on.
        const mine = rootsOf(s.words);
        const best = left.map(([k, x]) => ({ k, x, by: x.over ? 0 : likeness(rootsOf(x.words), mine) })).sort((a, b) => b.by - a.by)[0];
        if (best.by >= 0.6) (had = best.x, left.splice(left.findIndex(([k]) => k === best.k), 1));
      }
      const off = had?.due && s.due && s.due !== had.due && !s.done ? putOffTo(had.off, had.due, s.due, day) : had?.off ?? [];
      next.set(key, {
        words: s.words,
        first: had ? had.first : days.length ? day : null,
        over: s.done,
        done: !s.done ? null : had?.over ? had.done : days.length ? day : null,
        due: s.due ?? had?.due ?? null,
        off,
      });
    }
    for (const [k, s] of left) gone.set(k, s);
    steps = next;
    const done = [...now.values()].filter((s) => s.done).length;
    days.push({ day, open: now.size - done, done });
  }
  // A step cleared away once it was done is still one that was done.
  for (const [k, s] of gone) if (s.over && !steps.has(k)) steps.set(k, s);
  return days.length ? { since: days[0].day, days, due, dueOff, steps } : null;
}
