// Which open steps do nothing towards the sentence that says when a project is finished, as an AI reads them. The person knows
// the work: each is pressed away or let go, and neither happens by itself.

import { useEffect, useState } from 'react';
import type { Stray, Strays } from '../../../../../shared/done-when';
import { quote } from '../../../../../shared/noticed/say';
import { bareWords } from '../../../../../shared/plain-text';
import { unmarked } from '../../../../../shared/step-marks';
import { setTaskMark } from '../../../../../shared/tasks';
import { plural } from '../../../../../shared/words';
import { Btn, Row, Rows, Slip, Wait } from '../../../desk/kit/parts';
import { askedToStop, errorMessage } from '../../../lib/errors';
import * as A from '../../../state/actions';
import { showError, toast, useApp } from '../../../state/store';
import { putLines } from '../noticed';
import type { SlipOf } from '../slips';

/** The steps that seem to be for something else, each pressed away or let go. */
export function ServesSlip({ with: given, onClose }: SlipOf) {
  const { path, words } = given as { path: string; words: string };
  const canEdit = useApp((s) => s.canEdit);
  const [is, setIs] = useState<Strays | null>(null);
  const [failed, setFailed] = useState('');
  const [go, setGo] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed('');
    window.nv.serves.look(path).then((v) => live && setIs(v), (e) => live && !askedToStop(e) && setFailed(errorMessage(e)));
    return () => void (live = false);
  }, [path, go]);
  const close = () => (is || failed || void window.nv.serves.stop(), onClose());
  const drop = (s: Stray) => setIs((v) => v && { ...v, marks: v.marks.filter((m) => m.key !== s.key) });
  const belongs = (s: Stray) => void window.nv.serves.belongs(path, s.key).then(() => (drop(s), toast('It won’t be pointed at again.', { label: 'Undo', run: () => void window.nv.serves.belongs(path, s.key, true).then(() => setGo((n) => n + 1), showError) })), showError);
  const letGo = (s: Stray) => void putLines([{ path: s.path, line: s.line, text: s.raw, next: setTaskMark(s.raw, '-') }], `${quote(s.words, 48)} is let go.`).then((did) => did && drop(s), showError);
  const n = is?.marks.length ?? 0;
  const says = !is ? '' : is.of < 3 ? 'There are too few open steps to hold against it.' : is.most ? 'Most of its steps seem to be for something else, so the sentence may say too little. Say a bit more of what has to be there at the end.' : n ? `Of the ${plural(is.of, 'open step')} read, ${n === 1 ? 'this one seems' : 'these seem'} to be for something else. You know the work: say which belong.` : 'Nothing stands out: its open steps all seem to serve it.';
  return (
    <Slip wide name="Which steps don’t serve it" onClose={close}>
      <div className="d-slip-in">
        <h2>Which steps don’t serve it</h2>
        <p className="d-slip-say"><b>Done when</b> {words}.</p>
        <div className="nq-marks" aria-live="polite">
          {failed ? <p>{failed}</p> : !is ? <Wait lines={3} name="Reading the steps" /> : <p>{says}</p>}
          {n > 0 && (
            <Rows name="Steps that may be for something else">
              {is!.marks.map((s) => (
                <Row key={s.key} name={bareWords(unmarked(s.words)).trim()} say={`${s.why}.`} always onOpen={() => (close(), A.openAtLine(s.path, s.line, 'current'))}
                  acts={canEdit && <><Btn kind="quiet" title="It stays on the list, marked as let go. Nothing is deleted" onClick={() => letGo(s)}>Let it go</Btn><Btn onClick={() => belongs(s)}>It belongs</Btn></>} />
              ))}
            </Rows>
          )}
        </div>
        <div className="d-slip-acts">
          <span className="d-gap" />
          {failed && <Btn onClick={() => setGo((x) => x + 1)}>Ask again</Btn>}
          <Btn kind="quiet" onClick={close}>{is || failed ? 'Close' : 'Stop'}</Btn>
        </div>
      </div>
    </Slip>
  );
}
