// SPDX-License-Identifier: AGPL-3.0-or-later
// Collects up to 100 structured names (people, companies, meeting invite, project) from the open vault
// for speech recognition. Never reads note body text and never touches private notes.

import { notesOfType } from '../../../shared/note-types';
import { isPrivatePath } from '../../../shared/private';
import { collectSpeechNames } from '../../../shared/speech-names';
import * as A from '../state/actions';
import { getNoteTypes } from '../state/noteTypes';
import { getState, prefs } from '../state/store';
import { fixHintWords } from '../state/wordFixes';

const COMPANY_FOLDER = /(?:^|\/)(clients?|companies|organisations?|organizations?|customers?|suppliers?|vendors?|accounts?)\//i;
const COMPANY_TYPE = /^(client|company|organisation|organization|customer|supplier|vendor)$/i;
const PROJECT_FOLDER = /(?:^|\/)projects?\//i;

const asList = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v != null ? [v] : [])
    .filter((x): x is string => typeof x === 'string')
    .flatMap((s) => s.split(/[,;]/))
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Builds the prioritised up-to-100 speech vocabulary list for a note (or the vault in general).
 * Only structured names (titles of People/Clients/Projects notes and frontmatter invite/company/project
 * fields) are ever included — never note body text, never private notes.
 */
export function vaultSpeechNames(opts: { note?: string | null; speakers?: readonly string[]; title?: string } = {}): string[] {
  const state = getState();
  const p = prefs();
  const tpl = (p.templatesFolder ?? '').trim().toLowerCase();
  const notePath = opts.note ?? null;
  if (notePath && isPrivatePath(notePath)) return [];

  const noteProps = (notePath ? state.byPath.get(notePath)?.props : undefined) ?? {};
  const invite = [...asList(noteProps.attendees), ...asList(noteProps.people), ...asList(noteProps.participants)];
  const project = typeof noteProps.project === 'string' ? noteProps.project.trim() : asList(noteProps.project)[0] ?? '';
  const fixes = fixHintWords(project || null);

  const types = getNoteTypes();
  const safeNotes = state.notes.filter((n) => {
    if (isPrivatePath(n.path)) return false;
    if (tpl && (n.path.toLowerCase() === tpl || n.path.toLowerCase().startsWith(`${tpl}/`))) return false;
    return true;
  });

  const personNotes = notesOfType(safeNotes, 'person', types, p.templatesFolder);
  const people: string[] = [];
  const companies: string[] = [];
  const projects: string[] = [];

  for (const n of personNotes) {
    const name = A.titleOf(n.path).trim();
    if (name) people.push(name);
    const props = n.props ?? {};
    for (const k of ['company', 'organisation', 'organization', 'client', 'employer', 'firm'] as const) {
      companies.push(...asList(props[k]));
    }
  }

  for (const n of safeNotes) {
    const props = n.props ?? {};
    const t = typeof props.type === 'string' ? props.type.trim() : '';
    const title = A.titleOf(n.path).trim();
    if (!title) continue;
    if (COMPANY_TYPE.test(t) || COMPANY_FOLDER.test(n.path)) {
      companies.push(title);
    } else if (/^project$/i.test(t) || PROJECT_FOLDER.test(n.path)) {
      projects.push(title);
    }
    for (const k of ['company', 'organisation', 'organization', 'client'] as const) {
      companies.push(...asList(props[k]));
    }
  }

  return collectSpeechNames({
    invite,
    speakers: opts.speakers,
    project,
    fixes,
    people,
    companies,
    projects,
    title: opts.title ?? (notePath ? A.titleOf(notePath) : undefined),
  });
}
