// The doors to sending a note and to taking an answer back: light, so every menu can hold them. What they open is loaded
// when it is.

import type { MenuItem } from '../../components/Menu';
import { isPrivatePath } from '../../../../shared/private';
import type { Answers, AskedThere } from '../../../../shared/send-answers';
import { openPath } from '../../state/actions';
import { openModal } from '../../state/modals';
import { getState, showError, toast } from '../../state/store';
import { heard, show } from './state';

/** What the slip is for. */
export type SendSlip =
  | { what: 'make'; path: string }
  | { what: 'side'; id: string }
  | { what: 'stranger'; answers: Answers; there: AskedThere }
  | { what: 'gone'; id: string; name: string };

export const sendOut = (path: string): void =>
  isPrivatePath(path) ? toast('Private notes stay private: their words can’t be sent.') : openModal({ kind: 'send', slip: { what: 'make', path } });
export const sideBySideOf = (id: string): void => openModal({ kind: 'send', slip: { what: 'side', id } });

/** A file that came back, read on the other side of the app and laid on its note. With none given, it asks which. */
export async function takeAnswer(file?: string, words?: string): Promise<void> {
  try {
    const got = await window.nv.send.take(file, words);
    if (!got) return;
    if (got.kind === 'no') return toast(got.words, undefined, 9000);
    if (got.kind === 'stranger') return openModal({ kind: 'send', slip: { what: 'stranger', answers: got.answers, there: got.there } });
    heard(got.record);
    if (got.missing) return openModal({ kind: 'send', slip: { what: 'gone', id: got.record.id, name: got.name } });
    show(got.record, got.name);
    openPath(got.record.note);
    toast(`${got.again ? 'New answers' : 'Answers'} from ${got.name}, in pencil on “${got.record.title}”.`);
  } catch (err) {
    showError(err);
  }
}

/** For the Share menus. */
export const sendShare = (path: string): MenuItem[] => [
  { separator: true },
  { label: 'Send it to be filled in…', icon: 'send', run: () => sendOut(path) },
  ...(getState().canEdit ? [{ label: 'Open an answer that came back…', icon: 'inbox' as const, run: () => void takeAnswer() }] : []),
];
