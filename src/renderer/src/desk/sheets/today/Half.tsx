// The half-finished pile: notes stopped in the middle of, with the line each stops at, what it seems to be waiting for, and,
// when that has turned up in another note since, where. All of it on Put down; on Today, only those that can go on now.

import { useState } from 'react';
import { lastSentence, waitsWords, type Half } from '../../../../../shared/half';
import { midDay, plainDay } from '../../../../../shared/hub';
import { finishedAsIs, useHalf } from '../../../parts/said/half';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import { useStill } from '../../kit/still';

const stops = (h: Half): string => (h.how === 'empty' ? `Nothing is under “${h.part}” yet.` : `${h.how === 'cut' ? 'Stops at' : 'You left off at'} “${lastSentence(h.words)}”`);

function One({ h, today, canEdit }: { h: Half; today: string; canEdit: boolean }) {
  const { came } = h;
  const open = (e: MouseEvent | React.MouseEvent) => A.openAtLine(h.path, h.line, A.whereOf(e));
  return (
    <Row
      name={h.title}
      say={<>
        {stops(h)}
        {h.waits && <><br />{waitsWords(h.waits)}.</>}
        {came && <><br />It may be here now: “{lastSentence(came.words)}” in {came.title}.</>}
      </>}
      facts={<span>Last changed {midDay(plainDay(h.day, today)).replace(/^(?=\p{Lu})/u, 'on ')}</span>}
      always
      acts={<>
        {came && <Btn kind="quiet" title={`Go to where “${came.title}” says so`} onClick={(e) => A.openAtLine(came.path, came.line, A.whereOf(e))}>See it</Btn>}
        {canEdit && <Btn onClick={open}>Carry on</Btn>}
      </>}
      onOpen={open}
      menu={() => [{ label: 'It is finished as it is', icon: 'check', run: () => finishedAsIs(h) }]}
    />
  );
}

const MOST = 6;
/** Every one of them, for Put down. */
export function HalfPile({ today }: { today: string }) {
  const all = useStill(useHalf());
  const canEdit = useApp((s) => s.canEdit);
  const [every, setEvery] = useState(false);
  if (!all?.length) return null;
  return (
    <div className="t-pile"><Part name="Half finished" count={all.length}>
      <p className="d-said">Notes you stopped in the middle of, the latest first.</p>
      <Rows name="Half finished" className="t-said">
        {(every ? all : all.slice(0, MOST)).map((h) => <One key={h.key} h={h} today={today} canEdit={canEdit} />)}
      </Rows>
      {all.length > MOST && <Btn kind="quiet" onClick={() => setEvery(!every)}>{every ? 'Fewer' : `All ${all.length}`}</Btn>}
    </Part></div>
  );
}

/** On Today: what a note was waiting for has turned up, so it can go on. */
export function CanGoOn({ today }: { today: string }) {
  const all = useStill(useHalf());
  const canEdit = useApp((s) => s.canEdit);
  const now = (all ?? []).filter((h) => h.came).slice(0, 2);
  if (!now.length) return null;
  return (
    <Part name="You can finish this now" acts={all!.length > now.length ? <Btn kind="quiet" onClick={() => A.openSingle('put-down', 'current')}>All {all!.length} half finished</Btn> : undefined}>
      <Rows name="You can finish this now" className="t-said">
        {now.map((h) => <One key={h.key} h={h} today={today} canEdit={canEdit} />)}
      </Rows>
    </Part>
  );
}
