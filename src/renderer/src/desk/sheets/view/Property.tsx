// A new property for the notes of a view, or what one of them holds: words, a number, a day, a tick, links.

import { useState } from 'react';
import { VIEW_PROPERTY_KINDS, viewPropertyName, type ViewPropertyKind } from '../../../../../shared/views';
import { showError } from '../../../state/store';
import { Btn, Field, PickOne, Slip } from '../../kit/parts';

const WORDS: Record<ViewPropertyKind, string> = { text: 'Words', number: 'A number', date: 'A day', checkbox: 'A tick', relation: 'Links to notes' };

export function PropertySlip({ name: given, kind: now, taken, onKeep, onReset, onClose }: { name: string; kind: ViewPropertyKind; taken: string[]; onKeep(name: string, kind: ViewPropertyKind): void; onReset?(): void; onClose(): void }) {
  const [name, setName] = useState(given);
  const [kind, setKind] = useState(now);
  const key = given || viewPropertyName(name);
  const wrong = given || !name.trim() ? '' : !key ? 'That name is used by the app itself. Pick another.' : taken.some((t) => t.toLowerCase() === key.toLowerCase()) ? 'These notes already have one of that name.' : '';
  const keep = () => {
    if (!key || wrong) return;
    try {
      onKeep(key, kind);
      onClose();
    } catch (err) {
      showError(err);
    }
  };
  return (
    <Slip onClose={onClose} name={given ? `What ${given} holds` : 'A new property'}>
      <form className="d-slip-in" onSubmit={(e) => (e.preventDefault(), keep())}>
        <h2>{given ? `What ${given} holds` : 'A new property'}</h2>
        <p className="d-slip-say">{given ? 'What is already written stays as it is until you change it.' : 'It gets a column here, and each note keeps its own value.'}</p>
        {!given && <Field name="Name" help={wrong || undefined}><input className="d-box" autoFocus maxLength={120} value={name} placeholder="Supplier" aria-invalid={!!wrong} onChange={(e) => setName(e.target.value)} /></Field>}
        <PickOne<ViewPropertyKind> name="It holds" value={kind} onChange={setKind} of={VIEW_PROPERTY_KINDS.map((id) => ({ id, label: WORDS[id] }))} />
        <div className="d-slip-acts">
          {onReset && <Btn onClick={() => (onReset(), onClose())}>Work it out from the notes</Btn>}
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <button type="submit" className="d-btn" data-kind="main" disabled={!key || !!wrong}>{given ? 'Keep' : 'Add it'}</button>
        </div>
      </form>
    </Slip>
  );
}
