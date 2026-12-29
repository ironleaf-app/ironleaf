// Written a year ago: each note with what it says, to be told it is still true, put right where it stands, or opened. What
// was answered stays in its place until the slip is closed.

import { useState } from 'react';
import type { Still } from '../../../../../shared/noticed/money/still';
import { quote } from '../../../../../shared/noticed/say';
import { plural } from '../../../../../shared/words';
import { Btn, Field, Slip } from '../../../desk/kit/parts';
import * as A from '../../../state/actions';
import { showError } from '../../../state/store';
import { check } from '../../days/checking';
import { putLines, readNoticed } from '../noticed';
import type { SlipOf } from '../slips';

export function StillSlip({ of, with: given, onClose }: SlipOf) {
  const { of: notes, change } = given as { of: Still[]; change?: true };
  const [answered, setAnswered] = useState<Readonly<Record<string, string>>>({});
  const [changing, setChanging] = useState(change ? notes[0].path : '');
  const say = (path: string, words: string) => setAnswered((had) => ({ ...had, [path]: words }));
  const close = () => {
    onClose();
    // Asked once a week: what is left waits for the next one.
    if (of.on.includes('today') && Object.keys(answered).length) void window.nv.noticed.not(of.key).then(readNoticed, showError);
  };
  const open = (s: Still) => { close(); void A.openAtLine(s.path, s.facts[0].line, 'current'); };
  const right = (s: Still) => { say(s.path, 'Checked'); void check(s.path, { months: 12 }).catch((e: unknown) => { say(s.path, ''); showError(e); }); };
  return (
    <Slip wide name="Still true?" onClose={close}>
      <div className="d-slip-in">
        <h2>Still true?</h2>
        <p className="d-slip-say">{notes.length === 1 ? 'Nobody has touched this for a year.' : 'Nobody has touched these for a year.'} What is still true is marked as checked, and asked about again in a year.</p>
        <ul className="mo-still">
          {notes.map((s) => (
            <li key={s.path} data-done={answered[s.path] ? '' : undefined}>
              {changing === s.path && !answered[s.path] ? <Change of={s} onKeep={() => setChanging('')} onDone={() => { say(s.path, 'Changed'); setChanging(''); }} /> : <>
                <div>
                  {s.facts.map((f) => <p key={f.line}>{f.words}</p>)}
                  <small>In {quote(s.title)}, last changed in {s.since}{s.more ? `, with ${plural(s.more, 'line')} more like ${s.facts.length + s.more > 2 ? 'these' : 'this'}` : ''}</small>
                </div>
                <div className="mo-still-acts">
                  {answered[s.path] ? <span className="mo-listed">{answered[s.path]}</span> : <>
                    <Btn onClick={() => right(s)}>Still true</Btn>
                    <Btn kind="quiet" onClick={() => setChanging(s.path)}>Change it</Btn>
                    <Btn kind="quiet" onClick={() => open(s)}>Open</Btn>
                  </>}
                </div>
              </>}
            </li>
          ))}
        </ul>
        <div className="d-slip-acts"><Btn kind={Object.keys(answered).length ? 'main' : 'quiet'} onClick={close}>Close</Btn></div>
      </div>
    </Slip>
  );
}

const IS = { price: 'What it costs', phone: 'The number', hours: 'When it is open', address: 'Where it is', rule: 'The rule' } as const;
function Change({ of: s, onKeep, onDone }: { of: Still; onKeep(): void; onDone(): void }) {
  const [now, setNow] = useState(() => s.facts.map((f) => f.raw.slice(f.from, f.to)));
  const changes = s.facts.flatMap((f, i) => { const next = now[i].replace(/\s+/g, ' ').trim(); return next && next !== f.raw.slice(f.from, f.to) ? [{ path: s.path, line: f.line, text: f.raw, next: f.raw.slice(0, f.from) + (/^\s*\|/.test(f.raw) ? next.replace(/\|/g, '\\|') : next) + f.raw.slice(f.to) }] : []; });
  const save = () => void putLines(changes, `Changed in ${quote(s.title)}.`).then((did) => did && onDone(), showError);
  return (
    <form className="mo-still-change" onSubmit={(e) => { e.preventDefault(); if (changes.length) save(); }}>
      <small>In {quote(s.title)}</small>
      {s.facts.map((f, i) => (
        <Field key={f.line} name={/^\s*\|/.test(f.raw) ? f.words : IS[f.is]}>
          <textarea className="d-box" rows={1} value={now[i]} autoFocus={!i} onChange={(e) => setNow(now.with(i, e.target.value.replace(/\n/g, ' ')))} />
        </Field>
      ))}
      <div className="mo-still-acts">
        <Btn type="submit" disabled={!changes.length}>Save it</Btn>
        <Btn kind="quiet" onClick={onKeep}>Leave it as it was</Btn>
      </div>
    </form>
  );
}
