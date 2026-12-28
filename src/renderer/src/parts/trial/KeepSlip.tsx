// What will be written, in one short list, before a pencilled plan becomes the real one.

import { useEffect, useRef } from 'react';
import { changeWords, tryName } from '../../../../shared/trial-say';
import type { Trial, TrialChange, TrialPlan } from '../../../../shared/trial';
import { Btn, Slip } from '../../desk/kit/parts';

const MOST = 14;

export function KeepSlip({ open, plan, one, changes, left, onKeep, onClose }: { open?: boolean; plan: TrialPlan; one: Trial; changes: readonly TrialChange[]; /** What can't be written. */ left: readonly TrialChange[]; onKeep(): void; onClose(): void }) {
  const form = useRef<HTMLFormElement>(null);
  // The slip gives the keys to its first button as it opens; Enter is for keeping.
  useEffect(() => void (open && form.current?.querySelector<HTMLElement>('[type=submit]')?.focus()), [open]);
  const rows = changes.filter((c) => !left.includes(c)).map((c) => changeWords(c, plan));
  return (
    <Slip wide open={open} onClose={onClose} name="Keep this">
      <form ref={form} className="d-slip-in" onSubmit={(e) => (e.preventDefault(), onKeep())}>
        <h2>Keep ‘{tryName({ ...one, changes: [...changes] })}’</h2>
        <p className="d-slip-say">{rows.length === 1 ? `1 change will be written into ${plan.name}. Undo takes it back.` : `${rows.length} changes will be written into ${plan.name}, together, so one Undo takes them all back.`}</p>
        <table className="d-table x-trial-keep">
          <thead><tr><th>What</th><th>Now</th><th>Will be</th></tr></thead>
          <tbody>{rows.slice(0, MOST).map((r) => <tr key={r.key}><td>{r.what}</td><td>{r.was}</td><td>{r.now}</td></tr>)}</tbody>
        </table>
        {rows.length > MOST && <p className="d-slip-say">And {rows.length - MOST} more.</p>}
        {left.length > 0 && <p className="d-slip-say">{left.map((c) => `‘${c.what}’`).join(', ')} can’t be written from here, so {left.length === 1 ? 'it stays' : 'they stay'} as {left.length === 1 ? 'it is' : 'they are'}.</p>}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Not yet</Btn>
          <Btn kind="main" type="submit" disabled={!rows.length}>Keep this</Btn>
        </div>
      </form>
    </Slip>
  );
}
