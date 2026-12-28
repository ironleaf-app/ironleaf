// The sentence under the page's name: how many notes, how fresh, and where the work has been. Of goals or bills it says
// instead where they stand and which comes next.

import { changedThisWeek, placesOf } from '../../../../../shared/note-shelf';
import type { NoteListRow } from '../../../../../shared/notes-list';
import { many, some } from '../today/say';

export function saysNotes(rows: readonly NoteListRow[], within: string, now: Date, [one, more] = ['note', 'notes'], ofThings = ''): string {
  if (!rows.length) return '';
  const folders = new Set(rows.flatMap((r) => placesOf(r, 'folder', within)));
  const week = rows.filter((r) => changedThisWeek(r, now));
  const first = `${some(rows.length, one, more, true)}${folders.size > 1 ? ` in ${many(folders.size)} folders` : ''}.`;
  if (ofThings) return `${first} ${ofThings}`;
  if (!week.length) return `${first} None changed this week.`;
  if (week.length === rows.length) return `${first} ${rows.length === 1 ? 'It' : 'All of them'} changed this week.`;
  const where = new Map<string, number>();
  for (const r of week) for (const f of placesOf(r, 'folder', within)) where.set(f, (where.get(f) ?? 0) + 1);
  const [top, n] = [...where].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  return `${first} ${many(week.length, true)} changed this week${week.length > 2 && folders.size > 1 && n > week.length / 2 ? `, most in ${top}` : ''}.`;
}
