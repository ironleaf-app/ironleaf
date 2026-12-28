// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's clients in the window (4.0 client practice kit, src/shared/client-practice.ts): every note of the
// Client type, read whole (its Entities and Documents tables are in its words, not its properties), kept until the note
// changes; the vault's open tasks for "open tasks" beside each client; the client's meetings and tasks; and the doors
// into the kit (Get ready, the first start's practice path).

import { useEffect, useMemo, useState } from 'react';
import { CLIENT_TYPE, clientKeys, getReadyPrompt, linksTo, readClient, type Client } from '../../../shared/client-practice';
import { notesOfType } from '../../../shared/note-types';
import type { NoteMeta } from '../../../shared/types';
import type { VaultTask } from '../../../shared/tasks';
import { getNoteTypes, newNoteOfType, useAllNoteTypes } from './noteTypes';
import { getState, prefs, showError, toast, useApp, usePrefs } from './store';
import { askInChat } from './chat';
import { pick } from '../components/Pickers';
import { fuzzyFilter } from '../lib/fuzzy';
import { startBizSetup, undoBizSetup } from './bizSetups';
import { STARTER_FIRM } from '../../../shared/setups/starter-firm';

const kept = new Map<string, { mtime: number; client: Client }>();

async function readOne(n: NoteMeta): Promise<Client | null> {
  const had = kept.get(n.path);
  if (had && had.mtime === n.mtime) return had.client;
  try {
    const content = await window.nv.notes.read(n.path);
    const client = readClient({ path: n.path, title: n.title, props: n.props, content });
    kept.set(n.path, { mtime: n.mtime, client });
    return client;
  } catch {
    return null;
  }
}

/** A setup's own Templates folder ("Accounts/Templates/Client template.md") holds the client template, not a client. */
const IN_TEMPLATES = /(^|\/)Templates\//;
function clientNotesOf(notes: readonly NoteMeta[], types: Parameters<typeof notesOfType>[2], templatesFolder?: string): NoteMeta[] {
  return notesOfType(notes, CLIENT_TYPE, types, templatesFolder).filter((n) => !IN_TEMPLATES.test(n.path));
}

/** The client notes (from the index in memory). */
export function useClientNotes(): NoteMeta[] {
  const notes = useApp((s) => s.notes);
  const types = useAllNoteTypes();
  const templatesFolder = usePrefs().templatesFolder;
  return useMemo(() => clientNotesOf(notes, types, templatesFolder), [notes, types, templatesFolder]);
}

/** Every client read whole, null until read. Read again as a client note changes. */
export function useClients(): Client[] | null {
  const metas = useClientNotes();
  const [clients, setClients] = useState<Client[] | null>(null);
  const key = metas.map((m) => `${m.path}:${m.mtime}`).join('|');
  useEffect(() => {
    let live = true;
    void Promise.all(metas.map(readOne)).then((list) => {
      if (live) setClients(list.filter((c): c is Client => !!c).sort((a, b) => a.name.localeCompare(b.name)));
    });
    return () => {
      live = false;
    };
    // The key says when a client note was added, taken away or changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return clients;
}

/** The vault's open tasks (read again as the notes change), null until read. */
export function useOpenTasks(): VaultTask[] | null {
  const revision = useApp((s) => s.revision);
  const [tasks, setTasks] = useState<VaultTask[] | null>(null);
  useEffect(() => {
    let live = true;
    void window.nv.tasks.view().then(
      (v) => live && setTasks(v.tasks.filter((t) => !t.done)),
      () => live && setTasks([]),
    );
    return () => {
      live = false;
    };
  }, [revision]);
  return tasks;
}

/** Whether a note links to the client: in its body links, its property links, or a property written as [[Client]]. */
function noteLinks(n: NoteMeta | undefined, keys: Set<string>): boolean {
  if (!n) return false;
  if (linksTo((n.links ?? []).map((l) => l.target), keys)) return true;
  if (linksTo((n.propLinks ?? []).map((l) => l.target), keys)) return true;
  for (const v of Object.values(n.props ?? {})) {
    const list = Array.isArray(v) ? v : [v];
    if (linksTo(list.filter((x): x is string => typeof x === 'string'), keys)) return true;
  }
  return false;
}

/** A client's open tasks: in its own page, naming it, or in a note joined to it (its jobs, its meetings). */
export function clientTasks(client: Pick<Client, 'path' | 'name'>, tasks: readonly VaultTask[], byPath: Map<string, NoteMeta>): VaultTask[] {
  const keys = clientKeys(client);
  return tasks.filter((t) => t.path === client.path || linksTo(t.links, keys) || noteLinks(byPath.get(t.path), keys));
}

/** A client's meetings, newest first: meeting notes joined to it. */
export function clientMeetings(client: Pick<Client, 'path' | 'name'>, notes: readonly NoteMeta[]): NoteMeta[] {
  const keys = clientKeys(client);
  const types = getNoteTypes();
  const meetings = notesOfType(notes, 'meeting', types, prefs().templatesFolder);
  const day = (n: NoteMeta) => String(n.props?.date ?? '').slice(0, 10);
  return meetings.filter((n) => n.path !== client.path && noteLinks(n, keys)).sort((a, b) => day(b).localeCompare(day(a)));
}

/** "Get ready for <client>": the assistant reads the client page (its deadlines and documents come with it) and what is
 *  joined to it, and sums it up. */
export function getReadyFor(client: Pick<Client, 'path' | 'name'>): void {
  askInChat(getReadyPrompt(client.name), client.path);
}

/** The command: choose a client, then get ready for them. */
export async function getReadyChoose(): Promise<void> {
  const metas = clientNotesOf(getState().notes, getNoteTypes(), prefs().templatesFolder);
  if (!metas.length) {
    showError(new Error('There are no clients yet. Add one from Clients, then ask again.'));
    return;
  }
  const items = metas.map((m) => ({ id: m.path, label: m.title, detail: m.path }));
  const path = await pick({ placeholder: 'Get ready for which client?', items: (q) => fuzzyFilter(items, q, (i) => `${i.label} ${i.detail}`).map((i) => ({ ...i, icon: 'briefcase' as const })) });
  const chosen = metas.find((m) => m.path === path);
  if (chosen) getReadyFor({ path: chosen.path, name: chosen.title });
}

/** The first start's practice path (4.0): the accounting setup made (with the starter firm when asked), then a new
 *  client page opened with its name ready to type. Gives the new page's path. */
export async function startPractice(withStarterFirm: boolean): Promise<string | null> {
  try {
    const made = await startBizSetup('accounting', 'Accounts', withStarterFirm, { openImmediately: false });
    if (!made) return null;
    const path = await newNoteOfType(CLIENT_TYPE, { folder: `${made.folder}/Clients`, where: 'current' });
    toast(withStarterFirm ? `Your practice is ready in “${made.folder}”, with ${STARTER_FIRM}’s five example clients. Name your first client.` : `Your practice is ready in “${made.folder}”. Name your first client.`, { label: 'Undo', run: () => void undoBizSetup([...made.made, ...(path ? [path] : [])]) });
    return path;
  } catch (err) {
    showError(err);
    return null;
  }
}
