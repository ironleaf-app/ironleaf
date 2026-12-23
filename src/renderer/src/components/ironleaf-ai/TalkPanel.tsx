// SPDX-License-Identifier: AGPL-3.0-or-later
// Talk with Ironleaf (the AI plans' live voice, 10 Dec 2026): a conversation out loud, in the assistant panel. The
// microphone opens only when the person starts (the same permission rule dictation uses), and goes through the main
// side to the cloud's live session; Ironleaf's voice comes back and plays here. Hands-free listens all the time; push
// to talk sends only while the button (or Space) is held. The session's length shows against the plan's longest, and
// two minutes of quiet ends it, said first. The microphone's tap is the meeting recorder's own (lib/tap-worklet.js).
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { clockWords, liveEndedWords, liveEndingWords, LIVE_IN_RATE, LIVE_OUT_RATE, LIVE_SILENCE_MS, aiErrorWords } from '../../../../shared/ironleaf-ai';
import { pcm16Of } from '../../../../shared/dictate';
import { downsample, micWords } from '../../../../shared/recorder';
import { errorMessage } from '../../lib/errors';
import { topUp, useIronleafAi } from '../../lib/ironleafAi';
import tapUrl from '../../lib/tap-worklet.js?url&no-inline';
import { prefs } from '../../state/store';
import { Icon } from '../Icon';
import { SlimMeter } from './AiMeter';

export interface TalkSourceContext {
  notebookName: string;
  folder: string;
  sources: { path: string; title: string; kind: string }[];
  activeTurn?: { voice: string; text: string } | null;
}

export interface TalkPanelProps {
  onClose(): void;
  title?: string;
  sourceContext?: TalkSourceContext | null;
  autoStart?: boolean;
  /** Optional fallback submitting a spoken question straight into the Research Notebook Q&A thread. */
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

export function TalkPanel({ onClose, title, sourceContext, autoStart, onAskFallback }: TalkPanelProps) {
  const view = useIronleafAi();
  const [phase, setPhase] = useState<Phase>('idle');
  const [mode, setMode] = useState<Mode>('hands-free');
  const [held, setHeld] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ words: string; next: string | null } | null>(null);
  const [level, setLevel] = useState(0);
  const [voiceAskBusy, setVoiceAskBusy] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const live = useRef<Live | null>(null);
  const voiceRecRef = useRef<{ recorder: MediaRecorder; stream: MediaStream; chunks: Blob[] } | null>(null);
  const autoStartedRef = useRef(false);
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

  const start = async () => {
    setProblem(null);
    setNotice(null);
    serverWarned.current = false;
    setPhase('connecting');
    let stream: MediaStream | null = null;
    try {
      await window.nv.dictation.prepare().catch(() => undefined);
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This window cannot use a microphone.');
      const id = prefs().meetingMic || '';
      const plain: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
      stream = await navigator.mediaDevices.getUserMedia({ audio: id ? { ...plain, deviceId: { ideal: id } } : plain, video: false });
    } catch (err) {
      setPhase('idle');
      setProblem({ words: micWords(err instanceof DOMException ? err.name : ''), next: null });
      return;
    }
    const opened = await window.nv.ironleafAi.liveStart().catch(() => ({ error: aiErrorWords({ code: 'offline' }).words, next: 'retry' }));
    if ('error' in opened) {
      stream.getTracks().forEach((t) => t.stop());
      setPhase('idle');
      setProblem({ words: opened.error, next: opened.next });
      return;
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    await ctx.audioWorklet.addModule(tapUrl);
    const node = new AudioWorkletNode(ctx, 'nv-tap', { numberOfInputs: 2, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
    ctx.createMediaStreamSource(stream).connect(node, 0, 0);
    const hush = ctx.createGain();
    hush.gain.value = 0;
    node.connect(hush).connect(ctx.destination);
    const off = window.nv.on.ironleafAiLive((e) => {
      const l = live.current;
      if (!l || e.id !== l.id) return;
      if (e.type === 'audio' && e.audio instanceof Uint8Array) play(l, e.audio);
      else if (e.type === 'open') setPhase('listening');
      else if (e.kind === 'message' && e.type === 'ending') {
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
    if (sourceContext && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('nv:live-talk-context', {
          detail: { id: opened.id, ...sourceContext },
        }),
      );
    }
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

  useEffect(() => {
    if (!autoStart || autoStartedRef.current) return;
    autoStartedRef.current = true;
    void start();
  }, [autoStart]);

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
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const heard = await window.nv.dictation.hear(bytes, mime);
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
      ? 'Connecting…'
      : phase === 'speaking'
        ? 'Ironleaf is speaking'
        : phase === 'listening'
          ? mode === 'push'
            ? held
              ? 'Listening while you hold'
              : 'Hold the button, or Space, to talk'
            : 'Listening. Just talk.'
          : phase === 'ended'
            ? 'Conversation ended'
            : 'Start a conversation out loud. Ironleaf hears you and answers in its own voice.';
  return (
    <section
      className="ila-talk"
      aria-label="Talk with Ironleaf"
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
      <header className="ila-talk-head">
        <Icon name="mic" size={15} />
        <h3>{title || (sourceContext ? `Talk live · ${sourceContext.notebookName}` : 'Talk with Ironleaf')}</h3>
        {active && phase !== 'connecting' && (
          <span className="ila-talk-clock" aria-label="Session length">
            {clockWords(elapsed)}
            {longest ? <span className="ila-talk-of"> of {clockWords(longest)}</span> : null}
          </span>
        )}
        <button
          type="button"
          className="icon-button small"
          aria-label="Close"
          title="Close"
          onClick={() => {
            stop();
            onClose();
          }}
        >
          <Icon name="close" size={12} />
        </button>
      </header>
      {sourceContext && (
        <div className="ila-talk-sources" aria-label="Seeded notebook sources">
          <div className="ila-talk-sources-head">
            <Icon name="book" size={12} />
            <span>
              Grounded in {sourceContext.sources.length}{' '}
              {sourceContext.sources.length === 1 ? 'ticked source' : 'ticked sources'} from {sourceContext.notebookName}
            </span>
          </div>
          {sourceContext.sources.length > 0 && (
            <div className="ila-talk-source-chips">
              {sourceContext.sources.slice(0, 6).map((s) => (
                <span key={s.path} className="tag slate" title={s.path}>
                  {s.title}
                </span>
              ))}
              {sourceContext.sources.length > 6 && (
                <span className="tag slate">+{sourceContext.sources.length - 6} more</span>
              )}
            </div>
          )}
          {sourceContext.activeTurn && (
            <p className="ila-talk-turn-seed">
              <strong>{sourceContext.activeTurn.voice}:</strong> “{sourceContext.activeTurn.text.slice(0, 140)}
              {sourceContext.activeTurn.text.length > 140 ? '…' : ''}”
            </p>
          )}
        </div>
      )}
      <SlimMeter view={view} where="voice" />
      <div className="ila-talk-stage">
        <button
          type="button"
          className="ila-orb"
          data-held={held || undefined}
          style={{ '--ila-level': level.toFixed(2) } as CSSProperties}
          aria-label={!active ? 'Start talking' : mode === 'push' ? 'Hold to talk' : 'Listening'}
          aria-pressed={mode === 'push' ? held : undefined}
          disabled={phase === 'connecting'}
          onClick={() => {
            if (!active) void start();
          }}
          onPointerDown={() => hold(true)}
          onPointerUp={() => hold(false)}
          onPointerLeave={() => hold(false)}
        >
          <Icon name={active ? (phase === 'speaking' ? 'audio' : 'mic') : 'play'} size={26} />
        </button>
        <p className="ila-talk-status" role="status" aria-live="polite">
          {status}
        </p>
      </div>
      <div className="ila-talk-modes segmented small" role="group" aria-label="How to talk">
        <button type="button" className={mode === 'hands-free' ? 'active' : ''} aria-pressed={mode === 'hands-free'} onClick={() => setMode('hands-free')}>
          Hands-free
        </button>
        <button type="button" className={mode === 'push' ? 'active' : ''} aria-pressed={mode === 'push'} onClick={() => setMode('push')}>
          Push to talk
        </button>
      </div>
      {notice && (
        <p className="ila-talk-notice" role="status">
          {notice}
        </p>
      )}
      {problem && (
        <p className="ila-talk-problem" role="alert">
          {problem.words}{' '}
          {problem.next === 'topup' && (
            <button type="button" className="link-button" onClick={() => void topUp()}>
              Top up
            </button>
          )}
        </p>
      )}
      <footer className="ila-talk-foot">
        {active ? (
          <button type="button" className="button" onClick={() => stop(liveEndedWords(''))}>
            <Icon name="stop" size={12} /> End conversation
          </button>
        ) : (
          <button type="button" className="button primary" onClick={() => void start()}>
            <Icon name="mic" size={12} /> {phase === 'ended' ? 'Talk again' : 'Start talking'}
          </button>
        )}
        {onAskFallback && !active && (
          <button
            type="button"
            className={`button${voiceAskBusy === 'recording' ? ' primary' : ''}`}
            disabled={voiceAskBusy === 'transcribing'}
            onClick={() => void toggleSpeakQuestion()}
            title="Record a spoken follow-up and submit it directly to the Research Notebook chat"
          >
            <Icon name={voiceAskBusy === 'recording' ? 'stop' : 'mic'} size={12} />
            {voiceAskBusy === 'recording'
              ? 'Send spoken question'
              : voiceAskBusy === 'transcribing'
                ? 'Transcribing…'
                : 'Speak question'}
          </button>
        )}
        <span className="ila-talk-quiet">About 15 credits a minute. Two minutes of quiet ends it.</span>
      </footer>
    </section>
  );
}
