// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf AI's calls to Ironleaf Cloud (the AI plans spec §6, under the cloud's /api/v1): every call carries the
// account's access token and this PC's registered device id; the app never holds a provider key.
//   GET  /ai/usage                                   the meter
//   POST /ai/chat                                    one answer, as server-sent events (start, delta, tool_call, usage, done, error)
//   POST /ai/transcribe                              a recording written down (multipart), or for a long one:
//   PUT  /ai/transcribe/:id/chunks/:n, POST /ai/transcribe/:id/finish     the same, in pieces
//   POST /ai/speak                                   read aloud (audio/wav back: 24 kHz 16-bit mono; its cost in X-Ironleaf-Credits)
//   GET  /ai/live (WebSocket)                        talking with Ironleaf: audio both ways, ready/usage/ending/ended;
//                                                    opened from the main side, whose WebSocket can carry the token and
//                                                    device headers; a refusal arrives as an `error` message, then a
//                                                    close with 4000 + the HTTP status and the code as the reason
//   POST /ai/topup                                   a Checkout address for a top-up
// No Electron here: src/main/ironleaf-ai/index.ts hands in the network, the tests hand in a stand-in cloud.

import { randomUUID } from 'node:crypto';
import { errorInfoOf, parseUsage, type AiErrorInfo, type AiRole, type AiUsage } from '../../shared/ironleaf-ai';
import { cleanSpeechWords } from '../../shared/speech-names';

export interface AiFetchResponse {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
  body: ReadableStream<Uint8Array> | null;
}
export type AiFetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string | Uint8Array | FormData; signal?: AbortSignal }) => Promise<AiFetchResponse>;

/** A WebSocket as the platform's (Node's global WebSocket, which takes headers as its second argument's `headers`; the
 *  window's WebSocket can't, which is why live voice opens here). */
export interface AiSocket {
  binaryType: string;
  readyState: number;
  send(data: string | ArrayBufferLike | Uint8Array): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}
export type AiSocketCtor = new (url: string, init: { headers: Record<string, string> }) => AiSocket;

export interface AiClientDeps {
  /** The cloud API base (the account's: development stand-in, managed policy or Ironleaf's own), no trailing slash. */
  apiBase(): string;
  /** A current access token, or null when signed out. */
  token(): Promise<string | null>;
  /** This PC's id at the cloud (its registered device), when it has one. */
  deviceId(): string | undefined;
  /** Whether the person's plan has built-in AI. When it hasn't, nothing is sent. (The cloud checks for itself too.) */
  allowed?(): boolean;
  fetch: AiFetch;
  WebSocket?: AiSocketCtor;
}

/** A call that didn't work, with the cloud's code (or ours: signed_out, device, offline, aborted). */
export class AiError extends Error {
  constructor(readonly info: AiErrorInfo) {
    super(info.message || info.code);
  }
}

/** A turn: a look-up the model asked for goes back as its call, and the answer to it as a `tool` turn. */
export interface ChatTurn {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  /** tool: which tool answered. */
  name?: string;
  toolCalls?: { name: string; args: Record<string, unknown>; signature?: string }[];
}

export interface ChatRequest {
  role: AiRole;
  /** The steady part of the instructions (the cloud caches it). */
  system?: string;
  /** The part that changes every question (the day and time, what is open), sent after the steady part. */
  systemTail?: string;
  messages: ChatTurn[];
  maxTokens?: number;
  tools?: { name: string; description: string; parameters: Record<string, unknown> }[];
}
export interface ChatOutcome {
  text: string;
  usage?: { inputTokens: number; outputTokens: number; credits: number; cachedInputTokens?: number };
  remaining?: number;
  /** Tool calls, from the cloud's `tool_call` events ({name, args}). */
  toolCalls?: { id: string; name: string; arguments: string; signature?: string }[];
  /** The lane the answer ran on: "normal", or "after-hours" (from the `start`, `usage` and `done` events). */
  lane?: string;
  /** The output cap the cloud actually granted (the `start` event). */
  maxTokens?: number;
  /** Why the answer ended, when the cloud says (the `done` event's stopReason): 'length' when it hit the cap. */
  stopReason?: 'stop' | 'length';
  /** Whether the `done` event came: a stream that ends without it was cut off on the way. */
  done?: boolean;
}

/**
 * The body of one chat request, exactly as the cloud takes it. The cloud checks it strictly (an unknown field refuses
 * the whole request), so every field it gains is added here and nowhere else. A tool's answer goes back in the same
 * order as the calls it answers (the cloud pairs them by order, with no ids).
 */
export function chatWireBody(req: ChatRequest): Record<string, unknown> {
  // The cloud takes the instructions as `system`, never as a turn in `messages`.
  const system = [req.system ?? '', ...req.messages.filter((m) => m.role === 'system').map((m) => m.content)].filter((t) => t.trim()).join('\n\n');
  const messages = req.messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, content: m.content, ...(m.name ? { name: m.name } : {}), ...(m.toolCalls?.length ? { toolCalls: m.toolCalls.map((c) => ({ name: c.name, args: c.args, ...(c.signature ? { signature: c.signature } : {}) })) } : {}) }));
  const tail = req.systemTail?.trim() ?? '';
  return { role: req.role, ...(system ? { system } : {}), ...(tail ? { systemTail: tail } : {}), messages, ...(req.maxTokens ? { maxTokens: Math.max(1, Math.floor(req.maxTokens)) } : {}), ...(req.tools?.length ? { tools: req.tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) } : {}) };
}

export interface Transcript {
  text: string;
  segments: { start: number; end?: number; speaker?: string; text: string }[];
  credits: number;
  remaining?: number;
}

export interface AudioOverviewTurn {
  speaker: 'A' | 'B';
  text: string;
}

export interface AudioOverviewJobRequest {
  title?: string;
  turns: AudioOverviewTurn[];
  voiceA?: string;
  voiceB?: string;
  format?: 'wav' | 'mp3';
}

export interface AiJobView {
  id: string;
  kind: 'audio_overview' | 'multi_source_synthesis';
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  outputMime: string | null;
  outputBytes: number | null;
  creditsUsed: number;
  errorCode: string | null;
  createdAt: string;
  expiresAt: string;
}

const AUDIO_JOB_MAX_TURNS = 120;
const AUDIO_JOB_MAX_TURN_CHARS = 4_000;
const AUDIO_JOB_MAX_TOTAL_CHARS = 30_000;
const AUDIO_JOB_VOICE_RE = /^[A-Za-z0-9_-]{1,40}$/;

/** Strictly builds the `POST /ai/jobs/audio-overview` request body matching ironleaf-cloud's `z.strictObject`. */
export function audioOverviewWireBody(req: AudioOverviewJobRequest): Record<string, unknown> {
  const turns: AudioOverviewTurn[] = [];
  let totalChars = 0;
  for (const raw of req.turns) {
    if (turns.length >= AUDIO_JOB_MAX_TURNS) break;
    const speaker: 'A' | 'B' = raw.speaker === 'B' ? 'B' : 'A';
    const trimmed = String(raw.text ?? '').trim().slice(0, AUDIO_JOB_MAX_TURN_CHARS);
    if (!trimmed) continue;
    const len = [...trimmed].length;
    if (totalChars + len > AUDIO_JOB_MAX_TOTAL_CHARS) {
      const remaining = AUDIO_JOB_MAX_TOTAL_CHARS - totalChars;
      if (remaining < 20) break;
      const clipped = [...trimmed].slice(0, remaining).join('').trim();
      if (clipped) {
        turns.push({ speaker, text: clipped });
        totalChars += [...clipped].length;
      }
      break;
    }
    turns.push({ speaker, text: trimmed });
    totalChars += len;
  }
  if (!turns.length) throw new AiError({ code: 'invalid_request', message: 'There are no dialogue turns to synthesize.' });
  const title = typeof req.title === 'string' && req.title.trim() ? req.title.trim().slice(0, 200) : undefined;
  const voiceA = typeof req.voiceA === 'string' && AUDIO_JOB_VOICE_RE.test(req.voiceA.trim()) ? req.voiceA.trim() : undefined;
  const voiceB = typeof req.voiceB === 'string' && AUDIO_JOB_VOICE_RE.test(req.voiceB.trim()) ? req.voiceB.trim() : undefined;
  const format = req.format === 'mp3' || req.format === 'wav' ? req.format : undefined;
  return {
    ...(title ? { title } : {}),
    turns,
    ...(voiceA ? { voiceA } : {}),
    ...(voiceB ? { voiceB } : {}),
    ...(format ? { format } : {}),
  };
}

function parseAiJobView(raw: unknown): AiJobView {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!o || typeof o.id !== 'string' || typeof o.status !== 'string') {
    throw new AiError({ code: 'ai_provider_error' });
  }
  const kind = o.kind === 'multi_source_synthesis' ? 'multi_source_synthesis' : 'audio_overview';
  const status = (['queued', 'running', 'completed', 'failed', 'cancelled'] as const).find((s) => s === o.status) ?? 'failed';
  return {
    id: o.id,
    kind,
    status,
    progress: typeof o.progress === 'number' && Number.isFinite(o.progress) ? o.progress : 0,
    outputMime: typeof o.outputMime === 'string' ? o.outputMime : null,
    outputBytes: typeof o.outputBytes === 'number' && Number.isFinite(o.outputBytes) ? o.outputBytes : null,
    creditsUsed: typeof o.creditsUsed === 'number' && Number.isFinite(o.creditsUsed) ? o.creditsUsed : 0,
    errorCode: typeof o.errorCode === 'string' ? o.errorCode : null,
    createdAt: typeof o.createdAt === 'string' ? o.createdAt : '',
    expiresAt: typeof o.expiresAt === 'string' ? o.expiresAt : '',
  };
}

/** A WAV recording's length in seconds from its header (`total`: the whole file's size), or null for anything else. */
export function wavSeconds(b: Uint8Array, total = b.byteLength): number | null {
  if (b.byteLength < 44) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (at: number) => String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let off = 12;
  let byteRate = 0;
  while (off + 8 <= b.byteLength) {
    const id = tag(off);
    const size = v.getUint32(off + 4, true);
    if (id === 'fmt ' && off + 20 <= b.byteLength) byteRate = v.getUint32(off + 16, true);
    if (id === 'data') return byteRate ? Math.min(size, total - off - 8) / byteRate : null;
    off += 8 + size + (size % 2);
  }
  return null;
}

/** Bigger recordings than this go up in pieces of CHUNK_BYTES (the cloud takes up to 25 MB in one request and 8 MB
 *  a piece). */
export const SINGLE_UPLOAD_MAX = 8 * 1024 * 1024;
export const CHUNK_BYTES = 4 * 1024 * 1024;

const extOf = (mime: string) => (/wav/.test(mime) ? 'wav' : /mpeg|mp3/.test(mime) ? 'mp3' : /mp4|m4a/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm');

export class IronleafAiClient {
  constructor(private d: AiClientDeps) {}

  private async headers(extra: Record<string, string> = {}): Promise<Record<string, string>> {
    // Checked before anything is sent: without a plan that has AI, no words or recording leave this PC.
    if (this.d.allowed && !this.d.allowed()) throw new AiError({ code: 'ai_not_in_plan' });
    const token = await this.d.token();
    if (!token) throw new AiError({ code: 'signed_out' });
    const device = this.d.deviceId();
    if (!device) throw new AiError({ code: 'device' });
    return { authorization: `Bearer ${token}`, 'x-ironleaf-device': device, ...extra };
  }

  /** The cloud refused `systemTail` once (an older cloud): the tail goes joined onto `system` from then on. */
  private tailRefused = false;

  private async send(method: string, route: string, body?: string | Uint8Array | FormData, extra: Record<string, string> = {}, signal?: AbortSignal): Promise<AiFetchResponse> {
    const headers = await this.headers(extra);
    let res: AiFetchResponse;
    try {
      res = await this.d.fetch(this.d.apiBase() + route, { method, headers, ...(body !== undefined ? { body } : {}), ...(signal ? { signal } : {}) });
    } catch {
      if (signal?.aborted) throw new AiError({ code: 'aborted' });
      throw new AiError({ code: 'offline' });
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {}
      throw new AiError(errorInfoOf(res.status, parsed, res.headers.get('retry-after')));
    }
    return res;
  }

  private async json(method: string, route: string, body?: unknown, signal?: AbortSignal): Promise<unknown> {
    const res = await this.send(method, route, body === undefined ? undefined : JSON.stringify(body), body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' }, signal);
    const text = await res.text();
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      throw new AiError({ code: 'ai_provider_error' });
    }
  }

  async usage(signal?: AbortSignal): Promise<AiUsage> {
    const u = parseUsage(await this.json('GET', '/ai/usage', undefined, signal));
    if (!u) throw new AiError({ code: 'ai_provider_error' });
    return u;
  }

  /** One answer, streamed: `onText` gets each piece as it arrives. An `error` event ends it as an AiError. */
  async chat(req: ChatRequest, o: { signal?: AbortSignal; onText?: (delta: string) => void; onEvent?: () => void } = {}): Promise<ChatOutcome> {
    // A cloud from before `systemTail` refuses the field (400): send the tail joined on, and keep doing so.
    const asOld = (r: ChatRequest): ChatRequest => ({ ...r, system: [r.system ?? '', r.systemTail ?? ''].filter((t) => t.trim()).join('\n\n'), systemTail: undefined });
    const post = (r: ChatRequest) => this.send('POST', '/ai/chat', JSON.stringify(chatWireBody(r)), { accept: 'text/event-stream', 'content-type': 'application/json' }, o.signal);
    let res: AiFetchResponse;
    if (this.tailRefused || !req.systemTail?.trim()) res = await post(this.tailRefused ? asOld(req) : req);
    else {
      try {
        res = await post(req);
      } catch (err) {
        if (!(err instanceof AiError) || err.info.status !== 400) throw err;
        this.tailRefused = true;
        res = await post(asOld(req));
      }
    }
    const out: ChatOutcome = { text: '', done: false };
    const lane = res.headers.get('x-ironleaf-lane');
    if (lane) out.lane = lane;
    let failed: AiErrorInfo | null = null;
    const onEvent = (event: string, data: string) => {
      // Anything from the cloud, even a keep-alive, says it is still there.
      o.onEvent?.();
      let v: Record<string, unknown> = {};
      try {
        const p = JSON.parse(data || '{}');
        if (p && typeof p === 'object') v = p as Record<string, unknown>;
      } catch {
        return;
      }
      if (event === 'delta' && typeof v.text === 'string') {
        out.text += v.text;
        o.onText?.(v.text);
      } else if (event === 'start') {
        if (typeof v.lane === 'string') out.lane = v.lane;
        if (typeof v.maxTokens === 'number') out.maxTokens = v.maxTokens;
      } else if (event === 'usage') {
        out.usage = { inputTokens: Number(v.inputTokens) || 0, outputTokens: Number(v.outputTokens) || 0, credits: Number(v.credits) || 0, ...(Number(v.cachedInputTokens) > 0 ? { cachedInputTokens: Number(v.cachedInputTokens) } : {}) };
        if (typeof v.lane === 'string') out.lane = v.lane;
      } else if (event === 'done') {
        out.done = true;
        if (v.stopReason === 'length' || v.stopReason === 'stop') out.stopReason = v.stopReason;
        if (typeof v.remaining === 'number') out.remaining = v.remaining;
        if (typeof v.lane === 'string') out.lane = v.lane;
      } else if ((event === 'tool_call' || event === 'tool') && typeof v.name === 'string') {
        const args = v.args ?? v.arguments ?? {};
        (out.toolCalls ??= []).push({ id: typeof v.id === 'string' ? v.id : randomUUID(), name: v.name, arguments: typeof args === 'string' ? args : JSON.stringify(args), ...(typeof v.signature === 'string' ? { signature: v.signature } : {}) });
      } else if (event === 'lane' && typeof v.lane === 'string') {
        out.lane = v.lane;
      } else if (event === 'error') {
        failed = errorInfoOf(Number(v.status) || 0, v);
      }
    };
    await readEvents(res, onEvent, o.signal);
    if (failed) throw new AiError(failed);
    return out;
  }

  /** A recording written down. Up to SINGLE_UPLOAD_MAX in one multipart request; longer in CHUNK_BYTES pieces.
   *  The cloud needs the recording's length: read from a WAV header, else `seconds` (it refuses other audio without).
   *  Optional `words` (up to 100 names, max 60 chars each) help the speech service spell people, companies and projects. */
  async transcribe(audio: Uint8Array, mime: string, o: { purpose: 'dictation' | 'meeting'; language?: string; seconds?: number; words?: readonly string[]; signal?: AbortSignal }): Promise<Transcript> {
    const type = (mime || 'audio/webm').split(';')[0]!.trim().toLowerCase();
    const lang = o.language && /^[a-z]{2,3}$/i.test(o.language) ? o.language.toLowerCase() : undefined;
    const words = cleanSpeechWords(o.words);
    const known = o.seconds && Number.isFinite(o.seconds) && o.seconds > 0 ? o.seconds : wavSeconds(audio.subarray(0, 4096), audio.byteLength);
    const seconds = known ? Math.round(known * 1000) / 1000 : undefined;
    let raw: unknown;
    if (audio.byteLength <= SINGLE_UPLOAD_MAX) {
      const form = new FormData();
      form.append('purpose', o.purpose);
      if (lang) form.append('language', lang);
      if (seconds) form.append('seconds', String(seconds));
      if (words.length) form.append('words', JSON.stringify(words));
      form.append('mimeType', type);
      form.append('audio', new Blob([audio as BlobPart], { type }), `audio.${extOf(type)}`);
      const res = await this.send('POST', '/ai/transcribe', form, { accept: 'application/json' }, o.signal);
      raw = JSON.parse((await res.text()) || 'null');
    } else {
      // The id is this PC's own for the upload (the cloud keys the pieces by it); the pieces go in order, as plain
      // bytes, and the finish says what they are.
      const id = randomUUID();
      const n = Math.ceil(audio.byteLength / CHUNK_BYTES);
      for (let i = 0; i < n; i++) {
        const piece = audio.subarray(i * CHUNK_BYTES, Math.min(audio.byteLength, (i + 1) * CHUNK_BYTES));
        await this.send('PUT', `/ai/transcribe/${id}/chunks/${i}`, piece, { accept: 'application/json', 'content-type': 'application/octet-stream' }, o.signal);
      }
      raw = await this.json('POST', `/ai/transcribe/${id}/finish`, { purpose: o.purpose, ...(lang ? { language: lang } : {}), ...(seconds ? { seconds } : {}), ...(words.length ? { words } : {}), mimeType: type }, o.signal);
    }
    const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    if (typeof r.text !== 'string') throw new AiError({ code: 'ai_provider_error' });
    const segments = (Array.isArray(r.segments) ? r.segments : [])
      .map((s) => (s && typeof s === 'object' ? (s as Record<string, unknown>) : {}))
      .filter((s) => typeof s.text === 'string' && typeof s.start === 'number')
      .map((s) => ({ start: s.start as number, ...(typeof s.end === 'number' ? { end: s.end } : {}), ...(typeof s.speaker === 'string' && s.speaker ? { speaker: s.speaker.slice(0, 40) } : {}), text: String(s.text) }));
    return { text: r.text, segments, credits: Number(r.credits) || 0, ...(typeof r.remaining === 'number' ? { remaining: r.remaining } : {}) };
  }

  /** Transcribes an audio buffer via `/ai/transcribe`, automatically supplying duration for non-WAV formats
   *  (`.mp3`, `.m4a`, `.ogg`, `.webm`) so the cloud's strict length check always succeeds. */
  async transcribeAudioBuffer(
    audio: Uint8Array,
    mime: string,
    o: { purpose?: 'dictation' | 'meeting'; language?: string; seconds?: number; words?: readonly string[]; signal?: AbortSignal } = {},
  ): Promise<Transcript> {
    const known =
      o.seconds && Number.isFinite(o.seconds) && o.seconds > 0
        ? o.seconds
        : (wavSeconds(audio.subarray(0, 4096), audio.byteLength) ?? Math.max(1, Math.ceil(audio.byteLength / 16_000)));
    return this.transcribe(audio, mime, {
      purpose: o.purpose ?? 'meeting',
      seconds: known,
      ...(o.language ? { language: o.language } : {}),
      ...(o.words ? { words: o.words } : {}),
      ...(o.signal ? { signal: o.signal } : {}),
    });
  }

  /** Enqueues a two-host Audio Overview synthesis job (`POST /ai/jobs/audio-overview`). */
  async createAudioOverviewJob(req: AudioOverviewJobRequest, signal?: AbortSignal): Promise<AiJobView> {
    const body = audioOverviewWireBody(req);
    return parseAiJobView(await this.json('POST', '/ai/jobs/audio-overview', body, signal));
  }

  /** Polls an async AI job's status and progress (`GET /ai/jobs/:id`). */
  async getAiJob(jobId: string, signal?: AbortSignal): Promise<AiJobView> {
    return parseAiJobView(await this.json('GET', `/ai/jobs/${encodeURIComponent(jobId)}`, undefined, signal));
  }

  /** Downloads a completed AI job's audio output (`GET /ai/jobs/:id/output`). */
  async downloadAiJobAudio(jobId: string, signal?: AbortSignal): Promise<{ bytes: Buffer; mime: string }> {
    const res = await this.send('GET', `/ai/jobs/${encodeURIComponent(jobId)}/output`, undefined, { accept: 'audio/mpeg, audio/wav, */*' }, signal);
    const bytes = Buffer.from(await res.arrayBuffer());
    const mime = (res.headers.get('content-type') || 'audio/wav').split(';')[0]!.trim();
    return { bytes, mime };
  }

  /** Read aloud: the words as audio (audio/wav, 24 kHz 16-bit mono, which the window plays as it is), and what it
   *  cost. A voice is a name of letters only (the cloud's voices); anything else is left to the cloud's default. */
  async speak(text: string, o: { voice?: string; signal?: AbortSignal } = {}): Promise<{ audio: Uint8Array; mime: string; credits: number; remaining?: number }> {
    const voice = o.voice && /^[A-Za-z]{1,32}$/.test(o.voice) ? o.voice : undefined;
    const res = await this.send('POST', '/ai/speak', JSON.stringify({ text, ...(voice ? { voice } : {}) }), { accept: 'audio/wav', 'content-type': 'application/json' }, o.signal);
    const audio = new Uint8Array(await res.arrayBuffer());
    const remaining = Number(res.headers.get('x-ironleaf-remaining'));
    return { audio, mime: (res.headers.get('content-type') || 'audio/wav').split(';')[0]!.trim(), credits: Number(res.headers.get('x-ironleaf-credits')) || 0, ...(res.headers.get('x-ironleaf-remaining') !== null && Number.isFinite(remaining) ? { remaining } : {}) };
  }

  /** A top-up: the Checkout address to open in the browser. */
  async topup(): Promise<string> {
    const v = (await this.json('POST', '/ai/topup', {})) as Record<string, unknown> | null;
    if (!v || typeof v.url !== 'string') throw new AiError({ code: 'ai_provider_error' });
    return v.url;
  }

  /** Talking with Ironleaf: a WebSocket to the cloud's live session. */
  async live(): Promise<AiSocket> {
    if (!this.d.WebSocket) throw new AiError({ code: 'offline', message: 'Live voice is not available here.' });
    const headers = await this.headers();
    const url = this.d.apiBase().replace(/^http/, 'ws') + '/ai/live';
    const ws = new this.d.WebSocket(url, { headers });
    ws.binaryType = 'arraybuffer';
    return ws;
  }
}

/** Reads server-sent events from a response body (`event:` and `data:` lines, a blank line ends each). */
export async function readEvents(res: AiFetchResponse, onEvent: (event: string, data: string) => void, signal?: AbortSignal): Promise<void> {
  if (!res.body) {
    parseEvents(await res.text(), onEvent);
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      if (signal?.aborted) throw new AiError({ code: 'aborted' });
      let chunk;
      try {
        chunk = await reader.read();
      } catch {
        if (signal?.aborted) throw new AiError({ code: 'aborted' });
        throw new AiError({ code: 'offline' });
      }
      if (chunk.done) break;
      buf += decoder.decode(chunk.value, { stream: true });
      const end = buf.lastIndexOf('\n\n');
      if (end >= 0) {
        parseEvents(buf.slice(0, end + 2), onEvent);
        buf = buf.slice(end + 2);
      }
    }
    buf += decoder.decode();
    if (buf.trim()) parseEvents(buf + '\n\n', onEvent);
  } finally {
    reader.releaseLock?.();
  }
}

export function parseEvents(text: string, onEvent: (event: string, data: string) => void): void {
  for (const block of text.replace(/\r\n/g, '\n').split('\n\n')) {
    if (!block.trim()) continue;
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    onEvent(event, data.join('\n'));
  }
}
