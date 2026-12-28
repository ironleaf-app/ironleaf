// The people and organisations in the notes: read once for the list, one by one for their pages, and changed where their
// facts are kept.

import { useEffect, useState } from 'react';
import { readProps } from '../../../../../shared/frontmatter';
import { stripDueMarks } from '../../../../../shared/hub';
import type { KeepInTouchView } from '../../../../../shared/keep-in-touch';
import type { CardSuggestion, PersonAction, PersonCard, SamePerson } from '../../../../../shared/people';
import { recordFactEdit, recordFactText } from '../../../../../shared/record-edits';
import { setNoteProp } from '../../../../../shared/views';
import { confirm } from '../../../components/Dialogs';
import { errorMessage } from '../../../lib/errors';
import { saveNoteFact } from '../../../lib/noteFacts';
import { docs } from '../../../state/docs';
import { useLifeTick } from '../../../state/life';
import { showError, toast, useApp } from '../../../state/store';
import { offer } from '../../work/jobs';

/** Something asked of the notes, and again a moment after they change. */
function useAsk<T>(ask: () => Promise<T>, key: string): { data: T | null; failed: string; again(): void } {
  const revision = useApp((s) => s.revision);
  const life = useLifeTick();
  const [got, setGot] = useState<{ key: string; data: T } | null>(null);
  const [failed, setFailed] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => void ask().then((data) => live && (setGot({ key, data }), setFailed('')), (e) => live && setFailed(errorMessage(e))), got?.key === key ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision, life, n]);
  return { data: got?.key === key ? got.data : null, failed, again: () => setN((x) => x + 1) };
}

export interface People {
  cards: PersonCard[];
  unmade: CardSuggestion[];
  same: SamePerson[];
  touch: KeepInTouchView | null;
}
export const usePeople = () =>
  useAsk<People>(async () => {
    const [cards, unmade, same, touch] = await Promise.all([window.nv.life.people.cards(), window.nv.life.people.suggestions(), window.nv.life.people.same(), window.nv.contacts.keepInTouch().catch(() => null)]);
    return { cards, unmade, same, touch };
  }, 'all');
/** The cards of a few people: those at an organisation, on its page. */
export const useThere = (ids: readonly string[]) => useAsk<PersonCard[]>(async () => (ids.length ? (await window.nv.life.people.cards()).filter((c) => ids.includes(c.id)) : []), ids.join(' '));
export const useCard = (id: string) => useAsk<{ card: PersonCard | null }>(async () => ({ card: await window.nv.life.people.card(id) }), id);

/** The words of a promise or a decision without its marks, and without whose it is. */
export const doing = (a: Pick<PersonAction, 'title'>): string => stripDueMarks(a.title).replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/\s*\((?:asked|decided) by [^)]*\)\s*$/i, '').replace(/\s+@\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)*$/u, '').replace(/[.\s]+$/, '');
/** Their role says where they work already ("Builder, Bradley and Co"). */
export const namesOrg = (c: PersonCard): boolean => !!c.orgName && !!c.role?.toLowerCase().includes(c.orgName.toLowerCase());
export const firstName = (c: Pick<PersonCard, 'name' | 'type'>): string => (c.type === 'org' ? c.name : c.name.split(/\s+/)[0]);

export const canSetRole = (c: PersonCard): boolean => (c.type === 'person' && !!c.path) || !!c.namedIn;
/** Their role: on their own note, or in the project's file that names them when they have none. */
export async function saveRole(c: PersonCard, role: string): Promise<boolean> {
  if (c.path) return saveNoteFact(c.path, { type: c.type, page: true }, 'role', role, role.trim() ? 'Changed the role.' : 'Took the role off.');
  if (!c.namedIn) return false;
  const file = c.namedIn;
  try {
    const { project, version } = await window.nv.projects.view(file);
    const record = { type: c.type, title: c.name, path: file, page: false as const };
    const change = recordFactText(project, record, 'role', file) === null ? null : recordFactEdit(project, record, 'role', role, file);
    if (!change) return toast('That is not changeable here any more.'), false;
    const r = await window.nv.projects.edit(file, change, version);
    offer(r.words, () => window.nv.projects.undo(file));
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** Notes that you were in touch today; the day it said before is a press away. */
export async function spokeToday(path: string, first: string): Promise<void> {
  try {
    const was = Object.entries(readProps(await docs.readThrough(path))).find(([k]) => /^last[ _-]?contact$/i.test(k))?.[1];
    const day = await window.nv.contacts.touched(path);
    const said = `Noted: you were in touch with ${first} today.`;
    if (was === day) toast(said);
    else offer(said, async () => docs.writeThrough(path, setNoteProp(await docs.readThrough(path), 'last contact', was ? String(was) : null), 'spoke-undo'));
  } catch (err) {
    showError(err);
  }
}

export async function bringContactsIn(): Promise<void> {
  const text = await window.nv.contacts.pickVcf();
  if (!text) return;
  const p = await window.nv.contacts.importPreview(text);
  if (!p.make.length && !p.update.length) return toast(p.same ? `Everyone in that file is already here (${p.same}).` : 'No contacts found in that file.');
  const names = p.make.slice(0, 6).join(', ') + (p.make.length > 6 ? ` and ${p.make.length - 6} more` : '');
  const ok = await confirm('Add these contacts to People?', {
    message: `${p.words}${p.make.length ? ` New: ${names}. They go in ${p.folder}.` : ''}${p.update.length ? ' Pages that gain details keep everything they have; only missing details are added.' : ''}`,
    ok: p.make.length ? `Add ${p.make.length}` : 'Fill in details',
  });
  if (ok) toast((await window.nv.contacts.importVcf(text)).words);
}

export async function saveContacts(): Promise<void> {
  const r = await window.nv.contacts.exportVcf();
  if (!r.count) toast('There are no people pages to save yet.');
  else if (r.path) toast(`Saved ${r.count} ${r.count === 1 ? 'person' : 'people'} as contacts.`);
}
