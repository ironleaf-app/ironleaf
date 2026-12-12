// The models Ironleaf uses: the person's own connections (connections.ts: Anthropic, OpenAI, Google Gemini, a local
// Ollama, or any OpenAI-compatible address), each run through pi-ai 0.87.1. Keys are the person's, typed once and kept
// by the KeyStore. Requests go straight from this PC to the provider; nothing is sent until a connection is added.

import type { Api, AssistantMessageEvent, Model, ThinkingLevel } from '@earendil-works/pi-ai';
import { ConnectionStore, authHeaders, listRemoteModels, presetOf, toConnection, type Connection, type ConnectionInput, type RemoteModel, type TranscriptionChoice } from './connections';
import { levelsOf, toPiModel } from './pi-model';
import type { ModelsService } from '../models';
import { keysUnderPolicy } from '../policy';

import type { ChatMessageIn, ConnectionView, ModelChoice, ProvidersView, StreamResult, ToolCall, ToolSpec } from './types';
import { AI_ROLES, IRONLEAF_AI_ID, IRONLEAF_AI_NAME, type AiRole } from '../../shared/ironleaf-ai';
import { DEFAULT_LOCAL_CONTEXT, isLocalConnection, LOCAL_FIRST_WORD_MS } from '../../shared/biz-local-ai';
import { OLLAMA_CACHE_TTL_MS, plainLocalAiError, probeOllamaContextWindow } from '../biz-local-ai';
import type { ChatTurn } from '../ironleaf-ai/client';
import type { IronleafAiService } from '../ironleaf-ai/service';
export type { ChatMessageIn, ConnectionView, ModelChoice, ProvidersView, StreamResult };

/** A stream that sends nothing for this long is ended, so a silent turn doesn't wait for ever. */
const IDLE_MS = 120_000;

type StreamSimple = (model: Model<Api>, context: unknown, options?: Record<string, unknown>) => AsyncIterable<AssistantMessageEvent>;

// pi-ai is an ES module and the main process is bundled as CommonJS, so each format's code is loaded with import().
async function streamFor(api: Api): Promise<StreamSimple> {
  switch (api) {
    case 'openai-completions':
      return (await import('@earendil-works/pi-ai/api/openai-completions')).streamSimple as unknown as StreamSimple;
    case 'openai-responses':
      return (await import('@earendil-works/pi-ai/api/openai-responses')).streamSimple as unknown as StreamSimple;
    case 'anthropic-messages':
      return (await import('@earendil-works/pi-ai/api/anthropic-messages')).streamSimple as unknown as StreamSimple;
    case 'google-generative-ai':
      return (await import('@earendil-works/pi-ai/api/google-generative-ai')).streamSimple as unknown as StreamSimple;
    default:
      throw new Error('This kind of connection isn’t available in Ironleaf yet.');
  }
}

const parseArgs = (text: string): Record<string, unknown> => {
  try {
    const v = JSON.parse(text || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};

async function contextOf(systemPrompt: string, messages: ChatMessageIn[], tools?: ToolSpec[]): Promise<unknown> {
  const { normalizeContext } = await import('@earendil-works/pi-ai');
  const now = Date.now();
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
  return normalizeContext({
    systemPrompt,
    messages: messages.map((m, i) => {
      const timestamp = now - (messages.length - i);
      // Pictures the person attached go with their words (a model that can't see them gets pi-ai's note instead).
      if (m.role === 'user') return { role: 'user' as const, content: m.images?.length ? [...m.images.map((i) => ({ type: 'image' as const, data: i.data, mimeType: i.mediaType })), { type: 'text' as const, text: m.text }] : m.text, timestamp };
      if (m.role === 'tool') return { role: 'toolResult' as const, toolCallId: m.callId, toolName: m.name, content: [{ type: 'text' as const, text: m.text }], isError: !!m.isError, timestamp } as never;
      // An answer from this conversation's own step goes back exactly as it came (its reasoning included).
      if (m.replay && typeof m.replay === 'object' && (m.replay as { role?: string }).role === 'assistant') return m.replay as never;
      // Earlier answers go back as the assistant's text (and its tool calls), with no usage or provider details to carry.
      const content = [...(m.text ? [{ type: 'text' as const, text: m.text }] : []), ...(m.toolCalls ?? []).map((c) => ({ type: 'toolCall' as const, id: c.id, name: c.name, arguments: parseArgs(c.arguments) }))];
      return { role: 'assistant' as const, content, api: 'openai-completions', provider: 'history', model: 'history', usage, stopReason: m.toolCalls?.length ? ('toolUse' as const) : ('stop' as const), timestamp } as never;
    }),
    ...(tools?.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) } : {}),
  } as never);
}

/** Where the keys are kept (the KeyStore: encrypted by the operating system, one per connection id). */
export interface Keys {
  has(connectionId: string): boolean;
  get(connectionId: string): string | undefined;
  set(connectionId: string, key: string): Promise<void>;
  remove(connectionId: string): Promise<void>;
}

/** The words every AI entry point shows while no connection is set up. */
export const NO_CONNECTION = 'Add an AI connection in Settings › AI to use this.';

/**
 * A connected model's failure in words the person can act on (their own key: Anthropic, OpenAI, Gemini and the like),
 * never the service's raw message. A prompt that is too long keeps words the too-long check still reads, so a smaller
 * retry can follow; anything unknown passes through as it came.
 */
export function plainProviderError(raw: string, name: string): string {
  const text = String(raw ?? '').trim();
  if (/\b(?:401|403)\b|invalid[\s_-]*(?:x-)?api[\s_-]*key|incorrect api key|api key not valid|unauthori[sz]ed|authentication|permission[\s_-]*denied|forbidden/i.test(text)) return 'The key was refused. Check it in Settings › AI.';
  if (/\b(?:429|529|503)\b|rate[\s_-]*limit|overloaded|too many requests|resource[\s_-]*exhausted/i.test(text)) return `${name} is busy right now. Try again in a minute.`;
  if (/prompt\s+is\s+(?:too\s+)?long|context[\s_-]*length|maximum\s+context|context\s+window|too\s+many\s+(?:input\s+)?tokens|input\s+is\s+too\s+long|exceeds?\s+(?:the\s+)?(?:context|max(?:imum)?\s+(?:context|tokens))/i.test(text)) return 'This chat is too long for the model (its context length is used up). Start a new chat.';
  // A model that can't use tools says so in words the assistant reads to answer the plain way instead: left as it is.
  if (/\btools?\b|function/i.test(text)) return text;
  if (/model[^.]{0,80}(?:not[\s_-]*found|does not exist|doesn['’]t exist|is not supported|unknown|no access)|no such model|not_found_error|\b404\b/i.test(text)) return `${name} doesn’t offer that model. Choose another model in Settings › AI.`;
  return text || `${name} could not answer.`;
}

/**
 * The ceiling one ask sends: what it asked for, within the model's own. Claude counts its thinking against the same
 * ceiling, and the models that think by default (Sonnet 5.5, Opus 5.5) do so whether or not a level is chosen, so an
 * ask's words would otherwise lose their room to it (a 4,000-word ask could come back empty). Anthropic gets the
 * thinking's room on top; a ceiling costs nothing unused.
 */
export const THINKING_ROOM = 32_000;
export function answerRoom(model: { api: string; maxTokens: number }, asked: number): number {
  return Math.min(model.api === 'anthropic-messages' ? asked + THINKING_ROOM : asked, model.maxTokens);
}

export class ProviderService implements ModelsService {
  readonly ownKeys = true;
  private listeners = new Set<() => void>();
  private stopWatching: (() => void) | undefined;

  private keys: Keys;
  /** Ironleaf AI (the plans' built-in AI, src/main/ironleaf-ai): offered first while the plan has it. */
  private ironleaf: Pick<IronleafAiService, 'available' | 'chat' | 'transcribe' | 'view'> | null = null;
  private ironleafWas = false;
  /** Cached real context windows from Ollama (/api/ps, /api/show), keyed by connectionId + modelId. */
  private localWindowCache = new Map<string, { tokens: number; known: boolean; at: number }>();
  private probingWindows = new Set<string>();

  // The keys as managed policy allows them (src/main/policy.ts): a managed connection's key from its environment variable.
  constructor(keys: Keys, private store: ConnectionStore) {
    this.keys = keysUnderPolicy(keys);
  }

  async start(): Promise<void> {
    await this.store.load();
    this.stopWatching = this.store.onChange(() => this.changed());
  }

  stop(): void {
    this.stopWatching?.();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  /** Ironleaf AI joins the connections while the account's plan has it and the cloud answers its meter. `ping` is
   *  called by its service on each change; the connections change only when it comes or goes. */
  useIronleafAi(ai: Pick<IronleafAiService, 'available' | 'chat' | 'transcribe' | 'view'>): () => void {
    this.ironleaf = ai;
    this.ironleafWas = ai.available();
    return () => {
      const now = ai.available();
      if (now !== this.ironleafWas) {
        this.ironleafWas = now;
        this.changed();
      }
    };
  }

  private ironleafOn(): boolean {
    return !!this.ironleaf?.available();
  }

  private ironleafView(): ConnectionView {
    return { id: IRONLEAF_AI_ID, name: IRONLEAF_AI_NAME, kind: 'ironleaf', api: 'openai-completions', host: 'With your plan', baseURL: '', editableURL: false, key: 'account', models: AI_ROLES.map((r) => ({ id: r.id, name: r.name, levels: [], images: false })) };
  }

  connections(): Connection[] {
    return this.store.list().map(toConnection);
  }

  /** The model to use: the person's choice when it still exists, else the first model of the first connection that
   * has one. A choice names a connection and a model on it: a typo'd model falls back like a gone connection (never
   * streams with guessed limits). */
  effectiveChoice(choice: ModelChoice | null | undefined): ModelChoice | null {
    const all = this.connections();
    const exists = (c: ModelChoice | null | undefined) => !!c && all.some((conn) => conn.id === c.provider && conn.models.some((m) => m.id === c.model));
    if (exists(choice)) return choice!;
    // Ironleaf AI: the person's choice while the plan has it, and the default when nothing of theirs is chosen.
    if (this.ironleafOn()) {
      if (choice?.provider === IRONLEAF_AI_ID && AI_ROLES.some((r) => r.id === choice.model)) return { provider: IRONLEAF_AI_ID, model: choice.model };
      return { provider: IRONLEAF_AI_ID, model: 'ironleaf-lite' };
    }
    const usable = (conn: Connection) => conn.models.length && (conn.noAuth || this.keys.has(conn.id));
    const first = all.find(usable) ?? all.find((conn) => conn.models.length);
    return first ? { provider: first.id, model: first.models[0].id } : null;
  }

  view(): ProvidersView {
    const connections = this.connections().map<ConnectionView>((conn) => {
      let host = '';
      try {
        host = new URL(conn.restBase).host;
      } catch {
        host = conn.restBase;
      }
      const local = isLocalConnection(conn);
      return {
        id: conn.id,
        name: conn.name,
        kind: conn.kind,
        api: conn.api,
        host,
        baseURL: this.store.get(conn.id)?.baseURL ?? conn.restBase,
        editableURL: presetOf(conn.kind).editableURL,
        key: conn.noAuth ? 'not-needed' : this.keys.has(conn.id) ? 'here' : 'missing',
        ...(local ? { local: true } : {}),
        // A model that declares no picture input is sent none (toPiModel takes it as text only), so it is said to see none.
        models: conn.models.map((m) => {
          const cached = this.localWindowCache.get(`${conn.id}\0${m.id}`);
          const contextWindow = cached?.known ? cached.tokens : m.contextWindow;
          const contextKnown = !!(cached?.known || m.contextWindow);
          return {
            id: m.id,
            name: m.name || m.id,
            levels: levelsOf(conn, m.id),
            images: Array.isArray(m.input) && m.input.includes('image'),
            ...(contextWindow ? { contextWindow, contextKnown } : {}),
          };
        }),
      };
    });
    return { connections: this.ironleafOn() ? [this.ironleafView(), ...connections] : connections, transcription: this.store.transcription() };
  }

  private keyFor(conn: Connection): string | undefined {
    // A local server needs no key, but the libraries want something to send; a key typed anyway is used.
    if (conn.noAuth) return this.keys.get(conn.id) || 'local';
    return this.keys.get(conn.id);
  }

  async addConnection(input: ConnectionInput): Promise<string> {
    return (await this.store.add(input)).id;
  }

  async updateConnection(id: string, patch: Partial<Pick<ConnectionInput, 'name' | 'baseURL' | 'models' | 'noAuth' | 'api'>>): Promise<void> {
    await this.store.update(id, patch);
  }

  /** Removes a connection and its key. */
  async removeConnection(id: string): Promise<void> {
    await this.keys.remove(id).catch(() => undefined);
    await this.store.remove(id);
  }

  async setKey(id: string, key: string | null): Promise<void> {
    if (!this.store.get(id)) throw new Error('That connection is no longer here.');
    if (key === null) await this.keys.remove(id);
    else await this.keys.set(id, key);
    this.changed();
  }

  /** The models the provider says it has, for the picker (the person can still type one). */
  async listRemote(id: string): Promise<RemoteModel[]> {
    const conn = this.connections().find((c) => c.id === id);
    if (!conn) throw new Error('That connection is no longer here.');
    const key = this.keys.get(id);
    if (!conn.noAuth && !key) throw new Error(`Add ${conn.name}’s key first, then its models can be listed.`);
    return listRemoteModels(conn, key);
  }

  async setTranscription(choice: TranscriptionChoice | null): Promise<void> {
    await this.store.setTranscription(choice);
  }

  /** Whether speech can be written down now: {ready, route, provider} or {ready: false, error} in plain words. */
  transcribeStatus(): { ready: boolean; route: string; provider?: string; error?: string; setUp?: boolean } {
    const chosen = this.store.transcription();
    // Ironleaf AI writes things down when it is chosen, or when nothing of the person's own is (the plan's default).
    if (this.hearsByIronleaf()) return { ready: true, route: 'ironleaf', provider: IRONLEAF_AI_NAME, setUp: true };
    if (chosen?.connection === IRONLEAF_AI_ID) return { ready: false, route: '', provider: IRONLEAF_AI_NAME, setUp: true, error: this.ironleaf?.view().words ?? 'Ironleaf AI isn’t available on this PC now. Choose another transcription connection in Settings › AI.' };
    const conn = chosen ? this.connections().find((c) => c.id === chosen.connection) : undefined;
    if (!chosen || !conn) return { ready: false, route: '', setUp: false, error: 'No transcription connection is set up yet.' };
    if (!conn.noAuth && !this.keys.has(conn.id)) return { ready: false, route: '', provider: conn.name, setUp: true, error: `${conn.name} needs its key before it can write recordings down: add it in Settings › AI.` };
    // The route is the wire it speaks (the OpenAI-compatible /audio/transcriptions), whoever serves it.
    return { ready: true, route: 'openai', provider: conn.name, setUp: true };
  }

  /** Speech-to-text: one piece of sound sent to the chosen connection's OpenAI-compatible /audio/transcriptions.
   *  Answers {text, segments?: [{start, text}]} or {error} in plain words. */
  /** Whether speech goes to Ironleaf AI now: chosen, or nothing else chosen while the plan has it. */
  private hearsByIronleaf(): boolean {
    if (!this.ironleafOn()) return false;
    const chosen = this.store.transcription();
    return !chosen || chosen.connection === IRONLEAF_AI_ID || !this.connections().some((c) => c.id === chosen.connection);
  }

  async transcribe(audio: Uint8Array, mime: string, hints?: string[], opts?: { signal?: AbortSignal; language?: string; purpose?: 'dictation' | 'meeting' }): Promise<{ text: string; segments?: { start: number; text: string }[] } | { error: string; code?: string }> {
    if (this.hearsByIronleaf() && this.ironleaf) return this.ironleaf.transcribe(audio, mime, { purpose: opts?.purpose ?? (opts?.language ? 'meeting' : 'dictation'), ...(opts?.language ? { language: opts.language } : {}), ...(hints?.length ? { words: hints } : {}), ...(opts?.signal ? { signal: opts.signal } : {}) });
    const status = this.transcribeStatus();
    if (!status.ready) return { error: status.setUp ? status.error! : 'Add a transcription connection in Settings › AI to have this written down.', code: 'not-set-up' };
    const chosen = this.store.transcription()!;
    const conn = this.connections().find((c) => c.id === chosen.connection)!;
    if (conn.api === 'anthropic-messages' || conn.api === 'google-generative-ai') return { error: `${conn.name} has no speech-to-text here. Choose an OpenAI-compatible connection for transcription in Settings › AI.`, code: 'not-set-up' };
    const ext = /wav/.test(mime) ? 'wav' : /mpeg|mp3/.test(mime) ? 'mp3' : /mp4|m4a/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([audio as BlobPart], { type: mime || 'audio/webm' }), `audio.${ext}`);
    form.append('model', chosen.model);
    // Timed pieces where the model gives them (whisper-1 and Whisper servers); the gpt-4o models answer plain json.
    form.append('response_format', /whisper/i.test(chosen.model) ? 'verbose_json' : 'json');
    const prompt = (hints ?? []).filter((h) => typeof h === 'string' && h.trim()).join(', ').slice(0, 800);
    if (prompt) form.append('prompt', prompt);
    // The language asked for rides along (meetings ask for English), as its two-letter code.
    if (opts?.language && /^[a-z]{2,3}$/i.test(opts.language)) form.append('language', opts.language.toLowerCase());
    const signal = opts?.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(180_000)]) : AbortSignal.timeout(180_000);
    let res: Response;
    try {
      res = await fetch(`${conn.restBase}/audio/transcriptions`, { method: 'POST', headers: authHeaders(conn, this.keyFor(conn)), body: form, signal });
    } catch {
      if (opts?.signal?.aborted) return { error: 'Stopped.', code: 'aborted' };
      return { error: `${conn.name} couldn’t be reached to write this down. Check this PC’s connection and try again.`, code: 'network' };
    }
    if (!res.ok) {
      const detail = await res.text().then((t) => {
        try {
          const j = JSON.parse(t);
          return String(j?.error?.message ?? j?.error ?? j?.message ?? '');
        } catch {
          return '';
        }
      }, () => '');
      if (res.status === 401 || res.status === 403) return { error: `${conn.name} didn’t accept the key. Check it in Settings › AI.`, code: 'auth' };
      if (res.status === 404) return { error: `${conn.name} has no speech-to-text at that address, or no model named ${chosen.model}. Check Transcription in Settings › AI.`, code: 'not-found' };
      return { error: `${conn.name} couldn’t write this down (${res.status})${detail ? `: ${detail.slice(0, 200)}` : '.'}`, code: String(res.status) };
    }
    try {
      const data = (await res.json()) as { text?: unknown; segments?: unknown };
      const segments = Array.isArray(data.segments) ? data.segments.flatMap((s) => (s && typeof s === 'object' && typeof (s as { text?: unknown }).text === 'string' ? [{ start: Number((s as { start?: unknown }).start) || 0, text: (s as { text: string }).text }] : [])) : [];
      return { text: typeof data.text === 'string' ? data.text : '', ...(segments.length ? { segments } : {}) };
    } catch {
      return { error: `${conn.name} answered with something that isn’t a transcript.`, code: 'other' };
    }
  }

  /** Real context window (in tokens) for a chosen model; probes Ollama (/api/ps and /api/show, 2 s timeout) without failing. */
  async contextWindowFor(choice: ModelChoice | null | undefined): Promise<{ tokens: number; known: boolean } | null> {
    const picked = this.effectiveChoice(choice);
    if (!picked || picked.provider === IRONLEAF_AI_ID) return null;
    const conn = this.connections().find((c) => c.id === picked.provider);
    if (!conn) return null;
    const entry = conn.models.find((m) => m.id === picked.model);
    if (conn.kind === 'ollama') {
      const key = `${conn.id}\0${picked.model}`;
      const cached = this.localWindowCache.get(key);
      const ttl = cached?.known ? OLLAMA_CACHE_TTL_MS : 5_000;
      if (cached && Date.now() - cached.at < ttl) return { tokens: cached.tokens, known: cached.known };
      const info = await probeOllamaContextWindow(conn.restBase, picked.model);
      const tokens = info.effective ?? entry?.contextWindow ?? DEFAULT_LOCAL_CONTEXT;
      const known = info.effective !== null || !!entry?.contextWindow;
      const prev = this.localWindowCache.get(key);
      this.localWindowCache.set(key, { tokens, known, at: Date.now() });
      if (known && (!prev || prev.tokens !== tokens || !prev.known)) this.changed();
      return { tokens, known };
    }
    if (entry?.contextWindow && entry.contextWindow > 0) return { tokens: entry.contextWindow, known: true };
    if (isLocalConnection(conn)) return { tokens: DEFAULT_LOCAL_CONTEXT, known: false };
    return null;
  }

  /** Probes Ollama connections' loaded context windows in the background so Settings › AI shows real room. */
  refreshLocalWindows(): void {
    for (const conn of this.connections()) {
      if (conn.kind !== 'ollama' || !conn.models.length) continue;
      for (const m of conn.models.slice(0, 3)) {
        const key = `${conn.id}\0${m.id}`;
        const cached = this.localWindowCache.get(key);
        if ((cached && Date.now() - cached.at < OLLAMA_CACHE_TTL_MS) || this.probingWindows.has(key)) continue;
        this.probingWindows.add(key);
        void this.contextWindowFor({ provider: conn.id, model: m.id }).finally(() => this.probingWindows.delete(key));
      }
    }
  }

  readonly takesSystemTail = true;

  /** How long a reply may go quiet before Ironleaf ends it (a setting for the checks; 2 minutes). */
  idleMs = IDLE_MS;

  /** Streams one reply. `onText` gets each piece of text as it arrives. `systemTail`: the part of the instructions that
   *  changes every question, sent after the steady part so a prompt cache holds the steady part. */
  async stream(choice: ModelChoice | null, systemPrompt: string, messages: ChatMessageIn[], opts: { signal: AbortSignal; onText?: (delta: string) => void; maxTokens?: number; tools?: ToolSpec[]; effort?: string; systemTail?: string }): Promise<StreamResult> {
    const picked = this.effectiveChoice(choice);
    if (!picked) return { text: '', stopReason: 'error', error: NO_CONNECTION };
    if (picked.provider === IRONLEAF_AI_ID && this.ironleaf) return this.streamIronleaf(picked.model as AiRole, systemPrompt, messages, opts);
    if (opts.systemTail?.trim()) systemPrompt = `${systemPrompt}\n\n${opts.systemTail}`;
    const conn = this.connections().find((c) => c.id === picked.provider)!;
    const apiKey = this.keyFor(conn);
    if (!apiKey) return { text: '', stopReason: 'error', error: `${conn.name} needs its key: add it in Settings › AI.` };
    const local = isLocalConnection(conn);
    const model = toPiModel(conn, picked.model);
    const levels = levelsOf(conn, picked.model);
    // One ask's effort wins over the choice's (a one-shot JSON ask names low); offered or not sent.
    const level = (opts.effort && (levels as string[]).includes(opts.effort) ? opts.effort : undefined) ?? (picked.reasoning && levels.includes(picked.reasoning) ? picked.reasoning : undefined);
    let text = '';
    let gotFirst = false;
    const firstWaitMs = local ? LOCAL_FIRST_WORD_MS : this.idleMs;
    const idle = new AbortController();
    const signal = AbortSignal.any([opts.signal, idle.signal]);
    let timer = setTimeout(() => idle.abort(), firstWaitMs);
    try {
      const streamSimple = await streamFor(model.api);
      const context = await contextOf(systemPrompt, messages, opts.tools);
      const events = streamSimple(model, context, {
        apiKey,
        signal,
        maxRetries: conn.maxRetries,
        ...(opts.maxTokens ? { maxTokens: answerRoom(model, opts.maxTokens) } : {}),
        ...(level && level !== 'off' ? { reasoning: level as ThinkingLevel } : {}),
      });
      for await (const event of events) {
        if (event.type === 'text_delta' || event.type === 'thinking_delta' || event.type === 'toolcall_start' || event.type === 'toolcall_delta' || event.type === 'done') {
          gotFirst = true;
        }
        clearTimeout(timer);
        timer = setTimeout(() => idle.abort(), gotFirst ? this.idleMs : firstWaitMs);
        if (event.type === 'text_delta') {
          text += event.delta;
          opts.onText?.(event.delta);
        } else if (event.type === 'done') {
          const toolCalls: ToolCall[] = event.message.content.flatMap((c) => (c.type === 'toolCall' ? [{ id: c.id, name: c.name, arguments: JSON.stringify(c.arguments ?? {}) }] : []));
          if (toolCalls.length) return { text, stopReason: 'stop', toolCalls, replay: event.message };
          return { text, stopReason: event.reason === 'stop' ? 'stop' : event.reason === 'length' ? 'length' : 'other' };
        } else if (event.type === 'error') {
          if (opts.signal.aborted) return { text, stopReason: 'aborted', error: 'Stopped.' };
          if (idle.signal.aborted) {
            return {
              text,
              stopReason: 'error',
              error: local ? plainLocalAiError('timed out', true) : `${conn.name} stopped sending anything, so Ironleaf ended the reply. Try again.`,
            };
          }
          const raw = event.error.errorMessage || `${conn.name} could not answer.`;
          return { text, stopReason: 'error', error: local ? plainLocalAiError(raw, true) : plainProviderError(raw, conn.name) };
        }
      }
      return { text, stopReason: 'other' };
    } catch (err) {
      if (opts.signal.aborted) return { text, stopReason: 'aborted', error: 'Stopped.' };
      const raw = err instanceof Error ? err.message : String(err);
      return { text, stopReason: 'error', error: local ? plainLocalAiError(raw, true) : plainProviderError(raw, conn.name) };
    } finally {
      clearTimeout(timer);
    }
  }

  /** One reply from Ironleaf AI: look-ups go back as the calls they were, so the model sees what it has already done. */
  private async streamIronleaf(role: AiRole, systemPrompt: string, messages: ChatMessageIn[], opts: { signal: AbortSignal; onText?: (delta: string) => void; maxTokens?: number; tools?: ToolSpec[]; systemTail?: string }): Promise<StreamResult> {
    // Tool answers go back in the order of the calls they answer: the cloud pairs them by order.
    const turns = messages.map((m): ChatTurn => {
      if (m.role === 'tool') return { role: 'tool', name: m.name, content: m.isError ? `That did not work: ${m.text}` : m.text };
      if (m.role === 'user' || !m.toolCalls?.length) return { role: m.role, content: m.text };
      return { role: 'assistant', content: m.text, toolCalls: m.toolCalls.map((c) => ({ name: c.name, args: parseArgs(c.arguments), ...(c.signature ? { signature: c.signature } : {}) })) };
    });
    // A reply that goes quiet is ended, as a connected model's is: the person is never left waiting on nothing.
    const idle = new AbortController();
    const signal = AbortSignal.any([opts.signal, idle.signal]);
    let timer = setTimeout(() => idle.abort(), this.idleMs);
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => idle.abort(), this.idleMs);
    };
    const onText = (d: string) => {
      alive();
      opts.onText?.(d);
    };
    let r: Awaited<ReturnType<IronleafAiService['chat']>>;
    try {
      r = await this.ironleaf!.chat({ role, system: systemPrompt, ...(opts.systemTail?.trim() ? { systemTail: opts.systemTail } : {}), messages: turns, ...(opts.maxTokens ? { maxTokens: opts.maxTokens } : {}), ...(opts.tools?.length ? { tools: opts.tools } : {}) }, { signal, onText, onEvent: alive });
    } finally {
      clearTimeout(timer);
    }
    if (!r.ok && idle.signal.aborted && !opts.signal.aborted) return { text: r.partial, stopReason: 'error', error: `${IRONLEAF_AI_NAME} stopped sending anything, so Ironleaf ended the reply. Try again.` };
    // The allowance is used: a question is still answered, from the notes it matches, with no tools.
    if (!r.ok && r.code === 'ai_allowance_used' && r.lane === 'after-hours' && role === 'ironleaf-lite' && opts.tools?.length && !r.partial) return { text: '', stopReason: 'error', error: r.words, plain: true };
    if (!r.ok) return r.code === 'aborted' || opts.signal.aborted ? { text: r.partial, stopReason: 'aborted', error: 'Stopped.' } : { text: r.partial, stopReason: 'error', error: r.words };
    if (r.out.toolCalls?.length) return { text: r.out.text, stopReason: 'stop', toolCalls: r.out.toolCalls };
    // Cut off at the cap: said by the cloud, or the words used the whole of what was granted.
    const cap = r.out.maxTokens ?? opts.maxTokens;
    if (r.out.stopReason === 'length' || (r.out.stopReason === undefined && cap && r.out.usage && r.out.usage.outputTokens >= cap)) return { text: r.out.text, stopReason: 'length' };
    // The stream ended with no word that it was done: part of the answer may be missing.
    if (r.out.done === false) return { text: r.out.text, stopReason: 'error', error: `${IRONLEAF_AI_NAME} stopped part way through the answer. Try again.` };
    return { text: r.out.text, stopReason: 'stop' };
  }

  /** Test connection: one short request ("Reply OK."). */
  async test(connectionId: string, modelId: string): Promise<{ ok: boolean; words: string }> {
    if (connectionId === IRONLEAF_AI_ID && this.ironleafOn()) {
      const r = await this.stream({ provider: IRONLEAF_AI_ID, model: AI_ROLES.some((x) => x.id === modelId) ? modelId : 'ironleaf-lite' }, 'Reply with the single word OK.', [{ role: 'user', text: 'Reply OK.' }], { signal: AbortSignal.timeout(60_000), maxTokens: 16 });
      return r.error ? { ok: false, words: r.error } : { ok: true, words: `${IRONLEAF_AI_NAME} answered${r.text.trim() ? `: “${r.text.trim().slice(0, 40)}”` : '.'}` };
    }
    const conn = this.connections().find((c) => c.id === connectionId);
    if (!conn) return { ok: false, words: 'That connection is no longer here.' };
    if (!modelId) return { ok: false, words: `Choose one of ${conn.name}’s models first.` };
    if (!conn.models.some((m) => m.id === modelId)) return { ok: false, words: `${modelId} is not one of ${conn.name}’s models here. Its models: ${conn.models.map((m) => m.id).join(', ') || 'none'}.` };
    const result = await this.stream({ provider: connectionId, model: modelId }, 'Reply with the single word OK.', [{ role: 'user', text: 'Reply OK.' }], { signal: AbortSignal.timeout(isLocalConnection(conn) ? LOCAL_FIRST_WORD_MS : 60_000), maxTokens: 256 });
    if (result.error) return { ok: false, words: result.error };
    if (conn.kind === 'ollama') void this.contextWindowFor({ provider: connectionId, model: modelId });
    return { ok: true, words: `${conn.name} answered${result.text.trim() ? `: “${result.text.trim().slice(0, 40)}”` : '.'}` };
  }
}
