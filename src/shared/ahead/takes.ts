// SPDX-License-Identifier: AGPL-3.0-or-later
// About how long a task takes. What its line says comes first, put right by how such guesses have turned out before; then
// what the same sort of work has taken; then what that sort of work usually takes. It always says which of the three it
// was, so nobody mistakes a guess for a fact. Pure.

export type Sort = 'talk' | 'errand' | 'think' | 'make' | 'hands' | 'meet' | 'other';
const SORTS: [Sort, number, RegExp][] = [
  ['talk', 15, /^(?:ring|call|phone|text|message|e-?mail|mail|reply|answer|ask|tell|send|post|remind|confirm|chase|book|order|pay|renew|cancel|print|register|forward|invite|thank|let|follow|nudge|submit|lodge|sign up|check in)\b/i],
  ['errand', 40, /^(?:buy|pick|collect|drop|return|fetch|take|get|bring|deliver|post off|shop)\b/i],
  ['think', 30, /^(?:review|read|approve|sign|compare|decide|choose|agree|look|check|consider|confirm|go over|find|settle)\b/i],
  ['make', 75, /^(?:write|draft|plan|prepare|design|build|set|create|make|update|record|edit|research|work out|put together|finish|present|rewrite|document|map|lay out|price|quote|do)\b/i],
  ['hands', 90, /^(?:paint|install|fix|repair|clean|move|hang|fit|replace|mow|tidy|pack|service|sand|wire|plumb|demolish|assemble|unpack|swap|wash)\b/i],
  ['meet', 60, /^(?:meet|visit|tour|train|taste|test|trial|interview|attend|walk|run)\b/i],
];
const USUAL: Record<Sort, number> = { ...(Object.fromEntries(SORTS.map(([s, m]) => [s, m])) as Record<Sort, number>), other: 30 };
/** What sort of work a task's first words say it is. */
export function sortOf(words: string): Sort {
  const said = words.replace(/^[^\p{L}]+/u, '').replace(/^(?:please|then|also|and|must|need to|to|i(?:'|\u2019)ll|remember to)\s+/i, '');
  const is = (w: string) => SORTS.find(([, , re]) => re.test(w))?.[0];
  // "Ola to ring the council" is ringing; "Reply to the council" is a reply, not somebody called Reply.
  return is(said) ?? is(said.replace(/^\p{Lu}[\p{L}'\u2019-]+(?: \p{Lu}[\p{L}'\u2019-]+)? to\s+/u, '')) ?? 'other';
}

export interface Known {
  words: string;
  /** Minutes written on it before, and minutes it was worked on. */
  length?: number | null;
  spent?: number | null;
}
export interface Learned {
  sorts: Partial<Record<Sort, { min: number; n: number }>>;
  /** What was spent for each minute said, over `n` tasks with both. */
  runs: { by: number; n: number } | null;
}
const middle = (of: number[]): number => {
  const s = [...of].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Fewer than this say nothing yet. */
const ENOUGH = 3;
/** What tasks that have both a length and time on them teach about the ones to come. */
export function learnTakes(of: readonly Known[]): Learned {
  const by = new Map<Sort, number[]>();
  const runs: number[] = [];
  for (const k of of) {
    const took = k.spent || 0;
    if (took >= 5) {
      const s = sortOf(k.words);
      by.set(s, [...(by.get(s) ?? []), took]);
      if (k.length) runs.push(took / k.length);
    }
  }
  const sorts: Learned['sorts'] = {};
  for (const [s, all] of by) if (all.length >= ENOUGH) sorts[s] = { min: middle(all), n: all.length };
  return { sorts, runs: runs.length >= ENOUGH ? { by: Math.min(3, Math.max(0.5, middle(runs))), n: runs.length } : null };
}

export interface Take {
  min: number;
  from: 'said' | 'learned' | 'usual';
  /** The length written on it, when how such guesses turn out has changed it. */
  said?: number;
}
const round = (m: number): number => Math.max(5, m < 60 ? Math.round(m / 5) * 5 : Math.round(m / 15) * 15);
export function takes(t: Known, learned: Learned = { sorts: {}, runs: null }): Take {
  const left = Math.max(0, t.spent ?? 0);
  if (t.length) {
    const real = round(t.length * (learned.runs?.by ?? 1));
    // Time already spent on it comes off, though never all of it while it is open.
    return { min: Math.max(10, real - left), from: 'said', ...(real !== t.length ? { said: t.length } : {}) };
  }
  const sort = sortOf(t.words);
  const had = learned.sorts[sort];
  return had ? { min: Math.max(10, round(had.min) - left), from: 'learned' } : { min: Math.max(10, USUAL[sort] - left), from: 'usual' };
}
