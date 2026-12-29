// What goes with you today, ticked off at the door: what it is for, what has to be done with it first, and where it was last
// seen. A tick is kept, so the list can be closed and opened again; the box in the note is ticked once its whole line is.

import { useState } from 'react';
import { stopSays, type Leaving, type Take } from '../../../../../shared/noticed/day/leave';
import { clockAt } from '../../../../../shared/noticed/say';
import { Btn, Part, Row, Rows, Slip, Tick } from '../../../desk/kit/parts';
import { readJobs } from '../../../desk/work/jobs';
import * as A from '../../../state/actions';
import { showError, useApp } from '../../../state/store';
import { readNoticed } from '../noticed';
import type { SlipOf } from '../slips';

export function LeaveSlip({ with: given, onClose }: SlipOf) {
  const { stops, take } = given as Leaving;
  const canEdit = useApp((s) => s.canEdit);
  const [have, setHave] = useState<ReadonlySet<string>>(() => new Set(take.filter((t) => t.inHand).map((t) => t.key)));
  // The words after a box change as it is ticked, and unticking asks for them as they are now.
  const [boxes, setBoxes] = useState<Readonly<Record<string, string>>>({});
  const close = () => (onClose(), void readNoticed());
  const put = async (t: Take, on: boolean) => {
    const next = new Set(have);
    if (on) next.add(t.key); else next.delete(t.key);
    setHave(next);
    try {
      await window.nv.noticed.not(t.key, on ? undefined : true);
      if (!t.box || !canEdit) return;
      const at = `${t.box.path}\n${t.box.line}`;
      const line = take.filter((x) => x.box && `${x.box.path}\n${x.box.line}` === at);
      const all = line.every((x) => next.has(x.key));
      if (all === !!boxes[at]) return;
      const r = await window.nv.tasks.tick(t.box.path, t.box.line, boxes[at] ?? t.box.text, all);
      setBoxes((had) => { const { [at]: _, ...rest } = had; return all ? { ...rest, [at]: r.line.replace(/^\s*[-*+]\s+\[[^\]]\]\s+/, '') } : rest; });
      void readJobs(true);
    } catch (e) {
      showError(e);
    }
  };
  const open = (t: Take) => { close(); void (t.from.line === undefined ? A.openPath(t.from.path, { where: 'current' }) : A.openAtLine(t.from.path, t.from.line, 'current')); };
  const all = have.size >= take.length;
  // Under what each is for, once there is more than one thing to go to.
  const groups = [...stops.map((s, i) => ({ name: `${clockAt(s.at)}, ${s.name}`, of: take.filter((t) => t.for === i) })), { name: 'Also today', of: take.filter((t) => t.for === null) }].filter((g) => g.of.length);
  const rows = (of: readonly Take[], name: string) => (
    <Rows name={name}>
      {of.map((t) => (
        <Row
          key={t.key}
          tick={<Tick on={have.has(t.key)} name={`${t.words} is in hand`} onChange={(on) => void put(t, on)} />}
          name={t.words}
          facts={(t.does || t.seen) && <>{t.does && <span>{t.does}</span>}{t.seen && <span>{t.seen}</span>}</>}
          onOpen={() => open(t)}
        />
      ))}
    </Rows>
  );
  return (
    <Slip wide name="Before you leave" onClose={close}>
      <div className="d-slip-in">
        <h2>Before you leave</h2>
        <p className="d-slip-say">{stopSays(stops[0])}{stops.slice(0, 3).map((s) => s.booking && ` The booking for ${s.name} is ${s.booking}.`)}</p>
        <div className="dy-list">{groups.length > 1 ? groups.map((g) => <Part key={g.name} name={g.name}>{rows(g.of, g.name)}</Part>) : rows(take, 'What goes with you')}</div>
        <div className="d-slip-acts"><Btn kind={all ? 'main' : undefined} onClick={close}>{all ? 'That is everything' : 'Close'}</Btn></div>
      </div>
    </Slip>
  );
}
