// What Rewind does to the notes: puts them back as they were, several at once with one Undo, or copies one out.

import { plural } from '../../../../shared/words';
import { dayLabel } from '../../../../shared/days';
import { dateOf, isoOf } from '../../../../shared/hub';
import { displayName, openPath } from '../../state/actions';
import { docs } from '../../state/docs';
import { closeToast, loadFiles, loadNotes, toast } from '../../state/store';
import { called } from '../../desk/sheets/places/parts';
import { tried } from './state';

const reread = () => Promise.all([loadNotes(), loadFiles()]);

/** The last lot put back, for Ctrl+Z on the page. */
let last: (() => void) | null = null;
export function undoLast(): void {
  const take = last;
  last = null;
  take?.();
}

export async function putBack(items: readonly { path: string; at: number }[], onDone: () => void): Promise<void> {
  // A message about something before this has an Undo of its own, which isn't the one meant next.
  closeToast();
  await docs.settle();
  const r = await tried(window.nv.story.putBack([...items]));
  if (!r) return;
  await reread();
  onDone();
  const lost = r.failed.length ? ` ${plural(r.failed.length, 'note')} couldn’t be: ${r.failed[0].why}` : '';
  if (!r.id) return toast(lost.trim() || 'Those notes read that way already.');
  last = () => void undo(r.id!, onDone);
  const what = r.done.length === 1 ? `“${called(displayName(r.done[0]))}” reads` : `${r.done.length} notes read`;
  toast(`${what} as ${r.done.length === 1 ? 'it' : 'they'} did.${lost}`, { label: 'Undo', run: undoLast }, 12_000);
}

async function undo(id: string, onDone: () => void): Promise<void> {
  await docs.settle();
  const r = await tried(window.nv.story.undo(id));
  if (!r) return;
  for (const path of r.made) await tried(window.nv.files.trash(path));
  await reread();
  onDone();
  toast(r.kept.length ? `Undone, but ${plural(r.kept.length, 'note')} had been changed since and ${r.kept.length === 1 ? 'was' : 'were'} left alone.` : 'Undone.');
}

export async function copyOut(path: string, at: number, title: string): Promise<void> {
  const made = await tried(window.nv.story.copyOut(path, at, `${title}, as it was ${dayLabel(dateOf(isoOf(at)))}`));
  if (!made) return;
  await reread();
  toast('Copied out as a note of its own.', { label: 'Open', run: () => openPath(made) });
}
