// Where a caught thing can go: the suggestion in words, and the choice of anywhere else.

import type { FilingTarget, InboxSuggestion } from '../../../../../shared/inbox';
import { isFinished } from '../../../../../shared/finished';
import { dailyPageTitle } from '../../../../../shared/notes-list';
import { isProjectProps } from '../../../../../shared/project-file';
import type { IconName } from '../../../components/Icon';
import { pick } from '../../../components/Pickers';
import { prompt } from '../../../components/Dialogs';
import { fuzzyFilter } from '../../../lib/fuzzy';
import { getAreas } from '../../../state/areas';
import { getNoteTypes, typeChip } from '../../../state/noteTypes';
import { getState } from '../../../state/store';
import { bare } from '../meeting/say';

export const isPersonCard = (type: unknown): boolean => /^(person|people|contact|organisation|organization|company|org)$/i.test(String(type ?? ''));

/** The place as a sentence, and why it was thought of. */
export function placeWords({ target: t, why }: InboxSuggestion): { place: string; why: string } {
  const because = why.replace(/^[^:]*:\s*/, '');
  const place =
    t.kind === 'reminder' ? (t.when ? `A reminder ${t.when}` : 'A reminder')
    : t.kind === 'project' ? `Goes with the project ${t.name}`
    : t.kind === 'person' ? `Goes on ${t.name}’s page`
    : t.kind === 'area' ? `A note of its own in ${t.name}`
    : t.kind === 'module' ? t.type === 'receipt' ? 'A payment in Money' : t.label ?? `${t.path ? 'Update the bill' : 'Add as a bill'}: ${t.name}`
    : `Goes in the note ${t.name}`;
  const reason = t.kind === 'module' ? because : why;
  return { place, why: /^about /i.test(reason) && reason.slice(6).toLowerCase() === t.name.toLowerCase() ? '' : `${reason.replace(/^./, (c) => c.toLocaleUpperCase('en-AU')).replace(/[.\s]*$/, '')}.` };
}

/** The same place on a button that puts it there. */
export function placeOnButton({ target: t }: InboxSuggestion): { lead: string; name: string } {
  if (t.kind === 'reminder') return { lead: '', name: `Remind me ${t.when ?? 'later'}` };
  if (t.kind === 'module' && t.type === 'receipt') return { lead: 'Put in', name: 'Money' };
  if (t.kind === 'module') return { lead: '', name: t.label ?? `${t.path ? 'Update the bill' : 'Add as a bill'}: ${t.name}` };
  if (t.kind === 'area') return { lead: 'Make a note in', name: t.name };
  return t.kind === 'person' ? { lead: 'Put on', name: `${t.name}’s page` } : { lead: 'Put in', name: dailyPageTitle(t.name) || bare(t.name) };
}

export async function askWhen(): Promise<FilingTarget | null> {
  const when = (await prompt('Bring it back when?', { message: 'In your own words.', placeholder: 'Friday at 3 pm', ok: 'Later' }))?.trim();
  return when ? later(when) : null;
}
export const later = (when: string): FilingTarget => ({ kind: 'reminder', name: 'Reminders', when });

/** A project, an area (as what kind of note) or someone's page, found by typing. */
export async function chooseTarget(): Promise<FilingTarget | null> {
  type Place = { id: string; label: string; detail: string; icon: IconName; target: FilingTarget };
  const { notes } = getState();
  const places: Place[] = [
    ...notes.filter((n) => isProjectProps(n.props) && !isFinished(n.props?.status)).map((n): Place => ({ id: `p:${n.path}`, label: n.label || n.title, detail: 'Project', icon: 'layers', target: { kind: 'project', path: n.path, name: n.label || n.title } })),
    ...(getAreas()?.areas ?? []).filter((a) => !a.hidden).map((a): Place => ({ id: `a:${a.id}`, label: a.name, detail: 'A note of its own there', icon: a.icon as IconName, target: { kind: 'area', area: a.id, name: a.name } })),
    ...notes.filter((n) => isPersonCard(n.props?.type)).map((n): Place => ({ id: `c:${n.path}`, label: n.title, detail: 'Their page', icon: 'person', target: { kind: 'person', path: n.path, name: n.title } })),
  ];
  const id = await pick({ placeholder: 'Put it where? A project, a part of your life, or someone', items: (q) => fuzzyFilter(places, q, (p) => `${p.label} ${p.detail}`, 60) });
  const target = places.find((p) => p.id === id)?.target;
  if (target?.kind !== 'area') return target ?? null;
  const types = getNoteTypes().filter((t) => !t.hidden && t.id !== 'project' && t.id !== 'doc');
  const type = await pick({ placeholder: `In ${target.name}, as what? Enter makes a plain note`, items: (q) => fuzzyFilter(types, q, (t) => `${t.name} ${t.hint}`).map((t) => ({ id: t.id, label: t.name, sub: t.hint, lead: typeChip(t) })) });
  return type ? { ...target, type } : null;
}
