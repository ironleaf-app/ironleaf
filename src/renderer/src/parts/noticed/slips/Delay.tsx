// What a week's delay is made of: each figure with the line it came from, any of them left out with a press, and what it
// has come to.

import { useState } from 'react';
import { comesTo } from '../../../../../shared/noticed/finders/delay';
import { aWeek, leftKey, type Delay } from '../../../../../shared/noticed/money/delay';
import { money, upper } from '../../../../../shared/noticed/say';
import { Btn, Slip, Tick, Word } from '../../../desk/kit/parts';
import * as A from '../../../state/actions';
import { showError } from '../../../state/store';
import { readNoticed } from '../noticed';
import type { SlipOf } from '../slips';

export function DelaySlip({ with: given, onClose }: SlipOf) {
  const { path, name, delay } = given as { path: string; name: string; delay: Delay };
  const [d, setD] = useState(delay);
  const go = (to: string, line?: number) => { onClose(); void (line === undefined ? A.openPath(to, { where: 'current' }) : A.openAtLine(to, line, 'current')); };
  const count = (key: string, on: boolean) => {
    setD((was) => ({ ...was, of: was.of.map((r) => (r.key === key ? { ...r, out: on ? undefined : true } : r)) }));
    void window.nv.noticed.not(leftKey(path, key), on).then(readNoticed, showError);
  };
  const week = aWeek(d);
  return (
    <Slip wide name="What a delay costs" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{week ? `Each week late costs about ${money(week)}` : 'Nothing is counted'}</h2>
        <p className="d-slip-say">{week ? comesTo(d) : 'Tick what runs on while this project does.'} These are what the notes of {name} say it pays while it runs. Leave out what stops, or is paid anyway.</p>
        <table className="d-table mo-delay">
          <thead><tr><th>What runs on</th><th>As written</th><th data-n>A week</th></tr></thead>
          <tbody>
            {d.of.map((r) => (
              <tr key={r.key} data-out={r.out}>
                <td><span className="mo-tick"><Tick on={!r.out} name={`Count ${r.name}`} onChange={(on) => count(r.key, on)} /><span>{upper(r.name)}</span></span></td>
                <td><Word title={`Where ${r.from.title} says it`} onClick={() => go(r.from.path, r.from.line)}>{r.said}</Word></td>
                <td data-n>{money(Math.round(r.week))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="d-slip-acts"><Btn kind="main" onClick={onClose}>Close</Btn></div>
      </div>
    </Slip>
  );
}
