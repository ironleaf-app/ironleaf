// The plan lists' shared reading (29 Oct 2026, the redesign plan; one set for Today, Tasks, Projects and the
// project page, the plan "One set of plan pieces"): one model of "what's on me", built on
// src/shared/today.ts (isPerson, the day groups) so every screen counts the same way. One status reading
// (statusReading in lib/projectLook.ts: whole words, never substrings) sits behind both pill sizes, and one
// countdown rule behind both date readers (9.2 uplift F4, F57), so the same health or day reads the same on
// every screen. Pure: the screens pass what they already have and draw what comes back.

import { isPerson, type Tone, type WaitingItem } from '../../../../shared/today';
import { isStaleOffset } from '../../../../shared/today-count';
import { formatDue } from '../../../../shared/due-words';
import { ymd } from '../../../../shared/timeline';
import { statusReading, whoPerson } from '../../lib/projectLook';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ── Date pill ────────────────────────────────────────────────────────────────────────────────────────────────

/** How a due day reads on a pill: the one reader (formatDue: late "2 days late"/"Yesterday" attention,
 *  today, tomorrow and weekday with date muted, or no date) — except stale (5 Nov 2026, u3 moving-in):
 *  more than a month late reads as its quiet date, never a red scream. */
export function datePill(offset: number | null, now: Date): { words: string; tone: Tone } {
  if (offset === null) return { words: 'No date', tone: 'none' };
  if (isStaleOffset(offset)) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return { words: `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}`, tone: 'none' };
  }
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const read = formatDue(offset, target, today);
  return { words: read.words, tone: read.tone === 'attention' ? 'bad' : 'none' };
}

// ── Status pill ──────────────────────────────────────────────────────────────────────────────────────────────

/** A health or status in pill words: Off track, At risk, On track, Done or Waiting, with its tone. Null: nothing
 *  to say. The same reading as statusOf below (9.2 uplift F4): one status means one words on every screen. */
export function statusPill(words?: string): { words: string; tone: Tone } | null {
  const w = String(words ?? '').trim();
  if (!w) return null;
  const { state } = statusReading(w);
  if (state === 'done') return { words: 'Done', tone: 'ok' };
  if (state === 'waiting') return { words: 'Waiting', tone: 'none' };
  if (state === 'off-track') return { words: 'Off track', tone: 'bad' };
  if (state === 'at-risk') return { words: 'At risk', tone: 'warn' };
  if (state === 'on-track') return { words: 'On track', tone: 'ok' };
  return { words: w.charAt(0).toUpperCase() + w.slice(1), tone: 'none' };
}

// ── Date pill, timeline days (the project page's reading, kept so its pills read exactly as they did) ─────────

/** Which pill a timeline day gets, against today (timeline days, src/shared/timeline.ts). */
export type DateTone = 'late' | 'today' | 'week' | 'later' | 'none';

/** Which pill a day gets, against today (timeline days). */
export function dateTone(day: number | undefined, today: number): DateTone {
  if (day === undefined) return 'none';
  if (day < today) return 'late';
  if (day === today) return 'today';
  return day - today <= 7 ? 'week' : 'later';
}

/** "3 days late", "Yesterday", "Today", "Tomorrow", "Fri 13 Nov · in 15 days", "No date" (timeline days, the one reader). */
export function dateWords(day: number | undefined, today: number): string {
  if (day === undefined) return 'No date';
  const n = day - today;
  const t = ymd(day);
  const o = ymd(today);
  return formatDue(n, new Date(t.y, t.m, t.d), new Date(o.y, o.m, o.d)).words;
}

// ── Status pill, the project reading (kept so Projects and the project page read exactly as they did) ───────

export type StatusTone = Tone | 'done' | 'waiting';

/** The pill for a health or status word, in the words a person reads (the Projects reading). The same reading
 *  as statusPill above (9.2 uplift F4): one status means one words on every screen. */
export function statusOf(words: string | undefined): { label: string; tone: StatusTone } | null {
  const w = String(words ?? '').trim();
  if (!w) return null;
  const { state } = statusReading(w);
  if (state === 'done') return { label: 'Done', tone: 'done' };
  if (state === 'waiting') return { label: 'Waiting', tone: 'waiting' };
  if (state === 'off-track') return { label: 'Off track', tone: 'bad' };
  if (state === 'at-risk') return { label: 'At risk', tone: 'warn' };
  if (state === 'on-track') return { label: 'On track', tone: 'ok' };
  return { label: w.charAt(0).toUpperCase() + w.slice(1), tone: 'none' };
}

// ── Owner chip ───────────────────────────────────────────────────────────────────────────────────────────────

/** The person a "who" names, as shown on a chip: any leading dash or "from … —" wrapper taken off. */
export function ownerName(who: string | undefined): string {
  return whoPerson((who ?? '').replace(/^—\s*/, '').trim());
}

// ── Today's head ─────────────────────────────────────────────────────────────────────────────────────────────

/** Whether a chip's name is the person themselves (their name, first name, or "me"): no chip then. */
export function isOwnName(name: string | undefined, me: string | null | undefined): boolean {
  const shown = ownerName(name);
  return !!shown && isPerson(shown, me ?? undefined);
}

/** A name as a list shows it: the person's own name never shows on their own items (sweep 032), so theirs
 *  reads as nothing; anyone else's name stays. A job for two shows the other person, never you (t250, 12 Nov 2026:
 *  "Sam and June" hid June too when you are Sam, and showed you when you are June): joint owners split the way the
 *  merge reads them (one-task.ts ownerParts, with whoPerson's "with" and ";" beside it) and only your own parts go.
 *  While `me` is still being read the name stays, and the caller re-renders when it lands (the ProjectPage pattern),
 *  so the person's own chip goes then. */
export function visibleWho(name: string | undefined, me: string | null | undefined): string {
  const shown = (name ?? '').trim();
  if (!shown) return '';
  const parts = shown
    .split(/\s*(?:,|&|\/|\band\b|\+|\bwith\b|;)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    const others = parts.filter((p) => !isPerson(ownerName(p) || p, me ?? undefined));
    if (!others.length) return '';
    if (others.length === parts.length) return shown;
    return others.join(' and ');
  }
  return !isOwnName(shown, me) ? shown : '';
}

// ── Late, folded by project ──────────────────────────────────────────────────────────────────────────────────

// ── Waiting on others, by person ─────────────────────────────────────────────────────────────────────────────

export interface WaitingGroup {
  who: string;
  items: WaitingItem[];
  /** The oldest item's day offset (null: none of them has a day). */
  oldest: number | null;
}

/** Waiting items grouped by person: name, how many, the oldest first. */
export function groupWaiting(waiting: WaitingItem[]): WaitingGroup[] {
  const by = new Map<string, WaitingItem[]>();
  for (const x of waiting) by.set(x.who, [...(by.get(x.who) ?? []), x]);
  return [...by.entries()]
    .map(([who, items]) => ({ who, items, oldest: items.reduce<number | null>((a, x) => (x.offset === null ? a : a === null || x.offset < a ? x.offset : a), null) }))
    .sort((a, b) => (a.oldest ?? Infinity) - (b.oldest ?? Infinity) || b.items.length - a.items.length || a.who.localeCompare(b.who));
}

/** The chase drafted for a person (drafted in the chat, never sent from here). */
export function chaseWords(group: WaitingGroup): string {
  const list = group.items.map((x) => `“${x.what}” (${x.projectName})`).join(', ');
  const oldest = group.oldest === null ? '' : group.oldest < 0 ? `, the oldest ${-group.oldest} ${group.oldest === -1 ? 'day' : 'days'} late` : '';
  return `Draft a short message to ${group.who} asking where these stand${oldest}: ${list}. `;
}

// ── Tasks: whose, and when ───────────────────────────────────────────────────────────────────────────────────

export { cleanTaskWords, splitTaskOwner, taskInfo, taskInfos, type PlanGroup, type TaskInfo } from '../../../../shared/task-info';

/** No-date tasks grouped by project (their note's project, else the note itself), most first. */
export function groupNoDate<T extends { projectName: string | null; title: string }>(items: T[]): { name: string; items: T[] }[] {
  const by = new Map<string, T[]>();
  for (const t of items) {
    const name = t.projectName ?? t.title;
    const list = by.get(name);
    if (list) list.push(t);
    else by.set(name, [t]);
  }
  return [...by.entries()].map(([name, list]) => ({ name, items: list })).sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));
}

// ── One task row (p11 vault-care, Nov 2026: the task lists are "horrible to look at", "just care
// and premium into our software") ─────────────────────────────────────────────────────────────────────────────
// Every task list (the project Tasks tab, the Tasks page, Today rows, meeting actions) reads through these, so
// who and when share one x on every row: tick | title | who | when.

