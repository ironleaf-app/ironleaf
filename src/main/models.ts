// The model seam: every AI feature asks through this (src/main/ai.ts), and the person's own connections answer it
// (src/main/providers/index.ts).

import type { ChatMessageIn, Failure, ModelChoice, ProvidersView, StreamResult, Think, ToolSpec } from './providers/types';
import type { ConnectionInput, RemoteModel, TranscriptionChoice } from './providers/connections';
import type { Destination } from '../shared/sensitivity';
import type { SpeechHere } from './speech';

export interface StreamOptions {
  signal: AbortSignal;
  onText?: (delta: string) => void;
  maxTokens?: number;
  /** Tools the model may ask to use (the chat's notes and folders tools). */
  tools?: ToolSpec[];
  /** One question's id, the same for each round of its tools. */
  conversation?: string;
  /** How hard to think. Left out: the person's own setting, else the model's normal. */
  think?: Think;
}

/** What the rest of Ironleaf needs from its models, wherever they come from. */
export interface ModelsService {
  start(): Promise<void>;
  stop(): void;
  onChange(fn: () => void): () => void;
  view(): ProvidersView;
  /** The model that answers: the person's own choice, or the first that can for someone who never chose. Null when the
   *  one they chose is gone: another is never put in its place. */
  effectiveChoice(choice: ModelChoice | null | undefined): ModelChoice | null;
  /** Why nothing can be asked with this choice (gone, no key, nothing set up), or null when it can be. */
  problem?(choice: ModelChoice | null | undefined): Failure | null;
  stream(choice: ModelChoice | null, systemPrompt: string, messages: ChatMessageIn[], opts: StreamOptions): Promise<StreamResult>;
  /** What is taken out of every question on its way to a model (src/main/back-guard.ts). */
  keepOut?(from: (words: string) => string): void;
  /** Hears every question and its answer (src/main/parts/stood.ts). */
  hear?(fn: (q: { rules: string; given: string[]; said: string; of?: string }) => void): void;
  test(connectionId: string, modelId: string): Promise<{ ok: boolean; words: string }>;
  /** Whether Ironleaf keeps the keys (it does: the person's own, in the KeyStore). */
  readonly ownKeys: boolean;
  /** The person's connections: added, changed and removed in Settings › AI. */
  addConnection?(input: ConnectionInput): Promise<string>;
  updateConnection?(id: string, patch: Partial<Pick<ConnectionInput, 'name' | 'baseURL' | 'models' | 'noAuth' | 'api'>>): Promise<void>;
  removeConnection?(id: string): Promise<void>;
  setKey?(id: string, key: string | null): Promise<void>;
  listRemote?(id: string): Promise<RemoteModel[]>;
  /** Speech-to-text through a connection the person chose: which, whether it is ready, and one piece written down. */
  setTranscription?(choice: TranscriptionChoice | null): Promise<void>;
  transcribeStatus?(): { ready: boolean; route: string; provider?: string; error?: string; setUp?: boolean };
  /** Speech written down on this PC (src/main/speech): the model fetched, stopped and taken off from Settings › AI. */
  useSpeechHere?(here: SpeechHere): void;
  /** Where sound goes to be written down: 'here' only when what is chosen runs on this very computer. */
  speechTo?(): Destination;
  transcribe?(audio: Uint8Array, mime: string, hints?: string[], opts?: { signal?: AbortSignal; language?: string; purpose?: 'dictation' | 'meeting' }): Promise<unknown>;
  /** How much the chosen model holds, whether that is known or a careful guess, the most it should be asked to write, and
   *  how much of that its thinking may take on top of an answer. roomLeft() (providers/room.ts) says what that leaves. */
  room(choice: ModelChoice | null | undefined): Promise<{ window: number; known: boolean; answer: number; thinking: number }>;
  /** The smaller model of the same connection, for side jobs; null when there is none, or the person switched it off: the
   *  chat's own model does them. */
  small(choice: ModelChoice | null | undefined): ModelChoice | null;
  /** Sets the model that does a connection's side jobs: one of its own, false for the chat's, or null to leave it to Ironleaf. */
  setSmall?(connectionId: string, model: string | false | null): Promise<void>;
  /** Real context window (in tokens) for a chosen model; probes Ollama with a 2 s timeout when applicable. */
  contextWindowFor?(choice: ModelChoice | null | undefined): Promise<{ tokens: number; known: boolean } | null>;
  /** Refreshes cached Ollama context windows in the background for Settings › AI. */
  refreshLocalWindows?(): void;
}
