// All your notes as they were at the end of any day, from the times and authors of the copies Earlier versions keeps and
// the files' own dates (src/main/parts/story-copies.ts gathers them). Worked out here, on the page, so the scale can be
// dragged without asking for anything. What isn't known is its own answer: "was here, words not kept". Pure.

import { addDays, dateOf, daysApart, findTasks, isoOf, taskDue } from './hub';
import { taskWords } from './day-story';
import { along } from './pace';
import { isFinished } from './finished';
import { calendarDayOf, readDay } from './days';
import { isProjectText, parseProject } from './project-file';
import { plural } from './words';

/** Something to do, for as long as its note said so. */
export interface Todo {
  words: string;
  due?: string;
  from: number;
  /** When it was ticked or taken out. */
  to?: number;
  end?: 'done' | 'gone';
  /** What it said before, and until when. Oldest first. */
  was?: { to: number; words: string; due?: string }[];
}

/** A thing to do as it was put at a moment. */
export const todoThen = (todo: Todo, t: number): { words: string; due?: string } => todo.was?.find((w) => w.to > t) ?? todo;

/** How a project stood, from one copy of its page on. */
export interface Stood {
  at: number;
  status?: string;
  health?: string;
  done: number;
  open: number;
  part: number | null;
  due?: string;
  /** Its dates still to come, as days. */
  dates: { what: string; day: string }[];
}

export interface Kept {
  path: string;
  title: string;
  /** In your notes now. */
  here: boolean;
  /** When it was made, as far as its file and its copies say. */
  made: number;
  /** When its file last changed; for one that is gone, its last copy. */
  changed: number;
  /** When it was seen to be gone. */
  went?: number;
  /** The copies: when each was kept, by whom (a place in `authors`; -1 not known) and how many words were new in it.
   *  Oldest first. */
  at: number[];
  by: number[];
  words: number[];
  /** The copies that say just what the note says now. */
  same: number[];
  /** Its opening words, and from when on. */
  said: [number, string][];
  todos: Todo[];
  stood?: Stood[];
  /** The project it belongs to. */
  of?: string;
  /** What it was called, and until when. Oldest first. */
  names?: [number, string][];
}

export interface Library {
  notes: Kept[];
  authors: string[];
  /** How long copies are kept, and how often. */
  keep: { days: number; minutes: number };
  /** Copies still being read for the first time. */
  reading?: { done: number; of: number };
}

export type State = 'same' | 'changed' | 'gone' | 'unkept' | 'new';

export interface Then {
  note: Kept;
  state: State;
  /** Which copy has its words; -1: the note as it is now. */
  copy: number;
}

/** The last place in a rising list that is no later than `t`; -1 when all are later. */
export function upTo(list: readonly number[], t: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** The last moment of a day. */
export const endOf = (iso: string): number => dateOf(addDays(iso, 1)).getTime() - 1;

/** One note at a moment; null when it wasn't there then and isn't now. */
export function noteThen(note: Kept, t: number): Then | null {
  const copy = upTo(note.at, t);
  if (!note.here) {
    // On the day it went it still shows, so it can be found by going to that day.
    return copy < 0 || t > endOf(isoOf(note.went ?? note.changed)) ? null : { note, state: 'gone', copy };
  }
  if (note.changed <= t) return { note, state: 'same', copy: -1 };
  if (copy >= 0) return { note, state: note.same.includes(copy) ? 'same' : 'changed', copy };
  return { note, state: note.made <= t ? 'unkept' : 'new', copy: -1 };
}

/** What was written on a day, as far as the copies show. */
export interface Written {
  words: number;
  notes: number;
}

/** What was written on each day, from the copies kept that day. */
export function writtenOn(lib: Library, within: (n: Kept) => boolean = () => true): Map<string, Written> {
  const out = new Map<string, Written>();
  for (const n of lib.notes) {
    if (!within(n)) continue;
    let day = '';
    let ends = 0;
    n.at.forEach((t, i) => {
      if (t >= ends || !day) {
        day = isoOf(t);
        ends = endOf(day) + 1;
        const d = out.get(day) ?? { words: 0, notes: 0 };
        d.notes++;
        out.set(day, d);
      }
      out.get(day)!.words += n.words[i];
    });
  }
  return out;
}

/** The first day Rewind has any words for; today when it has none. */
export const firstKept = (lib: Library, today: string): string => {
  let first = Infinity;
  for (const n of lib.notes) if (n.at[0] < first) first = n.at[0];
  return first === Infinity ? today : isoOf(first);
};

export interface TodoThen {
  note: Kept;
  todo: Todo;
  now: 'open' | 'done' | 'gone';
}
export interface ProjectThen {
  note: Kept;
  then: Stood;
  now: Stood | null;
}

export interface Day {
  iso: string;
  t: number;
  all: Then[];
  count: Record<State, number>;
  /** How many there were then. */
  notes: number;
  todos: TodoThen[];
  projects: ProjectThen[];
}

/** Everything as it was at the end of a day. `within` narrows it to some notes. */
export function asOf(lib: Library, iso: string, within: (n: Kept) => boolean = () => true): Day {
  const t = endOf(iso);
  const out: Day = { iso, t, all: [], count: { same: 0, changed: 0, gone: 0, unkept: 0, new: 0 }, notes: 0, todos: [], projects: [] };
  for (const note of lib.notes) {
    if (!within(note)) continue;
    const then = noteThen(note, t);
    if (!then) continue;
    out.all.push(then);
    out.count[then.state]++;
    if (then.state === 'new') continue;
    out.notes++;
    if (then.state === 'unkept') continue;
    for (const todo of note.todos) if (todo.from <= t && (todo.to === undefined || todo.to > t)) out.todos.push({ note, todo, now: todo.end ?? (note.here ? 'open' : 'gone') });
    const at = note.stood ? upTo(note.stood.map((s) => s.at), t) : -1;
    if (at >= 0) out.projects.push({ note, then: note.stood![at], now: note.here ? note.stood!.at(-1)! : null });
  }
  return out;
}

const num = (n: number) => n.toLocaleString('en-AU');
const some = (n: number, one: string, many = `${one}s`) => (n < 1000 ? plural(n, one, many) : `${num(n)} ${many}`);
const list = (parts: readonly string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);

/** What there was then, and what has become of it, in two sentences. */
export function daySaid(d: Day, today: string): string {
  if (d.iso === today) return `You have ${some(d.notes, 'note')} and ${some(d.todos.length, 'thing')} to do.`;
  const { count, todos } = d;
  // Only the files' dates say so, and notes copied to a new PC can all be as young as the day they were copied.
  if (!d.notes) return count.new ? `By ${count.new === 1 ? 'its file’s date, your note wasn’t' : `their files’ dates, none of your ${some(count.new, 'note')} was`} here yet. Copying notes to another PC can make those dates too new.` : 'There was nothing here yet.';
  const had = `You had ${some(d.notes, 'note')}${todos.length ? ` and ${some(todos.length, 'thing')} to do` : ''}.`;
  const done = todos.filter((x) => x.now === 'done').length;
  const since = [
    count.changed + count.unkept ? `${num(count.changed + count.unkept)} ${count.changed + count.unkept === 1 ? 'note has' : 'have'} changed` : '',
    count.new ? `${num(count.new)} ${count.new === 1 ? 'is' : 'are'} new` : '',
    count.gone ? `${num(count.gone)} ${count.gone === 1 ? 'is' : 'are'} gone` : '',
  ].filter(Boolean);
  if (!since.length && !done) return `${had} Nothing has changed since.`;
  const ticked = done ? `${done === todos.length ? (done === 1 ? 'it is' : 'all of them are') : `${num(done)} of those ${num(todos.length)} ${done === 1 ? 'is' : 'are'}`} done` : '';
  return `${had} Since then ${since.length ? list(since) : ''}${since.length && ticked ? '; ' : ''}${ticked}.`;
}

/** How long ago a day was: "today", "5 days ago", "4 weeks ago", "3 months ago". */
export function agoSaid(iso: string, today: string): string {
  const n = daysApart(iso, today);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n < 14) return `${n} days ago`;
  if (n < 60) return n % 7 ? `${n} days ago` : `${n / 7} weeks ago`;
  return n < 730 ? `${Math.round(n / 30.4)} months ago` : `${Math.floor(n / 365.25)} years ago`;
}

/** A day as typed, always one that has been: "12 nov", "last tuesday", "3 weeks ago", "yesterday". */
export function dayTyped(words: string, today: string): string | null {
  const t = words.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 60);
  const now = dateOf(today);
  if (!t) return null;
  if (t === 'today' || t === 'now') return today;
  if (t === 'yesterday') return addDays(today, -1);
  const ago = /^(?:(\d{1,4}|a|an|one|two|three|four|six)|last|a) ?(day|week|fortnight|month|year)s?(?: ago)?$/.exec(t);
  if (ago) {
    const n = ({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, six: 6 } as Record<string, number>)[ago[1] ?? 'a'] ?? Number(ago[1]);
    if (ago[2] === 'month' || ago[2] === 'year') {
      const d = new Date(now.getFullYear(), now.getMonth() - n * (ago[2] === 'year' ? 12 : 1), 1);
      d.setDate(Math.min(now.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
      return isoOf(d);
    }
    return addDays(today, -n * (ago[2] === 'day' ? 1 : ago[2] === 'week' ? 7 : 14));
  }
  const month = /^([a-z]{3,9})(?: (\d{4}))?$/.exec(t);
  if (month) {
    const first = readDay(`1 ${month[1]}${month[2] ? ` ${month[2]}` : ''}`, now);
    if (first) return isoOf(!month[2] && isoOf(first) > today ? new Date(first.getFullYear() - 1, first.getMonth(), 1) : first);
  }
  const d = readDay(t.replace(/^last /, ''), now);
  if (!d) return null;
  // A day of the week, or a date with no year, is the last one there was.
  let iso = isoOf(d);
  if (iso > today) iso = /\d{4}/.test(t) ? today : /\d/.test(t) ? isoOf(new Date(d.getFullYear() - 1, d.getMonth(), d.getDate())) : addDays(iso, -7 * Math.ceil(daysApart(today, iso) / 7));
  return iso;
}

// ── Read from a note's copies, one after another ──

/** The things to do in a note followed through one more copy of it. Ones that are done or gone stay, with when. */
export function followTodos(was: readonly Todo[], before: string | null, text: string, at: number): Todo[] {
  const open = new Map<string, Todo[]>();
  for (const t of was) if (t.to === undefined) open.get(t.words)?.push(t) ?? open.set(t.words, [t]);
  const ref = new Date(at);
  const next = was.filter((t) => t.to !== undefined);
  const come: Todo[] = [];
  for (const t of findTasks(text, ref)) {
    const words = taskWords(taskDue(t.text, ref).words).slice(0, 300);
    if (!words) continue;
    const had = open.get(words)?.shift();
    if (had) next.push(putAs(had, words, t.due, at));
    else come.push({ words, from: at, ...(t.due && { due: t.due }) });
  }
  const left = [...open.values()].flat();
  if (left.length) {
    const done = doneIn(text, ref);
    const wasDone = before === null ? new Map<string, number>() : doneIn(before, ref);
    for (const t of left) {
      const ticked = (done.get(t.words) ?? 0) > (wasDone.get(t.words) ?? 0);
      if (ticked) done.set(t.words, done.get(t.words)! - 1);
      // One that went as one that reads much like it came is the same one, said another way.
      const again = ticked ? -1 : come.findIndex((c) => near(c.words, t.words));
      if (again >= 0) next.push(putAs(t, come[again].words, come[again].due ?? null, at)), come.splice(again, 1);
      else next.push({ ...t, to: at, end: ticked ? 'done' : 'gone' });
    }
  }
  return [...next, ...come];
}

/** A thing to do that is now put another way, or due another day. */
function putAs(t: Todo, words: string, due: string | null, at: number): Todo {
  if (t.words === words && (t.due ?? null) === due) return t;
  const { due: before, ...rest } = t;
  return { ...rest, words, ...(due && { due }), was: [...(t.was ?? []), { to: at, words: t.words, ...(before && { due: before }) }].slice(-20) };
}

const DONE = /^[\s>]*(?:[-*+]|\d{1,9}[.)])\s+\[[xX]\]\s+(.*)$/;
function doneIn(text: string, ref: Date): Map<string, number> {
  const out = new Map<string, number>();
  if (!/\[[xX]\]/.test(text)) return out;
  for (const line of text.split(/\r?\n/)) {
    const m = DONE.exec(line);
    const words = m && taskWords(taskDue(m[1], ref).words).slice(0, 300);
    if (words) out.set(words, (out.get(words) ?? 0) + 1);
  }
  return out;
}
function near(a: string, b: string): boolean {
  const [x, y] = [a, b].map((s) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []));
  let same = 0;
  for (const w of x) if (y.has(w)) same++;
  const few = Math.min(x.size, y.size);
  return few > 1 && (same === few || (2 * same) / (x.size + y.size) >= 0.6);
}

/** How a project's page says it stands; null when the words aren't a project's. */
export function stoodIn(text: string, path: string, at: number): Stood | null {
  if (!/^type:/m.test(text.slice(0, 4000)) || !isProjectText(text)) return null;
  const p = parseProject(text, path);
  const done = p.next.filter((n) => n.done).length;
  const open = p.next.length - done;
  const on = isoOf(at);
  const day = (words: string | undefined) => calendarDayOf(words) ?? ((d) => (d ? isoOf(d) : undefined))(readDay(words, new Date(at)));
  const dates = p.dates.flatMap((d) => (isFinished(d.status) || !day(d.when) || day(d.when)! < on ? [] : [{ what: d.what.slice(0, 120), day: day(d.when)! }])).sort((a, b) => a.day.localeCompare(b.day)).slice(0, 4);
  const due = day(p.due);
  return { at, ...(p.status && { status: p.status }), ...(p.health && { health: p.health }), done, open, part: along({ progress: p.progress, done, open })?.part ?? null, ...(due && { due }), dates };
}

/** A note's first words, after its details. A heading is only said when there is nothing under any. */
export function openingOf(text: string, title: string): string {
  const body = text.slice(0, 6000).replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, '');
  const out: string[] = [];
  const heads: string[] = [];
  let n = 0;
  for (const line of body.split(/\r?\n/)) {
    const said = line.replace(/^[\s>]*(?:#{1,6}\s+|[-*+]\s+(?:\[.\]\s+)?|\d{1,9}[.)]\s+)?/, '').replace(/!?\[\[(?:[^\]|]{0,300}\|)?([^\]|]{0,300})\]\]/g, '$1').replace(/\[([^\]]{0,300})\]\([^)]{0,600}\)/g, '$1').replace(/<[^<>]{0,200}>|\*\*|==|~~|`/g, '').replace(/\s*[✅📅🛫⏳➕❌]\ufe0f?\s?\d{4}-\d\d-\d\d/gu, '').replace(/\s+/g, ' ').trim();
    if (!/[\p{L}\p{N}]/u.test(said) || /^\|/.test(line.trim()) || (!out.length && said.toLowerCase() === title.toLowerCase())) continue;
    if (/^\s{0,3}#{1,6}\s/.test(line)) {
      heads.push(said);
      continue;
    }
    out.push(said);
    n += said.length;
    if (n > 150) break;
  }
  const all = (out.length ? out : heads).reduce((said, next) => (said ? `${said}${/[\p{P}]$/u.test(said) ? '' : ','} ${next}` : next), '');
  const end = all.lastIndexOf(' ', 170);
  return all.length <= 170 ? all : all.slice(0, end > 90 ? end : 170);
}

const WORD = /[\p{L}\p{N}]+(?:[’'.,:-][\p{L}\p{N}]+)*/gu;
/** A box and the day it was ticked are no one's words. */
export const saidIn = (line: string): string[] => line.replace(/\[.\]\s|✅\s?[\d-]+/gu, '').match(WORD) ?? [];

/** How many words are in a text that weren't in the one before it, wherever they stand. */
export function wordsAdded(before: string, after: string): number {
  const was = new Map<string, number>();
  for (const l of before.split(/\r?\n/)) was.set(l, (was.get(l) ?? 0) + 1);
  const come: string[] = [];
  for (const l of after.split(/\r?\n/)) {
    const n = was.get(l) ?? 0;
    if (n) was.set(l, n - 1);
    else come.push(l);
  }
  if (!come.length) return 0;
  const had = new Map<string, number>();
  for (const [l, n] of was) if (n) for (const w of saidIn(l)) had.set(w, (had.get(w) ?? 0) + n);
  let added = 0;
  for (const l of come) {
    for (const w of saidIn(l)) {
      const n = had.get(w) ?? 0;
      if (n) had.set(w, n - 1);
      else added++;
    }
  }
  return added;
}
