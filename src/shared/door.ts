// Deep work with a door: while the focus timer runs, what arrives waits, except from the people and the meetings that were
// said to be let in. A meeting about to begin is never held, nor a reminder at a time somebody set. Pure, so the pill, the main side and the tests go by the same.

import { FOCUS_DEFAULT, focusLeft, pauseFocus, type FocusClock, type FocusTask } from './focus-timer';
import { sortOf } from './notice-kinds';
import type { UnifiedNotification } from './notifications';

/** A meeting still to come today. */
export interface Soon {
  key: string;
  name: string;
  /** When it begins and ends (ms). */
  at: number;
  ends: number;
  path?: string;
  people: string[];
}
export interface Door {
  clock: FocusClock | null;
  /** People and meetings that may come in, by name. Kept from one time to the next. */
  let: string[];
  /** Somebody opened it for this time: nothing waits. */
  open: boolean;
  soon: Soon[];
  /** When it was last known to be running (ms), so a restart goes on from there. */
  seen: number;
  /** The last focus, while somebody has yet to look at who came. */
  over: { words: string; from: number; to: number } | null;
}
export const NO_DOOR: Door = { clock: null, let: [], open: false, soon: [], seen: 0, over: null };

const MINUTE = 60_000;
/** How long before a meeting it is said. */
export const SAID_BEFORE = 5 * MINUTE;
/** Ironleaf shut for longer than this, and the time in between was not spent on the task. */
const AWAY = 10 * MINUTE;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === 'string';
const names = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter(str).map((x) => x.trim()).filter(Boolean))].slice(0, 40) : []);
/** What was kept, with anything that can't be read left out. */
export function readDoor(v: unknown): Door {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Door>;
  const c = o.clock;
  const t = c?.task as FocusTask | undefined;
  const clock = c && t && str(t.path) && num(t.line) && str(t.text) && str(t.words) && num(c.startedAt) && num(c.minutes) && num(c.pausedMs) && (c.pausedAt === null || num(c.pausedAt))
    ? { task: { path: t.path, line: t.line, text: t.text, words: t.words }, startedAt: c.startedAt, minutes: c.minutes || FOCUS_DEFAULT, pausedAt: c.pausedAt, pausedMs: c.pausedMs } : null;
  const soon = (Array.isArray(o.soon) ? o.soon : []).filter((s) => s && str(s.key) && str(s.name) && num(s.at) && num(s.ends)).slice(0, 40)
    .map((s): Soon => ({ key: s.key, name: s.name, at: s.at, ends: s.ends, people: names(s.people), ...(str(s.path) && { path: s.path }) }));
  const over = o.over && str(o.over.words) && num(o.over.from) && num(o.over.to) ? { words: o.over.words, from: o.over.from, to: o.over.to } : null;
  return { clock, let: names(o.let), open: o.open === true, soon, seen: num(o.seen) ? o.seen : 0, over };
}

/** After a restart: it goes on if that was quick, and else stands paused at when it was last known to run. */
export const cameBack = (d: Door, now: number): Door =>
  d.clock && d.clock.pausedAt === null && d.seen && now - d.seen > AWAY ? { ...d, clock: pauseFocus(d.clock, Math.max(d.clock.startedAt, d.seen)) } : d;

/** Whether what arrives now waits. */
export const isShut = (d: Door, now: number): boolean => !!d.clock && !d.open && d.clock.pausedAt === null && now >= d.clock.startedAt && focusLeft(d.clock, now) > 0;

const plain = (s: string) => s.toLowerCase().replace(/[’']/g, '\'');
/** The words with the name in them as a whole; a person by the first name too, which is how a message is often signed. */
export function namesOne(words: string, name: string): boolean {
  const said = ` ${plain(words).replace(/[^\p{L}\p{N}']+/gu, ' ')} `;
  const whole = plain(name).replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
  if (!whole) return false;
  const [first, ...rest] = whole.split(' ');
  return said.includes(` ${whole} `) || (rest.length === 1 && first.length > 2 && said.includes(` ${first} `));
}
/** A meeting that begins in the next few minutes, or has just begun. */
export const nearOf = (d: Pick<Door, 'soon'>, now: number, before = SAID_BEFORE): Soon | null =>
  d.soon.filter((s) => now >= s.at - before && now < Math.min(s.ends, s.at + SAID_BEFORE)).sort((a, b) => a.at - b.at)[0] ?? null;

/** Whether something that arrives is let in while the door is shut. */
export function mayCome(d: Pick<Door, 'let' | 'soon'>, words: string, now: number): boolean {
  // An hour ahead, since the reminder of a meeting comes well before it.
  if (d.soon.some((s) => now >= s.at - 60 * MINUTE && now < s.ends && namesOne(words, s.name))) return true;
  return d.let.some((name) => namesOne(words, name) || d.soon.some((s) => namesOne(s.name, name) && s.people.some((p) => namesOne(words, p))));
}

/** What somebody or something came with. The rest of the list stands there because of its day, or is Ironleaf's own tidying;
 *  a reminder was said at its time, door or no door. */
const KNOCKS = new Set(['failed', 'answer', 'recording', 'mention', 'team', 'done', 'other']);
/** What came between two times, sorted into who was let in and who knocked; the first to come first. */
export function atDoor<T extends Pick<UnifiedNotification, 'id' | 'category' | 'kind' | 'urgency' | 'title' | 'body' | 'at' | 'undated' | 'read'>>(items: readonly T[], d: Pick<Door, 'let' | 'soon'>, from: number, to: number): { let: T[]; knocked: T[] } {
  const came = items.filter((n) => !n.read && !n.undated && KNOCKS.has(sortOf(n).id) && n.at >= from && n.at <= to).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const inside = new Set(came.filter((n) => mayCome(d, `${n.title} ${n.body}`, n.at)));
  return { let: came.filter((n) => inside.has(n)), knocked: came.filter((n) => !inside.has(n)) };
}
