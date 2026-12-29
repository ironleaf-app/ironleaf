// What a week's delay costs: what a project's own notes say it pays by the day, the week or the month, and how far past its
// day it is or is heading. A rate nobody wrote down is never worked out, and an hourly one counts only with its hours. Pure.

import { readCycle, readMoney } from '../../finance';
import { addDays, daysApart } from '../../hub';
import { daysSaid } from '../../carry/written';
import { leadsTo } from '../../pace';
import type { All, From, SeenProject } from '../types';
import { costsOf, inAWeek, perWords, type Per } from './said';

export interface Running {
  key: string;
  name: string;
  /** "$420 a week", as it was said; "$38 an hour, 30 hours a week". */
  said: string;
  week: number;
  from: From;
  /** Somebody said to leave it out. */
  out?: true;
}
export interface Delay {
  of: Running[];
  /** Days past its day: by now, or by when its open tasks would be done. */
  days: number;
  /** Late already, or only heading there. */
  now: boolean;
  due: string;
  ends: string;
}

/** Money coming in, or paid once a time whatever happens. */
const NOT_OUT = /\b(?:income|takings|revenue|earns?|earned|sales|brings? in|makes?|profit|receive[ds]?|pays? us|paid to us|we charge|sold|sells?|per (?:head|seat|guest|person|item|unit|kilo|kg|tonne|metre|bag|cup))\b/i;
const HOURS = /(\d{1,2}(?:\.\d)?)\s*(?:hours?|hrs?|h)\s*(?:a|per|each|every|\/)\s*(week|day)\b/i;
const UNTIL = /\b(?:until|till|ended|finished|ends?)\b/i;
const CYCLES: Record<string, Per> = { Weekly: 'week', Fortnightly: 'fortnight', Monthly: 'month' };
export const leftKey = (project: string, key: string): string => `delay left\n${project}\n${key}`;

export function delayOf(all: All, p: SeenProject): Delay | null {
  if (p.over || p.resting || !p.due) return null;
  const mine = all.jobs.filter((j) => j.project === p.path && !j.done && !j.someday);
  const leads = leadsTo({ open: mine.length, finished: all.finished.filter((f) => f.project === p.path), today: all.today, since: p.started });
  const last = mine.map((j) => j.due ?? '').sort().at(-1) ?? '';
  const now = p.due < all.today;
  const ends = now ? all.today : [leads ?? '', last].sort().at(-1)!;
  const days = ends ? daysApart(p.due, ends) : 0;
  if (days < 1) return null;
  const by = new Map<string, { r: Running; day: string }>();
  const put = (r: Running, day: string) => {
    const had = by.get(r.key);
    if (!had || day > had.day || (day === had.day && r.from.path < had.r.from.path)) by.set(r.key, { r, day });
  };
  for (const n of all.notes) {
    if (n.project !== p.path) continue;
    if (n.props.type === 'bill') {
      const [v, per] = [readMoney(n.props.amount), CYCLES[readCycle(n.props.cycle)]];
      if (v && per && !/^(?:cancel|ended|stopped|closed)/i.test(String(n.props.status ?? ''))) put({ key: n.title.toLowerCase(), name: n.title, said: `$${v.toLocaleString('en-AU')}${perWords[per]}`, week: inAWeek(v, per)!, from: { path: n.path, title: n.title } }, n.changed);
      continue;
    }
    for (const c of costsOf(n, all.today)) {
      if (!c.per || c.total || c.own || c.per === 'year' || c.per === 'quarter' || NOT_OUT.test(c.says)) continue;
      // Paid until a day that has gone: it is not running any more.
      if (UNTIL.test(c.says) && daysSaid(c.says, n.day).some((d) => d.iso < all.today)) continue;
      const hours = c.per === 'hour' ? HOURS.exec(c.says) : null;
      const week = c.per === 'hour' ? (hours ? c.v * Number(hours[1]) * (hours[2].toLowerCase() === 'day' ? 5 : 1) : null) : inAWeek(c.v, c.per);
      if (!week) continue;
      const said = `${c.said}${perWords[c.per]}${hours ? `, ${hours[1]} hours a ${hours[2].toLowerCase()}` : ''}${c.per === 'day' || hours?.[2].toLowerCase() === 'day' ? ', five days a week' : ''}`;
      put({ key: c.key, name: c.name, said, week, from: { path: n.path, line: c.line, title: n.title, words: c.says, day: n.day } }, n.day);
    }
  }
  if (!by.size) return null;
  const of = [...by.values()].map(({ r }) => (all.left?.(leftKey(p.path, r.key)) ? { ...r, out: true as const } : r)).sort((a, b) => b.week - a.week || a.key.localeCompare(b.key));
  return { of, days, now, due: p.due, ends: now ? all.today : addDays(p.due, days) };
}
/** What a week costs, to the dollar. */
export const aWeek = (d: Pick<Delay, 'of'>): number => Math.round(d.of.filter((r) => !r.out).reduce((n, r) => n + r.week, 0));
