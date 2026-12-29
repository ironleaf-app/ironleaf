// The desk as a project left it: which of its pages were open, where each was and how far down it was being read, so
// coming back is one press. Kept by itself, on this PC, for each project. Pure.

import { cleanSheet, followed, type KeptSheet } from './put-down';
import { isPrivatePath } from './private';

export interface ProjectDesk {
  /** When its last page was put away, or last seen. */
  at: string;
  front: string;
  sheets: KeptSheet[];
}
/** By the project's note. */
export type Desks = Record<string, ProjectDesk>;

/** A page of it, and when it was last on the desk (ms). */
export interface Lain extends KeptSheet { seen: number }

/** Pages put away within this of the last one were put away together: closing up isn't choosing among them. */
export const TOGETHER = 5 * 60_000;
const MOST = 300;
const MOST_SHEETS = 40;

/** What is open now, taken into what was: each page by its sheet, so one turned to another page of the project counts once. */
export function lainNow(was: readonly Lain[], open: readonly KeptSheet[], now: number): Lain[] {
  if (!open.length) return [...was];
  const by = new Map(open.map((s) => [s.id, s]));
  const out = was.filter((l) => by.has(l.id) || now - l.seen <= TOGETHER).map((l) => (by.has(l.id) ? { ...by.get(l.id)!, seen: now } : l));
  open.forEach((s, i) => {
    if (out.some((l) => l.id === s.id)) return;
    const before = i ? out.findIndex((l) => l.id === open[i - 1].id) : -1;
    out.splice(before + 1, 0, { ...s, seen: now });
  });
  return out;
}

const pageKey = (s: Pick<KeptSheet, 'type' | 'path' | 'section'>) => `${s.type}\n${s.path ?? ''}\n${s.section ?? ''}`;

/** The desk those pages make; null when there is only the project's own page, which is no desk to come back to. */
export function deskFrom(lain: readonly Lain[], project: string, front: string): ProjectDesk | null {
  if (!lain.length) return null;
  const last = Math.max(...lain.map((l) => l.seen));
  const seen = new Set<string>();
  const sheets = lain
    .filter((l) => last - l.seen <= TOGETHER)
    .filter((l) => !seen.has(pageKey(l)) && !!seen.add(pageKey(l)))
    .slice(0, MOST_SHEETS)
    .map(({ seen: _, ...s }) => s);
  return sheets.some((s) => s.path !== project) ? { at: new Date(last).toISOString(), front, sheets } : null;
}

/** What of a desk isn't open now, and is still there to open. */
export const awayFrom = (desk: ProjectDesk, open: readonly Pick<KeptSheet, 'type' | 'path' | 'section'>[], there: (s: KeptSheet) => boolean): KeptSheet[] => {
  const on = new Set(open.map(pageKey));
  return desk.sheets.filter((s) => !on.has(pageKey(s)) && there(s));
};

export function cleanDesks(v: unknown): Desks {
  const raw = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const all: [string, ProjectDesk][] = [];
  for (const [project, d] of Object.entries(raw)) {
    const r = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
    if (!project || project.length > 1000 || isPrivatePath(project) || typeof r.at !== 'string' || !Number.isFinite(Date.parse(r.at)) || !Array.isArray(r.sheets)) continue;
    const ids = new Set<string>();
    const sheets = r.sheets.slice(0, MOST_SHEETS).map(cleanSheet).filter((s): s is KeptSheet => !!s && !ids.has(s.id) && !!ids.add(s.id));
    if (sheets.length) all.push([project, { at: r.at, front: typeof r.front === 'string' ? r.front.slice(0, 60) : '', sheets }]);
  }
  return Object.fromEntries(all.toSorted((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, MOST));
}

/** A note, or a folder of them, at its new place. */
export const movedDesks = (all: Desks, from: string, to: string): Desks =>
  Object.fromEntries(Object.entries(all).map(([p, d]) => [followed(p, from, to), { ...d, sheets: d.sheets.map((s) => (s.path ? { ...s, path: followed(s.path, from, to) } : s)) }]));
