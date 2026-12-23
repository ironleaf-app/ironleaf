// SPDX-License-Identifier: AGPL-3.0-or-later
// Streaming live transcript caption strip shown inside RecordingPill or the active meeting header
// whenever progressive transcript chunks arrive during a live recording. Features smooth
// word-by-word animated reveal, overlap deduplication, live listening pulse, speaker avatar pills,
// and a compact Live copilot toggle button with live spotted badge count.

import { useEffect, useMemo, useRef } from 'react';
import { spotLiveSignals, stabilizeTranscriptLines } from '../../../shared/live-copilot';
import { shownWho } from '../../../shared/meeting-speakers';
import { clockWords, isBusy, mergeTranscript } from '../../../shared/recorder';
import * as A from '../state/actions';
import { usePerson } from '../state/person';
import { jobFor, useRecorder } from '../state/recorder';
import { Icon } from './Icon';
import { setCopilotOpen, toggleCopilot, useCopilotBadgeCount, useCopilotOpen } from './LiveMeetingCopilot';
import { speakerAvatarText } from './SpeakerNames';
import '../styles/phase6-copilot.css';

export function LiveCaptionStrip({
  notePath,
  variant = 'pill',
  maxTurns = 2,
  showCopilotToggle = true,
  onToggleCopilot,
  copilotOpen: copilotOpenProp,
}: {
  notePath?: string | null;
  variant?: 'pill' | 'header';
  maxTurns?: number;
  showCopilotToggle?: boolean;
  onToggleCopilot?: () => void;
  copilotOpen?: boolean;
}) {
  const v = useRecorder();
  const me = usePerson();
  const activePath = notePath ?? v.live.note ?? null;
  const active = isBusy(v.live) && !!activePath && v.live.note === activePath;
  const paused = active && v.live.phase === 'paused';
  const job = activePath ? jobFor(v, activePath) : null;

  const storeCopilotOpen = useCopilotOpen(activePath);
  const storeBadgeCount = useCopilotBadgeCount(activePath);
  const isCopilotOpen = copilotOpenProp ?? storeCopilotOpen;

  const stabilizedTurns = useMemo(() => {
    if (!active || !job) return [];
    const merged = mergeTranscript(job.pieces);
    if (!merged.length) return [];
    const names = job.speakerView?.names ?? {};
    return stabilizeTranscriptLines(
      merged.map((line) => ({
        at: line.at,
        text: line.text,
        who: shownWho(line.who, names, me ?? undefined),
      })),
    );
  }, [active, job, me]);

  const recentTurns = useMemo(
    () => stabilizedTurns.slice(-Math.max(1, maxTurns)),
    [stabilizedTurns, maxTurns],
  );

  // Instant fallback badge count when the MeetingTop monitor isn't mounted (e.g. floating RecordingPill).
  const fallbackSignalCount = useMemo(() => {
    if (storeBadgeCount > 0 || !stabilizedTurns.length) return storeBadgeCount;
    const s = spotLiveSignals(stabilizedTurns, { me: me ?? undefined });
    return s.decisions.length + s.actions.length + s.questions.length;
  }, [storeBadgeCount, stabilizedTurns, me]);

  const badgeCount = Math.max(storeBadgeCount, fallbackSignalCount);

  // Track previous word count on the latest turn so only newly arrived words animate in.
  const prevWordMeta = useRef<{ turnKey: string; wordCount: number }>({ turnKey: '', wordCount: 0 });
  const latestTurn = recentTurns.at(-1);
  const latestTurnKey = latestTurn ? `${latestTurn.at}:${latestTurn.who ?? ''}` : '';
  const latestWords = useMemo(
    () => (latestTurn ? latestTurn.text.split(/\s+/).filter(Boolean) : []),
    [latestTurn],
  );

  const freshStartIndex =
    latestTurnKey && prevWordMeta.current.turnKey === latestTurnKey
      ? Math.min(prevWordMeta.current.wordCount, latestWords.length)
      : Math.max(0, latestWords.length - 10);

  useEffect(() => {
    prevWordMeta.current = { turnKey: latestTurnKey, wordCount: latestWords.length };
  }, [latestTurnKey, latestWords.length]);

  const bodyRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, [recentTurns.length, latestWords.length]);

  if (!active) return null;
  if (variant === 'pill' && !recentTurns.length) return null;

  const handleCopilotClick = () => {
    if (onToggleCopilot) {
      onToggleCopilot();
      return;
    }
    if (!activePath) return;
    if (variant === 'pill') {
      A.openPath(activePath, { where: 'current', reuse: true });
      setCopilotOpen(activePath, true);
      return;
    }
    toggleCopilot(activePath);
  };

  return (
    <div className={`p6-caption-wrap is-${variant}`}>
      <div
        ref={bodyRef}
        className={`p6-caption-body p3-caption-strip is-${variant}`}
        role="status"
        aria-live="polite"
        aria-label="Live transcript captions"
      >
        {recentTurns.length === 0 ? (
          <div className="p6-caption-status-row">
            <span className={`p6-live-indicator${paused ? ' is-paused' : ''}`}>
              <span className="p6-live-dot" aria-hidden="true" />
              <span>{paused ? 'Paused' : 'Live'}</span>
            </span>
            <span className="p6-caption-listening">
              {paused ? 'Recording paused.' : 'Listening for speech…'}
            </span>
          </div>
        ) : (
          <div className="p6-caption-turns">
            {recentTurns.map((turn, idx) => {
              const isLatest = idx === recentTurns.length - 1;
              const words = isLatest ? latestWords : turn.text.split(/\s+/).filter(Boolean);
              const animateFrom = isLatest ? freshStartIndex : words.length;
              return (
                <div key={turn.id ?? `${turn.at}-${idx}`} className="p6-caption-line">
                  {idx === 0 && (
                    <span className={`p6-live-indicator${paused ? ' is-paused' : ''}`}>
                      <span className="p6-live-dot" aria-hidden="true" />
                      <span>{paused ? 'Paused' : 'Live'}</span>
                    </span>
                  )}
                  <span className="p6-caption-time">{clockWords(turn.at * 1000)}</span>
                  {turn.who && (
                    <span className="p6-caption-who">
                      <span className="p6-caption-ava" aria-hidden="true">
                        {speakerAvatarText(turn.who)}
                      </span>
                      <span>{turn.who}</span>
                    </span>
                  )}
                  <span className="p6-caption-text">
                    {words.map((word, wi) => {
                      const fresh = wi >= animateFrom;
                      return (
                        <span key={`${wi}-${word}`}>
                          {wi > 0 ? ' ' : ''}
                          <span
                            className={fresh ? 'p6-word is-fresh' : 'p6-word'}
                            style={fresh ? ({ '--word-i': String(Math.min(12, wi - animateFrom)) } as React.CSSProperties) : undefined}
                          >
                            {word}
                          </span>
                        </span>
                      );
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showCopilotToggle && activePath && (
        <button
          type="button"
          className={`p6-copilot-toggle${isCopilotOpen ? ' is-open' : ''}`}
          aria-pressed={isCopilotOpen}
          title="Toggle live meeting copilot"
          onClick={handleCopilotClick}
        >
          <Icon name="sparkle" size={13} />
          <span>Live copilot</span>
          {badgeCount > 0 && (
            <span className="p6-copilot-badge" aria-label={`${badgeCount} spotted`}>
              {badgeCount}
            </span>
          )}
        </button>
      )}
    </div>
  );
}
