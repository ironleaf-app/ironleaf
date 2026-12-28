// What a property holds, for every note at once: words, one of a few choices with a colour each, a person, a file, an
// address. A new one for the notes of a view, or one they have. And its name, changed over this table or everywhere.

import { useEffect, useRef, useState } from 'react';
import { colourFor, MAX_CHOICES, PROP_SORTS, type PropSort } from '../../../../../shared/prop-book';
import { viewPropertyName } from '../../../../../shared/views';
import { isEnterKey } from '../../../lib/enterKey';
import { renameProperty, usesWords, type ChoiceNow, type PropAnswer } from '../../../state/propBook';
import { showError } from '../../../state/store';
import { openMenu } from '../../../components/Menu';
import type { PropUses } from '../../../../../main/prop-book';
import { Btn, Field, PickOne, Slip, Tool } from '../../kit/parts';
import { colourItems } from './Choice';

export const SORT_WORDS: Record<PropSort, string> = {
  text: 'Words', number: 'A number', date: 'A day', checkbox: 'A tick', choice: 'One of a few', choices: 'Several of a few',
  person: 'A person', relation: 'Links to notes', file: 'A file', url: 'A web address', email: 'An email address', phone: 'A phone number',
};
const SAYS: Partial<Record<PropSort, string>> = {
  person: 'Pick from your people, or write a new one.',
  file: 'Press it to bring one in from this PC. It is kept with your notes.',
  url: 'Press it to open the page.',
  email: 'Press it to write to them.',
  phone: 'Press it to ring, where this PC can.',
};

/** The choices, each with its colour: written, coloured, put in order, taken out. */
function ChoiceList({ choices, set }: { choices: ChoiceNow[]; set(next: ChoiceNow[]): void }) {
  const list = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<number | null>(null);
  const focus = (i: number) => requestAnimationFrame(() => list.current?.querySelectorAll<HTMLInputElement>('input')[i]?.focus());
  const put = (i: number, patch: Partial<ChoiceNow>) => set(choices.map((c, at) => (at === i ? { ...c, ...patch } : c)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= choices.length || from === to) return;
    const next = choices.toSpliced(from, 1);
    next.splice(to, 0, choices[from]);
    set(next);
  };
  const add = (i = choices.length) => {
    if (choices.length >= MAX_CHOICES) return;
    set(choices.toSpliced(i, 0, { name: '', colour: colourFor(`${choices.length}`) }));
    focus(i);
  };
  return (
    <div className="ch-list">
      <span className="ch-list-name">The choices, in order</span>
      <ul ref={list}>
        {choices.map((c, i) => (
          <li
            key={c.was ?? i}
            draggable
            data-held={held === i || undefined}
            onDragStart={() => setHeld(i)}
            onDragEnd={() => setHeld(null)}
            onDragOver={(e) => {
              if (held === null) return;
              e.preventDefault();
              if (held !== i) move(held, i), setHeld(i);
            }}
          >
            <button type="button" className="ch-dot" data-c={c.colour} aria-label={`Colour of ${c.name || 'this choice'}`} title="Its colour" onClick={(e) => openMenu(e.currentTarget, colourItems(c.colour, (colour) => put(i, { colour })))} />
            <input
              className="d-box"
              aria-label={`Choice ${i + 1}`}
              maxLength={80}
              value={c.name}
              placeholder="Name it"
              onChange={(e) => put(i, { name: e.target.value })}
              onKeyDown={(e) => {
                if (isEnterKey(e)) e.preventDefault(), add(i + 1);
                else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                  e.preventDefault();
                  const to = i + (e.key === 'ArrowUp' ? -1 : 1);
                  move(i, to);
                  focus(Math.max(0, Math.min(choices.length - 1, to)));
                } else if (e.key === 'Backspace' && !c.name && choices.length > 1) e.preventDefault(), set(choices.toSpliced(i, 1)), focus(Math.max(0, i - 1));
              }}
            />
            <Tool icon="chevronUp" name={`Move ${c.name || 'it'} up`} tabIndex={-1} disabled={!i} onClick={() => move(i, i - 1)} />
            <Tool icon="chevronDown" name={`Move ${c.name || 'it'} down`} tabIndex={-1} disabled={i === choices.length - 1} onClick={() => move(i, i + 1)} />
            <Tool icon="close" name={`Take ${c.name || 'it'} out of the list`} onClick={() => set(choices.toSpliced(i, 1))} />
          </li>
        ))}
      </ul>
      <Btn kind="quiet" disabled={choices.length >= MAX_CHOICES} onClick={() => add()}>Another choice</Btn>
    </div>
  );
}

export function PropertySlip({ name: given, kind: now, choices: had, taken, onKeep, onReset, onClose }: { name: string; kind: PropSort; choices: ChoiceNow[]; taken: string[]; onKeep(name: string, answer: PropAnswer): void | Promise<void>; onReset?(): void; onClose(): void }) {
  const [name, setName] = useState(given);
  const [kind, setKind] = useState(now);
  const [choices, setChoices] = useState(had);
  const [busy, setBusy] = useState(false);
  const listed = kind === 'choice' || kind === 'choices';
  const key = given || viewPropertyName(name);
  const wrong = given || !name.trim() ? '' : !key ? 'That name is used by the app itself. Pick another.' : taken.some((t) => t.toLowerCase() === key.toLowerCase()) ? 'These notes already have one of that name.' : '';
  const twice = listed && choices.find((c, i) => c.name.trim() && choices.findIndex((d) => d.name.trim().toLowerCase() === c.name.trim().toLowerCase()) !== i);
  // One with new words that another has already: they become one, which is a thing people want.
  const joined = twice && choices.filter((c) => c.name.trim().toLowerCase() === twice.name.trim().toLowerCase());
  const keep = async () => {
    if (!key || wrong || busy) return;
    setBusy(true);
    try {
      await onKeep(key, { kind, choices: listed ? choices.filter((c) => c.name.trim()) : [] });
      onClose();
    } catch (err) {
      setBusy(false);
      showError(err);
    }
  };
  const choose = (next: PropSort) => {
    setKind(next);
    if ((next === 'choice' || next === 'choices') && !choices.length) setChoices([{ name: '', colour: 'blue' }]);
  };
  return (
    <Slip onClose={onClose} name={given ? `What ${given} holds` : 'A new column'}>
      <form className="d-slip-in ch-slip" onSubmit={(e) => (e.preventDefault(), void keep())}>
        <h2>{given ? `What ${given} holds` : 'A new column'}</h2>
        <p className="d-slip-say">{given ? 'The same in every table, on every board and on the note itself. What is already written stays as it is.' : 'It gets a column here, and each note keeps its own value.'}</p>
        {!given && <Field name="Name" help={wrong || undefined}><input className="d-box" autoFocus maxLength={120} value={name} placeholder="Supplier" aria-invalid={!!wrong} onChange={(e) => setName(e.target.value)} /></Field>}
        <div className="ch-sorts">
          <PickOne<PropSort> name="It holds" value={kind} onChange={choose} of={PROP_SORTS.map((id) => ({ id, label: SORT_WORDS[id] }))} />
        </div>
        {SAYS[kind] && <p className="d-slip-say">{SAYS[kind]}</p>}
        {listed && <ChoiceList choices={choices} set={setChoices} />}
        {joined && joined.length > 1 && <p className="d-slip-say" role="status">Two of them say {twice.name.trim()}, so they become one.</p>}
        <div className="d-slip-acts">
          {onReset && <Btn onClick={() => (onReset(), onClose())}>Work it out from the notes</Btn>}
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <button type="submit" className="d-btn" data-kind="main" disabled={!key || !!wrong || busy}>{busy ? 'Keeping it' : given ? 'Keep' : 'Add it'}</button>
        </div>
      </form>
    </Slip>
  );
}

/** A column's name changed: only the heading over this table, or the property itself in every note that has it. */
export function RenameSlip({ name, heading, onHeading, onDone, onClose }: { name: string; heading?: string; onHeading?(next: string): void; onDone?(to: string): void; onClose(): void }) {
  const [words, setWords] = useState(heading ?? name);
  const [uses, setUses] = useState<PropUses | null>(null);
  const [where, setWhere] = useState<'notes' | 'heading'>('notes');
  const [busy, setBusy] = useState(false);
  const to = words.replace(/\s+/g, ' ').trim();
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => void window.nv.props.uses(name, to && to !== name ? to : undefined).then((u) => {
      if (!live) return;
      setUses(u);
      if (u.own && onHeading) setWhere('heading');
    }, () => {}), uses ? 250 : 0);
    return () => ((live = false), clearTimeout(wait));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- asked again when the new name is another
  }, [name, to]);
  const everywhere = where === 'notes';
  const fine = !!to && (everywhere ? to !== name && !!viewPropertyName(to) && !uses?.own : to !== heading);
  const said = uses && usesWords(uses);
  const keep = async () => {
    if (!fine || busy) return;
    if (!everywhere) return onHeading?.(to), onClose();
    setBusy(true);
    if (await renameProperty(name, to)) onDone?.(to), onClose();
    else setBusy(false);
  };
  return (
    <Slip onClose={onClose} name={`Rename ${heading ?? name}`}>
      <form className="d-slip-in ch-slip" onSubmit={(e) => (e.preventDefault(), void keep())}>
        <h2>Rename {heading ?? name}</h2>
        <Field name="Its new name"><input className="d-box" autoFocus maxLength={120} value={words} onFocus={(e) => e.target.select()} onChange={(e) => setWords(e.target.value)} /></Field>
        {onHeading && !uses?.own && <PickOne<'notes' | 'heading'> name="Where" value={where} onChange={setWhere} of={[{ id: 'notes', label: 'Everywhere' }, { id: 'heading', label: 'Only this heading' }]} />}
        <p className="d-slip-say" role="status">
          {!uses ? 'Counting where it is' : uses.own ? `Ironleaf reads “${name}” by its name on its own pages, so ${onHeading ? 'only the heading here changes' : 'it keeps it'}.`
            : !everywhere ? 'Only the heading here changes. The notes keep what they have.'
            : `${said ? `It changes in ${said}.` : 'Nothing else has it.'}${uses.both ? ` ${uses.both === 1 ? 'One note has' : `${uses.both} notes have`} both names, and ${uses.both === 1 ? 'keeps' : 'keep'} them.` : ''} One press takes it back.`}
        </p>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <button type="submit" className="d-btn" data-kind="main" disabled={!fine || busy}>{busy ? 'Renaming' : everywhere && uses?.notes ? `Rename in ${uses.notes.toLocaleString('en-AU')} ${uses.notes === 1 ? 'note' : 'notes'}` : 'Rename'}</button>
        </div>
      </form>
    </Slip>
  );
}
