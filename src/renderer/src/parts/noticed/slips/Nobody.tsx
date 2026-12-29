// Steps nobody owns, each with a name to give it: the likeliest is there already, and nothing is written until it is kept.

import { useState } from 'react';
import { setTaskWho } from '../../../../../shared/tasks';
import { plural } from '../../../../../shared/words';
import { Btn, Field, Slip } from '../../../desk/kit/parts';
import { useJobs } from '../../../desk/work/jobs';
import { showError } from '../../../state/store';
import { putLines, readNoticed } from '../noticed';
import type { SlipOf } from '../slips';

interface Bare { path: string; line: number; raw: string; words: string; who: string }

export function NobodySlip({ of, with: given, onClose, onDone }: SlipOf & { onDone?(): void }) {
  const bare = given as readonly Bare[];
  const api = useJobs();
  const known = api.data?.known ?? [];
  const [who, setWho] = useState<Record<number, string>>(() => Object.fromEntries(bare.map((b, i) => [i, b.who])));
  const named = bare.flatMap((b, i) => (who[i]?.trim() ? [{ ...b, who: who[i].trim() }] : []));
  const keep = () => {
    // Its box and everything before its words stay as they stand: only the words after them change.
    void putLines(named.map((b) => ({ path: b.path, line: b.line, text: b.raw, next: setTaskWho(b.raw, b.who) })), `${plural(named.length, 'step')} ${named.length === 1 ? 'has a name' : 'have names'} now.`).then((did) => did && (onDone?.(), onClose(), void readNoticed()), showError);
  };
  return (
    <Slip wide name={of.words} onClose={onClose}>
      <div className="d-slip-in">
        <h2>{of.words}</h2>
        <p className="d-slip-say">Where a name is there already, that person has done the most like it. Leave one empty to leave it as it is.</p>
        <datalist id="noticed-known">{known.map((k) => <option key={k} value={k} />)}</datalist>
        <div className="nq-names">
          {bare.map((b, i) => (
            <Field key={`${b.path}:${b.line}`} name={b.words}><input className="d-box" list="noticed-known" value={who[i] ?? ''} placeholder="Nobody yet" onChange={(e) => setWho({ ...who, [i]: e.target.value })} /></Field>
          ))}
        </div>
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={!named.length} onClick={keep}>{named.length ? `Name ${plural(named.length, 'step')}` : 'Name them'}</Btn>
        </div>
      </div>
    </Slip>
  );
}
