// The one answer above what is found: where a thing was last seen, what was done the last time, what was written at some
// moment, or what else a thing is called. Each is lines of the notes, and each opens where it stands.

import { useState } from 'react';
import { isoDay } from '../../../../../shared/days';
import { seenWords } from '../../../../../shared/noticed/money/seen';
import type { Answered as Told } from '../../../../../shared/noticed/find/answer';
import type { AlsoAs } from '../../../../../shared/noticed/find/same';
import type { LastTime } from '../../../../../shared/noticed/find/last-time';
import { undated } from '../../../../../shared/noticed/find/lines';
import type { From } from '../../../../../shared/noticed/types';
import { fullDay, upper } from '../../../../../shared/noticed/say';
import { bareWords } from '../../../../../shared/plain-text';
import * as A from '../../../state/actions';
import { showError, toast } from '../../../state/store';
import { Btn, Part, Row, Rows, Word } from '../../kit/parts';
import { saidTitle } from '../../work/notes';

const open = (f: From) => () => A.openAtLine(f.path, f.line ?? 0, 'current');
const said = (words?: string) => bareWords((words ?? '').replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '').replace(/^\s*\||\|\s*$/g, '').replace(/\s*\|\s*/g, ', ')).trim();
/** So many lines stand above what is found, and no more until they are asked for. */
const FEW = 6;

function Lines({ name, of, today, few = FEW }: { name: string; of: readonly (From & { worked?: true })[]; today: string; few?: number }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <Rows name={name}>
        {of.slice(0, all ? undefined : few).map((f) => <Row key={`${f.path}:${f.line}:${f.words}`} name={upper(f.day ? undated(said(f.words)) : said(f.words))} say={saidTitle(f.title)} facts={f.worked && 'Right again'} aside={f.day && upper(fullDay(f.day, today))} onOpen={open(f)} />)}
      </Rows>
      {of.length > few && !all && <p className="gf-rest"><Btn kind="quiet" onClick={() => setAll(true)}>{`Show the other ${of.length - few}`}</Btn></p>}
    </>
  );
}

function Last({ of, today }: { of: LastTime; today: string }) {
  const right = of.steps.findLast((s) => s.worked);
  const day = (iso: string) => fullDay(iso, today);
  return (
    <Part name="Last time">
      <p className="d-said">
        {right ? (right.day === of.day ? `It was ${day(of.day)}, and it was right again the same day.` : `It began ${day(of.day)}, and was right again ${day(right.day)}.`) : `It was ${day(of.day)}. No line says how it ended.`}
        {of.earlier.length > 0 && <> Before that: {of.earlier.map((e, i) => <span key={e.day + e.from.path}>{i > 0 && (i === of.earlier.length - 1 ? ' and ' : ', ')}<Word onClick={open(e.from)}>{day(e.day)}</Word></span>)}.</>}
      </p>
      <Lines name="What was done" of={of.steps} today={today} few={8} />
    </Part>
  );
}

function Same({ of, today, onSettled }: { of: AlsoAs; today: string; onSettled(): void }) {
  const settle = (key: string, words: string) => {
    const put = (back?: true) => window.nv.noticed.not(key, back).then(onSettled);
    void put().then(() => toast(words, { label: 'Undo', run: () => void put(true).catch(showError) }), showError);
  };
  const says = of.from[0];
  return (
    <Part
      name={`Also as “${of.b}”`}
      acts={<>{!of.sure && <Btn onClick={() => settle(`yes\n${of.key}`, 'Kept as the same thing.')}>These are the same</Btn>}<Btn kind="quiet" onClick={() => settle(of.key, 'Kept apart from now on.')}>Not the same</Btn></>}
    >
      <p className="d-said">
        {of.why ? <>{upper(of.why)}, in {of.from.map((f, i) => <span key={f.path + f.line}>{i > 0 && ' and '}<Word onClick={open(f)}>{saidTitle(f.title)}</Word></span>)}.</> : says.words ? <>“{said(says.words)}” in <Word onClick={open(says)}>{saidTitle(says.title)}</Word>.</> : <>It is the other name on <Word onClick={open(says)}>{saidTitle(says.title)}</Word>.</>}
      </p>
      <Lines name={`Lines that say ${of.b}`} of={of.lines} today={today} few={3} />
    </Part>
  );
}

export function Answered({ told, onSettled }: { told: Told; onSettled(): void }) {
  const today = isoDay(new Date());
  if (told.is === 'last') return <Last of={told.of} today={today} />;
  if (told.is === 'same') return <Same key={told.of.key} of={told.of} today={today} onSettled={onSettled} />;
  return (
    <Part name="Last seen">
      <Rows name="Last seen">
        {told.of.map((s) => {
          const { what, aside } = seenWords(s, today);
          return <Row key={`${s.from.path}:${s.from.line}:${s.thing}`} name={what} aside={aside} say={s.from.words?.replace(/^\||\|$/g, '').replace(/\s*\|\s*/g, ', ').trim()} onOpen={open(s.from)} />;
        })}
      </Rows>
    </Part>
  );
}
