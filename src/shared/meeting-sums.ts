// What a run of meetings comes to: how long they take week by week, and how what was agreed in them is going. A note
// says when its meeting starts and seldom when it ends, so one whose end nobody said counts as an hour (day-hours.ts).
// Pure.

import { minutesTaken, type Span } from './day-hours';
import { byWeek, type WeekSum } from './pace';

/** Hours in meetings each week, to the half, oldest first, this week last. Two at once are counted once, and the weeks
 *  before the first meeting are left out. */
export function hoursByWeek(of: readonly { day: string; at: Span | null }[], today: string, weeks = 8): WeekSum[] {
  const days = new Map<string, Span[]>();
  for (const m of of) if (m.at) days.set(m.day, [...(days.get(m.day) ?? []), m.at]);
  if (!days.size) return [];
  const sums = [...days].map(([iso, spans]) => ({ iso, n: minutesTaken(spans) }));
  return byWeek(sums, today, weeks, [...days.keys()].sort()[0]).map((w) => ({ ...w, n: Math.round(w.n / 30) / 2 }));
}

/** "4", "4½", "½". */
export const halfHours = (hours: number): string => `${Math.floor(hours) || (hours % 1 ? '' : 0)}${hours % 1 ? '½' : ''}`;

/** The whole hours a week has to show: a working day at the least, and more when something is outside it. */
export function hoursShown(of: readonly Span[], least: Span = { from: 8 * 60, to: 18 * 60 }): Span {
  return {
    from: Math.floor(Math.min(least.from, ...of.map((s) => s.from)) / 60) * 60,
    to: Math.ceil(Math.max(least.to, ...of.map((s) => s.to)) / 60) * 60,
  };
}

/** What was agreed: done, still open, and open past its day. */
export function howAgreed(of: readonly { done: boolean; due?: string }[], today: string): { done: number; open: number; late: number } {
  const out = { done: 0, open: 0, late: 0 };
  for (const a of of) out[a.done ? 'done' : a.due && a.due < today ? 'late' : 'open']++;
  return out;
}

/** The meetings before and after one: those of its series, or without one those with the same name. Oldest first. */
export function inSeries<M extends { path: string; title: string; date: string; dated: boolean; series: string }>(m: M, all: readonly M[]): M[] {
  const name = (x: M) => (x.series || x.title.replace(/^\d{4}-\d{2}-\d{2}[ _-]+/, '')).toLowerCase();
  const mine = name(m);
  return all.filter((x) => x.dated && name(x) === mine).sort((a, b) => a.date.localeCompare(b.date) || a.path.localeCompare(b.path));
}

/** The last meeting before this one that anyone in it was at, its own series first. */
export function lastBefore<M extends { path: string; title: string; date: string; dated: boolean; series: string; people: string[] }>(m: M, all: readonly M[]): M | null {
  const before = (x: M) => x.dated && x.path !== m.path && x.date < m.date;
  const newest = (of: readonly M[]) => of.reduce<M | null>((last, x) => (!last || x.date > last.date ? x : last), null);
  const who = new Set(m.people.map((p) => p.toLowerCase()));
  return newest(inSeries(m, all).filter(before)) ?? newest(all.filter((x) => before(x) && x.people.some((p) => who.has(p.toLowerCase()))));
}

/** A word where it stands in a text, with some of what is either side of it, cut between words. Null: it isn't there. */
export function around(text: string, word: string, before = 50, after = 90): { before: string; hit: string; after: string } | null {
  const plain = text.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  const at = plain.toLowerCase().indexOf(word.toLowerCase());
  if (at < 0) return null;
  const end = at + word.length;
  const from = at <= before ? 0 : plain.indexOf(' ', at - before) + 1;
  const to = end + after >= plain.length ? plain.length : plain.lastIndexOf(' ', end + after);
  return { before: `${from ? '… ' : ''}${plain.slice(Math.min(from, at), at)}`, hit: plain.slice(at, end), after: `${plain.slice(end, Math.max(to, end))}${to < plain.length ? ' …' : ''}` };
}

/** Who did the talking over every recording of a meeting, the most first, each as a share of all that was said. Past
 *  `most` people the quietest are counted together. `who`: everyone a share counts. */
export function whoSpoke(shares: readonly { name: string; seconds: number }[], most = 5): { name: string; part: number; seconds: number; who: string[] }[] {
  const by = new Map<string, { name: string; seconds: number }>();
  for (const s of shares) by.set(s.name.toLowerCase(), { name: s.name, seconds: (by.get(s.name.toLowerCase())?.seconds ?? 0) + s.seconds });
  const all = [...by.values()].sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
  const total = all.reduce((n, s) => n + s.seconds, 0);
  if (!total) return [];
  const [named, rest] = all.length > most ? [all.slice(0, most - 1), all.slice(most - 1)] : [all, []];
  const others = rest.reduce((n, s) => n + s.seconds, 0);
  return [...named.map((s) => ({ ...s, who: [s.name] })), ...(rest.length ? [{ name: 'The others', seconds: others, who: rest.map((s) => s.name) }] : [])].map((s) => ({ ...s, part: s.seconds / total }));
}

/** So many of a run, with the one at `at` always among them and most of them the ones before it. */
export function runAround<T>(of: readonly T[], at: number, most = 12): T[] {
  const from = Math.max(0, Math.min(at - Math.floor(most * 0.75), of.length - most));
  return of.slice(from, from + most);
}

/** How loud a recording is along its length, in so many steps, against its loudest. */
export function loudness(data: ArrayLike<number>, steps: number): number[] {
  const step = data.length / steps;
  if (!step) return [];
  const heard = Array.from({ length: steps }, (_, i) => {
    const [from, to] = [Math.floor(i * step), Math.max(Math.floor(i * step) + 1, Math.floor((i + 1) * step))];
    let sum = 0;
    for (let j = from; j < to; j++) sum += (data[j] ?? 0) ** 2;
    return Math.sqrt(sum / (to - from));
  });
  const top = heard.reduce((a, b) => Math.max(a, b), 0);
  return top ? heard.map((v) => v / top) : heard;
}
