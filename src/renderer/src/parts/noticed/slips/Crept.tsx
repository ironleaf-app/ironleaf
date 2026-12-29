// How a bill went up: each price and the day it began, drawn and written down, what it comes to, and a letter asking for
// the old one.

import type { Letter } from '../../../../../shared/letters';
import type { Rise } from '../../../../../shared/noticed/money/rises';
import { fullDay, money, upper } from '../../../../../shared/noticed/say';
import { Curve } from '../../../desk/kit/figures';
import { Btn, Slip, Word } from '../../../desk/kit/parts';
import * as A from '../../../state/actions';
import { openSlip } from '../open';
import type { SlipOf } from '../slips';

const upBy = (was: number, now: number): string => { const p = ((now - was) / was) * 100; return `${p < 10 ? Math.round(p * 10) / 10 : Math.round(p)}%`; };

export function CreptSlip({ of, with: given, onClose }: SlipOf) {
  const { rise: r, letter, today } = given as { rise: Rise; letter: Letter; today: string };
  const go = (path: string, line?: number) => { onClose(); void (line === undefined ? A.openPath(path, { where: 'current' }) : A.openAtLine(path, line, 'current')); };
  // Kept in one note, the day itself opens its row.
  const one = new Set(r.points.map((p) => p.from.path)).size === 1;
  return (
    <Slip wide name="How it went up" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{upper(r.name)}</h2>
        <p className="d-slip-say">{of.say}</p>
        <Curve name={r.name} of={r.points.map((p) => ({ iso: p.day, n: p.v }))} say={money} axis={money} today={today} height={150} />
        <table className="d-table">
          <thead><tr><th>From</th>{!one && <th>Where it says so</th>}<th data-n>Price{r.each}</th><th data-n>Up by</th></tr></thead>
          <tbody>
            {r.points.map((p, i) => (
              <tr key={p.day}>
                <td>{one ? <Word onClick={() => go(p.from.path, p.from.line)}>{fullDay(p.day, today)}</Word> : fullDay(p.day, today)}</td>
                {!one && <td><Word onClick={() => go(p.from.path, p.from.line)}>{p.from.title}</Word></td>}
                <td data-n>{money(p.v)}</td>
                <td data-n>{i ? upBy(r.points[i - 1].v, p.v) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" onClick={() => openSlip(of, { is: 'letter', label: 'Ask for the old price', of: letter }, null)}>Ask for the old price</Btn>
        </div>
      </div>
    </Slip>
  );
}
