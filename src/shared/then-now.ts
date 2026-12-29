// SPDX-License-Identifier: AGPL-3.0-or-later
// Then and now: a project's plan as it was first agreed, laid over the plan as it is. What was added, what moved, what grew
// and what was taken out, the day each came in and the meeting whose own words say so. Read from the copies Earlier versions
// keeps and the project's meeting notes. A change no meeting says anything of is told as that, never guessed at. Pure.

import { isoOf } from './hub';
import { isoDayOf, parseProject } from './project-file';
import { plainText } from './plain-text';
import { parseTaskLine } from './tasks';
import { rootsOf } from './usual';

export interface PlanCopy { at: number; text: string }
export interface MeetLine { line: number; text: string }
export interface MeetNote { path: string; title: string; day: string; lines: readonly MeetLine[] }
export interface AgreedIn { path: string; title: string; day: string; line: number }
export interface Change {
  id: string;
  is: 'added' | 'moved' | 'grew' | 'out';
  what: string;
  /** The day it changed. */
  day: string;
  /** What it was and is: a day (moved) or minutes (grew); the day it had, of one taken out. */
  was?: string | number;
  now?: string | number;
  done?: boolean;
  /** The project's own last day. */
  end?: boolean;
  by: AgreedIn | null;
}
export interface Plan { steps: number; due: string | null; min: number }
export interface ThenNow {
  /** The day the plan was first a plan, and the other days it changed: any of them can be looked from. */
  from: string;
  days: string[];
  then: Plan;
  now: Plan & { done: number };
  /** Steps in both. */
  kept: number;
  changes: Change[];
}

/** What happened in the notes while nobody was at the desk. */
export interface MovedSince {
  projects: { path: string; name: string; notes: { path: string; title: string; at: number }[]; changes: ThenNow | null }[];
  /** Who wrote, and hasn't been answered. */
  wrote: { who: string; path: string; title: string; day: string }[];
}

/** Fewer steps than this is a thought, not a plan. */
const PLAN = 3;
/** Days before a change that a meeting may have been held and still be the one that agreed it. */
const BEFORE = 21;

interface Step { key: string; what: string; roots: string[]; due: string | null; min: number; done: boolean }
interface Read { steps: Step[]; dates: { what: string; roots: string[]; day: string }[]; due: string | null }
function readPlan(text: string, name: string): Read {
  const p = parseProject(text, name);
  const steps = p.next.map((x): Step => {
    const t = parseTaskLine(`- [ ] ${x.what}`);
    const what = plainText(t?.words ?? x.what).trim();
    return { key: what.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), what, roots: rootsOf(what), due: t?.due ?? isoDayOf(x.when) ?? null, min: t?.length ?? 0, done: x.done };
  }).filter((s) => s.key);
  const dates = p.dates.flatMap((d) => { const day = isoDayOf(d.when); return day ? [{ what: plainText(d.what).trim(), roots: rootsOf(plainText(d.what)), day }] : []; });
  return { steps, dates, due: isoDayOf(p.due) };
}
/** One thing put two ways: most of the words of either are in the other. */
function alike(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const has = new Set(b);
  const both = a.filter((r) => has.has(r)).length;
  return both / Math.max(a.length, b.length);
}
/** Each of one list with the one it is in the other: by its words, else the one most like it. */
function pairs(from: readonly Step[], to: readonly Step[]): Map<Step, Step> {
  const out = new Map<Step, Step>();
  const left = new Set(to);
  for (const f of from) { const same = [...left].find((t) => t.key === f.key); if (same) (out.set(f, same), left.delete(same)); }
  const near = from.filter((f) => !out.has(f)).flatMap((f) => [...left].map((t) => ({ f, t, by: alike(f.roots, t.roots) }))).filter((x) => x.by >= 0.6).sort((x, y) => y.by - x.by);
  for (const { f, t } of near) if (!out.has(f) && left.has(t)) (out.set(f, t), left.delete(t));
  return out;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Whether some words say a day: "20 Dec", "December 20", "2026-12-20". */
function saysDay(text: string, iso: string): boolean {
  if (text.includes(iso)) return true;
  const [, m, d] = iso.split('-').map(Number);
  const month = `${MONTHS[m - 1]}[a-z]*`;
  return new RegExp(`(?<!\\d)${d}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month}|(?<![a-z])${month}\\s+${d}(?!\\d)`, 'i').test(text);
}
const ENDS = /\b(?:finish\w*|end\w*|due|done|deadline|hand ?over|deliver\w*|complet\w*|open\w*|launch\w*|live|move[ds]?|push\w*|extend\w*|slip\w*|last day|later|earlier)\b/i;

/** The meeting whose own words say a change, the nearest before it. */
function agreedIn(meets: readonly MeetNote[], change: Pick<Change, 'is' | 'day' | 'now' | 'end'>, roots: readonly string[]): AgreedIn | null {
  const near = meets.filter((m) => m.day <= change.day && Date.parse(change.day) - Date.parse(m.day) <= BEFORE * 86_400_000).sort((a, b) => b.day.localeCompare(a.day));
  for (const m of near) {
    let best: { line: number; by: number } | null = null;
    for (const l of m.lines) {
      const said = new Set(rootsOf(plainText(l.text)));
      const both = roots.filter((r) => said.has(r)).length;
      const all = roots.length ? both / roots.length : 0;
      const by = change.is === 'moved'
        ? saysDay(l.text, String(change.now)) && (change.end ? ENDS.test(l.text) : both > 0) ? 1 + all : 0
        : both >= Math.min(2, roots.length) && all >= 0.6 ? all : 0;
      if (by > (best?.by ?? 0)) best = { line: l.line, by };
    }
    if (best) return { path: m.path, title: m.title, day: m.day, line: best.line };
  }
  return null;
}

/** A project's plan with nothing else of the page: what is kept of a day (src/main/parts/plans.ts). Read back the same. */
export function planOnly(text: string): string {
  const { steps, dates, due } = readPlan(text, '');
  const line = (s: Step) => `- [${s.done ? 'x' : ' '}] ${s.what}${s.min ? ` ⏱ ${s.min}m` : ''}${s.due ? ` 📅 ${s.due}` : ''}`;
  return ['---', 'type: project', ...(due ? [`due: ${due}`] : []), '---', '# Plan', '', "## What's next", ...steps.map(line), ...(dates.length ? ['', '## Key dates', ...dates.map((d) => `- ${d.day}: ${d.what}`)] : []), ''].join('\n');
}

/** `copies` oldest first, as they were kept; `text` the project as it is. Null when there was no plan, or it hasn't changed. */
export function thenAndNow(copies: readonly PlanCopy[], text: string, meets: readonly MeetNote[], { today, name = '', from }: { today: string; name?: string; from?: string }): ThenNow | null {
  // As each day left it.
  const byDay = new Map<string, Read>();
  for (const c of copies) byDay.set(isoOf(c.at), null as unknown as Read);
  for (const day of byDay.keys()) byDay.set(day, readPlan(copies.findLast((c) => isoOf(c.at) === day)!.text, name));
  const now = readPlan(text, name);
  const all = [...byDay].filter(([day]) => day < today).sort((a, b) => a[0].localeCompare(b[0]));
  const plans = all.filter(([, r]) => r.steps.length >= PLAN);
  const at = from ? plans.findLast(([d]) => d <= from) ?? plans[0] : plans[0];
  if (!at) return null;
  const [day, then] = at;
  const after = [...all.filter(([d]) => d > day), [today, now] as [string, Read]];

  const same = pairs(then.steps, now.steps);
  const had = new Set(same.values());
  const found: { c: Omit<Change, 'by' | 'id'>; roots: string[] }[] = [];
  const firstDay = (is: (r: Read) => boolean): string => after.find(([, r]) => is(r))?.[0] ?? today;
  const isIn = (r: Read, s: Step) => r.steps.some((x) => x.key === s.key || alike(x.roots, s.roots) >= 0.6);

  for (const s of now.steps) if (!had.has(s)) found.push({ c: { is: 'added', what: s.what, day: firstDay((r) => isIn(r, s)), done: s.done }, roots: s.roots });
  for (const s of then.steps) {
    const n = same.get(s);
    if (!n) {
      // Finished and cleared away is not taken out.
      if (s.done || after.some(([, r]) => r.steps.some((x) => x.done && (x.key === s.key || alike(x.roots, s.roots) >= 0.6)))) continue;
      const last = after.findLastIndex(([, r]) => isIn(r, s));
      found.push({ c: { is: 'out', what: s.what, day: after[last + 1]?.[0] ?? today, ...(s.due ? { was: s.due } : {}) }, roots: s.roots });
      continue;
    }
    const find = (r: Read) => r.steps.find((x) => x.key === n.key) ?? r.steps.find((x) => alike(x.roots, n.roots) >= 0.6);
    if (s.due && n.due && s.due !== n.due) found.push({ c: { is: 'moved', what: n.what, was: s.due, now: n.due, day: firstDay((r) => find(r)?.due === n.due), done: n.done }, roots: n.roots });
    if (s.min && n.min > s.min) found.push({ c: { is: 'grew', what: n.what, was: s.min, now: n.min, day: firstDay((r) => find(r)?.min === n.min), done: n.done }, roots: n.roots });
  }
  for (const d of now.dates) {
    const was = then.dates.find((x) => x.what.toLowerCase() === d.what.toLowerCase()) ?? then.dates.find((x) => alike(x.roots, d.roots) >= 0.6);
    if (was && was.day !== d.day) found.push({ c: { is: 'moved', what: d.what, was: was.day, now: d.day, day: firstDay((r) => r.dates.some((x) => x.day === d.day && alike(x.roots, d.roots) >= 0.6)) }, roots: d.roots });
  }
  if (then.due && now.due && then.due !== now.due) found.push({ c: { is: 'moved', what: 'The last day', was: then.due, now: now.due, day: firstDay((r) => r.due === now.due), end: true }, roots: [] });
  if (!found.length) return null;

  const order = { moved: 1, added: 2, grew: 3, out: 4 };
  const changes = found
    .map(({ c, roots }): Change => ({ ...c, id: `${c.is} ${c.end ? '' : c.what}`, by: agreedIn(meets, c, roots) }))
    .sort((a, b) => Number(!!b.end) - Number(!!a.end) || order[a.is] - order[b.is] || a.day.localeCompare(b.day) || a.what.localeCompare(b.what));
  // A day is worth looking from when the plan was not the same as the day before.
  const print = (r: Read) => JSON.stringify([r.steps.map((s) => [s.key, s.due, s.min]).sort(), r.dates.map((d) => [d.what, d.day]), r.due]);
  const days = plans.filter(([, r], i) => !i || print(r) !== print(plans[i - 1][1])).map(([d]) => d);
  const sum = (r: Read): Plan => ({ steps: r.steps.length, due: r.due, min: r.steps.reduce((n, s) => n + s.min, 0) });
  return { from: day, days, then: sum(then), now: { ...sum(now), done: now.steps.filter((s) => s.done).length }, kept: same.size, changes };
}
