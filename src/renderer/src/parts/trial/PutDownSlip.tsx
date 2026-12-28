// What were you about to do? One line and Enter, and the desk clears. The first guess is already there to be kept or
// typed over; every guess is words from an open sheet, and says which.

import { useEffect, useRef, useState } from 'react';
import { plural } from '../../../../shared/words';
import { joinNames } from '../../../../shared/words';
import * as A from '../../state/actions';
import { showError } from '../../state/store';
import { Btn, Field, Slip } from '../../desk/kit/parts';
import { askPutDown, putDownCount } from './downs';
import { lookAtDesk, putDown, type Asked } from './putDown';

const MOST = 5;

export default function PutDownSlip() {
  const [on, setOn] = useState<Asked | null>(null);
  const [name, setName] = useState('');
  const [line, setLine] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => void lookAtDesk().then((a) => (setOn(a), setName(a.name), setLine(a.line)), showError), []);
  // Chosen, so a word typed takes the guess's place and Enter keeps it.
  useEffect(() => void (on && (box.current?.focus(), box.current?.select())), [on]);
  if (!on) return null;
  const close = () => askPutDown(false);
  const go = () => {
    close();
    void putDown(name.trim() || on.name || 'What you were doing', line.trim(), on.again).catch(showError);
  };
  const from = on.guesses.find((g) => g.words === line);
  const others = on.guesses.filter((g) => g.words !== line);
  const sheets = on.sheets.length > MOST ? [...on.sheets.slice(0, MOST - 1), `${on.sheets.length - MOST + 1} more`] : on.sheets;
  const down = putDownCount();
  return (
    <Slip wide open onClose={close} name="Put this down">
      <form className="d-slip-in" onSubmit={(e) => (e.preventDefault(), go())}>
        <h2>Put this down</h2>
        <div>
          <Field name="What were you about to do?"><textarea ref={box} rows={1} className="d-box x-trial-next" value={line} maxLength={400} placeholder="Ring the tiler about the grout" onChange={(e) => setLine(e.target.value.replace(/\n+/g, ' '))} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.preventDefault(), go())} /></Field>
          {from && <p className="x-trial-from">{from.is === 'writing' ? 'The sentence you were in the middle of' : 'The next open task'} in {from.from}. Type over it if it was something else.</p>}
        </div>
        {others.length > 0 && (
          <div className="x-trial-guesses">
            <span>{from ? 'Or was it' : 'Was it'}</span>
            <ul>{others.map((g) => <li key={g.words}><button type="button" onClick={() => (setLine(g.words), box.current?.focus())}>‘{g.words}’<small>{g.from}</small></button></li>)}</ul>
          </div>
        )}
        <Field name="Called"><input className="d-box" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></Field>
        <p className="d-slip-say">
          {plural(on.sheets.length, 'sheet')} kept as {on.sheets.length === 1 ? 'it lies' : 'they lie'}: {joinNames(sheets)}. Pick {on.sheets.length === 1 ? 'it' : 'them'} up again from Put down.
          {on.locked > 0 && ` ${plural(on.locked, 'private note')} left out: nothing about ${on.locked === 1 ? 'it' : 'them'} is kept.`}
        </p>
        <div className="d-slip-acts">
          {down > 0 && <Btn kind="quiet" className="x-trial-there" onClick={() => (close(), A.openSingle('put-down', 'current'))}>{plural(down, 'thing')} put down already</Btn>}
          <Btn kind="quiet" onClick={close}>Not now</Btn>
          <Btn kind="main" type="submit">Put it down</Btn>
        </div>
      </form>
    </Slip>
  );
}
