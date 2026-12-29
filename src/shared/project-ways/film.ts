// A project's life as a film of about a minute, from its own notes: the days run along, steps are ticked, people come in,
// pictures appear, and what was decided is said. Only what has a day is in it, and only in the notes' own words. Pure.

import { addDays, daysApart, isIsoDay } from '../hub';
import { bareWords } from '../plain-text';
import { parseProject } from '../project-file';
import { picturesIn } from '../picture';
import { isTicked, noteName, whenOf } from '../noticed/alike';
import { briefly, counted, fullDay, inWords, joinNames, plural, upper } from '../noticed/say';
import { longWords } from '../noticed/finders/took';
import type { All } from '../noticed/types';
import { decisionsOf } from './decisions';

export type SceneIs = 'title' | 'done' | 'met' | 'decided' | 'picture' | 'moved' | 'end';
export interface Scene {
  is: SceneIs;
  day: string;
  /** Said small above: "Decided", "Done". */
  over: string;
  words: string;
  say?: string;
  /** Steps done together, each on a line. */
  lines?: { words: string; from: { path: string; line: number } }[];
  pic?: { target: string; from: string };
  from?: { path: string; line?: number };
  /** When it comes, and how long it stays, in seconds. */
  at: number;
  secs: number;
}
export interface Film {
  path: string;
  name: string;
  /** The first and the last day it runs over. */
  first: string;
  last: string;
  over: boolean;
  secs: number;
  scenes: Scene[];
  /** Every step done on a known day, the oldest first. */
  done: { day: string; words: string }[];
  /** Everybody, by the day they came in. */
  people: { name: string; day: string }[];
  /** All its steps, with those that have no day. */
  steps: number;
}
const LEAST = 40;
const MOST = 70;
type Raw = Omit<Scene, 'at'>;
/** So many of them, spread over the whole. */
function spread<T>(of: readonly T[], most: number): T[] {
  if (of.length <= most) return [...of];
  return Array.from({ length: most }, (_, i) => of[Math.round((i * (of.length - 1)) / (most - 1))]);
}

export function filmOf(all: All, path: string): Film | null {
  const p = all.project(path);
  if (!p) return null;
  const { today } = all;
  const when = whenOf(all);
  const file = parseProject(p.text, p.name);
  const jobs = [...all.jobs, ...(p.over ? all.pastJobs() : [])].filter((j, i, of) => j.project === path && j.words && !j.reminder && of.findIndex((x) => x.key === j.key) === i);
  const real = (d: string | null | undefined): d is string => !!d && isIsoDay(d) && d <= today;
  const ticked = jobs.filter(isTicked);
  const done = ticked.flatMap((j) => { const day = when.done(j); return real(day) ? [{ day, words: j.words, at: { path: j.path, line: j.line }, who: j.who }] : []; }).sort((a, b) => a.day.localeCompare(b.day) || a.at.line - b.at.line);
  const notes = all.notes.filter((n) => n.project === path && n.path !== path && real(n.day)).toSorted((a, b) => a.day.localeCompare(b.day) || a.path.localeCompare(b.path));
  const met = notes.filter((n) => n.is === 'meeting');
  const decided = decisionsOf(all, path).filter((d) => real(d.day));
  const pics = [...notes, all.note(path)].flatMap((n) => (n && n.is !== 'letter' ? n.text.split(/\r?\n/).flatMap((l, line) => (l.includes('![') ? picturesIn(l).map((x) => ({ day: n.day, target: x.target, words: bareWords(x.look.words), at: { path: n.path, line }, title: noteName(n.title) })) : [])) : []))
    .filter((x, i, of) => /\.(?:png|jpe?g|webp|gif|avif)$/i.test(x.target) && of.findIndex((y) => y.target === x.target) === i);

  const days = [p.started, ...done.map((d) => d.day), ...met.map((m) => m.day), ...decided.map((d) => d.day)].filter(real).sort();
  const first = days[0];
  if (!first || done.length + met.length + decided.length + pics.length < 5) return null;
  const last = p.over ? days.at(-1)! : today;
  if (daysApart(first, last) < 2) return null;

  // Who comes in, and when: the first day a name is on a step done, at a meeting or on a letter.
  const came = new Map<string, string>();
  const comes = (name: string, day: string) => { if (name && name !== all.me && name !== p.owner && all.known.includes(name) && (!came.has(name) || came.get(name)! > day)) came.set(name, day); };
  for (const d of done) comes(d.who, d.day);
  for (const n of notes) if (n.is === 'meeting' || n.is === 'letter') for (const name of n.people) comes(name, n.day);
  const people = [...came].map(([name, day]) => ({ name, day })).sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name));

  // ── Its scenes ──
  const mid: Raw[] = [];
  const size = Math.max(1, Math.min(4, Math.ceil(done.length / 8)));
  const groups: (typeof done)[] = [];
  for (const d of done) {
    const g = groups.at(-1);
    if (g && g.length < Math.max(size, 1) * 2 && daysApart(g[0].day, d.day) <= Math.max(3, daysApart(first, last) / 12)) g.push(d);
    else groups.push([d]);
  }
  for (const g of spread(groups, 10)) {
    const one = g.length === 1;
    mid.push({ is: 'done', day: g.at(-1)!.day, over: one ? 'Done' : `${upper(counted(g.length, 'step'))} done`, words: one ? briefly(g[0].words, 120) : '', ...(one ? {} : { lines: g.slice(0, 4).map((d) => ({ words: briefly(d.words, 100), from: d.at })), ...(g.length > 4 ? { say: `And ${inWords(g.length - 4)} more.` } : {}) }), from: g[0].at, secs: one ? 2.4 : 2 + Math.min(4, g.length) * 0.6 });
  }
  for (const d of spread(decided.filter((x) => x.words.length < 220).toSorted((a, b) => a.day.localeCompare(b.day)), 6)) mid.push({ is: 'decided', day: d.day, over: 'Decided', words: briefly(d.words, 160), ...(d.why ? { say: `Because ${briefly(d.why, 160)}.` } : {}), from: { path: d.path, line: d.line }, secs: 4.2 });
  const told = new Set(decided.map((d) => d.path));
  for (const m of spread(met.filter((x) => !told.has(x.path)), 5)) mid.push({ is: 'met', day: m.day, over: 'Met', words: briefly(noteName(m.title), 120), ...(m.people.length ? { say: `With ${joinNames(m.people.filter((n) => n !== all.me).slice(0, 5))}.` } : {}), from: { path: m.path }, secs: 2.6 });
  for (const x of spread(pics.filter((q) => q.day >= first && q.day <= last), 8)) mid.push({ is: 'picture', day: x.day, over: '', words: briefly(x.words || x.title, 120), pic: { target: x.target, from: x.at.path }, from: x.at, secs: 3.8 });
  const off = all.plan(path)?.dueOff ?? [];
  for (const o of spread(off.filter((x) => x.on >= first && x.on <= last), 2)) mid.push({ is: 'moved', day: o.on, over: 'The last day moved', words: `To ${fullDay(o.to, last)}`, say: `It was ${fullDay(o.from, last)}.`, secs: 2.6 });
  const order: SceneIs[] = ['met', 'decided', 'picture', 'moved', 'done'];
  mid.sort((a, b) => a.day.localeCompare(b.day) || order.indexOf(a.is) - order.indexOf(b.is));

  const about = bareWords(file.summary.split(/\n\s*\n/)[0] ?? '').replace(/\s+/g, ' ').trim();
  const long = daysApart(first, last);
  const open = jobs.filter((j) => !j.done).length;
  const title: Raw = { is: 'title', day: first, over: `Begun on ${fullDay(first, today)}`, words: p.name, ...(about ? { say: briefly(about, 200) } : {}), secs: 4 };
  const names = people.map((x) => x.name);
  const end: Raw = {
    is: 'end', day: last, over: p.over ? `Finished on ${fullDay(last, today)}` : `This far, on ${fullDay(last, today)}`,
    words: p.over ? `${upper(longWords(long))}, ${plural(ticked.length, 'step')}` : `${ticked.length} of ${plural(ticked.length + open, 'step')} done`,
    ...(names.length ? { say: `With ${joinNames(names.length > 9 ? [...names.slice(0, 8), `${inWords(names.length - 8)} more`] : names)}.` } : {}), secs: 6,
  };
  // About a minute, however much there was: each stays a little longer, or a little less.
  const sum = mid.reduce((n, s) => n + s.secs, 0);
  const room = [LEAST - 10, MOST - 10];
  const by = sum < room[0] ? Math.min(1.6, room[0] / sum) : sum > room[1] ? room[1] / sum : 1;
  let at = 0;
  const scenes = [title, ...mid.map((s) => ({ ...s, secs: Math.round(s.secs * by * 10) / 10 })), end].map((s) => { const x = { ...s, at }; at = Math.round((at + s.secs) * 10) / 10; return x; });
  return { path, name: p.name, first, last, over: p.over, secs: at, scenes, done: done.map(({ day, words }) => ({ day, words })), people, steps: ticked.length + open };
}

/** The figure under it: a column for each stretch of days, a box for each step done in it, and where months begin. */
export interface Rail { cols: { from: string; done: { day: string; words: string }[] }[]; months: { at: number; name: string }[]; most: number }
export function railOf(f: Film): Rail {
  // Few enough of them that steps lie on one another: it is something being built.
  const most = Math.max(12, Math.min(60, Math.round(f.done.length / 1.6)));
  const long = daysApart(f.first, f.last) + 1;
  const each = Math.max(1, Math.ceil(long / most));
  const cols = Array.from({ length: Math.ceil(long / each) }, (_, i) => ({ from: addDays(f.first, i * each), done: [] as Rail['cols'][number]['done'] }));
  for (const d of f.done) cols[Math.min(cols.length - 1, Math.max(0, Math.floor(daysApart(f.first, d.day) / each)))].done.push(d);
  const months: Rail['months'] = [];
  const names = new Intl.DateTimeFormat('en-AU', { month: 'short' });
  for (let i = 1; i < long; i++) {
    const d = addDays(f.first, i);
    if (d.endsWith('-01')) months.push({ at: i / long, name: d.slice(5, 7) === '01' ? d.slice(0, 4) : names.format(new Date(`${d}T12:00`)) });
  }
  // No more names than can stand side by side.
  const step = Math.ceil(months.length / 12);
  return { cols, months: months.filter((_, i) => i % step === 0), most: Math.max(1, ...cols.map((c) => c.done.length)) };
}
export const placeOn = (f: Pick<Film, 'first' | 'last'>, day: string): number => Math.min(1, Math.max(0, (daysApart(f.first, day) + 0.5) / (daysApart(f.first, f.last) + 1)));
