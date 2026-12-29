// The same bill, dearer each time: the figures a bill's own note keeps, and what dated notes, letters and records say the
// same named thing costs. Something bought in a different amount each time is not a bill that rose. Pure.

import { dayInTitle } from '../../again/runs';
import { priceHistory, readCycle, readMoney } from '../../finance';
import { addDays, daysApart, isIsoDay } from '../../hub';
import type { All, From, SeenNote } from '../types';
import { costsOf, inAYear, perWords } from './said';

export interface Point {
  day: string;
  v: number;
  from: From;
}
export interface Rise {
  key: string;
  name: string;
  /** Who to write to; '' when the notes don't say. */
  who: string;
  /** " a month", or '' when it isn't said. */
  each: string;
  /** How many times it comes in a year; 0 when it isn't said. */
  times: number;
  /** Each new price, the oldest first: three or more, every one above the last. */
  points: Point[];
  /** What it comes to a year from today, if it keeps on as it has; null while that is too soon to say. */
  next: number | null;
}

/** What comes again and again at a price somebody sets. */
const BILL = /\b(?:rent|rates|insurance|premium|cover|subscription|plan|membership|fees?|licen[cs]e|hire|lease|registration|rego|internet|broadband|phone|mobile|freight|hosting|storage|mooring|berth|parking|strata|levy|levies|tuition|lessons?|gym|warranty|retainer|cleaning|collection|delivery|alarm|monitoring)\b/i;
/** What costs more because more of it was used. */
const USED = /\b(?:power|electric\w*|gas|water|fuel|petrol|diesel|groceries|food|shopping|repairs?|parts|wages|overtime|materials?|heating)\b/i;
const TIMES: Record<string, [number, string]> = { Weekly: [52, ' a week'], Fortnightly: [26, ' a fortnight'], Monthly: [12, ' a month'], Quarterly: [4, ' a quarter'], 'Half-yearly': [2, ' each half year'], Yearly: [1, ' a year'] };
const bare = (v: unknown): string => String((Array.isArray(v) ? v[0] : v) ?? '').replace(/^\[\[(?:[^\]|]*\|)?|\]\]$/g, '').trim();
const OVER = /^(?:cancel|ended|stopped|closed|old|finished)/i;
/** The least and the most one rise can be, as a part of the price before it, and still be the same thing. */
const [LEAST, MOST] = [0.004, 0.4];

interface Series { name: string; who: string; each: string; times: number; own: boolean; of: Point[] }

/** The last run of rises in it, or null: three prices or more, a month or more apart, none of them down. */
function risen(s: Series): Point[] | null {
  const of = s.of.toSorted((a, b) => a.day.localeCompare(b.day) || a.from.path.localeCompare(b.from.path));
  const steps: Point[] = [];
  let same = false;
  for (const p of of) {
    const last = steps.at(-1);
    // Two prices for it on one day are two things of one name.
    if (last && last.day === p.day && last.v !== p.v) return null;
    if (last?.v === p.v) same = true;
    else steps.push(p);
  }
  if (!s.own && !same && !s.times && !BILL.test(s.name)) return null;
  if (USED.test(s.name) && (!same || !s.own)) return null;
  let i = steps.length - 1;
  while (i > 0) {
    const [was, now] = [steps[i - 1], steps[i]];
    const up = (now.v - was.v) / was.v;
    if (up < LEAST || up > MOST || daysApart(was.day, now.day) < 28) break;
    i--;
  }
  const run = steps.slice(i);
  return run.length < 3 ? null : run;
}

/** What each note says things cost, and the day it says it. */
function saidIn(n: SeenNote, today: string): { key: string; name: string; who: string; each: string; times: number; p: Point }[] {
  if (!costsOf(n, today).length) return [];
  const dated = ['day', 'letter', 'meeting'].includes(n.is) || isIsoDay(String(n.props.date ?? '').slice(0, 10)) || !!dayInTitle(n.title, n.changed);
  const from = n.is === 'letter' && !n.sent ? n.people[0] ?? '' : '';
  return costsOf(n, today).flatMap((c) => {
    const day = c.day ?? (dated ? n.day : null);
    if (!day || day > today || c.total || (c.own && !from) || c.name.split(/\s+/).length > 5) return [];
    const name = c.own ? `${from} ${c.name.toLowerCase()}` : c.name;
    // One word says little on its own: "Rent" in two projects is two rents.
    const key = `${c.own ? `${from.toLowerCase()} ` : ''}${c.key}|${c.per}${c.key.includes(' ') ? '' : `|${n.project ?? ''}`}`;
    return [{ key, name, who: from, each: perWords[c.per], times: inAYear[c.per], p: { day, v: c.v, from: { path: n.path, line: c.line, title: n.title, words: c.raw.trim(), day } } }];
  });
}

/** Everything the notes say has risen each time, the one that rose last first. */
export function rises(all: All): Rise[] {
  const by = new Map<string, Series>();
  const bills = new Set<string>();
  for (const n of all.notes) {
    if (n.props.type === 'bill') {
      if (OVER.test(bare(n.props.status))) continue;
      const got = all.kept(n, () => {
        const history = priceHistory(n.text).filter((h) => h.date && h.date <= all.today && h.amount > 0);
        const lines = n.text.split(/\r?\n/);
        const at = Math.max(0, lines.findIndex((l) => /^#{2,3}\s+price history\s*$/i.test(l)));
        return history.map((h): Point => {
          const line = lines.findIndex((l, i) => i > at && l.includes('|') && l.includes(h.date) && readMoney(l.split('|').find((c) => c.trim() && !c.includes(h.date)) ?? '') === h.amount);
          return { day: h.date, v: h.amount, from: { path: n.path, ...(line > 0 ? { line } : {}), title: n.title, day: h.date, ...(line > 0 ? { words: lines[line] } : {}) } };
        });
      });
      const [times, each] = TIMES[readCycle(n.props.cycle)] ?? [0, ''];
      by.set(`bill|${n.path}`, { name: n.title, who: bare(n.props.supplier), each, times, own: true, of: got });
      bills.add(n.title.toLowerCase());
      continue;
    }
    if (n.sent) continue;
    for (const s of all.kept(n, (x) => saidIn(x, all.today))) {
      const had = by.get(s.key) ?? { name: s.name, who: '', each: s.each, times: s.times, own: false, of: [] };
      if (s.who) had.who ||= s.who;
      had.of.push(s.p);
      by.set(s.key, had);
    }
  }
  return [...by].flatMap(([key, s]): Rise[] => {
    if (s.of.length < 3 || (!key.startsWith('bill|') && bills.has(s.name.toLowerCase()))) return [];
    const points = risen(s);
    if (!points) return [];
    const [a, z] = [points[0], points.at(-1)!];
    const days = daysApart(a.day, z.day);
    // Under a year of prices says nothing sure about a year.
    const next = days < 300 ? null : z.v * (z.v / a.v) ** (365 / days);
    return [{ key, name: s.name, who: s.who, each: s.each, times: s.times, points, next: next === null ? null : z.v < 100 ? Math.round(next * 2) / 2 : Math.round(next / 5) * 5 }];
  }).sort((a, b) => b.points.at(-1)!.day.localeCompare(a.points.at(-1)!.day) || a.key.localeCompare(b.key));
}
/** Whether its last rise is still news. */
export const isFresh = (r: Rise, today: string): boolean => r.points.at(-1)!.day >= addDays(today, -45);
