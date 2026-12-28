// Try it in pencil: a project's plan, and changes to it that are only pencilled. The plan is read with the readers the
// project's own page uses (project-hub.ts, project-plan.ts), so both say the same days. A change remembers what it was
// made over, so a plan that has moved on since can be told, and the pencil moves with it. Pure.

import { mainPerson, namesPerson, projectActions, projectMilestones, type ConnectedAction, type ItemRef } from './project-hub';
import { planOf } from './project-plan';
import type { Project } from './project-file';
import { sectionText } from './layouts';
import { plainText } from './plain-text';
import { taskIdsOf, waitsOnIds } from './task-deps';
import { readLength, readTaskPlan } from './task-plan';
import { isoDay, readDay, shortDay, ymd } from './timeline';
import { readMoney, type Money, type MoneyPart } from './trial-money';

export interface Thing {
  key: string;
  ref: ItemRef | null;
  kind: 'task' | 'date' | 'due';
  what: string;
  who: string;
  /** Who it is with, as the project's page counts it. */
  person: string;
  group: string;
  /** Its first day, when the plan gives one (🛫); its last is `day`. */
  start: number | null;
  day: number | null;
  minutes: number | null;
  done: boolean;
  /** What it waits on, by key. */
  after: string[];
  /** Written in another note of the project (its name): shown, and changed there. */
  from?: string;
  /** Only in the pencil. */
  isNew?: boolean;
}
export interface TrialPlan {
  name: string;
  today: number;
  groups: { id: string; name: string }[];
  things: Thing[];
  people: string[];
  /** Whose a task is when it names nobody. */
  owner: string;
  money: Money | null;
}

export type TrialChange =
  | { kind: 'move'; key: string; what: string; was: Days; to: Days }
  | { kind: 'who'; key: string; what: string; was: string; to: string }
  | { kind: 'hours'; key: string; what: string; was: number | null; to: number | null }
  | { kind: 'drop'; key: string; what: string }
  | { kind: 'add'; key: string; what: string; is: 'task' | 'date'; who: string; start: string | null; day: string | null; minutes: number | null }
  | { kind: 'money'; key: string; what: string; part: MoneyPart; was: number | null; to: number };
/** Days are kept as they are written, "2026-12-14". */
export interface Days { start: string | null; day: string | null }

export interface Trial {
  id: string;
  /** '' until the person names it: it goes by its first change till then (trial-say.ts tryName). */
  name: string;
  made: string;
  changes: TrialChange[];
}

export const NO_DAY = 'none';
const MOST_THINGS = 400;
/** An item's words alone, without its marks. */
export const said = (s: string) => plainText(s.replace(/⏱\uFE0F?\s*[\dhmins ]{1,12}/gu, ' ')).replace(/\s+/g, ' ').trim();
const keyWords = (s: string) => said(s).toLowerCase().slice(0, 160).trim();
const iso = (d: number | null) => (d === null ? null : isoDay(d));
/** "Thu 24 Dec", with its year once it is far enough off to be taken for this one. */
export const dayName = (day: number, today: number): string => `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][ymd(day).weekday]} ${shortDay(day, Math.abs(day - today) < 183 ? day : today)}`;
const dayFrom = (s: string | null) => (s ? readDay(s) : null);

/** The line an item was written as: its marks are read from it. */
function written(p: Project, ref: ItemRef): string {
  if (ref.kind === 'next') return `${p.next[ref.index].what} ${p.next[ref.index].tail?.text ?? p.next[ref.index].who ?? ''}`;
  return ref.kind === 'run' ? (sectionText(p, ref.section).split(/\r?\n/)[ref.line] ?? '') : '';
}

export function readTrialPlan(p: Project, today: number, me = '', elsewhere: ConnectedAction[] = [], props: Record<string, unknown> = {}): TrialPlan {
  const plan = planOf(p, today, me, elsewhere);
  const place = new Map(plan.groups.flatMap((g) => g.items.map((i) => [i.id, { group: g.id, item: i }] as const)));
  const people = new Map(projectActions(p, me || p.owner || '', today).map((a) => [a.id, a.person]));
  const [byId, ids, keys] = [new Map<string, string>(), new Map<string, string>(), new Map<string, number>()];
  /** By its own mark when it has one, so a task whose words change is still the same task. */
  const keyOf = (id: string, kind: string, what: string, line: string) => {
    const own = taskIdsOf(line)[0];
    const base = own ? `id:${own}` : `${kind}:${keyWords(what)}`;
    const n = (keys.get(base) ?? 0) + 1;
    keys.set(base, n);
    const key = n > 1 ? `${base}#${n}` : base;
    byId.set(id, key);
    for (const x of taskIdsOf(line)) ids.set(x, key);
    return key;
  };
  const lines = new Map<string, string>();
  const things: Thing[] = [];
  for (const m of projectMilestones(p, today)) {
    const at = place.get(m.id);
    if (!at && m.done) continue;
    const key = keyOf(m.id, 'date', m.what, m.what);
    lines.set(key, m.what);
    things.push({ key, ref: m.ref, kind: 'date', what: said(m.what) || m.when, who: '', person: '', group: at?.group ?? NO_DAY, start: null, day: m.day ?? null, minutes: null, done: m.done, after: [] });
  }
  for (const a of projectActions(p, me || p.owner || '', today)) {
    const at = place.get(a.id);
    // One said twice, as a key date and a step, is the key date (as the page draws it); a finished one with no day is no bar.
    if (!at && (a.due !== undefined || a.done)) continue;
    const line = written(p, a.ref);
    const key = keyOf(a.id, 'task', a.what, line);
    lines.set(key, line);
    const start = dayFrom(readTaskPlan(line).start);
    const day = a.due ?? start;
    const who = said(a.who);
    things.push({ key, ref: a.ref, kind: 'task', what: said(a.what), who, person: mainPerson(said(people.get(a.id) ?? '')), group: at?.group ?? NO_DAY, start: start !== null && day !== null && start < day ? start : null, day, minutes: readLength(line), done: a.done, after: [] });
  }
  for (const { group, item } of place.values()) {
    if (!item.from) continue;
    const key = keyOf(item.id, 'note', `${item.from} ${item.what}`, '');
    things.push({ key, ref: null, kind: 'task', what: said(item.what), who: said(item.who), person: mainPerson(said(item.who)), group, start: null, day: item.day, minutes: null, done: item.done, after: [], from: item.from });
  }
  const due = readDay(p.due, today);
  if (due !== null) things.push({ key: 'due', ref: { kind: 'due' }, kind: 'due', what: 'The day it is due', who: '', person: '', group: 'g:milestones', start: null, day: due, minutes: null, done: false, after: [] });
  const known = new Set(things.map((t) => t.key));
  for (const t of things) {
    const waits = waitsOnIds(lines.get(t.key) ?? '').map((id) => ids.get(id));
    const after = [...place.values()].find((x) => byId.get(x.item.id) === t.key)?.item.afterId;
    t.after = [...new Set([...waits, after && byId.get(after)])].filter((k): k is string => !!k && k !== t.key && known.has(k));
  }
  const groups = plan.groups.map((g) => ({ id: g.id, name: g.name }));
  if (due !== null && !groups.some((g) => g.id === 'g:milestones')) groups.unshift({ id: 'g:milestones', name: 'Key dates' });
  if (things.some((t) => t.group === NO_DAY)) groups.push({ id: NO_DAY, name: 'No day yet' });
  const names = [...p.people.map((x) => said(x.name)), ...things.map((t) => t.person)].filter(Boolean);
  return { name: p.name, today, groups, things: things.slice(0, MOST_THINGS), people: [...new Set(names)], owner: mainPerson(said(me || p.owner || '')), money: readMoney(p, props) };
}

// ── The pencilled plan ──

const daysOf = (t: Pick<Thing, 'start' | 'day'>): Days => ({ start: iso(t.start), day: iso(t.day) });
const sameDays = (a: Days, b: Days) => a.start === b.start && a.day === b.day;

const whose = (who: string, owner: string) => (!who || namesPerson(who, owner) ? owner : mainPerson(who));
const newThing = (c: Extract<TrialChange, { kind: 'add' }>, { today, owner }: TrialPlan): Thing => ({
  key: c.key, ref: null, kind: c.is, what: c.what, who: c.who, person: c.is === 'date' ? '' : whose(c.who, owner), group: c.is === 'date' ? 'g:milestones' : 'g:new',
  start: c.start ? readDay(c.start, today) : null, day: c.day ? readDay(c.day, today) : null, minutes: c.minutes, done: false, after: [], isNew: true,
});

/** The plan as it would be with these changes. What was dropped is not in it. */
export function pencilled(plan: TrialPlan, changes: readonly TrialChange[]): TrialPlan {
  if (!changes.length) return plan;
  const by = new Map<string, TrialChange[]>();
  for (const c of changes) by.set(c.key, [...(by.get(c.key) ?? []), c]);
  const things = plan.things.flatMap((t) => {
    let out = t;
    for (const c of by.get(t.key) ?? []) {
      if (c.kind === 'drop') return [];
      if (c.kind === 'move') out = { ...out, start: dayFrom(c.to.start), day: dayFrom(c.to.day) };
      if (c.kind === 'who') out = { ...out, who: c.to, person: whose(c.to, plan.owner) };
      if (c.kind === 'hours') out = { ...out, minutes: c.to };
    }
    return [out];
  });
  const added = changes.flatMap((c) => (c.kind === 'add' ? [newThing(c, plan)] : []));
  const costs = changes.flatMap((c) => (c.kind === 'money' ? [c] : []));
  const lines = plan.money?.lines.map((l) => costs.filter((c) => c.key === l.key).reduce((x, c) => ({ ...x, [c.part]: c.to }), l));
  const money = plan.money && lines ? { ...plan.money, lines, budget: plan.money.columns.plan ? lines.reduce((n, l) => n + (l.plan ?? 0), 0) : plan.money.budget } : null;
  const groups = [...plan.groups];
  if (added.some((t) => t.group === 'g:new')) groups.push({ id: 'g:new', name: 'Only in pencil' });
  if (added.some((t) => t.group === 'g:milestones') && !groups.some((g) => g.id === 'g:milestones')) groups.unshift({ id: 'g:milestones', name: 'Key dates' });
  return { ...plan, groups, things: [...things, ...added], people: [...new Set([...plan.people, ...things.map((t) => t.person), ...added.map((t) => t.person)])].filter(Boolean), money };
}

/** A change put with the others: over one of the same kind for the same thing, and gone when it says what the plan says. */
function put(changes: readonly TrialChange[], next: TrialChange): TrialChange[] {
  const same = (c: TrialChange) => c.kind === next.kind && c.key === next.key && (c.kind !== 'money' || next.kind !== 'money' || c.part === next.part);
  const none = next.kind === 'move' ? sameDays(next.was, next.to) : 'was' in next && 'to' in next && next.was === next.to;
  const at = changes.findIndex(same);
  if (none) return changes.filter((c) => !same(c));
  return at < 0 ? [...changes, next] : changes.map((c, i) => (i === at ? next : c));
}

export type Change = { days: { start: number | null; day: number | null } } | { who: string } | { minutes: number | null } | { drop: true };

/** One thing changed. A thing that is only in the pencil is itself rewritten, or taken out. */
export function change(plan: TrialPlan, changes: readonly TrialChange[], key: string, to: Change): TrialChange[] {
  const own = changes.find((c) => c.kind === 'add' && c.key === key);
  if (own?.kind === 'add') {
    if ('drop' in to) return changes.filter((c) => c !== own);
    const next = 'days' in to ? { ...own, ...daysOf(to.days) } : 'who' in to ? { ...own, who: to.who } : { ...own, minutes: to.minutes };
    return changes.map((c) => (c === own ? next : c));
  }
  const t = plan.things.find((x) => x.key === key);
  if (!t || t.from) return [...changes];
  if ('days' in to) return put(changes, { kind: 'move', key, what: t.what, was: daysOf(t), to: daysOf(to.days) });
  if ('who' in to) return put(changes, { kind: 'who', key, what: t.what, was: t.who, to: to.who.trim() });
  if ('minutes' in to) return put(changes, { kind: 'hours', key, what: t.what, was: t.minutes, to: to.minutes });
  return [...changes.filter((c) => c.key !== key), { kind: 'drop', key, what: t.what }];
}
export function changeMoney(plan: TrialPlan, changes: readonly TrialChange[], key: string, part: MoneyPart, to: number): TrialChange[] {
  const line = plan.money?.lines.find((l) => l.key === key);
  return line ? put(changes, { kind: 'money', key, what: line.what, part, was: line[part], to }) : [...changes];
}
/** The pencil taken off one thing. */
export const inInk = (changes: readonly TrialChange[], key: string): TrialChange[] => changes.filter((c) => c.key !== key || c.kind === 'money');

// ── What comes after ──

/** `waits`: what the plan says waits on it. `later`: that, and everything later in the same part of the plan. */
export type Follow = 'just' | 'waits' | 'later';
const firstDay = (t: Thing) => t.start ?? t.day;

export function comesAfter(plan: TrialPlan, key: string, how: Follow): Thing[] {
  const from = plan.things.find((t) => t.key === key);
  if (!from || how === 'just') return [];
  const found = new Set<string>([key]);
  const later = (t: Thing) => how === 'later' && t.group === from.group && t.kind !== 'due' && t.group !== NO_DAY && (from.kind === 'date' || t.kind === 'task') && from.day !== null && (firstDay(t) ?? -Infinity) > from.day;
  for (const t of plan.things) if (later(t)) found.add(t.key);
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of plan.things) if (!found.has(t.key) && t.after.some((k) => found.has(k))) grew = !!found.add(t.key);
  }
  found.delete(key);
  return plan.things.filter((t) => found.has(t.key) && !t.done && !t.from && t.day !== null);
}

const shifted = (t: Thing, by: number) => ({ start: t.start === null ? null : t.start + by, day: t.day === null ? null : t.day + by });

/** One thing given new days, and what comes after it moved by as much as its last day was. */
export function move(plan: TrialPlan, changes: readonly TrialChange[], key: string, to: { start: number | null; day: number | null }, how: Follow): TrialChange[] {
  const now = pencilled(plan, changes);
  const t = now.things.find((x) => x.key === key);
  if (!t || t.from || t.done) return [...changes];
  const by = t.day === null || to.day === null ? 0 : to.day - t.day;
  let out = change(plan, changes, key, { days: { start: to.start !== null && to.day !== null && to.start < to.day ? to.start : null, day: to.day } });
  if (by) for (const f of comesAfter(now, key, how)) out = change(plan, out, f.key, { days: shifted(f, by) });
  return out;
}

/** Days lost from a day on: what starts then or later moves, and what is under way then takes that much longer. */
export function slip(plan: TrialPlan, changes: readonly TrialChange[], from: number, by: number, dates: boolean): TrialChange[] {
  let out = [...changes];
  for (const t of pencilled(plan, changes).things) {
    if (t.day === null || t.day < from || t.done || t.from || t.kind === 'due' || (t.kind === 'date' && !dates)) continue;
    out = change(plan, out, t.key, { days: { start: t.start === null ? null : t.start >= from ? t.start + by : t.start, day: t.day + by } });
  }
  return out;
}

// ── A plan that has moved on since ──

export interface Misfit { key: string; words: string }

/** The changes laid on the plan as it is now, and what about them no longer fits, in words. A push stays a push: a task
 *  pencilled a week later is a week later than wherever the plan has it now. */
export function fit(plan: TrialPlan, changes: readonly TrialChange[]): { changes: TrialChange[]; misfits: Misfit[] } {
  const misfits: Misfit[] = [];
  const day = (d: string | null) => ((n) => (n === null ? 'no day' : dayName(n, plan.today)))(dayFrom(d));
  const out = changes.flatMap((c): TrialChange[] => {
    if (c.kind === 'add') {
      const there = plan.things.find((t) => t.kind === c.is && keyWords(t.what) === keyWords(c.what));
      if (!there) return [c];
      misfits.push({ key: c.key, words: `‘${c.what}’ is in the plan now, so it is no longer an extra.` });
      return [];
    }
    if (c.kind === 'money') {
      const line = plan.money?.lines.find((l) => l.key === c.key);
      if (!line) return misfits.push({ key: c.key, words: `‘${c.what}’ is no longer one of its money lines.` }), [];
      if (line[c.part] === c.was) return [c];
      misfits.push({ key: c.key, words: `‘${c.what}’ was ${amountSaid(c.was, plan)} when you pencilled it and is ${amountSaid(line[c.part], plan)} now.` });
      return line[c.part] === c.to ? [] : [{ ...c, was: line[c.part] }];
    }
    const t = plan.things.find((x) => x.key === c.key);
    if (!t) return misfits.push({ key: c.key, words: `‘${c.what}’ isn’t in the plan any more.` }), [];
    if (t.done) return misfits.push({ key: c.key, words: `‘${c.what}’ is done now.` }), [];
    if (c.kind === 'move') {
      const now = daysOf(t);
      if (sameDays(now, c.was)) return [c];
      const [a, b, to] = [dayFrom(c.was.day), t.day, dayFrom(c.to.day)];
      const by = a !== null && b !== null ? b - a : 0;
      const start = dayFrom(c.to.start);
      const next: Days = { start: iso(start === null ? null : start + by), day: iso(to === null ? null : to + by) };
      misfits.push({ key: c.key, words: `‘${c.what}’ has moved from ${day(c.was.day)} to ${day(now.day)} since${by && !sameDays(next, now) ? `, so its pencil moved with it, to ${day(next.day)}` : ''}.` });
      return sameDays(next, now) ? [] : [{ ...c, was: now, to: next }];
    }
    if (c.kind === 'who' && c.was !== t.who) {
      misfits.push({ key: c.key, words: `‘${c.what}’ is with ${t.who || 'nobody'} now, not ${c.was || 'nobody'}.` });
      return c.to === t.who ? [] : [{ ...c, was: t.who }];
    }
    if (c.kind === 'hours' && c.was !== t.minutes) return c.to === t.minutes ? [] : [{ ...c, was: t.minutes }];
    return [c];
  });
  return { changes: out, misfits };
}
const amountSaid = (n: number | null, plan: TrialPlan) => (n === null ? 'nothing' : `${n < 0 ? '−' : ''}${plan.money?.sign ?? '$'}${Math.abs(n).toLocaleString('en-AU')}`);
