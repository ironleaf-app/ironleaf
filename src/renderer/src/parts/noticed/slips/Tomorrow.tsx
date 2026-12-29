// Tomorrow, tried tonight, opened from its line on Today. Finishing the day ends with the same walk.

import type { NextDay } from '../../../../../shared/noticed/day/tomorrow';
import { upper } from '../../../../../shared/noticed/say';
import { Btn, Slip } from '../../../desk/kit/parts';
import { TomorrowWalk, walkSays } from '../../day/TomorrowWalk';
import { readNoticed } from '../noticed';
import type { SlipOf } from '../slips';

export function TomorrowSlip({ with: given, onClose }: SlipOf) {
  const w = given as NextDay;
  const close = () => (onClose(), void readNoticed());
  return (
    <Slip wide name={`${upper(w.words)}, tried tonight`} onClose={close}>
      <div className="d-slip-in">
        <h2>{upper(w.words)}, tried tonight</h2>
        <p className="d-slip-say">{walkSays(w)}</p>
        <div className="dy-list"><TomorrowWalk of={w} onLeave={onClose} /></div>
        <div className="d-slip-acts"><Btn kind="main" onClick={close}>Close</Btn></div>
      </div>
    </Slip>
  );
}
