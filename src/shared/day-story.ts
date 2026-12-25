// The day's story and On this day (3.1 wave C, 9 Dec 2026; ironleaf-wave3.md #7). Under a daily note's head: what
// happened that day, in the order it happened. What was written in the day's note, the notes made, the tasks ticked,
// the meetings held, the notes changed and saved, and the notes that name the day. Drawn from the index (src/main/hub.ts
// buildDay) and from a small journal the app keeps as notes change (src/main/day-story.ts): which tasks went from open
// to ticked, and which notes changed when, so a day's story still holds once a note has changed again since.
// On this day: the same day a month ago and one, two and three years ago, one line each, from that day's note and hub.
// Pure functions only: the main side gathers, the renderer draws.

import { addDays, dateOf, isIsoDay, isoOf } from './hub';

export type StoryKind = 'wrote' | 'met' | 'made' | 'ticked' | 'changed' | 'saved' | 'named';

export const STORY_KINDS: readonly StoryKind[] = ['wrote', 'met', 'made', 'ticked', 'changed', 'saved', 'named'];

/** The words for each kind: a label for its chip and the verb its line starts with. */
export const STORY_WORDS: Record<StoryKind, { label: string; one: string; many: string }> = {
  wrote: { label: 'Wrote', one: 'day note', many: 'day notes' },
  met: { label: 'Met', one: 'meeting', many: 'meetings' },
  made: { label: 'Made', one: 'note', many: 'notes' },
  ticked: { label: 'Ticked', one: 'task', many: 'tasks' },
  changed: { label: 'Changed', one: 'note', many: 'notes' },
  saved: { label: 'Saved', one: 'page', many: 'pages' },
  named: { label: 'Named the day', one: 'note', many: 'notes' },
};

export interface StoryItem {
  kind: StoryKind;
  path: string;
  title: string;
  /** When it happened (ms), when known. */
  at?: number;
  /** A meeting's written time ("14:00"), when it has one and no `at`. */
  time?: string;
  /** A ticked task's words. */
  words?: string;
  /** A ticked task's line in its note. */
  line?: number;
  /** The note's type: property (for its icon). */
  type?: string;
  /** A meeting's people. */
  people?: string[];
}

export interface DayStory {
  iso: string;
  /** Items with a time first, oldest first; then the ones with no time. */
  items: StoryItem[];
  counts: Record<StoryKind, number>;
  /** One sentence: "You made 3 notes, ticked 4 tasks and met twice." Empty: nothing happened. */
  summary: string;
}

/** What the journal keeps for one day. */
export interface JournalDay {
  ticked: { path: string; words: string; line: number; at: number }[];
  changed: { path: string; at: number }[];
  /** Tasks written down that day (src/shared/day-written.ts); absent on days from before they were noted. */
  written?: { path: string; words: string; at: number }[];
}
export type Journal = Record<string, JournalDay>;

/** How many days the journal keeps (a bit over three years, so "three years ago" still has its ticks). */
export const JOURNAL_DAYS = 1200;
/** The most ticks and changes kept for one day. */
const DAY_MAX = 400;

// ── The journal: ticks and changes as notes change ───────────────────────────────────────────────────────────────────

const TASK = /^\s*(?:[-*+]|\d{1,9}[.)])\s+\[(.)\]\s+(.*\S)\s*$/;
const isDone = (mark: string) => mark === 'x' || mark === 'X';
/** A task's words without the marks that move (done day, due day, block id), so a tick that adds "✅ day" still matches. */
export const taskWords = (rest: string): string =>
  rest
    .replace(/(?:✅|📅|⏳|🛫|➕|❌|⏰)\uFE0F?\s*\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?/gu, '')
    .replace(/\s\^[\w-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The tasks ticked between two versions of a note: open (or new) before, ticked after. Each with its line after. */
export function tickedBetween(before: string, after: string): { words: string; line: number }[] {
  const open = new Map<string, number>();
  const doneBefore = new Map<string, number>();
  for (const l of before.split(/\r?\n/)) {
    const m = TASK.exec(l);
    if (!m) continue;
    const w = taskWords(m[2]);
    const map = isDone(m[1]) ? doneBefore : open;
    map.set(w, (map.get(w) ?? 0) + 1);
  }
  const out: { words: string; line: number }[] = [];
  const lines = after.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = TASK.exec(lines[i]);
    if (!m || !isDone(m[1])) continue;
    const w = taskWords(m[2]);
    // Already ticked before (as many times as now): not a new tick.
    const had = doneBefore.get(w) ?? 0;
    if (had > 0) {
      doneBefore.set(w, had - 1);
      continue;
    }
    if (!(open.get(w) ?? 0)) continue; // a line pasted in already ticked is not a tick
    open.set(w, (open.get(w) ?? 0) - 1);
    if (w) out.push({ words: w, line: i });
  }
  return out;
}

/** The journal with one change put in: a note changed at `at`, with the tasks it ticked. Old days fall off. */
export function journalAdd(journal: Journal, change: { path: string; at: number; ticked: { words: string; line: number }[] }): Journal {
  const iso = isoOf(change.at);
  const day: JournalDay = journal[iso] ? { ...journal[iso], ticked: [...journal[iso].ticked], changed: [...journal[iso].changed] } : { ticked: [], changed: [] };
  // One row per note per day for changes: the latest time wins.
  const at = day.changed.findIndex((c) => c.path === change.path);
  if (at >= 0) day.changed[at] = { path: change.path, at: Math.max(day.changed[at].at, change.at) };
  else day.changed.push({ path: change.path, at: change.at });
  for (const t of change.ticked) {
    if (day.ticked.some((x) => x.path === change.path && x.words === t.words)) continue;
    day.ticked.push({ path: change.path, words: t.words.slice(0, 300), line: t.line, at: change.at });
  }
  day.changed = day.changed.slice(-DAY_MAX);
  day.ticked = day.ticked.slice(-DAY_MAX);
  const next: Journal = { ...journal, [iso]: day };
  const cut = addDays(iso, -JOURNAL_DAYS);
  for (const k of Object.keys(next)) if (k < cut) delete next[k];
  return next;
}

/** A journal read from disk, cleaned: anything not in its shape is dropped. */
export function readJournal(raw: unknown): Journal {
  const out: Journal = {};
  if (!raw || typeof raw !== 'object') return out;
  const days = (raw as { days?: unknown }).days;
  if (!days || typeof days !== 'object') return out;
  for (const [iso, d] of Object.entries(days as Record<string, unknown>)) {
    if (!isIsoDay(iso) || !d || typeof d !== 'object') continue;
    const day = d as { ticked?: unknown; changed?: unknown; written?: unknown };
    const ticked = Array.isArray(day.ticked)
      ? day.ticked.filter((t): t is JournalDay['ticked'][number] => !!t && typeof t.path === 'string' && typeof t.words === 'string' && Number.isFinite(t.at)).map((t) => ({ path: t.path, words: t.words, line: Number.isInteger(t.line) ? t.line : 0, at: t.at }))
      : [];
    const changed = Array.isArray(day.changed) ? day.changed.filter((c): c is JournalDay['changed'][number] => !!c && typeof c.path === 'string' && Number.isFinite(c.at)).map((c) => ({ path: c.path, at: c.at })) : [];
    const written = Array.isArray(day.written) ? day.written.filter((t): t is NonNullable<JournalDay['written']>[number] => !!t && typeof t.path === 'string' && typeof t.words === 'string' && Number.isFinite(t.at)).map((t) => ({ path: t.path, words: t.words, at: t.at })) : undefined;
    out[iso] = { ticked, changed, ...(written && { written }) };
  }
  return out;
}

/** The tasks a note says were done on a day ("✅ 2026-12-09", the done-day mark repeating tasks write). */
export function doneOnDay(content: string, iso: string): { words: string; line: number }[] {
  if (!content.includes(iso)) return [];
  const out: { words: string; line: number }[] = [];
  const lines = content.split(/\r?\n/);
  const mark = new RegExp(`✅\\uFE0F?\\s*${iso}`, 'u');
  for (let i = 0; i < lines.length; i++) {
    const m = TASK.exec(lines[i]);
    if (m && isDone(m[1]) && mark.test(lines[i])) out.push({ words: taskWords(m[2]), line: i });
  }
  return out;
}

/** Every task in a note marked done on a day from `from` on ("✅ 2026-12-09"), with that day. */
export function doneSince(content: string, from: string): { iso: string; words: string }[] {
  if (!content.includes('✅')) return [];
  const out: { iso: string; words: string }[] = [];
  for (const line of content.split(/\r?\n/)) {
    const at = /✅\uFE0F?\s*(\d{4}-\d{2}-\d{2})/u.exec(line)?.[1];
    if (!at || at < from || !isIsoDay(at)) continue;
    const m = TASK.exec(line);
    if (m && isDone(m[1])) out.push({ iso: at, words: taskWords(m[2]) });
  }
  return out;
}

// ── The story ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface StoryInput {
  iso: string;
  /** The day's note: its place, whether it is written, when it last changed. */
  daily: { path: string; exists: boolean; at?: number; title?: string };
  meetings: { path: string; title: string; time?: string; attendees?: string[] }[];
  made: { path: string; title: string; at: number; type?: string }[];
  changed: { path: string; title: string; at: number; type?: string }[];
  linked: { path: string; title: string; at: number; type?: string }[];
  saved: { path: string; title: string; at: number; type?: string }[];
  journal?: JournalDay;
  /** Tasks marked done on the day in their own words (doneOnDay), by note. */
  doneMarks?: { path: string; title: string; words: string; line: number }[];
  /** A note's name, for journal rows. */
  titleOf(path: string): string | null;
}

const minutesOf = (time?: string): number | null => {
  const m = time ? /^(\d{1,2}):(\d{2})/.exec(time) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const sameDay = (at: number | undefined, iso: string) => at !== undefined && Number.isFinite(at) && isoOf(at) === iso;

/** One day's story, from the hub's lists and the journal: each note once, in the kind that says most. */
export function buildStory(input: StoryInput): DayStory {
  const { iso } = input;
  const items: StoryItem[] = [];
  const seen = new Set<string>();
  const add = (item: StoryItem) => {
    const key = item.kind === 'ticked' ? `t\n${item.path}\n${item.words}` : item.path;
    if (seen.has(key)) return;
    seen.add(key);
    items.push(item);
  };
  if (input.daily.exists) add({ kind: 'wrote', path: input.daily.path, title: input.daily.title ?? 'The day’s note', ...(sameDay(input.daily.at, iso) ? { at: input.daily.at } : {}) });
  for (const m of input.meetings) {
    const mins = minutesOf(m.time);
    // The meeting's own clock time that day (adding minutes to midnight was an hour out on a clock-change day).
    const day = dateOf(iso);
    const at = mins !== null ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(mins / 60), mins % 60).getTime() : undefined;
    add({ kind: 'met', path: m.path, title: m.title, ...(at !== undefined ? { at } : {}), ...(m.time ? { time: m.time } : {}), ...(m.attendees?.length ? { people: m.attendees.slice(0, 6) } : {}) });
  }
  const ticked = new Map<string, StoryItem>();
  for (const t of input.journal?.ticked ?? []) {
    const title = input.titleOf(t.path);
    if (!title) continue;
    ticked.set(`${t.path}\n${t.words}`, { kind: 'ticked', path: t.path, title, words: t.words, line: t.line, at: t.at });
  }
  for (const t of input.doneMarks ?? []) if (!ticked.has(`${t.path}\n${t.words}`)) ticked.set(`${t.path}\n${t.words}`, { kind: 'ticked', path: t.path, title: t.title, words: t.words, line: t.line });
  for (const n of input.made) add({ kind: 'made', path: n.path, title: n.title, ...(sameDay(n.at, iso) ? { at: n.at } : {}), ...(n.type ? { type: n.type } : {}) });
  for (const n of input.saved) add({ kind: 'saved', path: n.path, title: n.title, ...(sameDay(n.at, iso) ? { at: n.at } : {}), ...(n.type ? { type: n.type } : {}) });
  for (const t of ticked.values()) add(t);
  // Changed: the hub's (last change that day) with the journal's (changed that day, even if changed again since).
  const changed = new Map<string, StoryItem>();
  for (const n of input.changed) changed.set(n.path, { kind: 'changed', path: n.path, title: n.title, at: n.at, ...(n.type ? { type: n.type } : {}) });
  for (const c of input.journal?.changed ?? []) {
    if (changed.has(c.path)) continue;
    const title = input.titleOf(c.path);
    if (title) changed.set(c.path, { kind: 'changed', path: c.path, title, at: c.at });
  }
  for (const c of changed.values()) add(c);
  for (const n of input.linked) add({ kind: 'named', path: n.path, title: n.title, ...(n.type ? { type: n.type } : {}) });
  const timed = items.filter((i) => i.at !== undefined).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const untimed = items.filter((i) => i.at === undefined);
  const counts = Object.fromEntries(STORY_KINDS.map((k) => [k, 0])) as Record<StoryKind, number>;
  for (const i of items) counts[i.kind]++;
  return { iso, items: [...timed, ...untimed], counts, summary: storySummary(counts) };
}

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const times = (count: number) => (count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`);

/** One plain sentence for a day: "You wrote in the day note, made 3 notes, ticked 4 tasks and met twice." */
export function storySummary(c: Record<StoryKind, number>): string {
  const parts: string[] = [];
  if (c.wrote) parts.push('wrote in the day note');
  if (c.met) parts.push(`met ${times(c.met)}`);
  if (c.made) parts.push(`made ${n(c.made, 'note', 'notes')}`);
  if (c.ticked) parts.push(`ticked ${n(c.ticked, 'task', 'tasks')}`);
  if (c.saved) parts.push(`saved ${n(c.saved, 'page', 'pages')}`);
  if (c.changed) parts.push(`changed ${n(c.changed, 'note', 'notes')}`);
  if (!parts.length) return c.named ? `${n(c.named, 'note names', 'notes name')} this day.` : '';
  const said = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `You ${said}.`;
}

// ── On this day ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface PastDayRef {
  key: 'month' | 'year1' | 'year2' | 'year3';
  label: string;
  iso: string;
}

/** The days to look back on from a day: a month ago, then one, two and three years ago. A day that month or year
 *  doesn't have (31 March a month back, 29 February) falls on the month's last day. */
export function pastDays(iso: string): PastDayRef[] {
  if (!isIsoDay(iso)) return [];
  const d = dateOf(iso);
  const back = (months: number): string => {
    const first = new Date(d.getFullYear(), d.getMonth() - months, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return isoOf(new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last)));
  };
  return [
    { key: 'month', label: 'A month ago', iso: back(1) },
    { key: 'year1', label: 'A year ago', iso: back(12) },
    { key: 'year2', label: 'Two years ago', iso: back(24) },
    { key: 'year3', label: 'Three years ago', iso: back(36) },
  ];
}

export interface PastDay extends PastDayRef {
  /** That day's note, when written, with its first line worth reading. */
  daily?: { path: string; line: string };
  /** A few things from that day's story (meetings first), and how much happened. */
  items: { kind: StoryKind; path: string; title: string }[];
  counts: Record<StoryKind, number>;
  summary: string;
}

/** The first line of a note worth showing, whole: past its properties, headings, empty boxes and template prompts
 *  (3.1, 10 Dec 2026: no longer cut with …; the On this day row wraps it, t207). */
export function firstLine(content: string): string {
  const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '');
  for (const raw of body.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || /^#{1,6}\s/.test(l) || /^[-*+]\s*(\[.\]\s*)?$/.test(l) || /^(---|\*\*\*|___|```|>\s*$)/.test(l) || /^<!--/.test(l)) continue;
    const text = l
      .replace(/^[-*+]\s+(\[.\]\s+)?/, '')
      .replace(/^\d+[.)]\s+/, '')
      .replace(/^>\s*/, '')
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, (_m, t: string) => t.split('/').pop() ?? t)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`~]{1,2}([^*_`~]+)[*_`~]{1,2}/g, '$1')
      .trim();
    if (text.length < 2) continue;
    return text;
  }
  return '';
}

/** One look-back day, from its story and its note's words. Null: nothing happened that day. */
export function pastDay(ref: PastDayRef, story: DayStory, dailyText: string | null, dailyPath: string): PastDay | null {
  const line = dailyText !== null ? firstLine(dailyText) : '';
  const rest = story.items.filter((i) => i.kind !== 'wrote' && i.kind !== 'changed');
  const order: StoryKind[] = ['met', 'made', 'saved', 'ticked', 'named'];
  rest.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const has = dailyText !== null || rest.length > 0;
  if (!has) return null;
  return {
    ...ref,
    ...(dailyText !== null ? { daily: { path: dailyPath, line } } : {}),
    items: rest.slice(0, 3).map((i) => ({ kind: i.kind, path: i.path, title: i.kind === 'ticked' && i.words ? i.words : i.title })),
    counts: story.counts,
    // The day's note shows as its own line: the sentence says the rest.
    summary: storySummary({ ...story.counts, wrote: 0 }),
  };
}
