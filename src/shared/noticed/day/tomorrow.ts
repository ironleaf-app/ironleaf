// The next day walked through before stopping tonight: what is on it in order, and what stands in its way. Two things on at
// once, two places with no time to get between them, nobody saying where, something not packed, a step nobody has, a call
// with no time, a start earlier than usual. Each stands on a line of the notes or the calendar. Pure.

import type { CarryChange } from '../../carry';
import { DAY_TO, sortOf } from '../../ahead';
import { freeTimes, timeText } from '../../day-hours';
import { firstName, quoted, type Letter } from '../../letters';
import { addDays } from '../../hub';
import { reminderLine } from '../../reminders';
import { setTaskDue } from '../../tasks';
import type { CalendarEvent } from '../../calendar';
import { aboutTime, clockAt, quote, soonIn, upper } from '../say';
import type { All, From, SeenJob, SeenMeet } from '../types';
import { daysAhead, isMine } from './ahead';
import { likeliest } from '../finders/nobody';
import { thingOf, thingsIn } from './things';

export type Do =
  | { is: 'tick'; label: string; path: string; line: number; text: string }
  /** Something the notes say to bring, with no box to tick: put away for that day. */
  | { is: 'packed'; label: string; key: string }
  | { is: 'put'; label: string; changes: CarryChange[]; did: string }
  | { is: 'letter'; label: string; of: Letter }
  | { is: 'who'; label: string; with: { path: string; line: number; raw: string; words: string; who: string }[] }
  | { is: 'remind'; label: string; line: string; did: string }
  | { is: 'note'; label: string; event: CalendarEvent };
export interface Hitch {
  key: string;
  /** What is wrong, under the thing it is about. */
  words: string;
  /** The same by itself, inside a sentence. */
  short: string;
  /** What it is worth: the clash before the missing note. */
  weight: number;
  from?: From;
  do?: Do;
}
export interface Step {
  key: string;
  /** Minutes past midnight; null for what has no time. */
  at: number | null;
  name: string;
  where: string;
  path?: string;
  line?: number;
  hitches: Hitch[];
}
export interface NextDay {
  day: string;
  /** "tomorrow", "Mon 4 Jan". */
  words: string;
  steps: Step[];
  /** What else is on it, with nothing in its way. */
  also: string[];
  hitches: number;
}

/** Where, without the room: two rooms of one hall are one place. */
const placeOf = (where: string): string => where.toLowerCase().replace(/^(?:at |in )?(?:the )?/, '').split(/[,(;]| - | – /)[0].trim();
const at = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const middle = (of: number[]): number => of.toSorted((a, b) => a - b)[Math.floor((of.length - 1) / 2)];
/** What is usual is only said after six weeks of it, on enough days; and a start is early when it is this much sooner. */
const HABIT = 42;
const DAYS = 5;
const SOONER = 45;
/** Less than this between two places is no time at all. */
const BETWEEN = 15;

/** The next day anybody would think of tonight: tomorrow when there is anything on it or it is worked, else the next one worked. */
function nextDay(all: All, on: (iso: string) => boolean): string | null {
  const { rooms } = daysAhead(all);
  for (let i = 1; i < 5; i++) if (on(rooms[i].iso) || !rooms[i].off) return rooms[i].iso;
  return null;
}
const other = (m: SeenMeet, me: string | null): string[] => m.people.filter((p) => p && !p.includes('@') && p.toLowerCase() !== me?.toLowerCase());

export function walkTomorrow(all: All): NextDay | null {
  const { today, me } = all;
  const onDay = (j: SeenJob, iso: string): boolean => !j.done && !j.reminder && !j.someday && (j.due === iso || j.planned === iso);
  const day = nextDay(all, (iso) => all.meets.some((m) => m.day === iso) || all.jobs.some((j) => isMine(j) && onDay(j, iso)));
  if (!day) return null;
  const words = soonIn(day, today);
  const on = words.replace(/^(?=\p{Lu})/u, 'on ');
  const meets = all.meets.filter((m) => m.day === day);
  const mine = all.jobs.filter((j) => isMine(j) && onDay(j, day) && !j.waitsFor);
  const from = (m: SeenMeet): From | undefined => (m.path ? { path: m.path, title: m.name } : undefined);
  const steps: Step[] = meets.map((m) => ({ key: m.key, at: m.at?.from ?? null, name: m.name, where: m.where, ...(m.path && { path: m.path }), hitches: [] }));
  const stepOf = new Map(steps.map((s) => [s.key, s]));
  const timed = mine.filter((j) => j.time && j.due === day);
  const booked = [...meets.flatMap((m) => (m.at ? [{ from: m.at.from, to: m.at.to }] : [])), ...timed.map((j) => ({ from: at(j.time!), to: at(j.time!) + (j.length ?? 30) }))];
  /** The first time that day nothing else has, from nine. */
  const free = (min: number, after = 9 * 60): number | null => { const f = freeTimes(booked, after, DAY_TO, min)[0]; return f ? Math.ceil(f.from / 5) * 5 : null; };

  // ── Two at once, and two places with no time between ──
  const inOrder = meets.filter((m) => m.at).sort((a, b) => a.at!.from - b.at!.from);
  inOrder.forEach((b, i) => {
    for (const a of inOrder.slice(0, i)) {
      const both = b.at!.from < a.at!.to && (a.ends || b.at!.from - a.at!.from < 30);
      if (both) {
        // The one with fewer people is the easier to move.
        const [pa, pb] = [other(a, me), other(b, me)];
        const move = pb.length && (!pa.length || pb.length <= pa.length) ? { m: b, who: pb[0] } : pa.length ? { m: a, who: pa[0] } : null;
        const to = move && free(move.m.at!.to - move.m.at!.from);
        const same = a.at!.from === b.at!.from;
        stepOf.get(b.key)!.hitches.push({
          key: `clash ${a.key} ${b.key}`, weight: 5, from: from(b) ?? from(a),
          words: same ? `${quote(a.name)} is at the same time` : `${quote(a.name)} is still on until ${clockAt(a.at!.to)}`,
          short: same ? `${quote(a.name, 40)} and ${quote(b.name, 40)} are both at ${clockAt(b.at!.from)}` : `${quote(b.name, 40)} starts before ${quote(a.name, 40)} is over`,
          ...(move && { do: { is: 'letter', label: `Write to ${firstName(move.who)}`, of: { who: move.who, subject: move.m.name, words: `Hi ${firstName(move.who)},\n\n${quoted(move.m.name)} ${on} at ${clockAt(move.m.at!.from)} is at the same time as something else I have to be at. ${to !== null ? `Could we make it ${clockAt(to)} instead?` : 'Could we find another time for it?'}\n\nSorry to move it so late.` } } }),
        });
        continue;
      }
      const gap = b.at!.from - a.at!.to;
      const [pa, pb] = [placeOf(a.where), placeOf(b.where)];
      if (a !== inOrder[i - 1] || !a.ends || gap >= BETWEEN || !pa || !pb || pa === pb || a.join || b.join) continue;
      const who = other(b, me)[0];
      stepOf.get(b.key)!.hitches.push({
        key: `between ${a.key} ${b.key}`, weight: 4, from: from(b) ?? from(a),
        words: `${gap ? `Only ${gap} minutes` : 'No time'} to get here from ${a.where}, where ${quote(a.name)} ends at ${clockAt(a.at!.to)}`,
        short: `there ${gap ? `are ${gap} minutes` : 'is no time'} to get from ${a.where} to ${b.where}`,
        ...(who && { do: { is: 'letter', label: `Write to ${firstName(who)}`, of: { who, subject: b.name, words: `Hi ${firstName(who)},\n\nI’m coming to ${quoted(b.name)} ${on} straight from somewhere else, so I may be a few minutes after ${clockAt(b.at!.from)}. Please start without me if I am.` } } }),
      });
    }
  });

  // ── Nobody said where; nothing written for it ── Only where they usually are said and written.
  const lately = all.meets.filter((m) => m.day < today && other(m, me).length);
  const long = lately.some((m) => m.day <= addDays(today, -HABIT));
  const says = long && lately.length >= 4 && lately.filter((m) => m.where || m.join).length / lately.length >= 0.5;
  const writes = long && lately.length >= 4 && lately.filter((m) => m.path).length / lately.length >= 0.5;
  for (const m of meets) {
    const who = other(m, me);
    const s = stepOf.get(m.key)!;
    if (says && who.length && !m.where && !m.join) s.hitches.push({
      key: `where ${m.key}`, weight: 2, from: from(m), words: 'Nobody has said where it is', short: `nobody has said where ${quote(m.name, 40)} is`,
      do: { is: 'letter', label: `Ask ${firstName(who[0])}`, of: { who: who[0], subject: m.name, words: `Hi ${firstName(who[0])},\n\nWhere are we meeting for ${quoted(m.name)} ${on}${m.at ? ` at ${clockAt(m.at.from)}` : ''}?` } },
    });
    if (writes && who.length && !m.path && m.event) s.hitches.push({ key: `note ${m.key}`, weight: 1, words: 'Nothing is written for it yet', short: `nothing is written for ${quote(m.name, 40)}`, do: { is: 'note', label: 'Start its note', event: m.event } });
  }

  // ── Not packed, printed or charged ──
  const told = new Set<string>();
  const tick = (j: SeenJob): Do => { const v = thingOf(j.words)?.verb; return { is: 'tick', label: v === 'print' ? 'Printed' : v === 'charge' ? 'Charged' : v === 'pack' || v === 'bring' || v === 'take' ? 'Packed' : 'Done', path: j.path, line: j.line, text: j.text }; };
  for (const m of meets) {
    const n = m.path && all.note(m.path);
    if (!n) continue;
    const boxes = new Map(all.jobs.filter((j) => j.path === n.path).map((j) => [j.line, j]));
    for (const t of all.kept(n, (x) => thingsIn(x.text))) {
      const j = boxes.get(t.line);
      const key = `packed ${day} ${n.path} ${t.words}`;
      if (t.box === 'done' || j?.done || (j && !isMine(j)) || (j?.due && j.due > day) || all.left?.(key)) continue;
      if (j) told.add(j.key);
      stepOf.get(m.key)!.hitches.push({ key: `thing ${n.path} ${t.words}`, weight: 3, from: { path: n.path, line: t.line, title: m.name, words: t.words }, words: t.words.replace(/[.\s]+$/, ''), short: `${quote(t.words, 48)} is still to do`, do: j ? tick(j) : { is: 'packed', label: 'Packed', key } });
    }
  }
  const jobStep = (j: SeenJob, hitches: Hitch[]): void => {
    const s = steps.find((x) => x.key === j.key);
    if (s) s.hitches.push(...hitches);
    else steps.push({ key: j.key, at: j.time && j.due === day ? at(j.time) : null, name: j.words, where: '', path: j.path, line: j.line, hitches });
  };
  const fromJob = (j: SeenJob): From => ({ path: j.path, line: j.line, title: all.note(j.path)?.title ?? '', words: j.words });
  // A thing with its own day is needed on that day, wherever it is written.
  const things = meets.length || timed.length ? mine.filter((j) => !told.has(j.key) && !!thingOf(j.words) && !/^(?:sign|return|show)$/.test(thingOf(j.words)!.verb)) : [];
  for (const j of things) told.add(j.key), jobStep(j, [{ key: `thing ${j.path} ${j.words}`, weight: 3, from: fromJob(j), words: 'Still to do before you go', short: `${quote(j.words, 48)} is still to do`, do: tick(j) }]);

  // ── A call with no time; one in the middle of something else ──
  for (const j of mine) {
    if (told.has(j.key)) continue;
    if (!j.time && sortOf(j.words) === 'talk' && /^(?:call|ring|phone)\b/i.test(j.words)) {
      const min = Math.max(15, j.length ?? 15);
      const when = free(min);
      if (when !== null) booked.push({ from: when, to: when + min });
      const next = when === null ? '' : setTaskDue(j.raw, day, timeText(when));
      jobStep(j, [{ key: `call ${j.path} ${j.words}`, weight: 2, from: fromJob(j), words: 'It has no time yet', short: `${quote(j.words, 48)} has no time`, ...(next && next !== j.raw && { do: { is: 'put', label: `Put it at ${clockAt(when!)}`, changes: [{ path: j.path, line: j.line, text: j.raw, next }], did: `It is at ${clockAt(when!)} ${words}.` } }) }]);
      told.add(j.key);
      continue;
    }
    if (!j.time || j.due !== day) continue;
    const start = at(j.time);
    const over = inOrder.find((m) => m.at!.from <= start && m.at!.to > start && (m.ends || start - m.at!.from < 30));
    const when = over ? free(j.length ?? 30, Math.max(9 * 60, start)) ?? free(j.length ?? 30) : null;
    const next = when === null ? '' : setTaskDue(j.raw, day, timeText(when));
    jobStep(j, over ? [{ key: `during ${over.key} ${j.words}`, weight: 4, from: fromJob(j), words: `${quote(over.name)} is on then`, short: `${quote(j.words, 40)} is in the middle of ${quote(over.name, 40)}`, ...(next && next !== j.raw && { do: { is: 'put', label: `Move it to ${clockAt(when!)}`, changes: [{ path: j.path, line: j.line, text: j.raw, next }], did: `Moved to ${clockAt(when!)}.` } }) }] : []);
    told.add(j.key);
  }

  // ── Due, and nobody has it ── In a project where steps do have names.
  for (const p of all.projects) {
    if (p.over || p.resting) continue;
    const every = all.jobs.filter((j) => j.project === p.path && !j.someday && !j.reminder);
    if (every.filter((j) => j.named).length < 2) continue;
    for (const j of every) if (!j.done && !j.named && !j.waitsFor && j.due === day && !told.has(j.key)) {
      told.add(j.key);
      jobStep(j, [{ key: `nobody ${j.path} ${j.words}`, weight: 3, from: fromJob(j), words: `Nobody has it, and it is due ${words}`, short: `nobody has ${quote(j.words, 48)}`, do: { is: 'who', label: 'Say who', with: [{ path: j.path, line: j.line, raw: j.raw, words: j.words, who: likeliest(j, all) }] } }]);
    }
  }

  // ── Earlier than usual ──
  steps.sort((a, b) => (a.at ?? 1e4) - (b.at ?? 1e4) || a.name.localeCompare(b.name));
  const first = steps.find((s) => s.at !== null);
  const begins = new Map<string, number>();
  for (const m of all.meets) if (m.day < today && m.at) begins.set(m.day, Math.min(begins.get(m.day) ?? 1e4, m.at.from));
  const usual = begins.size >= DAYS && [...begins.keys()].some((d) => d <= addDays(today, -HABIT)) ? middle([...begins.values()]) : null;
  // One that is always this early is how that day goes.
  const always = !!first && all.meets.filter((m) => m.day < today && m.at && m.name.toLowerCase() === first.name.toLowerCase() && m.at.from <= first.at! + 15).length >= 2;
  if (first && !always && usual !== null && first.at! < 9 * 60 && usual - first.at! >= SOONER) {
    const wake = Math.max(5 * 60, first.at! - 60);
    first.hitches.push({
      key: `early ${first.key}`, weight: 3, words: `It is ${aboutTime(usual - first.at!)} before your days usually begin`, short: `it begins at ${clockAt(first.at!)}, ${aboutTime(usual - first.at!)} sooner than usual`,
      ...(first.path && { from: { path: first.path, title: first.name } }),
      do: { is: 'remind', label: `Remind me at ${clockAt(wake)}`, line: reminderLine(`${quote(first.name, 80)} is at ${clockAt(first.at!)}`, new Date(`${day}T${timeText(wake)}:00`)), did: `You will be reminded ${words} at ${clockAt(wake)}.` },
    });
  }

  const shown = steps.filter((s) => s.at !== null || s.hitches.length || meets.some((m) => m.key === s.key));
  const n = shown.reduce((t, s) => t + s.hitches.length, 0);
  if (!shown.length && !mine.length) return null;
  return { day, words, steps: shown, also: mine.filter((j) => !shown.some((s) => s.key === j.key) && !told.has(j.key)).map((j) => j.words), hitches: n };
}

/** What stands in its way that nothing else says already: a step nobody has is a line of its own, and only walked past here. */
export const ownHitches = (w: NextDay): Hitch[] => w.steps.flatMap((s) => s.hitches).filter((h) => h.do?.is !== 'who');

/** The most worth seeing of them, in a sentence: "“Tasting” starts before “Council walk” is over, and “Print the plans” is still to do". */
export function hitchWords(w: NextDay, most = 2): string {
  const by = ownHitches(w).toSorted((a, b) => b.weight - a.weight);
  const each = [...new Set(by.map((h) => h.short))];
  const said = each.slice(0, most);
  const more = each.length - said.length;
  return `${upper(said.join(', and '))}${more ? `. ${more === 1 ? 'Another is' : 'The rest are'} in the walk` : ''}.`;
}
