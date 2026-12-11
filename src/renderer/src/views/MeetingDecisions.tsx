// SPDX-License-Identifier: AGPL-3.0-or-later
// The meeting note's Decisions: beside Tasks and Questions, with clickable moment pills that play
// the exact moment each decision was made in the recording.
import { useMemo } from 'react';
import { readTranscript } from '../../../shared/meeting-notes';
import { findMomentForText } from '../../../shared/meeting-result';
import { clockWords } from '../../../shared/recorder';
import { isEnterKey } from '../lib/enterKey';
import { resolveFile } from '../lib/resolve';
import { useMeetingDraft } from './meeting/useMeetingDraft';
import { Icon } from '../components/Icon';
import * as A from '../state/actions';
import { playAt } from '../state/playback';
import { workCall, workDid } from '../state/workModules';
import { useMeetingModel } from './meeting/useMeetingModel';

export function MeetingDecisions({ path, text, canEdit }: { path: string; text: string; canEdit: boolean }) {
  const { ctx, model } = useMeetingModel(path, text);
  const { value: adding, setValue: setAdding, save } = useMeetingDraft();
  const parts = useMemo(() => (text.includes('Transcript') ? readTranscript(text) : []), [text]);
  const transcriptLines = useMemo(() => parts.flatMap((p) => p.lines), [parts]);
  const recRel = useMemo(() => (parts[0]?.recording ? resolveFile(parts[0].recording, path) : null), [parts, path]);

  if (!ctx || !ctx.meeting || !model) return null;
  const decisions = model.decisions;
  const projectPath = model.projectPath ?? A.projectPathByName(model.project);
  const add = () => save((t) => workDid(workCall('meetings', 'add-item', path, 'decision', t)));

  return (
    <section className="mt-panel open" aria-label="Decisions in this note">
      <div className="mt-head" aria-hidden="true">
        <span className="mt-head-icon">
          <Icon name="check" size={14} />
        </span>
        <span className="mt-head-words">
          <strong>Decisions · {decisions.length}</strong>
        </span>
      </div>
      <div className="mt-body">
        {decisions.length ? (
          <div className="mt-dec-list">
            {decisions.map((x) => {
              const moment = recRel ? findMomentForText(x.raw || x.text, transcriptLines) : null;
              return (
                <div key={`${x.line}:${x.text}`} className="drow">
                  <span className="check done" aria-hidden="true">✓</span>
                  <button
                    type="button"
                    className="ln-link mt-dec-text"
                    title="Go to it in the note"
                    onClick={(e) => A.openAtLine(path, x.line, A.whereOf(e))}
                  >
                    {moment !== null ? x.text.replace(/\s*\(\d{1,2}:\d{2}(?::\d{2})?\)\s*$/, '') : x.text}
                  </button>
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
                </div>
              );
            })}
          </div>
        ) : (
          <p className="vsub mt-empty-sub">No decisions yet. They land here as you make them.</p>
        )}
        {projectPath && (
          <p className="vsub mt-empty-sub">
            <button type="button" className="ln-link" title="Ctrl+click: in a new tab" onClick={(e) => A.openProjectAt(projectPath, 'decisions', A.whereOf(e))}>
              All decisions in {model.project}
            </button>
          </p>
        )}
        {canEdit && (
          <div className="mt-foot">
            <div className="w2b-add mt-foot-add">
              <Icon name="plus" size={12} />
              <input
                value={adding}
                placeholder="Log decision"
                aria-label="Log decision"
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
