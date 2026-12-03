import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { VIEW_PROPERTY_KINDS, VIEW_PROPERTY_WORDS, viewPropertyName, type ViewPropertyKind } from '../../../../shared/views';
import { errorMessage } from '../../lib/errors';

interface Props {
  property?: string;
  kind?: ViewPropertyKind;
  names: string[];
  onSave(name: string, kind: ViewPropertyKind): void;
  onClose(): void;
  onReset?(): void;
}

export function ViewPropertyDialog({ property, kind, names, onSave, onClose, onReset }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(property ?? '');
  const [choice, setChoice] = useState<ViewPropertyKind>(kind ?? 'text');
  const [problem, setProblem] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = property ?? viewPropertyName(name);
    if (!key || (!property && names.some((existing) => existing.toLowerCase() === key.toLowerCase()))) {
      setProblem(key ? 'This view already has a property with that name.' : 'Choose a different property name.');
      nameInput.current?.focus();
      return;
    }
    try {
      onSave(key, choice);
      dialog.current?.close();
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <dialog ref={dialog} className="sv-property-dialog" aria-labelledby={`${id}-title`} onClose={onClose}>
      <form onSubmit={save}>
        <h2 id={`${id}-title`}>{property ? 'Change property type' : 'New property'}</h2>
        {property ? <p className="sv-faint">{property} · Existing values stay as they are until you edit them.</p> : (
          <label className="sv-formula-field" htmlFor={`${id}-name`}>
            Property name
            <input ref={nameInput} id={`${id}-name`} className="setting-input" autoFocus required maxLength={120} value={name}
              aria-describedby={`${id}-message`} aria-invalid={problem ? true : undefined}
              onChange={(event) => { setName(event.currentTarget.value); if (problem) setProblem(''); }} />
          </label>
        )}
        <fieldset>
          <legend>Property type</legend>
          <div className="sv-property-types">
            {VIEW_PROPERTY_KINDS.map((value) => (
              <label key={value}>
                <input type="radio" name="property-type" value={value} checked={choice === value} onChange={() => setChoice(value)} />
                {VIEW_PROPERTY_WORDS[value]}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="sv-property-feedback" id={`${id}-message`} role="status">{problem || (choice === 'relation' ? 'Pick notes from the library to link them to this record.' : 'Values are stored in the properties of each note.')}</p>
        <div className="dialog-actions">
          {onReset && <button type="button" className="button" onClick={() => { onReset(); dialog.current?.close(); }}>Use inferred type</button>}
          <button type="button" className="button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" className="button primary">{property ? 'Save type' : 'Add property'}</button>
        </div>
      </form>
    </dialog>
  );
}
