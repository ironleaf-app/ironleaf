// What your notes say of whoever you are writing to: whether this is a good time, and how they like things. The same few
// lines stand in a message, in "Before it goes" and on their own page.

import { useState } from 'react';
import { firstName } from '../../../../shared/letters';
import { nameInLine } from '../../../../shared/notes-list';
import type { TheirLine, Theirs } from '../../../../shared/theirs/reader';
import { whenOf } from '../../../../shared/theirs/reader';
import { useApp } from '../../state/store';
import { Btn, Part, Word } from '../../desk/kit/parts';
import { keepLike, myZone, useMinute, useTheirs } from './state';

const FEW = 3;

/** Whether there is anything to say of them now. */
export const saysAny = (t: Theirs | null | undefined, now = Date.now()): t is Theirs => !!t && (t.likes.length > 0 || whenOf(t, now, myZone()).length > 0);

export function Reader({ of, onThen, onOpen }: { of: Theirs; /** Keeps what is being written until then. */ onThen?(at: number): void; /** To the line it was read from; without it the note is only named. */ onOpen?(at: TheirLine): void }) {
  const now = useMinute();
  const canEdit = useApp((s) => s.canEdit);
  const [all, setAll] = useState(false);
  const when = whenOf(of, now, myZone());
  const likes = all || of.likes.length <= FEW + 1 ? of.likes : of.likes.slice(0, FEW);
  const first = firstName(of.who);
  const from = (at: TheirLine) => (at.path === of.page ? null : <> <small>{onOpen ? <Word onClick={() => onOpen(at)}>{nameInLine(at.title)}</Word> : nameInLine(at.title)}</small></>);
  if (!when.length && !likes.length) return null;
  return (
    <div className="x-their" aria-label={`What your notes say of ${of.who}`} role="group">
      {when.map((w) => (
        <p key={w.key}>{w.words}{w.from && from(w.from)}{w.then && onThen && canEdit && <> <Word onClick={() => onThen(w.then!.at)}>{w.then.label}</Word></>}</p>
      ))}
      {likes.length > 0 && (
        <>
          <h3>How {first} likes it</h3>
          <ul>
            {likes.map((l) => (
              <li key={`${l.path}:${l.line}:${l.words}`}>
                <span>{l.words.replace(/[.\s]+$/, '')}{!l.kept && from(l)}</span>
                {!l.kept && of.page && canEdit && <Btn kind="quiet" onClick={() => void keepLike(of.who, l.words)}>Keep it on their page</Btn>}
              </li>
            ))}
          </ul>
          {likes.length < of.likes.length && <Btn kind="quiet" onClick={() => setAll(true)}>All {of.likes.length}</Btn>}
        </>
      )}
    </div>
  );
}

/** On their own page. Nothing is drawn when the notes say nothing. */
export function ReaderPart({ name, onOpen }: { name: string; onOpen(at: TheirLine): void }) {
  const all = useTheirs(name);
  // What isn't on this page yet is under Noticed, with the press that puts it here.
  const of = all && { ...all, likes: all.likes.filter((l) => l.kept) };
  if (!saysAny(of)) return null;
  return <Part name={`Writing to ${firstName(name)}`}><Reader of={of} onOpen={onOpen} /></Part>;
}
