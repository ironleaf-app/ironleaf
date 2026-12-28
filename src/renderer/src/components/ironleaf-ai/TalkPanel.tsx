// SPDX-License-Identifier: AGPL-3.0-or-later
// A conversation out loud with the built-in AI. The microphone opens only when the person starts, and a session is paid
// for by the minute, so whatever ends the talk closes both.
import { useEffect, useRef, useState } from 'react';
import { clockWords, liveEndedWords, liveEndingWords, LIVE_IN_RATE, LIVE_OUT_RATE, LIVE_SILENCE_MS, aiErrorWords } from '../../../../shared/ironleaf-ai';
import { pcm16Of } from '../../../../shared/dictate';
import { talkWords, type NotebookTalk } from '../../../../shared/notebook';
import { downsample, micWords, wavOfPcm } from '../../../../shared/recorder';
import { errorMessage } from '../../lib/errors';
import { topUp, useIronleafAi } from '../../lib/ironleafAi';
import tapUrl from '../../lib/tap-worklet.js?url&no-inline';
import { speechOf } from '../../state/phone-recordings';
import { prefs } from '../../state/store';
import { Btn, PickOne, Tool } from '../../desk/kit/parts';
import { SlimMeter } from './AiMeter';

interface TalkPanelProps {
  onClose(): void;
  /** The research notebook it is about, and the line its recording was stopped at. */
  sourceContext?: { folder: string; activeTurn: { voice: string } | null };
  /** One question said out loud, to be answered in writing. */
  onAskFallback?: (question: string) => void;
}

type Phase = 'idle' | 'connecting' | 'listening' | 'speaking' | 'ended';
type Mode = 'hands-free' | 'push';

/** The level a voice starts at (dictation's own). */
const VOICE_LEVEL = 0.008;
/** The panel says the quiet end is coming this long before it. */
const WARN_BEFORE_MS = 10_000;

interface Live {
  id: string;
  stream: MediaStream;
  ctx: AudioContext;
  node: AudioWorkletNode;
  nextAt: number;
  off: () => void;
}

export function TalkPanel({ onClose, sourceContext, onAskFallback }: TalkPanelProps) {
  const view = useIronleafAi();
  const [phase, setPhase] = useState<Phase>('idle');
  const [mode, setMode] = useState<Mode>('hands-free');
  const [held, setHeld] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ words: string; next: string | null } | null>(null);
  const [seen, setSeen] = useState<Pick<NotebookTalk, 'words' | 'left'> | null>(null);
  const [level, setLevel] = useState(0);
  const [voiceAskBusy, setVoiceAskBusy] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const panel = useRef<HTMLElement>(null);
  const live = useRef<Live | null>(null);
  const voiceRecRef = useRef<{ recorder: MediaRecorder; stream: MediaStream; chunks: Blob[] } | null>(null);
  /** Goes up whenever the talk is ended, so one still being connected knows not to begin. */
  const ends = useRef(0);
  const began = useRef(0);
  const lastVoice = useRef(0);
  const lastHeard = useRef(0);
  const modeRef = useRef(mode);
  const heldRef = useRef(held);
  const serverWarned = useRef(false);
  modeRef.current = mode;
  heldRef.current = held;
  const longest = (view?.usage?.limits.liveMinutes ?? 0) * 60;

  const stopVoiceAsk = () => {
    const rec = voiceRecRef.current;
    voiceRecRef.current = null;
    if (rec) {
      try {
        if (rec.recorder.state !== 'inactive') rec.recorder.stop();
      } catch {
        // Ignore stop errors on already-ended recorders.
      }
      rec.stream.getTracks().forEach((t) => t.stop());
    }
    setVoiceAskBusy('idle');
  };

  const stop = (words?: string | null) => {
    stopVoiceAsk();
    ends.current++;
    const l = live.current;
    live.current = null;
    if (l) {
      void window.nv.ironleafAi.liveEnd(l.id).catch(() => undefined);
      l.off();
      l.node.port.onmessage = null;
      l.stream.getTracks().forEach((t) => t.stop());
      void l.ctx.close().catch(() => undefined);
    }
    setPhase('ended');
    setHeld(false);
    setSeen(null);
    if (words !== undefined) setNotice(words);
  };

  // Every second: the clock, and the quiet end (said ten seconds before, if the cloud hasn't said it already).
  useEffect(() => {
    if (phase !== 'listening' && phase !== 'speaking') return;
    const t = setInterval(() => {
      const now = Date.now();
      setElapsed((now - began.current) / 1000);
      if (now - lastHeard.current < 400) setPhase('speaking');
      else setPhase((p) => (p === 'speaking' ? 'listening' : p));
      const quiet = now - Math.max(lastVoice.current, lastHeard.current);
      if (!serverWarned.current && quiet >= LIVE_SILENCE_MS - WARN_BEFORE_MS) setNotice(liveEndingWords({ reason: 'silence', inSeconds: Math.max(1, Math.round((LIVE_SILENCE_MS - quiet) / 1000)) }));
      else if (!serverWarned.current && quiet < LIVE_SILENCE_MS - WARN_BEFORE_MS) setNotice((n) => (n && n.startsWith('No one’s spoken') ? null : n));
      if (quiet >= LIVE_SILENCE_MS) stop(liveEndedWords('silence'));
    }, 500);
    return () => clearInterval(t);
  }, [phase === 'listening' || phase === 'speaking']);

  useEffect(() => () => stop(), []);

  // Starting and ending take away the button that was pressed: Space and Escape still belong to the talk.
  useEffect(() => {
    if (document.activeElement === document.body) panel.current?.focus({ preventScroll: true });
  }, [phase]);

  const play = (l: Live, bytes: Uint8Array) => {
    const n = Math.floor(bytes.byteLength / 2);
    if (!n) return;
    const data = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
    const buf = l.ctx.createBuffer(1, n, LIVE_OUT_RATE);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = data.getInt16(i * 2, true) / 32768;
    const src = l.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(l.ctx.destination);
    const at = Math.max(l.ctx.currentTime + 0.02, l.nextAt);
    src.start(at);
    l.nextAt = at + buf.duration;
    lastHeard.current = Date.now() + buf.duration * 1000;
  };

  /** The ticked sources handed to a talk that is ready. What it may see is decided there, and said in the words that come back. */
  const handSources = async (folder: string, id: string) => {
    const told = await window.nv.notebook.talk(folder, id).catch(() => ({ words: talkWords(0, 0, false), left: undefined }));
    if (live.current?.id === id) setSeen(told);
  };

  const start = async () => {
    setProblem(null);
    setNotice(null);
    serverWarned.current = false;
    setPhase('connecting');
    const mine = ends.current;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    const letGo = () => {
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => undefined);
    };
    const fail = (words: string, next: string | null) => {
      letGo();
      if (ends.current !== mine) return;
      setPhase('idle');
      setProblem({ words, next });
    };
    try {
      await window.nv.dictation.prepare().catch(() => undefined);
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This window cannot use a microphone.');
      const id = prefs().meetingMic || '';
      const plain: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
      stream = await navigator.mediaDevices.getUserMedia({ audio: id ? { ...plain, deviceId: { ideal: id } } : plain, video: false });
    } catch (err) {
      return fail(micWords(err instanceof DOMException ? err.name : ''), null);
    }
    // The sound first: a session can say it is ready the moment it opens, and it has to be heard saying so.
    let node: AudioWorkletNode;
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
      await ctx.audioWorklet.addModule(tapUrl);
      node = new AudioWorkletNode(ctx, 'nv-tap', { numberOfInputs: 2, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
      ctx.createMediaStreamSource(stream).connect(node, 0, 0);
      const hush = ctx.createGain();
      hush.gain.value = 0;
      node.connect(hush).connect(ctx.destination);
    } catch (err) {
      return fail(errorMessage(err), null);
    }
    if (ends.current !== mine) return letGo();
    const opened = await window.nv.ironleafAi.liveStart().catch(() => ({ error: aiErrorWords({ code: 'offline' }).words, next: 'retry' }));
    if ('error' in opened) return fail(opened.error, opened.next);
    if (ends.current !== mine) {
      void window.nv.ironleafAi.liveEnd(opened.id).catch(() => undefined);
      return letGo();
    }
    const off = window.nv.on.ironleafAiLive((e) => {
      const l = live.current;
      if (!l || e.id !== l.id) return;
      if (e.type === 'audio' && e.audio instanceof Uint8Array) play(l, e.audio);
      else if (e.type === 'open') {
        setPhase('listening');
        if (sourceContext) void handSources(sourceContext.folder, l.id);
      } else if (e.kind === 'message' && e.type === 'ending') {
        serverWarned.current = true;
        setNotice(liveEndingWords({ reason: String(e.reason ?? 'silence'), inSeconds: Number(e.inSeconds) || 10 }));
      } else if (e.kind === 'message' && e.type === 'ended') stop(liveEndedWords(String(e.reason ?? '')));
      else if (e.type === 'closed') {
        if (live.current?.id === l.id) stop(typeof e.words === 'string' ? null : liveEndedWords(''));
        if (typeof e.words === 'string') setProblem({ words: e.words, next: /top-up/i.test(e.words) ? 'topup' : null });
      }
    });
    const l: Live = { id: opened.id, stream, ctx, node, nextAt: 0, off };
    live.current = l;
    began.current = Date.now();
    lastVoice.current = Date.now();
    setElapsed(0);
    const rate = ctx.sampleRate;
    node.port.onmessage = (ev: MessageEvent<{ mic: Float32Array }>) => {
      if (live.current !== l) return;
      const mic = ev.data.mic;
      let sum = 0;
      for (let i = 0; i < mic.length; i++) sum += mic[i]! * mic[i]!;
      const rms = Math.sqrt(sum / Math.max(1, mic.length));
      setLevel(Math.min(1, rms * 12));
      const sending = modeRef.current === 'hands-free' || heldRef.current;
      if (rms >= VOICE_LEVEL && sending) lastVoice.current = Date.now();
      if (sending) window.nv.ironleafAi.liveAudio(l.id, pcm16Of(downsample(mic, rate, LIVE_IN_RATE)));
    };
  };

  const toggleSpeakQuestion = async () => {
    if (!onAskFallback) return;
    if (voiceAskBusy === 'recording' && voiceRecRef.current) {
      const { recorder, stream, chunks } = voiceRecRef.current;
      voiceRecRef.current = null;
      setVoiceAskBusy('transcribing');
      const mime = recorder.mimeType || 'audio/webm';
      await new Promise<void>((resolve) => {
        recorder.addEventListener('stop', () => resolve(), { once: true });
        try {
          recorder.stop();
        } catch {
          resolve();
        }
      });
      stream.getTracks().forEach((t) => t.stop());
      try {
        const blob = new Blob(chunks, { type: mime });
        // This PC's own model takes plain sound; a service takes the smaller file as it was recorded.
        const here = (await window.nv.dictation.status()).route === 'local';
        const heard = here ? await window.nv.dictation.hear(wavOfPcm((await speechOf(await blob.arrayBuffer())).pcm), 'audio/wav') : await window.nv.dictation.hear(new Uint8Array(await blob.arrayBuffer()), mime);
        if ('text' in heard && heard.text.trim()) {
          setNotice(`Asked: “${heard.text.trim()}”`);
          onAskFallback(heard.text.trim());
        } else {
          setProblem({ words: 'error' in heard ? heard.error : 'No speech was recognised. Try again.', next: null });
        }
      } catch (err) {
        setProblem({ words: errorMessage(err) || 'Could not transcribe your question.', next: null });
      } finally {
        setVoiceAskBusy('idle');
      }
      return;
    }

    setProblem(null);
    setNotice(null);
    try {
      await window.nv.dictation.prepare().catch(() => undefined);
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('This window cannot record from a microphone.');
      }
      const id = prefs().meetingMic || '';
      const plain: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: id ? { ...plain, deviceId: { ideal: id } } : plain, video: false });
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.start();
      voiceRecRef.current = { recorder, stream, chunks };
      setVoiceAskBusy('recording');
      setNotice('Listening to your question: press again to ask your sources.');
    } catch (err) {
      setVoiceAskBusy('idle');
      setProblem({ words: micWords(err instanceof DOMException ? err.name : ''), next: null });
    }
  };

  const hold = (on: boolean) => {
    if (mode !== 'push' || !live.current || on === heldRef.current) return;
    setHeld(on);
    heldRef.current = on;
    if (on) lastVoice.current = Date.now();
    void window.nv.ironleafAi.liveTurn(live.current.id, on ? 'start' : 'end').catch(() => undefined);
  };

  const active = phase === 'listening' || phase === 'speaking' || phase === 'connecting';
  const status =
    phase === 'connecting'
      ? 'Connecting'
      : phase === 'speaking'
        ? 'Ironleaf is speaking.'
        : phase === 'listening'
          ? mode === 'push'
            ? held
              ? 'Listening while you hold.'
              : 'Hold the button, or Space, to talk.'
            : 'Listening. Just talk.'
          : phase === 'ended'
            ? (notice ?? liveEndedWords(''))
            : 'Say it out loud and hear the answer. Nothing is heard until you start.';
  return (
    <section
      ref={panel}
      className="a-aloud"
      aria-label="Talk out loud"
      data-phase={phase}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === ' ' && mode === 'push' && active && !e.repeat) {
          e.preventDefault();
          hold(true);
        }
        if (e.key === 'Escape') {
          stop();
          onClose();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' && mode === 'push') {
          e.preventDefault();
          hold(false);
        }
      }}
    >
      <header>
        <h2>{sourceContext ? 'Talk it over' : 'Talk it through'}</h2>
        {active && phase !== 'connecting' && (
          <span className="d-count" aria-label="How long so far">
            {clockWords(elapsed)}
            {longest ? ` of ${clockWords(longest)}` : null}
          </span>
        )}
        <Tool
          icon="close"
          name="Close"
          onClick={() => {
            stop();
            onClose();
          }}
        />
      </header>
      {seen && (
        <div role="status">
          <p className="d-said">{seen.words}</p>
          {seen.left && <p className="a-left">{seen.left.words}</p>}
        </div>
      )}
      <SlimMeter view={view} />
      <Trace level={level} on={active} />
      <p className="d-lede" role="status" aria-live="polite">{status}</p>
      {notice && phase !== 'ended' && <p className="d-said" role="status">{notice}</p>}
      {problem && (
        <p className="d-late" role="alert">
          {problem.words} {problem.next === 'topup' && <button type="button" className="d-link" onClick={() => void topUp()}>Top up</button>}
        </p>
      )}
      <div className="a-aloud-acts">
        {!active && <Btn kind="main" onClick={() => void start()}>{phase === 'ended' ? 'Talk again' : 'Start talking'}</Btn>}
        {active && mode === 'push' && (
          <Btn kind="main" data-hold data-held={held || undefined} aria-pressed={held} disabled={phase === 'connecting'} onPointerDown={() => hold(true)} onPointerUp={() => hold(false)} onPointerLeave={() => hold(false)}>
            Hold to talk
          </Btn>
        )}
        {active && <Btn onClick={() => stop(null)}>End it</Btn>}
        {onAskFallback && !active && (
          <Btn disabled={voiceAskBusy === 'transcribing'} title="Say one question, answered in writing" onClick={() => void toggleSpeakQuestion()}>
            {voiceAskBusy === 'recording' ? 'Send the question' : voiceAskBusy === 'transcribing' ? 'Writing it down' : 'Say one question'}
          </Btn>
        )}
        <PickOne name="How to talk" value={mode} onChange={setMode} of={[{ id: 'hands-free', label: 'Hands-free' }, { id: 'push', label: 'Push to talk' }]} />
      </div>
      {/* The talk itself isn't told where the recording was stopped; a question asked in writing is. */}
      {onAskFallback && !active && sourceContext?.activeTurn && <p className="d-said">One question picks up from what {sourceContext.activeTurn.voice} just said.</p>}
      <p className="d-said">About 15 credits a minute. It ends by itself after two minutes of quiet.</p>
    </section>
  );
}

const POINTS = 96;
/** The microphone's level as a pen would trace it, newest at the right. */
function Trace({ level, on }: { level: number; on: boolean }) {
  const past = useRef<number[]>(Array(POINTS).fill(0));
  useEffect(() => {
    past.current = [...past.current.slice(1), on ? level : 0];
  }, [level, on]);
  const d = past.current.map((v, i) => `${i ? 'L' : 'M'}${((i / (POINTS - 1)) * 600).toFixed(1)} ${(36 + (i % 2 ? 1 : -1) * Math.min(33, v * 46)).toFixed(1)}`).join('');
  return <svg className="a-trace" viewBox="0 0 600 72" preserveAspectRatio="none" aria-hidden="true"><path d={d} /></svg>;
}
