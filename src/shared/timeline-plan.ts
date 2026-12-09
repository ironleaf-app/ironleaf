// The Projects › Timeline planner (3.1, 9 Dec 2026): the pure parts of a real portfolio planner — every project's bar
// from its start to its due date (a missing start leads in from its first key date, shown faded), its share done, its
// key dates spread so none sit on another, a scale for week, month, quarter or year, groups by area, status or owner,
// clashes as pairs, and what dragging a bar or its ends writes back to the project file. Built on the timeline's own
// days and marks (src/shared/timeline.ts); tested in tests/timeline-plan.test.mjs.

import { dayFrom, groupRows, isoDay, packMarks, writeDayLike, ymd, type Mark, type Problems, type TimelineProject } from './timeline';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ── Zoom and scale ──────────────────────────────────────────────────────────────────────────────────────────────────

export type PlanZoom = 'week' | 'month' | 'quarter' | 'year';
export const PLAN_ZOOMS: PlanZoom[] = ['week', 'month', 'quarter', 'year'];
export const PLAN_ZOOM_WORDS: Record<PlanZoom, string> = { week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };
/** Pixels a day takes: a week ≈ 210 px, a month ≈ 210 px, a quarter ≈ 240 px, a year ≈ 365 px. */
export const PLAN_PPD: Record<PlanZoom, number> = { week: 30, month: 7, quarter: 2.6, year: 1 };

const mondayOf = (day: number) => day - ((ymd(day).weekday + 6) % 7);
const monthStart = (day: number) => {
  const { y, m } = ymd(day);
  return dayFrom(y, m, 1);
};
const quarterStart = (day: number) => {
  const { y, m } = ymd(day);
  return dayFrom(y, m - (m % 3), 1);
};
const yearStart = (day: number) => dayFrom(ymd(day).y, 0, 1);
const addMonths = (day: number, n: number) => {
  const { y, m } = ymd(day);
  return dayFrom(y, m + n, 1);
};
/** The first day of the zoom's step that holds `day`. */
export function stepStart(day: number, zoom: PlanZoom): number {
  return zoom === 'week' ? mondayOf(day) : zoom === 'month' ? monthStart(day) : zoom === 'quarter' ? quarterStart(day) : yearStart(day);
}

/** The last day of the zoom's step that holds `day`. */
export function stepEnd(day: number, zoom: PlanZoom): number {
  if (zoom === 'week') return mondayOf(day) + 6;
  if (zoom === 'month') return addMonths(monthStart(day), 1) - 1;
  if (zoom === 'quarter') return addMonths(quarterStart(day), 3) - 1;
  return dayFrom(ymd(day).y + 1, 0, 1) - 1;
}

/** Pixels a day takes: the zoom's own, stretched when the whole plan is narrower than the room (no empty right side). */
export const fitPpd = (zoom: PlanZoom, days: number, room: number) => Math.max(PLAN_PPD[zoom], room / Math.max(1, days));

/**
 * The days the planner spans: every bar and mark and today, padded a step either side, starting on a step, and never
 * narrower than `minDays` (the room the window has), so the scale always fills the card — no empty right-hand side.
 */
export function planRange(days: number[], today: number, zoom: PlanZoom, minDays = 0): { from: number; to: number } {
  let lo = today - 30, hi = today + 90;
  for (const d of days) {
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  const pad = zoom === 'week' ? 14 : zoom === 'month' ? 31 : zoom === 'quarter' ? 46 : 30;
  const from = stepStart(lo - pad, zoom);
  // Ends where its last step ends, so the scale closes on a whole week, month, quarter or year.
  let to = stepEnd(hi + pad, zoom);
  if (to - from + 1 < minDays) to = from + Math.ceil(minDays) - 1;
  return { from, to };
}

export interface PlanTick {
  day: number;
  label: string;
}

/** The scale's two lines: weeks under months, months under years, months under quarters, quarters under years. */
export function planTicks(from: number, to: number, zoom: PlanZoom): { major: PlanTick[]; minor: PlanTick[] } {
  const minor: PlanTick[] = [];
  const major: PlanTick[] = [];
  if (zoom === 'week') {
    for (let d = mondayOf(from); d <= to; d += 7) if (d >= from) minor.push({ day: d, label: `${ymd(d).d} ${MONTHS[ymd(d).m]}` });
    for (let d = monthStart(from); d <= to; d = addMonths(d, 1)) major.push({ day: Math.max(d, from), label: `${MONTH_NAMES[ymd(d).m]} ${ymd(d).y}` });
    return { major, minor };
  }
  if (zoom === 'quarter') {
    // Months under their quarters ("Q4 2026").
    for (let d = monthStart(from); d <= to; d = addMonths(d, 1)) if (d >= from) minor.push({ day: d, label: MONTHS[ymd(d).m] });
    for (let d = quarterStart(from); d <= to; d = addMonths(d, 3)) major.push({ day: Math.max(d, from), label: `Q${Math.floor(ymd(d).m / 3) + 1} ${ymd(d).y}` });
    return { major, minor };
  }
  if (zoom === 'month') for (let d = monthStart(from); d <= to; d = addMonths(d, 1)) d >= from && minor.push({ day: d, label: MONTHS[ymd(d).m] });
  else for (let d = quarterStart(from); d <= to; d = addMonths(d, 3)) d >= from && minor.push({ day: d, label: `Q${Math.floor(ymd(d).m / 3) + 1}` });
  for (let y = ymd(from).y; dayFrom(y, 0, 1) <= to; y++) major.push({ day: Math.max(dayFrom(y, 0, 1), from), label: String(y) });
  return { major, minor };
}

/** The day a zoom change keeps in place: the one in the middle of what shows. */
export const centreDay = (scrollLeft: number, viewWidth: number, from: number, ppd: number) => from + (scrollLeft + viewWidth / 2) / ppd;
/** Where to scroll so `day` sits at `at` (0–1) across the view. */
export const scrollFor = (day: number, at: number, viewWidth: number, from: number, ppd: number) => Math.max(0, (day - from) * ppd - viewWidth * at);

// ── One row per project ─────────────────────────────────────────────────────────────────────────────────────────────

const stem = (path: string) => (path.split('/').pop() ?? path).replace(/\.md$/i, '');
const dirOf = (path: string) => path.split('/').slice(0, -1).join('/');

/**
 * A project's status reports ("X — Status 19 Nov 2026", marked as projects with the same name in the same folder) fold
 * into the project itself: one row, their dates added to its own, so the planner never shows look-alike rows twice.
 * The project's own file is the one named after it (else the one with a start, due date or owner).
 */
export function foldTwins(rows: TimelineProject[]): TimelineProject[] {
  const groups = new Map<string, TimelineProject[]>();
  for (const r of rows) {
    const k = `${dirOf(r.path)}\u0000${r.name.trim().toLowerCase()}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  const out: TimelineProject[] = [];
  for (const list of groups.values()) {
    if (list.length === 1) {
      out.push(list[0]);
      continue;
    }
    const score = (r: TimelineProject) => (stem(r.path).toLowerCase() === r.name.trim().toLowerCase() ? 8 : 0) + (r.due !== undefined ? 4 : 0) + (r.start !== undefined ? 2 : 0) + (r.owner ? 1 : 0);
    const [main, ...rest] = [...list].sort((a, b) => score(b) - score(a) || a.path.localeCompare(b.path));
    const seen = new Set(main.marks.map((m) => `${m.kind}|${m.day}|${m.words.toLowerCase()}`));
    const marks = [...main.marks];
    const names = { ...main.names };
    const people = [...main.people];
    for (const r of rest) {
      for (const m of r.marks) {
        // A report's start and due are its project's: only its key dates and steps join, never moved from here.
        if (m.kind === 'start' || m.kind === 'due') continue;
        const k = `${m.kind}|${m.day}|${m.words.toLowerCase()}`;
        if (seen.has(k)) continue;
        seen.add(k);
        marks.push({ ...m, movable: false });
      }
      for (const p of r.people) if (!people.includes(p)) (people.push(p), (names[p] = r.names[p]));
    }
    out.push({ ...main, marks: marks.sort((a, b) => a.day - b.day), people, names, unread: list.reduce((n, r) => n + r.unread, 0) });
  }
  return out;
}

export interface PlanBar {
  d1: number;
  d2: number;
  /** The start isn't written: the bar leads in from its first dated line (faded), or two weeks before its due. */
  lead: boolean;
  /** No due date written: the bar runs to its last dated line, faded at its end. */
  open: boolean;
  /** Days past its due date to today, when it is late and not done. */
  overrun: number;
}

const planned = (p: TimelineProject) => p.marks.filter((m) => m.kind === 'date' || m.kind === 'next').map((m) => m.day);
const anyDated = (p: TimelineProject) => p.marks.filter((m) => m.kind !== 'start' && m.kind !== 'due').map((m) => m.day);

/** A project's bar: start to due; a missing start leads in from its first key date (or any dated line, or two weeks). */
export function planBar(p: TimelineProject, today: number): PlanBar | undefined {
  const overrun = (due: number) => (!p.done && due < today ? today - due : 0);
  if (p.start !== undefined && p.due !== undefined) {
    const d1 = Math.min(p.start, p.due), d2 = Math.max(p.start, p.due);
    return { d1, d2, lead: false, open: false, overrun: overrun(d2) };
  }
  if (p.due !== undefined) {
    const before = planned(p).filter((d) => d < p.due!);
    const any = anyDated(p).filter((d) => d < p.due!);
    const d1 = before.length ? Math.min(...before) : any.length ? Math.min(...any) : p.due - 14;
    return { d1, d2: p.due, lead: true, open: false, overrun: overrun(p.due) };
  }
  if (p.start !== undefined) {
    const after = planned(p).filter((d) => d > p.start!);
    return { d1: p.start, d2: after.length ? Math.max(...after) : p.start + 14, lead: false, open: true, overrun: 0 };
  }
  // Neither written: two or more key dates or steps still make a span — faded at both ends, to be given real dates.
  const days = planned(p);
  if (days.length >= 2 && Math.max(...days) > Math.min(...days)) return { d1: Math.min(...days), d2: Math.max(...days), lead: true, open: true, overrun: 0 };
  return undefined;
}

/** How far along it is: the project's own figure, else its ticked next steps, and a finished project is all done. */
export function doneShare(progress: number | undefined, steps: { done?: boolean }[], finished: boolean): number | undefined {
  if (finished) return 100;
  if (typeof progress === 'number' && Number.isFinite(progress)) return Math.max(0, Math.min(100, Math.round(progress)));
  if (!steps.length) return undefined;
  return Math.round((steps.filter((s) => s.done).length / steps.length) * 100);
}

// ── Key dates as diamonds ───────────────────────────────────────────────────────────────────────────────────────────

export interface Diamond {
  /** The mark drawn (the first of any folded into it). */
  mark: Mark;
  x: number;
  /** -1 above the bar's line, 0 on it, 1 below. */
  lane: -1 | 0 | 1;
  /** Marks too close to fit any lane, shown in this one's label ("+2"). */
  more: Mark[];
}

/** Key dates and open steps spread so none sits within `gap` px of another: on the line, then above, then below;
 *  when all three are full there, a date joins the nearest drawn one ("+1"), never lost. `lanes` 1 keeps every
 *  diamond on the line (a coarse zoom: a busy project folds into a few "+n" instead of a stack of three rows). */
export function spreadDiamonds(marks: Mark[], x: (day: number) => number, gap = 16, lanes: 1 | 2 | 3 = 3): Diamond[] {
  const shown = marks.filter((m) => m.kind === 'date' || (m.kind === 'next' && !m.done));
  const byId = new Map(shown.map((m) => [m.id, m]));
  const packed = packMarks(shown.map((m) => ({ id: m.id, x: x(m.day) })), gap, lanes);
  const LANE: (-1 | 0 | 1)[] = [0, -1, 1];
  return packed.shown.map((id) => ({
    mark: byId.get(id)!,
    x: x(byId.get(id)!.day),
    lane: LANE[packed.lane.get(id) ?? 0] ?? 0,
    more: (packed.folded.get(id) ?? []).map((f) => byId.get(f)!).filter(Boolean),
  }));
}

/** How the diamonds pack at each zoom (polish 2, 9 Dec 2026): a year is too coarse for three rows of them. */
export const DIAMOND_PACK: Record<PlanZoom, { gap: number; lanes: 1 | 2 | 3 }> = {
  week: { gap: 16, lanes: 3 },
  month: { gap: 16, lanes: 3 },
  quarter: { gap: 20, lanes: 2 },
  year: { gap: 34, lanes: 1 },
};

// ── Groups ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export type PlanGroupBy = 'none' | 'area' | 'status' | 'owner';
export const PLAN_GROUP_WORDS: Record<PlanGroupBy, string> = { none: 'No groups', area: 'Area', status: 'Status', owner: 'Owner' };

/** A project's area: the top folder it lives in, without its sort number ("01 Work" → "Work"). */
export function areaOf(path: string): string {
  const parts = path.split('/');
  if (parts.length < 2) return 'Vault';
  return parts[0].replace(/^\d+[\s._-]*/, '').trim() || parts[0];
}

export interface PlanGroup {
  key: string;
  label: string;
  rows: TimelineProject[];
}

/** Rows in groups, each in the order their bars start (a waterfall), undated ones last. */
export function planGroups(rows: TimelineProject[], by: PlanGroupBy, today: number): PlanGroup[] {
  const first = (p: TimelineProject) => planBar(p, today)?.d1 ?? p.marks.find((m) => m.kind === 'date' || m.kind === 'next')?.day ?? Infinity;
  const order = (list: TimelineProject[]) => [...list].sort((a, b) => Number(a.done) - Number(b.done) || first(a) - first(b) || a.name.localeCompare(b.name));
  if (by === 'none') return [{ key: 'all', label: 'All projects', rows: order(rows) }];
  if (by === 'area') {
    const m = new Map<string, TimelineProject[]>();
    for (const r of rows) (m.get(areaOf(r.path)) ?? m.set(areaOf(r.path), []).get(areaOf(r.path))!).push(r);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([label, list]) => ({ key: `area:${label.toLowerCase()}`, label, rows: order(list) }));
  }
  return groupRows(rows, by, 'name', today).map((g) => ({ key: `${by}:${g.key}`, label: g.label, rows: order(g.rows) }));
}

// ── Clashes ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ClashPair {
  day: number;
  a: string;
  b: string;
  words: string;
  marks: [string, string];
}

const pathOfMark = (id: string) => id.slice(0, id.lastIndexOf('#'));

/** Every clash once, as the two projects it joins on its day. */
export function clashPairs(problems: Problems): ClashPair[] {
  return problems.list
    .filter((x) => x.problem.kind === 'clash' && x.problem.with)
    .map((x) => ({ day: x.mark.day, a: x.mark.path, b: pathOfMark(x.problem.with!), words: x.problem.words, marks: [x.mark.id, x.problem.with!] as [string, string] }));
}

/** The clashes lane: one stop per day, with how many clashes fall on it and the projects in them. */
export function clashStops(pairs: ClashPair[]): { day: number; count: number; paths: string[] }[] {
  const m = new Map<number, { count: number; paths: Set<string> }>();
  for (const p of pairs) {
    const s = m.get(p.day) ?? m.set(p.day, { count: 0, paths: new Set() }).get(p.day)!;
    s.count++;
    s.paths.add(p.a);
    s.paths.add(p.b);
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([day, s]) => ({ day, count: s.count, paths: [...s.paths] }));
}

// ── Dragging ────────────────────────────────────────────────────────────────────────────────────────────────────────

export type DragPart = 'move' | 'start' | 'end';

/** Where a bar goes as it is dragged `delta` days by its body or an end; an end never passes the other. */
export function dragBar(bar: { d1: number; d2: number }, part: DragPart, delta: number): { d1: number; d2: number } {
  if (part === 'move') return { d1: bar.d1 + delta, d2: bar.d2 + delta };
  if (part === 'start') return { d1: Math.min(bar.d1 + delta, bar.d2), d2: bar.d2 };
  return { d1: bar.d1, d2: Math.max(bar.d2 + delta, bar.d1) };
}

export type DateEdit = { kind: 'set'; field: 'started' | 'due'; value: string };

/**
 * What a drag writes to the project file: moving the body shifts what is written (a led-in bar moves its due date
 * only; one with neither written gets both); an end writes that end. Dates are written the way the old ones were.
 */
export function dragEdits(p: TimelineProject, bar: PlanBar, next: { d1: number; d2: number }, part: DragPart): DateEdit[] {
  const written = (kind: 'start' | 'due') => p.marks.find((m) => m.kind === kind)?.written ?? '';
  const set = (field: 'started' | 'due', day: number): DateEdit => ({ kind: 'set', field, value: field === 'started' ? writeDayLike(day, written('start')) : writeDayLike(day, written('due')) });
  const out: DateEdit[] = [];
  const startMoved = next.d1 !== bar.d1, endMoved = next.d2 !== bar.d2;
  if (part === 'start') return startMoved ? [set('started', next.d1)] : [];
  if (part === 'end') return endMoved ? [set('due', next.d2)] : [];
  if (!startMoved && !endMoved) return [];
  if (p.start !== undefined || (p.start === undefined && p.due === undefined)) out.push(set('started', next.d1));
  if (p.due !== undefined || (p.start === undefined && p.due === undefined)) out.push(set('due', next.d2));
  return out;
}

/** "3 Feb – 8 Mar 2027" for a drag's live label and its toast. */
export function rangeWords(d1: number, d2: number, today: number): string {
  const a = ymd(d1), b = ymd(d2), t = ymd(today);
  const yr = (y: number) => (y !== t.y ? ` ${y}` : '');
  if (d1 === d2) return `${a.d} ${MONTHS[a.m]}${yr(a.y)}`;
  if (a.y === b.y) return `${a.d} ${MONTHS[a.m]} – ${b.d} ${MONTHS[b.m]}${yr(b.y)}`;
  return `${a.d} ${MONTHS[a.m]} ${a.y} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
}

export { isoDay };
