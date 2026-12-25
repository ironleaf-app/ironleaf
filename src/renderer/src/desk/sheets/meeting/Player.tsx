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
import { usePerson } from '../../../state/person';
import { showError, useApp } from '../../../state/store';
import { useWidth } from '../../kit/figures';
import { Btn, Tool } from '../../kit/parts';
import { talkers, type MeetingNote } from './note';
import * as sound from './sound';

interface Mark {
  at: number;
  label: string;
}

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];

/** The recording as it sounds, what has been heard in green, and whoever is speaking in the shade they have at the top. */
function Wave({ of, now, shade }: { of: readonly number[]; now: sound.Sound; shade?(at: number): number }) {
  const [box, width] = useWidth<HTMLSpanElement>();
  const bars = Math.floor(width / 4);
  const each = of.length / bars;
  return (
    <span className="pp-wave" ref={box} aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => {
        const loud = Math.max(...of.slice(Math.floor(i * each), Math.max(Math.floor(i * each) + 1, Math.floor((i + 1) * each))));
        const at = ((i + 0.5) / bars) * now.length;
        return <i key={i} data-heard={(now.at > 0 && at <= now.at) || undefined} data-shade={shade?.(at)} style={{ height: `${Math.max(8, Math.sqrt(loud) * 100)}%` }} />;
      })}
    </span>
  );
}

/** Where a recording has got to, over the way it sounds; dragged, or stepped along with the arrow keys. */
function Rail({ now, wave, marks = [], shade }: { now: sound.Sound; wave: readonly number[]; marks?: readonly Mark[]; /** Whose shade a moment is drawn in. */ shade?(at: number): number }) {
  const { rel, at, length } = now;
  const part = (s: number) => (length ? Math.min(1, s / length) : 0);
  return (
    <span className="pp-rail" data-wave={wave.length > 0 || undefined} style={{ ['--at' as string]: part(at) }}>
      {wave.length > 0 ? <Wave of={wave} now={now} shade={shade} /> : <i />}
      <input type="range" min={0} max={Math.max(1, Math.floor(length))} value={Math.floor(at)} aria-label="Where the recording is" aria-valuetext={`${stamp(at)} of ${stamp(length)}`} onChange={(e) => (sound.ready(rel), sound.seek(Number(e.target.value)))} />
      {length > 0 && marks.map((m, i) => <button key={i} type="button" tabIndex={-1} title={`${stamp(m.at)}  ${m.label}`} aria-label={`Play from ${m.label}`} style={{ ['--at' as string]: part(m.at) }} onClick={() => sound.play(rel, m.at)} />)}
    </span>
  );
}
const PlayOrPause = ({ now: { rel, playing } }: { now: sound.Sound }) => <Tool icon={playing ? 'pause' : 'play'} name={playing ? 'Pause' : 'Play'} size={18} onClick={() => sound.toggle(rel)} />;
const Gone = () => <p>The recording isn’t there to play. It may have been moved or put in Recently deleted.</p>;

function Strip({ now, marks, shade }: { now: sound.Sound; marks: readonly Mark[]; shade?(at: number): number }) {
  const { rel, at, length, rate, brisk } = now;
  const wave = sound.useWave(rel);
  return (
    <div className="pp-strip" role="group" aria-label="The recording">
      {now.gone ? <Gone /> : (
        <>
          <PlayOrPause now={now} />
          <Btn kind="quiet" title="Back 15 seconds" onClick={() => sound.seek(at - 15)}>−15</Btn>
          <Btn kind="quiet" title="On 15 seconds" onClick={() => sound.seek(at + 15)}>+15</Btn>
          <span className="pp-strip-at">{stamp(at)}</span>
          <Rail now={now} wave={wave} marks={marks} shade={shade} />
          <span className="pp-strip-at">{stamp(length)}</span>
          <Btn kind="quiet" title="How fast it plays" onClick={(e) => openMenu(e.currentTarget, [...RATES.map((r) => ({ label: r === 1 ? 'As it was said' : `${r} times as fast`, checked: r === rate, run: () => sound.setRate(r) })), { separator: true as const }, { label: 'Skip the quiet bits', checked: brisk, run: () => void sound.setBrisk(!brisk).catch(showError) }])}>{rate}×</Btn>
        </>
      )}
      <Tool icon="close" name="Put the recording away" onClick={() => sound.leave(rel)} />
    </div>
  );
}

/** A recording heard where it lies, in a list. It stops when it goes. */
export function Hear({ rel }: { rel: string }) {
  const wave = sound.useWave(rel);
  const heard = sound.useSound([rel]);
  const now = { rel, at: 0, playing: false, rate: 1, brisk: false, gone: false, ...heard, length: heard?.length || sound.lengthOf(rel) };
  useEffect(() => () => sound.leave(rel), [rel]);
  return (
    <div className="pp-hear" role="group" aria-label="The recording">
      {now.gone ? <Gone /> : <><PlayOrPause now={now} /><Rail now={now} wave={wave} />{now.length > 0 && <span className="pp-strip-at">{stamp(heard ? now.at : now.length)}</span>}</>}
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
  const me = usePerson() ?? undefined;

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
  const shade = useMemo(() => {
    const lines = meeting?.parts.find((p) => p.rel === now?.rel)?.shown ?? [];
    const order = meeting ? talkers(meeting.parts, me).map((s) => s.name.toLowerCase()) : [];
    if (order.length < 2) return undefined;
    return (at: number) => {
      const said = lines.findLast((l) => l.at <= at);
      const n = said ? order.indexOf((said.who ?? '').toLowerCase()) : -1;
      return n < 0 ? order.length : n + 1;
    };
  }, [meeting, now?.rel, me]);
  return now && <Strip now={now} marks={marks} shade={shade} />;
}
