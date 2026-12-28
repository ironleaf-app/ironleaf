// Over a page being read: what has been tried with its numbers, and the one press that writes it.

import { useSyncExternalStore } from 'react';
import { sayNumber } from '../../../../shared/number-look';
import { joinNames } from '../../../../shared/words';
import { Btn } from '../../desk/kit/parts';
import type { NotePlace } from '../types';
import { book, onNumbers, titleOf, tried, tryOut, write } from './book';

export default function Strip({ path, canEdit }: NotePlace) {
  const set = useSyncExternalStore(onNumbers, tried);
  const b = book();
  const said = set.flatMap((s) => {
    const m = b.mark(s.ref);
    return m ? [`${m.name ?? 'a number'}${s.ref.path === path ? '' : ` in ${titleOf(s.ref.path)}`} at ${s.text ?? sayNumber(s.value, m.dress)}, not ${m.written}`] : [];
  });
  if (!said.length) return null;
  return (
    <div className="x-sums-over">
      <div className="x-sums-strip" role="status">
        <p>
          <b>Trying {joinNames(said.slice(0, 3))}{said.length > 3 ? ` and ${said.length - 3} more` : ''}.</b> {canEdit ? 'Nothing is written until you keep it.' : 'This note can’t be changed, so nothing is written.'}
        </p>
        <Btn kind="quiet" onClick={() => tryOut([])}>Put it back</Btn>
        {canEdit && <Btn kind="main" onClick={() => void write(set, path)}>Keep this</Btn>}
      </div>
    </div>
  );
}
