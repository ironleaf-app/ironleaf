// SPDX-License-Identifier: AGPL-3.0-or-later
// Record meeting, inside a Meeting note (calm, confident recorder: large time, real 60-second waveform,
// who is speaking now, Bookmark (key B), Pause, Stop, full scrollable live transcript with one colour and
// one avatar per speaker, one-tap speaker naming, and notes typed while recording tied to the clock).

import { useEffect, useMemo, useRef, useState } from 'react';
import type { RecorderStatus } from '../../../main/meeting-recorder';
import { isMeetingNote } from '../../../shared/meetings';
import { isPrivatePath } from '../../../shared/private';
import { clockWords, isBusy, jobsForNote, lengthWords, mergeTranscript } from '../../../shared/recorder';
import { parseSpeakerDisplay, shownWho, speakerNum } from '../../../shared/meeting-speakers';
import { Icon } from '../components/Icon';
import { LiveCaptionStrip } from '../components/LiveCaptionStrip';
import { SpeakerNames, speakerAvatarText, speakerHue, useSpeakerSuggestions } from '../components/SpeakerNames';
import { isEnterKey } from '../lib/enterKey';
import * as A from '../state/actions';
import {
  addTimedNote,
  bookmarkMoment,
  clearJobSpeakerName,
  discardJob,
  dismissJob,
  finishJob,
  jobFor,
  jobSpeakerUndoable,
  levelsNow,
  liveClip,
  mergeJobVoices,
  panelShown,
  pauseRecording,
  resumeRecording,
  retryJob,
  setJobSpeakerName,
  startRecording,
  stopRecording,
  switchMic,
  undoJobSpeakers,
  useElapsed,
  useMics,
  useRecorder,
  waveHistoryNow,
  type JobView,
  type LiveBookmark,
  type LiveView,
} from '../state/recorder';
import { docs } from '../state/docs';
import { usePerson } from '../state/person';
import { savePrefs, showError, toast, useApp, usePrefs } from '../state/store';
import { MeetingPlayback, useMeetingParts } from './MeetingPlayback';
import { VoiceNote } from './VoiceNote';
import '../styles/voice-meetings-polish.css';

/** Shorten long OS default labels ("Windows default (Headset Mic...)") cleanly without dots. */
function shortMicLabel(label: string): string {
  const clean = label.replace(/^Windows default\s*\(([^)]+)\)$/i, '$1').replace(/^Default\s*-\s*/i, '').trim();
  return clean || 'Default microphone';
}

/** The microphones to record with (the PC's default first). */
export function MicPicker({ compact = false, always = false }: { compact?: boolean; always?: boolean }) {
  const prefs = usePrefs();
  const mics = useMics();
  const chosen = mics.some((m) => m.id === prefs.meetingMic) ? prefs.meetingMic : '';
  if (!always && mics.length < 2 && !prefs.meetingMic) return null;
  return (
    <label className={`mr-mic${compact ? ' is-compact' : ''}`} title="Microphone to record with">
      <Icon name="mic" size={13} />
      <span className="mr-sr">Microphone</span>
      <select value={chosen} onChange={(e) => void switchMic(e.target.value).catch(showError)}>
        {!mics.some((m) => m.id === '') && <option value="">Default microphone</option>}
        {mics.map((m) => (
          <option key={m.id || 'default'} value={m.id}>
            {shortMicLabel(m.label)}
          </option>
        ))}
      </select>
    </label>
  );
}

function SourcePill({ label, silent }: { label: string; silent?: boolean }) {
  return (
    <span
      className={`mr-source-pill${silent ? ' is-silent' : ''}`}
      title={silent ? `No ${label} sound yet. If the call is on a headset, make it Windows’ default speaker.` : `${label} active`}
    >
      {silent ? `${label} · silent` : label}
    </span>
  );
}

/** Real 60-second waveform drawn from the live audio buffer, with bookmark markers on the timeline. */
function LiveMinuteWave({ paused, bookmarks, elapsedSec }: { paused: boolean; bookmarks: readonly LiveBookmark[]; elapsedSec: number }) {
  const barsRef = useRef<(HTMLSpanElement | null)[]>([]);
  const SLOTS = 72;

  useEffect(() => {
    if (paused) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const tick = () => {
      const hist = waveHistoryNow();
      const l = levelsNow();
      const liveNow = Math.max(l.mic, l.pc ?? 0);
      const liveNorm = liveNow <= 0 ? 0 : Math.min(1, Math.max(0, (20 * Math.log10(liveNow) + 52) / 44));
      if (reduced) {
        const h = Math.max(0.12, liveNorm);
        for (let i = 0; i < SLOTS; i++) {
          const el = barsRef.current[i];
          if (el) el.style.setProperty('--mr-bar', String(h));
        }
      } else {
        const start = Math.max(0, hist.length - (SLOTS - 1));
        const pad = Math.max(0, SLOTS - 1 - hist.length);
        for (let i = 0; i < SLOTS; i++) {
          const el = barsRef.current[i];
          if (!el) continue;
          let v = 0.08;
          if (i === SLOTS - 1) v = Math.max(0.12, liveNorm);
          else if (i >= pad) v = Math.max(0.1, hist[start + (i - pad)]?.level ?? 0.08);
          el.style.setProperty('--mr-bar', String(v));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused]);

  const winStart = Math.max(0, elapsedSec - 60);
  const winSpan = Math.max(60, elapsedSec - winStart);
  const visibleMarks = bookmarks.filter((b) => b.at >= winStart);

  return (
    <div className="mr-wave-box" aria-label="Live audio waveform of the last minute">
      <div className="mr-wave-bars" aria-hidden="true">
        {Array.from({ length: SLOTS }, (_, i) => (
          <span
            key={i}
            className="mr-wave-bar"
            ref={(el) => {
              barsRef.current[i] = el;
            }}
          />
        ))}
      </div>
      {visibleMarks.map((b, i) => {
        const pct = Math.max(2, Math.min(98, ((b.at - winStart) / winSpan) * 100));
        return (
          <span
            key={`${b.at}-${i}`}
            className="mr-wave-pin"
            style={{ left: `${pct}%` }}
            title={`Bookmarked at ${clockWords(b.at * 1000)}`}
          />
        );
      })}
    </div>
  );
}

let statusKept: { at: number; value: Promise<RecorderStatus> } | null = null;
const recorderStatus = () => {
  if (!statusKept || Date.now() - statusKept.at > 60_000) statusKept = { at: Date.now(), value: window.nv.recorder.status().catch((err) => ((statusKept = null), Promise.reject(err))) };
  return statusKept.value;
};

export function MeetingRecorder({ path, canEdit }: { path: string; canEdit: boolean }) {
  const props = useApp((s) => s.byPath.get(path)?.props);
  const voice = isPrivatePath(path) ? null : <VoiceNote path={path} canEdit={canEdit} />;
  if (isPrivatePath(path) || !isMeetingNote(path, props ?? {})) return voice;
  return (
    <>
      {voice}
      <MeetingRecorderInner path={path} canEdit={canEdit} />
    </>
  );
}

function MeetingRecorderInner({ path, canEdit }: { path: string; canEdit: boolean }) {
  const v = useRecorder();
  const parts = useMeetingParts(path);
  const [status, setStatus] = useState<RecorderStatus | null>(null);
  useEffect(() => {
    let live = true;
    recorderStatus().then((s) => live && setStatus(s), () => undefined);
    panelShown(path, true);
    return () => {
      live = false;
      panelShown(path, false);
    };
  }, [path]);
  const job = jobFor(v, path);
  const isLiveHere = v.live.note === path && isBusy(v.live);
  const unfinished = jobsForNote(v.jobs, path).filter((j) => j.interrupted || j.working);
  const cards = [];
  if (isLiveHere) cards.push(<LiveCard key="live" v={v.live} job={job} canEdit={canEdit} />);
  else if (unfinished.length) for (const u of unfinished) cards.push(<JobCard key={u.id} job={u} canEdit={canEdit} />);
  else if (job) cards.push(<JobCard key={job.id} job={job} canEdit={canEdit} />);
  const working = unfinished.length > 0 || !!job?.working || !!job?.interrupted;
  if (!isLiveHere && parts.length) cards.push(<MeetingPlayback key="play" path={path} parts={parts} canEdit={canEdit} />);
  if (!isLiveHere && canEdit && !working) cards.push(<IdleCard key="idle" path={path} v={v.live} status={status} again={parts.length > 0} />);
  return <div className="mr-stack">{cards}</div>;
}

function IdleCard({ path, v, status, again }: { path: string; v: LiveView; status: RecorderStatus | null; again: boolean }) {
  const prefs = usePrefs();
  const [showSetup, setShowSetup] = useState(false);
  const other = isBusy(v) && v.note !== path;
  const t = status?.transcriber;
  const transcriberLine =
    t?.where === 'ironleaf'
      ? 'Written down as it goes by Ironleaf AI.'
      : t?.where === 'pc'
        ? 'Written down as it goes on this PC, so nothing leaves it.'
        : t?.where === 'service'
          ? 'Written down as it goes by your speech connection.'
          : 'Audio is saved into this meeting note.';

  const hint = other ? null : showSetup && t && !t.ready ? (
    <span className="mr-hint is-warn">
      <Icon name="warning" size={13} />
      <span>
        {t.words ?? 'Nothing is set up to write recordings down yet.'} You can still record: the recording is kept in the note.
      </span>
      <button type="button" className="button small" onClick={() => A.openSettings('models')}>Add a transcription connection</button>
      <button type="button" className="button small" onClick={() => void startRecording(path)}>Record anyway</button>
    </span>
  ) : (
    <span className="mr-hint">{transcriberLine}</span>
  );

  return (
    <section className={`mr is-idle${again ? ' is-again' : ''}`} aria-label={again ? 'Record another part' : 'Record this meeting'}>
      <button
        type="button"
        className={`mr-record${again ? ' is-quiet' : ''}`}
        disabled={other}
        onClick={() => (t && !t.ready && !showSetup ? setShowSetup(true) : void startRecording(path))}
        title={other ? 'Another meeting is being recorded' : again ? 'Record another part of this meeting' : 'Record this meeting'}
      >
        <span className="mr-rec" aria-hidden="true" />
        {again ? 'Record another part' : 'Record meeting'}
      </button>
      <div className="mr-idle-body">
        {other ? (
          <span className="mr-hint">
            Recording{' '}
            <button type="button" className="text-button" onClick={() => v.note && A.openPath(v.note, { where: 'current' })}>
              {A.displayName(v.note ?? '')}
            </button>{' '}
            now: stop it there first.
          </span>
        ) : (
          hint
        )}
        {!other && (
          <span className="mr-opts">
            <MicPicker compact />
            {status?.systemAudio && (
              <label className="mr-pc" title="The other people on a call, as your speakers or headset play them">
                <input type="checkbox" checked={prefs.meetingSystemAudio} onChange={(e) => void savePrefs({ meetingSystemAudio: e.target.checked }).catch(showError)} />
                PC sound too
              </label>
            )}
          </span>
        )}
      </div>
    </section>
  );
}

function LiveCard({ v, job, canEdit }: { v: LiveView; job: JobView | null; canEdit: boolean }) {
  const elapsed = useElapsed(v);
  const paused = v.phase === 'paused';
  const starting = v.phase === 'starting';
  const lines = job ? mergeTranscript(job.pieces) : [];
  const heard = job ? job.pieces.filter((p) => p.status === 'done' || p.status === 'quiet').reduce((s, p) => s + p.seconds, 0) : 0;
  const names = job?.speakerView?.names ?? {};
  const marks = job?.speakerView?.marks ?? [];
  const suggestions = useSpeakerSuggestions(job?.note ?? null, job ? (docs.text(job.note) ?? '') : '');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [editingSpeaker, setEditingSpeaker] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const clipAudio = useRef<HTMLAudioElement | null>(null);
  const transcriptBox = useRef<HTMLOListElement | null>(null);
  const userScrolled = useRef(false);

  useEffect(() => () => clipAudio.current?.pause(), []);

  // Keyboard shortcut B (outside inputs) or Alt+B (anywhere) to bookmark the current moment.
  useEffect(() => {
    if (starting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      if (e.key !== 'b' && e.key !== 'B') return;
      const el = e.target as HTMLElement | null;
      const inInput = !!el?.closest('input, textarea, select, [contenteditable="true"], .cm-editor');
      if (inInput && !e.altKey) return;
      if (!inInput && e.altKey) return;
      e.preventDefault();
      void bookmarkMoment();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [starting]);

  // Auto-scroll live transcript to latest line unless the user scrolled up.
  useEffect(() => {
    const el = transcriptBox.current;
    if (!el || userScrolled.current) return;
    el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  const playClip = (id: string) => {
    if (!job) return;
    clipAudio.current?.pause();
    if (playingId === id) {
      setPlayingId(null);
      return;
    }
    const n = speakerNum(id);
    const clip = n === null ? null : liveClip(job.id, n - 1);
    if (!clip) return;
    const url = URL.createObjectURL(new Blob([clip.slice().buffer as ArrayBuffer], { type: 'audio/wav' }));
    const a = new Audio(url);
    clipAudio.current = a;
    setPlayingId(id);
    a.onended = () => {
      setPlayingId(null);
      URL.revokeObjectURL(url);
    };
    a.currentTime = 0;
    void a.play().catch(() => setPlayingId(null));
    window.setTimeout(() => {
      if (clipAudio.current === a) {
        a.pause();
        setPlayingId(null);
      }
    }, 6000);
  };

  const me = usePerson();
  const shownLinesList = useMemo(
    () =>
      lines.map((l) => {
        const rawId = l.who ? parseSpeakerDisplay(l.who) : null;
        return { ...l, rawId, who: shownWho(l.who, names, me ?? undefined) };
      }),
    [lines, names, me],
  );

  const submitTimedNote = async () => {
    const t = noteDraft.trim();
    if (!t || !v.note) return;
    setNoteDraft('');
    const sec = Math.floor(elapsed / 1000);
    const ok = await addTimedNote(v.note, t, sec);
    if (ok) toast(`Note added at ${clockWords(sec * 1000)}`);
  };

  const speakerLabel = v.speakingNow || (paused ? 'Paused' : 'Listening');
  const speakerHueVal = v.speakingNow ? speakerHue(v.speakingNow) : 150;

  return (
    <section className={`mr is-live${paused ? ' is-paused' : ''}${starting ? ' is-starting' : ''}`} aria-label="Meeting recording">
      <div className="mr-live-head">
        <div className="mr-live-clock-group">
          <span className="mr-rec" aria-hidden="true" />
          <span className="mr-time-hero" aria-label={`${lengthWords(elapsed)} recorded`}>
            {clockWords(elapsed)}
          </span>
          <span className="mr-live-meta">
            <b className="mr-state" aria-live="polite">
              {starting ? 'Starting…' : paused ? 'Paused' : 'Recording'}
            </b>
            {!starting && (
              <span className={`mr-speaking-pill${v.speakingNow && !paused ? ' is-active' : ''}`} style={{ '--spk-hue': String(speakerHueVal) } as React.CSSProperties}>
                {v.speakingNow && !paused && <span className="mr-speaking-ava" aria-hidden="true">{speakerAvatarText(v.speakingNow)}</span>}
                <span>{speakerLabel}</span>
              </span>
            )}
          </span>
        </div>
        <span className="mr-acts">
          <button
            type="button"
            className="button mr-bookmark"
            disabled={starting}
            onClick={() => void bookmarkMoment()}
            title="Bookmark this moment (press B)"
          >
            <Icon name="bookmark" size={13} />
            Bookmark
            <kbd className="mr-kbd">B</kbd>
          </button>
          <button type="button" className="button mr-pause" disabled={starting} onClick={paused ? resumeRecording : pauseRecording}>
            <Icon name={paused ? 'play' : 'pause'} size={13} />
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="button primary mr-stop" disabled={starting} onClick={() => void stopRecording().catch(showError)}>
            <Icon name="stop" size={13} />
            Stop
          </button>
        </span>
      </div>

      {!starting && <LiveCaptionStrip notePath={v.note} variant="header" maxTurns={1} />}

      {!starting && (
        <div className="mr-wave-row">
          <LiveMinuteWave paused={paused} bookmarks={v.bookmarks} elapsedSec={elapsed / 1000} />
          <div className="mr-wave-meta">
            <span className="mr-consent">
              <Icon name="info" size={12} /> Let people know you’re recording.
            </span>
            {v.bookmarks.length > 0 && (
              <span className="mr-bmark-count">
                {v.bookmarks.length === 1 ? '1 bookmark' : `${v.bookmarks.length} bookmarks`}
              </span>
            )}
            {(v.sources === 'mic+pc' || v.sources === 'pc') && <SourcePill label="PC" silent={levelsNow().pcSilent} />}
            <MicPicker compact />
          </div>
        </div>
      )}

      {v.warning && (
        <p className="mr-warn" role="alert">
          <Icon name="warning" size={13} />
          {v.warning === 'mic-gone'
            ? 'Your microphone was unplugged. Plug it back in, or choose another above.'
            : `${v.micName ? `“${shortMicLabel(v.micName)}”` : 'Your microphone'} isn’t picking anything up. Check it isn’t muted, or choose another above.`}
        </p>
      )}
      {v.notice && (
        <p className="mr-line mr-notice" role="status">
          <Icon name="info" size={13} />
          <span>{v.notice}</span>
        </p>
      )}

      {job && !starting && marks.length > 0 && (
        <SpeakerNames
          marks={marks}
          names={names}
          suggestions={suggestions}
          canEdit={canEdit}
          playingId={playingId}
          onPlay={playClip}
          editingId={editingSpeaker}
          onEditingChange={setEditingSpeaker}
          onName={(voice, name) => {
            const refused = setJobSpeakerName(job.id, voice, name);
            setSaid(refused);
            return refused;
          }}
          onClear={(voice) => {
            clearJobSpeakerName(job.id, voice);
            setSaid('');
          }}
          onMerge={(from, to) => {
            const words = mergeJobVoices(job.id, from, to);
            setSaid(words);
            return words;
          }}
          undoable={jobSpeakerUndoable(job.id)}
          onUndo={() => {
            undoJobSpeakers(job.id);
            setSaid('');
          }}
          notice={job.speakerView?.notice}
          said={said}
        />
      )}

      {v.canTranscribe && !starting && (
        <div className="mr-live-transcript" aria-live="polite">
          <div className="mr-lt-head">
            <span className="mr-lt-title">Live transcript</span>
            {heard > 0 && <span className="mr-lt-count">{lengthWords(heard * 1000).replace(/^./, (c) => c.toUpperCase())} written down</span>}
          </div>
          {shownLinesList.length ? (
            <ol
              ref={transcriptBox}
              className="mr-lt-list"
              onScroll={(e) => {
                const el = e.currentTarget;
                userScrolled.current = el.scrollHeight - el.scrollTop - el.clientHeight > 32;
              }}
            >
              {shownLinesList.map((l, i) => {
                const hue = l.who ? speakerHue(l.who, l.rawId ?? undefined) : 150;
                const canRename = canEdit && !!l.rawId;
                return (
                  <li key={`${l.at}-${i}`} className="mr-lt-row">
                    <span className="mp-at">{clockWords(l.at * 1000)}</span>
                    {l.who ? (
                      canRename ? (
                        <button
                          type="button"
                          className="mr-lt-speaker"
                          style={{ '--spk-hue': String(hue) } as React.CSSProperties}
                          title={`Tap to name ${l.who} everywhere`}
                          onClick={() => setEditingSpeaker(l.rawId)}
                        >
                          <span className="mr-lt-ava" aria-hidden="true">{speakerAvatarText(l.who)}</span>
                          <span>{l.who}</span>
                        </button>
                      ) : (
                        <span className="mr-lt-speaker is-static" style={{ '--spk-hue': String(hue) } as React.CSSProperties}>
                          <span className="mr-lt-ava" aria-hidden="true">{speakerAvatarText(l.who)}</span>
                          <span>{l.who}</span>
                        </span>
                      )
                    ) : null}
                    <span className="mr-lt-words">{l.text}</span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mr-lt-empty">Words appear here as people speak.</p>
          )}
        </div>
      )}

      {canEdit && !starting && (
        <div className="mr-timed-note">
          <span className="mr-timed-at">{clockWords(elapsed)}</span>
          <input
            type="text"
            value={noteDraft}
            placeholder="Jot a note tied to this moment…"
            aria-label="Jot a timestamped note"
            onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              if (isEnterKey(e)) {
                e.preventDefault();
                void submitTimedNote();
              }
            }}
          />
          <button type="button" className="button small" disabled={!noteDraft.trim()} onClick={() => void submitTimedNote()}>
            Add note
          </button>
        </div>
      )}
    </section>
  );
}

function JobCard({ job, canEdit }: { job: JobView; canEdit: boolean }) {
  if (job.interrupted) {
    const mid = job.phase === 'recording';
    return (
      <section className="mr is-error is-interrupted" aria-label="Meeting recording">
        <Icon name="warning" size={15} className="mr-done-icon" />
        <p>
          {mid ? (
            <>
              This meeting’s recording stopped when Ironleaf closed, after <b>{clockWords(job.elapsedMs)}</b>. What was recorded is safe.
            </>
          ) : (
            'Ironleaf closed while this meeting was being written up. The recording is safe.'
          )}
        </p>
        <span className="mr-acts">
          {canEdit && (
            <button type="button" className="button primary" onClick={() => void finishJob(job.id).catch(showError)}>
              {mid ? 'Finish the recording' : 'Finish writing it up'}
            </button>
          )}
          <button type="button" className="button" onClick={() => void discardJob(job.id).catch(showError)} title="The recording goes to Recently deleted">
            Discard
          </button>
        </span>
      </section>
    );
  }
  if (job.working || job.phase === 'stopped') {
    const words =
      job.phase === 'saving' || job.phase === 'stopped'
        ? 'Saving the recording into the note…'
        : job.phase === 'transcribing'
          ? `Writing down the rest of the meeting${job.progress ? ` (${Math.min(job.progress.done + 1, job.progress.total)} of ${job.progress.total})` : ''}…`
          : job.phase === 'settling'
            ? 'Telling the speakers apart…'
            : 'Making the notes: summary, decisions and actions…';
    const pct = job.phase === 'transcribing' && job.progress?.total ? job.progress.done / job.progress.total : null;
    return (
      <section className="mr is-working" aria-label="Meeting recording" aria-busy="true">
        <span className="mr-spin" aria-hidden="true" />
        <p aria-live="polite">{words}</p>
        {pct !== null && (
          <span className="mr-progress" aria-hidden="true">
            <span style={{ width: `${Math.round(pct * 100)}%` }} />
          </span>
        )}
      </section>
    );
  }
  if (job.phase !== 'done' && job.phase !== 'error') return null;
  const failedPieces = job.pieces.some((p) => p.status === 'failed');
  return (
    <section className={`mr is-${job.phase}`} aria-label="Meeting recording">
      <Icon name={job.phase === 'done' && !failedPieces ? 'check' : 'warning'} size={15} className="mr-done-icon" />
      <p aria-live="polite">{job.words}</p>
      <span className="mr-acts">
        {job.canSetup && (
          <button type="button" className="button primary" onClick={() => A.openSettings('models')}>
            Add a transcription connection
          </button>
        )}
        {job.canRetry && canEdit && (
          <button type="button" className="button" onClick={() => void retryJob(job.id).catch(showError)}>
            <Icon name="refresh" size={13} />
            {failedPieces ? 'Try again' : 'Make notes again'}
          </button>
        )}
        <button type="button" className="icon-button mr-close" title={job.canRetry ? 'Leave it as it is' : 'Close'} aria-label="Close" onClick={() => dismissJob(job.id)}>
          <Icon name="close" size={13} />
        </button>
      </span>
    </section>
  );
}
