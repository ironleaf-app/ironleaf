// Sums the packs' figures draw (desk/sheets/packs): what is left each week, a month against the one before, what a
// habit has kept. Pure, and nothing guessed: what isn't known is left out, and the figure with it.

import type { Goal } from './goals';
import { addDays, dateOf, daysApart, weekOf } from './hub';
import { climb, type Finished, timeGone } from './pace';
import { addToDay, dayWords } from './personal-records';
import { checkedValues } from './systems';
import { BOOKING_CATEGORY } from './travel';

// ── Money ──

interface Ahead {
  weeks: readonly { start: string; end: string; out: number; in: number; balance: number | null }[];
  tightest: { start: string } | null;
  totalIn: number;
}
export interface WeekAhead {
  id: string;
  end: string;
  /** What is left at its end, or what comes in, or what goes out: by `kind`. */
  n: number;
  /** What goes out, when both are drawn. */
  down?: number;
  tightest: boolean;
}
const cents = (n: number) => Math.round(n * 100) / 100;

/** The weeks ahead as one figure: what is left at the end of each when a balance is written, else money in against money
 *  out, else what goes out. `cost` is taken off every week, to see whether something would fit. */
export function weeksAhead(fc: Ahead, cost = 0): { kind: 'left' | 'both' | 'out'; weeks: WeekAhead[] } {
  const kind = fc.weeks.some((w) => w.balance !== null) ? 'left' : fc.totalIn ? 'both' : 'out';
  const weeks = fc.weeks.map((w) => ({
    id: w.start,
    end: w.end,
    n: cents(kind === 'left' ? (w.balance ?? 0) - cost : kind === 'both' ? w.in : w.out),
    ...(kind === 'both' ? { down: w.out } : {}),
    tightest: w.start === fc.tightest?.start,
  }));
  return { kind, weeks };
}

export interface MonthSpent {
  month: string;
  total: number;
  byCategory: Record<string, number>;
}
/** What a month came to by category, the most first, each beside what the month before came to. */
export function againstLast(months: readonly MonthSpent[], month: string, leave: readonly string[] = []): { name: string; n: number; last: number }[] {
  const at = months.findIndex((m) => m.month === month);
  const now = months[at]?.byCategory ?? {};
  const before = at > 0 ? months[at - 1].byCategory : at < 0 ? (months.at(-1)?.byCategory ?? {}) : {};
  const names = new Set([...Object.keys(now), ...Object.keys(before)].filter((n) => !leave.includes(n)));
  return [...names].map((name) => ({ name, n: cents(now[name] ?? 0), last: cents(before[name] ?? 0) })).sort((a, b) => b.n - a.n || b.last - a.last);
}
/** What a month usually comes to: the mean of the whole months before this one, at least two of them. */
export function usualMonth(months: readonly { month: string; total: number }[], thisMonth: string, over = 6): number | null {
  const whole = months.filter((m) => m.month < thisMonth && m.total > 0).slice(-over);
  return whole.length < 2 ? null : cents(whole.reduce((s, m) => s + m.total, 0) / whole.length);
}
/** How much of a month has gone, 0 to 1: all of it once it is over, none before it starts. */
export function monthGone(month: string, today: string): number {
  if (today.slice(0, 7) !== month) return today.slice(0, 7) > month ? 1 : 0;
  const d = dateOf(today);
  return d.getDate() / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

// ── Days kept ──

/** Each day of the last `weeks`, from a Monday to today, as a square: done, not done, or before it was started. It
 *  starts with the week it was started, so there is never a run of blank ones. */
export function daysKept(kept: Iterable<string>, today: string, weeks: number, started?: string | null): { iso: string; is: 'yes' | 'no' | 'none' | 'before' }[] {
  const yes = new Set(kept);
  // Nothing is missed before it was started, or before the first day that was ticked.
  const first = [started ?? today, [...yes].sort()[0] ?? today].sort()[0];
  const from = [addDays(weekOf(today)[0], -7 * (weeks - 1)), weekOf(first)[0]].sort()[1];
  return Array.from({ length: daysApart(from, today) + 1 }, (_, i) => {
    const iso = addDays(from, i);
    return { iso, is: yes.has(iso) ? 'yes' : iso < first ? 'before' : iso === today ? 'none' : 'no' };
  });
}

// ── Goals ──

export interface GoalLine {
  /** How far it had got at the end of each day that is known, from nought. */
  line: { iso: string; n: number }[];
  /** All there is to do, in what it counts. */
  of: number;
  /** The day it gets there at the pace it has kept so far. */
  leads: string | null;
  finished: Finished[];
}
const round = (n: number) => Math.round(n * 10) / 10;
/** How a goal has gone from its start to today. A number is known on two days, its first and today; milestones on each
 *  day one was reached. Null when it has no start, no number and no milestones, or started today. */
export function goalLine(g: Goal, today: string): GoalLine | null {
  if (!g.started || g.started >= today || g.closed || g.progress === null) return null;
  const reached = g.milestones.filter((m) => m.doneOn && m.doneOn >= g.started! && m.doneOn <= today);
  const finished = reached.map((m) => ({ iso: m.doneOn!, path: g.path, project: null, words: m.title }));
  const of = g.progressFrom === 'value' ? round(Math.abs(g.targetValue! - (g.startValue ?? 0))) : g.progressFrom === 'milestones' ? g.milestones.length : 0;
  if (!of) return null;
  const done = g.progressFrom === 'value' ? round(g.progress * of) : g.milestones.filter((m) => m.done).length;
  const line = g.progressFrom === 'value' ? [{ iso: g.started, n: 0 }, { iso: today, n: done }] : climb(finished, g.started, today, done);
  const span = daysApart(g.started, today);
  const days = done > 0 && done < of && span >= 10 ? Math.ceil(((of - done) * span) / done) : 0;
  return { line, of, leads: days && days <= 730 ? addDays(today, days) : null, finished };
}
/** Where a goal is beside where it would be today going evenly, in what it counts: above nothing is ahead. */
export function aheadBy(g: Goal, today: string): number | null {
  const due = timeGone(g.started, g.by, today);
  if (due === null || g.progress === null || g.closed || g.progressFrom === 'habits') return null;
  const of = g.progressFrom === 'value' ? Math.abs(g.targetValue! - (g.startValue ?? 0)) : g.milestones.length;
  return round((g.progress - due) * of);
}

/** Ticks done in each of the last weeks, this one last, none before the first tick. */
export function ticksByWeek(habits: readonly { days: readonly string[] }[], today: string, weeks: number): { week: string; n: number }[] {
  const now = weekOf(today)[0];
  const first = habits.flatMap((h) => h.days.slice(0, 1)).sort()[0];
  if (!first) return [];
  const out: { week: string; n: number }[] = [];
  for (let w = addDays(now, -7 * (weeks - 1)); w <= now; w = addDays(w, 7)) {
    const end = addDays(w, 6);
    if (end >= first) out.push({ week: w, n: habits.reduce((n, h) => n + h.days.filter((d) => d >= w && d <= end).length, 0) });
  }
  return out;
}

// ── What something paid for again and again comes to ──

const TIMES: Record<string, number> = { Weekly: 52, Fortnightly: 26, Monthly: 12, Quarterly: 4, Yearly: 1 };
/** What an amount charged each period comes to in a year. Something paid once is no cost of a year. */
export const aYear = (amount: number | null | undefined, period: string): number => cents((amount ?? 0) * (TIMES[period] ?? 0));

// ── Trips ──

interface Costed {
  bookings: readonly { kind: string; cost: number | null }[];
  expenses: readonly { category: string; amount: number | null }[];
}
/** What a trip, or several, comes to by kind, bookings and spending together, the most first. */
export function tripCosts(trips: readonly Costed[]): { kind: string; amount: number }[] {
  const by = new Map<string, number>();
  const add = (kind: string, n: number | null) => n && by.set(kind, (by.get(kind) ?? 0) + n);
  for (const t of trips) {
    for (const b of t.bookings) add(BOOKING_CATEGORY[b.kind] ?? 'Other', b.cost);
    for (const e of t.expenses) add(e.category, e.amount);
  }
  return [...by].map(([kind, amount]) => ({ kind, amount: cents(amount) })).sort((a, b) => b.amount - a.amount);
}

// ── Systems ──

interface Seen {
  date: string | null;
  status: string;
  note: string;
}
/** Fuller than this and it is worth saying so (the same marks `alertsOf` goes by). */
export const FULL = { disk: 85, memory: 89 } as const;

export interface DayChecked {
  iso: string;
  is: 'yes' | 'warn' | 'bad' | 'none' | 'before';
  say: string;
}
/** What was found on each of the last days, the oldest first: the worst that was seen that day. A day nobody looked is
 *  "none", and there was nothing to see before the first check. */
export function daysChecked(health: readonly Seen[], today: string, days = 14): DayChecked[] {
  const first = health.reduce((a, h) => (h.date && h.date < a ? h.date : a), '9999');
  return Array.from({ length: days }, (_, i) => {
    const iso = addToDay(today, { days: i - days + 1 });
    const of = health.filter((h) => h.date === iso);
    const how = (h: Seen) => (/^down$/i.test(h.status) ? 2 : /^(degraded|maintenance|stopped)$/i.test(h.status) || h.note.startsWith('Check now:') || (checkedValues(h.note).disk ?? 0) > FULL.disk || (checkedValues(h.note).memoryPct ?? 0) > FULL.memory ? 1 : 0);
    const worst = of.reduce<Seen | null>((a, h) => (a && how(a) > how(h) ? a : h), null);
    const name = iso === today ? 'Today' : dayWords(iso, today);
    if (!worst) return { iso, is: iso < first ? 'before' : 'none', say: `${name}: not looked at` };
    return { iso, is: (['yes', 'warn', 'bad'] as const)[how(worst)], say: `${name}: ${[worst.status, worst.note.split('\n')[0].trim().slice(0, 90)].filter(Boolean).join('. ')}` };
  });
}

/** How full its disk and its memory were the last time either was read, and what waited to be updated. */
export function lastRead(health: readonly Seen[]): { iso: string; disk: number | null; memory: number | null; updates: number | null; security: number | null } | null {
  for (const h of health.filter((x) => x.date).sort((a, b) => b.date!.localeCompare(a.date!))) {
    const v = checkedValues(h.note);
    if (v.disk !== null || v.memoryPct !== null) return { iso: h.date!, disk: v.disk, memory: v.memoryPct, updates: v.updates, security: v.security };
  }
  return null;
}

/** How full its disk was each day it was read, the oldest first. */
export function diskOver(health: readonly Seen[]): { iso: string; n: number }[] {
  const by = new Map<string, number>();
  for (const h of health) {
    const n = checkedValues(h.note).disk;
    if (h.date && n !== null) by.set(h.date, n);
  }
  return [...by].map(([iso, n]) => ({ iso, n })).sort((a, b) => a.iso.localeCompare(b.iso));
}

// ── House ──

/** What was paid each year, the first with a cost to this one; this year is not all in yet. */
export function paidByYear(rows: readonly { date: string | null; cost: number | null }[], today: string): { id: string; n: number; part: boolean }[] {
  const by = new Map<number, number>();
  for (const r of rows) if (r.date && r.cost) by.set(Number(r.date.slice(0, 4)), (by.get(Number(r.date.slice(0, 4))) ?? 0) + r.cost);
  if (!by.size) return [];
  const [first, now] = [Math.min(...by.keys()), Number(today.slice(0, 4))];
  return Array.from({ length: Math.max(1, now - first + 1) }, (_, i) => ({ id: String(first + i), n: by.get(first + i) ?? 0, part: first + i === now }));
}

// ── Cars ──

interface Run {
  fills: readonly { date: string | null; cost: number | null }[];
  services: readonly { date: string | null; cost: number | null; what: string }[];
}
/** What running them cost by kind over the last twelve months, and over the twelve before: fuel, then each sort of work,
 *  the most first. */
export function carCosts(cars: readonly Run[], today: string): { kind: string; n: number; was: number }[] {
  const [year, before] = [addToDay(today, { years: -1 }), addToDay(today, { years: -2 })];
  const by = new Map<string, { kind: string; n: number; was: number }>();
  const put = (kind: string, date: string | null, cost: number | null) => {
    if (!date || !cost || date > today || date <= before) return;
    const at = by.get(kind.toLowerCase()) ?? { kind, n: 0, was: 0 };
    by.set(kind.toLowerCase(), date > year ? { ...at, n: at.n + cost } : { ...at, was: at.was + cost });
  };
  for (const c of cars) {
    for (const f of c.fills) put('Fuel', f.date, f.cost);
    for (const s of c.services) put(s.what || 'Service', s.date, s.cost);
  }
  return [...by.values()].filter((k) => k.n > 0).sort((a, b) => b.n - a.n);
}

/** How far a vehicle has come from its last service to the next: by the kilometres when both are known, else by the days.
 *  Past one, it is late. */
export function towardsService(v: { odometer: number | null; serviceKm: number | null; serviceDue: string | null; services: readonly { date: string | null; odometer: number | null }[] }, today: string): { part: number; by: 'km' | 'days'; gone: number; all: number } | null {
  const last = [...v.services].filter((s) => s.date && s.date <= today).sort((a, b) => b.date!.localeCompare(a.date!))[0];
  if (!last) return null;
  const from = v.services.reduce((n, s) => Math.max(n, s.odometer ?? 0), 0);
  if (v.serviceKm !== null && v.odometer !== null && from > 0 && v.serviceKm > from) return { part: (v.odometer - from) / (v.serviceKm - from), by: 'km', gone: v.odometer - from, all: v.serviceKm - from };
  if (!v.serviceDue || v.serviceDue <= last.date!) return null;
  const all = daysApart(last.date!, v.serviceDue);
  return { part: daysApart(last.date!, today) / all, by: 'days', gone: daysApart(last.date!, today), all };
}

/** The kilometres driven for work each financial year, July to June, the first to this one with none left out. */
export function kmByYear(trips: readonly { date: string | null; km: number | null }[], today: string): { id: string; n: number; trips: number; part: boolean }[] {
  const starts = (iso: string) => Number(iso.slice(0, 4)) - (iso.slice(5, 7) < '07' ? 1 : 0);
  const known = trips.filter((t): t is { date: string; km: number } => !!t.date && t.km !== null);
  if (!known.length) return [];
  const first = Math.min(...known.map((t) => starts(t.date)));
  const last = Math.max(starts(today), ...known.map((t) => starts(t.date)));
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const mine = known.filter((t) => starts(t.date) === first + i);
    return { id: `${first + i}-${String(first + i + 1).slice(2)}`, n: Math.round(mine.reduce((n, t) => n + t.km, 0) * 10) / 10, trips: mine.length, part: first + i === starts(today) };
  });
}
/** The financial year a day is in, as those are named. */
export const taxYear = (iso: string): string => kmByYear([{ date: iso, km: 0 }], iso)[0].id;

/** What the kilometres were for, the furthest first. */
export function kmByReason(trips: readonly { reason: string; km: number | null }[]): { reason: string; km: number; trips: number }[] {
  const by = new Map<string, { reason: string; km: number; trips: number }>();
  for (const t of trips) {
    if (!t.reason || !t.km) continue;
    const at = by.get(t.reason.toLowerCase()) ?? { reason: t.reason, km: 0, trips: 0 };
    by.set(t.reason.toLowerCase(), { ...at, km: Math.round((at.km + t.km) * 10) / 10, trips: at.trips + 1 });
  }
  return [...by.values()].sort((a, b) => b.km - a.km);
}

// ── Business ──

/** How long a page took to answer, in thousandths of a second, read from how a check writes it: "320 ms", "2.1 s". */
export function answeredIn(words: string): number | null {
  const m = /^\s*([\d.,]+)\s*(ms|milliseconds?|s|secs?|seconds?)\b/i.exec(words);
  const n = m ? Number(m[1].replace(/,/g, '')) : NaN;
  return Number.isFinite(n) ? Math.round(/^m/i.test(m![2]) ? n : n * 1000) : null;
}
interface SiteCheck {
  date: string | null;
  status: string;
  response: string;
  note: string;
}
/** A website's last checks as days on a row, the oldest first. */
export function siteChecks(checks: readonly SiteCheck[], today: string, most = 14): DayChecked[] {
  return checks
    .filter((c): c is SiteCheck & { date: string } => !!c.date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-most)
    .map((c) => ({ iso: c.date, is: /^down$/i.test(c.status) ? 'bad' : /^slow$/i.test(c.status) ? 'warn' : /^up$/i.test(c.status) ? 'yes' : 'none', say: `${c.date === today ? 'Today' : dayWords(c.date, today)}: ${[c.status || 'not known', c.response && `answered in ${c.response}`, c.note].filter(Boolean).join(', ')}` }));
}

/** How many came in each of the last weeks, the oldest first; the week it is now is not all in yet. */
export function cameIn(days: readonly (string | null)[], today: string, weeks = 10): { id: string; n: number; part: boolean }[] {
  const now = weekOf(today)[0];
  return Array.from({ length: weeks }, (_, i) => {
    const id = addDays(now, (i - weeks + 1) * 7);
    return { id, n: days.filter((d) => d && d >= id && d < addDays(id, 7)).length, part: id === now };
  });
}

// ── Lists ──

interface Listed {
  state: 'open' | 'doing' | 'done' | 'dropped';
  rating: number | null;
  where: string;
  for: string;
  price: number | null;
}
export interface ListCut {
  by: 'rating' | 'where' | 'for';
  rows: { id: string; n: number; cost: number }[];
}
/** What to draw of a list beside how much of it is done: what its things were given, five to one; else where what is
 *  left is to be had, or whom it is for, the most first. Nothing when that would say nothing: every line the same. */
export function listCut(items: readonly Listed[]): ListCut | null {
  const rated = items.filter((i) => i.rating);
  if (rated.length > 2 && new Set(rated.map((i) => i.rating)).size > 1) return { by: 'rating', rows: [5, 4, 3, 2, 1].map((r) => ({ id: String(r), n: rated.filter((i) => i.rating === r).length, cost: 0 })) };
  const left = items.filter((i) => i.state === 'open' || i.state === 'doing');
  for (const by of ['where', 'for'] as const) {
    const rows = new Map<string, { id: string; n: number; cost: number }>();
    for (const i of left) {
      const name = i[by].trim();
      const at = rows.get(name.toLowerCase()) ?? { id: name, n: 0, cost: 0 };
      rows.set(name.toLowerCase(), { ...at, n: at.n + 1, cost: cents(at.cost + (i.price ?? 0)) });
    }
    const all = [...rows.values()].sort((a, b) => Number(!a.id) - Number(!b.id) || b.cost - a.cost || b.n - a.n || a.id.localeCompare(b.id));
    if (all.filter((r) => r.id).length > 1 && all.some((r) => r.n !== all[0].n || r.cost !== all[0].cost)) return { by, rows: all };
  }
  return null;
}

// ── Publications ──

/** Kinds that are looked up or solved, not read through: their words aren't counted as reading. */
const LOOKED_UP = ['weather', 'sports', 'crossword', 'sudoku', 'wordsearch', 'dailyword'];
export const wordsToRead = (pieces: readonly { kind: string; words: number }[]): number => pieces.reduce((n, p) => n + (LOOKED_UP.includes(p.kind) ? 0 : p.words), 0);

/** How many minutes that takes, at about 220 words a minute. */
export const minutesToRead = (words: number): number => (words > 0 ? Math.max(1, Math.round(words / 220)) : 0);

/** The words that went out each month, this one last, from the first there were (at most a year of them). A month with
 *  nothing in it still stands there; nothing at all is no months. */
export function wordsByMonth(out: readonly { date: string | null; words: number }[], today: string, most = 12): { id: string; words: number; editions: number; part: boolean }[] {
  const read = out.filter((e) => e.date && e.words > 0 && e.date <= today);
  const months: string[] = [];
  for (let day = `${today.slice(0, 7)}-01`; months.length < most; day = addToDay(day, { months: -1 })) months.unshift(day.slice(0, 7));
  const from = months.findIndex((m) => read.some((e) => e.date!.startsWith(m)));
  if (from < 0) return [];
  return months.slice(from).map((id) => {
    const of = read.filter((e) => e.date!.startsWith(id));
    return { id, words: of.reduce((n, e) => n + e.words, 0), editions: of.length, part: today.startsWith(id) };
  });
}

// ── Days on a line ──

/** The days a line runs over to hold these: from a little before the first, for a little longer than to the last. */
export function lineOver(of: readonly string[]): { lo: string; long: number } {
  const days = [...of].sort();
  const span = Math.max(14, daysApart(days[0], days[days.length - 1]));
  return { lo: addDays(days[0], -Math.ceil(span * 0.02)), long: span * 1.06 };
}
/** Four rows of names, two above a line of days and two below, each name starting a little before its own day. */
const ROWS = 4;
/** How many of these days, given with those to keep first, can all be named on one line that wide with no name over
 *  another. The desk's line of dates (kit/figures.tsx) places them the same way. */
export function nameable(of: readonly { iso: string; wide: number }[], today: string, width: number, start?: string | null): number {
  const clear = (some: readonly { iso: string; wide: number }[]): boolean => {
    const { lo, long } = lineOver([...some.map((d) => d.iso), today, ...(start ? [start] : [])]);
    const ends = Array<number>(ROWS).fill(-Infinity);
    return [...some].sort((a, b) => a.iso.localeCompare(b.iso)).every(({ iso, wide }) => {
      const at = (daysApart(lo, iso) / long) * width;
      const left = Math.max(0, Math.min(width - wide, at - 8));
      const row = ends.findIndex((end) => left > end + 10);
      if (row >= 0) ends[row] = left + wide;
      return row >= 0;
    });
  };
  let n = of.length;
  while (n > 2 && !clear(of.slice(0, n))) n--;
  return n;
}
