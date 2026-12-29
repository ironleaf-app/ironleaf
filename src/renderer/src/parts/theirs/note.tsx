// Above a message that was kept for later: whom it is to and until when, and one press to read it again and send it.

import { useMemo, useState } from 'react';
import { firstName } from '../../../../shared/letters';
import { messageOf, messageSent } from '../../../../shared/theirs/message';
import { whenSaid } from '../../../../shared/theirs/reader';
import { Btn } from '../../desk/kit/parts';
import { Letter } from '../../desk/work/Letter';
import { showError } from '../../state/store';
import { changeNote } from '../before/on';
import type { NotePart, NotePlace } from '../types';
import { myZone } from './state';

function KeptAbove({ path, text, canEdit }: NotePlace) {
  const kept = useMemo(() => messageOf(text), [text]);
  const [open, setOpen] = useState(false);
  if (!kept || kept.done) return null;
  const first = firstName(kept.who);
  const now = Date.now();
  const sent = () => void changeNote(path, messageSent, `The message to ${first} is ticked off.`).catch(showError);
  return (
    <>
      <div className="n-bar x-said" role="status">
        <p>A message to {kept.who}{kept.due && (kept.due > now ? `, kept until ${whenSaid(kept.due, now, myZone()).replace(/^(?:on|at) /, '')}` : ', and it is time to send it')}.</p>
        <Btn kind="main" onClick={() => setOpen(true)}>Read it and send it</Btn>
      </div>
      {open && <Letter of={kept} kept={path} onClose={() => setOpen(false)} onDone={canEdit ? sent : undefined} />}
    </>
  );
}
export const theirsNote: NotePart = { Says: KeptAbove };
