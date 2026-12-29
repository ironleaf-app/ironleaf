// One thread pulled: a step, and all that hangs from it. What waits on it and what waits on that, who has each, the letters
// and the money in lines that are about it, the meetings still to come, and which days would have to move if it slipped a
// week. A step with room before it stays where it is. Everything says the line it stands on. Pure.

import { addDays, daysApart } from '../hub';
import { rootsOf } from '../usual';
import { linesAbout, noteName, rareIn } from '../noticed/alike';
import { costsOf } from '../noticed/money/said';
import { briefly, quote } from '../noticed/say';
import type { All, SeenJob } from '../noticed/types';
import { dayOf, daysLong, itsOf, jobAt, onWorkday, workdaysOn, type Its } from './its';

export interface Bit { words: string; path: string; line?: number; title: string; day?: string }
export interface Hung {
  key: string;
  is: 'step' | 'date' | 'end' | 'meeting';
  words: string;
  path: string;
  line?: number;
  /** What it hangs from, by key; '' is the step pulled itself. */
  from: string;
  why: 'waits' | 'part' | 'after' | 'about';
  day: string | null;
  /** The day it would have to move to. */
  to: string | null;
  /** Somebody else's. */
  who: string;
  /** In another project. */
  project?: string;
  money: (Bit & { said: string })[];
  letters: Bit[];
}
export interface Thread {
  path: string;
  name: string;
  today: string;
  /** The step pulled first, then each thing under what it hangs from. */
  of: Hung[];
  /** Who would need telling, and why. */
  people: { name: string; why: string }[];
  /** Steps that hang on it and have room to stay where they are. */
  stay: number;
  /** The other steps things hang from, the most first. */
  others: { key: string; words: string; n: number }[];
}
const WEEK = 7;
const SUM = /(?:(?:A|AU|NZ|US)?\$|£|€)\s?\d+(?:,\d{3})*(?:\.\d{1,2})?(?:k\b)?/gu;

/** All that waits on a step, each once, nearest first, with what it hangs from. */
function under(its: Its, all: All, key: string): { job: SeenJob; from: string; why: 'waits' | 'part' }[] {
  const seen = new Set([key]);
  const out: { job: SeenJob; from: string; why: 'waits' | 'part' }[] = [];
  const go = (at: string) => {
    const of = (its.held.get(at) ?? []).flatMap((h) => { const job = jobAt(all, h.key); return job && !seen.has(h.key) ? [{ job, from: at, why: h.why }] : []; });
    for (const x of of.sort((a, b) => (dayOf(a.job) ?? '9').localeCompare(dayOf(b.job) ?? '9') || a.job.path.localeCompare(b.job.path) || a.job.line - b.job.line)) {
      if (seen.has(x.job.key)) continue;
      seen.add(x.job.key);
      out.push(x);
      go(x.job.key);
    }
  };
  go(key);
  return out;
}

/** Whether a line says a thing by its own words, in their order and near each other: "the big oven", not "big" here and
 *  "oven" there. One word alone has to be what the step is about, not what it does. */
function names(roots: readonly string[], thing: readonly string[]): boolean {
  if (!thing.length) return false;
  let at = roots.indexOf(thing[0], thing.length === 1 ? 1 : 0);
  if (at < 0) return false;
  for (const r of thing.slice(1)) { const next = roots.indexOf(r, at + 1); if (next < 0 || next > at + 2) return false; at = next; }
  return true;
}
/** What the project's notes say each step costs, and the letters about it. A letter and an amount stand by the one step they
 *  are most about. */
export function bitsOf(all: All, path: string, steps: readonly SeenJob[]): Map<string, Pick<Hung, 'money' | 'letters'>> {
  const rare = rareIn(all);
  const out = new Map(steps.map((j) => [j.key, { money: [] as Hung['money'], letters: [] as Bit[] }]));
  const roots = steps.map((j) => rootsOf(j.words));
  for (const j of steps) for (const m of [...j.raw.matchAll(SUM)].slice(0, 1)) out.get(j.key)!.money.push({ said: m[0].replace(/\s/g, ''), words: j.words, path: j.path, line: j.line, title: all.note(j.path)?.title ?? '' });
  const has = new Set(steps.map((j) => j.who.toLowerCase()).filter(Boolean));
  const costs = new Map<string, { at: SeenJob; of: Hung['money'][number] }>();
  for (const n of all.notes.toSorted((a, b) => a.day.localeCompare(b.day) || a.path.localeCompare(b.path))) {
    if (n.is === 'letter') {
      if (n.project !== path && !n.people.some((p) => has.has(p.toLowerCase()))) continue;
      const subject = String(n.props.subject ?? '').trim() || noteName(n.title);
      const best = steps.flatMap((j) => {
        const lines = linesAbout(n, j.words, all).map((l) => ({ ...l, n: rare.both(l.words, j.words).length })).sort((a, b) => b.n - a.n || a.line - b.line);
        const named = rare.both(subject, j.words).length;
        const score = Math.max(lines[0]?.n ?? 0, named > 1 ? named : 0) + named / 10;
        return score >= 1 && (lines.length || named > 1) ? [{ j, score, line: lines[0] }] : [];
      }).sort((a, b) => b.score - a.score)[0];
      if (best) out.get(best.j.key)!.letters.push({ words: briefly(best.line?.words ?? subject, 120), path: n.path, ...(best.line ? { line: best.line.line } : {}), title: subject, day: n.day });
      continue;
    }
    if (n.project !== path) continue;
    for (const c of costsOf(n, all.today)) {
      const thing = c.total || c.own ? [] : rootsOf(c.name);
      const i = roots.findIndex((r) => names(r, thing));
      // The latest word on each thing it costs.
      if (i >= 0) costs.set(c.key, { at: steps[i], of: { said: `${c.said}${c.per ? ` a ${c.per}` : ''}`, words: c.name.toLowerCase(), path: n.path, line: c.line, title: noteName(n.title), day: n.day } });
    }
  }
  for (const { at, of } of costs.values()) out.get(at.key)!.money.push(of);
  for (const b of out.values()) (b.money.splice(3), b.letters.reverse().splice(3));
  return out;
}

/** `key`: the step pulled; none, and it is the one most hangs from. */
export function threadOf(all: All, path: string, key = ''): Thread | null {
  const its = itsOf(all, path);
  if (!its) return null;
  const counts = [...its.open.values()].map((j) => ({ key: j.key, words: j.words, n: under(its, all, j.key).length, day: dayOf(j) }))
    .sort((a, b) => b.n - a.n || (a.day ?? '9').localeCompare(b.day ?? '9') || a.key.localeCompare(b.key));
  const top = its.open.get(key) ?? (key ? undefined : its.open.get(counts[0]?.key ?? ''));
  if (!top) return null;
  const hung = under(its, all, top.key);
  const slipped = new Map<string, string>();
  const start = dayOf(top);
  if (start) slipped.set(top.key, onWorkday(addDays(start < all.today ? all.today : start, WEEK)));
  const bits = bitsOf(all, path, [top, ...hung.map((h) => h.job)]);
  const step = (job: SeenJob, from: string, why: Hung['why']): Hung => {
    const day = dayOf(job);
    const after = slipped.get(from);
    let to: string | null = null;
    if (job === top) to = slipped.get(top.key) ?? null;
    else if (day && after) {
      // As close behind as it is planned now, and never closer than its own work takes.
      const was = dayOf(jobAt(all, from)!) ?? day;
      const least = why === 'part' || was === day ? after : workdaysOn(after, daysLong(job));
      if (least > day) slipped.set(job.key, (to = least));
    }
    const own = jobAt(all, job.key)!;
    return { key: job.key, is: 'step', words: own.words, path: own.path, line: own.line, from, why, day, to, who: own.who || own.waitsFor, ...(own.project && own.project !== path ? { project: all.project(own.project)?.name } : {}), ...bits.get(job.key)! };
  };
  const steps = [step(top, '', 'waits'), ...hung.map((h) => step(h.job, h.from, h.why))];
  const rare = rareIn(all);
  const last = steps.filter((s) => s.day).toSorted((a, b) => a.day!.localeCompare(b.day!)).at(-1);
  const pushed = (day: string) => steps.filter((s) => s.day && s.day <= day && s.to && s.to > day).toSorted((a, b) => b.to!.localeCompare(a.to!) || a.key.localeCompare(b.key))[0];
  const bare = { who: '', money: [], letters: [], to: null };
  const dates = its.dates.filter((d) => d.day >= all.today).flatMap((d): Hung[] => {
    // It is about one of them by its words, or one of them would run past it.
    const near = steps.flatMap((s) => { const n = s.day && s.day <= d.day ? rare.both(d.words, s.words).length : 0; return n ? [{ s, n }] : []; }).sort((a, b) => b.n - a.n || b.s.day!.localeCompare(a.s.day!));
    const on = near[0]?.s ?? pushed(d.day);
    return on ? [{ ...bare, key: d.key, is: 'date', words: d.words, path, line: d.line, from: on.key, why: pushed(d.day) ? 'after' : 'about', day: d.day, to: pushed(d.day)?.to ?? null }] : [];
  });
  const { due } = its.p;
  if (due && last && !dates.some((d) => d.day === due)) { const by = pushed(due); dates.push({ ...bare, key: 'due', is: 'end', words: 'The day it is due', path, from: (by ?? last).key, why: 'after', day: due, to: by?.to ?? null }); }
  const meets = all.notes.filter((n) => n.is === 'meeting' && n.project === path && n.day >= all.today).flatMap((n): Hung[] => {
    const on = steps.find((s) => linesAbout(n, s.words, all).length > 0 || rare.both(n.title, s.words).length > 1);
    return on ? [{ ...bare, key: n.path, is: 'meeting', words: noteName(n.title), path: n.path, from: on.key, why: 'about', day: n.day }] : [];
  });
  // Each under what it hangs from, the soonest first.
  const kids = new Map<string, Hung[]>();
  for (const h of [...steps.slice(1), ...dates, ...meets]) kids.set(h.from, [...(kids.get(h.from) ?? []), h]);
  const of: Hung[] = [];
  const lay = (h: Hung) => { of.push(h); for (const k of (kids.get(h.key) ?? []).toSorted((a, b) => (a.day ?? '9').localeCompare(b.day ?? '9') || a.key.localeCompare(b.key))) lay(k); };
  lay(steps[0]);

  const people = new Map<string, { name: string; why: string }>();
  const tell = (name: string, why: string) => { if (name && !people.has(name.toLowerCase())) people.set(name.toLowerCase(), { name, why }); };
  tell(steps[0].who, 'has it');
  for (const s of steps.slice(1)) tell(s.who, `has ${quote(s.words, 90)}`);
  const byPath = (p: string) => all.note(p)?.people ?? [];
  for (const s of steps) for (const l of s.letters) for (const n of byPath(l.path)) if (all.known.some((k) => k.toLowerCase() === n.toLowerCase())) tell(n, `wrote about ${s === steps[0] ? 'it' : quote(s.words, 90)}`);
  for (const m of meets) for (const n of byPath(m.path)) if (n !== all.me) tell(n, `is coming to ${quote(m.words, 90)}`);
  return { path, name: its.p.name, today: all.today, of, people: [...people.values()], stay: steps.slice(1).filter((x) => x.day && !x.to).length, others: counts.filter((c) => c.n > 0 && c.key !== top.key).slice(0, 12).map(({ key: k, words, n }) => ({ key: k, words, n })) };
}

/** What it comes to, in a sentence or two. */
export function threadCounts(t: Thread): { steps: number; moves: number; people: number; past: number | null } {
  const steps = t.of.filter((h) => h.is === 'step').length - 1;
  const end = t.of.find((h) => h.is === 'end' || (h.is === 'date' && h.to));
  return { steps, moves: t.of.filter((h, i) => i && h.is === 'step' && h.to).length, people: t.people.length, past: end?.to ? daysApart(end.day!, end.to) : null };
}
