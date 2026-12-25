// The exercises to choose from: found by name, muscle or low impact, with your own added.

import { useState } from 'react';
import { MUSCLES, type HealthDb } from '../../../../../../shared/health';
import { Btn, Find, Pick, Row, Rows, Slip, Switch } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { H, type Act } from './useHealth';

interface Picked {
  name: string;
  exercise?: string;
}

export function Exercises({ db, act, onPick, onClose }: { db: HealthDb; act: Act; onPick?(e: Picked): void; onClose(): void }) {
  const [find, setFind] = useState('');
  const [muscle, setMuscle] = useState('');
  const [low, setLow] = useState(false);
  const typed = find.trim();
  const shown = db.exercises.filter((e) => e.name.toLowerCase().includes(typed.toLowerCase()) && (!muscle || e.muscles.includes(muscle)) && (!low || e.lowImpact));
  const add = () => void act(H().put('exercises', { name: typed, muscles: muscle ? [muscle] : [], custom: true, ...(low ? { lowImpact: true } : {}) }), `${typed} is one of your exercises.`).then((ok) => ok && (onPick ? onPick({ name: typed }) : setFind('')));
  return (
    <Slip wide onClose={onClose} name="Exercises">
      <div className="d-slip-in">
        <h2>{onPick ? 'Add an exercise' : 'Your exercises'}</h2>
        <div className="d-bar ps-exercise-bar">
          <Find autoFocus value={find} onChange={setFind} placeholder="Find an exercise" />
          <Pick name="Muscle" menu={() => [{ label: 'Any muscle', checked: !muscle, run: () => setMuscle('') }, { separator: true }, ...MUSCLES.map((m) => ({ label: cap(m), checked: m === muscle, run: () => setMuscle(m) }))]}>{muscle ? cap(muscle) : 'Any muscle'}</Pick>
          <span className="ps-switch"><Switch on={low} name="Low impact" onChange={setLow} />Low impact</span>
        </div>
        <div className="d-scroll ps-exercises">
          <Rows name="Exercises">
            {shown.map((e) => (
              <Row
                key={e.id}
                name={e.name}
                facts={[e.muscles.join(', '), e.equipment !== 'none' && e.equipment, e.lowImpact && 'low impact', e.custom && 'yours'].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}
                onOpen={onPick && (() => onPick({ name: e.name, exercise: e.id }))}
                menu={e.custom ? () => [{ label: 'Take it off your exercises', icon: 'trash', run: () => void act(H().remove('exercises', e.id), `${e.name} is taken off.`, () => H().put('exercises', { ...e })) }] : undefined}
              />
            ))}
          </Rows>
          {!shown.length && <p className="d-said">None by that name.</p>}
        </div>
        <div className="d-slip-acts">
          {typed && !db.exercises.some((e) => e.name.toLowerCase() === typed.toLowerCase()) && <Btn onClick={add}>Add “{typed}”</Btn>}
          <Btn kind={onPick ? undefined : 'main'} onClick={onClose}>{onPick ? 'Cancel' : 'Done'}</Btn>
        </div>
      </div>
    </Slip>
  );
}
