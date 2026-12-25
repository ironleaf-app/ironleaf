// Where a project stands, in words: the sentence under its name and the few words on its row.

import { isFinished } from '../../../../../shared/finished';
import { longDay } from '../../../../../shared/hub';
import { plainText } from '../../../../../shared/plain-text';
import type { ProjectCard } from '../../../../../shared/types';
import { projectBoardDrop, type ProjectBoardColumn } from '../../../../../shared/projects-87';
import { projectStanding, type Standing } from '../../../../../shared/project-standing';
import { isoDay, readDay } from '../../../../../shared/timeline';
import { many } from '../today/say';

/** "Friday 18 December", from a day as the project writes it; words that are not a day stay as they are. */
export function dayWords(text: string | undefined, today: number, weekday = true): string {
  const day = readDay(text, today);
  if (day === null) return text?.trim() ?? '';
  const said = longDay(isoDay(day), isoDay(today));
  return weekday ? said : said.replace(/^\S+ /, '');
}

/** How far off a day is: "in four days", "in seven weeks", "6 days ago". */
export function away(day: number, today: number): string {
  const n = Math.abs(day - today);
  if (n < 2) return n === 0 ? 'today' : day > today ? 'tomorrow' : 'yesterday';
  const words = n < 14 ? `${many(n)} days` : n < 84 ? `${many(Math.round(n / 7))} weeks` : n < 700 ? `${many(Math.round(n / 30.4))} months` : `${many(Math.round(n / 365))} years`;
  return day > today ? `in ${words}` : `${words} ago`;
}

export interface Stand {
  today: number;
  /** The project's own due day, as written. */
  due?: string;
  /** Finished, on hold or only an idea: nothing is expected of it, so nothing is late. */
  resting: boolean;
  open: number;
  late: number;
  /** How many days late the oldest is. */
  oldest: number;
  next?: { what: string; day: number } | null;
}

/** The sentence under a project's name. `late` is said on its own, so the page can colour it and make it a way in. */
export function standSays(s: Stand): { due: string; dueLate: boolean; late: string; rest: string } {
  const day = readDay(s.due, s.today);
  const gone = day !== null && day < s.today;
  const due = s.resting || !s.due?.trim() ? '' : day === null ? `Due ${s.due.trim()}.` : Math.abs(day - s.today) < 2 ? `${gone ? 'It was' : 'It is'} due ${away(day, s.today)}.` : `${gone ? 'It was due' : 'Due'} ${dayWords(s.due, s.today)}, ${away(day, s.today)}.`;
  const late = s.resting || !s.late ? '' : `${many(s.late, true)} ${s.late === 1 ? 'task is' : 'tasks are'} late${s.oldest > 1 && s.late > 1 ? `, the oldest by ${s.oldest} days` : ''}.`;
  const next = !s.resting && s.next && s.next.day !== day ? `Next: ${plainText(s.next.what)}, ${Math.abs(s.next.day - s.today) < 2 ? away(s.next.day, s.today) : longDay(isoDay(s.next.day), isoDay(s.today))}.` : '';
  const open = s.open ? (s.resting ? `${many(s.open, true)} ${s.open === 1 ? 'task is' : 'tasks are'} still open.` : s.late ? '' : `${many(s.open, true)} ${s.open === 1 ? 'task' : 'tasks'} to do, none late.`) : s.resting ? '' : 'Nothing left to do is written down.';
  return { due, dueLate: gone && !s.resting, late, rest: [open, next].filter(Boolean).join(' ') };
}

/** How a project stands: what its person last said, unless that was all well and its dates say otherwise. */
export function stands(p: { status?: string; health?: string }, late: { overdue: boolean; lateMine?: number }): Omit<Standing, 'words'> & { words: string } {
  const said = projectStanding(p);
  if (said.words !== 'On track' && said.words !== 'Active') return said;
  return projectStanding({ ...p, ...late });
}

/** A project's standing on a list: on hold, at risk, past its day. */
export function cardStanding(c: ProjectCard, today: number): ReturnType<typeof stands> {
  const day = readDay(c.due, today);
  return stands(c, { overdue: day !== null && day < today, lateMine: c.lateMine });
}

export type Group = 'look' | 'well' | 'hold' | 'done';
export function cardGroup(c: ProjectCard, today: number): Group {
  if (isFinished(c.status)) return 'done';
  const s = cardStanding(c, today);
  return !s.open ? 'hold' : s.tone === 'warn' || s.tone === 'bad' ? 'look' : 'well';
}

export type BoardBy = 'health' | 'status' | 'owner';
export const HOLD = 'on hold';
export const NOBODY = 'Nobody yet';
export const LANES: Record<'health' | 'status', [string, string][]> = {
  health: [['off-track', 'Off track or late'], ['at-risk', 'At risk'], ['on-track', 'On track'], [HOLD, 'On hold'], ['done', 'Finished']],
  status: [['idea', 'Idea'], ['planning', 'Planning'], ['active', 'Under way'], [HOLD, 'On hold'], ['done', 'Finished']],
};
const STAGES: [string, RegExp][] = [['idea', /\bidea\b/i], ['planning', /\bplan(ning)?\b/i], [HOLD, /\bhold\b|\bpause[ds]?\b/i]];

/** The lane of the board a project sits in. */
export function laneOf(c: ProjectCard, by: BoardBy, today: number): string {
  if (by === 'owner') return c.owner?.trim() || NOBODY;
  if (isFinished(c.status)) return 'done';
  if (by === 'status') return STAGES.find(([, re]) => re.test(c.status ?? ''))?.[0] ?? 'active';
  if (cardGroup(c, today) === 'hold') return HOLD;
  const { tone } = cardStanding(c, today);
  return tone === 'bad' ? 'off-track' : tone === 'warn' ? 'at-risk' : 'on-track';
}

/** What moving a project to a lane writes in its page, and what is said of it: the lane it really lands in. */
export function toLane(c: ProjectCard, by: BoardBy, lane: string, today: number): { sets: { field: 'owner' | 'status' | 'health'; value: string | null }[]; says?: string } {
  if (by === 'owner') return { sets: [{ field: 'owner', value: lane === NOBODY ? null : lane }] };
  const name = (id: string) => LANES[by].find(([x]) => x === id)![1];
  if (by === 'status' || lane === HOLD) return { sets: [{ field: 'status', value: lane }], says: `${c.name} moved to ${name(lane)}.` };
  const was = laneOf(c, by, today);
  const sets = [...(was === HOLD ? [{ field: 'status' as const, value: 'active' }] : []), ...projectBoardDrop(lane as ProjectBoardColumn, c)];
  // Its tasks are counted again only once it is under way, so nothing is promised about where it lands.
  if (was === HOLD || was === 'done') return { sets, says: `${c.name} is under way.` };
  const lands = laneOf({ ...c, ...Object.fromEntries(sets.map((e) => [e.field, e.value])) }, by, today);
  return { sets, says: lands === lane ? `${c.name} moved to ${name(lane)}.` : `Written down as ${name(lane).toLowerCase()}. ${c.name} sits under ${name(lands)} until nothing on it is late.` };
}
