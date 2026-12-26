// The three things about a meeting that need a page of their own for a minute: the follow-up email, the words to check
// before it goes out, and a transcript brought in from somewhere else.

import { useMemo, useState } from 'react';
import type { DeliveryRow } from '../../../../../main/work/meeting-follow-up';
import { letterFor } from '../../../../../shared/meeting-job';
import { readMinutesExisting } from '../../../../../shared/meeting-minutes';
import { applyCorrection, isPersonName, type UncertainWord } from '../../../../../shared/meeting-words';
import { followUpDraft } from '../../../../../shared/work-meetings';
import { docs } from '../../../state/docs';
import { useMeetingJob, workOut } from '../../../state/meetingJob';
import { emailShare } from '../../../state/share';
import { showError, toast } from '../../../state/store';
import { forgetFix, rememberFix } from '../../../state/wordFixes';
import { useWork, workCall, workDid } from '../../../state/workModules';
import { Btn, Field, Slip } from '../../kit/parts';
import { useLetter } from './After';
import { listWords } from './say';
import { put, type MeetingNote } from './note';
import { pencilIn } from './pencil';
import { play } from './sound';

export function FollowUp({ m, onClose }: { m: MeetingNote; onClose(): void }) {
  // The one drafted with the meeting's notes, as the person left it; a meeting without one gets its notes as a list.
  const { job } = useMeetingJob(m.path);
  const drafted = useLetter(m, job);
  const draft = useMemo(() => (job ? drafted : followUpDraft(m.rec)), [job, drafted, m.rec]);
  const [subject, setSubject] = useState(draft.subject);
  const [words, setWords] = useState(draft.text);
  const [to, setTo] = useState(() => Object.values(job?.emails ?? {}).join(', '));
  const [sent, setSent] = useState<DeliveryRow[]>([]);
  const [busy, setBusy] = useState(false);
  const { data: canSend } = useWork<boolean>('meetings', 'can-send-follow-up');
  const people = [...new Set(to.toLowerCase().split(/[,;\s]+/).filter(Boolean))];
  const summary = useMemo(() => {
    const { summary: s, topics } = readMinutesExisting(m.text);
    return [s, ...(topics ?? []).map((t) => [t.heading, ...t.words].join('\n'))].filter(Boolean).join('\n\n');
  }, [m.text]);
  const deliver = async (how: 'draft' | 'send') => {
    setBusy(true);
    try {
      setSent(await workCall<DeliveryRow[]>('meetings', 'deliver-follow-up', m.path, people, subject, words, how));
    } catch (err) {
      showError(err);
    }
    setBusy(false);
  };
  const nowhere = job ? letterFor({ rec: m.rec, opening: '', me: m.about?.me ?? null, today: m.today }).to.filter((p) => !job.emails[p]) : [];
  const inMail = <Btn kind="main" disabled={!words.trim()} title="Your mail opens with this message, and the minutes attached as a PDF" onClick={() => void emailShare(m.path, { subject, words, to: people })}>Open in your mail</Btn>;
  return (
    <Slip wide name="Follow-up email" onClose={onClose}>
      <div className="d-slip-in">
        <h2>Follow-up email</h2>
        <Field name="Subject"><input className="d-box" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field name="Message"><textarea className="d-box" rows={12} autoFocus value={words} onChange={(e) => setWords(e.target.value)} /></Field>
        <Field name="To" help={`${nowhere.length && nowhere.length < 9 ? `Your notes have no address for ${listWords(nowhere)}. ` : ''}Your mail opens with the message in it and the minutes attached as a PDF. You send it.`}><input className="d-box" value={to} placeholder="Email addresses" onChange={(e) => setTo(e.target.value)} /></Field>
        {sent.length > 0 && <ul className="pp-sent" role="status">{sent.map((r) => <li key={r.address}>{r.address}: {r.status}{r.detail ? `, ${r.detail}` : ''}</li>)}</ul>}
        <div className="d-slip-acts">
          {summary && !words.includes(summary) && <Btn kind="quiet" onClick={() => setWords(`${words}\n\n${summary}`)}>Put the summary in</Btn>}
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          {people.length ? (
            <>
              <Btn kind={canSend ? 'quiet' : undefined} disabled={busy || !words.trim()} onClick={() => void deliver('draft')}>Save as {people.length === 1 ? 'a draft' : `${people.length} drafts`}</Btn>
              {!canSend && inMail}
              {canSend && <Btn kind="main" disabled={busy || !words.trim()} onClick={() => void deliver('send')}>Send to {people.length === 1 ? people[0] : `${people.length} people`}</Btn>}
            </>
          ) : (
            <>
              <Btn onClick={() => void navigator.clipboard.writeText(`Subject: ${subject}\n\n${words}`).then(() => (toast('Copied the email.'), onClose()), showError)}>Copy it</Btn>
              {inMail}
            </>
          )}
        </div>
      </div>
    </Slip>
  );
}

export interface Doubt extends UncertainWord {
  part: number;
}
const why = (u: UncertainWord) => (u.reason === 'spelt-two-ways' ? `spelt ${u.spellings.join(' and ')}` : u.reason === 'close-to-known' && u.known ? `close to ${u.known}` : u.count === 1 ? 'said once' : `said ${u.count} times`);

export function CheckWords({ m, doubts, onSkip, onClose }: { m: MeetingNote; doubts: Doubt[]; onSkip(): void; onClose(): void }) {
  const project = m.about?.projects[0];
  const fix = async (u: Doubt, right: string) => {
    if (!right) return;
    const r = applyCorrection(await docs.readThrough(m.path), u.spellings, right);
    if (!r.count) return toast('Nothing to fix.');
    const person = isPersonName(right);
    await put(m.path, r.text, `Fixed ${r.count === 1 ? 'it' : `${r.count} places`}, and it will be right next time.`, () => void forgetFix(project?.path ?? null, u.spellings, right, person).catch(() => undefined));
    await rememberFix(project?.path ?? null, u.spellings, right, person).catch(() => undefined);
  };
  return (
    <Slip wide name="Words to check" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{doubts.length === 1 ? 'One word to check' : doubts.length ? `${doubts.length} words to check` : 'Every word is checked'}</h2>
        <p className="d-slip-say">{doubts.length ? 'These may have been misheard. Type how it is spelt and press Enter to fix it everywhere in the note.' : 'What was misheard is fixed everywhere in the note.'}</p>
        <ul className="pp-doubts">
          {doubts.map((u) => {
            const { rel } = m.parts[u.part];
            return (
              <li key={`${u.part}:${u.display}`}>
                <span><b>{u.display}</b> <small>{why(u)}</small></span>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void fix(u, (new FormData(e.currentTarget).get('right') as string).trim().replace(/\s+/g, ' ')).catch(showError);
                  }}
                >
                  <input className="d-box" name="right" defaultValue={u.known ?? ''} placeholder="How it is spelt" aria-label={`How ${u.display} is spelt`} />
                  <Btn type="submit">Fix</Btn>
                </form>
                <q>{u.spots[0].context}</q>
                {rel && <Btn kind="quiet" onClick={() => play(rel, Math.max(0, u.spots[0].at - 1))}>Hear it</Btn>}
              </li>
            );
          })}
        </ul>
        <div className="d-slip-acts">
          {doubts.length > 0 && <Btn kind="quiet" onClick={() => (onSkip(), onClose())}>They are all fine</Btn>}
          <Btn kind="main" onClick={onClose}>Done</Btn>
        </div>
      </div>
    </Slip>
  );
}

export function BringIn({ path, onClose }: { path: string; onClose(): void }) {
  const [words, setWords] = useState('');
  const [from, setFrom] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = () =>
    void workCall<{ name: string; text: string } | null>('meetings', 'pick-transcript').then((f) => {
      if (!f) return;
      setWords(f.text);
      setFrom(f.name);
    }, showError);
  const bring = async () => {
    setBusy(true);
    const before = await docs.readThrough(path).catch(() => '');
    const done = await workDid(workCall<{ words: string }>('meetings', 'transcript', path, words, from), (r) => r.words);
    setBusy(false);
    if (!done) return;
    pencilIn(path, before, await docs.readThrough(path));
    void workOut(path);
    onClose();
  };
  return (
    <Slip wide name="Bring in a transcript" onClose={onClose}>
      <div className="d-slip-in">
        <h2>Bring in a transcript</h2>
        <p className="d-slip-say">Paste it, or choose the file your meeting app saved. The assistant writes it up from there.</p>
        <Field name="The words" help={from && `From ${from}`}><textarea className="d-box" rows={12} autoFocus value={words} placeholder="Mia Tran: Morning all…" onChange={(e) => setWords(e.target.value)} /></Field>
        <div className="d-slip-acts">
          <Btn onClick={pick}>Choose a file…</Btn>
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn kind="main" disabled={busy || !words.trim()} onClick={() => void bring()}>{busy ? 'Bringing it in' : 'Bring it in'}</Btn>
        </div>
      </div>
    </Slip>
  );
}
