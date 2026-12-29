// Who spoke for a decision: asked for from its row, from the line itself or from the line you type on, and written after it.

import { isMeetingNote } from '../../../../shared/meetings';
import { decisionsIn } from '../../../../shared/decided';
import { notSo, withStood, type Heard, type Stood } from '../../../../shared/meets/stood';
import { isPrivatePath } from '../../../../shared/private';
import { plainText } from '../../../../shared/plain-text';
import { put } from '../../desk/sheets/meeting/note';
import { docs } from '../../state/docs';
import { getState, showError, toast } from '../../state/store';
import { openSlip } from '../noticed/open';
import { placeIn } from '../story/state';
import { lineHere } from '../story/where';

/** What the slip is given: the decision, where it is, and what the notes say of it. */
export interface OfDecision {
  path: string;
  line: number;
  words: string;
  stood: Stood | null;
  heard: Heard | null;
}
export const openStood = (of: OfDecision): void =>
  openSlip({ key: `stood ${of.path} ${of.line}`, by: 'stood', words: 'Who spoke for it', rank: 0, on: [], about: [], from: [], acts: [] }, { is: 'slip', label: 'Who spoke for it', slip: 'stood', with: of }, document.activeElement as HTMLElement | null);

/** Written after the decision, wherever its line is now, with one Undo. */
export async function keepStood(of: Pick<OfDecision, 'path' | 'line' | 'words'>, stood: Stood): Promise<void> {
  try {
    const text = await docs.readThrough(of.path);
    const lines = text.split('\n');
    const says = (l: string | undefined) => !!l && plainText(l).toLowerCase().includes(of.words.toLowerCase());
    const at = says(lines[of.line]) ? of.line : lines.findIndex(says);
    if (at < 0) return toast('That decision has changed since, so nothing was written.');
    const eol = lines[at].endsWith('\r') ? '\r' : '';
    lines[at] = withStood(lines[at].replace(/\r$/, ''), stood.for.length || stood.against.length ? stood : null) + eol;
    await put(of.path, lines.join('\n'), stood.for.length || stood.against.length ? 'Kept with the decision.' : 'Taken off the decision.');
  } catch (e) {
    showError(e);
  }
}
/** What the notes were taken to say isn't so: it isn't offered again. */
export const notStood = (h: Heard, again: () => void): void =>
  void window.nv.meets.notSame(notSo(h)).then(() => (again(), toast('It won’t be brought up again.', { label: 'Undo', run: () => void window.nv.meets.notSame(notSo(h), true).then(again, showError) })), showError);

/** Of the decision the caret is in. */
export async function askStood(tab: string | null): Promise<void> {
  const place = tab ? placeIn(tab) : undefined;
  const line = place && lineHere(place);
  if (!place || line === null || line === undefined || isPrivatePath(place.path)) return toast('Put the cursor in a decision first.');
  try {
    const text = await docs.readThrough(place.path);
    const d = decisionsIn({ path: place.path, title: '', text, day: '', with: [] }).find((x) => x.line === line);
    if (!d) return toast('That line isn’t a decision. Write it under a Decisions heading, or begin it with “Agreed:”.');
    const heard = isMeetingNote(place.path, getState().byPath.get(place.path)?.props ?? {}) ? (await window.nv.meets.stood([place.path])).find((h) => h.line === line) ?? null : null;
    openStood({ path: place.path, line, words: d.words, stood: d.stood ?? null, heard });
  } catch (e) {
    showError(e);
  }
}
