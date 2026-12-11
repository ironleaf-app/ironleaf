// SPDX-License-Identifier: AGPL-3.0-or-later
// Rich Meeting Playback: decoded audio waveform coloured by speaker, decisions and bookmarks marked
// directly on the timeline, speed control, skip silence, live-following transcript with search,
// one-tap speaker naming, inline word correction, and one-click Copy clip.

import { useContext, createContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  correctTranscriptLine,
  exportTranscript,
  fillVoiceOwners,
  mergeVoiceInPart,
  readTranscript,
  relabelTranscriptSpeakers,
  type TranscriptFormat,
  type TranscriptPartRead,
} from '../../../shared/meeting-notes';
import { clockWords, downsample, toPcm16 } from '../../../shared/recorder';
import {
  carrySpeakerNames,
  clearSpeakerName,
  clipRange,
  marksFromLines,
  mergeVoiceNames,
  mergeVoiceWords,
  parseSpeakerDisplay,
  readSpeakerNames,
  setSpeakerName,
  shownLines,
  speakerNameRefused,
  speakerPartKey,
  speakersFallbackWords,
  speakersSettledWords,
  tryWriteSpeakerNames,
  turnsFromLines,
  type SpeakerNames as SpeakerNameMap,
} from '../../../shared/meeting-speakers';
import { extractBookmarks, extractDecisionMarkers, type TimelineMarker } from '../../../shared/meeting-result';
import { readMeeting } from '../../../shared/work-meetings';
import { displayTitle } from '../../../shared/markdown';
import { Icon } from '../components/Icon';
import { openMenu } from '../components/Menu';
import { isPrivatePath } from '../../../shared/private';
import { SpeakerNames, speakerAvatarText, speakerHue, useSpeakerSuggestions } from '../components/SpeakerNames';
import { errorMessage } from '../lib/errors';
import { fileUrl, resolveFile } from '../lib/resolve';
import * as A from '../state/actions';
import { docs } from '../state/docs';
import { usePerson } from '../state/person';
import { registerPlayer } from '../state/playback';
import { showError, toast, useApp } from '../state/store';

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const WAVE_BARS = 110;
const peaksCache = new Map<string, number[]>();

/** Decodes an audio file into normalised amplitude peaks (0..1), cached by relative path. */
async function loadWaveformPeaks(rel: string): Promise<number[]> {
  const hit = peaksCache.get(rel);
  if (hit) return hit;
  try {
    const res = await fetch(fileUrl(rel));
    if (!res.ok) return [];
    const bytes = await res.arrayBuffer();
    const Ctx: typeof AudioContext | undefined =
      typeof AudioContext !== 'undefined' ? AudioContext : (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return [];
    const ctx = new Ctx();
    try {
      const buf = await ctx.decodeAudioData(bytes);
      const ch = buf.getChannelData(0);
      const step = Math.max(1, Math.floor(ch.length / WAVE_BARS));
      const raw: number[] = [];
      let max = 0.001;
      for (let i = 0; i < WAVE_BARS; i++) {
        const start = i * step;
        const end = Math.min(ch.length, start + step);
        let sum = 0;
        for (let j = start; j < end; j += 4) sum += ch[j] * ch[j];
        const rms = Math.sqrt(sum / Math.max(1, (end - start) / 4));
        raw.push(rms);
        if (rms > max) max = rms;
      }
      const norm = raw.map((v) => Math.max(0.08, Math.min(1, v / max)));
      peaksCache.set(rel, norm);
      return norm;
    } finally {
      void ctx.close().catch(() => undefined);
    }
  } catch {
    return [];
  }
}

export function useNoteText(path: string): string {
  const [text, setText] = useState(() => docs.text(path) ?? '');
  useEffect(() => {
    let live = true;
    void docs.acquire(path).then((t) => live && setText(t), () => undefined);
    const off = docs.onText((p, t) => {
      if (p === path) setText(t);
    });
    return () => {
      live = false;
      off();
      docs.release(path);
    };
  }, [path]);
  return text;
}

export function useMeetingParts(path: string): TranscriptPartRead[] {
  const text = useNoteText(path);
  return useMemo(() => (text.includes('Transcript') ? readTranscript(text) : []), [text]);
}

export const TranscriptOpen = createContext(false);

export function MeetingPlayback({ path, parts, canEdit }: { path: string; parts: TranscriptPartRead[]; canEdit: boolean }) {
  const [which, setWhich] = useState(parts.length - 1);
  const part = parts[Math.min(which, parts.length - 1)];
  const text = useNoteText(path);
  useEffect(() => setWhich(parts.length - 1), [parts.length]);
  if (!part) return null;
  const index = Math.min(which, parts.length - 1);
  return (
    <section className="mp" aria-label="Meeting recording">
      {parts.length > 1 && (
        <div className="mp-parts" role="tablist" aria-label="Recordings of this meeting">
          {parts.map((p, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === which} className={i === which ? 'is-on' : ''} onClick={() => setWhich(i)}>
              {p.heading ?? `Part ${i + 1}`}
            </button>
          ))}
        </div>
      )}
      <Part key={`${which}:${part.recording ?? ''}`} path={path} text={text} part={part} index={index} canEdit={canEdit} />
    </section>
  );
}

function Part({ path, text, part, index, canEdit }: { path: string; text: string; part: TranscriptPartRead; index: number; canEdit: boolean }) {
  const files = useApp((s) => s.files);
  const props = useApp((s) => s.byPath.get(path)?.props);
  const rel = useMemo(() => (part.recording ? resolveFile(part.recording, path) : null), [part.recording, path, files]);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [skipSilence, setSkipSilence] = useState(false);
  const [failed, setFailed] = useState(false);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [editingSpeaker, setEditingSpeaker] = useState<string | null>(null);
  const [correction, setCorrection] = useState<{ line: number; part: TranscriptPartRead; words: string } | null>(null);
  const [correctionError, setCorrectionError] = useState('');
  const correctionButton = useRef<HTMLButtonElement | null>(null);
  const openFirst = useContext(TranscriptOpen);
  const [open, setOpen] = useState(openFirst);
  const list = useRef<HTMLOListElement>(null);
  const lines = part.lines;
  const key = speakerPartKey(index, part.heading);
  const savedNames: SpeakerNameMap = useMemo(() => readSpeakerNames(text, key), [text, key]);
  const [keptNames, setKeptNames] = useState<SpeakerNameMap | null>(null);
  const names: SpeakerNameMap = keptNames ?? savedNames;
  const marks = useMemo(() => marksFromLines(lines, 'mix'), [lines]);
  const me = usePerson();
  const shown = useMemo(() => shownLines(lines, names, me ?? undefined), [lines, names, me]);
  const [past, setPast] = useState<string[]>([]);
  const [said, setSaid] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const clipTimer = useRef(0);
  const [rerun, setRerun] = useState<'idle' | 'working' | 'error'>('idle');
  const [rerunSaid, setRerunSaid] = useState('');
  const rerunUndo = useRef<string | null>(null);
  const suggestions = useSpeakerSuggestions(path, text);
  useEffect(() => () => window.clearTimeout(clipTimer.current), []);

  useEffect(() => {
    if (!rel) return;
    let alive = true;
    void loadWaveformPeaks(rel).then((p) => alive && setPeaks(p));
    return () => {
      alive = false;
    };
  }, [rel]);

  const labelled = shown.some((l) => l.who);
  const total = length || (lines.length ? lines[lines.length - 1].at + 10 : 1);

  // Markers on the waveform: decisions (green) + bookmarks (amber).
  const timelineMarkers: TimelineMarker[] = useMemo(() => {
    const meeting = text ? readMeeting({ path, title: displayTitle(path, props), props: props ?? {}, content: text }) : null;
    const decs = meeting ? extractDecisionMarkers(meeting.decisions, lines) : [];
    const bmarks = extractBookmarks(text);
    return [...decs, ...bmarks].sort((a, b) => a.at - b.at);
  }, [text, path, props, lines]);

  // Speaker hue per waveform bar so the wave visibly shows who spoke when.
  const barHues = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < WAVE_BARS; i++) {
      const sec = (i / WAVE_BARS) * total;
      let who = '';
      let rawId: string | undefined;
      for (let j = shown.length - 1; j >= 0; j--) {
        if (shown[j].at <= sec + 0.5) {
          who = shown[j].who ?? '';
          rawId = lines[j]?.who ? (parseSpeakerDisplay(lines[j].who!) ?? undefined) : undefined;
          break;
        }
      }
      out.push(who ? speakerHue(who, rawId) : 150);
    }
    return out;
  }, [shown, lines, total]);

  // Skip silence: jump past silent runs (>1.2 s of low waveform energy) while playing.
  const handleTimeUpdate = (cur: number) => {
    setTime(cur);
    if (!skipSilence || !playing || !peaks.length || total <= 2) return;
    const a = audio.current;
    if (!a || a.paused) return;
    const barIdx = Math.floor((cur / total) * peaks.length);
    const barSec = total / peaks.length;
    if (barIdx >= 0 && barIdx < peaks.length - 2 && peaks[barIdx] <= 0.12) {
      let nextVoiced = barIdx + 1;
      while (nextVoiced < peaks.length && peaks[nextVoiced] <= 0.12) nextVoiced++;
      const silentDur = (nextVoiced - barIdx) * barSec;
      if (silentDur >= 1.2 && nextVoiced < peaks.length) {
        const jumpTo = Math.max(cur + 0.2, (nextVoiced / peaks.length) * total - 0.15);
        if (jumpTo > cur + 0.6 && jumpTo < total - 0.3) a.currentTime = jumpTo;
      }
    }
  };

  async function saveTranscript(format: TranscriptFormat) {
    try {
      const title = A.titleOf(path);
      const name = part.heading ? `${title} – ${part.heading}` : title;
      const file = await window.nv.exports.transcript(`${name} – Transcript`, format, exportTranscript(shown, format, length > 0 ? length : undefined));
      if (file) toast('Transcript exported', { label: 'Show in folder', run: () => void window.nv.exports.reveal(file).catch(showError) });
    } catch (error) {
      showError(error);
    }
  }

  function copyClip(at: number, who: string | undefined, words: string) {
    const clip = `${who ? `${who} ` : ''}(${clockWords(at * 1000)}): ${words}`;
    void navigator.clipboard?.writeText(clip).then(
      () => toast('Clip copied.'),
      () => toast('Couldn’t copy to clipboard.'),
    );
  }

  function closeCorrection() {
    setCorrection(null);
    setCorrectionError('');
    requestAnimationFrame(() => correctionButton.current?.focus());
  }

  function saveCorrection() {
    const current = docs.text(path);
    if (!canEdit || !correction || current === undefined) return;
    const next = correctTranscriptLine(current, index, correction.line, correction.part, correction.words);
    if ('error' in next) {
      setCorrectionError(next.error);
      return;
    }
    if (next.text !== current) {
      docs.update(path, next.text, 'transcript');
      setPast([]);
      rerunUndo.current = null;
    }
    closeCorrection();
  }

  const playFrom = (seconds: number) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = Math.max(0, Math.min(total, seconds));
    void a.play().catch(() => undefined);
  };

  useEffect(
    () =>
      rel
        ? registerPlayer(rel, (s) => {
            setOpen(true);
            playFrom(s);
          })
        : undefined,
    [rel, total],
  );

  const onMeta = () => {
    const a = audio.current;
    if (!a) return;
    if (Number.isFinite(a.duration)) return setLength(a.duration);
    const back = a.currentTime;
    const done = () => {
      if (Number.isFinite(a.duration)) {
        setLength(a.duration);
        a.currentTime = back;
        a.removeEventListener('durationchange', done);
      }
    };
    a.addEventListener('durationchange', done);
    a.currentTime = 1e9;
  };

  const now = shown.reduce((at, l, i) => (l.at <= time + 0.25 ? i : at), -1);
  const q = query.trim().toLowerCase();
  const rows = shown.map((l, i) => ({ l, i, rawWho: lines[i]?.who }));
  const listed = q ? rows.filter(({ l, i }) => i === correction?.line || l.text.toLowerCase().includes(q) || (l.who ?? '').toLowerCase().includes(q)) : rows;

  useEffect(() => {
    if (!playing || q || !open) return;
    const el = list.current?.querySelector<HTMLElement>(`[data-line="${now}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [now, playing, q, open]);

  const mark = (words: string) => {
    if (!q) return words;
    const out: (string | React.ReactElement)[] = [];
    let at = 0;
    const low = words.toLowerCase();
    for (let i = low.indexOf(q); i >= 0; i = low.indexOf(q, i + q.length)) {
      out.push(words.slice(at, i), <mark key={i}>{words.slice(i, i + q.length)}</mark>);
      at = i + q.length;
    }
    out.push(words.slice(at));
    return out;
  };

  const writeNames = (next: SpeakerNameMap, from?: string) => {
    const r = tryWriteSpeakerNames(from ?? docs.text(path) ?? text, key, next);
    docs.update(path, fillVoiceOwners(r.text), 'speakers');
    setKeptNames(r.saved ? null : next);
    return r;
  };

  const playClip = (id: string) => {
    const m = marks.find((x) => x.id === id);
    const a = audio.current;
    if (!m || !a) return;
    window.clearTimeout(clipTimer.current);
    if (playingId === id && !a.paused) {
      a.pause();
      setPlayingId(null);
      return;
    }
    const { at, len } = clipRange(m, total || 1e9);
    a.currentTime = at;
    void a.play().catch(() => undefined);
    setPlayingId(id);
    clipTimer.current = window.setTimeout(() => {
      audio.current?.pause();
      setPlayingId(null);
    }, len * 1000);
  };

  const remember = () => setPast((p) => [...p, docs.text(path) ?? text].slice(-20));

  const nameIt = (id: string, name: string): string => {
    const refused = speakerNameRefused(name);
    if (refused) return refused;
    const next = setSpeakerName(names, id, name);
    if (next === names) return '';
    remember();
    setSaid(writeNames(next).words);
    return '';
  };

  const clearIt = (id: string) => {
    const next = clearSpeakerName(names, id);
    if (next === names) return;
    remember();
    setSaid(writeNames(next).words);
  };

  const mergeIt = (from: string, to: string): string => {
    const cur = docs.text(path) ?? text;
    const moved = mergeVoiceInPart(cur, index, from, to);
    if (!moved.changed) return '';
    const next = mergeVoiceNames(names, from, to);
    remember();
    const r = writeNames(next, moved.text);
    const words = [mergeVoiceWords(from, to, next[to]), r.words].filter(Boolean).join(' ');
    setSaid(words);
    return words;
  };

  const undoIt = () => {
    const prev = past[past.length - 1];
    if (prev === undefined) return;
    setPast((p) => p.slice(0, -1));
    setKeptNames(null);
    docs.update(path, prev, 'speakers');
    setSaid('');
  };

  const rerunIt = async () => {
    if (!rel || rerun === 'working' || !canEdit) return;
    setRerun('working');
    setRerunSaid('');
    try {
      const res = await fetch(fileUrl(rel));
      if (!res.ok) throw new Error('The recording couldn’t be read.');
      const bytes = new Uint8Array(await res.arrayBuffer());
      const Ctx: typeof AudioContext | undefined =
        typeof AudioContext !== 'undefined' ? AudioContext : (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) throw new Error('The recording couldn’t be read on this PC.');
      const ctx = new Ctx();
      let data: Float32Array;
      let rate = 16000;
      try {
        const buf = await ctx.decodeAudioData(bytes.buffer as ArrayBuffer);
        rate = buf.sampleRate;
        data = buf.getChannelData(0);
      } finally {
        void ctx.close().catch(() => undefined);
      }
      const job = `rerun-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 40);
      await window.nv.speakers.rerunBegin(job);
      try {
        const step = 5 * 60 * rate;
        for (let at = 0; at < data.length; at += step) {
          const slice = downsample(data.subarray(at, Math.min(data.length, at + step)), rate, 16000);
          if (slice.length) await window.nv.speakers.rerunAppend(job, toPcm16(slice));
        }
        const r = await window.nv.speakers.rerunEnd(job);
        if ('error' in r) throw new Error(r.error);
        if (!r.turns.length) {
          setRerun('idle');
          setRerunSaid(speakersFallbackWords());
          return;
        }
        const cur = docs.text(path) ?? text;
        const live = turnsFromLines(readTranscript(cur)[index]?.lines ?? [], 'mix');
        const carried = carrySpeakerNames(live, r.turns, names);
        const relabelled = relabelTranscriptSpeakers(cur, index, r.turns);
        if (!relabelled.changed) {
          setRerun('idle');
          setRerunSaid('The voices came out the same as they are.');
          return;
        }
        rerunUndo.current = cur;
        const lost = carried.lost.length ? speakersSettledWords(carried.lost) : '';
        const r2 = writeNames(carried.names, relabelled.text);
        setRerun('idle');
        setRerunSaid([lost || 'The speakers are told apart. Tap any speaker to name them.', r2.words].filter(Boolean).join(' '));
      } catch (err) {
        await window.nv.speakers.rerunEnd(job).catch(() => undefined);
        throw err;
      }
    } catch (err) {
      setRerun('error');
      setRerunSaid(errorMessage(err));
    }
  };

  const rerunUndoIt = () => {
    if (rerunUndo.current === null) return;
    docs.update(path, rerunUndo.current, 'speakers');
    rerunUndo.current = null;
    setRerunSaid('');
  };

  const wavePeaks = peaks.length === WAVE_BARS ? peaks : Array.from({ length: WAVE_BARS }, (_, i) => 0.25 + 0.35 * Math.abs(Math.sin(i * 0.42 + 1)));
  const progressRatio = total > 0 ? Math.max(0, Math.min(1, time / total)) : 0;

  return (
    <div className="mp-part">
      {rel && !failed ? (
        <div
          className="mp-player-shell"
          onKeyDown={(e) => {
            if ((e.target as HTMLElement).tagName === 'SELECT') return;
            const a = audio.current;
            if (!a) return;
            if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') {
              e.preventDefault();
              if (a.paused) void a.play().catch(() => undefined);
              else a.pause();
            } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (e.target as HTMLElement).tagName !== 'INPUT') {
              e.preventDefault();
              playFrom(a.currentTime + (e.key === 'ArrowLeft' ? -5 : 5));
            }
          }}
        >
          <audio
            ref={audio}
            src={fileUrl(rel)}
            preload="metadata"
            onLoadedMetadata={onMeta}
            onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => {
              setPlaying(false);
              setPlayingId(null);
            }}
            onEnded={() => setPlaying(false)}
            onError={() => setFailed(true)}
          />
          <div className="mp-player">
            <button
              type="button"
              className="mp-play"
              aria-label={playing ? 'Pause' : 'Play'}
              title={playing ? 'Pause (Space)' : 'Play (Space)'}
              onClick={() => (playing ? audio.current?.pause() : void audio.current?.play().catch(() => undefined))}
            >
              <Icon name={playing ? 'pause' : 'play'} size={15} />
            </button>
            <button type="button" className="icon-button mp-skip" title="Back 15 seconds" aria-label="Back 15 seconds" onClick={() => playFrom(time - 15)}>
              <span aria-hidden="true">−15</span>
            </button>
            <button type="button" className="icon-button mp-skip" title="Forward 15 seconds" aria-label="Forward 15 seconds" onClick={() => playFrom(time + 15)}>
              <span aria-hidden="true">+15</span>
            </button>
            <span className="mp-time" aria-hidden="true">
              {clockWords(time * 1000)}
            </span>
            <div className="mp-wave-wrap">
              <div className="mp-wave-bars" aria-hidden="true">
                {wavePeaks.map((p, i) => {
                  const played = i / WAVE_BARS <= progressRatio;
                  return (
                    <span
                      key={i}
                      className={`mp-wave-bar${played ? ' is-played' : ''}`}
                      style={{ '--mp-h': String(p), '--spk-hue': String(barHues[i] ?? 150) } as React.CSSProperties}
                    />
                  );
                })}
              </div>
              <input
                className="mp-seek is-overlay"
                type="range"
                min={0}
                max={Math.max(1, total)}
                step={0.1}
                value={Math.min(time, total)}
                aria-label="Position in the recording"
                aria-valuetext={`${clockWords(time * 1000)} of ${clockWords(total * 1000)}`}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (audio.current) audio.current.currentTime = v;
                  setTime(v);
                }}
              />
              {timelineMarkers.map((m, i) => {
                const pct = Math.max(1, Math.min(99, (m.at / Math.max(1, total)) * 100));
                return (
                  <button
                    key={`${m.kind}-${m.at}-${i}`}
                    type="button"
                    className={`mp-marker is-${m.kind}`}
                    style={{ left: `${pct}%` }}
                    title={`${m.kind === 'decision' ? 'Decision' : 'Bookmark'} at ${clockWords(m.at * 1000)}: ${m.label}`}
                    aria-label={`Play ${m.kind} at ${clockWords(m.at * 1000)}`}
                    onClick={() => playFrom(m.at)}
                  />
                );
              })}
            </div>
            <span className="mp-time is-total" aria-hidden="true">
              {clockWords(total * 1000)}
            </span>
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
            <button
              type="button"
              className={`button small mp-silence${skipSilence ? ' is-on' : ''}`}
              aria-pressed={skipSilence}
              title="Automatically jump over silent pauses while playing"
              onClick={() => setSkipSilence((s) => !s)}
            >
              Skip silence
            </button>
            <button type="button" className="icon-button" title="Open the recording in its own tab" aria-label="Open the recording" onClick={() => A.openPath(rel, { where: 'tab' })}>
              <Icon name="external" size={14} />
            </button>
          </div>
        </div>
      ) : (
        <p className="mp-gone">
          <Icon name="audio" size={14} />
          {part.recording && rel && failed
            ? 'The recording couldn’t be played on this PC.'
            : part.recording
              ? 'The recording isn’t among your notes any more; the transcript is below.'
              : 'The recording wasn’t kept; the transcript is below.'}
        </p>
      )}

      <SpeakerNames
        marks={marks}
        names={names}
        suggestions={suggestions}
        canEdit={canEdit}
        playingId={playingId}
        onPlay={playClip}
        editingId={editingSpeaker}
        onEditingChange={setEditingSpeaker}
        onName={nameIt}
        onClear={clearIt}
        onMerge={canEdit ? mergeIt : null}
        undoable={past.length > 0}
        onUndo={undoIt}
        notice={undefined}
        said={said}
      />

      {lines.length > 0 && (
        <div className={`mp-transcript${open ? ' is-open' : ''}`}>
          <div className="mp-thead">
            <button type="button" className="mp-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              <Icon name="chevron" size={12} className="mp-chev" />
              Transcript
              <span className="mp-count">
                {shown.length} {shown.length === 1 ? 'line' : 'lines'}
                {part.length ? ` · ${part.length}` : ''}
              </span>
            </button>
            {canEdit && rel && !failed && (
              <span className="mp-rerun-inline">
                {rerun === 'working' ? (
                  <span className="mp-words" role="status">
                    Telling speakers apart…
                  </span>
                ) : (
                  <>
                    <button type="button" className="button small" onClick={() => void rerunIt()}>
                      {marks.length ? 'Re-detect speakers' : 'Detect speakers'}
                    </button>
                    {rerunUndo.current !== null && (
                      <button type="button" className="button small quiet" onClick={rerunUndoIt} title="Undo speaker detection">
                        <Icon name="undo" size={12} /> Undo
                      </button>
                    )}
                  </>
                )}
              </span>
            )}
            {open && !isPrivatePath(path) && (
              <button
                type="button"
                className="button small quiet"
                aria-haspopup="menu"
                onClick={(event) =>
                  openMenu(event.currentTarget, [
                    { label: 'Timestamped text (.txt)', icon: 'notes', run: () => void saveTranscript('txt') },
                    { label: 'Draft captions (.vtt)', icon: 'download', run: () => void saveTranscript('vtt') },
                  ])
                }
              >
                Export
              </button>
            )}
            {open && (
              <label className="mp-search">
                <Icon name="search" size={13} />
                <input type="search" placeholder="Search the transcript" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the transcript" />
                {q && <span className="mp-hits">{listed.length ? `${listed.length} found` : 'Not found'}</span>}
              </label>
            )}
          </div>
          {rerunSaid && (
            <p className="mp-rerun-note" role="status">
              {rerunSaid}
            </p>
          )}
          {open && (
            <ol className="mp-lines" ref={list}>
              {listed.map(({ l, i, rawWho }) => {
                const rawId = rawWho ? parseSpeakerDisplay(rawWho) : null;
                const hue = l.who ? speakerHue(l.who, rawId ?? undefined) : 150;
                return (
                  <li key={i} data-line={i} className={i === now && (playing || time > 0) ? 'is-now' : ''}>
                    <div className="mp-line-row">
                      <button
                        type="button"
                        className={`mp-line${labelled ? ' has-speaker' : ''}`}
                        disabled={!rel || failed}
                        onClick={() => playFrom(l.at)}
                        title={rel && !failed ? `Play from ${clockWords(l.at * 1000)}` : undefined}
                      >
                        <span className="mp-at">{clockWords(l.at * 1000)}</span>
                        {l.who ? (
                          <span className="mp-who-chip" style={{ '--spk-hue': String(hue) } as React.CSSProperties}>
                            <span className="mp-who-ava" aria-hidden="true">{speakerAvatarText(l.who)}</span>
                            <span className="mp-who-text">{l.who}</span>
                          </span>
                        ) : labelled ? (
                          <span className="mp-who is-none" aria-hidden="true" />
                        ) : null}
                        <span className="mp-words">{mark(l.text)}</span>
                      </button>
                      <span className="mp-line-tools">
                        {canEdit && rawId && (
                          <button
                            type="button"
                            className="icon-button mp-tool-btn"
                            title={`Rename ${l.who || 'speaker'}`}
                            aria-label={`Rename ${l.who || 'speaker'}`}
                            onClick={() => setEditingSpeaker(rawId)}
                          >
                            <Icon name="people" size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-button mp-tool-btn"
                          title="Copy this clip"
                          aria-label={`Copy clip at ${clockWords(l.at * 1000)}`}
                          onClick={() => copyClip(l.at, l.who, l.text)}
                        >
                          <Icon name="copy" size={13} />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            className="icon-button mp-tool-btn mp-correct"
                            aria-label={`Correct transcript at ${clockWords(l.at * 1000)}`}
                            aria-expanded={correction?.line === i}
                            disabled={correction !== null}
                            title="Correct words"
                            onClick={(event) => {
                              correctionButton.current = event.currentTarget;
                              setCorrection({ line: i, part, words: l.text });
                              setCorrectionError('');
                            }}
                          >
                            <Icon name="pencil" size={13} />
                          </button>
                        )}
                      </span>
                    </div>
                    {canEdit && correction?.line === i && (
                      <form
                        className="mp-correction"
                        onSubmit={(event) => {
                          event.preventDefault();
                          saveCorrection();
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.stopPropagation();
                            closeCorrection();
                          }
                        }}
                      >
                        <label>
                          <span>Correct the words at {clockWords(l.at * 1000)}</span>
                          <textarea
                            autoFocus
                            rows={3}
                            value={correction.words}
                            onChange={(event) => {
                              setCorrection({ ...correction, words: event.target.value });
                              setCorrectionError('');
                            }}
                          />
                        </label>
                        {correctionError && <p role="alert">{correctionError}</p>}
                        <div className="mp-correction-actions">
                          <button type="button" className="button small quiet" onClick={closeCorrection}>
                            Cancel
                          </button>
                          <button type="submit" className="button small primary">
                            Save correction
                          </button>
                        </div>
                      </form>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
