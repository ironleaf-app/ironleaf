// While a meeting is recorded: the time, a level that moves, the words as they come, a place to type, and what was
// heard in them, in pencil.

import { useEffect, useMemo, useRef, useState } from 'react';
import { stabilizeTranscriptLines } from '../../../../../shared/live-copilot';
import { parseSpeakerDisplay, shownWho, speakerNum } from '../../../../../shared/meeting-speakers';
import { clockWords, isBusy, mergeTranscript } from '../../../../../shared/recorder';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { usePerson } from '../../../state/person';
import { addTimedNote, bookmarkMoment, clearJobSpeakerName, levelsNow, liveClip, mergeJobVoices, pauseRecording, resumeRecording, setJobSpeakerName, stopRecording, switchMic, undoJobSpeakers, useElapsed, useMics, useRecorder, waveHistoryNow, type JobView } from '../../../state/recorder';
import { prefs, showError, toast } from '../../../state/store';
import { Btn } from '../../kit/parts';
import { AgainstHeard } from '../../../parts/meets/GoesAgainst';
import { Heard } from './Heard';
import { NameSlip, voiceMenu, type Voices } from './voices';

const BARS = 48;
const toastIf = (words: string) => void (words && toast(words));
const loud = (level: number) => (level <= 0 ? 0 : Math.min(1, Math.max(0, (20 * Math.log10(level) + 52) / 44)));

/** The last half minute's sound, the newest at the end. */
const recorded = (): number[] => {
  const { mic, pc } = levelsNow();
  return [...waveHistoryNow().slice(1 - BARS).map((w) => w.level), loud(Math.max(mic, pc ?? 0))];
};
export function Level({ paused, read = recorded }: { paused: boolean; read?(): readonly number[] }) {
  const bars = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (paused) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    const draw = () => {
      const heard = read();
      const all = [...bars.current!.children] as HTMLElement[];
      all.forEach((el, i) => {
        el.style.transform = `scaleY(${Math.max(0.06, Math.min(1, (still ? heard.at(-1) : heard[heard.length - all.length + i]) ?? 0))})`;
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [paused, read]);
  return (
    <span ref={bars} className="pp-level" data-paused={paused || undefined} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => <i key={i} />)}
    </span>
  );
}

/** The microphones to choose from, the one in use marked. */
export const micItems = (mics: { id: string; label: string }[], pick: (id: string) => void): MenuItem[] =>
  [{ id: '', label: 'Whichever this PC is using' }, ...mics].map((m) => ({ label: m.label, checked: (prefs().meetingMic ?? '') === m.id, run: () => pick(m.id) }));

/** What is wrong with the sound, in words, with another microphone at hand. */
export function SoundTrouble() {
  const { live } = useRecorder();
  const mics = useMics();
  if (!live.warning && !live.notice) return null;
  return (
    <p className={live.warning ? 'd-late' : undefined} role={live.warning ? 'alert' : 'status'}>
      {live.warning === 'mic-gone' ? 'Your microphone was unplugged. What was said so far is safe. ' : live.warning ? 'Your microphone isn’t picking anything up. Check it isn’t muted. ' : live.notice}
      {live.warning && <button type="button" className="d-link" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, micItems(mics, (id) => void switchMic(id).catch(showError)))}>Use another microphone</button>}
    </p>
  );
}

/** What has been said so far, voices by the names given them. */
export function useSaid(job: JobView | null): { at: number; text: string; who?: string; voice: string | null }[] {
  const me = usePerson() ?? undefined;
  const { pieces, speakerView } = job ?? {};
  return useMemo(
    () => stabilizeTranscriptLines(mergeTranscript(pieces ?? []).map((l) => ({ at: l.at, text: l.text, who: shownWho(l.who, speakerView?.names ?? {}, me), voice: l.who ? parseSpeakerDisplay(l.who) : null }))) as ReturnType<typeof useSaid>,
    [pieces, speakerView, me],
  );
}

/** `call`: it is held on a call, so a PC with nothing to play is worth a word. */
export function Live({ path, job, known, call }: { path: string; job: JobView | null; known: string[]; call: boolean }) {
  const { live } = useRecorder();
  const at = useElapsed(live);
  const said = useSaid(job);
  const [typing, setTyping] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const reading = useRef(false);
  const paused = live.phase === 'paused';
  const starting = live.phase === 'starting';
  const stopping = isBusy(live) && live.phase !== 'recording' && !paused && !starting;

  useEffect(() => {
    if (box.current && !reading.current) box.current.scrollTop = box.current.scrollHeight;
  }, [said]);
  // B marks the moment, and Alt+B does while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'b' || e.ctrlKey || e.metaKey) return;
      const inWords = !!(e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]');
      if (inWords !== e.altKey) return;
      e.preventDefault();
      void bookmarkMoment();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const hear = (voice: number) => {
    const clip = job && liveClip(job.id, voice);
    if (!clip) return toast('There isn’t enough of that voice to hear yet.');
    const url = URL.createObjectURL(new Blob([clip.slice().buffer as ArrayBuffer], { type: 'audio/wav' }));
    const audio = new Audio(url);
    audio.onended = () => URL.revokeObjectURL(url);
    void audio.play().catch(showError);
  };
  const names = job?.speakerView?.names ?? {};
  const voices: Voices | null = job && {
    names,
    known,
    all: (job.speakerView?.marks ?? []).map((m) => m.id),
    hear: (voice) => hear(speakerNum(voice)! - 1),
    call: (voice, who) => toastIf(setJobSpeakerName(job.id, voice, who)),
    ask: setAsking,
    forget: (voice) => clearJobSpeakerName(job.id, voice),
    same: (voice, as) => toast(mergeJobVoices(job.id, voice, as), { label: 'Undo', run: () => void undoJobSpeakers(job.id) }),
  };

  return (
    <section className="pp-live" aria-label="Recording">
      <div className="pp-live-top">
        <b className="pp-clock">{clockWords(at)}</b>
        <Level paused={paused} />
        <Btn kind="quiet" disabled={starting || stopping} onClick={paused ? resumeRecording : pauseRecording}>{paused ? 'Go on' : 'Pause'}</Btn>
        <Btn kind="danger-main" disabled={starting || stopping} onClick={() => void stopRecording().catch(showError)}>Stop</Btn>
      </div>
      <SoundTrouble />
      {call && !live.warning && !live.notice && levelsNow().pcSilent && <p role="status">Nothing has come through from the call yet. Check that it plays through the speaker Windows is using.</p>}
      <div ref={box} className="pp-said" tabIndex={0} role="log" aria-label="What is being said" onScroll={(e) => (reading.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight > 30)}>
        {said.length ? (
          said.map((l, i) => (
            <p key={`${l.at}:${i}`}>
              {l.who && l.who !== said[i - 1]?.who && (l.voice ? <button type="button" title="Say who this is" onClick={(e) => voices && openMenu(e.currentTarget, voiceMenu(l.voice!, voices))}>{l.who}</button> : <b>{l.who}</b>)}
              {l.text}
            </p>
          ))
        ) : (
          <p>{starting ? 'Starting.' : paused ? 'Paused. Nothing is being recorded.' : live.canTranscribe ? 'Listening. Let people know you’re recording.' : 'Recording. Nothing is set up to write it down, so only the sound is kept.'}</p>
        )}
      </div>
      {live.canTranscribe && <AgainstHeard path={path} said={said} />}
      <input
        className="d-box"
        value={typing}
        placeholder="Type a note and it is kept with the time"
        aria-label="Type a note"
        onChange={(e) => setTyping(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing || !typing.trim()) return;
          const words = typing;
          setTyping('');
          void addTimedNote(path, words, Math.floor(at / 1000)).then((ok) => !ok && (setTyping(words), toast('That note couldn’t be kept. Try again.')));
        }}
      />
      {live.canTranscribe && <Heard path={path} said={said} known={known} />}
      {asking && voices && <NameSlip voice={asking} was={names[asking]} known={known} onName={(who) => voices.call(asking, who)} onClose={() => setAsking(null)} />}
    </section>
  );
}
