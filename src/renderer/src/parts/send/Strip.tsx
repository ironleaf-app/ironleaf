// Over a note that is out: who has it, who is back, and the answers standing in pencil on the page, one person at a time.

import { useState } from 'react';
import { isoDayOf } from '../../../../shared/portable-export';
import { isOpen, isOut, nudgeFor, sentSaid, stillOut, type SendRecord } from '../../../../shared/send-say';
import type { Pencil } from '../../../../shared/send-lay';
import { Btn, Pick } from '../../desk/kit/parts';
import { getPerson } from '../../state/person';
import { showError, toast } from '../../state/store';
import type { NotePlace } from '../types';
import { byFile, keep, keepAll, keepRemarks, rubAll, rubOut, waitingOn, type Waiting } from './laid';
import { sideBySideOf } from './open';
import { goTo } from './pencil';
import { show } from './state';

export const today = (): string => isoDayOf(new Date());
export const copyWords = (words: string, say: string): void => void navigator.clipboard.writeText(words).then(() => toast(say), showError);

export default function Strip({ at, sends }: { at: NotePlace; sends: readonly SendRecord[] }) {
  const { all, now } = waitingOn(at.path, at.text);
  const out = sends.filter(isOut);
  if (!out.length && !now) return null;
  // One line for each time it is out, the newest first; an older one gives way once it has nothing left to say.
  return (
    <>
      {out.slice(0, 3).map((r) => <Out key={r.id} r={r} />)}
      {now && <Pencilled key={`${now.record.id} ${now.back.name}`} at={at} all={all} now={now} />}
    </>
  );
}

function Out({ r }: { r: SendRecord }) {
  const [who, setWho] = useState(false);
  const day = today();
  const said = sentSaid(r, day);
  const missing = stillOut(r).map((p) => p.name);
  const back = r.back.map((b) => b.name);
  const stop = () => void window.nv.send.stop(r.id, true).then(() => toast('No longer waiting. An answer that comes later can still be opened.', { label: 'Undo', run: () => void window.nv.send.stop(r.id, false).catch(showError) }), showError);
  return (
    <div className="n-bar x-send-out" role="region" aria-label="Sent out">
      <p>
        {said.sent} <span data-late={said.late || undefined}>{said.back}</span>
        {who && (
          <span className="x-send-who">
            {missing.length > 0 && <span>Still to come: {missing.join(', ')}.</span>}
            {back.length > 0 && <span>Back: {back.join(', ')}.</span>}
          </span>
        )}
      </p>
      {(missing.length > 1 || (isOpen(r) && back.length > 0) || (missing.length > 0 && back.length > 0)) && <Btn kind="quiet" aria-expanded={who} onClick={() => setWho(!who)}>{who ? 'Hide the names' : missing.length ? 'Who hasn’t' : 'Who has'}</Btn>}
      {back.length > 1 && <Btn kind="quiet" onClick={() => sideBySideOf(r.id)}>Side by side</Btn>}
      <Btn kind="quiet" title="Words to send to whoever hasn’t answered" onClick={() => copyWords(nudgeFor(r, getPerson() ?? '', day), 'A nudge is copied, ready to paste.')}>Copy a nudge</Btn>
      <Btn kind="quiet" onClick={stop}>Stop waiting</Btn>
    </div>
  );
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function Pencilled({ at, all, now }: { at: NotePlace; all: Waiting[]; now: Waiting }) {
  const { path } = at;
  const writing = at.mode !== 'reading';
  const [open, setOpen] = useState(false);
  const { pencils, remarks, back } = now;
  const clash = pencils.filter((p) => p.state === 'clash').length;
  const gone = pencils.filter((p) => p.state === 'gone').length + remarks.filter((r) => !r.at).length;
  const plain = pencils.filter((p) => p.state === 'waiting').length + remarks.filter((r) => r.at).length;
  const total = pencils.length + remarks.length;
  // On a page that is only read there is no pencil to see, so the changes are said here.
  const listed = open || !writing;
  const says = [clash ? `${clash === total ? 'The note says' : `${count(clash, 'place')} in the note ${clash === 1 ? 'says' : 'say'}`} something else since.` : '', gone ? `${gone === 1 ? 'One has' : `${gone} have`} lost ${gone === 1 ? 'its' : 'their'} place.` : '', now.strange ? `${count(now.strange, 'answer')} in the file ${now.strange === 1 ? 'was' : 'were'} to nothing this note asked, and left out.` : ''].filter(Boolean).join(' ');
  return (
    <div className="n-bar x-send-back" data-pencil role="region" aria-label="Answers in pencil">
      <p>
        {count(total, 'answer')} from{' '}
        {all.length > 1 ? <Pick name="Whose answers" menu={() => all.map((w) => ({ label: `${w.back.name}, ${count(w.pencils.length + w.remarks.length, 'answer')}`, checked: w === now, run: () => show(w.record, w.back.name) }))}>{byFile(back)}</Pick> : <b>{byFile(back)}</b>}, in pencil. {says}
      </p>
      {writing && <Btn kind="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the list' : 'List them'}</Btn>}
      {writing && <Btn kind="quiet" onClick={() => goTo(path)}>Next</Btn>}
      {now.record.back.length > 1 && !isOut(now.record) && <Btn kind="quiet" onClick={() => sideBySideOf(now.record.id)}>Side by side</Btn>}
      {!(listed && total === 1) && <Btn kind="quiet" title="The note stays as it is" onClick={() => rubAll(now)}>Rub {total === 1 ? 'it' : 'all'} out</Btn>}
      {at.canEdit && plain > 0 && <Btn kind="main" title={clash ? 'Keep every one the note has room for. Where it says something else now, you choose.' : undefined} onClick={() => keepAll(path, now)}>Keep {plain < total ? 'the rest' : total === 1 ? 'it' : 'all'}</Btn>}
      {(listed || gone > 0) && (
        <ul className="x-send-list">
          {pencils.filter((p) => listed || p.state === 'gone').map((p) => <Line key={p.key} p={p} canEdit={at.canEdit} onGo={() => at.jump(at.text.slice(0, p.from).split('\n').length - 1)} onKeep={() => keep(path, now, [p.key])} onRub={() => rubOut(now, [p.key])} />)}
          {remarks.filter((r) => listed || !r.at).map((r) => (
            <li key={r.key}>
              <span>{r.about || 'A remark'}</span>
              <q>{r.words}</q>
              <span className="x-send-acts">
                {r.at && at.canEdit && <Btn kind="quiet" onClick={() => keepRemarks(path, now, [r])}>Keep as a comment</Btn>}
                {!r.at && <Btn kind="quiet" onClick={() => copyWords(r.words, 'Copied.')}>Copy</Btn>}
                <Btn kind="quiet" onClick={() => rubOut(now, [`say-${r.key}`])}>Rub out</Btn>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Line({ p, canEdit, onGo, onKeep, onRub }: { p: Pencil; canEdit: boolean; onGo(): void; onKeep(): void; onRub(): void }) {
  return (
    <li>
      {p.state === 'gone' ? <span>{p.label}</span> : <button type="button" onClick={onGo}>{p.label}</button>}
      <span>
        <q>{p.says || 'Taken out'}</q>
        {p.state === 'clash' && <small>The note says “{p.now.trim() || 'nothing'}” there now.</small>}
        {p.state === 'gone' && <small>Its place isn’t in the note any more.</small>}
      </span>
      <span className="x-send-acts">
        {p.state !== 'gone' && canEdit && <Btn kind="quiet" onClick={onKeep}>{p.state === 'clash' ? 'Use this' : 'Keep'}</Btn>}
        {p.state === 'gone' && <Btn kind="quiet" onClick={() => copyWords(p.says, 'Copied.')}>Copy</Btn>}
        <Btn kind="quiet" onClick={onRub}>Rub out</Btn>
      </span>
    </li>
  );
}
