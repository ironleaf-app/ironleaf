// The strip at the foot of a sheet while a recording of its is at hand: play, a little back or on, where it has got to,
// and marks at the moments that mattered.

import { useEffect, useMemo, type RefObject } from 'react';
import { EditorView } from '@codemirror/view';
import { extractBookmarks, extractDecisionMarkers } from '../../../../../shared/meeting-result';
import { stamp } from '../../../../../shared/recorder';
import { parseSyncedAudioMarks, timestampFromText } from '../../../../../shared/synced-audio';
import { readMarks, VOICE_PROP, voiceRel } from '../../../../../shared/voice-note';
import { splitTranscript } from '../../../../../shared/work-meetings';
import { openMenu } from '../../../components/Menu';
import { flashLines } from '../../../editor/flash';
import { resolveFile } from '../../../lib/resolve';
import { editorsOf } from '../../../state/layout';
import { registerPlayer } from '../../../state/playback';
import { showError, useApp } from '../../../state/store';
import { Btn, Tool } from '../../kit/parts';
import type { MeetingNote } from './note';
import * as sound from './sound';

interface Mark {
  at: number;
  label: string;
}

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];

function Strip({ now, marks }: { now: sound.Sound; marks: readonly Mark[] }) {
  const { rel, at, length, playing, rate, brisk } = now;
  const part = (s: number) => (length ? Math.min(1, s / length) : 0);
  return (
    <div className="pp-strip" role="group" aria-label="The recording">
      {now.gone ? (
        <p>The recording isn’t there to play. It may have been moved or put in Recently deleted.</p>
      ) : (
        <>
          <Tool icon={playing ? 'pause' : 'play'} name={playing ? 'Pause' : 'Play'} size={18} onClick={() => sound.toggle(rel)} />
          <Btn kind="quiet" title="Back 15 seconds" onClick={() => sound.seek(at - 15)}>−15</Btn>
          <Btn kind="quiet" title="On 15 seconds" onClick={() => sound.seek(at + 15)}>+15</Btn>
          <span className="pp-strip-at">{stamp(at)}</span>
          <span className="pp-rail" style={{ ['--at' as string]: part(at) }}>
            <i />
            <input type="range" min={0} max={Math.max(1, Math.floor(length))} value={Math.floor(at)} aria-label="Where the recording is" aria-valuetext={`${stamp(at)} of ${stamp(length)}`} onChange={(e) => sound.seek(Number(e.target.value))} />
            {length > 0 && marks.map((m, i) => <button key={i} type="button" tabIndex={-1} title={`${stamp(m.at)}  ${m.label}`} aria-label={`Play from ${m.label}`} style={{ ['--at' as string]: part(m.at) }} onClick={() => sound.play(rel, m.at)} />)}
          </span>
          <span className="pp-strip-at">{stamp(length)}</span>
          <Btn kind="quiet" title="How fast it plays" onClick={(e) => openMenu(e.currentTarget, [...RATES.map((r) => ({ label: r === 1 ? 'As it was said' : `${r} times as fast`, checked: r === rate, run: () => sound.setRate(r) })), { separator: true as const }, { label: 'Skip the quiet bits', checked: brisk, run: () => void sound.setBrisk(!brisk).catch(showError) }])}>{rate}×</Btn>
        </>
      )}
      <Tool icon="close" name="Put the recording away" onClick={() => sound.leave(rel)} />
    </div>
  );
}

/** The recording that goes with a note: a meeting's own, a voice note's, or the one the [12:41] times in it are from. */
export function NoteSound({ path, text, meeting, page }: { path: string; text: string; meeting: MeetingNote | null; page: RefObject<HTMLElement | null> }) {
  // A voice note is named in the note's properties, and its marks are links to moments of it.
  const voice = useApp((s) => (meeting ? null : voiceRel(s.byPath.get(path)?.props?.[VOICE_PROP])));
  const timed = useMemo(() => (meeting ? null : voice ? { audioRef: voice, marks: readMarks(text, voice).map((m) => ({ line: m.line, seconds: m.seconds, text: m.words })) } : parseSyncedAudioMarks(text)), [meeting, text, voice]);
  const own = voice ?? (timed?.audioRef && timed.marks.length ? resolveFile(timed.audioRef, path) : null);
  const rels = meeting ? meeting.parts.map((p) => p.rel) : [own];
  const key = rels.filter(Boolean).join('\n');
  const now = sound.useSound(rels);
  const heard = !!now;

  // Others may ask for a moment of these recordings, and they stop when the sheet goes.
  useEffect(() => {
    const mine = key.split('\n').filter(Boolean);
    const off = mine.map((rel) => registerPlayer(rel, (at) => sound.play(rel, at)));
    return () => {
      off.forEach((fn) => fn());
      mine.forEach(sound.leave);
    };
  }, [key]);

  // In a note with times written in it, a press on one plays from there, and its line is lit as it goes by.
  useEffect(() => {
    if (!own) return;
    sound.ready(own);
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('button, a, input, textarea, select')) return;
      const at = document.caretPositionFromPoint(e.clientX, e.clientY);
      const said = [...(at?.offsetNode.textContent ?? '').matchAll(/\[\d{1,3}:\d{2}(?::\d{2})?\]/g)].find((m) => at!.offset >= m.index && at!.offset <= m.index + m[0].length);
      const from = said ? timestampFromText(said[0]) : null;
      if (from !== null) sound.play(own, from);
    };
    const el = page.current;
    el?.addEventListener('click', onClick);
    return () => el?.removeEventListener('click', onClick);
  }, [own, page]);
  const times = useMemo(() => (timed?.marks ?? []).map((m) => ({ at: m.seconds })), [timed]);
  const reached = sound.useReached(own, times);
  const line = timed?.marks[reached]?.line ?? -1;
  useEffect(() => {
    if (!own) return;
    for (const ed of editorsOf(path)) {
      const view = ed.view();
      const scroll = line >= 0 && view && line < view.state.doc.lines ? [EditorView.scrollIntoView(view.state.doc.line(line + 1).from, { y: 'nearest', yMargin: 80 })] : [];
      view?.dispatch({ effects: [flashLines.of(line >= 0 ? { from: line, to: line } : null), ...scroll] });
    }
  }, [own, path, line]);

  const marks = useMemo((): Mark[] => {
    if (!heard) return [];
    if (timed) return timed.marks.map((m) => ({ at: m.seconds, label: m.text }));
    return meeting ? [...extractDecisionMarkers(meeting.rec.decisions, meeting.parts[0]?.lines ?? []), ...extractBookmarks(splitTranscript(meeting.text).rest)] : [];
  }, [heard, timed, meeting]);
  return now && <Strip now={now} marks={marks} />;
}
