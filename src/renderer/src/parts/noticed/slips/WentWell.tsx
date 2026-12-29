// What went well, to show somebody: each in a plain sentence that opens where it stands. What isn't for them is left out by
// its tick; the rest is put in a message.

import { useState } from 'react';
import { asMine, wellNamed, type Well } from '../../../../../shared/noticed/day/went-well';
import { isoOf } from '../../../../../shared/hub';
import { Btn, Row, Rows, Slip, Tick } from '../../../desk/kit/parts';
import { Letter } from '../../../desk/work/Letter';
import { act } from '../noticed';
import type { SlipOf } from '../slips';

export function WentWellSlip({ of, with: given, onClose }: SlipOf) {
  const { of: well, from } = given as { of: Well[]; from: string };
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState(false);
  const chosen = well.filter((w) => !off.has(w.key));
  const title = wellNamed(from, isoOf(Date.now()));
  if (sending) return <Letter of={{ who: '', subject: title, words: `Hi,\n\nHere is what went well this week.\n\n${chosen.map((w) => `- ${asMine(w.words)}`).join('\n')}\n` }} onClose={onClose} />;
  return (
    <Slip wide name="What went well" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{title}</h2>
        <div className="dy-list">
          <Rows name="What went well">
            {well.map((w) => <Row key={w.key} tick={<Tick on={!off.has(w.key)} name={`Keep in: ${w.words}`} onChange={(on) => setOff((had) => { const next = new Set(had); if (on) next.delete(w.key); else next.add(w.key); return next; })} />} name={w.words} onOpen={() => (onClose(), void act(of, { is: 'open', label: '', path: w.from.path, line: w.from.line }, document.body))} />)}
          </Rows>
        </div>
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={!chosen.length} onClick={() => setSending(true)}>Send it</Btn>
        </div>
      </div>
    </Slip>
  );
}
