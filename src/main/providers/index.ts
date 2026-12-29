// The models Ironleaf uses: the person's own connections (connections.ts: Anthropic, OpenAI, Google Gemini, a local
// Ollama, or any OpenAI-compatible address), each run through pi-ai 0.87.1. Keys are the person's, typed once and kept
// by the KeyStore. Requests go straight from this PC to the provider; nothing is sent until a connection is added.

import type { Api, AssistantMessageEvent, Model } from '@earendil-works/pi-ai';
import { ConnectionStore, authHeaders, listRemoteModels, presetOf, toConnection, type Connection, type ConnectionInput, type RemoteModel, type TranscriptionChoice } from './connections';
import { dropped, failed, failureOf, hostedFailure, modelGone, needsKey, notSetUp, shorterAnswer, TO_ACCOUNT, TO_MODELS, tooLong, tryAgainIn, wentQuiet, type Asked, type Trouble } from './failure';
import { nameOf, readTable, serviceOf } from './facts';
import { callsOf, contextOf, inTurn, parseArgs } from './messages';
import { knownModel, type Known } from './pi-model';
import { answerRoom, ceilingFor, LEAST_ANSWER, sizeOf, thinkingRoom } from './room';
import { smallOf } from './small';
import { choicesFor, sayLevel } from './think';
import { addUsage, hostedUsage, usageOf, withUsage } from './usage';
import { watched } from './watch';
import type { ModelsService } from '../models';
import { AI_OFF, aiOff, onAiOff } from '../no-ai';
import { keysUnderPolicy } from '../policy';

import type { ChatMessageIn, ConnectionView, Failure, ModelChoice, ProvidersView, StreamResult, Think, ThinkingKey, ToolSpec, Usage } from './types';
import { aiErrorWords, AI_ROLES, IRONLEAF_AI_ID, IRONLEAF_AI_NAME, type AiRole } from '../../shared/ironleaf-ai';
import { destinationOf, type Destination } from '../../shared/sensitivity';
import { SPEECH_HERE } from '../../shared/speech-here';
import { NOT_HERE, type SpeechHere } from '../speech';
import { DEFAULT_LOCAL_CONTEXT, isOwnServer, LOCAL_FIRST_WORD_MS, placeOf, runsAway } from '../../shared/biz-local-ai';
import { OLLAMA_CACHE_TTL_MS, probeOllamaContextWindow } from '../biz-local-ai';
import type { ChatTurn } from '../ironleaf-ai/client';
import type { IronleafAiService } from '../ironleaf-ai/service';
export type { ChatMessageIn, ConnectionView, ModelChoice, ProvidersView, StreamResult };
export { FROM_THE_APP } from './messages';
export { answerRoom, roomLeft, sizeOf, THINKING_ROOM } from './room';
export { addUsage } from './usage';

interface StreamOpts {
  /** One question's id, the same for each round of its tools. */
  conversation?: string;
  signal: AbortSignal;
  onText?: (delta: string) => void;
  maxTokens?: number;
  tools?: ToolSpec[];
  think?: Think;
}
/** A stream that sends nothing for this long is ended, so a silent turn doesn't wait for ever. */
const IDLE_MS = 120_000;
/** A model that thinks may say nothing until it has finished: how much longer its first words are waited for, and longer
 *  again when it was asked to think hard. A service that keeps saying it is still there is given that long at any point. */
const THINKING_WAIT = 2.5;
const DEEP_WAIT = 5;
/** How long to leave a busy or broken service before each new try. */
const RETRY_WAITS = [1_000, 4_000];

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

/** Where the keys are kept (the KeyStore: encrypted by the operating system, one per connection id). */
export interface Keys {
  has(connectionId: string): boolean;
  get(connectionId: string): string | undefined;
  set(connectionId: string, key: string): Promise<void>;
  remove(connectionId: string): Promise<void>;
}

/** The words every AI entry point shows while no connection is set up. */
export const NO_CONNECTION = 'Add an AI connection in Settings › AI to use this.';

/** Waits, unless it is stopped first: whether the time ran out by itself. */
const pause = (ms: number, signal: AbortSignal): Promise<boolean> =>
  new Promise((done) => {
    const stop = () => (clearTimeout(timer), done(false));
    const timer = setTimeout(() => (signal.removeEventListener('abort', stop), done(true)), ms);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
const STOPPED = { stopReason: 'aborted', error: 'Stopped.' } as const;

/**
 * How hard to think this time: what the ask names, else the person's own choice, else as much as the model usually does
 * (undefined leaves it to the model). A level the model doesn't offer is as if none was named.
 */
function levelNow(known: Known, picked: ModelChoice, ask: { think?: Think }): ThinkingKey | undefined {
  const choices = choicesFor(known.levels, known.usual);
  const offered = (level: string | undefined) => known.levels.find((l) => l === level);
  if (ask.think) return choices?.[ask.think];
  return picked.think ? choices?.[picked.think] : (offered(picked.reasoning) ?? known.usual);
}

/**
 * OpenAI keeps nothing of ours (`store: false`), so a model's thinking comes back sealed and goes with the next step: one
 * sent back unsealed is refused as not found. The summary the library asks for is left out, as some accounts are refused
 * it and it is never shown.
 */
function sealThinking(params: unknown): unknown {
  const p = params as { reasoning?: { summary?: string }; include?: string[] };
  const { summary: _never, ...reasoning } = p.reasoning ?? {};
  return { ...p, ...(p.reasoning ? { reasoning } : {}), include: ['reasoning.encrypted_content'] };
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
  private localWindowCache = new Map<string, { tokens: number; known: boolean; loaded?: number; at: number }>();
  private probingWindows = new Set<string>();
  /** The services whose tables of models have been asked for (facts.ts). */
  private tables = new Set<string>();

  // The keys as managed policy allows them (src/main/policy.ts): a managed connection's key from its environment variable.
  constructor(keys: Keys, private store: ConnectionStore) {
    this.keys = keysUnderPolicy(keys);
  }

  async start(): Promise<void> {
    await this.store.load();
    const stops = [this.store.onChange(() => this.changed()), onAiOff(() => this.changed())];
    this.stopWatching = () => stops.forEach((stop) => stop());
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
    return !aiOff() && !!this.ironleaf?.available();
  }

  private ironleafView(): ConnectionView {
    return { id: IRONLEAF_AI_ID, name: IRONLEAF_AI_NAME, kind: 'ironleaf', api: 'openai-completions', host: 'With your plan', baseURL: '', editableURL: false, key: 'account', models: AI_ROLES.map((r) => ({ id: r.id, name: r.name, levels: [], images: false })), ...this.smallView(IRONLEAF_AI_ID, 'ironleaf-lite') };
  }

  /** Every connection there is to ask. None while the AI is switched off, so nothing here can reach one. */
  connections(): Connection[] {
    return aiOff() ? [] : this.store.list().map(toConnection);
  }

  /** Whether a choice names one of Ironleaf AI's models. */
  private isIronleaf(choice: ModelChoice): boolean {
    return choice.provider === IRONLEAF_AI_ID && !!this.ironleaf && AI_ROLES.some((r) => r.id === choice.model);
  }

  /** The model to use: the person's own choice, and only for someone who has never chosen, Ironleaf AI while the plan has
   *  it or the first model that can answer. A choice that is gone (its connection removed, the model no longer ticked, a
   *  plan that ended) is never swapped for another: their notes would go to a company they didn't pick. */
  effectiveChoice(choice: ModelChoice | null | undefined): ModelChoice | null {
    const all = this.connections();
    if (choice) return (this.isIronleaf(choice) && this.ironleafOn()) || all.some((conn) => conn.id === choice.provider && conn.models.some((m) => m.id === choice.model)) ? choice : null;
    if (this.ironleafOn()) return { provider: IRONLEAF_AI_ID, model: 'ironleaf-lite' };
    const usable = (conn: Connection) => conn.models.length && (conn.noAuth || this.keys.has(conn.id));
    const first = all.find(usable) ?? all.find((conn) => conn.models.length);
    return first ? { provider: first.id, model: first.models[0].id } : null;
  }

  problem(choice: ModelChoice | null | undefined): Failure | null {
    if (aiOff()) return notSetUp(AI_OFF);
    const picked = this.effectiveChoice(choice);
    const conn = this.connections().find((c) => c.id === (picked ?? choice)?.provider);
    if (picked) return conn && !this.keyFor(conn) ? needsKey(conn.name) : null;
    if (!choice) return notSetUp(this.connections().length ? 'Choose a model for your AI connection in Settings › AI.' : NO_CONNECTION);
    if (this.isIronleaf(choice)) {
      const plan = this.ironleaf!.view();
      if (plan.status === 'checking') return { kind: 'offline', words: `${IRONLEAF_AI_NAME} is still getting ready. Try again in a moment.` };
      return { kind: plan.status === 'unreachable' ? 'offline' : plan.status === 'signed-out' ? 'key' : 'model', words: plan.words ?? aiErrorWords({ code: 'ai_not_in_plan' }).words, link: plan.status === 'signed-out' ? TO_ACCOUNT : TO_MODELS };
    }
    return modelGone(conn ? knownModel(conn, choice.model).model.name : (AI_ROLES.find((r) => choice.provider === IRONLEAF_AI_ID && r.id === choice.model)?.name ?? nameOf(choice.model) ?? choice.model));
  }

  /** Reads the tables the connections go by the first time they are wanted, and says so when that is done. */
  private readTables(): void {
    const wanted = this.connections().filter((conn) => {
      const name = conn.models.length ? serviceOf(conn)?.name : undefined;
      return name && !this.tables.has(name) && !!this.tables.add(name);
    });
    if (wanted.length) void Promise.all(wanted.map((conn) => readTable(conn))).then(() => this.changed());
  }

  view(): ProvidersView {
    this.readTables();
    const connections = this.connections().map<ConnectionView>((conn) => {
      let host = '';
      try {
        host = new URL(conn.restBase).host;
      } catch {
        host = conn.restBase;
      }
      const place = placeOf(conn);
      return {
        id: conn.id,
        name: conn.name,
        kind: conn.kind,
        api: conn.api,
        host,
        baseURL: this.store.get(conn.id)?.baseURL ?? conn.restBase,
        editableURL: presetOf(conn.kind).editableURL,
        key: conn.noAuth ? 'not-needed' : this.keys.has(conn.id) ? 'here' : 'missing',
        ...(place ? { local: true, place } : {}),
        ...this.smallView(conn.id, smallOf(conn)),
        models: conn.models.map((m) => {
          const { model, levels, usual, sized } = knownModel(conn, m.id);
          const think = choicesFor(levels, usual);
          const cached = this.localWindowCache.get(`${conn.id}\0${m.id}`);
          const contextWindow = cached?.known ? cached.tokens : sized ? model.contextWindow : 0;
          return {
            id: m.id,
            name: model.name,
            levels,
            ...(think ? { think } : {}),
            ...(runsAway(conn, m.id) ? { away: true as const } : {}),
            // A model not known to see pictures is sent none (the library leaves them out), so it is said to see none.
            images: model.input.includes('image'),
            ...(contextWindow ? { contextWindow, contextKnown: true } : {}),
          };
        }),
      };
    });
    const gone = this.speechGone();
    return { connections: this.ironleafOn() ? [this.ironleafView(), ...connections] : connections, transcription: gone ? null : this.store.transcription(), ...(gone ? { transcriptionGone: gone } : {}) };
  }

  /** Who a request goes to, for the words when it fails. */
  private asked(conn: Connection, model: string): Asked {
    const service = serviceOf(conn);
    return { from: conn.name, model, host: new URL(conn.restBase).hostname, ...(service?.own ? { service: service.name } : {}), ...(isOwnServer(conn) ? { own: placeOf(conn) ?? ('elsewhere' as const) } : {}) };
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
    const models = await listRemoteModels(conn, key);
    await this.store.learn(id, models).catch(() => undefined);
    return models;
  }

  async setTranscription(choice: TranscriptionChoice | null): Promise<void> {
    await this.store.setTranscription(choice);
  }

  /** What to say when the connection chosen to write speech down is gone: recordings are never sent to another instead. */
  private speechGone(): string | null {
    const chosen = this.store.transcription();
    if (aiOff() || !chosen || [IRONLEAF_AI_ID, SPEECH_HERE].includes(chosen.connection) || this.connections().some((c) => c.id === chosen.connection)) return null;
    return 'The connection you chose to write recordings down is no longer here. Choose another in Settings › AI.';
  }

  /** Whether speech can be written down now: {ready, route, provider} or {ready: false, error} in plain words. */
  transcribeStatus(): { ready: boolean; route: string; provider?: string; error?: string; setUp?: boolean } {
    // This PC's own is no AI service: nothing leaves, so it works with the AI switched off as well.
    if (this.hearsHere()) return this.here!.view().state === 'ready' ? { ready: true, route: 'local', provider: 'This PC', setUp: true } : { ready: false, route: '', provider: 'This PC', setUp: true, error: NOT_HERE };
    if (aiOff()) return { ready: false, route: '', setUp: false, error: 'Nothing is set up to write speech down yet.' };
    const chosen = this.store.transcription();
    // Ironleaf AI writes things down when it is chosen, or when nothing of the person's own is (the plan's default).
    if (this.hearsByIronleaf()) return { ready: true, route: 'ironleaf', provider: IRONLEAF_AI_NAME, setUp: true };
    if (chosen?.connection === IRONLEAF_AI_ID) return { ready: false, route: '', provider: IRONLEAF_AI_NAME, setUp: true, error: this.ironleaf?.view().words ?? 'Ironleaf AI isn’t available on this PC now. Choose another transcription connection in Settings › AI.' };
    const gone = this.speechGone();
    if (gone) return { ready: false, route: '', setUp: true, error: gone };
    const conn = chosen ? this.connections().find((c) => c.id === chosen.connection) : undefined;
    if (!chosen || !conn) return { ready: false, route: '', setUp: false, error: 'Nothing is set up to write speech down yet.' };
    if (!conn.noAuth && !this.keys.has(conn.id)) return { ready: false, route: '', provider: conn.name, setUp: true, error: `${conn.name} needs its key before it can write recordings down: add it in Settings › AI.` };
    // The route is the wire it speaks (the OpenAI-compatible /audio/transcriptions), whoever serves it.
    return { ready: true, route: 'openai', provider: conn.name, setUp: true };
  }

  /** Where sound goes to be written down now. */
  speechTo(): Destination {
    if (this.hearsHere()) return 'here';
    const chosen = this.hearsByIronleaf() ? null : this.store.transcription();
    const conn = chosen && this.connections().find((c) => c.id === chosen.connection);
    return destinationOf(conn ? { baseURL: conn.restBase, model: chosen.model } : null);
  }

  private here: SpeechHere | null = null;
  /** Speech written down on this PC (src/main/speech), for when it is the one chosen. */
  useSpeechHere(here: SpeechHere): void {
    this.here = here;
  }
  private hearsHere(): boolean {
    return !!this.here && this.store.transcription()?.connection === SPEECH_HERE;
  }

  /** Whether speech goes to Ironleaf AI now: chosen, or nothing else chosen while the plan has it. */
  private hearsByIronleaf(): boolean {
    if (!this.ironleafOn()) return false;
    const chosen = this.store.transcription();
    return !chosen || chosen.connection === IRONLEAF_AI_ID;
  }

  /** Speech-to-text: one piece of sound sent to the chosen connection's OpenAI-compatible /audio/transcriptions.
   *  Answers {text, segments?: [{start, text}]} or {error} in plain words. */
  async transcribe(audio: Uint8Array, mime: string, hints?: string[], opts?: { signal?: AbortSignal; language?: string; purpose?: 'dictation' | 'meeting' }): Promise<{ text: string; segments?: { start: number; text: string }[] } | { error: string; code?: string }> {
    if (this.hearsHere()) return this.here!.hear(audio, opts?.signal);
    if (this.hearsByIronleaf() && this.ironleaf) return this.ironleaf.transcribe(audio, mime, { purpose: opts?.purpose ?? (opts?.language ? 'meeting' : 'dictation'), ...(opts?.language ? { language: opts.language } : {}), ...(hints?.length ? { words: hints } : {}), ...(opts?.signal ? { signal: opts.signal } : {}) });
    const status = this.transcribeStatus();
    if (!status.ready) return { error: status.setUp ? status.error! : 'Choose what writes speech down in Settings › AI: this PC can.', code: 'not-set-up' };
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
      const failure = await failureOf({ ...this.asked(conn, chosen.model), status: res.status, body: await res.text().catch(() => '') });
      // What stands in the way of a question and of a recording alike has the same words; the rest are about chats.
      const same = ['credit', 'limit', 'busy', 'offline'].includes(failure.kind) || failure.detail === 'fault';
      if (failure.kind === 'key') return { error: `${conn.name} didn’t accept the key. Check it in Settings › AI.`, code: 'auth' };
      if (res.status === 404) return { error: `${conn.name} has no speech-to-text at that address, or no model named ${chosen.model}. Check Transcription in Settings › AI.`, code: 'not-found' };
      return { error: same ? failure.words : `${conn.name} couldn’t write this down. Try again, or choose another connection for transcription in Settings › AI.`, code: String(res.status) };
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
      const prev = this.localWindowCache.get(key);
      // What it ran with last, or is set up to run with. How much the model could hold is not what Ollama gives it: it
      // loads one with a smaller size of its own, and drops the start of anything longer without a word.
      const loaded = info.loaded ?? prev?.loaded;
      const real = loaded ?? info.configured ?? entry?.contextWindow;
      const known = real !== undefined;
      const tokens = real ?? Math.min(info.max ?? DEFAULT_LOCAL_CONTEXT, DEFAULT_LOCAL_CONTEXT);
      this.localWindowCache.set(key, { tokens, known, ...(loaded ? { loaded } : {}), at: Date.now() });
      if (known && (!prev || prev.tokens !== tokens || !prev.known)) this.changed();
      return { tokens, known };
    }
    const { model, sized } = knownModel(conn, picked.model, await readTable(conn));
    if (sized) return { tokens: model.contextWindow, known: true };
    if (isOwnServer(conn)) return { tokens: DEFAULT_LOCAL_CONTEXT, known: false };
    return null;
  }

  /** How much the chosen model holds, and the most it should be asked to write. */
  async room(choice: ModelChoice | null | undefined): Promise<{ window: number; known: boolean; answer: number; thinking: number }> {
    const picked = this.effectiveChoice(choice);
    const conn = picked && this.connections().find((c) => c.id === picked.provider);
    if (!picked || !conn) {
      // Ironleaf AI: what the plan takes in one request, when the cloud says.
      const limits = this.ironleaf?.view().usage?.limits ?? {};
      const answer = (picked?.model === 'ironleaf-deep' ? limits.deepOutputTokens : undefined) ?? limits.outputTokens ?? 8_192;
      return { window: limits.inputTokens ? limits.inputTokens + answer : 64_000, known: !!limits.inputTokens, answer, thinking: 0 };
    }
    const known = knownModel(conn, picked.model, await readTable(conn));
    const probed = await this.contextWindowFor(picked);
    return { window: probed?.tokens ?? known.model.contextWindow, known: probed?.known ?? false, answer: known.model.maxTokens, thinking: thinkingRoom(known, levelNow(known, picked, {})) };
  }

  /** The smaller model of the same connection, for side jobs, set to think as little as it can. */
  small(choice: ModelChoice | null | undefined): ModelChoice | null {
    const picked = this.effectiveChoice(choice);
    const set = picked ? this.smallSet(picked.provider) : false;
    if (!picked || set === false) return null;
    const conn = this.connections().find((c) => c.id === picked.provider);
    const model = conn ? (set ?? smallOf(conn, picked.model)) : 'ironleaf-lite';
    // Notes kept to a model that runs here aren't sent out for the sake of a side job.
    if (!model || model === picked.model || (conn && runsAway(conn, model) && !runsAway(conn, picked.model))) return null;
    return { provider: picked.provider, model, think: 'quick' };
  }

  async setSmall(id: string, model: string | false | null): Promise<void> {
    await this.store.setSmall(id, model);
  }

  /** What the person set for a connection's side jobs, unless that model has since been taken off it. */
  private smallSet(id: string): string | false | undefined {
    const set = this.store.small(id);
    return typeof set === 'string' && !this.store.get(id)?.models.some((m) => m.id === set) ? undefined : set;
  }

  /** What Settings says of a connection's side jobs: what the person set, and the model that would do them by itself. */
  private smallView(id: string, auto: string | null): Pick<ConnectionView, 'small'> {
    const set = this.smallSet(id);
    return auto || set !== undefined ? { small: { ...(auto ? { auto } : {}), ...(set !== undefined ? { set } : {}) } } : {};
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

  /** How long a reply may go quiet before Ironleaf ends it (a setting for the checks; 2 minutes). */
  idleMs = IDLE_MS;
  /** The pause before each new try (a setting for the checks). */
  retryWaits: readonly number[] = RETRY_WAITS;

  private left: (words: string) => string = (words) => words;
  /** What is taken out of every question on its way to a model, whoever asks it (src/main/back-guard.ts). */
  keepOut(from: (words: string) => string): void {
    this.left = from;
  }

  private heard: ((q: { rules: string; given: string[]; said: string; of?: string }) => void) | null = null;
  /** Hears every question and what came of it, for where the words an AI wrote are from (src/main/parts/stood.ts). */
  hear(fn: NonNullable<typeof this.heard>): void {
    this.heard = fn;
  }

  /** Streams one reply. `onText` gets each piece of text as it arrives. */
  async stream(choice: ModelChoice | null, rules: string, turns: ChatMessageIn[], opts: StreamOpts): Promise<StreamResult> {
    const systemPrompt = this.left(rules);
    const messages = turns.map((m) => { const text = this.left(m.text); return text === m.text ? m : { ...m, text }; });
    // The AI switched off in the middle of an answer ends the answer there.
    const off = new AbortController();
    const done = onAiOff(() => aiOff() && off.abort());
    try {
      const got = await this.answer(choice, systemPrompt, messages, { ...opts, signal: AbortSignal.any([opts.signal, off.signal]) });
      this.heard?.({ rules: systemPrompt, given: messages.filter((m) => m.role !== 'assistant').map((m) => m.text), said: [got.text, ...(got.toolCalls ?? []).map((c) => c.arguments)].join('\n'), ...(opts.conversation && { of: opts.conversation }) });
      return got;
    } finally {
      done();
    }
  }

  private async answer(choice: ModelChoice | null, systemPrompt: string, messages: ChatMessageIn[], opts: StreamOpts): Promise<StreamResult> {
    // Ironleaf AI is asked whenever it is the one chosen: it says for itself when the plan or the sign-in stands in the way.
    const picked = !aiOff() && choice && this.isIronleaf(choice) ? choice : this.effectiveChoice(choice);
    if (picked?.provider === IRONLEAF_AI_ID) return this.streamIronleaf(picked.model as AiRole, systemPrompt, messages, opts);
    const problem = this.problem(choice);
    if (!picked || problem) return failed(problem ?? notSetUp(NO_CONNECTION));
    const conn = this.connections().find((c) => c.id === picked.provider)!;
    const apiKey = this.keyFor(conn)!;
    const local = isOwnServer(conn);
    const known = knownModel(conn, picked.model, await readTable(conn));
    const level = levelNow(known, picked, opts);
    // Room for the answer. A size that is only a guess never cuts it down; a real one that is nearly full is said, and
    // nothing is sent: the answer would stop after a word or two.
    const holds = await this.contextWindowFor(picked);
    const asked = answerRoom(known, opts.maxTokens ?? known.model.maxTokens, level);
    const ceiling = holds?.known ? ceilingFor(holds.tokens, sizeOf(systemPrompt, opts.tools, messages), asked) : asked;
    if (ceiling === null) return failed(tooLong(known.model.name));
    const who = this.asked(conn, known.model.name);
    const { model, reasoning } = sayLevel(known.model, level);
    const thinks = known.thinks && level !== 'off';
    const deep = level && ['high', 'xhigh', 'max'].includes(level);
    const how = {
      apiKey,
      // Kept to one try each: what went wrong decides here whether another could help.
      maxRetries: 0,
      ...(reasoning ? { reasoning } : {}),
      ...(thinks && model.api === 'openai-responses' ? { onPayload: sealThinking } : {}),
    };
    const firstWaitMs = local ? LOCAL_FIRST_WORD_MS : this.idleMs * (deep ? DEEP_WAIT : thinks ? THINKING_WAIT : 1);
    const waits = this.retryWaits.slice(0, conn.maxRetries);
    let answer = ceiling;
    let used: Usage | undefined;
    for (let tries = 0; ; tries++) {
      // The library would cut the answer down by its own count, to a single token if need be: with no size to go by, it doesn't.
      const { result: got, trouble } = await this.ask({ ...model, contextWindow: 0, maxTokens: answer }, [systemPrompt, messages, opts.tools], how, who, { signal: opts.signal, firstWaitMs, priced: known.priced, ...(opts.onText ? { onText: opts.onText } : {}) });
      // What an earlier try used is paid for too.
      used = addUsage(used, got.usage);
      const result = withUsage(got, used);
      // Once the person has read some of it, it is never started again.
      if (!trouble || result.text) return result;
      // Turned down for the length asked for alone: a shorter answer is worth more than none.
      const less = answer === ceiling ? shorterAnswer(trouble, answer) : null;
      if (less !== null && less < answer && less >= Math.min(LEAST_ANSWER, opts.maxTokens ?? LEAST_ANSWER)) {
        answer = less;
        continue;
      }
      // Nor is it asked again of a server that isn't running, or past something on the network that said no.
      const noUse = trouble.final || (result.failure!.kind === 'offline' && (local || trouble.status));
      const wait = noUse ? null : tryAgainIn(result.failure!, tries, waits);
      if (wait === null) return result;
      if (!(await pause(wait, opts.signal))) return withUsage({ text: '', ...STOPPED }, used);
    }
  }

  /** One request and what came of it; with `trouble`, everything known of why it failed. */
  private async ask(model: Model<Api>, [rules, messages, tools]: [string, ChatMessageIn[], ToolSpec[] | undefined], how: Record<string, unknown>, who: Asked, on: { signal: AbortSignal; firstWaitMs: number; priced: boolean; onText?: (delta: string) => void }): Promise<{ result: StreamResult; trouble?: Trouble & { final?: boolean } }> {
    let text = '';
    /** What the model wrote of each call's arguments, by its place in the reply (callsOf). */
    const written = new Map<number, string>();
    let usage: Usage | undefined;
    let gotFirst = false;
    let heard = Date.now();
    const idle = new AbortController();
    const signal = AbortSignal.any([on.signal, idle.signal]);
    const patience = () => (gotFirst ? this.idleMs : on.firstWaitMs);
    let timer = setTimeout(() => idle.abort(), patience());
    const waitFor = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => idle.abort(), ms);
    };
    // A keep-alive says the service is still there, and a model may be thinking; but not for ever.
    const longest = Math.max(this.idleMs * DEEP_WAIT, on.firstWaitMs);
    const { fetch, wire } = watched(() => waitFor(Math.max(0, Math.min(patience(), heard + longest - Date.now()))));
    const wrong = async (said: string, stopped?: string) => {
      if (on.signal.aborted) return { result: withUsage({ text, ...STOPPED }, usage) };
      if (idle.signal.aborted) return { result: withUsage(failed(wentQuiet({ ...who, begun: !!text }), text), usage) };
      const trouble = { ...who, ...wire, said, ...(stopped ? { stopped } : {}), begun: !!text };
      return { result: withUsage(failed(await failureOf(trouble), text), usage), trouble };
    };
    try {
      const streamSimple = await streamFor(model.api);
      const context = await contextOf(model, rules, messages, tools);
      // Gemini's adapter takes no fetch but the usual one.
      const events = streamSimple(model, context, { ...how, maxTokens: model.maxTokens, signal, ...(model.api === 'google-generative-ai' ? {} : { fetch }) });
      for await (const event of events) {
        if (event.type === 'text_delta' || event.type === 'thinking_delta' || event.type === 'toolcall_start' || event.type === 'toolcall_delta' || event.type === 'done') gotFirst = true;
        heard = Date.now();
        waitFor(patience());
        if (event.type === 'text_delta') {
          text += event.delta;
          on.onText?.(event.delta);
        } else if (event.type === 'toolcall_delta') {
          written.set(event.contentIndex, (written.get(event.contentIndex) ?? '') + event.delta);
        } else if (event.type === 'done') {
          const cutOff = event.reason === 'length';
          const toolCalls = await callsOf(event.message, written, cutOff);
          usage = usageOf(event.message.usage, on.priced);
          return { result: withUsage({ text, stopReason: cutOff ? 'length' : toolCalls.length || event.reason === 'stop' ? 'stop' : 'other', ...(toolCalls.length ? { toolCalls } : {}), replay: event.message }, usage) };
        } else if (event.type === 'error') {
          usage = usageOf(event.error.usage, on.priced);
          return await wrong(event.error.errorMessage ?? '', event.error.rawStopReason);
        }
      }
      return await wrong('The stream ended without a finish reason');
    } catch (err) {
      return await wrong(err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(timer);
    }
  }

  /** One reply from Ironleaf AI: look-ups go back as the calls they were, so the model sees what it has already done. */
  private async streamIronleaf(role: AiRole, systemPrompt: string, messages: ChatMessageIn[], opts: { signal: AbortSignal; onText?: (delta: string) => void; maxTokens?: number; tools?: ToolSpec[] }): Promise<StreamResult> {
    // Tool answers go back in the order of the calls they answer: the cloud pairs them by order. It takes the person's
    // turns, the model's and the tools', and no other's, so the app's words go as a question.
    const turns = inTurn(messages, false).map((m): ChatTurn => {
      if (m.role === 'tool') return { role: 'tool', name: m.name, content: m.isError ? `That did not work: ${m.text}` : m.text };
      if (m.role !== 'assistant') return { role: 'user', content: m.text };
      if (!m.toolCalls?.length) return { role: 'assistant', content: m.text };
      return { role: 'assistant', content: m.text, toolCalls: m.toolCalls.map((c) => ({ name: c.name, args: parseArgs(c.arguments), ...(c.signature ? { signature: c.signature } : {}) })) };
    });
    const request = { role, system: systemPrompt, messages: turns, ...(opts.maxTokens ? { maxTokens: opts.maxTokens } : {}), ...(opts.tools?.length ? { tools: opts.tools } : {}) };
    let used: Usage | undefined;
    const say = (result: StreamResult) => withUsage(result, used);
    for (let tries = 0; ; tries++) {
      const { r, quiet } = await this.askIronleaf(request, opts);
      if (r.ok) used = addUsage(used, hostedUsage(r.out.usage));
      const text = r.ok ? r.out.text : r.partial;
      let failure: Failure;
      if (r.ok) {
        // Cut off at the cap: said by the cloud, or the words used the whole of what was granted.
        const cap = r.out.maxTokens ?? opts.maxTokens;
        const cutOff = r.out.stopReason === 'length' || (r.out.stopReason === undefined && !!cap && !!r.out.usage && r.out.usage.outputTokens >= cap);
        // The cloud hands a call's arguments over already read, so there is no telling whether the last one was finished.
        const toolCalls = r.out.toolCalls?.map((c, i, all) => (cutOff && i === all.length - 1 ? { ...c, cut: true as const } : c));
        // No word that it was done: part of the answer may be missing.
        if (toolCalls?.length || cutOff || r.out.done !== false) return say({ text, stopReason: cutOff ? 'length' : 'stop', ...(toolCalls?.length ? { toolCalls } : {}) });
        failure = dropped({ from: IRONLEAF_AI_NAME, begun: !!text });
      } else if (quiet) return say(failed(wentQuiet({ from: IRONLEAF_AI_NAME, begun: !!text }), text));
      else if (r.code === 'aborted' || opts.signal.aborted) return say({ text, ...STOPPED });
      else failure = hostedFailure(r);
      // The allowance is used: a question is still answered, from the notes it matches, with no tools.
      if (!r.ok && r.code === 'ai_allowance_used' && r.lane === 'after-hours' && role === 'ironleaf-lite' && opts.tools?.length && !text) return say({ ...failed(failure), plain: true });
      // Once the person has read some of it, it is never started again; nor is it asked again of a cloud that is busy and doesn't say for how long.
      const wait = text || (failure.kind === 'busy' && !failure.retryAfter) ? null : tryAgainIn(failure, tries, this.retryWaits.slice(0, 1));
      if (wait === null) return say(failed(failure, text));
      if (!(await pause(wait, opts.signal))) return say({ text: '', ...STOPPED });
    }
  }

  /** One request to Ironleaf AI. A reply that goes quiet is ended, as a connected model's is: no one is left waiting on nothing. */
  private async askIronleaf(request: Parameters<IronleafAiService['chat']>[0], opts: { signal: AbortSignal; onText?: (delta: string) => void }): Promise<{ r: Awaited<ReturnType<IronleafAiService['chat']>>; quiet: boolean }> {
    const idle = new AbortController();
    let timer = setTimeout(() => idle.abort(), this.idleMs);
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => idle.abort(), this.idleMs);
    };
    try {
      const r = await this.ironleaf!.chat(request, { signal: AbortSignal.any([opts.signal, idle.signal]), onText: (d) => (alive(), opts.onText?.(d)), onEvent: alive });
      return { r, quiet: idle.signal.aborted && !opts.signal.aborted };
    } finally {
      clearTimeout(timer);
    }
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
    const result = await this.stream({ provider: connectionId, model: modelId }, 'Reply with the single word OK.', [{ role: 'user', text: 'Reply OK.' }], { signal: AbortSignal.timeout(isOwnServer(conn) ? LOCAL_FIRST_WORD_MS : 60_000), maxTokens: 256 });
    if (result.error) return { ok: false, words: result.error };
    if (conn.kind === 'ollama') void this.contextWindowFor({ provider: connectionId, model: modelId });
    return { ok: true, words: `${conn.name} answered${result.text.trim() ? `: “${result.text.trim().slice(0, 40)}”` : '.'}` };
  }
}
