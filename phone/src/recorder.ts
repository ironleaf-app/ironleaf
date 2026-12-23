// SPDX-License-Identifier: AGPL-3.0-or-later
// One-tap offline-capable meeting & voice audio recorder using browser MediaRecorder.
// Captures audio chunks locally in memory and returns the encoded audio bytes + MIME type on stop, so the controller
// can queue them into the encrypted `Phone recordings/` sync outbox even with no network connection.

export type RecorderState = 'idle' | 'recording' | 'paused';

export interface RecordedAudio {
  bytes: Uint8Array;
  mime: string;
  ms: number;
  began: Date;
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

export function pickAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return 'audio/webm';
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {}
  }
  return 'audio/webm';
}

export function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export class PhoneAudioRecorder {
  state: RecorderState = 'idle';
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private began: Date | null = null;
  private startedAt = 0;
  private accumulatedMs = 0;
  private mime = 'audio/webm';
  private tickTimer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly onTick?: (ms: number, state: RecorderState) => void) {}

  elapsedMs(): number {
    if (this.state === 'recording') return this.accumulatedMs + Math.max(0, Date.now() - this.startedAt);
    return this.accumulatedMs;
  }

  async start(): Promise<void> {
    if (this.state !== 'idle') return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error('This browser cannot record audio here. Open Ironleaf in a current mobile browser over HTTPS.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const mime = pickAudioMime();
    const rec = mime && MediaRecorder.isTypeSupported?.(mime) ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    this.stream = stream;
    this.recorder = rec;
    this.mime = rec.mimeType || mime || 'audio/webm';
    this.chunks = [];
    this.began = new Date();
    this.accumulatedMs = 0;
    this.startedAt = Date.now();
    this.state = 'recording';
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
    };
    rec.start(1000);
    this.startTimer();
    this.onTick?.(0, this.state);
  }

  pause(): void {
    if (this.state !== 'recording' || !this.recorder) return;
    if (this.recorder.state === 'recording' && typeof this.recorder.pause === 'function') {
      this.recorder.pause();
      this.accumulatedMs += Math.max(0, Date.now() - this.startedAt);
      this.state = 'paused';
      this.stopTimer();
      this.onTick?.(this.accumulatedMs, this.state);
    }
  }

  resume(): void {
    if (this.state !== 'paused' || !this.recorder) return;
    if (this.recorder.state === 'paused' && typeof this.recorder.resume === 'function') {
      this.recorder.resume();
      this.startedAt = Date.now();
      this.state = 'recording';
      this.startTimer();
      this.onTick?.(this.elapsedMs(), this.state);
    }
  }

  async stop(): Promise<RecordedAudio> {
    if (this.state === 'idle' || !this.recorder) throw new Error('No recording in progress.');
    const rec = this.recorder;
    const ms = this.elapsedMs();
    const began = this.began ?? new Date();
    const mime = this.mime;
    this.stopTimer();

    await new Promise<void>((resolve) => {
      const done = () => resolve();
      rec.addEventListener('stop', done, { once: true });
      if (rec.state !== 'inactive') rec.stop();
      else resolve();
    });

    const blob = new Blob(this.chunks, { type: mime });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    this.cleanup();
    this.onTick?.(0, 'idle');
    return { bytes, mime: blob.type || mime, ms, began };
  }

  cancel(): void {
    this.stopTimer();
    try {
      if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    } catch {}
    this.cleanup();
    this.onTick?.(0, 'idle');
  }

  private startTimer() {
    this.stopTimer();
    this.tickTimer = setInterval(() => this.onTick?.(this.elapsedMs(), this.state), 250);
  }

  private stopTimer() {
    clearInterval(this.tickTimer);
    this.tickTimer = undefined;
  }

  private cleanup() {
    this.state = 'idle';
    this.chunks = [];
    this.recorder = null;
    this.began = null;
    this.accumulatedMs = 0;
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
  }
}
