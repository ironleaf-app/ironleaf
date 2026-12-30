// Dictation (overhauled for live feedback, <=8 s streaming cuts, spoken commands, Tidy and universal targets):
// works in a note, a task, the side chat, quick capture and any text box. Audio goes through Ironleaf AI (when
// on a plan), the person's own speech connection, or Windows voice typing on its own (private notes keep Windows
// voice typing so their words gain no new recipient).

import { useSyncExternalStore } from 'react';
import {
  applyScratchCommand,
  b64Of,
  boostSamples,
  cleanDictation,
  dedupeBoundary,
  dictateInitial,
  dictateStep,
  DICTATE_BEFORE_MS, DICTATE_TUNING,
  ensureMacrons,
  findQuietestCut,
  stopBetween,
  formatDictatedInsert,
  OrderedLandQueue,
  pcm16Of,
  type DictateState,
  type TidyMode,
} from '../../../shared/dictate';
import { downsample, encodeWav, micWords } from '../../../shared/recorder';
import { typingIn } from '../editor/onPage';
import { errorMessage } from './errors';
import { vaultSpeechNames } from './speechNames';
import { editorFor, getWorkspace } from '../state/layout';
import { activeTab } from '../state/workspace';
import { prefs, toast } from '../state/store';

export interface DictationHeard {
  hearing: 'service' | 'windows';
  ready: boolean;
  route: string;
  live: string;
  words?: string;
}

export interface DictateApi {
  start(): Promise<{ started: boolean; words?: string }>;
  status(note?: string | null): Promise<DictationHeard>;
  prepare(): Promise<unknown>;
  hear(audio: Uint8Array, mime: string, words?: string[]): Promise<{ text: string } | { error: string }>;
  chunk(request: { op: 'begin' | 'chunk' | 'end'; id?: string; route?: string; hear?: string; accent?: string; words?: string[]; audio?: string; last?: boolean }): Promise<
    { partial?: string; final?: string; id?: string; rate?: number; provider?: string } | { error: string }
  >;
  tidy?(text: string, mode: TidyMode): Promise<{ text: string } | { error: string }>;
}

const mainApi = (): DictateApi => window.nv.dictation;
/** Quick capture's own window dictates through its own channels, heard the same way. */
export const captureApi = (): DictateApi => ({
  start: () => window.nv.capture.dictate(),
  status: () => window.nv.capture.dictateStatus(),
  prepare: () => window.nv.capture.dictatePrepare(),
  hear: (audio, mime, words) => window.nv.capture.dictateHear(audio, mime, words),
  chunk: (request) => window.nv.capture.dictateChunk(request),
  tidy: (text, mode) => window.nv.capture.dictateTidy(text, mode),
});

/** Where the words land: one tail partials/placeholders stream into, plus undo-friendly scratch & Tidy replacement. */
export interface DictateTarget {
  focus(): void;
  show(text: string): void;
  land(text: string, opts?: { vocabulary?: readonly string[] }): void;
  drop(): void;
  scratchLast?(): boolean;
  replaceSession?(next: string): boolean;
  notePath?: string | null;
}

/** A note's editor: CodeMirror dispatch keeps spacing right on both sides, shows a faint live tail, and keeps undo whole. */
/** A full stop owed to the piece before goes hard against its last word, over the space left after it. */
const stopAt = (text: string, doc: string, at: number): number => (/^[.,!?;:]/.test(text) && doc[at - 1] === ' ' ? at - 1 : at);

export function editorTarget(
  getView: () => { dispatch(spec: unknown): void; state: { selection: { main: { head: number } }; doc: { toString(): string } } } | null,
  focus: () => void,
  notePath?: string | null,
): DictateTarget {
  let tail: { from: number; len: number } | null = null;
  const landedSpans: { from: number; to: number }[] = [];
  let sessionStart: number | null = null;
  let sessionEnd: number | null = null;

  const view = () => getView();

  const startTail = (): boolean => {
    const v = view();
    if (!v) return false;
    // A note just opened, its caret never placed: the words go on a line of their own at its end, never on top of its
    // properties or its first line.
    const doc = v.state.doc.toString();
    const props = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(doc)?.[0].length ?? 0;
    const placed = !doc.trim() || v.state.selection.main.head > props;
    focus();
    if (!placed && !/\n$/.test(doc)) v.dispatch({ changes: { from: doc.length, to: doc.length, insert: '\n\n' } });
    const head = placed ? v.state.selection.main.head : v.state.doc.toString().length;
    tail = { from: head, len: 0 };
    if (sessionStart === null) sessionStart = head;
    return true;
  };

  const put = (text: string, final: boolean, vocabulary?: readonly string[]): void => {
    if (!tail && !startTail()) return;
    const v = view();
    if (!v || !tail) return;
    const doc = v.state.doc.toString();
    const at = Math.max(0, Math.min(tail.from, doc.length));
    const to = Math.max(at, Math.min(at + tail.len, doc.length));
    const from = final ? stopAt(text, doc, at) : at;
    const before = doc.slice(0, from);
    const after = doc.slice(to);
    const insert = final ? formatDictatedInsert(text, before, after, { vocabulary }) : formatDictatedInsert(text, before, after, { forceTerminalStop: true });
    v.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
    if (final) {
      if (insert) {
        landedSpans.push({ from, to: from + insert.length });
        sessionEnd = from + insert.length;
      }
      tail = null;
    } else {
      tail = { from, len: insert.length };
    }
  };

  return {
    notePath: notePath ?? null,
    focus,
    show: (text) => put(text, false),
    land: (text, opts) => put(text, true, opts?.vocabulary),
    drop: () => {
      const v = view();
      if (v && tail) {
        const docLen = v.state.doc.toString().length;
        const from = Math.max(0, Math.min(tail.from, docLen));
        const to = Math.max(from, Math.min(from + tail.len, docLen));
        if (to > from) v.dispatch({ changes: { from, to, insert: '' }, selection: { anchor: from } });
      }
      tail = null;
    },
    scratchLast: () => {
      const v = view();
      const last = landedSpans.pop();
      if (!v || !last) return false;
      const docLen = v.state.doc.toString().length;
      const from = Math.max(0, Math.min(last.from, docLen));
      const to = Math.max(from, Math.min(last.to, docLen));
      v.dispatch({ changes: { from, to, insert: '' }, selection: { anchor: from } });
      sessionEnd = landedSpans.length ? landedSpans[landedSpans.length - 1].to : sessionStart;
      return true;
    },
    replaceSession: (next: string) => {
      const v = view();
      if (!v || sessionStart === null || sessionEnd === null) return false;
      const doc = v.state.doc.toString();
      const from = Math.max(0, Math.min(sessionStart, doc.length));
      const to = Math.max(from, Math.min(sessionEnd, doc.length));
      const before = doc.slice(0, from);
      const after = doc.slice(to);
      const insert = formatDictatedInsert(next, before, after, { forceTerminalStop: true });
      v.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
      sessionEnd = from + insert.length;
      landedSpans.length = 0;
      landedSpans.push({ from, to: sessionEnd });
      return true;
    },
  };
}

/** A field (the chat box, quick capture, task input, any textarea/input): spaces right on both sides, undo stays whole. */
export function fieldTarget(el: HTMLTextAreaElement | HTMLInputElement, set?: (value: string) => void): DictateTarget {
  let tail: { from: number; len: number } | null = null;
  const landedSpans: { from: number; to: number }[] = [];
  let sessionStart: number | null = null;
  let sessionEnd: number | null = null;

  const notifyValue = (value: string) => {
    if (set) {
      set(value);
      return;
    }
    // Controlled React inputs/textareas outside our explicit callers: trigger native setter + input event.
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const startTail = (): void => {
    el.focus();
    const at = el.selectionStart ?? el.value.length;
    tail = { from: at, len: 0 };
    if (sessionStart === null) sessionStart = at;
  };

  const put = (text: string, final: boolean, vocabulary?: readonly string[]): void => {
    if (!tail) startTail();
    if (!tail) return;
    const cur = el.value;
    const at = Math.max(0, Math.min(tail.from, cur.length));
    const to = Math.max(at, Math.min(at + tail.len, cur.length));
    const from = final ? stopAt(text, cur, at) : at;
    const before = cur.slice(0, from);
    const after = cur.slice(to);
    const insert = final ? formatDictatedInsert(text, before, after, { vocabulary }) : formatDictatedInsert(text, before, after, { forceTerminalStop: true });
    el.focus();
    el.setRangeText(insert, from, to, 'end');
    notifyValue(el.value);
    if (final) {
      if (insert) {
        landedSpans.push({ from, to: from + insert.length });
        sessionEnd = from + insert.length;
      }
      tail = null;
    } else {
      tail = { from, len: insert.length };
    }
  };

  return {
    focus: () => el.focus(),
    show: (text) => put(text, false),
    land: (text, opts) => put(text, true, opts?.vocabulary),
    drop: () => {
      if (!tail) return;
      const cur = el.value;
      const from = Math.max(0, Math.min(tail.from, cur.length));
      const to = Math.max(from, Math.min(from + tail.len, cur.length));
      if (to > from) {
        el.setRangeText('', from, to, 'start');
        notifyValue(el.value);
      }
      tail = null;
    },
    scratchLast: () => {
      const last = landedSpans.pop();
      if (!last) return false;
      const cur = el.value;
      const from = Math.max(0, Math.min(last.from, cur.length));
      const to = Math.max(from, Math.min(last.to, cur.length));
      el.setRangeText('', from, to, 'start');
      notifyValue(el.value);
      sessionEnd = landedSpans.length ? landedSpans[landedSpans.length - 1].to : sessionStart;
      return true;
    },
    replaceSession: (next: string) => {
      if (sessionStart === null || sessionEnd === null) return false;
      const cur = el.value;
      const from = Math.max(0, Math.min(sessionStart, cur.length));
      const to = Math.max(from, Math.min(sessionEnd, cur.length));
      const before = cur.slice(0, from);
      const after = cur.slice(to);
      const insert = formatDictatedInsert(next, before, after, { forceTerminalStop: true });
      el.focus();
      el.setRangeText(insert, from, to, 'end');
      notifyValue(el.value);
      sessionEnd = from + insert.length;
      landedSpans.length = 0;
      landedSpans.push({ from, to: sessionEnd });
      return true;
    },
  };
}

/** Finds whatever text box or note editor is currently focused, so dictation works everywhere (notes, tasks, chat, forms). */
export function activeDictationTarget(): { target: DictateTarget; notePath: string | null } | null {
  const el = document.activeElement as HTMLElement | null;
  if (el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|search|email|url|tel|)$/i.test(el.type)))) {
    const input = el as HTMLTextAreaElement | HTMLInputElement;
    if (!input.readOnly && !input.disabled) return { target: fieldTarget(input), notePath: null };
  }
  const tab = activeTab(getWorkspace());
  if (tab?.type === 'note' && tab.path) {
    const editor = editorFor(tab.id);
    if (editor) return { target: editorTarget(typingIn(() => editor.view()), () => editor.focus(), tab.path), notePath: tab.path };
  }
  return null;
}

const WORDS: Record<DictateState['phase'], string> = { listening: 'Listening…', hearing: 'Hearing…', writing: 'Writing…', ended: '' };

// ── Live dictation UI store (for DictationBar.tsx) ───────────────────────────────────────────────────────────────────

export type DictationUiPhase = 'idle' | 'starting' | 'listening' | 'hearing' | 'writing' | 'paused' | 'done' | 'error';

export interface DictationTidyState {
  status: 'idle' | 'working' | 'ready' | 'error';
  mode: TidyMode | null;
  original: string;
  result: string;
  error: string | null;
}

export interface DictationUiState {
  active: boolean;
  phase: DictationUiPhase;
  startedAt: number;
  pausedMs: number;
  pausedAt: number | null;
  preview: string;
  landedText: string;
  failedCount: number;
  error: string | null;
  route: string;
  canTidy: boolean;
  tidy: DictationTidyState;
}

const IDLE_TIDY: DictationTidyState = { status: 'idle', mode: null, original: '', result: '', error: null };
const IDLE_UI: DictationUiState = {
  active: false,
  phase: 'idle',
  startedAt: 0,
  pausedMs: 0,
  pausedAt: null,
  preview: '',
  landedText: '',
  failedCount: 0,
  error: null,
  route: '',
  canTidy: false,
  tidy: IDLE_TIDY,
};

let uiState: DictationUiState = IDLE_UI;
const uiListeners = new Set<() => void>();
const WAVE_BARS = 32;
let waveLevels: number[] = new Array(WAVE_BARS).fill(0);

function emitUi(patch: Partial<DictationUiState>): void {
  uiState = { ...uiState, ...patch };
  for (const fn of uiListeners) fn();
}

export function useDictation(): DictationUiState {
  return useSyncExternalStore(
    (fn) => {
      uiListeners.add(fn);
      return () => uiListeners.delete(fn);
    },
    () => uiState,
  );
}

/** Live waveform amplitudes (0..1, newest at end), read on animation frames without re-rendering React. */
export function dictationLevelsNow(): readonly number[] {
  return waveLevels;
}

export function dictationElapsedMs(s: DictationUiState, now = Date.now()): number {
  if (!s.startedAt) return 0;
  const end = s.pausedAt ?? now;
  return Math.max(0, end - s.startedAt - s.pausedMs);
}

interface ActiveSession {
  stop: (mode?: 'done' | 'cancel') => void;
  pause: () => void;
  resume: () => void;
  retryFailed: () => Promise<void>;
  target: DictateTarget;
  api: DictateApi;
  canTidy: boolean;
}

let active: ActiveSession | null = null;
let lastFinished: { target: DictateTarget; api: DictateApi; landedText: string } | null = null;

export function isDictating(): boolean {
  return active !== null;
}

export function pauseDictation(): void {
  active?.pause();
}

export function resumeDictation(): void {
  active?.resume();
}

export function finishDictation(): void {
  if (!active) return;
  const s = active;
  active = null;
  s.stop('done');
}

export function cancelDictation(): void {
  if (!active) {
    dismissDictation();
    return;
  }
  const s = active;
  active = null;
  s.stop('cancel');
}

export function retryDictation(): void {
  void active?.retryFailed();
}

export function dismissDictation(): void {
  lastFinished = null;
  waveLevels = new Array(WAVE_BARS).fill(0);
  emitUi(IDLE_UI);
}

export async function runTidyDictation(mode: TidyMode): Promise<void> {
  const ctx = lastFinished;
  const original = uiState.landedText.trim();
  if (!ctx || !original || !ctx.api.tidy) {
    emitUi({ tidy: { status: 'error', mode, original, result: '', error: 'Connect an AI model in Settings › AI to tidy dictation.' } });
    return;
  }
  emitUi({ tidy: { status: 'working', mode, original, result: '', error: null } });
  try {
    const res = await ctx.api.tidy(original, mode);
    if ('error' in res) {
      emitUi({ tidy: { status: 'error', mode, original, result: '', error: errorMessage(res.error) } });
      return;
    }
    emitUi({ tidy: { status: 'ready', mode, original, result: res.text, error: null } });
  } catch (err) {
    emitUi({ tidy: { status: 'error', mode, original, result: '', error: errorMessage(err) } });
  }
}

export function keepTidyDictation(): void {
  const ctx = lastFinished;
  const tidied = uiState.tidy.result.trim();
  if (ctx && tidied && ctx.target.replaceSession?.(tidied)) {
    toast('Dictation tidied.');
  }
  dismissDictation();
}

export function discardTidyDictation(): void {
  emitUi({ tidy: IDLE_TIDY });
}

// ── Dictation entry point ────────────────────────────────────────────────────────────────────────────────────────────

export interface DictatePrefs {
  meetingMic: string;
  dictationClean: boolean;
}

export type DictateEventKind = 'phase' | 'note' | 'error' | 'info';
export interface DictateEvent {
  kind: DictateEventKind;
  words: string | null;
}

export async function dictate(
  target: DictateTarget,
  onState?: (words: string | null) => void,
  api?: DictateApi,
  opts?: { windowsOnly?: boolean; prefs?: DictatePrefs; notify?: (words: string) => void; onEvent?: (e: DictateEvent) => void },
): Promise<{ stop: () => void } | null> {
  if (active) {
    finishDictation();
    return null;
  }
  const say = (kind: DictateEventKind, words: string | null) => {
    const said = kind === 'error' && words ? errorMessage(words) : words;
    opts?.onEvent?.({ kind, words: said });
    onState?.(said);
  };
  const talk = api ?? mainApi();
  const heardPrefs = opts?.prefs ?? { meetingMic: prefs().meetingMic, dictationClean: prefs().dictationClean };
  const notify = opts?.notify ?? toast;
  let status: DictationHeard | null = null;
  // A private note keeps Windows voice typing exactly as today: its words gain no new recipient.
  if (!opts?.windowsOnly) {
    try {
      status = await talk.status(target.notePath);
    } catch {
      status = null;
    }
  }
  if (!status || status.hearing !== 'service' || !status.ready) {
    try {
      target.focus();
      const result = await talk.start();
      if (!result.started) say('error', result.words ?? 'Windows voice typing did not open. Press Windows key + H to start it.');
      else say('phase', null);
    } catch (err) {
      say('error', errorMessage(err));
    }
    return null;
  }

  lastFinished = null;
  waveLevels = new Array(WAVE_BARS).fill(0);
  emitUi({
    active: true,
    phase: 'starting',
    startedAt: Date.now(),
    pausedMs: 0,
    pausedAt: null,
    preview: '',
    landedText: '',
    failedCount: 0,
    error: null,
    route: status.route,
    canTidy: !opts?.windowsOnly && !!talk.tidy,
    tidy: IDLE_TIDY,
  });
  say('phase', 'Getting ready…');

  const session = await startHeard(target, say, talk, status, heardPrefs, notify, !opts?.windowsOnly).catch((err: unknown) => {
    const msg = errorMessage(err);
    say('error', msg);
    emitUi({ active: false, phase: 'error', error: msg });
    return null;
  });
  if (!session) {
    setTimeout(() => say('phase', null), 6000);
    return null;
  }
  active = session;
  return {
    stop: () => {
      if (active === session) active = null;
      session.stop('done');
    },
  };
}

async function startHeard(
  target: DictateTarget,
  say: (kind: DictateEventKind, words: string | null) => void,
  api: DictateApi,
  status: DictationHeard,
  heardPrefs: DictatePrefs,
  notify: (words: string) => void,
  allowVocabularyAndTidy: boolean,
): Promise<ActiveSession | null> {
  let core: DictateState = dictateInitial();
  let ended = false;
  let paused = false;
  let pausedAt: number | null = null;
  let pausedMs = 0;
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let proc: ScriptProcessorNode | null = null;
  const pre: { at: number; data: Float32Array }[] = [];
  let segment: Float32Array[] | null = null;
  let live: { id: string; rate: number } | null = null;
  let chain: Promise<void> = Promise.resolve();
  let liveAcc: number[] = [];

  const queue = new OrderedLandQueue();
  let nextSeq = 0;
  let inFlight = 0;
  let landedSoFar = '';
  let lastLandedChunk = '';
  let lastWavePush = 0;
  /** When the last piece was cut, so the next one's run-up never repeats its last word. */
  let lastCutAt = -Infinity;
  /** Pieces cut while the person was still talking: their last full stop waits to see how the next one begins. */
  const softCuts = new Set<number>();
  let stopOwed = false;
  const vocabulary = allowVocabularyAndTidy ? vaultSpeechNames({ note: target.notePath ?? null }) : [];

  const updatePhaseUi = () => {
    if (ended) return;
    const phase: DictationUiPhase = paused
      ? 'paused'
      : inFlight > 0
        ? 'writing'
        : core.phase === 'hearing'
          ? 'hearing'
          : 'listening';
    emitUi({
      phase,
      pausedAt,
      pausedMs,
      failedCount: queue.failedChunks().length,
      landedText: landedSoFar,
    });
  };

  const payStop = () => {
    if (stopOwed) target.land('.', { vocabulary });
    stopOwed = false;
  };

  const landOrdered = (pieces: { seq: number; text: string }[]) => {
    for (const { seq, text: rawPiece } of pieces) {
      const { text: afterScratch, scratchPrevious } = applyScratchCommand(rawPiece);
      for (let i = 0; i < scratchPrevious; i++) {
        target.scratchLast?.();
      }
      const deduped = dedupeBoundary(lastLandedChunk, afterScratch);
      const cleaned = cleanDictation(ensureMacrons(deduped), { vocabulary, clean: heardPrefs.dictationClean });
      if (!cleaned) continue;
      target.drop();
      const soft = softCuts.delete(seq) && /[^.]\.$/.test(cleaned);
      const words = soft ? cleaned.slice(0, -1) : cleaned;
      const lead = stopOwed ? stopBetween(words) : '';
      stopOwed = soft;
      target.land(`${lead}${words}`, { vocabulary });
      lastLandedChunk = cleaned;
      landedSoFar = landedSoFar ? `${landedSoFar}${lead || ' '}${words}` : words;
      emitUi({ preview: cleaned, landedText: landedSoFar, error: null });
    }
  };

  const sendWav = async (seq: number, wav: Uint8Array): Promise<void> => {
    inFlight++;
    updatePhaseUi();
    try {
      const made = await api.hear(wav, 'audio/wav', vocabulary.length ? vocabulary : undefined);
      if ('error' in made) throw new Error(made.error);
      const landed = queue.resolve(seq, made.text || '');
      landOrdered(landed);
      if (queue.failedChunks().length === 0) emitUi({ error: null, failedCount: 0 });
    } catch (err) {
      const msg = errorMessage(err);
      queue.fail(seq, wav, msg);
      say('error', msg);
      emitUi({ error: msg, failedCount: queue.failedChunks().length });
    } finally {
      inFlight = Math.max(0, inFlight - 1);
      if (!ended) {
        if (core.phase === 'writing' && inFlight === 0) {
          core = { ...core, phase: 'listening', partial: '' };
          say('phase', WORDS.listening);
        }
        updatePhaseUi();
      }
    }
  };

  const commitChunks = (chunks: Float32Array[], splitAtQuiet: boolean, soft = false): Float32Array[] => {
    let length = 0;
    for (const c of chunks) length += c.length;
    if (!length) return [];
    const all = new Float32Array(length);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.length;
    }
    const rate = audio?.sampleRate || 48000;
    const down = downsample(all, rate, 16000);
    let sendSlice = down;
    let carryBack: Float32Array[] = [];
    if (splitAtQuiet && down.length > 16000 * 2) {
      const cutAt = findQuietestCut(down, 16000, 0.25, 1.8);
      sendSlice = down.subarray(0, Math.min(down.length, cutAt));
      const carryStart = cutAt;
      if (carryStart < down.length) {
        // Carry in original sample rate by converting cut ratio back.
        const ratio = carryStart / down.length;
        const origFrom = Math.floor(all.length * ratio);
        carryBack = [all.subarray(origFrom)];
      }
    }
    const samples = boostSamples(sendSlice);
    const wav = encodeWav(samples, 16000);
    const seq = nextSeq++;
    if (soft || splitAtQuiet) softCuts.add(seq);
    void sendWav(seq, wav);
    return carryBack;
  };

  const finishTurn = async (chunks: Float32Array[], forcedMaxCut: boolean, soft = false): Promise<void> => {
    if (live && !forcedMaxCut) {
      const { id } = live;
      const rest = liveAcc;
      liveAcc = [];
      inFlight++;
      updatePhaseUi();
      try {
        const made = await api.chunk({ op: 'chunk', id, audio: rest.length ? b64Of(pcm16Of(Float32Array.from(rest))) : '', last: true });
        if ('error' in made) throw new Error(made.error);
        const seq = nextSeq++;
        landOrdered(queue.resolve(seq, made.final || made.partial || ''));
      } catch (err) {
        const msg = errorMessage(err);
        say('error', msg);
        emitUi({ error: msg });
      } finally {
        inFlight = Math.max(0, inFlight - 1);
        updatePhaseUi();
      }
      return;
    }
    const carry = commitChunks(chunks, forcedMaxCut, soft);
    if (forcedMaxCut && !ended && !paused && carry.length) {
      // Immediately keep hearing the continuous stream without dropping a beat.
      segment = carry;
      const now = performance.now();
      core = { ...core, phase: 'hearing', segmentAt: now, lastVoiceAt: now };
      updatePhaseUi();
    }
  };

  const dispatch = (event: Parameters<typeof dictateStep>[1]): void => {
    if (ended) return;
    const before = core.phase;
    const isMaxCut =
      event.type === 'level' &&
      core.phase === 'hearing' &&
      core.segmentAt !== null &&
      event.at - core.segmentAt >= DICTATE_TUNING.maxSegmentMs &&
      event.at - (core.lastVoiceAt ?? event.at) < DICTATE_TUNING.endSilenceMs;

    const quietFor = event.type === 'level' ? event.at - (core.lastVoiceAt ?? event.at) : 0;
    const isSoftCut = !isMaxCut && core.phase === 'hearing' && quietFor < DICTATE_TUNING.endSilenceMs;

    const step = dictateStep(core, event);
    core = step.state;
    for (const fx of step.effects) {
      if (fx.type === 'startSegment') {
        segment = pre.filter((c) => c.at >= fx.from - 500 && c.at > lastCutAt).map((c) => c.data);
        target.show('…');
      } else if (fx.type === 'discardSegment') {
        segment = null;
        target.drop();
      } else if (fx.type === 'endSegment') {
        const chunks = segment ?? [];
        segment = null;
        lastCutAt = event.type === 'level' ? event.at : performance.now();
        // Straight back to listening: what is said while the last piece is being written down is heard too.
        if (!live) core = { ...core, phase: 'listening', segmentAt: null, candidateAt: null, partial: '' };
        void finishTurn(chunks, isMaxCut, isSoftCut);
      } else if (fx.type === 'show') {
        target.show(fx.text);
        emitUi({ preview: fx.text });
      } else if (fx.type === 'land') {
        landOrdered([{ seq: -1, text: fx.text }]);
      } else if (fx.type === 'note') {
        say('note', fx.note);
      } else if (fx.type === 'release') {
        release('cancel');
      }
    }
    if (core.phase !== before) {
      say('phase', WORDS[core.phase] || null);
      updatePhaseUi();
    }
  };

  const liveDied = (): void => {
    if (!live) return;
    const { id } = live;
    live = null;
    liveAcc = [];
    void api.chunk({ op: 'end', id }).catch(() => undefined);
    say('info', 'Live words stopped. Dictation carries on.');
  };

  const pushLive = (data: Float32Array): void => {
    if (!live) return;
    const rate = live.rate || 16000;
    const down = downsample(data, audio?.sampleRate || 48000, rate);
    const acc = new Float32Array(liveAcc.length + down.length);
    acc.set(liveAcc, 0);
    acc.set(down, liveAcc.length);
    liveAcc = [...acc];
    if (liveAcc.length < rate / 6) return;
    const sending = liveAcc;
    liveAcc = [];
    chain = chain
      .then(async () => {
        if (ended || !live) return;
        try {
          const made = await api.chunk({ op: 'chunk', id: live.id, audio: b64Of(pcm16Of(Float32Array.from(sending))) });
          if ('error' in made) liveDied();
          else if (typeof made.partial === 'string') dispatch({ type: 'partial', text: ensureMacrons(made.partial) });
        } catch {
          liveDied();
        }
      })
      .catch(() => undefined);
  };

  const closeAudio = (): void => {
    const id = live?.id;
    live = null;
    if (id) void api.chunk({ op: 'end', id }).catch(() => undefined);
    try {
      if (proc) proc.onaudioprocess = null;
      proc?.disconnect();
      source?.disconnect();
    } catch {}
    try {
      stream?.getTracks().forEach((track) => track.stop());
    } catch {}
    try {
      void audio?.close();
    } catch {}
    stream = audio = source = proc = null;
  };

  const release = (mode: 'done' | 'cancel'): void => {
    if (ended) return;
    ended = true;
    const pendingChunks = mode === 'done' && segment && segment.length ? segment : null;
    segment = null;
    closeAudio();
    waveLevels = new Array(WAVE_BARS).fill(0);

    if (mode === 'cancel') {
      target.drop();
      queue.clear();
      say('phase', null);
      dismissDictation();
      return;
    }

    // Done: flush any buffered speech before settling into the Tidy strip.
    if (pendingChunks) {
      commitChunks(pendingChunks, false);
    } else {
      target.drop();
    }

    const settleDone = () => {
      payStop();
      say('phase', null);
      const hasFailed = queue.failedChunks().length > 0;
      if (hasFailed) {
        emitUi({ active: false, phase: 'error', failedCount: queue.failedChunks().length, landedText: landedSoFar });
        return;
      }
      if (landedSoFar.trim() && allowVocabularyAndTidy && api.tidy) {
        lastFinished = { target, api, landedText: landedSoFar.trim() };
        emitUi({ active: false, phase: 'done', landedText: landedSoFar.trim(), preview: '', error: null, tidy: IDLE_TIDY });
      } else {
        dismissDictation();
      }
    };

    if (inFlight > 0) {
      emitUi({ active: false, phase: 'writing', preview: 'Finishing up…' });
      const poll = window.setInterval(() => {
        if (inFlight <= 0) {
          window.clearInterval(poll);
          settleDone();
        }
      }, 120);
      window.setTimeout(() => {
        window.clearInterval(poll);
        settleDone();
      }, 15_000);
    } else {
      settleDone();
    }
  };

  /** Sound taken in, four pieces of it: one can come early and then nothing. The microphone can be open a second or two before any comes (a headset waking), and
   *  what is said then is lost, so it doesn't say it is listening until this (27 Dec 2026). */
  let taken = 0;
  let soundCame = (): void => undefined;

  const openMic = async (): Promise<void> => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This window cannot use a microphone.');
    const id = heardPrefs.meetingMic || '';
    const plain: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: id ? { ...plain, deviceId: { exact: id } } : plain, video: false });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (id && (name === 'OverconstrainedError' || name === 'NotFoundError' || name === 'NotReadableError')) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: plain, video: false }).catch(() => null);
        if (!stream) throw new Error(micWords(name));
        notify('The microphone chosen is not plugged in, so the default microphone is listening.');
      } else throw new Error(micWords(name));
    }
    if (!stream) throw new Error(micWords(''));
    if (ended) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
      return;
    }
    audio ??= new AudioContext();
    if (audio.state === 'suspended') await audio.resume().catch(() => undefined);
    source = audio.createMediaStreamSource(stream);
    proc = audio.createScriptProcessor(2048, 1, 1);
    proc.onaudioprocess = (e) => {
      if (++taken === 4) soundCame();
      if (ended || paused) return;
      const data = new Float32Array(e.inputBuffer.getChannelData(0));
      const at = performance.now();
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      // Push smoothed voice amplitude into the live wave ring buffer (~25 Hz).
      if (at - lastWavePush >= 38) {
        lastWavePush = at;
        const level = rms <= 0 ? 0 : Math.min(1, Math.max(0, (20 * Math.log10(rms) + 52) / 44));
        waveLevels = [...waveLevels.slice(1), level];
      }
      pre.push({ at, data });
      while (pre.length && at - pre[0].at > DICTATE_BEFORE_MS) pre.shift();
      if (segment) segment.push(data);
      if (live && (core.phase === 'hearing' || core.phase === 'writing')) pushLive(data);
      dispatch({ type: 'level', level: rms, at });
    };
    source.connect(proc);
    proc.connect(audio.destination);
  };

  try {
    // Sound takes a moment to wake, so it starts waking while the rest gets ready.
    audio = new AudioContext();
    await api.prepare();
    if (status.live && status.live === status.route) {
      try {
        const made = await api.chunk({ op: 'begin', route: status.route, hear: 'auto', accent: String(navigator.language || 'en-AU'), words: vocabulary });
        if (!('error' in made) && made.id && made.rate) live = { id: made.id, rate: made.rate };
      } catch {
        live = null;
      }
    }
    await openMic();
  } catch (err) {
    closeAudio();
    throw err;
  }

  const listening = (): void => {
    if (ended || uiState.phase !== 'starting') return;
    say('phase', 'Listening…');
    emitUi({ active: true, phase: 'listening', startedAt: Date.now(), pausedMs: 0, pausedAt: null, error: null });
  };
  soundCame = listening;
  if (taken >= 4) listening();
  // After four seconds with no sound it says so anyway, rather than seem stuck.
  window.setTimeout(listening, 4000);

  return {
    target,
    api,
    canTidy: allowVocabularyAndTidy && !!api.tidy,
    stop: (mode = 'done') => release(mode),
    pause: () => {
      if (ended || paused) return;
      paused = true;
      pausedAt = Date.now();
      // Flush whatever was already spoken before pausing so nothing sits stuck.
      if (segment && segment.length) {
        const chunks = segment;
        segment = null;
        void finishTurn(chunks, false);
      }
      waveLevels = new Array(WAVE_BARS).fill(0);
      emitUi({ phase: 'paused', pausedAt });
      say('phase', 'Paused');
    },
    resume: () => {
      if (ended || !paused) return;
      if (pausedAt) pausedMs += Date.now() - pausedAt;
      pausedAt = null;
      paused = false;
      core = dictateInitial();
      emitUi({ phase: 'listening', pausedAt: null, pausedMs });
      say('phase', 'Listening…');
    },
    retryFailed: async () => {
      const list = queue.failedChunks();
      if (!list.length) return;
      emitUi({ error: null });
      for (const item of list) {
        await sendWav(item.seq, item.wav);
      }
    },
  };
}
