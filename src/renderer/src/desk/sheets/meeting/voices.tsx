// Saying who a voice in a recording is: the people it could be, someone else, or the same person as another voice.

import { useState } from 'react';
import { speakerDisplay, speakerNameRefused, type SpeakerNames } from '../../../../../shared/meeting-speakers';
import type { MenuItem } from '../../../components/Menu';
import { Btn, Field, Slip } from '../../kit/parts';

export interface Voices {
  names: SpeakerNames;
  /** People they could be. */
  known: string[];
  /** Every voice in the recording. */
  all: string[];
  hear?(voice: string): void;
  call(voice: string, who: string): void;
  /** Ask for a name that isn't on the list. */
  ask(voice: string): void;
  forget(voice: string): void;
  same(voice: string, as: string): void;
}

export function voiceMenu(voice: string, v: Voices): MenuItem[] {
  const [name, rest] = [v.names[voice], v.all.filter((o) => o !== voice)];
  return [
    { heading: name ? `${speakerDisplay(voice)} is ${name}` : `Who is ${speakerDisplay(voice)}?` },
    ...(v.hear ? [{ label: 'Hear them', icon: 'play' as const, run: () => v.hear!(voice) }, { separator: true as const }] : []),
    ...v.known.slice(0, 8).map((who) => ({ label: who, checked: name === who, run: () => v.call(voice, who) })),
    { label: 'Someone else…', run: () => v.ask(voice) },
    { separator: true },
    ...(rest.length ? [{ label: 'The same person as', submenu: rest.map((o) => ({ label: v.names[o] ?? speakerDisplay(o), run: () => v.same(voice, o) })) }] : []),
    ...(name ? [{ label: 'Forget the name', run: () => v.forget(voice) }] : []),
  ];
}

export function NameSlip({ voice, was, known, onName, onClose }: { voice: string; was?: string; known: string[]; onName(who: string): void; onClose(): void }) {
  const [who, setWho] = useState(was ?? '');
  const [no, setNo] = useState('');
  return (
    <Slip name="Who is this?" onClose={onClose}>
      <form
        className="d-slip-in"
        onSubmit={(e) => {
          e.preventDefault();
          const refused = speakerNameRefused(who);
          if (refused) return setNo(refused);
          onName(who.trim());
          onClose();
        }}
      >
        <h2>Who is {speakerDisplay(voice)}?</h2>
        <Field name="Name" help={no || 'Their lines and the tasks they took on will say it.'}>
          <input className="d-box" autoFocus list="pp-known" value={who} onChange={(e) => setWho(e.target.value)} />
        </Field>
        <datalist id="pp-known">{known.map((k) => <option key={k} value={k} />)}</datalist>
        <div className="d-slip-acts">
          <Btn type="button" kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" kind="main">Name them</Btn>
        </div>
      </form>
    </Slip>
  );
}
