// Under a note something large was pasted into: what it holds, and one press to take it apart. Left alone, it goes away.

import { isPrivatePath } from '../../../../shared/private';
import { Btn, Tool } from '../../desk/kit/parts';
import type { NotePart, NotePlace } from '../types';
import { showError } from '../../state/store';
import { holdPasted, setPasted, takeItApart, takeNoteApart, usePasted } from './open';

function Below({ path, canEdit }: NotePlace) {
  const pasted = usePasted(path);
  if (!pasted || !canEdit) return null;
  return (
    <div className="n-bar x-below" role="status" onPointerEnter={holdPasted} onFocus={holdPasted} onPointerLeave={() => setPasted(pasted)}>
      <p>{pasted.says}</p>
      <Btn onClick={() => (takeItApart({ text: pasted.text, path }), setPasted(null))}>Take it apart</Btn>
      <Tool icon="close" name="Leave it as it is" onClick={() => setPasted(null)} />
    </div>
  );
}
export const heapNote: NotePart = {
  Below,
  menu: ({ path }) => (isPrivatePath(path) ? {} : { page: [{ label: 'Take it apart…', icon: 'list', run: () => void takeNoteApart(path).catch(showError) }] }),
};
