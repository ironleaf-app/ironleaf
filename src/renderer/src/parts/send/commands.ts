// A note sent as one file and taken back in pencil: what the line, the keys and the menus run.

import type { Command } from '../../state/commands';
import { getState } from '../../state/store';
import { sendOut, sideBySideOf, takeAnswer } from './open';
import { sendsOf } from './state';

const manyBack = (path: string | undefined) => (path ? sendsOf(path).find((r) => r.back.length > 1) : undefined);

// The first has no … after it: said whole in the line, a name is then the command and not something to do.
export const SEND_COMMANDS: Command[] = [
  { id: 'send-out', name: 'Send it to be filled in', keywords: 'send for answers ask people form get feedback questionnaire survey sign off sign-off approval quote reply share file', icon: 'send', note: true, outward: true, run: (c) => c.path && sendOut(c.path) },
  { id: 'send-back', name: 'Open an answer that came back…', keywords: 'form reply response returned filled in answers html file import questionnaire', icon: 'inbox', when: () => getState().canEdit, run: () => takeAnswer() },
  { id: 'send-gap', name: 'Put in a place to fill in', keywords: 'gap blank form field question choice yes no number day', icon: 'underline', editor: true, run: (c) => void import('./put').then((m) => c.view && m.putMark(c.view, 'words')) },
  { id: 'send-side', name: 'Answers side by side…', keywords: 'compare answers quotes responses table form results', icon: 'table', note: true, when: (c) => !!manyBack(c.path ?? undefined), run: (c) => { const r = manyBack(c.path ?? undefined); if (r) sideBySideOf(r.id); } },
];

/** The ones the toolbar's Insert offers, by id. */
export const SEND_INSERTS: string[] = ['send-gap'];
