// Opening what a click names: a person, a file, a meeting, a task, a decision. One click lays the thing itself on the
// desk, at the top with its title. Ctrl or Cmd lays it beside and keeps what is there.

import type { RecordRef, RecordType, VaultRecord } from '../../../shared/records';
import * as A from './actions';
import { revealItem, takeItem } from '../views/timeline/reveal';
import { getState, showError, toast } from './store';
import type { Where } from './workspace';
import * as W from './workspace';
import { setWorkspace } from './layout';
import { personTabPath } from '../../../shared/people';
import { personCardId } from '../lib/openRules';

export interface OpenRefOpts {
  title?: string;
  type?: RecordType;
  where?: Where;
}

/** Whether Ctrl or Cmd is held on the click being handled now (read off the dispatched event, so every plain-click
 *  caller gets new-tab for free without passing its event down). */
function dispatchingNewTab(): boolean {
  try {
    const e = window.event as (Event & { ctrlKey?: boolean; metaKey?: boolean }) | undefined;
    return !!e && !!(e.ctrlKey || e.metaKey);
  } catch {
    return false;
  }
}

/** A name as the record model reads it (src/shared/records.ts person): roles and notes in brackets gone. */
function plainName(raw: string): string {
  return String(raw ?? '').replace(/\([^)]*\)/g, ' ').split(/\s+[—–-]\s+|[,;/|]/)[0].replace(/\s+/g, ' ').trim();
}

/** A person's page by their name, when one is kept (a People note titled as they are). */
function personNote(title: string): string | null {
  const want = plainName(title).toLowerCase();
  if (!want) return null;
  return getState().notes.find((n) => n.props?.type === 'person' && n.title.toLowerCase() === want)?.path ?? null;
}

/** A note titled as named (any kind): an organisation's page, when one is kept. */
function titledNote(title: string): string | null {
  const want = title.trim().toLowerCase();
  if (!want) return null;
  return getState().notes.find((n) => n.title.toLowerCase() === want)?.path ?? null;
}

/** What a reference names, opened: a file in a project's folder in the viewer, a file among the notes as itself, a
 *  person or organisation by name at their page, and anything named by its id found first. */
export function openRef(ref: RecordRef, opts: OpenRefOpts = {}): void {
  const where = opts.where ?? (dispatchingNewTab() ? 'beside' : 'current');
  if (ref.folderFile && ref.path) return A.openFolderFile(ref.path, ref.folderFile, where);
  // A task opens at its own line: a note with forty tick-boxes is no use opened at its top.
  if (ref.path && ref.type === 'action' && ref.line) return A.openAtLine(ref.path, ref.line, where);
  if (ref.path) return A.openPath(ref.path, { where });
  // Named without a path: their page when one is kept (the title must match — first spelling wins nowhere), else
  // plain words with a way to make one for a person — never a guessed page, never a silent nothing.
  // A person by name reaches everything about them: their people page, which leads to their note.
  if (ref.type === 'person' && ref.name && !ref.id) return void openPersonByName(ref.name, where);
  if ((ref.type === 'person' || ref.type === 'org') && ref.name && !ref.id) {
    const page = ref.type === 'person' ? personNote(ref.name) : titledNote(ref.name);
    if (page) return A.openPath(page, { where });
    // No note of their own: everything about them on their people page, when the vault knows them.
    if (ref.type === 'person') return void openPersonByName(ref.name, where);
    toast(`“${plainName(ref.name)}” has no page yet.`);
    return;
  }
  void window.nv.records.peek(ref).then(
    (r) => {
      if (!r) {
        toast('That isn’t here any more.');
        return;
      }
      const rec = r.record;
      if (rec.type === 'file') {
        if (rec.folderFile) return A.openFolderFile(rec.path, rec.folderFile, where);
        return A.openPath(rec.path, { where });
      }
      if ((rec.type === 'person' || rec.type === 'org') && !rec.page) {
        const page = rec.type === 'person' ? personNote(rec.title) : titledNote(rec.title);
        if (page) return A.openPath(page, { where });
        if (rec.type === 'person') return openPersonPage(rec.id, where);
        // An organisation the vault knows without a note: its people page, never "no page yet".
        return openPersonPage(rec.id, where);
      }
      A.openPath(rec.path, { where });
    },
    (err: unknown) => showError(err),
  );
}

/** The rich people page for a card id (promises, projects, timeline, prep): the one PeoplePage's openPerson opens. */
export function openPersonPage(id: string, where: Where = 'current'): void {
  setWorkspace((ws) => W.open(ws, { type: 'people', path: personTabPath(id) }, where));
}

/**
 * A person by name, from anywhere: their people page (everything about them) whenever the vault knows
 * them, else their note when one is kept, else plain words with a way to make one. Never "has no page yet" for
 * someone with a card. Ctrl or Cmd (held on the click) opens it in a new tab.
 */
export async function openPersonByName(name: string, where?: Where): Promise<void> {
  const w: Where = where ?? (dispatchingNewTab() ? 'beside' : 'current');
  const shown = plainName(name);
  if (!shown) return;
  const id = personCardId(shown);
  const card = id ? await window.nv.life.people.card(id).catch(() => null) : null;
  if (card) return openPersonPage(card.id, w);
  const page = personNote(shown);
  if (page) return A.openPath(page, { where: w });
  if (!id) {
    toast(`“${shown}” has no page yet.`);
    return;
  }
  toast(`“${shown}” has no page yet.`, { label: 'Make one', run: () => void makePersonPage({ id: '', type: 'person', title: shown, path: '', facts: [] } as VaultRecord) });
}

const WHOLE: RecordType[] = ['project', 'meeting', 'note', 'person', 'org'];

/** Opens a record's own page: a note, meeting, person or project as itself; an item on its project's page (at it).
 *  A file in a project's folder opens in the full viewer, never in its program. */
export function openRecordPage(r: VaultRecord, where: 'current' | 'beside' = 'current'): void {
  if (r.type === 'file') {
    if (r.folderFile) return A.openFolderFile(r.path, r.folderFile, where);
    return A.openPath(r.path, { where });
  }
  if (r.page || (WHOLE.includes(r.type) && r.line === 0)) return A.openPath(r.path, { where });
  if (r.item) {
    revealItem(r.path, r.item);
    // Its line too: the note open as a note scrolls to it and lights it; the project page
    // answers the item below, as before.
    A.openPath(r.path, { where, ...(r.line !== undefined && r.line > 0 ? { line: r.line, span: 0 } : {}), reuse: true });
    // A page already showing never asks for its line again: show it now.
    window.setTimeout(() => {
      const section = takeItem(r.path);
      if (section) window.dispatchEvent(new CustomEvent('pj-goto', { detail: { path: r.path, section } }));
    }, 160);
    return;
  }
  A.openPath(r.path, { where, ...(r.line !== undefined && r.line > 0 ? { line: r.line, span: 0 } : {}), reuse: true });
}

/** A person named in a project but without a page of their own: their page, found first — a
 *  page already here opens instead of a "… 2" — else made the usual way (People, the person type, their role) and
 *  opened; the connected vault knows it is them by their name. */
export async function makePersonPage(r: VaultRecord): Promise<void> {
  const { getState } = await import('./store');
  const same = getState().notes.find((n) => n.props?.type === 'person' && n.title.toLowerCase() === r.title.toLowerCase());
  if (same) {
    const { toast } = await import('./store');
    toast(`“${same.title}” already has a page.`, { label: 'Open', run: () => A.openPath(same.path, { where: 'tab' }) });
    return;
  }
  const { newNoteOfType } = await import('./noteTypes');
  const role = r.facts.find((f) => f.key === 'role')?.value;
  // With areas of life: in the People of the area they were named in.
  const { areaOfPath } = await import('./areas');
  const { homeIn } = await import('../../../shared/areas');
  const area = areaOfPath(r.project ?? r.path);
  await newNoteOfType('person', { title: r.title, ...(area && !area.quiet ? { folder: homeIn(area, 'people') } : {}), ...(role ? { values: { role } } : {}) });
}

