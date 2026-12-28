// What a pencilled plan does, in sentences with their numbers. Each says whether it is better or worse, for a page that
// marks that with a shape and a word, never by colour alone. Pure.

import { plural } from './words';
import { DAY_HOURS, type Effects, type FullDay, type Missed, type OffDay, type Was } from './trial-effects';
import { dayName, type Thing, type Trial, type TrialChange, type TrialPlan } from './trial';
import { minutesWords } from './task-plan';

export type Tone = 'better' | 'worse' | 'same';
export interface Finding {
  id: 'finish' | 'money' | 'full' | 'late' | 'missed' | 'off' | 'hours';
  tone: Tone;
  name: string;
  /** The figure as it was and as it would be; one when nothing about it changes. */
  was?: string;
  now: string;
  words?: string;
}

export const amountWords = (n: number, sign: string): string => {
  const cents = Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2;
  return `${n < 0 ? '−' : ''}${sign}${Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: cents, maximumFractionDigits: cents })}`;
};
const days = (n: number) => plural(Math.abs(n), 'day');
/** A long line's beginning, up to the end of a word: its whole self is in the plan. */
function short(what: string, most = 70): string {
  if (what.length <= most) return what;
  const at = what.lastIndexOf(' ', most);
  return `${what.slice(0, at > most / 3 ? at : most).replace(/(?:[\s,;:(–—-]|\s(?:the|a|an|to|of|and|for|about|on|in|with))+$/i, '')}…`;
}
const quoted = (of: readonly { what: string }[], most = 3) => {
  const names = [...new Set(of.map((t) => `‘${short(t.what)}’`))];
  return names.length > most ? `${names.slice(0, most - 1).join(', ')} and ${names.length - most + 1} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
};
const toneOf = (was: number, now: number, moreIsWorse = true): Tone => (was === now ? 'same' : now > was === moreIsWorse ? 'worse' : 'better');
const count = <T,>(w: Was<T[]>) => ({ was: w.was.length, now: w.now.length });

function finish(e: Effects, today: number): Finding {
  const { was, now } = e.finish;
  if (now === null) return { id: 'finish', tone: 'same', name: 'Finish', now: 'No day yet', words: 'No open task has a day, so there is no finish to work out.' };
  const due = e.due.now;
  const against = due === null ? '' : now > due ? `${days(now - due)} past the day it is due, ${dayName(due, today)}.` : now === due ? 'Right on the day it is due.' : `${days(due - now)} before it is due, ${dayName(due, today)}.`;
  if (was === null || was === now) return { id: 'finish', tone: 'same', name: 'Finish', now: dayName(now, today), words: against };
  return { id: 'finish', tone: toneOf(was, now), name: 'Finish', was: dayName(was, today), now: dayName(now, today), words: `${days(now - was)} ${now > was ? 'later' : 'earlier'}. ${against}`.trim() };
}

function money(e: Effects, plan: TrialPlan): Finding | null {
  const sign = plan.money?.sign ?? '$';
  const say = (n: number) => amountWords(n, sign);
  if (e.money) {
    const { was, now } = e.money;
    const of = plan.money!.budget !== null ? `of ${say(plan.money!.budget)}` : '';
    const over = now < 0 ? `${say(-now)} over what there is to spend.` : '';
    if (was === now) return { id: 'money', tone: 'same', name: 'Money left', now: say(now), words: over || `Out ${of}.` };
    return { id: 'money', tone: toneOf(was, now, false), name: 'Money left', was: say(was), now: say(now), words: `${say(Math.abs(now - was))} ${now < was ? 'less' : 'more'} ${of}. ${over}`.replace(' .', '.').trim() };
  }
  if (!e.costs) return null;
  const { was, now } = e.costs;
  return { id: 'money', tone: toneOf(was, now), name: 'What it costs', ...(was === now ? {} : { was: say(was) }), now: say(now), words: was === now ? 'Nothing here says how much there is to spend.' : `${say(Math.abs(now - was))} ${now > was ? 'more' : 'less'}.` };
}

/** "Mon 14, Tue 15 and Wed 16 Dec" would be long; days in a row are said by their first and last. */
export function runsOf(list: readonly number[], today: number): string {
  const runs: [number, number][] = [];
  // Over a weekend with nothing on it is still in a row.
  for (const d of [...new Set(list)].sort((a, b) => a - b)) runs.length && d - runs.at(-1)![1] <= 3 && d - runs.at(-1)![1] > 0 && (d - runs.at(-1)![1] === 1 || (d - runs.at(-1)![1] === 3 && new Date(d * 86_400_000).getUTCDay() === 1)) ? (runs.at(-1)![1] = d) : runs.push([d, d]);
  const said = runs.slice(0, 3).map(([a, b]) => (a === b ? dayName(a, today) : `${dayName(a, today)} to ${dayName(b, today)}`));
  const more = runs.length > 3 ? [`${plural(runs.length - 3, 'more time', 'more times')}`] : [];
  const all = [...said, ...more];
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : (all[0] ?? '');
}

export interface FullFor { person: string; days: FullDay[]; words: string }
/** The full days by person, the new ones first. */
export function fullBy(of: readonly FullDay[], today: number): FullFor[] {
  const by = new Map<string, FullDay[]>();
  for (const d of of) by.set(d.person, [...(by.get(d.person) ?? []), d]);
  return [...by]
    .map(([person, all]) => {
      const jobs = [...new Map(all.flatMap((d) => d.jobs).map((j) => [`${j.project ?? ''}|${j.what}`, j])).values()];
      const here = jobs.filter((j) => !j.project);
      const there = jobs.filter((j) => j.project);
      const other = [...new Set(there.map((j) => j.project))];
      return { person, days: all, words: `${runsOf(all.map((d) => d.day), today)}: ${quoted(here, 2)}${there.length ? ` against ${quoted(there, 2)} in ${other[0]}${other.length > 1 ? ` and ${plural(other.length - 1, 'other project')}` : ''}` : ''}.` };
    })
    .sort((a, b) => Number(b.days.some((d) => !d.was)) - Number(a.days.some((d) => !d.was)));
}

function full(e: Effects): Finding {
  const { was, now } = count(e.full);
  return { id: 'full', tone: toneOf(was, now), name: 'Days too full', ...(was === now ? {} : { was: String(was) }), now: String(now), words: now ? undefined : was ? 'Nobody has too much on any day now.' : 'Nobody has too much on any day.' };
}
export const FULL_RULE = `A day is too full past ${DAY_HOURS} hours. A task over several days counts as the whole of each working day, and one with no length as 2 hours.`;

const same = (a: readonly Thing[], b: readonly Thing[]) => ((had) => ({ more: b.filter((t) => !had.has(t.key)), fewer: a.filter((t) => !b.some((x) => x.key === t.key)) }))(new Set(a.map((t) => t.key)));

function late(e: Effects): Finding {
  const { was, now } = count(e.late);
  const { more, fewer } = same(e.late.was, e.late.now);
  const words = [
    more.length && `${quoted(more)} ${more.length === 1 ? 'becomes' : 'become'} late.`,
    fewer.length && `${quoted(fewer)} ${fewer.length === 1 ? 'is' : 'are'} no longer late.`,
    !more.length && !fewer.length && now && `${quoted(e.late.now)}, late in the real plan too.`,
  ].filter(Boolean).join(' ');
  return { id: 'late', tone: toneOf(was, now), name: 'Late tasks', ...(was === now ? {} : { was: String(was) }), now: String(now), words: words || (e.due.now === null ? 'None is before today. No due day is written to hold them to.' : 'None ends after the day it is due.') };
}

export const missedWords = (m: Missed, today: number): string =>
  m.waits ? `‘${short(m.date.what)}’ is ${dayName(m.date.day!, today)}, and ${quoted(m.by, 2)}, which it waits on, ${m.by.length === 1 ? 'ends' : 'end'} after that.` : `${quoted(m.by, 2)} would no longer be done by ‘${short(m.date.what)}’, ${dayName(m.date.day!, today)}.`;
function missed(e: Effects, today: number): Finding | null {
  const { was, now } = count(e.missed);
  if (!was && !now) return null;
  return { id: 'missed', tone: toneOf(was, now), name: 'Key dates missed', ...(was === now ? {} : { was: String(was) }), now: String(now), words: now ? e.missed.now.slice(0, 3).map((m) => missedWords(m, today)).join(' ') : 'Every key date can be met now.' };
}

const offKey = (o: OffDay) => `${o.thing.key}|${o.end}`;
/** What the pencil has put on a weekend or a holiday that wasn't on one. */
export const newlyOff = (e: Effects): OffDay[] => ((had) => e.off.now.filter((o) => !had.has(`${offKey(o)}|${o.day}`)))(new Set(e.off.was.map((o) => `${offKey(o)}|${o.day}`)));
function off(e: Effects, today: number): Finding | null {
  const now = newlyOff(e);
  if (!now.length) return null;
  const first = now.slice(0, 3).map((o) => `‘${short(o.thing.what)}’ ${o.end === 'start' ? 'starts' : 'ends'} ${dayName(o.day, today)}, ${o.why}`);
  return { id: 'off', tone: 'worse', name: 'On a day off', now: String(now.length), words: `${first.join('; ')}${now.length > 3 ? `; and ${now.length - 3} more` : ''}.` };
}

function hours(e: Effects): Finding | null {
  const { was, now } = e.minutes;
  if (was === now) return null;
  return { id: 'hours', tone: toneOf(was, now), name: 'Hours of work', was: minutesWords(was), now: minutesWords(now), words: `${minutesWords(Math.abs(now - was))} ${now > was ? 'more' : 'less'}, by the lengths written.` };
}

export const findings = (e: Effects, pencil: TrialPlan): Finding[] =>
  [finish(e, pencil.today), money(e, pencil), full(e), late(e), missed(e, pencil.today), off(e, pencil.today), hours(e)].filter((f): f is Finding => !!f);

/** How far something has been moved, beside its bar: "7 days later", "3 days longer", "with Ana". */
export function nudge(was: Thing | undefined, now: Thing): string {
  if (!was) return 'Only in pencil';
  const out: string[] = [];
  if (was.day !== now.day || was.start !== now.start) {
    const by = (now.day ?? 0) - (was.day ?? 0);
    const long = (t: Thing) => (t.start === null || t.day === null ? 1 : t.day - t.start + 1);
    const more = long(now) - long(was);
    if (was.day === null) out.push('has a day now');
    else if (now.day === null) out.push('no day');
    else {
      if (more) out.push(`${days(more)} ${more > 0 ? 'longer' : 'shorter'}`);
      if (by - (was.start !== null && now.start === was.start ? more : 0)) out.push(`${days(by)} ${by > 0 ? 'later' : 'earlier'}`);
    }
  }
  if (was.who !== now.who) out.push(now.who ? `with ${now.who}` : 'with nobody');
  if (was.minutes !== now.minutes) out.push(now.minutes ? minutesWords(now.minutes) : 'no length');
  return out.join(', ');
}

/** What a try goes by: the name it was given, or what its first change does. */
export function tryName(t: Pick<Trial, 'name' | 'changes'>): string {
  const c = t.changes[0];
  if (t.name || !c) return t.name || 'A new try';
  const day = (iso: string | null) => (iso ? Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000) : null);
  const name = short(c.what, 34);
  switch (c.kind) {
    case 'move': {
      const by = (day(c.to.day) ?? 0) - (day(c.was.day) ?? 0);
      return c.was.day === null || c.to.day === null || !by ? `${name} on other days` : `${name}, ${days(by)} ${by > 0 ? 'later' : 'earlier'}`;
    }
    case 'who': return c.to ? `${name} with ${c.to}` : `${name} with nobody`;
    case 'hours': return `${name}, ${c.to ? minutesWords(c.to) : 'no length'}`;
    case 'drop': return `Without ‘${name}’`;
    case 'add': return `With ‘${name}’`;
    case 'money': return `${name} at ${amountWords(c.to, '')}`; // The try doesn't know the plan's own sign, and a wrong one would mislead.
  }
}

// ── What a change is, for the list shown before it is kept ──

export interface ChangeWords { key: string; what: string; was: string; now: string }
export function changeWords(c: TrialChange, plan: TrialPlan): ChangeWords {
  const at = (key: string) => plan.things.find((t) => t.key === key);
  const day = (iso: string | null) => (iso ? dayName(Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000), plan.today) : 'no day');
  const span = (d: { start: string | null; day: string | null }) => (d.start ? `${day(d.start)} to ${day(d.day)}` : day(d.day));
  const money = (n: number | null) => (n === null ? 'nothing' : amountWords(n, plan.money?.sign ?? '$'));
  switch (c.kind) {
    case 'move': return { key: `${c.key}|move`, what: c.what, was: span(c.was), now: span(c.to) };
    case 'who': return { key: `${c.key}|who`, what: c.what, was: c.was || 'nobody', now: c.to || 'nobody' };
    case 'hours': return { key: `${c.key}|hours`, what: c.what, was: c.was ? minutesWords(c.was) : 'no length', now: c.to ? minutesWords(c.to) : 'no length' };
    case 'drop': return { key: `${c.key}|drop`, what: c.what, was: ((d) => (d ? dayName(d, plan.today) : 'in the plan'))(at(c.key)?.day), now: 'taken out' };
    case 'add': return { key: `${c.key}|add`, what: c.what, was: 'not in the plan', now: [c.day ? span(c) : 'no day', c.who].filter(Boolean).join(', ') };
    case 'money': return { key: `${c.key}|${c.part}`, what: `${c.what}, ${(c.part === 'plan' ? plan.money?.columns.plan : plan.money?.columns.spent)?.toLowerCase() || 'amount'}`, was: money(c.was), now: money(c.to) };
  }
}
