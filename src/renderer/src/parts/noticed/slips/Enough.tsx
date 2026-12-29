// What today has left: what can wait, with the day it would go to, and what has to stay and why. What is ticked moves with
// one press and one Undo; as it is ticked, what that leaves is said.

import { useState } from 'react';
import { soonDay } from '../../../../../shared/ahead';
import { moveWords, type Stays, type Waits } from '../../../../../shared/noticed/day/enough';
import { aboutTime, inWords } from '../../../../../shared/noticed/say';
import { Btn, Part, Row, Rows, Slip, Tick } from '../../../desk/kit/parts';
import { showError } from '../../../state/store';
import { act, putLines, readNoticed } from '../noticed';
import type { SlipOf } from '../slips';

export function EnoughSlip({ of, with: given, onClose }: SlipOf) {
  const { today, room, stays, waits, go, done } = given as { today: string; room: number; stays: Stays[]; waits: Waits[]; go: number; done: boolean };
  const [off, setOff] = useState<ReadonlySet<number>>(() => new Set(waits.map((_, i) => i).filter((i) => i >= go)));
  const chosen = waits.filter((_, i) => !off.has(i));
  const left = [...stays, ...waits.filter((_, i) => off.has(i))].reduce((t, x) => t + x.min, 0);
  const open = (x: Stays) => (onClose(), void act(of, { is: 'open', label: '', path: x.path, line: x.line }, document.body));
  const move = () => void putLines(chosen.map((w) => ({ path: w.path, line: w.line, text: w.raw, next: w.next })), `${moveWords(chosen.length, chosen.map((w) => w.to), today)}${left ? '' : ' That is enough for today.'}`).then((did) => did && (onClose(), void readNoticed()), showError);
  const says = !chosen.length ? `Nothing moves. ${left ? `About ${aboutTime(left)} of work stays, with ${room < 15 ? 'no time left' : `about ${aboutTime(room)}`} for it.` : ''}`
    : !left ? 'With these moved, nothing is left on today.'
      : `With ${chosen.length === 1 ? 'this' : 'these'} moved, about ${aboutTime(left)} of work stays, with ${room < 15 ? 'no time left' : `about ${aboutTime(room)}`} for it.`;
  return (
    <Slip wide name={of.words} onClose={onClose}>
      <div className="d-slip-in">
        <h2>{done ? 'That is enough for today' : 'What can wait'}</h2>
        <p className="d-slip-say" aria-live="polite">{says}</p>
        <div className="dy-list">
          <Part name="Can wait">
            <Rows name="Can wait">
              {waits.map((w, i) => <Row key={`${w.path}:${w.line}`} tick={<Tick on={!off.has(i)} name={`Let “${w.words}” wait`} onChange={(on) => setOff((had) => { const next = new Set(had); if (on) next.delete(i); else next.add(i); return next; })} />} name={w.words} facts={`${w.why}. About ${aboutTime(w.min)}`} aside={off.has(i) ? 'Stays today' : soonDay(w.to, today)} onOpen={() => open(w)} />)}
            </Rows>
          </Part>
          {stays.length > 0 && (
            <Part name="Stays today">
              <Rows name="Stays today">{stays.map((s) => <Row key={`${s.path}:${s.line}`} name={s.words} facts={s.why} aside={`About ${aboutTime(s.min)}`} onOpen={() => open(s)} />)}</Rows>
            </Part>
          )}
        </div>
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={!chosen.length} onClick={move}>{chosen.length < 2 ? 'Let it wait' : chosen.length === 2 ? 'Let both wait' : `Let ${chosen.length === waits.length ? 'all' : 'these'} ${inWords(chosen.length)} wait`}</Btn>
        </div>
      </div>
    </Slip>
  );
}
