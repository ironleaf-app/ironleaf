// SPDX-License-Identifier: AGPL-3.0-or-later
// The top of a meeting note: when it is, who is in it, its project, optional auto-title Undo bar,
// quiet Meetings workspace button, then prep ONLY before an unrecorded meeting (never stuck loading!).

import { useEffect, useMemo, useState } from 'react';
import { displayTitle } from '../../../../shared/markdown';
import { isMeetingNote } from '../../../../shared/meetings';
import { isBusy, mergeTranscript } from '../../../../shared/recorder';
import { meetingDayLabel, meetingActionCounts, meetingPhase, readMeeting, type PrepPack } from '../../../../shared/work-meetings';
import { Icon } from '../../components/Icon';
import { LiveMeetingCopilot, toggleCopilot, useCopilotBadgeCount, useCopilotOpen } from '../../components/LiveMeetingCopilot';
import { initials, personHue } from '../../lib/projectLook';
import { saveNoteFact } from '../../lib/noteFacts';
import { docs } from '../../state/docs';
import { showError, toast, useApp } from '../../state/store';
import { dismissAutoTitle, jobFor, undoAutoTitle, useAutoTitleUndo, useRecorder } from '../../state/recorder';
import { useWork } from '../../state/workModules';
import { EditorContext, Inline, InlineDate } from '../project/Inline';
import { RecordScope } from '../../components/RecordScope';
import { PersonLink } from '../../components/LinkParts';
import { openPersonByName } from '../../state/peek';
import * as A from '../../state/actions';
import { calendarName, connectedOf, putOnCalendar, useConnections } from '../../state/connections';
import '../../styles/people-meetings.css';
import '../../styles/phase6-copilot.css';

function useNoteText(path: string): string {
  const [text, setText] = useState(() => docs.text(path) ?? '');
  useEffect(() => {
    let live = true;
    void docs.acquire(path).then((t) => live && setText(t), () => undefined);
    const off = docs.onText((p, t) => {
      if (p === path) setText(t);
    });
    return () => {
      live = false;
      off();
      docs.release(path);
    };
  }, [path]);
  return text;
}

export function MeetingTop({ path, canEdit }: { path: string; canEdit: boolean; onChangeText?: (next: string) => void }) {
  const props = useApp((s) => s.byPath.get(path)?.props);
  const text = useNoteText(path);
  const isMeeting = isMeetingNote(path, props ?? {});
  const meeting = useMemo(
    () => (isMeeting && text ? readMeeting({ path, title: displayTitle(path, props), props: props ?? {}, content: text }) : null),
    [isMeeting, text, path, props],
  );
  const today = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);
  const hasFinished = !!meeting && (!!meeting.summary || meeting.decisions.length > 0 || meeting.actions.length > 0 || meeting.transcripts > 0);
  const phase = meeting ? (hasFinished ? 'after' : meetingPhase(meeting, today)) : 'after';
  const wantPrep = isMeeting && phase === 'before' && (meeting?.people.length ?? 0) > 0;
  const { data: prep, refreshing: prepRefreshing } = useWork<PrepPack>('meetings', 'prep', [path], wantPrep);
  const autoTitle = useAutoTitleUndo(path);
  const rec = useRecorder();
  const activeJob = jobFor(rec, path);
  const isRecordingHere = isBusy(rec.live) && rec.live.note === path;
  const liveTurnCount = useMemo(
    () => (activeJob ? mergeTranscript(activeJob.pieces).length : 0),
    [activeJob],
  );
  const showCopilotControls = isRecordingHere || liveTurnCount > 0;
  const copilotOpen = useCopilotOpen(path);
  const copilotBadgeCount = useCopilotBadgeCount(path);
  // 4.0: a meeting made in Ironleaf onto the person's Outlook or Google calendar (once on, the same button changes it).
  const calendars = connectedOf(useConnections());
  const editor = useMemo(() => ({ path, canEdit, known: { people: [], tags: [] as string[] }, edit: async () => false }), [path, canEdit]);
  if (!isMeeting || !meeting) return null;
  const counts = meetingActionCounts(meeting);
  const save = (fact: string, words: string, emptyWords: string) => (v: string) =>
    saveNoteFact(path, { type: 'meeting', page: true }, fact, v, v.trim() ? words : emptyWords);
  const rawProject = Array.isArray(props?.project) ? props.project.map(String).join(', ') : String(props?.project ?? '');
  const projectPath = A.projectPathByName(meeting.project || rawProject);
  const postRecap = () => {
    void window.nv?.teamChannels
      ?.postRecap({ channelId: 'general', meetingPath: path })
      .then(() => {
        toast('Posted meeting recap to #general.', {
          label: 'Open channel',
          run: () => A.openTeam('channels:general'),
        });
      }, showError);
  };

  return (
    <section className="mt-top" aria-label="About this meeting">
      {autoTitle && (
        <div className="mt-autotitle" role="status">
          <Icon name="sparkle" size={13} />
          <span>Titled from what was said.</span>
          <button type="button" className="button small" onClick={() => void undoAutoTitle(path)}>
            <Icon name="undo" size={12} /> Undo
          </button>
          <button type="button" className="icon-button mt-autotitle-x" aria-label="Dismiss" onClick={() => dismissAutoTitle(path)}>
            <Icon name="close" size={12} />
          </button>
        </div>
      )}
      <div className="mt-top-row">
        <EditorContext.Provider value={editor}>
          <span className="mt-top-when">
            <InlineDate value={meeting.dated ? meeting.date : ''} iso label="Day" placeholder="Add a day" onSave={save('date', 'Moved the meeting.', 'Took the day off.')}>
              {meeting.dated ? meetingDayLabel(meeting.date, today) : undefined}
            </InlineDate>
            {(meeting.time || canEdit) && (
              <>
                {' · '}
                <Inline value={meeting.time} label="Time" placeholder="Add a time" compact onSave={save('time', 'Changed the time.', 'Took the time off.')} />
              </>
            )}
          </span>
          {(meeting.where || canEdit) && (
            <span className="pm-sub">
              <Inline value={meeting.where} label="Where" placeholder="Add a place" compact onSave={save('where', 'Changed where it is.', 'Took the place off.')} />
            </span>
          )}
          {(meeting.project || rawProject || canEdit) && (
            <span className="pm-chip">
              <Icon name="layers" size={12} />{' '}
              {Array.isArray(props?.project) ? (
                meeting.project
              ) : (
                <RecordScope at={projectPath ? { type: 'project', path: projectPath } : null}>
                  <Inline value={meeting.project || rawProject} label="Project" placeholder="Link a project" compact onSave={save('project', 'Linked the project.', 'Unlinked the project.')}>
                    {meeting.project || undefined}
                  </Inline>
                </RecordScope>
              )}
            </span>
          )}
          {meeting.people.length ? (
            <span className="pm-avatars" aria-label={`Who is in it: ${meeting.people.join(', ')}`}>
              {meeting.people.slice(0, 6).map((p) => (
                <button
                  type="button"
                  key={p}
                  className="pm-avatar ln-avatar"
                  style={{ ['--hue' as string]: personHue(p) }}
                  title={`Everything about ${p}`}
                  aria-label={`Everything about ${p}`}
                  onClick={(e) => void openPersonByName(p, A.whereOf(e))}
                >
                  {initials(p)}
                </button>
              ))}
            </span>
          ) : null}
          {(meeting.people.length || canEdit) && (
            <span className="pm-sub">
              <Inline value={meeting.people.join(', ')} label="Who is in it" placeholder="Who is coming" compact onSave={save('attendees', 'Changed who is coming.', 'Took everyone off.')} />
            </span>
          )}
        </EditorContext.Provider>
        {canEdit && meeting.dated &&
          calendars.map((c) => {
            const on = meeting.calendarId.startsWith(c.provider === 'microsoft' ? 'outlook:' : 'google:') && !!meeting.calendarEvent;
            return (
              <button key={c.provider} type="button" className="button small mt-cal" title={on ? `Change the event on your ${calendarName(c)} calendar to match this meeting` : `Put this meeting on your ${calendarName(c)} calendar`} onClick={() => void putOnCalendar({ provider: c.provider, kind: 'meeting', path })}>
                <Icon name="calendar" size={12} /> {on ? `Update on ${calendarName(c)}` : `Put on ${calendarName(c)}`}
              </button>
            );
          })}
        {showCopilotControls && (
          <button
            type="button"
            className={`p6-copilot-toggle${copilotOpen ? ' is-open' : ''}`}
            aria-pressed={copilotOpen}
            title="Toggle live meeting copilot"
            onClick={() => toggleCopilot(path)}
          >
            <Icon name="sparkle" size={12} />
            <span>Live copilot</span>
            {copilotBadgeCount > 0 && (
              <span className="p6-copilot-badge" aria-label={`${copilotBadgeCount} spotted`}>
                {copilotBadgeCount}
              </span>
            )}
          </button>
        )}
        {phase === 'after' && (counts.total > 0 || meeting.decisions.length > 0 || meeting.questions.length > 0) && canEdit && window.nv?.teamChannels && (
          <button type="button" className="button small mt-top-recap-btn" onClick={postRecap} title="Post decisions and open actions to Team channels">
            <Icon name="hash" size={12} /> Post recap to channel
          </button>
        )}
      </div>
      {phase === 'before' && wantPrep && (prep || prepRefreshing) && (
        <div className="mt-prep-box">
          <strong>Prep</strong>{' '}
          <span className="pm-sub">
            {prep
              ? prep.count
                ? `${prep.count} open ${prep.count === 1 ? 'item' : 'items'} with the people coming${prep.last ? `, including ${prep.last.open.length} from last time` : ''}.`
                : 'Nothing open with the people coming. A clear run.'
              : 'Checking open items…'}
          </span>
          {prep && prep.count > 0 ? (
            <ul className="pm-actions-list">
              {[...prep.people.flatMap((p) => p.theirs), ...(prep.last?.open ?? [])].slice(0, 4).map((x, i) => (
                <li key={`${x.what}-${i}`} className="pm-action">
                  <span className="pm-action-words">
                    <button type="button" className="ln-link" title={`Open ${x.from}`} onClick={(e) => A.openPath(x.path, { where: A.whereOf(e) })}>
                      {x.what}
                    </button>
                    {x.who ? (
                      <span className="pm-action-sub">
                        {' '}
                        · <PersonLink name={x.who} />
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      {phase === 'after' && (counts.total > 0 || meeting.decisions.length > 0 || meeting.questions.length > 0) && (
        <div className="mt-yield" role="group" aria-label="What this meeting turned into">
          <span className={`mt-yield-tile${counts.total ? '' : ' is-zero'}`}>
            <b>{counts.total}</b>
            <span>{counts.total === 1 ? 'task' : 'tasks'}</span>
          </span>
          {counts.total > 0 && (
            <>
              <span className={`mt-yield-tile is-open${counts.open ? '' : ' is-zero'}`}>
                <b>{counts.open}</b>
                <span>open</span>
              </span>
              <span className={`mt-yield-tile is-done${counts.total - counts.open ? '' : ' is-zero'}`}>
                <b>{counts.total - counts.open}</b>
                <span>done</span>
              </span>
            </>
          )}
          <span className={`mt-yield-tile is-decision${meeting.decisions.length ? '' : ' is-zero'}`}>
            <b>{meeting.decisions.length}</b>
            <span>{meeting.decisions.length === 1 ? 'decision' : 'decisions'}</span>
          </span>
          <span className={`mt-yield-tile is-question${meeting.questions.length ? '' : ' is-zero'}`}>
            <b>{meeting.questions.length}</b>
            <span>{meeting.questions.length === 1 ? 'question' : 'questions'}</span>
          </span>
          {counts.total > 0 && (
            <span className="mt-yield-bar" aria-label={`${counts.total - counts.open} of ${counts.total} done`}>
              <span style={{ ['--p' as string]: Math.round(((counts.total - counts.open) / counts.total) * 100) }} />
            </span>
          )}
        </div>
      )}
      {showCopilotControls && (
        <LiveMeetingCopilot notePath={path} canEdit={canEdit} noteText={text} attendees={meeting.people} />
      )}
    </section>
  );
}
