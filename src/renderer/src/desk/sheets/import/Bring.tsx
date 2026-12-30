// Bringing notes in, on one slip: how to get them out of the other place, what was found and where it will go, then what
// came in.

import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../../lib/errors';
import * as A from '../../../state/actions';
import { Btn, Field, Meter, Slip, Wait } from '../../kit/parts';
import type { Came, Found, Made, Way } from './ways';

type Step = { at: 'how' | 'looking' } | { at: 'found'; found: Found } | { at: 'coming'; found: Found; say: string; part: number } | { at: 'done'; came: Came; undone?: string } | { at: 'wrong'; why: string };

/** What was left out, combined or kept beside, each under its own name with why. */
const Lists = ({ of }: { of: Came['lists'] }) => of.filter((l) => l.of.length).map((l) => (
  <details key={l.name} className="pl-more">
    <summary>{l.name} <span className="d-count">{l.of.length}</span></summary>
    <ul className="pl-names">{l.of.slice(0, 50).map((o, i) => <li key={i}>{A.titleOf(o.what)}{o.why && <small>{o.why}</small>}</li>)}</ul>
  </details>
));

export function Bring({ way, onClose, onMade, onUndone }: { way: Way; onClose(): void; onMade(made: Made): void; onUndone(): void }) {
  const [step, setStep] = useState<Step>({ at: 'how' });
  const [into, setInto] = useState('');
  const slip = useRef<HTMLDivElement>(null);
  // Each step is answered by Enter.
  useEffect(() => slip.current?.querySelector<HTMLElement>('[data-first]')?.focus(), [step.at]);
  const attempt = (job: Promise<Step>) => void job.then(setStep, (err) => setStep({ at: 'wrong', why: errorMessage(err) }));
  const show = (found: Found | null): Step => {
    setInto(found?.into ?? '');
    return found ? { at: 'found', found } : { at: 'how' };
  };
  const look = (find: () => Promise<Found | null>) => {
    setStep({ at: 'looking' });
    attempt(find().then(show));
  };
  const go = (found: Found) => {
    setStep({ at: 'coming', found, say: 'Bringing them in', part: 0 });
    attempt((async () => {
      const last = found.again && into.trim() && into.trim() !== found.into ? await found.again(into.trim()) : found;
      const came = await last.go((say, part) => setStep({ at: 'coming', found, say, part }));
      if (came.made) onMade(came.made);
      return { at: 'done', came };
    })());
  };
  const busy = step.at === 'looking' || step.at === 'coming';
  const close = () => {
    if (busy) return;
    if (step.at === 'found') step.found.stop?.();
    onClose();
  };
  const open = (path: string, beside?: string) => {
    onClose();
    A.openPath(path, { reuse: true });
    if (beside) A.openPath(beside, { where: 'right' });
  };
  return (
    <Slip onClose={close} name={way.name}>
      <div ref={slip} className="d-slip-in">
        {step.at === 'how' && (
          <>
            <h2>{way.name}</h2>
            <p className="d-slip-say">{way.how}</p>
            <div className="d-slip-acts">
              <Btn kind="quiet" onClick={close}>Cancel</Btn>
              {way.picks.map((p, i) => <Btn key={p.label} kind={i === way.picks.length - 1 ? 'main' : undefined} data-first={i === way.picks.length - 1 || undefined} onClick={() => look(p.find)}>{p.label}</Btn>)}
            </div>
          </>
        )}
        {step.at === 'looking' && <><h2>Looking at what is there</h2><Wait lines={3} name="Looking" /></>}
        {step.at === 'found' && (
          <form className="pl-form" onSubmit={(e) => (e.preventDefault(), go(step.found))}>
            <h2>{step.found.title}</h2>
            <p className="d-slip-say">{step.found.say}</p>
            {step.found.into !== undefined && <Field name="They go in" help="A folder in your notes. It is made if it isn’t there."><input className="d-box" value={into} onChange={(e) => setInto(e.target.value)} /></Field>}
            {step.found.sample.length > 0 && <ul className="pl-names" aria-label="Some of them">{step.found.sample.slice(0, 6).map((n) => <li key={n}>{n.replace(/\.md$/i, '').replaceAll('/', ' / ')}</li>)}{step.found.more > 0 && <li>and {step.found.more.toLocaleString('en-AU')} more</li>}</ul>}
            {step.found.lists && <Lists of={step.found.lists} />}
            {step.found.warn && <p className="d-said">{step.found.warn}</p>}
            <p className="d-said">Nothing has been written yet.</p>
            <div className="d-slip-acts">
              <Btn kind="quiet" onClick={close}>Cancel</Btn>
              <Btn kind="main" type="submit" data-first>Bring them in</Btn>
            </div>
          </form>
        )}
        {step.at === 'coming' && (
          <>
            <h2>{step.say}</h2>
            <Meter done={step.part} of={1} say={step.part ? `${Math.round(step.part * 100)}%` : ''} />
            {step.found.stop && <div className="d-slip-acts"><Btn title="What has come in stays" onClick={step.found.stop}>Stop</Btn></div>}
          </>
        )}
        {step.at === 'done' && (
          <>
            <h2>{step.undone ? 'Taken out again' : 'They are in'}</h2>
            <p className="d-slip-say">{step.undone ?? step.came.words}</p>
            {!step.undone && !!step.came.both?.length && (
              <div>
                <p className="d-said">Changed here and there both. Yours is kept as it was, with the other beside it.</p>
                <ul className="pl-names">{step.came.both.map((b) => <li key={b.theirs}><button type="button" className="d-link" title="Open both, side by side" onClick={() => open(b.yours, b.theirs)}>{A.titleOf(b.yours)}</button></li>)}</ul>
              </div>
            )}
            {!step.undone && <Lists of={step.came.lists} />}
            <div className="d-slip-acts">
              {step.came.undo && !step.undone && <Btn kind="quiet" onClick={() => attempt(step.came.undo!().then((undone) => (onUndone(), { ...step, undone })))}>Undo</Btn>}
              {step.came.first && !step.undone && <Btn onClick={() => open(step.came.first!)}>Open the first</Btn>}
              <Btn kind="main" data-first onClick={close}>Done</Btn>
            </div>
          </>
        )}
        {step.at === 'wrong' && (
          <>
            <h2>That didn’t work</h2>
            <p className="d-slip-say">{step.why}</p>
            <div className="d-slip-acts">
              <Btn kind="quiet" onClick={close}>Close</Btn>
              <Btn kind="main" data-first onClick={() => setStep({ at: 'how' })}>Try again</Btn>
            </div>
          </>
        )}
      </div>
    </Slip>
  );
}
