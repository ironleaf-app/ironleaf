// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf AI on this PC: whether it is in use (the licence has `ai` and the cloud's /ai/usage answers), the meter kept
// current after each use, the warnings at 75, 90 and 100 per cent shown once each, the places that have said once what
// the plans add, and the calls themselves with every error in plain words. The providers (src/main/providers) ask it
// for answers and transcripts; the window asks it for the view, read aloud and live voice.
//
// Nothing here runs for someone without a plan: no call is made until the account has `ai`. No Electron here.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { aiErrorWords, errorInfoOf, warningDue, warnKey, parseLiveMessage, type AiErrorInfo, type AiNext, type AiPurpose, type AiRole, type AiUsage, type IronleafAiView, type LiveMessage, type WarnLevel } from '../../shared/ironleaf-ai';
import {
  AiError,
  IronleafAiClient,
  type AiClientDeps,
  type AiJobView,
  type AiSocket,
  type AudioOverviewJobRequest,
  type ChatOutcome,
  type ChatRequest,
} from './client';

export interface AiAccount {
  /** Signed in to an Ironleaf account. */
  signedIn(): boolean;
  /** The plan has the built-in AI (the licence's or the cloud's `ai`). */
  hasAi(): boolean;
  /** Accounts are turned off or not set up in this build. */
  off?(): boolean;
}

export interface AiServiceDeps extends AiClientDeps {
  account: AiAccount;
  /** Where the warnings shown and the places told are kept (Ironleaf's own data folder). */
  dataDir: string;
  changed?(view: IronleafAiView): void;
  log?(m: string): void;
  now?(): number;
}

interface Kept {
  warned: Record<string, number[]>;
  told: string[];
  readAloud: 'ironleaf' | 'pc';
}

/** The usage is read again after this long, whatever happened in between (a meter left open stays near enough). */
const STALE_MS = 10 * 60_000;
const AFTER_USE_MS = 1500;

export type LiveEvent = { type: 'open' } | { type: 'audio'; audio: Uint8Array } | ({ kind: 'message' } & LiveMessage) | { type: 'closed'; words?: string };

export class IronleafAiService {
  readonly client: IronleafAiClient;
  private usage: AiUsage | undefined;
  private fetchedAt = 0;
  private problem: { kind: 'offline' | 'no-plan' | 'signed-out' | 'other'; words: string } | null = null;
  private loading: Promise<void> | null = null;
  private kept: Kept = { warned: {}, told: [], readAloud: 'ironleaf' };
  private keptRead = false;
  private afterUse: ReturnType<typeof setTimeout> | null = null;
  private lives = new Map<string, { ws: AiSocket; emit: (e: LiveEvent) => void }>();

  constructor(private d: AiServiceDeps) {
    this.client = new IronleafAiClient({ ...d, allowed: () => this.entitled() });
  }

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }
  private get file(): string {
    return path.join(this.d.dataDir, 'ironleaf-ai.json');
  }

  async load(): Promise<void> {
    try {
      const v = JSON.parse(await fsp.readFile(this.file, 'utf8')) as Partial<Kept>;
      this.kept = {
        warned: v.warned && typeof v.warned === 'object' ? Object.fromEntries(Object.entries(v.warned).slice(-6).map(([k, x]) => [k, Array.isArray(x) ? x.filter((n) => typeof n === 'number') : []])) : {},
        told: Array.isArray(v.told) ? v.told.filter((t): t is string => typeof t === 'string').slice(0, 20) : [],
        readAloud: v.readAloud === 'pc' ? 'pc' : 'ironleaf',
      };
    } catch {}
    this.keptRead = true;
  }

  private async save(): Promise<void> {
    if (!this.keptRead) await this.load();
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(this.kept, null, 2));
    await fsp.rename(tmp, this.file);
  }

  /** Ironleaf AI is in use now: the plan has it, and the cloud answered the meter. */
  available(): boolean {
    return this.d.account.hasAi() && this.d.account.signedIn() && !!this.usage && this.problem?.kind !== 'no-plan';
  }

  /** The plan has it (whether or not the cloud has answered yet). */
  entitled(): boolean {
    return this.d.account.hasAi() && !this.d.account.off?.();
  }

  view(): IronleafAiView {
    const base = { told: [...this.kept.told], readAloud: this.kept.readAloud };
    const a = this.d.account;
    if (a.off?.()) return { status: 'off', ...base };
    if (!a.hasAi()) return { status: 'no-plan', ...base };
    if (!a.signedIn()) return { status: 'signed-out', words: aiErrorWords({ code: 'signed_out' }).words, ...base };
    if (this.problem?.kind === 'no-plan') return { status: 'no-plan', words: this.problem.words, ...base };
    if (!this.usage) return this.problem ? { status: 'unreachable', words: this.problem.words, ...base } : { status: 'checking', ...base };
    const warn = warningDue(this.usage, this.kept.warned[warnKey(this.usage)] ?? []);
    return { status: 'ready', usage: this.usage, ...(warn ? { warn } : {}), ...(this.problem ? { words: this.problem.words } : {}), ...base };
  }

  private listeners = new Set<(v: IronleafAiView) => void>();
  onChange(fn: (v: IronleafAiView) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): IronleafAiView {
    const v = this.view();
    this.d.changed?.(v);
    for (const fn of this.listeners) fn(v);
    return v;
  }

  /** Reads the meter (when the plan has it). Never throws; the view says what happened. */
  refresh(o: { force?: boolean } = {}): Promise<IronleafAiView> {
    if (!this.entitled() || !this.d.account.signedIn()) {
      this.usage = undefined;
      return Promise.resolve(this.emit());
    }
    if (!o.force && this.usage && this.now() - this.fetchedAt < STALE_MS) return Promise.resolve(this.view());
    this.loading ??= (async () => {
      try {
        this.usage = await this.client.usage(AbortSignal.timeout(20_000));
        this.fetchedAt = this.now();
        this.problem = null;
      } catch (err) {
        const info = err instanceof AiError ? err.info : { code: 'offline' };
        const words = aiErrorWords(info, { usage: this.usage }).words;
        this.problem = { kind: info.code === 'ai_not_in_plan' ? 'no-plan' : info.code === 'offline' ? 'offline' : info.code === 'signed_out' ? 'signed-out' : 'other', words };
        if (info.code === 'ai_not_in_plan') this.usage = undefined;
        this.d.log?.(`Ironleaf AI: the meter could not be read (${info.code})`);
      }
    })().finally(() => (this.loading = null));
    return this.loading.then(() => this.emit());
  }

  /** After a use: the meter is read again shortly (one read for a burst of uses). */
  private used(remaining?: number): void {
    if (this.usage && typeof remaining === 'number') {
      const spent = Math.max(0, this.usage.allowance + this.usage.topup - remaining);
      this.usage = { ...this.usage, remaining, used: Math.max(this.usage.used, spent) };
      this.emit();
    }
    if (this.afterUse) clearTimeout(this.afterUse);
    this.afterUse = setTimeout(() => void this.refresh({ force: true }), AFTER_USE_MS);
    this.afterUse.unref?.();
  }

  /** A warning the window has shown: never again this period (and none below it). */
  async ackWarning(level: WarnLevel): Promise<IronleafAiView> {
    if (!this.usage) return this.view();
    const k = warnKey(this.usage);
    this.kept.warned[k] = [...new Set([...(this.kept.warned[k] ?? []), level])];
    await this.save().catch(() => undefined);
    return this.emit();
  }

  /** A place has said once what the plans add. */
  async told(place: string): Promise<IronleafAiView> {
    const p = String(place).slice(0, 20);
    if (p && !this.kept.told.includes(p)) this.kept.told.push(p);
    await this.save().catch(() => undefined);
    return this.emit();
  }

  async setReadAloud(mode: unknown): Promise<IronleafAiView> {
    this.kept.readAloud = mode === 'pc' ? 'pc' : 'ironleaf';
    await this.save().catch(() => undefined);
    return this.emit();
  }

  private words(err: unknown, purpose: AiPurpose): { words: string; code: string; next: AiNext; info: AiErrorInfo } {
    const info: AiErrorInfo = err instanceof AiError ? err.info : { code: 'other' };
    const w = aiErrorWords(info, { purpose, usage: this.usage, now: this.now() });
    if (info.code === 'ai_allowance_used' || info.code === 'ai_paused') void this.refresh({ force: true });
    return { words: w.words, code: info.code, next: w.next, info };
  }

  // ── The calls, each with its words ──────────────────────────────────────────────────────────────────────────────

  async chat(req: ChatRequest, o: { signal?: AbortSignal; onText?: (delta: string) => void; onEvent?: () => void }): Promise<{ ok: true; out: ChatOutcome } | { ok: false; words: string; code: string; partial: string; lane?: string; next?: AiNext; retryAfter?: number }> {
    let partial = '';
    try {
      const out = await this.client.chat(req, { ...o, onText: (t) => ((partial += t), o.onText?.(t)) });
      this.used(out.remaining);
      return { ok: true, out };
    } catch (err) {
      const w = this.words(err, req.role === 'ironleaf-deep' ? 'deep' : 'question');
      return { ok: false, words: w.words, code: w.code, partial, next: w.next, ...(w.info.lane ? { lane: w.info.lane } : {}), ...(w.info.retryAfter ? { retryAfter: w.info.retryAfter } : {}) };
    }
  }

  async transcribe(audio: Uint8Array, mime: string, o: { purpose: 'dictation' | 'meeting'; language?: string; seconds?: number; words?: readonly string[]; signal?: AbortSignal }): Promise<{ text: string; segments?: { start: number; text: string; speaker?: string }[] } | { error: string; code: string; plain: true }> {
    try {
      const t = await this.client.transcribe(audio, mime, o);
      this.used(t.remaining);
      return { text: t.text, ...(t.segments.length ? { segments: t.segments.map((s) => ({ start: s.start, text: s.text, ...(s.speaker ? { speaker: s.speaker } : {}) })) } : {}) };
    } catch (err) {
      const w = this.words(err, o.purpose);
      return { error: w.words, code: w.code === 'aborted' ? 'aborted' : `ironleaf-${w.code}`, plain: true };
    }
  }

  async transcribeAudioBuffer(
    audio: Uint8Array,
    mime: string,
    o: { purpose?: 'dictation' | 'meeting'; language?: string; seconds?: number; words?: readonly string[]; signal?: AbortSignal } = {},
  ): Promise<string | null> {
    if (!this.entitled() || !this.d.account.signedIn()) return null;
    try {
      const t = await this.client.transcribeAudioBuffer(audio, mime, o);
      this.used(t.remaining);
      if (t.segments.length) {
        return t.segments
          .map((s) => {
            const total = Math.max(0, Math.floor(s.start));
            const mm = String(Math.floor(total / 60)).padStart(2, '0');
            const ss = String(total % 60).padStart(2, '0');
            const who = s.speaker ? `${s.speaker}: ` : '';
            return `[${mm}:${ss}] ${who}${s.text.trim()}`;
          })
          .filter(Boolean)
          .join('\n');
      }
      return t.text.trim() || null;
    } catch (err) {
      const code = err instanceof AiError ? err.info.code : 'other';
      this.d.log?.(`Ironleaf AI audio transcription failed (${code})`);
      return null;
    }
  }

  /** Enqueues, polls, and downloads a two-host Audio Overview job from Ironleaf Cloud.
   *  Returns `null` cleanly when signed out, on a free local-only plan, offline, or when speak is unavailable. */
  async synthesizeAudioOverview(
    req: AudioOverviewJobRequest,
    o: {
      pollIntervalMs?: number;
      timeoutMs?: number;
      onProgress?: (progress: number, status: AiJobView['status']) => void;
      signal?: AbortSignal;
    } = {},
  ): Promise<{ bytes: Buffer; mime: string; ext: 'wav' | 'mp3' } | null> {
    if (!this.entitled() || !this.d.account.signedIn()) return null;
    if (!this.usage) await this.refresh();
    if (!this.available() || this.usage?.abilities?.speak === false) return null;

    const pollMs = Math.max(50, o.pollIntervalMs ?? 1500);
    const timeoutMs = Math.max(5_000, o.timeoutMs ?? 5 * 60_000);
    const deadline = this.now() + timeoutMs;

    try {
      let job = await this.client.createAudioOverviewJob(req, o.signal);
      o.onProgress?.(job.progress, job.status);

      while (job.status === 'queued' || job.status === 'running') {
        if (o.signal?.aborted) return null;
        if (this.now() >= deadline) {
          this.d.log?.(`Ironleaf AI audio overview job ${job.id} timed out`);
          return null;
        }
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, pollMs);
          if (o.signal) {
            const onAbort = () => {
              clearTimeout(t);
              resolve();
            };
            o.signal.addEventListener('abort', onAbort, { once: true });
          }
        });
        if (o.signal?.aborted) return null;
        job = await this.client.getAiJob(job.id, o.signal);
        o.onProgress?.(job.progress, job.status);
      }

      if (job.status !== 'completed') {
        this.d.log?.(`Ironleaf AI audio overview job ${job.id} ended with ${job.status} (${job.errorCode ?? 'unknown'})`);
        return null;
      }

      const downloaded = await this.client.downloadAiJobAudio(job.id, o.signal);
      this.used();
      if (!downloaded.bytes.length) return null;
      const ext: 'wav' | 'mp3' = downloaded.mime.includes('mpeg') || req.format === 'mp3' ? 'mp3' : 'wav';
      return { bytes: downloaded.bytes, mime: downloaded.mime, ext };
    } catch (err) {
      const code = err instanceof AiError ? err.info.code : 'other';
      this.d.log?.(`Ironleaf AI audio overview synthesis unavailable (${code})`);
      return null;
    }
  }

  async speak(text: unknown, voice?: unknown): Promise<{ audio: Uint8Array; mime: string } | { error: string; next: string | null }> {
    const words = typeof text === 'string' ? text.replace(/\u0000/g, '').trim() : '';
    if (!words) return { error: 'There’s nothing to read aloud here.', next: null };
    const cap = this.usage?.limits.speakChars;
    if (cap && words.length > cap) return { error: aiErrorWords({ code: 'ai_too_large' }, { purpose: 'read', usage: this.usage }).words, next: null };
    try {
      const r = await this.client.speak(words.slice(0, 200_000), { ...(typeof voice === 'string' && voice ? { voice: voice.slice(0, 40) } : {}), signal: AbortSignal.timeout(120_000) });
      this.used(r.remaining);
      return { audio: r.audio, mime: r.mime };
    } catch (err) {
      const w = this.words(err, 'read');
      return { error: w.words, next: w.next };
    }
  }

  async topup(): Promise<string> {
    try {
      return await this.client.topup();
    } catch (err) {
      throw new Error(this.words(err, 'question').words);
    }
  }

  // ── Live voice ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** Opens a live session; `emit` gets its audio and messages. Resolves with its id, or the words why not. */
  async liveStart(emit: (e: LiveEvent) => void): Promise<{ id: string } | { error: string; next: string | null }> {
    if (!this.available()) return { error: this.view().words ?? 'Ironleaf AI isn’t ready on this PC yet.', next: 'settings' };
    let ws: AiSocket;
    try {
      ws = await this.client.live();
    } catch (err) {
      const w = this.words(err, 'voice');
      return { error: w.words, next: w.next };
    }
    const id = randomUUID();
    this.lives.set(id, { ws, emit });
    let opened = false;
    let lastError = '';
    let remaining: number | undefined;
    const done = (words?: string) => {
      if (!this.lives.has(id)) return;
      this.lives.delete(id);
      emit({ type: 'closed', ...(words ? { words } : {}) });
      this.used(remaining);
    };
    ws.onopen = () => {
      opened = true;
      emit({ type: 'open' });
    };
    ws.onmessage = (ev) => {
      const data = ev.data;
      if (typeof data === 'string') {
        const m = parseLiveMessage(data);
        if (!m) return;
        if (m.type === 'error') lastError = aiErrorWords(m.info, { purpose: 'voice', usage: this.usage, now: this.now() }).words;
        if (m.type === 'ended' && typeof m.remaining === 'number') remaining = m.remaining;
        emit({ kind: 'message', ...m });
        if (m.type === 'ended') setTimeout(() => ws.close(1000), 50).unref?.();
        return;
      }
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : null;
      if (bytes && bytes.byteLength) emit({ type: 'audio', audio: bytes });
    };
    ws.onerror = () => {
      if (!opened) lastError ||= aiErrorWords({ code: 'offline' }).words;
    };
    ws.onclose = (ev) => {
      // A refusal (no plan, allowance used, one session at a time, unknown device, paused) comes as an `error` message
      // and then a close with 4000 + the HTTP status and the code as its reason (`ai_allowance_used` and the like).
      const reason = typeof ev?.reason === 'string' ? ev.reason : '';
      const code = typeof ev?.code === 'number' ? ev.code : 0;
      if (!lastError && (/^ai_[a-z_]+$/.test(reason) || (code >= 4000 && code < 5000 && /^[a-z][a-z_]{1,60}$/.test(reason))))
        lastError = aiErrorWords(errorInfoOf(code >= 4000 ? code - 4000 : 0, { error: reason }), { purpose: 'voice', usage: this.usage, now: this.now() }).words;
      done(lastError || undefined);
    };
    return { id };
  }

  /** A piece of the microphone (16 kHz, 16-bit), sent as it comes. */
  liveAudio(id: unknown, audio: unknown): void {
    const s = typeof id === 'string' ? this.lives.get(id) : undefined;
    if (!s || !(audio instanceof Uint8Array) || audio.byteLength > 256_000 || s.ws.readyState !== 1) return;
    s.ws.send(audio);
  }

  /** Words for a session that is ready, such as what the talk is about: one message, no longer than the cloud takes. */
  liveSay(id: unknown, text: unknown): boolean {
    const s = typeof id === 'string' ? this.lives.get(id) : undefined;
    if (!s || s.ws.readyState !== 1 || typeof text !== 'string' || !text || text.length > 4000) return false;
    s.ws.send(JSON.stringify({ type: 'text', text }));
    return true;
  }

  /** Push to talk: the person let go (the cloud may answer now). */
  liveTurn(id: unknown, state: unknown): void {
    const s = typeof id === 'string' ? this.lives.get(id) : undefined;
    if (!s || s.ws.readyState !== 1) return;
    s.ws.send(JSON.stringify({ type: 'turn', state: state === 'start' ? 'start' : 'end' }));
  }

  liveEnd(id: unknown): void {
    const s = typeof id === 'string' ? this.lives.get(id) : undefined;
    if (!s) return;
    try {
      // Asked to end: the cloud answers `ended` (with the session's cost) and closes; closed here if it doesn't.
      if (s.ws.readyState === 1) {
        s.ws.send(JSON.stringify({ type: 'end' }));
        setTimeout(() => s.ws.readyState < 2 && s.ws.close(1000), 1500).unref?.();
      } else s.ws.close(1000);
    } catch {}
  }

  /** Every live session ended (quitting, signing out). */
  endAll(): void {
    for (const id of [...this.lives.keys()]) this.liveEnd(id);
  }
}

export type { AiRole };
