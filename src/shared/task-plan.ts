// Planning marks on a task line (3.1, 9 Dec 2026): repeats, start and planned days, Someday, a rough length and the
// time spent on it. Every mark is the plain Markdown the common community task format already reads, so a note
// stays the same note in either app:
//   🔁 every week            repeats (also "every weekday", "every 2 days", "every month on the 1st", "… when done")
//   🛫 2026-12-10            starts that day: kept off Today and Late until then
//   ⏳ 2026-12-09            planned for that day (Plan my day writes it): shown under Today from that day
//   #someday                 some day, not now: kept off Today
//   ⏱ 45m                    a rough length (1h, 1h30m): Today's day plan adds them up
//   [spent:: 25m]            time spent on it (the focus timer adds to it)
// Ticking a repeating task writes the next one on the line above with its days moved on, and marks this one done
// with "✅ <today>", as that format does.
//
// Pure, with no imports from the hub (src/shared/hub.ts reads these marks for Today): the tests check it
// (tests/task-plan.test.mjs).

import { TASK_LINE } from './markdown';
import { nextOccurrence, parseRepeat, type Repeat } from './reminders';
import { isWaiting } from './task-deps';

const pad = (n: number) => String(n).padStart(2, '0');
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateAt = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0);
};
const realDay = (iso: string | undefined | null): iso is string => !!iso && ISO.test(iso) && isoOf(dateAt(iso)) === iso;
const plusDays = (iso: string, n: number) => {
  const d = dateAt(iso);
  return isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12));
};
const between = (a: string, b: string) => Math.round((dateAt(b).getTime() - dateAt(a).getTime()) / 86_400_000);

// ── Repeats ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A repeat mark's words: from 🔁 to the next mark, tag, link, field or block id. */
const REPEAT_MARK = /\s*🔁️?\s*(every\b[^📅⏳🛫➕✅❌⏱#^[\]]*)/u;

export interface TaskRepeat {
  /** The repeat itself (src/shared/reminders.ts reads the words), or a monthly one on a day of the month. */
  rule: Repeat;
  /** "every month on the 1st": that day of the month (-1: the last day). */
  monthDay?: number;
  /** "… when done": the next one is counted from the day it was ticked, not its own day. */
  whenDone: boolean;
  /** The words as written ("every week"). */
  words: string;
}

const ORDINAL = /^(\d{1,2})(?:st|nd|rd|th)?$/;

/** The repeat a task's words carry (🔁 every …), or null. */
export function readTaskRepeat(text: string): TaskRepeat | null {
  const m = REPEAT_MARK.exec(text);
  if (!m) return null;
  const words = m[1].replace(/\s+/g, ' ').trim();
  let rest = words.toLowerCase().replace(/[.,;]$/, '');
  const whenDone = /\s+when done$/.test(rest);
  if (whenDone) rest = rest.replace(/\s+when done$/, '');
  const month = /^every (?:(\d{1,3}|other) )?months? on the (\S+)(?: day)?$/.exec(rest);
  if (month) {
    const every = month[1] === 'other' ? 2 : month[1] ? Number(month[1]) : 1;
    const day = month[2] === 'last' ? -1 : ORDINAL.exec(month[2]) ? Number(ORDINAL.exec(month[2])![1]) : NaN;
    if (!(every >= 1) || !(day === -1 || (day >= 1 && day <= 31))) return null;
    return { rule: { unit: 'month', every }, monthDay: day, whenDone, words };
  }
  // "every week on Monday" (the community format’s own words) is "every Monday".
  const weekOn = /^every (?:(\d{1,3}) )?weeks? on (.+)$/.exec(rest);
  if (weekOn) rest = weekOn[1] && weekOn[1] !== '1' ? `every ${weekOn[1]} weeks on ${weekOn[2]}` : `every ${weekOn[2]}`;
  const rule = parseRepeat(rest);
  return rule ? { rule, whenDone, words } : null;
}

/** Short words for a repeat badge ("Weekly", "Weekdays", "Every 2 days", "Monthly"). */
export function repeatBadge(r: TaskRepeat): string {
  const { unit, every, days } = r.rule;
  if (unit === 'weekday') return 'Weekdays';
  if (r.monthDay !== undefined) return every === 1 ? 'Monthly' : `Every ${every} months`;
  if (unit === 'week' && days?.length) {
    const names = days.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ');
    return every === 1 ? `Every ${names}` : `Every ${every} wks, ${names}`;
  }
  if (every === 1) return ({ day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' } as Record<string, string>)[unit] ?? 'Repeats';
  if (unit === 'week' && every === 2) return 'Fortnightly';
  return `Every ${every} ${unit}s`;
}

/** The next day a repeat comes round strictly after `from` (YYYY-MM-DD). */
export function nextRepeatDay(r: TaskRepeat, from: string): string {
  if (r.monthDay !== undefined) {
    const f = dateAt(from);
    for (let k = 0; k < 400; k++) {
      if (k % r.rule.every !== 0) continue;
      const first = new Date(f.getFullYear(), f.getMonth() + k, 1, 12);
      const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12).getDate();
      const day = r.monthDay === -1 ? last : Math.min(r.monthDay, last);
      const iso = isoOf(new Date(first.getFullYear(), first.getMonth(), day, 12));
      if (iso > from) return iso;
    }
    return from;
  }
  const start = dateAt(from);
  return isoOf(nextOccurrence(r.rule, start, start.getTime()));
}

// ── Days on a line ───────────────────────────────────────────────────────────────────────────────────────────────────

const DAY_MARK = (mark: string) => new RegExp(`(${mark})\\uFE0F?\\s*(\\d{4}-\\d{2}-\\d{2})`, 'u');
const DUE_MARK = DAY_MARK('📅');
const SCHEDULED_MARK = DAY_MARK('⏳');
const START_MARK = DAY_MARK('🛫');
const DONE_MARK = /\s*✅️?\s*\d{4}-\d{2}-\d{2}/gu;
const CANCELLED_MARK = /\s*❌️?\s*\d{4}-\d{2}-\d{2}/gu;
const SOMEDAY = /(^|[\s(])#someday(?![\p{L}\p{N}_/-])/iu;

const dayOf = (re: RegExp, text: string): string | null => {
  const m = re.exec(text);
  return m && realDay(m[2]) ? m[2] : null;
};

export interface TaskPlan {
  repeat: TaskRepeat | null;
  /** 🛫: the day it starts. */
  start: string | null;
  /** ⏳: the day it is planned for. */
  scheduled: string | null;
  /** #someday. */
  someday: boolean;
  /** ⏱: rough length in minutes. */
  length: number | null;
  /** [spent:: …]: minutes spent so far. */
  spent: number | null;
}

/** A task's planning marks (the words after its box, or the whole line). */
export function readTaskPlan(text: string): TaskPlan {
  return {
    repeat: text.includes('🔁') ? readTaskRepeat(text) : null,
    start: dayOf(START_MARK, text),
    scheduled: dayOf(SCHEDULED_MARK, text),
    someday: SOMEDAY.test(text),
    length: readLength(text),
    spent: readSpent(text),
  };
}

/** Whether Today and Late leave a task out for now: it starts or is planned for a later day, or it is for some day. */
export function heldBack(text: string, today: string): boolean {
  const p = readTaskPlan(text);
  if (p.someday) return true;
  if (p.start && p.start > today) return true;
  if (p.scheduled && p.scheduled > today) return true;
  // 3.1 wave B (#5): waiting on an open task ("⛔ id") keeps it off Today until that one is done.
  if (isWaiting(text)) return true;
  return false;
}

/** Whether a task is planned for today or before (⏳), so Today lists it under Today though it has no due day. */
export function plannedBy(text: string, today: string): boolean {
  const s = dayOf(SCHEDULED_MARK, text);
  return !!s && s <= today && !SOMEDAY.test(text);
}

/** Where a line's own end is: before a block id ("^abc123") at its end, so that stays last. */
function endOf(line: string): number {
  const m = /\s\^[A-Za-z0-9-]+\s*$/.exec(line);
  return m ? m.index : line.replace(/\s+$/, '').length;
}

/** A mark put at the end of a line's words (before a block id), replacing the one there. */
function putMark(line: string, find: RegExp, mark: string | null): string {
  const g = new RegExp(`\\s*${find.source}`, find.flags.includes('g') ? find.flags : `${find.flags}g`);
  let out = line.replace(g, '');
  if (!mark) return out.replace(/\s+$/, '');
  const at = endOf(out);
  out = `${out.slice(0, at).replace(/\s+$/, '')} ${mark}${out.slice(at)}`;
  return out.replace(/\s+$/, '');
}

/** A task line planned for a day ("⏳ 2026-12-09"), or with that mark taken off (null). Someday comes off when a day is
 *  set: a planned task is no longer some day. */
export function setScheduled(line: string, iso: string | null): string {
  if (!TASK_LINE.test(line) || (iso && !realDay(iso))) return line;
  const out = putMark(line, /⏳️?\s*\d{4}-\d{2}-\d{2}/u, iso ? `⏳ ${iso}` : null);
  return iso ? setSomeday(out, false) : out;
}

/** A task line given a start day ("🛫 2026-12-10"), or with it taken off (null). */
export function setStart(line: string, iso: string | null): string {
  if (!TASK_LINE.test(line) || (iso && !realDay(iso))) return line;
  return putMark(line, /🛫️?\s*\d{4}-\d{2}-\d{2}/u, iso ? `🛫 ${iso}` : null);
}

/** A task line moved to Someday (#someday, its planned day taken off) or back (the tag taken off). */
export function setSomeday(line: string, on: boolean): string {
  const m = TASK_LINE.exec(line);
  if (!m) return line;
  if (on) {
    if (SOMEDAY.test(m[4])) return line;
    return putMark(putMark(line, /⏳️?\s*\d{4}-\d{2}-\d{2}/u, null), /#someday(?![\p{L}\p{N}_/-])/iu, '#someday');
  }
  // Only the words after the box are tidied, so an indented subtask keeps its indent.
  const words = m[4].replace(/\s*(^|[\s(])#someday(?![\p{L}\p{N}_/-])/giu, '$1').replace(/\s{2,}/g, ' ').trim();
  return m[1] + m[2] + m[3] + words;
}

/** A task line set to repeat ("🔁 every week"), or with its repeat taken off (null). Words that are not a repeat
 *  leave the line as it was. */
export function setRepeat(line: string, words: string | null): string {
  if (!TASK_LINE.test(line)) return line;
  const said = words?.replace(/\s+/g, ' ').trim().replace(/^🔁\s*/u, '') ?? '';
  if (said && !readTaskRepeat(`🔁 ${said}`)) return line;
  const at = REPEAT_MARK.exec(line);
  const off = at ? (line.slice(0, at.index) + line.slice(at.index + at[0].length)).replace(/\s+$/, '') : line;
  return said ? putMark(off, /🔁\uFE0F?(?!)/u, `🔁 ${said}`) : off;
}

// ── Lengths and time spent ───────────────────────────────────────────────────────────────────────────────────────────

const LENGTH_BODY = '(\\d{1,3})\\s*(h|hr|hrs|hours?|m|min|mins|minutes?)(?:\\s*(\\d{1,2})\\s*(?:m|min|mins|minutes?))?';
const LENGTH_MARK = new RegExp(`⏱\\uFE0F?\\s*${LENGTH_BODY}(?![\\p{L}])`, 'iu');
const SPENT_FIELD = /\[spent::\s*([^\]]*)\]/iu;

/** Minutes in "45m", "1h", "1h30m", "2 hours", "90 min" (null: not a length; a task's length is at most a day, time
 *  spent on it adds up past that). */
export function readMinutes(text: string, max = 24 * 60): number | null {
  const m = new RegExp(`^\\s*${LENGTH_BODY}\\s*$`, 'iu').exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  const hours = /^h/i.test(m[2]);
  const total = hours ? n * 60 + Number(m[3] ?? 0) : n;
  return total > 0 && total <= max ? total : null;
}

/** Minutes written short: "25m", "1h", "1h30m". */
export function minutesText(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h}h${r ? `${r}m` : ''}` : `${r}m`;
}

/** The same, for a person: "25 min", "1 hr", "1 hr 30 min". */
export function minutesWords(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h} hr${r ? ` ${r} min` : ''}` : `${r} min`;
}

/** A task's rough length (⏱ 45m) in minutes, or null. */
export function readLength(text: string): number | null {
  const m = LENGTH_MARK.exec(text);
  return m ? readMinutes(m[0].replace(/^⏱️?/u, '')) : null;
}

/** A task line with its rough length set ("⏱ 45m"), or taken off (null). */
export function setLength(line: string, minutes: number | null): string {
  if (!TASK_LINE.test(line)) return line;
  return putMark(line, LENGTH_MARK, minutes && minutes > 0 ? `⏱ ${minutesText(minutes)}` : null);
}

/** Minutes spent so far ([spent:: 1h5m]), or null. */
export function readSpent(text: string): number | null {
  const m = SPENT_FIELD.exec(text);
  return m ? readMinutes(m[1], Infinity) : null;
}

/** A task line with more time spent on it: the [spent:: …] field added to (or written). */
export function addSpent(line: string, minutes: number): string {
  if (!TASK_LINE.test(line) || !(minutes >= 1)) return line;
  const total = (readSpent(line) ?? 0) + Math.round(minutes);
  return putMark(line, SPENT_FIELD, `[spent:: ${minutesText(total)}]`);
}

// ── Ticking a repeating task ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * A repeating task ticked on `today`: the next one (the line above, open, its 📅 ⏳ 🛫 days moved on together, no ✅,
 * no time spent, no block id) and this one done ("[x]", "✅ today"). Its days move from its due day (else planned,
 * else start day) to the next time the repeat comes round; "when done" counts from today instead. A repeating task
 * with no day at all gets a due day: the next time after today. Null: not a repeating open task.
 */
export function rollRepeatingTask(line: string, today: string): { next: string; done: string } | null {
  const m = TASK_LINE.exec(line);
  if (!m || !realDay(today)) return null;
  const words = m[4];
  if (m[2] !== ' ' && m[2] !== '/') return null;
  const r = readTaskRepeat(words);
  if (!r) return null;
  const due = dayOf(DUE_MARK, words);
  const scheduled = dayOf(SCHEDULED_MARK, words);
  const start = dayOf(START_MARK, words);
  const base = due ?? scheduled ?? start;
  const nextDay = nextRepeatDay(r, r.whenDone || !base ? today : base);
  let next = `${m[1]} ${m[3]}${words}`;
  if (base) {
    const shift = between(base, nextDay);
    for (const re of [DUE_MARK, SCHEDULED_MARK, START_MARK]) {
      const g = new RegExp(re.source, 'gu');
      next = next.replace(g, (all, mark: string, iso: string) => (realDay(iso) ? `${mark} ${plusDays(iso, shift)}` : all));
    }
  } else {
    next = putMark(next, /📅️?\s*\d{4}-\d{2}-\d{2}/u, `📅 ${nextDay}`);
  }
  next = next.replace(DONE_MARK, '').replace(CANCELLED_MARK, '').replace(new RegExp(`\\s*${SPENT_FIELD.source}`, 'iu'), '');
  next = next.replace(/\s\^[A-Za-z0-9-]+\s*$/, '').replace(/\s+$/, '');
  const ticked = `${m[1]}x${m[3]}${words}`;
  const done = putMark(ticked.replace(DONE_MARK, ''), /✅️?\s*\d{4}-\d{2}-\d{2}/u, `✅ ${today}`);
  return { next, done };
}

/** The lines of a note with the repeating task at `n` ticked: the next one written above it. Null: not one. */
export function tickRepeatingIn(lines: string[], n: number, today: string): { lines: string[]; n: number; nextDay: string | null } | null {
  const rolled = rollRepeatingTask(lines[n] ?? '', today);
  if (!rolled) return null;
  const out = [...lines.slice(0, n), rolled.next, rolled.done, ...lines.slice(n + 1)];
  const nd = dayOf(DUE_MARK, rolled.next) ?? dayOf(SCHEDULED_MARK, rolled.next) ?? dayOf(START_MARK, rolled.next);
  return { lines: out, n: n + 1, nextDay: nd };
}

const sameTask = (a: string, b: string) => {
  const strip = (s: string) =>
    (TASK_LINE.exec(s)?.[4] ?? '')
      .replace(/(?:📅|⏳|🛫|✅|❌)️?\s*\d{4}-\d{2}-\d{2}/gu, '')
      .replace(SPENT_FIELD, '')
      .replace(/\s\^[A-Za-z0-9-]+\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  return strip(a) === strip(b);
};

/** The words a repeating task's line has once ticked on `today` (to find it again for Undo), or null. */
export function repeatDoneText(text: string, today: string): string | null {
  const rolled = rollRepeatingTask(`- [ ] ${text}`, today);
  return rolled ? (TASK_LINE.exec(rolled.done)?.[4] ?? null) : null;
}

/** Undo for a repeating tick: the next one above taken away and this one open again (its ✅ off). Null: the line
 *  isn't a ticked repeating task with its next one above it. */
export function untickRepeatingIn(lines: string[], n: number): { lines: string[]; n: number } | null {
  const m = TASK_LINE.exec(lines[n] ?? '');
  if (!m || !/[xX]/.test(m[2]) || !readTaskRepeat(m[4])) return null;
  const above = TASK_LINE.exec(lines[n - 1] ?? '');
  if (!above || above[2] !== ' ' || !sameTask(lines[n - 1], lines[n])) return null;
  const reopened = `${m[1]} ${m[3]}${m[4]}`.replace(DONE_MARK, '').replace(/\s+$/, '');
  return { lines: [...lines.slice(0, n - 1), reopened, ...lines.slice(n + 1)], n: n - 1 };
}

// ── Plain words in Quick add ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * A repeat said in plain words at the end of what was typed ("Water the plants every Monday", "Pay rent every month
 * on the 1st", "Stand-up every weekday") written as its mark: "Water the plants 🔁 every Monday". Words with a mark
 * already, or no repeat said, come back unchanged.
 */
export function repeatFromWords(text: string): { text: string; repeat: TaskRepeat | null } {
  if (text.includes('🔁')) return { text, repeat: readTaskRepeat(text) };
  const m = /\s+((?:every|each)\s+.+?|daily|weekly|fortnightly|monthly|yearly)\s*$/i.exec(text);
  if (!m) return { text, repeat: null };
  const single: Record<string, string> = { daily: 'every day', weekly: 'every week', fortnightly: 'every fortnight', monthly: 'every month', yearly: 'every year' };
  const said = single[m[1].toLowerCase()] ?? m[1].replace(/^each\b/i, 'every');
  const r = readTaskRepeat(`🔁 ${said}`);
  if (!r) return { text, repeat: null };
  const words = said;
  return { text: `${text.slice(0, m.index).trim()} 🔁 ${words}`, repeat: r };
}

// ── The day's load ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Minutes the day's tasks add up to (a task with no length counts `guess` minutes), and whether that is more than
 *  the hours given for the day. */
export function dayLoad(texts: readonly string[], hoursForDay: number, guess = 30): { minutes: number; unsized: number; tooFull: boolean; over: number } {
  let minutes = 0;
  let unsized = 0;
  for (const t of texts) {
    const l = readLength(t);
    if (l) minutes += l;
    else {
      unsized++;
      minutes += guess;
    }
  }
  const cap = Math.max(0, hoursForDay) * 60;
  return { minutes, unsized, tooFull: minutes > cap, over: Math.max(0, minutes - cap) };
}
