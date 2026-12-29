// What changed your mind: one subject from the first time it was written about to now, with the note where it turned. Asked
// for from a line, from some words picked out, or from what was looked for.

import { Fragment, useEffect, useState } from 'react';
import { midDay, plainDay } from '../../../../../shared/hub';
import type { Stage, Thought } from '../../../../../shared/meets/turned';
import { quote } from '../../../../../shared/noticed/say';
import { plural } from '../../../../../shared/words';
import { Btn, Row, Rows, Slip, Wait } from '../../../desk/kit/parts';
import { bare } from '../../../desk/sheets/meeting/say';
import * as A from '../../../state/actions';
import { showError } from '../../../state/store';
import { today } from '../../days/known';
import { onDay } from '../../meets/against';
import type { SlipOf } from '../slips';

const since = (iso: string) => midDay(plainDay(iso, today()));

const Said = ({ of, again, close }: { of: Thought; again: readonly Thought[]; close(): void }) => (
  <Row
    name={`“${of.words}”`}
    facts={<><span>{bare(of.title)}</span>{again.length > 0 && <span>said again {again.length === 1 ? '' : `${plural(again.length, 'time')}, the last `}{onDay(again.at(-1)!.day)}</span>}</>}
    aside={plainDay(of.day, today())}
    data={{ 'data-whole': '' }}
    title="Open it where it was written"
    onOpen={(e) => (close(), A.openAtLine(of.path, of.line, A.whereOf(e)))}
  />
);

export function TurnedSlip({ with: given, onClose }: SlipOf) {
  const { subject, path } = given as { subject: string; path: string };
  const [stages, setStages] = useState<Stage[] | null>(null);
  useEffect(() => {
    let on = true;
    void (async () => {
      const got = await window.nv.meets.turned(subject, path);
      // Shown once, whole: what an AI finds never comes in over what is being read.
      const more = got.ask ? await window.nv.meets.turnedAsk(subject, path).catch(() => []) : [];
      if (on) setStages(more.length ? more : got.stages);
    })().catch((e) => (showError(e), on && setStages([])));
    return () => void (on = false);
  }, [subject, path]);
  const turns = (stages?.length ?? 1) - 1;
  const first = stages?.[0];
  return (
    <Slip wide name="How this changed" onClose={onClose}>
      <div className="d-slip-in">
        <h2>How {quote(subject, 80)} changed</h2>
        {!stages ? <Wait lines={3} /> : !first ? <p>Nothing else in your notes says what was thought about this.</p> : (
          <>
            <p>{turns ? `It turned ${turns === 1 ? 'once' : turns === 2 ? 'twice' : `${turns} times`} since ${since(first.first.day)}.` : `It has been the same since ${since(first.first.day)}.`}</p>
            <div className="x-settled">
              <Rows name="What was thought, oldest first">
                {stages.map((s, i) => (
                  <Fragment key={`${s.first.path}:${s.first.line}`}>
                    {i > 0 && <li className="x-turn">{s.is && s.was ? <>Here it turned: <b>{s.is}</b>, where it was {s.was}</> : 'Here it turned'}</li>}
                    <Said of={s.first} again={s.again} close={onClose} />
                  </Fragment>
                ))}
              </Rows>
            </div>
          </>
        )}
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
        </div>
      </div>
    </Slip>
  );
}
