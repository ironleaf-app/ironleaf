// SPDX-License-Identifier: AGPL-3.0-or-later
// The meeting note's Questions: beside Tasks and Decisions, with clickable moment pills that play
// when each question was raised in the recording.
import { useMemo, useState, type ReactNode } from 'react';
import { readTranscript } from '../../../shared/meeting-notes';
import { findMomentForText } from '../../../shared/meeting-result';
import { clockWords } from '../../../shared/recorder';
import { isEnterKey } from '../lib/enterKey';
import { resolveFile } from '../lib/resolve';
import { useMeetingDraft } from './meeting/useMeetingDraft';
import { Icon } from '../components/Icon';
import { prompt } from '../components/Dialogs';
import * as A from '../state/actions';
import { playAt } from '../state/playback';
import { workCall, workDid } from '../state/workModules';
import { useMeetingModel } from './meeting/useMeetingModel';
import type { MeetingQuestionRec } from '../../../shared/work-meetings';

export function MeetingQuestions({ path, text, canEdit }: { path: string; text: string; canEdit: boolean }) {
  const { ctx, model } = useMeetingModel(path, text);
  const { value: adding, setValue: setAdding, save } = useMeetingDraft();
  const [busy, setBusy] = useState(false);
  const parts = useMemo(() => (text.includes('Transcript') ? readTranscript(text) : []), [text]);
  const transcriptLines = useMemo(() => parts.flatMap((p) => p.lines), [parts]);
  const recRel = useMemo(() => (parts[0]?.recording ? resolveFile(parts[0].recording, path) : null), [parts, path]);

  if (!ctx || !ctx.meeting || !model) return null;
  const questions = model.questions;
  const open = questions.filter((q) => !q.answered);
  const add = () => save((t) => workDid(workCall('meetings', 'add-item', path, 'question', t)));
  const answer = async (q: MeetingQuestionRec) => {
    const said = await prompt('Answer it', { message: q.what, placeholder: 'The answer, in plain words', ok: 'Answer' });
    if (!said?.trim()) return;
    await workDid(workCall<string>('meetings', 'answer-question', path, q.line, q.raw, said.trim()));
  };
  const convert = async (q: MeetingQuestionRec, kind: 'task' | 'decision') => {
    if (busy) return;
    setBusy(true);
    try {
      await workDid(workCall<string>('meetings', kind === 'task' ? 'question-task' : 'question-decision', path, q.line, q.raw));
    } finally {
      setBusy(false);
    }
  };
  const sub = (q: MeetingQuestionRec): ReactNode => {
    const bits = [q.askedBy ? `asked by ${q.askedBy}` : '', q.owner ? `for ${q.owner}` : '', q.answer ? `answer: ${q.answer}` : ''].filter(Boolean);
    if (!bits.length) return null;
    return <span className="meta"> · {bits.join(' · ')}</span>;
  };
  return (
    <section className="mt-panel open" aria-label="Questions in this note">
      <div className="mt-head" aria-hidden="true">
        <span className="mt-head-icon">
          <Icon name="help" size={14} />
        </span>
        <span className="mt-head-words">
          <strong>
            Questions · {questions.length}
            {open.length > 0 && open.length < questions.length ? `, ${open.length} still open` : open.length === 0 && questions.length > 0 ? ', all answered' : ''}
          </strong>
        </span>
      </div>
      <div className="mt-body">
        {questions.length ? (
          <ul className="mt-list tklist">
            {questions.map((q) => {
              const moment = recRel ? findMomentForText(q.what, transcriptLines) : null;
              return (
                <li key={`${q.line}:${q.what}`} className="mt-row tkrow">
                  <span className={`gtile xs ${q.answered ? 'green' : 'slate'}`} aria-hidden="true">
                    <Icon name={q.answered ? 'check' : 'help'} size={12} />
                  </span>
                  <span className="tkrow-title">
                    <span className="mt-words" title={q.what}>
                      <span className="clip-2">
                        {q.what}
                        {sub(q)}
                      </span>
                      {moment !== null && recRel && (
                        <button
                          type="button"
                          className="mm-moment-inline"
                          title={`Play from ${clockWords(moment * 1000)}`}
                          onClick={() => {
                            if (!playAt(recRel, moment)) A.openPath(recRel, { where: 'tab' });
                          }}
                        >
                          {clockWords(moment * 1000)}
                        </button>
                      )}
                    </span>
                  </span>
                  {canEdit && !q.answered && (
                    <span className="tkrow-line2">
                      <button type="button" className="text-button" onClick={() => void answer(q)}>
                        Answer it
                      </button>
                    </span>
                  )}
                  {canEdit && q.answered && (
                    <span className="tkrow-line2">
                      <button type="button" className="text-button" title="Make it a task in this meeting (its answer stays on the question)" disabled={busy} onClick={() => void convert(q, 'task')}>
                        Make a task
                      </button>
                      <button type="button" className="text-button" title="Make it a decision in this meeting (its answer stays on the question)" disabled={busy} onClick={() => void convert(q, 'decision')}>
                        Make a decision
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="vsub mt-empty-sub">No questions yet. Ask one here and it stays open until it is answered.</p>
        )}
        {canEdit && (
          <div className="mt-foot">
            <div className="w2b-add mt-foot-add">
              <Icon name="plus" size={12} />
              <input
                value={adding}
                placeholder="Ask a question (“Who signs off the oven logs?”)"
                aria-label="Ask a question"
                onChange={(e) => setAdding(e.target.value)}
                onKeyDown={(e) => isEnterKey(e) && (e.preventDefault(), void add())}
                onBlur={() => void add()}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
