// SPDX-License-Identifier: AGPL-3.0-or-later
// Unified Synced Audio-to-Notes Karaoke Bar:
// Plays a note's attached audio with seek bar, playback speed, prev/next timestamp mark navigation,
// live karaoke active-paragraph sync, and one-click jump into the active line in the editor.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  activeLineAtTime,
  activeMarkIndexAtTime,
  formatTimestamp,
  type SyncedAudioMark,
} from '../../../shared/synced-audio';
import { Icon } from './Icon';
import { fileUrl, resolveFile } from '../lib/resolve';

const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 2] as const;

export interface SyncedAudioBarProps {
  notePath: string;
  audioRef: string;
  marks: readonly SyncedAudioMark[];
  onJumpLine: (line: number) => void;
  /** Externally triggered seek (e.g. clicking a timestamp inside the note body). */
  seekRequest?: { seconds: number; nonce: number } | null;
}

export function SyncedAudioBar({ notePath, audioRef, marks, onJumpLine, seekRequest }: SyncedAudioBarProps) {
  const audioElRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const resolvedRel = useMemo(() => resolveFile(audioRef, notePath) ?? audioRef, [audioRef, notePath]);
  const audioSrc = useMemo(() => (resolvedRel ? fileUrl(resolvedRel) : ''), [resolvedRel]);
  const audioName = useMemo(() => resolvedRel.split('/').pop() ?? audioRef, [resolvedRel, audioRef]);

  const speed = PLAYBACK_SPEEDS[speedIndex];
  const activeIndex = useMemo(() => activeMarkIndexAtTime(marks, currentTime), [marks, currentTime]);
  const activeLine = useMemo(() => activeLineAtTime(marks, currentTime), [marks, currentTime]);
  const activeMark = activeIndex >= 0 ? marks[activeIndex] : null;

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

  const seekTo = useCallback((seconds: number, autoPlay = false) => {
    const el = audioElRef.current;
    const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    setCurrentTime(clamped);
    if (!el) return;
    el.currentTime = clamped;
    if (autoPlay) {
      void el.play().catch(() => {
        setPlaying(false);
      });
    }
  }, []);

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

  const maxSeek = Math.max(duration, marks.length ? marks[marks.length - 1].seconds : 0, 1);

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

        <input
          type="range"
          className="sa-seek"
          aria-label="Seek audio position"
          min={0}
          max={maxSeek}
          step={0.5}
          value={Math.min(currentTime, maxSeek)}
          disabled={loadError}
          onChange={(e) => seekTo(Number(e.target.value), false)}
        />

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
