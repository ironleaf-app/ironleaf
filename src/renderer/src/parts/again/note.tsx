// Above an update that was written from the week: what it was written from, and, where there is an AI, a press that puts it
// in the person's own voice. The strip goes once it has been read.

import { useEffect, useState, useSyncExternalStore } from 'react';
import { heldWords } from '../../desk/sheets/today/UpdateDue';
import { Btn } from '../../desk/kit/parts';
import { plural } from '../../../../shared/words';
import { askedToStop } from '../../lib/errors';
import { useAi } from '../../state/ai';
import { showError, toast } from '../../state/store';
import type { NotePart, NotePlace } from '../types';
import { drafted } from './week';

function DraftedAbove(at: NotePlace) {
  const all = useSyncExternalStore(drafted.hear, drafted.all);
  const ai = useAi();
  const [busy, setBusy] = useState(false);
  const mine = all[at.path];
  useEffect(() => () => void (busy && window.nv.again.voiceStop()), [busy]);
  if (!mine || !at.canEdit) return null;
  const held = heldWords(mine.put);
  const voice = async () => {
    const was = at.text;
    setBusy(true);
    try {
      const got = await window.nv.again.voice(at.path, was);
      if (!got.put) return void toast('It reads like your last ones already. Nothing was changed.');
      at.change(got.text);
      const left = got.kept ? `${plural(got.kept, 'line')} would have changed a fact, so ${got.kept === 1 ? 'it stays' : 'they stay'} as drafted.` : 'The facts are the same.';
      toast(`${plural(got.put, 'line')} put the way you put things. ${left}`, { label: 'Undo', run: () => at.change(was) }, 12000);
    } catch (e) {
      if (!askedToStop(e)) showError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="n-bar x-said" role="status">
      <p>{held ? `Written from your week: ${held}.` : 'Begun from your last ones.'} Read it through before it goes.</p>
      {ai && <Btn disabled={busy} onClick={() => void voice()}>{busy ? 'Listening to your last ones' : 'Put it my way'}</Btn>}
      {busy ? <Btn kind="quiet" onClick={() => void window.nv.again.voiceStop()}>Stop</Btn> : <Btn kind="quiet" onClick={() => drafted.read(at.path)}>It is right</Btn>}
    </div>
  );
}
export const againNote: NotePart = { Says: DraftedAbove };
