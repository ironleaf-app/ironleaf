// What a list of notes is made of, for the Notes page's numbers, its shelf and its groups (desk/sheets/Library.tsx): how
// many are in each folder, kind, tag and project, which changed this week, which are joined to nothing. Pure.

import { noteDayStart, type NoteListRow } from './notes-list';

export type NoteShelf = 'folder' | 'kind' | 'tag' | 'project';
export const NOTE_SHELVES: readonly NoteShelf[] = ['folder', 'kind', 'tag', 'project'];
/** What is chosen on each shelf. */
export type NotePicks = Readonly<Record<NoteShelf, readonly string[]>>;
export const NO_PICKS: NotePicks = { folder: [], kind: [], tag: [], project: [] };

/** A row's kind: a day, a doc, or the kind its folder or its `type:` makes it. */
export const kindIdOf = (r: Pick<NoteListRow, 'kind' | 'record' | 'typeId'>): string => (!r.record && r.kind !== 'note' ? r.kind : (r.typeId ?? 'note'));

/** The kind nearly all of them are, when that is a kind of thing with facts of its own: a folder of goals, of bills. */
export function mostlyOf(rows: readonly NoteListRow[]): string | null {
  const count = new Map<string, number>();
  for (const r of rows) count.set(kindIdOf(r), (count.get(kindIdOf(r)) ?? 0) + 1);
  const [id, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? ['note', 0];
  return n > 1 && n >= rows.length * 0.8 && !['note', 'doc', 'daily'].includes(id) ? id : null;
}

/** Where a row stands on a shelf. `within` is the folder the list is of: its folders are the ones just inside it. */
export function placesOf(r: NoteListRow, shelf: NoteShelf, within = ''): string[] {
  if (shelf === 'kind') return [kindIdOf(r)];
  if (shelf === 'project') return r.project ? [r.project.path] : [];
  if (shelf === 'tag') return [...new Set((r.tags ?? []).map((t) => t.toLowerCase()))];
  const rest = within ? r.path.slice(within.length + 1) : r.path;
  return rest.includes('/') ? [rest.slice(0, rest.indexOf('/'))] : [];
}

/** Whether a row is on what is chosen: any of the ones on one shelf, and something on each shelf that has one. */
export const fitsPicks = (r: NoteListRow, picks: NotePicks, within = '', but?: NoteShelf): boolean =>
  NOTE_SHELVES.every((s) => s === but || !picks[s].length || placesOf(r, s, within).some((p) => picks[s].includes(p)));

export interface OnShelfSum {
  id: string;
  n: number;
}
/** How many stand at each place of a shelf, the biggest first. A shelf counts what the others leave, so a number is always
 *  what pressing it shows; what is chosen stays in sight with nothing left on it. */
export function shelfSums(rows: readonly NoteListRow[], shelf: NoteShelf, picks: NotePicks = NO_PICKS, within = ''): OnShelfSum[] {
  const sums = new Map<string, number>(picks[shelf].map((id) => [id, 0]));
  for (const r of rows) if (fitsPicks(r, picks, within, shelf)) for (const p of placesOf(r, shelf, within)) sums.set(p, (sums.get(p) ?? 0) + 1);
  return [...sums].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id, undefined, { numeric: true }));
}

// ── When ──

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Monday, as the day begins. */
export const weekStart = (now: Date): number => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
/** The time a row goes by: a day's own note by its day, whatever last touched its file; any other by when it changed. */
export const rowTime = (r: NoteListRow): number => (r.kind === 'daily' ? (noteDayStart(r) ?? r.mtime) : r.mtime);
export const changedThisWeek = (r: NoteListRow, now: Date): boolean => rowTime(r) >= weekStart(now);

export type NotesBy = 'when' | 'folder' | 'kind' | 'project' | 'name';
export interface NoteSet {
  id: string;
  /** Its heading, for a group by when; a folder, a kind or a project is named by who shows it. */
  label: string;
  rows: NoteListRow[];
}
const nameOf = (r: NoteListRow) => r.displayTitle ?? r.label ?? r.title;
const byName = (a: NoteListRow, b: NoteListRow) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true });
const newest = (a: NoteListRow, b: NoteListRow) => rowTime(b) - rowTime(a) || b.mtime - a.mtime || byName(a, b);

function whenOf(at: number, now: Date): [id: string, label: string] {
  const week = weekStart(now);
  if (at >= dayStart(now).getTime()) return ['today', 'Today'];
  if (at >= week) return ['week', 'This week'];
  const d = new Date(week);
  if (at >= new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7).getTime()) return ['last', 'Last week'];
  const on = new Date(at);
  if (on.getFullYear() !== now.getFullYear()) return [String(on.getFullYear()), String(on.getFullYear())];
  const month = on.toLocaleDateString('en-AU', { month: 'long' });
  return [month, month];
}

/** The rows in groups, newest first in each: by when (today, this week, last week, then month by month and year by year),
 *  by one of the shelves, or all in one by name. What is kept at the top leads. */
export function groupNotes(rows: readonly NoteListRow[], by: NotesBy, { now, pinned = [], within = '' }: { now: Date; pinned?: readonly string[]; within?: string }): NoteSet[] {
  const top = new Set(pinned);
  const kept = rows.filter((r) => top.has(r.path)).sort(by === 'name' ? byName : newest);
  const rest = rows.filter((r) => !top.has(r.path)).sort(by === 'name' ? byName : newest);
  const sets = new Map<string, NoteSet>();
  for (const r of rest) {
    const [id, label] = by === 'when' ? whenOf(rowTime(r), now) : by === 'name' ? ['all', 'By name'] : [placesOf(r, by, within)[0] ?? '', ''];
    if (!sets.has(id)) sets.set(id, { id, label, rows: [] });
    sets.get(id)!.rows.push(r);
  }
  const out = [...sets.values()];
  // The biggest first, and what is in none of them last.
  if (by !== 'when' && by !== 'name') out.sort((a, b) => Number(!a.id) - Number(!b.id) || b.rows.length - a.rows.length || a.id.localeCompare(b.id));
  return kept.length ? [{ id: 'kept', label: 'Kept at the top', rows: kept }, ...out] : out;
}

// ── What they are joined to ──

interface Linked {
  path: string;
  links: readonly { target: string }[];
  propLinks: readonly { target: string }[];
}
/** For each note, how many it links to and how many link to it. One joined to nothing is not in it. */
export function joins(notes: readonly Linked[], resolve: (target: string, from: string) => string | null): Map<string, { out: number; back: number }> {
  const sums = new Map<string, { out: number; back: number }>();
  const at = (path: string) => sums.get(path) ?? (sums.set(path, { out: 0, back: 0 }), sums.get(path)!);
  for (const n of notes) {
    const to = new Set([...n.links, ...n.propLinks].flatMap((l) => (l.target && resolve(l.target, n.path)) || []));
    to.delete(n.path);
    for (const path of to) {
      at(n.path).out++;
      at(path).back++;
    }
  }
  return sums;
}

// ── What a card shows of one ──

const PICTURE = /!\[\[([^\]|#\n]+\.(?:png|jpe?g|gif|webp|svg|bmp|avif))(?:[#|][^\]\n]*)?\]\]|!\[[^[\]\n]*(?:\[[^[\]\n]*){0,8}\]\(\s*<?([^)>\n]+?\.(?:png|jpe?g|gif|webp|svg|bmp|avif))>?(?:\s+"[^"\n]*")?\s*\)/gi;
/** The first picture in a note's words that is a file of its own; one on the web is never asked for. */
export function firstPicture(text: string): string | null {
  for (const m of text.matchAll(PICTURE)) {
    const target = (m[1] ?? decode(m[2])).trim();
    if (!/^[a-z][a-z\d+.-]+:|^\/\//i.test(target)) return target;
  }
  return null;
}
const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** How many words, and the minutes they take to read: never less than one. */
export function lengthOf(text: string): { words: number; minutes: number } {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
  return { words, minutes: Math.max(1, Math.round(words / 230)) };
}
