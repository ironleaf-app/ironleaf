// SPDX-License-Identifier: AGPL-3.0-or-later
// Subtle live transcript caption strip shown inside RecordingPill or the active meeting header
// whenever progressive transcript turns arrive during a live recording.

import { useMemo } from 'react';
import { parseSpeakerDisplay, shownWho } from '../../../shared/meeting-speakers';
import { clockWords, isBusy, mergeTranscript } from '../../../shared/recorder';
import { speakerAvatarText, speakerHue } from './SpeakerNames';
import { usePerson } from '../state/person';
import { jobFor, useRecorder } from '../state/recorder';

export function LiveCaptionStrip({
  notePath,
  variant = 'pill',
  maxTurns = 2,
}: {
  notePath?: string | null;
  variant?: 'pill' | 'header';
  maxTurns?: number;
}) {
  const v = useRecorder();
  const me = usePerson();
  const activePath = notePath ?? v.live.note ?? null;
  const active = isBusy(v.live) && !!activePath && v.live.note === activePath;
  const job = activePath ? jobFor(v, activePath) : null;

  const recentTurns = useMemo(() => {
    if (!active || !job) return [];
    const merged = mergeTranscript(job.pieces);
    if (!merged.length) return [];
    const names = job.speakerView?.names ?? {};
    return merged.slice(-maxTurns).map((line) => {
      const rawId = line.who ? parseSpeakerDisplay(line.who) : null;
      const who = shownWho(line.who, names, me ?? undefined);
      return {
        at: line.at,
        text: line.text,
        who,
        rawId,
      };
    });
  }, [active, job, maxTurns, me]);

  if (!recentTurns.length) return null;

  return (
    <div
      className={`p3-caption-strip is-${variant}`}
      role="status"
      aria-live="polite"
      aria-label="Live transcript captions"
    >
      {recentTurns.map((turn, idx) => {
        const hue = turn.who ? speakerHue(turn.who, turn.rawId ?? undefined) : 150;
        return (
          <div key={`${turn.at}-${idx}`} className="p3-caption-line">
            <span className="p3-caption-time">{clockWords(turn.at * 1000)}</span>
            {turn.who && (
              <span className="p3-caption-who" style={{ '--spk-hue': String(hue) } as React.CSSProperties}>
                <span className="p3-caption-ava" aria-hidden="true">
                  {speakerAvatarText(turn.who)}
                </span>
                <span>{turn.who}</span>
              </span>
            )}
            <span className="p3-caption-text">{turn.text}</span>
          </div>
        );
      })}
    </div>
  );
}
