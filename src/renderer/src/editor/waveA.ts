// Wave A's editor parts (3.1), joined into setup.ts in one line each: outline mode (#2), comments (#3), writing in
// place (#10), media players and time stamps (#21) and citations (#22).

import type { Extension } from '@codemirror/state';
import type { FormatBarHost } from './formatBar';
import { isPrivatePath } from '../../../shared/private';
import { WRITE_ACTIONS } from '../../../shared/write-in-place';
import { outliner } from './outliner';
import { commentMarks } from './commentMarks';
import { mediaEmbeds } from './mediaEmbed';
import { citations } from './citations';
import { commentOnSelection } from '../state/comments';
import { getState } from '../state/store';

export { citeCompletions } from './citations';

const titleOf = (path: string) => path.split('/').pop()!.replace(/\.md$/i, '');

/** @param inBox one box of a free page. */
export function waveAExtensions(path: string, inBox = false): Extension {
  return [outliner(path, () => titleOf(path)), ...(isPrivatePath(path) ? [] : [commentMarks(path, inBox)]), mediaEmbeds(path), citations()];
}

/** The formatting bar's Comment and Write (left out of private notes, whose words go nowhere). */
export function waveAFormatBar(path: string): Partial<FormatBarHost> {
  if (isPrivatePath(path)) return {};
  return {
    comment: (view) => getState().canEdit && commentOnSelection(view, path),
    write: (view, action) => void import('./writeInPlace').then((m) => m.writeInPlace(view, path, action)),
    writeChoices: WRITE_ACTIONS.map((a) => ({ id: a.id, label: a.label })),
  };
}
