// Who wanted a decision, who didn't and why: everybody who was there, each with a word against their name. What the minutes
// or the recording say is filled in already, with the lines it was taken from; nothing is written until it is kept.

import { useMemo, useState } from 'react';
import { isPerson, type Stood } from '../../../../../shared/meets/stood';
import { notePeople } from '../../../../../shared/meetings';
import { Btn, Field, PickOne, Slip, Word } from '../../../desk/kit/parts';
import { useJobs } from '../../../desk/work/jobs';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { keepStood, type OfDecision } from '../../meets/stood';
import type { SlipOf } from '../slips';

type Where = 'for' | 'against' | 'none';
const WHERE: { id: Where; label: string }[] = [{ id: 'for', label: 'Wanted it' }, { id: 'against', label: 'Against it' }, { id: 'none', label: 'Didn’t say' }];
interface One { who: string; is: Where; why: string }

export function StoodSlip({ with: given, onClose }: SlipOf) {
  const of = given as OfDecision;
  const known = useJobs().data?.known ?? [];
  const props = useApp((s) => s.byPath.get(of.path)?.props);
  const from = useMemo((): One[] => {
    const said: Stood = of.stood ?? of.heard?.stood ?? { for: [], against: [] };
    const all: One[] = [...said.for.map((who): One => ({ who, is: 'for', why: '' })), ...said.against.map((a): One => ({ who: a.who, is: 'against', why: a.why ?? '' }))];
    for (const who of notePeople('', props ?? {})) if (!all.some((x) => isPerson(x.who, who))) all.push({ who, is: 'none', why: '' });
    return all;
  }, [of, props]);
  const [all, setAll] = useState(from);
  const [more, setMore] = useState('');
  const set = (i: number, next: Partial<One>) => setAll(all.map((x, k) => (k === i ? { ...x, ...next } : x)));
  const add = () => {
    const who = more.trim();
    if (who && !all.some((x) => isPerson(x.who, who))) setAll([...all, { who, is: 'for', why: '' }]);
    setMore('');
  };
  const stood: Stood = { for: all.filter((x) => x.is === 'for').map((x) => x.who), against: all.filter((x) => x.is === 'against').map((x) => ({ who: x.who, ...(x.why.trim() && { why: x.why.trim() }) })) };
  const none = !stood.for.length && !stood.against.length;
  return (
    <Slip wide name="Who spoke for it" onClose={onClose}>
      <div className="d-slip-in">
        <h2>Who spoke for it</h2>
        <p>“{of.words}”</p>
        {!of.stood && of.heard?.said.map((l) => (
          <p key={`${l.line}:${l.words}`} className="x-heard">
            {l.by ? `${l.by} said` : 'The notes say'}: <Word onClick={(e) => (onClose(), A.openAtLine(of.path, l.line, A.whereOf(e)))}>“{l.words}”</Word>
          </p>
        ))}
        <datalist id="stood-known">{known.map((k) => <option key={k} value={k} />)}</datalist>
        <ul className="x-who">
          {all.map((x, i) => (
            <li key={x.who}>
              <b>{x.who}</b>
              <PickOne name={`What ${x.who} thought`} of={WHERE} value={x.is} onChange={(is) => set(i, { is })} />
              {x.is === 'against' && <input className="d-box" aria-label={`Why ${x.who} was against it`} placeholder="Why, in a few words" value={x.why} maxLength={160} onChange={(e) => set(i, { why: e.target.value.replace(/[()]/g, '') })} />}
            </li>
          ))}
        </ul>
        <Field name="Somebody else"><input className="d-box" list="stood-known" value={more} placeholder="A name, then Enter" onChange={(e) => setMore(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && more.trim()) { e.preventDefault(); add(); } }} onBlur={add} /></Field>
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={none && !of.stood} onClick={() => (onClose(), void keepStood(of, stood))}>{none && of.stood ? 'Take it off' : 'Keep it'}</Btn>
        </div>
      </div>
    </Slip>
  );
}
