// SPDX-License-Identifier: AGPL-3.0-or-later
// Unified Synced Audio-to-Notes Karaoke Bar:
// Plays a note's attached audio with an interactive SVG waveform scrubber, -10s/+10s skip controls,
// playback speed, prev/next timestamp mark navigation, live CodeMirror active-line karaoke highlight
// (plus `nv:synced-audio-line` event), and an optional "Follow audio" auto-scroll toggle.

import { EditorView } from '@codemirror/view';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  activeLineAtTime,
  activeMarkIndexAtTime,
  formatTimestamp,
  type SyncedAudioMark,
} from '../../../shared/synced-audio';
import { flashLines } from '../editor/flash';
import { fileUrl, resolveFile } from '../lib/resolve';
import { editorsOf } from '../state/layout';
import { Icon } from './Icon';

const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 2] as const;
const WAVE_BARS = 64;

export const SYNCED_AUDIO_LINE_EVENT = 'nv:synced-audio-line';

export interface SyncedAudioLineEventDetail {
  notePath: string;
  line: number;
  seconds: number;
  playing: boolean;
  followAudio: boolean;
}

/** Deterministic organic waveform heights in [0.18..1] seeded by audio reference and timestamp density. */
function buildWaveformBars(seed: string, marks: readonly SyncedAudioMark[], maxSec: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < WAVE_BARS; i++) {
    h ^= i + 17;
    h = Math.imul(h, 16777619);
    const n = ((h >>> 0) % 1000) / 1000;
    const envelope = Math.sin(((i + 0.5) / WAVE_BARS) * Math.PI);
    const base = 0.22 + (0.28 + 0.42 * n) * (0.55 + 0.45 * envelope);
    const ratio = (i + 0.5) / WAVE_BARS;
    const nearMark = marks.some((m) => Math.abs(m.seconds / Math.max(1, maxSec) - ratio) < 0.025);
    bars.push(Math.min(1, Number((nearMark ? base + 0.2 : base).toFixed(3))));
  }
  return bars;
}

export interface SyncedAudioBarProps {
  notePath: string;
  audioRef: string;
  marks: readonly SyncedAudioMark[];
  onJumpLine: (line: number) => void;
  /** Optional callback fired whenever the active karaoke line changes. */
  onActiveLineChange?: (line: number) => void;
  /** Externally triggered seek (e.g. clicking a timestamp inside the note body). */
  seekRequest?: { seconds: number; nonce: number } | null;
}

export function SyncedAudioBar({ notePath, audioRef, marks, onJumpLine, onActiveLineChange, seekRequest }: SyncedAudioBarProps) {
  const audioElRef = useRef<HTMLAudioElement>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const draggingWaveRef = useRef(false);
  const lastHighlightedLineRef = useRef<number>(-1);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [followAudio, setFollowAudio] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const resolvedRel = useMemo(() => resolveFile(audioRef, notePath) ?? audioRef, [audioRef, notePath]);
  const audioSrc = useMemo(() => (resolvedRel ? fileUrl(resolvedRel) : ''), [resolvedRel]);
  const audioName = useMemo(() => resolvedRel.split('/').pop() ?? audioRef, [resolvedRel, audioRef]);

  const speed = PLAYBACK_SPEEDS[speedIndex];
  const activeIndex = useMemo(() => activeMarkIndexAtTime(marks, currentTime), [marks, currentTime]);
  const activeLine = useMemo(() => activeLineAtTime(marks, currentTime), [marks, currentTime]);
  const activeMark = activeIndex >= 0 ? marks[activeIndex] : null;
  const maxSeek = Math.max(duration, marks.length ? marks[marks.length - 1].seconds : 0, 1);
  const progressRatio = Math.max(0, Math.min(1, currentTime / maxSeek));
  const waveBars = useMemo(() => buildWaveformBars(audioRef || notePath, marks, maxSeek), [audioRef, notePath, marks, maxSeek]);

  useEffect(() => {
    setLoadError(false);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [audioSrc]);

  useEffect(() => {
    const el = audioElRef.current;
    if (el) el.playbackRate = speed;
  }, [speed]);

  // Live karaoke CodeMirror highlight + `nv:synced-audio-line` broadcast + optional "Follow audio" auto-scroll.
  const applyEditorHighlight = useCallback(
    (line: number, shouldScroll: boolean) => {
      const views = editorsOf(notePath)
        .map((ed) => ed.view())
        .filter((v): v is EditorView => !!v && v.dom.isConnected);
      for (const view of views) {
        const effects = [flashLines.of(line >= 0 ? { from: line, to: line } : null)];
        if (shouldScroll && line >= 0 && line + 1 <= view.state.doc.lines) {
          const lineInfo = view.state.doc.line(line + 1);
          effects.push(EditorView.scrollIntoView(lineInfo.from, { y: 'center' }) as unknown as ReturnType<typeof flashLines.of>);
        }
        view.dispatch({ effects });
      }
    },
    [notePath],
  );

  useEffect(() => {
    const liveLine = playing || currentTime > 0 ? activeLine : -1;
    const changed = liveLine !== lastHighlightedLineRef.current;
    lastHighlightedLineRef.current = liveLine;

    if (typeof window !== 'undefined') {
      const detail: SyncedAudioLineEventDetail = {
        notePath,
        line: liveLine,
        seconds: activeMark?.seconds ?? currentTime,
        playing,
        followAudio,
      };
      window.dispatchEvent(new CustomEvent<SyncedAudioLineEventDetail>(SYNCED_AUDIO_LINE_EVENT, { detail }));
    }
    if (changed) {
      onActiveLineChange?.(liveLine);
      applyEditorHighlight(liveLine, playing && followAudio);
    }
  }, [activeLine, activeMark, applyEditorHighlight, currentTime, followAudio, notePath, onActiveLineChange, playing]);

  useEffect(() => {
    return () => {
      applyEditorHighlight(-1, false);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent<SyncedAudioLineEventDetail>(SYNCED_AUDIO_LINE_EVENT, {
            detail: { notePath, line: -1, seconds: 0, playing: false, followAudio: false },
          }),
        );
      }
    };
  }, [applyEditorHighlight, notePath]);

  const seekTo = useCallback(
    (seconds: number, autoPlay = false) => {
      const el = audioElRef.current;
      const clamped = Math.max(0, Math.min(maxSeek, Number.isFinite(seconds) ? seconds : 0));
      setCurrentTime(clamped);
      if (!el) return;
      el.currentTime = clamped;
      if (autoPlay) {
        void el.play().catch(() => {
          setPlaying(false);
        });
      }
    },
    [maxSeek],
  );

  // Respond when the user clicks a [mm:ss] timestamp inside the note body.
  useEffect(() => {
    if (!seekRequest) return;
    seekTo(seekRequest.seconds, true);
  }, [seekRequest, seekTo]);

  const togglePlay = () => {
    const el = audioElRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {
        setLoadError(true);
        setPlaying(false);
      });
    } else {
      el.pause();
    }
  };

  const skipSeconds = (delta: number) => {
    seekTo(currentTime + delta, playing);
  };

  const stepMark = (dir: -1 | 1) => {
    if (!marks.length) return;
    let nextIdx: number;
    if (dir < 0) {
      nextIdx = activeIndex > 0 ? activeIndex - 1 : 0;
    } else {
      nextIdx = activeIndex < 0 ? 0 : Math.min(marks.length - 1, activeIndex + 1);
    }
    const target = marks[nextIdx];
    if (!target) return;
    seekTo(target.seconds, playing);
    onJumpLine(target.line);
  };

  const cycleSpeed = () => {
    setSpeedIndex((i) => (i + 1) % PLAYBACK_SPEEDS.length);
  };

  const seekFromWaveClientX = (clientX: number) => {
    const box = waveRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || loadError) return;
    const ratio = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    seekTo(ratio * maxSeek, false);
  };

  return (
    <div className="sa-bar" role="region" aria-label="Synced audio playback">
      <audio
        ref={audioElRef}
        src={audioSrc}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onError={() => setLoadError(true)}
      />

      <div className="sa-controls">
        <button
          type="button"
          className="sa-play-btn"
          title={playing ? 'Pause audio' : 'Play audio'}
          aria-label={playing ? 'Pause audio' : 'Play audio'}
          disabled={loadError}
          onClick={togglePlay}
        >
          <Icon name={playing ? 'pause' : 'play'} size={15} />
        </button>

        <div className="sa-skip-group" role="group" aria-label="Quick skip">
          <button
            type="button"
            className="sa-skip-btn"
            title="Skip back 10 seconds"
            aria-label="Skip back 10 seconds"
            disabled={loadError}
            onClick={() => skipSeconds(-10)}
          >
            -10s
          </button>
          <button
            type="button"
            className="sa-skip-btn"
            title="Skip forward 10 seconds"
            aria-label="Skip forward 10 seconds"
            disabled={loadError}
            onClick={() => skipSeconds(10)}
          >
            +10s
          </button>
        </div>

        {marks.length > 0 && (
          <div className="sa-step-group" role="group" aria-label="Timestamp mark navigation">
            <button
              type="button"
              className="icon-button"
              title="Previous timestamp mark"
              aria-label="Previous timestamp mark"
              disabled={activeIndex <= 0}
              onClick={() => stepMark(-1)}
            >
              <Icon name="back" size={14} />
            </button>
            <button
              type="button"
              className="icon-button"
              title="Next timestamp mark"
              aria-label="Next timestamp mark"
              disabled={activeIndex >= marks.length - 1}
              onClick={() => stepMark(1)}
            >
              <Icon name="forward" size={14} />
            </button>
          </div>
        )}

        <span className="sa-time">{formatTimestamp(currentTime)}</span>

        <div
          ref={waveRef}
          className={`sa-waveform${loadError ? ' is-disabled' : ''}`}
          role="slider"
          tabIndex={loadError ? -1 : 0}
          aria-label="Seek audio waveform"
          aria-valuemin={0}
          aria-valuemax={Math.round(maxSeek)}
          aria-valuenow={Math.round(currentTime)}
          aria-valuetext={`${formatTimestamp(currentTime)} of ${formatTimestamp(maxSeek)}`}
          onPointerDown={(e) => {
            if (loadError) return;
            draggingWaveRef.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            seekFromWaveClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!draggingWaveRef.current) return;
            seekFromWaveClientX(e.clientX);
          }}
          onPointerUp={() => {
            draggingWaveRef.current = false;
          }}
          onPointerCancel={() => {
            draggingWaveRef.current = false;
          }}
          onKeyDown={(e) => {
            if (loadError) return;
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              skipSeconds(-5);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              skipSeconds(5);
            }
          }}
        >
          <svg className="sa-wave-svg" viewBox={`0 0 ${WAVE_BARS * 5} 28`} preserveAspectRatio="none" aria-hidden="true">
            {waveBars.map((amp, idx) => {
              const barRatio = (idx + 0.5) / WAVE_BARS;
              const barH = Math.max(4, Math.round(amp * 22));
              const y = Math.round((28 - barH) / 2);
              return (
                <rect
                  key={idx}
                  x={idx * 5 + 1}
                  y={y}
                  width={3}
                  height={barH}
                  rx={1.5}
                  className={`sa-wave-bar${barRatio <= progressRatio ? ' is-played' : ''}`}
                />
              );
            })}
            {marks.map((m) => {
              const mx = Math.max(2, Math.min(WAVE_BARS * 5 - 2, (m.seconds / maxSeek) * (WAVE_BARS * 5)));
              return <circle key={`${m.line}-${m.seconds}`} cx={mx} cy={26} r={1.8} className="sa-wave-mark" />;
            })}
            <line
              x1={progressRatio * (WAVE_BARS * 5)}
              y1={1}
              x2={progressRatio * (WAVE_BARS * 5)}
              y2={27}
              className="sa-wave-head"
            />
          </svg>
        </div>

        <span className="sa-time">{formatTimestamp(duration)}</span>

        <button
          type="button"
          className="sa-speed-btn"
          title="Change playback speed"
          aria-label={`Playback speed ${speed}x`}
          onClick={cycleSpeed}
        >
          {speed}×
        </button>

        {marks.length > 0 && (
          <button
            type="button"
            className={`sa-marks-toggle${followAudio ? ' is-active' : ''}`}
            aria-pressed={followAudio}
            title={followAudio ? 'Following active timestamped line in the editor' : 'Enable Follow audio to scroll along with playback'}
            onClick={() => setFollowAudio((v) => !v)}
          >
            <Icon name="target" size={13} />
            <span>Follow audio</span>
          </button>
        )}

        {marks.length > 0 && (
          <button
            type="button"
            className={`sa-marks-toggle${expanded ? ' is-active' : ''}`}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            <Icon name="clock" size={13} />
            <span>{marks.length}</span>
          </button>
        )}
      </div>

      {/* Live karaoke active paragraph strip */}
      <div className="sa-karaoke">
        {loadError ? (
          <span className="sa-karaoke-muted">Audio file unavailable: {audioName}</span>
        ) : activeMark ? (
          <button
            type="button"
            className="sa-karaoke-jump"
            title="Jump to active line in note"
            onClick={() => activeLine >= 0 && onJumpLine(activeLine)}
          >
            <span className="sa-mark-pill">{activeMark.label}</span>
            <span className="sa-karaoke-text">{activeMark.text || audioName}</span>
            <span className="sa-jump-hint">Jump to line</span>
          </button>
        ) : (
          <span className="sa-karaoke-muted">
            <Icon name="audio" size={13} />
            <span>{audioName}</span>
            {marks.length > 0 && <span>· Click any timestamp in the note to seek</span>}
          </span>
        )}
      </div>

      {expanded && marks.length > 0 && (
        <div className="sa-mark-list" role="list" aria-label="Audio timestamps">
          {marks.map((mark, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={`${mark.line}-${mark.seconds}`}
                type="button"
                className={`sa-mark-row${isCurrent ? ' is-current' : ''}`}
                onClick={() => {
                  seekTo(mark.seconds, true);
                  onJumpLine(mark.line);
                }}
              >
                <span className="sa-mark-pill">{mark.label}</span>
                <span className="sa-mark-row-text">{mark.text || `Line ${mark.line + 1}`}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
