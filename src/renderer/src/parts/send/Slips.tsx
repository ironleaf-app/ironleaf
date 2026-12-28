// The slips a sent note opens, by what they are for.

import { strangerNote } from '../../../../shared/send-say';
import type { Answers, AskedThere } from '../../../../shared/send-answers';
import { answerWords } from '../../../../shared/send-gaps';
import { Btn, Slip } from '../../desk/kit/parts';
import { newNote, openPath } from '../../state/actions';
import { getState, showError } from '../../state/store';
import { Make } from './Make';
import type { SendSlip } from './open';
import { Side } from './Side';
import { sendById, show } from './state';

export function SendSlips({ slip, onClose }: { slip: SendSlip; onClose(): void }) {
  switch (slip.what) {
    case 'make': return <Make path={slip.path} onClose={onClose} />;
    case 'side': return <Side id={slip.id} onClose={onClose} />;
    case 'stranger': return <Stranger answers={slip.answers} there={slip.there} onClose={onClose} />;
    case 'gone': return <Gone id={slip.id} name={slip.name} onClose={onClose} />;
  }
}

/** Not asked from here, so there is no note to lay it on: read as words, and a note only if the person says so. */
function Stranger({ answers, there, onClose }: { answers: Answers; there: AskedThere; onClose(): void }) {
  const lines = [
    ...there.ask.filter((q) => answers.gaps[q.id] !== undefined).map((q) => [q.label, answerWords('day', answers.gaps[q.id])]),
    ...there.ticks.filter((t) => answers.ticks[t.id] !== undefined).map((t) => [t.label, answers.ticks[t.id] ? 'Ticked' : 'Not ticked']),
    ...Object.values(answers.words).map((w) => ['A line they changed', w.replace(/[\ufffc\n]+/g, ' … ')]),
    ...Object.values(answers.remarks).map((w) => ['A remark', w]),
  ];
  const keep = (): void => {
    onClose();
    void newNote(undefined, 'tab', strangerNote(there.title, answers.name, answers, there), `${there.title} from ${answers.name}`);
  };
  return (
    <Slip onClose={onClose} name="An answer to something this PC didn’t send">
      <div className="d-slip-in">
        <h2>An answer to something this PC didn’t send</h2>
        <p className="d-slip-say">It says it is “{there.title}”, filled in by {answers.name}. Nothing here can say whether that is so.</p>
        <dl className="x-send-strange">{lines.slice(0, 200).map(([q, a], i) => <div key={i}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
        {!lines.length && <p className="d-slip-say">Nothing is filled in.</p>}
        <div className="d-slip-acts">
          <Btn onClick={onClose}>Leave it</Btn>
          {getState().canEdit && lines.length > 0 && <Btn kind="main" onClick={keep}>Keep it as a new note</Btn>}
        </div>
      </div>
    </Slip>
  );
}

function Gone({ id, name, onClose }: { id: string; name: string; onClose(): void }) {
  const r = sendById(id);
  const back = (): void =>
    void window.nv.send.bringBack(id).then((path) => {
      onClose();
      const now = sendById(id);
      if (now) show(now, name);
      openPath(path);
    }, showError);
  return (
    <Slip onClose={onClose} name="The note isn’t here any more">
      <div className="d-slip-in">
        <h2>The note isn’t here any more</h2>
        <p className="d-slip-say">{name} has answered “{r?.title}”, but that note isn’t in your notes now. The answers are safe. Its words as you sent them can be put back as a note, with the answers in pencil on it.</p>
        <div className="d-slip-acts">
          <Btn onClick={onClose}>Not now</Btn>
          {getState().canEdit && <Btn kind="main" onClick={back}>Put the note back</Btn>}
        </div>
      </div>
    </Slip>
  );
}
