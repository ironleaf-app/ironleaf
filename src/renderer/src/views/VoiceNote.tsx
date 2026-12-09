// A voice note in its note (3.1 wave C, 9 Dec 2026; state/voiceNote.ts): while recording, a bar with the time, Mark,
// whether each new line gets its mark, Pause, Stop and keep, Throw away. Once kept, a player with the marks listed under
// it: a click on one plays from that moment, and so does a click on a mark's link in the note (state/playback.ts).

import { useEffect, useMemo, useRef, useState } from 'react';
import { readMarks, VOICE_PROP, voiceRel, markWords } from '../../../shared/voice-note';
import { Icon } from '../components/Icon';
import { fileUrl } from '../lib/resolve';
import { docs } from '../state/docs';
import { registerPlayer } from '../state/playback';
import { useApp } from '../state/store';
import { discardVoice, markNow, pauseVoice, setAutoMark, stopVoice, useVoice, voiceSeconds } from '../state/voiceNote';

export function VoiceNote({ path, canEdit }: { path: string; canEdit: boolean }) {
  const v = useVoice();
  const rel = useApp((s) => voiceRel(s.byPath.get(path)?.props?.[VOICE_PROP]));
  if (v && v.path === path) return <VoiceLiveBar canEdit={canEdit} />;
  return rel ? <VoicePlayer path={path} rel={rel} /> : null;
}

function VoiceLiveBar({ canEdit }: { canEdit: boolean }) {
  const v = useVoice();
  const [, tick] = useState(0);
  const paused = v?.pausedAt != null;
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [paused]);
  if (!v) return null;
  return (
    <section className="vn-live" aria-label="Voice note recording">
      <span className={`vn-dot${paused ? ' is-paused' : ''}`} aria-hidden="true" />
      <span className="vn-time" aria-live="off">{markWords(voiceSeconds(v)).slice(1, -1)}</span>
      <span className="vn-state">{v.saving ? 'Keeping the recording…' : paused ? 'Paused' : 'Recording'}</span>
      <button className="btn" onClick={markNow} disabled={!canEdit || v.saving} title="Put the time at the cursor">
        <Icon name="clock" size={14} /> Mark
      </button>
      <label className="vn-auto">
        <input type="checkbox" checked={v.autoMark} onChange={(e) => setAutoMark(e.target.checked)} disabled={v.saving} /> Mark each new line
      </label>
      <span className="vn-gap" />
      <button className="btn" onClick={pauseVoice} disabled={v.saving}>
        {paused ? 'Resume' : 'Pause'}
      </button>
      <button className="btn" onClick={discardVoice} disabled={v.saving}>
        Throw away
      </button>
      <button className="btn btn-primary" onClick={() => void stopVoice()} disabled={v.saving}>
        <Icon name="check" size={14} /> Stop and keep
      </button>
    </section>
  );
}

function VoicePlayer({ path, rel }: { path: string; rel: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    let live = true;
    void docs.readThrough(path).then((t) => live && setText(t), () => undefined);
    const off = docs.onText((p, t) => {
      if (p === path) setText(t);
    });
    return () => {
      live = false;
      off();
    };
  }, [path]);
  const marks = useMemo(() => (text === null ? [] : readMarks(text, rel)), [text, rel]);
  const playFrom = (seconds: number) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = Math.max(0, seconds);
    void a.play().catch(() => undefined);
  };
  useEffect(() => registerPlayer(rel, playFrom), [rel]);
  const now = marks.reduce((hit, m, i) => (m.seconds <= at + 0.25 ? i : hit), -1);
  return (
    <section className="vn-player" aria-label="Voice note">
      <div className="vn-head">
        <Icon name="mic" size={14} />
        <span className="vn-title">Voice note</span>
        <span className="vn-count">{marks.length === 1 ? '1 mark' : `${marks.length} marks`}</span>
      </div>
      <audio ref={audio} className="vn-audio" controls preload="metadata" src={fileUrl(rel)} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />
      {marks.length > 0 && (
        <ol className="vn-marks">
          {marks.map((m, i) => (
            <li key={`${m.line}-${m.seconds}`}>
              <button className={`vn-mark${i === now ? ' is-now' : ''}`} onClick={() => playFrom(m.seconds)} aria-current={i === now ? 'true' : undefined}>
                <span className="vn-at">{markWords(m.seconds).slice(1, -1)}</span>
                <span className="vn-words">{m.words || 'No words on this line'}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
