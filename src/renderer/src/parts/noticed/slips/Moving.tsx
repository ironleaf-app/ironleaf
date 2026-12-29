// The thing that keeps being put off, asked about once: made smaller, given to somebody, put on a day that holds, or let go.
// Whichever it is, one Undo has it back, and it isn't asked again.

import { useMemo, useState } from 'react';
import { addDays, daysApart, midDay, plainDay, weekOf } from '../../../../../shared/hub';
import { smaller, type MovingJob } from '../../../../../shared/noticed/finders/moving';
import { inWords, quote } from '../../../../../shared/noticed/say';
import { setTaskDue, setTaskMark, setTaskWho } from '../../../../../shared/tasks';
import { plural } from '../../../../../shared/words';
import { Btn, Field, PickOne, Slip } from '../../../desk/kit/parts';
import { useJobs } from '../../../desk/work/jobs';
import { showError } from '../../../state/store';
import { putLines } from '../noticed';
import type { SlipOf } from '../slips';

type How = 'smaller' | 'give' | 'day' | 'go';
const HOW: readonly { id: How; label: string }[] = [
  { id: 'smaller', label: 'Make it smaller' },
  { id: 'give', label: 'Give it to somebody' },
  { id: 'day', label: 'Give it a day that holds' },
  { id: 'go', label: 'Let it go' },
];

/** Where the keys are when it opens: a slip otherwise puts them on its first press. */
const startHere = (el: HTMLElement | null) => el?.setAttribute('autofocus', '');

export function MovingSlip({ of, with: given, onClose }: SlipOf) {
  const job = given as MovingJob;
  const api = useJobs();
  const { today } = api;
  const [how, setHow] = useState<How>('smaller');
  const [parts, setParts] = useState(['', '', '']);
  const [who, setWho] = useState('');
  const monday = addDays(weekOf(today)[0], 7);
  const [day, setDay] = useState(monday);
  const due = useMemo(() => (api.jobs ?? []).filter((j) => !j.t.done && !j.who && j.t.due === day).length, [api.jobs, day]);
  const typed = parts.map((p) => p.trim()).filter(Boolean);
  // The first bit is for the day it had, or for today when that has gone by.
  const first = !job.due ? null : job.due < today ? today : job.due;
  const change: Record<How, { ok: boolean; next: () => string; press: string; said: string }> = {
    smaller: { ok: typed.length > 1, next: () => smaller(job.raw, typed, first, job.time), press: typed.length > 1 ? `Make it ${inWords(typed.length)}` : 'Make it smaller', said: `It is ${inWords(typed.length)} smaller jobs now.` },
    give: { ok: !!who.trim(), next: () => setTaskWho(job.raw, who.trim()), press: who.trim() ? `Give it to ${who.trim()}` : 'Give it to somebody', said: `${who.trim()} has it now.` },
    day: { ok: !!day && day >= today, next: () => setTaskDue(job.raw, day, job.time), press: day ? `Keep it for ${midDay(plainDay(day, today))}` : 'Choose a day', said: `It is for ${midDay(plainDay(day || today, today))} now.` },
    go: { ok: true, next: () => setTaskMark(job.raw, '-'), press: 'Let it go', said: `${quote(job.words, 48)} is let go.` },
  };
  const is = change[how];
  const keep = () => void putLines([{ path: job.path, line: job.line, text: job.raw, next: is.next() }], is.said, of).then((did) => did && onClose(), showError);
  return (
    <Slip wide name={of.words} onClose={onClose}>
      <div className="d-slip-in">
        <h2>{of.words}</h2>
        <p className="d-slip-say">{of.say} You are asked once: whatever you choose, it won’t be brought up again.</p>
        <PickOne name="What to do with it" value={how} onChange={setHow} of={HOW} />
        <div className="nq-names">
          {how === 'smaller' && ['The first bit', 'Then', 'And then'].map((name, i) => (
            <Field key={name} name={name} help={i || !first ? undefined : `For ${midDay(plainDay(first, today))}. The rest have no day until you give them one.`}>
              <input className="d-box" ref={i ? undefined : startHere} autoFocus={!i} value={parts[i]} placeholder={i === 2 ? 'If it takes three' : undefined} onChange={(e) => setParts(parts.map((p, k) => (k === i ? e.target.value : p)))} />
            </Field>
          ))}
          {how === 'give' && (
            <Field name="Who does it" help="Their name goes on its line. It keeps its day.">
              <datalist id="moving-known">{(api.data?.known ?? []).map((k) => <option key={k} value={k} />)}</datalist>
              <input className="d-box" autoFocus list="moving-known" value={who} onChange={(e) => setWho(e.target.value)} />
            </Field>
          )}
          {how === 'day' && (
            <Field name="The day" help={day ? `${due ? `${plural(due, 'other thing')} of yours ${due === 1 ? 'is' : 'are'} due that day` : 'Nothing else of yours is due that day'}${daysApart(today, day) > 21 ? ', and it is more than three weeks off' : ''}.` : undefined}>
              <input className="d-box" type="date" autoFocus min={today} value={day} onChange={(e) => setDay(e.target.value)} />
            </Field>
          )}
          {how === 'go' && <p className="d-slip-say">Its line stays where it is written, marked as let go. It comes off every list, and nothing is deleted.</p>}
        </div>
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={!is.ok || !api.canEdit} onClick={keep}>{is.press}</Btn>
        </div>
      </div>
    </Slip>
  );
}
