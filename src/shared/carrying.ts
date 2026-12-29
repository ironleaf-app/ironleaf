// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is carrying too much: everybody's next four weeks across every project, against the pace they really finish things at.
// The pace is what was ticked off lately and nothing else: with too little to go on it is not guessed at. What one week has
// no room for goes on to the next, as it does in life. Pure; tests/carrying.test.mjs.

import { addDays, daysApart, weekOf } from './hub';

export interface Held {
  key: string;
  /** '' is the person themselves. */
  who: string;
  due: string | null;
  project: string | null;
  /** It happens at its time, or is theirs alone to do: it can't be handed on. */
  fixed?: boolean;
}
export interface Did {
  who: string;
  day: string;
  project?: string | null;
}
export interface CarryWeek {
  /** Its Monday. */
  week: string;
  /** Due in it; the first also has what is late. */
  n: number;
  /** What they usually finish in it, or in what is left of this one. */
  can: number;
  /** Come on from the week before. */
  on: number;
  /** What it has no room for. */
  over: number;
}
export interface Carrier {
  who: string;
  /** Finished in a usual week; null: too few to say. */
  pace: number | null;
  weeks: CarryWeek[];
  /** Due in these weeks, of which late. */
  due: number;
  late: number;
  /** With no day, or a later one. */
  other: number;
  is: 'over' | 'room' | 'even' | 'unknown';
  /** How many won't fit, or how many more would. */
  by: number;
  /** The last day of the week it is heaviest in. */
  until: string | null;
}
export interface Handing {
  key: string;
  from: string;
  to: string;
  project: string;
}

const BACK = 56;
const LEAST = 4;

/** What somebody finishes in a usual week, by the last eight. One day of ticking off a year's worth doesn't count for a year. */
export function paceOf(days: readonly string[], today: string): number | null {
  const lately = days.filter((d) => d <= today && daysApart(d, today) < BACK).toSorted();
  if (lately.length < LEAST) return null;
  const chunks = Math.max(2, Math.ceil((daysApart(lately[0], today) + 1) / 7));
  const per = Array.from({ length: chunks }, () => 0);
  for (const d of lately) per[Math.floor(daysApart(d, today) / 7)] += 1;
  const some = per.filter((n) => n > 0).toSorted((a, b) => a - b);
  if (some.length < 2) return null;
  const most = Math.max(3, some[Math.floor((some.length - 1) / 2)] * 3);
  return per.reduce((sum, n) => sum + Math.min(n, most), 0) / chunks;
}

export function carrying(held: readonly Held[], did: readonly Did[], today: string, weeks = 4): Carrier[] {
  const by = new Map<string, { who: string; held: Held[]; did: string[] }>();
  const at = (who: string) => {
    const id = who.toLowerCase();
    const had = by.get(id);
    // Written two ways, the one with its capitals is shown.
    if (had) had.who = [had.who, who].sort()[0];
    else by.set(id, { who, held: [], did: [] });
    return by.get(id)!;
  };
  for (const h of held) at(h.who).held.push(h);
  for (const d of did) at(d.who).did.push(d.day);
  const monday = weekOf(today)[0];
  const end = addDays(monday, 7 * weeks);
  // Working days left in this week, today among them.
  const left = Math.max(0, 5 - daysApart(monday, today)) / 5;
  return [...by.values()].filter((p) => p.held.length).map((p): Carrier => {
    const pace = paceOf(p.did, today);
    const soon = p.held.filter((h) => h.due && h.due < end);
    let on = 0;
    const rows = Array.from({ length: weeks }, (_, i): CarryWeek => {
      const week = addDays(monday, 7 * i);
      const n = soon.filter((h) => (i === 0 ? h.due! < addDays(week, 7) : h.due! >= week && h.due! < addDays(week, 7))).length;
      const can = (pace ?? 0) * (i === 0 ? left : 1);
      const over = Math.max(0, on + n - can);
      const row = { week, n, can, on, over };
      on = over;
      return row;
    });
    const most = Math.max(...rows.map((r) => r.over));
    // This week's own spill is made up by the next when there is room there, so it is what is still over a week on that tells.
    const lasting = Math.max(...rows.slice(1).map((r) => r.over));
    const room = Math.floor(rows.reduce((sum, r) => sum + r.can, 0) - soon.length);
    const is = pace === null ? 'unknown' : Math.round(lasting) >= 2 ? 'over' : most < 1 && room >= 2 ? 'room' : 'even';
    return {
      who: p.who, pace, weeks: rows, due: soon.length, late: soon.filter((h) => h.due! < today).length, other: p.held.length - soon.length,
      is, by: is === 'over' ? Math.round(lasting) : is === 'room' ? room : 0, until: is === 'over' ? addDays(rows.slice(1).find((r) => r.over === lasting)!.week, 6) : null,
    };
  }).sort((a, b) => RANK[a.is] - RANK[b.is] || (a.is === 'room' ? b.by - a.by : 0) || b.due - a.due || a.who.localeCompare(b.who, 'en-AU'));
}
const RANK = { over: 0, even: 1, room: 2, unknown: 3 } as const;

/** What could go from somebody with too much to somebody with room, who is on the same project: the furthest off first, as
 *  the least begun. Nobody is given more than half the room they have. */
export function handings(of: readonly Carrier[], held: readonly Held[], did: readonly Did[], most = 3): Handing[] {
  const on = new Map<string, Set<string>>();
  for (const x of [...held, ...did]) if (x.project) (on.get(x.project) ?? on.set(x.project, new Set()).get(x.project)!).add(x.who.toLowerCase());
  const room = new Map(of.filter((c) => c.is === 'room').map((c) => [c.who.toLowerCase(), { who: c.who, left: Math.max(1, Math.floor(c.by / 2)) }]));
  const out: Handing[] = [];
  for (const c of of) {
    if (c.is !== 'over') continue;
    const theirs = held.filter((h) => h.who.toLowerCase() === c.who.toLowerCase() && h.project && h.due && !h.fixed)
      .toSorted((a, b) => Number(a.due! < c.weeks[0].week) - Number(b.due! < c.weeks[0].week) || b.due!.localeCompare(a.due!) || a.key.localeCompare(b.key));
    let n = 0;
    for (const h of theirs) {
      if (n >= Math.min(most, c.by) || h.due! >= addDays(c.weeks.at(-1)!.week, 7)) continue;
      const to = [...(on.get(h.project!) ?? [])].map((id) => room.get(id)).filter((r) => r && r.left > 0).toSorted((a, b) => b!.left - a!.left || a!.who.localeCompare(b!.who, 'en-AU'))[0];
      if (!to) continue;
      to.left -= 1;
      n += 1;
      out.push({ key: h.key, from: c.who, to: to.who, project: h.project! });
    }
  }
  return out;
}
