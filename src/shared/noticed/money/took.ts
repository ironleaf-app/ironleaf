// What the finished projects like one took: the days, the hours and the money, each from what their own notes say, against
// what was planned. A thing nobody wrote down is left empty, never worked out from something else. Pure.

import { daysApart, isIsoDay } from '../../hub';
import { calendarDayOf } from '../../days';
import { stageOf } from '../../project-hub';
import { missing, rootsOf, type PastProject } from '../../usual';
import type { All, From, SeenNote, SeenProject } from '../types';
import { itsWords, parseTaskLine } from '../../tasks';
import { readLength, readSpent } from '../../task-plan';
import { plainText } from '../../plain-text';
import { amountIn, costsOf, type Cost } from './said';

export interface Sum {
  v: number;
  from: From;
}
export interface Took {
  path: string;
  name: string;
  from: string | null;
  to: string | null;
  /** From the first thing done, when no start was written. */
  loose?: true;
  days: number | null;
  planned: number | null;
  /** Days past the day it was due; under nought is early. */
  late: number | null;
  /** Minutes written down as spent on its steps. */
  spent: number | null;
  /** The step furthest over the time set for it. */
  over: { words: string; spent: number; set: number; path: string; line: number } | null;
  money: Sum | null;
  budget: Sum | null;
}

const DONE = /✅️?\s*(\d{4}-\d{2}-\d{2})/u;
interface Step { words: string; line: number; done?: string; spent: number | null; set: number | null }
/** What was ticked in a note. A finished project's steps are in no list of tasks, so they are read from its words. */
export function ticked(n: Pick<SeenNote, 'text'>): Step[] {
  if (!/\[[xX]\]/.test(n.text)) return [];
  return n.text.split(/\r?\n/).flatMap((l, line) => {
    const t = /\[[xX]\]/.test(l) ? parseTaskLine(l) : null;
    const words = t?.done ? plainText(itsWords(t.words)).trim() : '';
    if (!words) return [];
    const done = DONE.exec(l)?.[1];
    return [{ words, line, ...(done && isIsoDay(done) ? { done } : {}), spent: readSpent(l), set: readLength(l) }];
  });
}
const LEFT = /^\s*(?:cancel|abandon|dropp|withdraw|reject)/i;
const ENDED = ['finished', 'completed', 'closed', 'ended', 'done', 'delivered'];
const SPENT = ['final_cost', 'final cost', 'total_cost', 'total cost', 'actual_cost', 'actual cost', 'spent', 'cost'];
/** Tables of what might be, not what was. */
const MIGHT = /\b(?:budget|estimate[ds]?|quote[ds]?|plan(?:ned)?|options?|allow(?:ance|ed)?)\b/i;
const MONEYISH = /\b(?:costs?|spend(?:ing)?|spent|paid|invoices?|expenses?|money|receipts?|bills?)\b/i;
const CLOSES = /^(?:total|final|actual)\b.*\b(?:cost|spend|spent|paid)\b|^(?:total|final cost|actual cost|spent|total spent|all up)$/i;
const BUDGET = /^\s*(?:[-*+]\s+)?(?:\*\*)?(?:the\s+)?(?:budget|agreed price|price agreed|fixed price|allowed)(?:\*\*)?(?:\s+(?:is|was|of))?\s*[:–—-]?(?:\*\*)?\s*((?:(?:A|AU|NZ|US)?\$|£|€)\s?\d[\d,]*(?:\.\d{1,2})?k?)\b/imu;
const amountOf = (v: unknown): number | null => { const s = String(v ?? '').trim(); return /^(?:(?:A|AU|NZ|US)?\$|£|€)?\s?\d[\d,]*(?:\.\d+)?k?$/i.test(s) && amountIn(s) > 0 ? amountIn(s) : null; };

/** What it came to: said outright in its notes, or on its card, or the total of its table of costs. */
function moneyOf(p: SeenProject, notes: readonly SeenNote[], read: (n: SeenNote) => readonly Cost[]): Sum | null {
  for (const k of SPENT) { const v = /cost/.test(k) || /[$£€]/.test(String(p.props[k])) ? amountOf(p.props[k]) : null; if (v) return { v, from: { path: p.path, title: p.name, words: `${k.replace(/_/g, ' ')}: ${String(p.props[k])}` } }; }
  const said: { v: number; n: SeenNote; line: number; words: string; rank: number }[] = [];
  for (const n of notes) {
    if (MIGHT.test(n.title)) continue;
    const all = read(n);
    for (const c of all) if (c.total && !c.per && (CLOSES.test(c.name) || (/^\s*\|/.test(c.raw) && MONEYISH.test(c.name) && !MIGHT.test(c.name)))) said.push({ v: c.v, n, line: c.line, words: `${c.name}: ${c.said}`, rank: /^\s*\|/.test(c.raw) ? 1 : 2 });
  }
  const best = said.sort((a, b) => b.rank - a.rank || b.n.day.localeCompare(a.n.day) || a.n.path.localeCompare(b.n.path) || b.line - a.line)[0];
  return best ? { v: best.v, from: { path: best.n.path, line: best.line, title: best.n.title, words: best.words } } : null;
}
function budgetOf(p: SeenProject): Sum | null {
  for (const k of ['budget', 'price', 'agreed_price', 'quoted']) { const v = amountOf(p.props[k]); if (v) return { v, from: { path: p.path, title: p.name, words: `${k.replace(/_/g, ' ')}: ${String(p.props[k])}` } }; }
  const m = BUDGET.exec(p.text);
  return m ? { v: amountIn(m[1]), from: { path: p.path, line: p.text.slice(0, m.index + m[0].lastIndexOf(m[1])).split('\n').length - 1, title: p.name, words: m[0].trim() } } : null;
}

/** The finished projects like this one, the last to finish first, with what each took. */
export function tookLike(all: All, p: SeenProject, most = 3): Took[] {
  const readIt = (n: SeenNote) => ({ steps: ticked(n), costs: costsOf(n, all.today) });
  const over = all.projects.filter((x) => x.over && !LEFT.test(x.status) && x.path !== p.path);
  if (!over.length) return [];
  const steps = (path: string) => { const n = all.note(path); return n ? all.kept(n, readIt).steps : []; };
  const past = over.map((x): PastProject => ({ path: x.path, name: x.name, steps: steps(x.path).slice(0, 80) }));
  const like = new Set(missing({ name: p.name, steps: all.jobs.filter((j) => j.project === p.path).map((j) => j.words), said: p.text }, past.filter((x) => x.steps.length > 2)).like.map((x) => x.path));
  // One only just thought of has no steps to go by: two words the same in the names, or the whole of a one-word name.
  const named = new Set(rootsOf(p.name));
  for (const x of over) { const n = rootsOf(x.name).filter((r) => named.has(r)).length; if (n >= 2) like.add(x.path); }
  return over.filter((x) => like.has(x.path)).map((x): Took => {
    const notes = all.notes.filter((n) => n.project === x.path);
    const jobs = notes.flatMap((n) => all.kept(n, readIt).steps.map((j) => ({ ...j, path: n.path })));
    const days = steps(x.path).flatMap((j) => j.done ?? []).sort();
    const report = notes.find((n) => /close-?out/i.test(n.title) && n.path !== x.path);
    const said = ENDED.map((k) => calendarDayOf(x.props[k])).find(Boolean) ?? null;
    const to = said ?? report?.day ?? days.at(-1) ?? null;
    const from = x.started ?? days[0] ?? null;
    const right = from && to && to >= from ? daysApart(from, to) : null;
    const spent = jobs.reduce((n, j) => n + (j.spent ?? 0), 0);
    const far = jobs.filter((j) => j.spent && j.set && j.spent >= j.set * 1.5 && j.spent - j.set >= 60).sort((a, b) => b.spent! - b.set! - (a.spent! - a.set!) || a.path.localeCompare(b.path) || a.line - b.line)[0];
    return {
      path: x.path, name: x.name, from, to, ...(x.started ? {} : { loose: true as const }), days: right,
      planned: x.started && x.due && x.due > x.started ? daysApart(x.started, x.due) : null,
      late: right !== null && x.due && to ? daysApart(x.due, to) : null,
      spent: spent || null, over: far ? { words: far.words, spent: far.spent!, set: far.set!, path: far.path, line: far.line } : null,
      money: moneyOf(x, notes, (n) => all.kept(n, readIt).costs), budget: budgetOf(x),
    };
  }).filter((t) => t.days || t.spent || t.money).sort((a, b) => (b.to ?? '').localeCompare(a.to ?? '') || a.path.localeCompare(b.path)).slice(0, most);
}

/** Still being thought about or planned: the time a price or a day is promised. */
export const isBegun = (p: SeenProject): boolean => !['idea', 'planning'].includes(stageOf(p.props, p));
