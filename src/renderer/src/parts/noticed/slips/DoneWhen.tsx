// The one sentence that says when a project is finished, asked for on its own.

import { useState } from 'react';
import { doneWhenOf, MOST, tidyDoneWhen } from '../../../../../shared/done-when';
import { Btn, Field, Slip } from '../../../desk/kit/parts';
import { getState, showError, toast, useApp } from '../../../state/store';
import type { SlipOf } from '../slips';

export function DoneWhenSlip({ with: given, onClose }: SlipOf) {
  const { path, name } = given as { path: string; name: string };
  const canEdit = useApp((s) => s.canEdit);
  const [words, setWords] = useState(() => doneWhenOf(getState().byPath.get(path)?.props));
  const value = tidyDoneWhen(words);
  const keep = () => void window.nv.projects.edit(path, { kind: 'prop', key: 'done_when', value }).then(() => {
    onClose();
    toast('It says when it is done.', { label: 'Undo', run: () => void window.nv.projects.undo(path).then(() => toast('Put back as it was.'), showError) });
  }, showError);
  return (
    <Slip wide name="When is it done?" onClose={onClose}>
      <div className="d-slip-in">
        <h2>When is {name} done?</h2>
        <p className="d-slip-say">One plain sentence: what somebody could walk in and see. It stands on the project’s page, under what it is about.</p>
        <Field name="Done when"><textarea className="d-box" rows={2} autoFocus maxLength={MOST} value={words} placeholder="the last room is painted and the owner has the keys back" onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && value && (e.preventDefault(), keep())} /></Field>
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={!value || !canEdit} onClick={keep}>Keep it</Btn>
        </div>
      </div>
    </Slip>
  );
}
