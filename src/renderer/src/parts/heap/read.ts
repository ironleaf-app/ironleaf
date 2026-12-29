// What a heap of words holds, read with everything the notes know: the projects, the people, and what their pages say already.

import { isEmailProps } from '../../../../shared/email-note';
import { takeApart, type Apart } from '../../../../shared/heap/apart';
import { letterOf } from '../../../../shared/heap/mail';
import { heapOf } from '../../../../shared/heap/what';
import { getPerson } from '../../state/person';
import { getState } from '../../state/store';
import { knownIn, projectAt } from '../../desk/sheets/head/known';
import { isPersonCard } from '../../desk/sheets/inbox/where';

const said = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : Array.isArray(v) ? v.map(said).join(' ') : '');
/** Numbers and addresses without their gaps, a mobile the way it is written here. */
const bare = (s: string): string => s.toLowerCase().replace(/[\s()-]+/g, '').replace(/\+?61(?=4)/g, '0');

/** `path`: the note it stands in already. */
export function readHeap(text: string, path?: string): Apart {
  const { notes, byPath } = getState();
  const props = path ? byPath.get(path)?.props : undefined;
  const known = knownIn(notes);
  const has = new Map(notes.filter((n) => isPersonCard(n.props?.type)).map((n) => [n.path, bare([n.props?.email, n.props?.phone, n.props?.mobile, n.props?.contact].map(said).join(' '))]));
  const project = path ? projectAt(path, known) : undefined;
  return takeApart(text, { ...known, me: getPerson(), has, kept: !!path, ...(project && { project }) }, props && isEmailProps(props) ? letterOf(text, props, known.today) : heapOf(text, known.today));
}
