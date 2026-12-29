// A message to somebody, written and waiting to be read: change it, copy it, or open it in your own mail. It is never sent
// from here.

import { useRef, useState } from 'react';
import type { Letter as Words } from '../../../../shared/letters';
import type { NoteMeta } from '../../../../shared/types';
import { joinNames } from '../../../../shared/words';
import { showError, toast, useApp } from '../../state/store';
import { Finds, useKnows } from '../../parts/before/Finds';
import { useLetter } from '../../parts/before/on';
import type { Shorter } from '../../parts/before/Short';
import { Reader, saysAny } from '../../parts/theirs/Reader';
import { keepMessage, useTheirs } from '../../parts/theirs/state';
import { useMyWay } from '../../parts/voice/Put';
import { Btn, Field, Slip, Wait } from '../kit/parts';

/** The address on somebody's own note; for a letter to two or three ("Mia Tran and Tom Bell"), each one that is known. */
export function useAddress(who: string): string {
  return useApp((s) => namesIn(s.notes, who).map((w) => addressOf(s.notes, w)).filter(Boolean).join(', '));
}
/** Who a letter is to: one name, or each of “Mia Tran and Tom Bell”. */
const namesIn = (notes: readonly NoteMeta[], who: string): string[] => (addressOf(notes, who) ? [who] : who.split(/, | and /).filter(Boolean));
const addressOf = (notes: readonly NoteMeta[], who: string): string => {
  const is = who.toLowerCase();
  const n = notes.find((x) => typeof x.props?.email === 'string' && x.props.email.includes('@') && x.title.toLowerCase() === is);
  return n ? String(n.props!.email).trim() : '';
};

export function Letter({ of, kept, onClose, onDone }: { of: Words; /** The note it was kept in. */ kept?: string; onClose(): void; /** Copied, or opened in the mail. */ onDone?(): void }) {
  const all = useApp((s) => (of.all?.length ? of.all : namesIn(s.notes, of.who)).join('\n')).split('\n');
  const known = useApp((s) => all.map((w) => addressOf(s.notes, w)).filter(Boolean).join(', '));
  const without = useApp((s) => joinNames(all.filter((w) => !addressOf(s.notes, w))));
  const box = useRef<HTMLTextAreaElement>(null);
  const [looking, setLooking] = useState(false);
  const [short, setShort] = useState<Shorter | null>(null);
  const [subject, setSubject] = useState(of.subject);
  const [words, setWords] = useState(of.words);
  const [to, setTo] = useState(known);
  const on = useLetter(of.who, words, setWords, box);
  const knows = useKnows(on, of.who);
  const theirs = useTheirs(of.who);
  const way = useMyWay({ text: words, kind: 'quiet', change: on.change });
  const done = () => {
    onDone?.();
    onClose();
  };
  const mail = () => {
    window.open(`mailto:${encodeURIComponent(to.trim()).replace(/%40/g, '@').replace(/%2C/g, ',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(words)}`);
    done();
  };
  const title = of.who ? `A message to ${of.who}` : 'A message';
  // What is known of them stands over the words, so the words wait the moment it takes to read it.
  if (theirs === undefined) return <Slip wide name={title} onClose={onClose}><div className="d-slip-in"><h2>{title}</h2><Wait lines={6} /></div></Slip>;
  return (
    <Slip wide name={title} onClose={onClose}>
      <div className="d-slip-in">
        <h2>{title}</h2>
        {saysAny(theirs) && <Reader of={theirs} onThen={words.trim() ? (at) => void keepMessage({ who: of.who, subject, words }, at, kept).then((did) => did && onClose()) : undefined} />}
        <Field name="Message"><textarea className="d-box" ref={box} rows={8} autoFocus value={words} onChange={(e) => setWords(e.target.value)} /></Field>
        {looking && knows && <div className="x-bf-under"><Finds on={on} knows={knows} near={() => undefined} short={short} setShort={setShort} /></div>}
        {way.asks}
        <div className="d-form">
          <Field name="Subject"><input className="d-box" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
          <Field name="To" help={without ? `Your notes have no address for ${without}.` : undefined}><input className="d-box" type="email" multiple value={to} placeholder="Email address" onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <div className="d-slip-acts">
          <Btn kind="quiet" aria-expanded={looking} disabled={!words.trim() || !knows} onClick={() => setLooking((v) => !v)}>Before it goes</Btn>
          {way.press}
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind={to.trim() ? undefined : 'main'} disabled={!words.trim()} onClick={() => void navigator.clipboard.writeText(words).then(() => (toast('Copied the message.'), done()), showError)}>Copy it</Btn>
          <Btn kind={to.trim() ? 'main' : undefined} disabled={!words.trim()} title="Your mail opens with this in it. You send it" onClick={mail}>Open in your mail</Btn>
        </div>
      </div>
    </Slip>
  );
}
