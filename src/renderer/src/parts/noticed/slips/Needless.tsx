// A meeting with everything on its agenda settled: each thing with what settled it, and the note that goes out in its place.

import type { Letter as Words } from '../../../../../shared/letters';
import { midDay, plainDay } from '../../../../../shared/hub';
import type { Settled } from '../../../../../shared/meets/needless';
import { joinNames, plural } from '../../../../../shared/words';
import { Btn, Rows, Row, Slip } from '../../../desk/kit/parts';
import { bare } from '../../../desk/sheets/meeting/say';
import * as A from '../../../state/actions';
import { today } from '../../days/known';
import { notThis } from '../noticed';
import { openSlip } from '../open';
import type { SlipOf } from '../slips';

const HOW = { decided: 'Decided', done: 'Done', answered: 'Answered' } as const;

export function NeedlessSlip({ of, with: given, onClose }: SlipOf) {
  const m = given as { path: string; name: string; people: string[]; settled: Settled[]; letter: Words };
  return (
    <Slip wide name={of.words} onClose={onClose}>
      <div className="d-slip-in">
        <h2>{of.words}</h2>
        <p>Each thing on the agenda, and what settled it.</p>
        <div className="x-settled">
          <Rows name="What settled it">
            {m.settled.map(({ item, by }) => (
              <Row
                key={item}
                name={item}
                say={`${HOW[by.is]} ${midDay(plainDay(by.day, today())).replace(/^(?=\p{Lu})/u, 'on ')}${by.with.length && by.is !== 'done' ? ` with ${joinNames(by.with.length > 3 ? [...by.with.slice(0, 2), plural(by.with.length - 2, 'other')] : by.with)}` : ''}: “${by.words}”`}
                facts={<span>{bare(by.title)}</span>}
                data={{ 'data-whole': '' }}
                title="Open it where it was settled"
                onOpen={(e) => (onClose(), by.line === undefined ? void A.openPath(by.path, { where: A.whereOf(e) }) : A.openAtLine(by.path, by.line, A.whereOf(e)))}
              />
            ))}
          </Rows>
        </div>
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" title="It isn’t brought up again" onClick={() => (onClose(), notThis(of))}>Keep the meeting</Btn>
          <Btn kind="main" title="A message to read, change and send yourself" onClick={(e) => openSlip(of, { is: 'letter', label: 'Write', of: m.letter }, e.currentTarget)}>Write the note instead</Btn>
        </div>
      </div>
    </Slip>
  );
}
