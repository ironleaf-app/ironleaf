// SPDX-License-Identifier: AGPL-3.0-or-later
// A voice note in its note: calm live bar with real microphone waveform, big time, Mark, Pause, Discard and
// Stop and keep; once kept, a custom Ironleaf waveform scrubber player with speed, −15/+15, bookmark pins,
// and clickable timestamped marks below.

import { useEffect, useMemo, useRef, useState } from 'react';
import { readMarks, VOICE_PROP, voiceRel, markWords } from '../../../shared/voice-note';
import { clockWords } from '../../../shared/recorder';
import { Icon } from '../components/Icon';
import { fileUrl } from '../lib/resolve';
import { docs } from '../state/docs';
import { registerPlayer } from '../state/playback';
import { useApp } from '../state/store';
import { discardVoice, markNow, pauseVoice, setAutoMark, stopVoice, useVoice, voiceLevelsNow, voiceSeconds } from '../state/voiceNote';

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export function VoiceNote({ path, canEdit }: { path: string; canEdit: boolean }) {
  const v = useVoice();
  const rel = useApp((s) => voiceRel(s.byPath.get(path)?.props?.[VOICE_PROP]));
  if (v && v.path === path) return <VoiceLiveBar canEdit={canEdit} />;
  return rel ? <VoicePlayer path={path} rel={rel} /> : null;
}

function VoiceLiveWave({ paused }: { paused: boolean }) {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  const COUNT = 28;
  useEffect(() => {
    if (paused) {
      for (const el of refs.current) if (el) el.style.setProperty('--vn-h', '0.14');
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const tick = () => {
      const levels = voiceLevelsNow();
      const offset = Math.max(0, levels.length - COUNT);
      const latest = levels[levels.length - 1] ?? 0;
      for (let i = 0; i < COUNT; i++) {
        const el = refs.current[i];
        if (!el) continue;
        const v = reduced ? latest : levels[offset + i] ?? 0;
        el.style.setProperty('--vn-h', String(Math.max(0.14, Math.min(1, v))));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused]);
  return (
    <span className="vn-wave" aria-hidden="true">
      {Array.from({ length: COUNT }, (_, i) => (
        <span
          key={i}
          className="vn-wave-bar"
          ref={(el) => {
            refs.current[i] = el;
          }}
        />
      ))}
    </span>
  );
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
      <VoiceLiveWave paused={paused} />
      <span className="vn-state">{v.saving ? 'Keeping the recording…' : paused ? 'Paused' : 'Recording'}</span>
      <button type="button" className="button small" onClick={markNow} disabled={!canEdit || v.saving} title="Put the time at the cursor (Ctrl+Alt+M)">
        <Icon name="bookmark" size={13} /> Mark
      </button>
      <label className="vn-auto">
        <input type="checkbox" checked={v.autoMark} onChange={(e) => setAutoMark(e.target.checked)} disabled={v.saving} /> Mark each new line
      </label>
      <span className="vn-gap" />
      <button type="button" className="button small" onClick={pauseVoice} disabled={v.saving}>
        {paused ? 'Resume' : 'Pause'}
      </button>
      <button type="button" className="button small" onClick={discardVoice} disabled={v.saving}>
        Throw away
      </button>
      <button type="button" className="button small primary" onClick={() => void stopVoice()} disabled={v.saving}>
        <Icon name="check" size={13} /> Stop and keep
      </button>
    </section>
  );
}

function VoicePlayer({ path, rel }: { path: string; rel: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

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

  const onMeta = () => {
    const a = audio.current;
    if (!a) return;
    if (Number.isFinite(a.duration)) setLength(a.duration);
  };

  const total = length || (marks.length ? marks[marks.length - 1].seconds + 10 : 1);
  const now = marks.reduce((hit, m, i) => (m.seconds <= at + 0.25 ? i : hit), -1);

  return (
    <section className="vn-player" aria-label="Voice note">
      <audio
        ref={audio}
        preload="metadata"
        src={fileUrl(rel)}
        onLoadedMetadata={onMeta}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <div className="vn-head">
        <Icon name="mic" size={14} />
        <span className="vn-title">Voice note</span>
        {marks.length > 0 && <span className="vn-count">{marks.length === 1 ? '1 mark' : `${marks.length} marks`}</span>}
      </div>
      <div className="vn-controls">
        <button
          type="button"
          className="mp-play"
          aria-label={playing ? 'Pause voice note' : 'Play voice note'}
          onClick={() => (playing ? audio.current?.pause() : void audio.current?.play().catch(() => undefined))}
        >
          <Icon name={playing ? 'pause' : 'play'} size={14} />
        </button>
        <button type="button" className="icon-button mp-skip" title="Back 15 seconds" aria-label="Back 15 seconds" onClick={() => playFrom(at - 15)}>
          <span aria-hidden="true">−15</span>
        </button>
        <button type="button" className="icon-button mp-skip" title="Forward 15 seconds" aria-label="Forward 15 seconds" onClick={() => playFrom(at + 15)}>
          <span aria-hidden="true">+15</span>
        </button>
        <span className="mp-time">{clockWords(at * 1000)}</span>
        <div className="vn-scrubber">
          <input
            className="mp-seek"
            type="range"
            min={0}
            max={Math.max(1, total)}
            step={0.1}
            value={Math.min(at, total)}
            aria-label="Position in voice note"
            style={{ '--mp-done': `${total ? (Math.min(at, total) / total) * 100 : 0}%` } as React.CSSProperties}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (audio.current) audio.current.currentTime = v;
              setAt(v);
            }}
          />
          {marks.map((m, i) => (
            <button
              key={`${m.line}-${i}`}
              type="button"
              className="vn-pin"
              style={{ left: `${Math.max(1, Math.min(99, (m.seconds / total) * 100))}%` }}
              title={`${markWords(m.seconds).slice(1, -1)} ${m.words}`}
              aria-label={`Jump to mark at ${markWords(m.seconds).slice(1, -1)}`}
              onClick={() => playFrom(m.seconds)}
            />
          ))}
        </div>
        <span className="mp-time is-total">{clockWords(total * 1000)}</span>
        <label className="mp-speed" title="Playback speed">
          <span className="mr-sr">Playback speed</span>
          <select
            value={speed}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSpeed(v);
              if (audio.current) audio.current.playbackRate = v;
            }}
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
      </div>
      {marks.length > 0 && (
        <ol className="vn-marks">
          {marks.map((m, i) => (
            <li key={`${m.line}-${m.seconds}`}>
              <button type="button" className={`vn-mark${i === now ? ' is-now' : ''}`} onClick={() => playFrom(m.seconds)} aria-current={i === now ? 'true' : undefined}>
                <span className="vn-at">{markWords(m.seconds).slice(1, -1)}</span>
                <span className="vn-words">{m.words || 'Bookmark'}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
