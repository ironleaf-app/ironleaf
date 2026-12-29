// Two people on what may be one job, side by side: whose it is, where it stands and when it is for. Either opens; nothing is
// changed from here.

import { isoOf, plainDay } from '../../../../../shared/hub';
import type { SameJob } from '../../../../../shared/noticed/finders/two-of-one';
import { Btn, Slip } from '../../../desk/kit/parts';
import * as A from '../../../state/actions';
import { openSlip } from '../open';
import type { SlipOf } from '../slips';

export function TwiceSlip({ of, with: given, onClose }: SlipOf) {
  const two = given as SameJob[];
  const today = isoOf(Date.now());
  const letter = of.acts.find((a) => a.is === 'letter');
  return (
    <Slip wide name="One job, or two?" onClose={onClose}>
      <div className="d-slip-in">
        <h2>One job, or two?</h2>
        <p className="d-slip-say">If it is one, one of them can stop. If it isn’t, leave them as they are.</p>
        <div className="nq-two">
          {two.map((j) => (
            <section key={`${j.path} ${j.line}`} aria-label={j.project}>
              <h3>{j.project}</h3>
              <p>{j.words}</p>
              <dl>
                <dt>Who</dt><dd>{j.who}</dd>
                <dt>{j.done ? 'Done' : 'For'}</dt><dd>{j.done ? plainDay(j.done, today) : j.due ? plainDay(j.due, today) : 'No day yet'}</dd>
              </dl>
              <Btn onClick={() => (onClose(), A.openAtLine(j.path, j.line, 'current'))}>Open it there</Btn>
            </section>
          ))}
        </div>
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          {letter?.is === 'letter' && <Btn kind="main" onClick={(e) => openSlip(of, letter, e.currentTarget)}>{letter.label}</Btn>}
        </div>
      </div>
    </Slip>
  );
}
