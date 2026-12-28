// The shapes Ironleaf's models share (no model library is loaded for these).
import type { AiPlace } from '../../shared/biz-local-ai';

export type ApiFormat = 'openai-completions' | 'openai-responses' | 'anthropic-messages' | 'google-generative-ai';
/** What a connection is to: one of the named providers, a local Ollama, or any OpenAI-compatible address. */
export type ConnectionKind = 'anthropic' | 'openai' | 'google' | 'ollama' | 'custom' | 'ironleaf';
export type ThinkingKey = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
/** How hard a model thinks, as a person chooses it. Each model's own levels stand behind the three. */
export type Think = 'quick' | 'normal' | 'deep';
/** The model's own level each of the three stands for. No `normal`: the model decides that for itself. */
export interface ThinkChoices {
  quick: ThinkingKey;
  normal?: ThinkingKey;
  deep: ThinkingKey;
}

export interface ModelChoice {
  provider: string;
  model: string;
  /** How hard it thinks (missing: normal). */
  think?: Think;
  reasoning?: ThinkingKey;
}

/** A tool the model asked to use: its id (to answer), name and arguments as the JSON text the model wrote. */
export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
  /** The model service's own mark on the call, sent back with it (Ironleaf AI). */
  signature?: string;
  /** The model was cut off while writing this call. `arguments` holds only what it had got to: never run it. */
  cut?: true;
}

/** A tool offered to the model: what it does, and its arguments as a JSON Schema object. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** A picture the person attached, for a model that sees pictures (base64). */
export interface ChatImage {
  mediaType: string;
  data: string;
  name?: string;
}

/**
 * A message of the conversation. An answer that used tools carries its calls, and `replay` (whatever the model service
 * needs to send it back exactly: reasoning it must see again in the next step); a tool's answer names its call. An `app`
 * message is a word from Ironleaf itself part-way through an answer (few steps left, nothing was changed). After a
 * question or a tool's answer, a model that takes the app's own messages gets it as one. Any other model, and any model
 * straight after an answer, gets it as a question that opens by saying it is from the app.
 */
export type ChatMessageIn =
  | { role: 'user'; text: string; images?: ChatImage[] }
  | { role: 'assistant'; text: string; toolCalls?: ToolCall[]; replay?: unknown }
  | { role: 'tool'; callId: string; name: string; text: string; isError?: boolean }
  | { role: 'app'; text: string };

/** Why a request came to nothing or stopped short: told apart so the app can act on it, in words a person can use. */
export interface Failure {
  /**
   * key: refused, or missing. credit: the account has no money left. limit: an allowance or a spending cap is used up.
   * busy: too many requests, or a service with too much on. offline: no way through to the service. too-long: more than
   * the model holds. refused: the model declined. model: the chosen model is gone, or can't be used. other: see `detail`.
   */
  kind: 'key' | 'credit' | 'limit' | 'busy' | 'offline' | 'too-long' | 'refused' | 'model' | 'other';
  /**
   * The closer reason, where it changes what to do next. fault: the service broke. quiet: nothing came for too long.
   * cut-off: the connection dropped part-way through. no-tools: this model can't use tools, so ask it without them.
   * not-set-up: no connection has been added yet.
   */
  detail?: 'fault' | 'quiet' | 'cut-off' | 'no-tools' | 'not-set-up';
  /** What happened and what to do next. Never a code, JSON or the service's raw message. */
  words: string;
  /** Where to put it right: a web address (`https://…`), or a page of Settings (`settings:models`, `settings:account`). */
  link?: { label: string; place: string };
  /** Seconds to wait before asking again, when the service said. */
  retryAfter?: number;
}

/** What a request used, in tokens. `in` is everything sent, `cached` the part of it the service still had from before;
 *  `out` is everything written, thinking included. `cost` is there only when the price is known for certain: in US
 *  dollars (`currency: 'USD'`), or for Ironleaf AI in the plan's own credits (`currency: 'credits'`). */
export interface Usage {
  in: number;
  out: number;
  cached?: number;
  cost?: number;
  currency?: string;
}

export interface StreamResult {
  text: string;
  /** `length`: cut off by its length limit. It can come with `toolCalls`, the unfinished one marked `cut`. */
  stopReason: 'stop' | 'length' | 'error' | 'aborted' | 'other';
  /** The same words as `failure.words`. */
  error?: string;
  failure?: Failure;
  /** What this one request used, every try of it counted; addUsage() (usage.ts) adds up an answer's steps. */
  usage?: Usage;
  /** It would answer without tools: Ironleaf AI's free questions, once the month's allowance is used. */
  plain?: boolean;
  /** Tools the model asked to use before it answers (empty or missing: this is the answer). */
  toolCalls?: ToolCall[];
  /** The answer as the model service needs it back, if the conversation goes on from it (ChatMessageIn). */
  replay?: unknown;
}

export interface ConnectionView {
  id: string;
  name: string;
  kind: ConnectionKind;
  api: ApiFormat;
  host: string;
  baseURL: string;
  /** Whether the address is the person's to change (a local server or an OpenAI-compatible service). */
  editableURL: boolean;
  /** The connection's key: typed in Ironleaf, not needed (a local server), missing, or none at all (Ironleaf AI
   *  works through the person's account: no key on this PC). */
  key: 'here' | 'missing' | 'not-needed' | 'account';
  /** Its AI runs on this PC or a private network, going by its address, and which of the two. */
  local?: boolean;
  place?: AiPlace;
  /** The model that does its side jobs (titles, summaries, properties). `auto`: the one Ironleaf uses by itself, when it
   *  has a small one. `set`: what the person chose instead: one of its models, or false for the chat's own. */
  small?: { auto?: string; set?: string | false };
  /** `think`: what quick, normal and deep mean for it (missing: it can't be told how hard to think). `away`: it runs on
   *  Ollama's own servers, though it is asked through an Ollama here. */
  models: { id: string; name: string; levels: ThinkingKey[]; think?: ThinkChoices; away?: true; images?: boolean; contextWindow?: number; contextKnown?: boolean }[];
}

export interface ProvidersView {
  connections: ConnectionView[];
  /** Speech-to-text: the connection and model that write down what was said; null when none is chosen. */
  transcription: { connection: string; model: string } | null;
  /** The one chosen for speech-to-text is gone, in words: nothing is written down until another is chosen. */
  transcriptionGone?: string;
}
