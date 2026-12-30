// Notebook mode in the window (21 Oct 2026, gap G10; Phase 4A interactive Audio Briefing player & Universal Sources):
// opening a folder as a notebook, a cited passage opened beside it, persistent Notebook conversations, URL / YouTube
// source import bridge, and an interactive Audio Briefing player supporting generated .wav/.mp3 files via <audio>
// (play/pause, scrubber, 1×/1.25×/1.5×/2× speed) with seamless two-voice speechSynthesis fallback and "Ask the hosts".

import { useSyncExternalStore } from 'react';
import type { NotebookAnswer, NotebookAudioInfo } from '../../../main/notebook';
import {
  AUDIO_PLAYBACK_SPEEDS,
  estimateTurnTimings,
  notebookTabPath,
  turnAtProgress,
  type AudioPlaybackSpeed,
  type AudioTurnTiming,
  type Citation,
  type ScriptLine,
} from '../../../shared/notebook';
import type { NotebookChatSummary, NotebookChatThread, NotebookChatTurn } from '../../../shared/notebook-chats';
import type { NotebookUrlImportResult } from '../../../shared/notebook-sources';
import { pdfAnchor } from '../../../shared/pdf-highlights';
import { fileUrl } from '../lib/resolve';
import * as A from './actions';
import { editorFor, getWorkspace, revealLater, setWorkspace } from './layout';
import { getState, prefs, toast } from './store';
import * as W from './workspace';

/** A folder as a notebook ("" is the top of the notes): the tab already showing it comes forward, else it opens beside
 *  the page someone is on. */
export function openNotebook(folder: string, where: W.Where = 'current'): void {
  const path = notebookTabPath(folder);
  const ws = getWorkspace();
  const existing = W.groups(ws.root)
    .flatMap((g) => g.tabs.map((t) => ({ g, t })))
    .find(({ t }) => t.type === 'notebook' && t.path === path);
  if (existing && where === 'current') {
    setWorkspace((w) => W.activate(w, existing.g.id, existing.t.id));
    return;
  }
  const active = W.activeTab(ws);
  const at: W.Where = where === 'current' && active.type !== 'empty' && active.type !== 'notebook' ? 'tab' : where;
  setWorkspace((w) => W.open(w, { type: 'notebook', path }, at));
}

/**
 * A cited passage opened beside the notebook (in the pane next to it, else a new one on the right), so the answer stays
 * in sight: a note at the passage's lines, lit for a moment; a PDF at its page, the passage's first words marked.
 */
export function openPassage(c: Pick<Citation, 'path' | 'kind' | 'line' | 'endLine' | 'page' | 'quote'>): void {
  const isNote = c.kind === 'note';
  const span = c.line !== undefined && c.endLine !== undefined ? Math.max(0, c.endLine - c.line) : 0;
  // A PDF: its page and words; another document opens as itself.
  const heading = c.kind === 'pdf' && c.page ? pdfAnchor(c.page, undefined, c.quote.replace(/…$/, '')) : undefined;
  const ws = getWorkspace();
  const showsNotebook = (g: W.Group) => g.tabs.find((t) => t.id === g.active)?.type === 'notebook';
  const notebookGroup = showsNotebook(W.activeGroup(ws)) ? W.activeGroup(ws) : W.groups(ws.root).find(showsNotebook);
  // Already showing in a pane beside the notebook (or in any pane when tabs are shown and it isn't covering the
  // notebook): bring it forward without collapsing the split, and jump to the passage.
  for (const g of W.groups(ws.root)) {
    if (notebookGroup && g.id === notebookGroup.id) continue;
    const tab = g.tabs.find((t) => t.path === c.path);
    if (!tab) continue;
    const reading = isNote && (tab.mode ?? prefs().defaultMode) !== 'live' && (tab.mode ?? prefs().defaultMode) !== 'source';
    if (isNote && c.line !== undefined && !reading && editorFor(tab.id)) {
      setWorkspace((w) => (g.active === tab.id ? W.activate(w, g.id) : W.open(W.activate(w, notebookGroup?.id ?? w.activeGroup), { type: W.typeOf(c.path), path: c.path }, 'beside')));
      requestAnimationFrame(() => editorFor(tab.id)?.scrollToLine(c.line!, span));
      return;
    }
    if (isNote && c.line !== undefined) revealLater(c.path, { line: c.line, span });
    if (heading) revealLater(c.path, { heading });
    setWorkspace((w) => {
      const updated = reading ? W.updateTab(w, tab.id, { mode: 'live' }) : w;
      return g.active === tab.id ? W.activate(updated, g.id) : W.open(W.activate(updated, notebookGroup?.id ?? updated.activeGroup), { type: W.typeOf(c.path), path: c.path }, 'beside', reading ? 'live' : undefined);
    });
    return;
  }
  if (isNote && c.line !== undefined) revealLater(c.path, { line: c.line, span });
  if (heading) revealLater(c.path, { heading });
  // A note opens where its words can be lit (Live Preview), whatever the usual mode.
  openBeside(c.path, isNote && prefs().defaultMode !== 'live' && prefs().defaultMode !== 'source' ? 'live' : undefined);
}

/** A file opened beside the notebook, so the notebook stays in sight: in the pane next to it, else a new one on the
 *  right (works in tabless mode too, never collapsing the notebook away). */
export function openBeside(path: string, mode?: W.TabState['mode']): void {
  const ws = getWorkspace();
  // The notebook's own pane (the active one when it shows a notebook, else the one that does) stays open beside it.
  const showsNotebook = (g: W.Group) => g.tabs.find((t) => t.id === g.active)?.type === 'notebook';
  const here = showsNotebook(W.activeGroup(ws)) ? W.activeGroup(ws) : (W.groups(ws.root).find(showsNotebook) ?? W.activeGroup(ws));
  const place = { type: W.typeOf(path), path };
  setWorkspace((w) => W.noteOpened(W.open(W.activate(w, here.id), place, 'beside', mode), path));
}

// ── Typed bridge helpers for Notebook extensions (chats, universal URL sources, audio overview files) ────────

export type { NotebookChatSummary, NotebookUrlImportResult, NotebookAudioInfo };

interface NotebookExtendedBridge {
  chats?(folder: string): Promise<NotebookChatSummary[]>;
  loadChat?(folder: string, id: string): Promise<NotebookChatThread | null>;
  saveChat?(folder: string, thread: NotebookChatThread): Promise<NotebookChatSummary>;
  deleteChat?(folder: string, id: string): Promise<boolean>;
  addUrl?(folder: string, url: string): Promise<NotebookUrlImportResult>;
  audioUrl?(scriptPath: string, opts?: { synthesize?: boolean; format?: 'wav' | 'mp3' }): Promise<NotebookAudioInfo>;
  indexAudio?(relPath: string): Promise<{ path: string; chunks: number; transcribed: boolean }>;
  onAudioProgress?(cb: (info: { scriptPath: string; progress: number; status: string }) => void): () => void;
}

function notebookBridge(): NotebookExtendedBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window.nv as (typeof window.nv & { notebook?: NotebookExtendedBridge }) | undefined)?.notebook;
}

/** Imports a Web URL or YouTube link into `<folder>/Notebook/Sources/` via the main-process SSRF-safe importer. */
export async function addUrlSource(folder: string, url: string): Promise<NotebookUrlImportResult> {
  const api = notebookBridge();
  if (!api?.addUrl) {
    throw new Error('Adding web and YouTube links isn’t available in this window yet.');
  }
  return api.addUrl(folder, url);
}

/** Looks up (or optionally synthesizes) a generated .wav/.mp3 beside an Audio Overview script. */
export async function fetchAudioBriefingInfo(
  scriptPath: string,
  opts?: { synthesize?: boolean; format?: 'wav' | 'mp3' },
): Promise<NotebookAudioInfo> {
  const api = notebookBridge();
  if (api?.audioUrl) {
    try {
      return await api.audioUrl(scriptPath, opts);
    } catch {
      // Fall back to sibling file lookup + script endpoint below.
    }
  }
  const script = await window.nv.notebook.script(scriptPath);
  const base = scriptPath.replace(/\.md$/i, '');
  const files = getState().files;
  const sibling = files.find((f) => f.rel === `${base}.mp3` || f.rel === `${base}.wav`);
  return {
    scriptPath,
    audioPath: sibling?.rel ?? null,
    fileUrl: sibling ? fileUrl(sibling.rel) : null,
    mime: sibling ? (/\.mp3$/i.test(sibling.rel) ? 'audio/mpeg' : 'audio/wav') : null,
    lines: script.lines,
    voices: script.voices,
  };
}

// ── Each notebook's conversations (persisted to <folder>/Notebook/Chats/ with in-memory fallback) ─────────────

export interface Turn {
  question: string;
  answer?: NotebookAnswer;
  error?: string;
}

export interface LoadedNotebookChat {
  id: string;
  title: string;
  folder: string;
  updated: string;
  turns: Turn[];
}

const threads = new Map<string, Turn[]>();
const activeChatIds = new Map<string, string>();
const activeChatTitles = new Map<string, string>();

export const threadOf = (folder: string): Turn[] => threads.get(folder) ?? [];
export const keepThread = (folder: string, turns: Turn[]) => void threads.set(folder, turns.slice(-40));
export const activeChatIdOf = (folder: string): string | null => activeChatIds.get(folder) ?? null;
export const activeChatTitleOf = (folder: string): string => activeChatTitles.get(folder) ?? '';

export function setActiveChat(folder: string, id: string | null, title?: string): void {
  if (id) {
    activeChatIds.set(folder, id);
    if (title !== undefined) activeChatTitles.set(folder, title);
  } else {
    activeChatIds.delete(folder);
    activeChatTitles.delete(folder);
  }
}

export function startNewChat(folder: string): void {
  activeChatIds.delete(folder);
  activeChatTitles.delete(folder);
  threads.set(folder, []);
}

export function newChatId(): string {
  return `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function chatTitleFromTurns(turns: readonly Turn[], fallback = 'New chat'): string {
  const raw = turns.find((t) => t.question.trim())?.question.replace(/\s+/g, ' ').trim();
  if (!raw) return fallback;
  if (raw.length <= 60) return raw;
  const cut = raw.slice(0, 60);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > 24 ? cut.slice(0, sp) : cut).trimEnd()}…`;
}

/** Converts a live renderer Ask turn into the portable Markdown/JSON chat turn format. */
export function turnToStored(turn: Turn, index: number): NotebookChatTurn | null {
  if (!turn.answer) return null;
  return {
    id: turn.answer.id || `turn-${index + 1}`,
    question: turn.question,
    answer: turn.answer.text,
    citations: Array.isArray(turn.answer.citations) ? turn.answer.citations : [],
    refused: turn.answer.refused,
    read: turn.answer.read,
    at: new Date().toISOString(),
  };
}

/** Hydrates a persisted NotebookChatTurn back into a live renderer Ask turn with clickable citations. */
export function storedToTurn(stored: NotebookChatTurn): Turn {
  return {
    question: stored.question,
    answer: {
      id: stored.id,
      question: stored.question,
      text: stored.answer,
      citations: Array.isArray(stored.citations) ? stored.citations : [],
      refused: !!stored.refused,
      read: typeof stored.read === 'number' ? stored.read : (stored.citations?.length ?? 0),
    },
  };
}

export async function listSavedChats(folder: string): Promise<NotebookChatSummary[]> {
  const api = notebookBridge();
  if (!api?.chats) return [];
  try {
    const list = await api.chats(folder);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function loadSavedChat(folder: string, id: string): Promise<LoadedNotebookChat | null> {
  const api = notebookBridge();
  if (!api?.loadChat) return null;
  try {
    const loaded = await api.loadChat(folder, id);
    if (!loaded) return null;
    const turns = Array.isArray(loaded.turns) ? loaded.turns.map(storedToTurn) : [];
    keepThread(folder, turns);
    setActiveChat(folder, loaded.id, loaded.title);
    return { id: loaded.id, title: loaded.title, folder: loaded.folder, updated: loaded.updated, turns };
  } catch {
    return null;
  }
}

export async function saveNotebookChat(
  folder: string,
  thread: Omit<LoadedNotebookChat, 'updated'> & { updated?: string },
): Promise<NotebookChatSummary | null> {
  const trimmedTurns = thread.turns.slice(-40);
  keepThread(folder, trimmedTurns);
  setActiveChat(folder, thread.id, thread.title);
  const api = notebookBridge();
  if (!api?.saveChat) return null;
  const storedTurns = trimmedTurns.map((t, i) => turnToStored(t, i)).filter((t): t is NotebookChatTurn => t !== null);
  if (!storedTurns.length) return null;
  try {
    return await api.saveChat(folder, {
      id: thread.id,
      folder,
      title: thread.title,
      updated: thread.updated ?? new Date().toISOString(),
      turns: storedTurns,
    });
  } catch {
    return null;
  }
}

export async function deleteSavedChat(folder: string, id: string): Promise<boolean> {
  const api = notebookBridge();
  let ok = false;
  if (api?.deleteChat) {
    try {
      ok = await api.deleteChat(folder, id);
    } catch {
      ok = false;
    }
  }
  if (activeChatIds.get(folder) === id) {
    activeChatIds.delete(folder);
    activeChatTitles.delete(folder);
    threads.delete(folder);
  }
  return ok;
}

// ── Interactive Audio Briefing Player (<audio> file playback + two-voice speechSynthesis fallback) ───────────

export interface AudioPlayerSnapshot {
  path: string | null;
  mode: 'audio' | 'speech';
  playing: boolean;
  paused: boolean;
  loading: boolean;
  statusText: string;
  fallbackNotice: string | null;
  speed: AudioPlaybackSpeed;
  currentTime: number;
  duration: number;
  /** Normalised progress in [0, 1]. */
  progress: number;
  lines: ScriptLine[];
  voices: string[];
  activeTurnIndex: number;
  currentTurn: ScriptLine | null;
  hasAudioFile: boolean;
}

const INITIAL_PLAYER: AudioPlayerSnapshot = {
  path: null,
  mode: 'speech',
  playing: false,
  paused: false,
  loading: false,
  statusText: '',
  fallbackNotice: null,
  speed: 1,
  currentTime: 0,
  duration: 0,
  progress: 0,
  lines: [],
  voices: [],
  activeTurnIndex: 0,
  currentTurn: null,
  hasAudioFile: false,
};

let playerState: AudioPlayerSnapshot = INITIAL_PLAYER;
let playerTimings: AudioTurnTiming[] = [];
let audioElement: HTMLAudioElement | null = null;
let speechSessionId = 0;
let speechVoicesCache: [SpeechSynthesisVoice | null, SpeechSynthesisVoice | null] = [null, null];
let progressSubscribed = false;

function ensureAudioProgressListener(): void {
  if (progressSubscribed) return;
  const api = notebookBridge();
  if (!api?.onAudioProgress) return;
  progressSubscribed = true;
  api.onAudioProgress((info) => {
    if (playerState.loading && playerState.path === info.scriptPath) {
      const pct = info.progress > 0 && info.progress < 100 ? ` (${Math.round(info.progress)}%)` : '';
      updatePlayer({ statusText: `Generating two-host audio briefing…${pct}` });
    }
  });
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

function updatePlayer(patch: Partial<AudioPlayerSnapshot>): void {
  playerState = { ...playerState, ...patch };
  notify();
}

/** Reactive Audio Briefing Player state for Studio audio cards. */
export function useAudioPlayer(): AudioPlayerSnapshot {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => playerState,
  );
}

/** The voices this PC has, once they have loaded. */
function voicesSoon(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500);
  });
}

/** Two different English voices (Australian first), or one voice twice at two pitches. */
function pickVoices(all: SpeechSynthesisVoice[]): [SpeechSynthesisVoice | null, SpeechSynthesisVoice | null] {
  const rank = (v: SpeechSynthesisVoice) => (/^en-AU/i.test(v.lang) ? 0 : /^en-(GB|NZ)/i.test(v.lang) ? 1 : /^en/i.test(v.lang) ? 2 : 9);
  const english = all.filter((v) => rank(v) < 9).sort((a, b) => rank(a) - rank(b) || Number(b.localService) - Number(a.localService));
  const first = english[0] ?? all[0] ?? null;
  const second = english.find((v) => v.name !== first?.name) ?? first;
  return [first, second];
}

function teardownAudioElement(): void {
  if (!audioElement) return;
  audioElement.pause();
  audioElement.removeAttribute('src');
  audioElement.load();
  audioElement = null;
}

/** Stops any active audio file or speechSynthesis playback and resets state. */
export function stopReading(): void {
  speechSessionId++;
  teardownAudioElement();
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  playerTimings = [];
  playerState = { ...INITIAL_PLAYER, speed: playerState.speed };
  notify();
}

function speakFromTurn(startIndex: number): void {
  if (typeof speechSynthesis === 'undefined') return;
  const lines = playerState.lines;
  if (!lines.length) return;
  const clampedStart = Math.max(0, Math.min(lines.length - 1, startIndex));
  speechSessionId++;
  const session = speechSessionId;
  speechSynthesis.cancel();

  const [a, b] = speechVoicesCache;
  const names = playerState.voices.length ? playerState.voices : [lines[0].voice];
  const speed = playerState.speed;
  // A script with nobody's name on its lines is one person reading.
  const alone = !lines[0].voice;

  const currentTiming = playerTimings[clampedStart];
  updatePlayer({
    mode: 'speech',
    playing: true,
    paused: false,
    activeTurnIndex: clampedStart,
    currentTurn: lines[clampedStart] ?? null,
    currentTime: clampedStart + 1,
    duration: lines.length,
    progress: currentTiming ? currentTiming.startRatio : clampedStart / Math.max(1, lines.length),
  });

  const enqueue = (idx: number) => {
    if (session !== speechSessionId) return;
    if (idx >= lines.length) {
      updatePlayer({ playing: false, paused: false, progress: 1, activeTurnIndex: lines.length - 1, currentTurn: lines[lines.length - 1] ?? null });
      return;
    }
    const line = lines[idx];
    const u = new SpeechSynthesisUtterance(line.text);
    const second = !alone && (names.length > 1 ? line.voice === names[1] : idx % 2 === 1);
    u.voice = second ? b : a;
    if (!alone && a && b && a.name === b.name) u.pitch = second ? 0.85 : 1.1;
    u.rate = speed;
    u.onstart = () => {
      if (session !== speechSessionId) return;
      const t = playerTimings[idx];
      updatePlayer({
        playing: true,
        paused: false,
        activeTurnIndex: idx,
        currentTurn: line,
        currentTime: idx + 1,
        duration: lines.length,
        progress: t ? t.startRatio : idx / Math.max(1, lines.length),
      });
    };
    u.onend = () => {
      if (session !== speechSessionId) return;
      enqueue(idx + 1);
    };
    u.onerror = () => {
      if (session !== speechSessionId) return;
      updatePlayer({ playing: false, paused: false });
    };
    speechSynthesis.speak(u);
  };

  enqueue(clampedStart);
}

async function startSpeechFallback(
  path: string,
  lines: ScriptLine[],
  voices: string[],
  fromIndex = 0,
  notice = 'Using local computer speech.',
): Promise<void> {
  if (typeof speechSynthesis === 'undefined') {
    toast('Reading aloud isn’t available on this PC.');
    updatePlayer({ loading: false, statusText: '', playing: false, paused: false, fallbackNotice: null });
    return;
  }
  if (!lines.length) {
    toast('This note has no lines to read (each line starts with a name in bold, like **Alex:**).');
    updatePlayer({ loading: false, statusText: '', playing: false, paused: false, fallbackNotice: null });
    return;
  }
  const available = await voicesSoon();
  if (!available.length) {
    toast('This PC has no voices for reading aloud. Add one in Windows Settings › Time & language › Speech.');
    updatePlayer({ loading: false, statusText: '', playing: false, paused: false, fallbackNotice: null });
    return;
  }
  speechVoicesCache = pickVoices(available);
  playerTimings = estimateTurnTimings(lines);
  updatePlayer({
    path,
    mode: 'speech',
    loading: false,
    statusText: '',
    fallbackNotice: notice,
    lines,
    voices,
    hasAudioFile: false,
    duration: lines.length,
  });
  toast(notice);
  speakFromTurn(fromIndex);
}

/** Reads lines out one after another in one of this PC's own voices, with no internet. False when it has none. */
export async function readLines(path: string, texts: readonly string[]): Promise<boolean> {
  stopReading();
  const available = typeof speechSynthesis === 'undefined' ? [] : await voicesSoon();
  if (!available.length || !texts.length) return false;
  speechVoicesCache = pickVoices(available);
  const lines = texts.map((text) => ({ voice: '', text }));
  playerTimings = estimateTurnTimings(lines);
  updatePlayer({ path, mode: 'speech', lines, voices: [], hasAudioFile: false, duration: lines.length });
  speakFromTurn(0);
  return true;
}
/** Back a line, or to the start of the first. */
export function backALine(): void {
  const to = Math.max(0, playerState.activeTurnIndex - 1);
  if (playerState.playing) speakFromTurn(to);
  else updatePlayer({ activeTurnIndex: to, currentTurn: playerState.lines[to] ?? null, currentTime: to + 1, progress: playerTimings[to]?.startRatio ?? 0 });
}

/** Checks whether the user is signed into a paid Ironleaf AI plan that supports cloud audio briefings. */
async function canSynthesizeInCloud(): Promise<boolean> {
  try {
    const view = await window.nv?.ironleafAi?.view?.();
    if (!view) return false;
    return view.status === 'ready' && view.usage?.abilities?.speak !== false;
  } catch {
    return false;
  }
}

/** Starts an Audio Briefing: plays generated .wav/.mp3 via <audio> (synthesizing in Ironleaf Cloud when signed in),
 *  falling back cleanly to browser two-voice speechSynthesis only when offline or on a free local-only plan. */
export async function startAudioBriefing(path: string, opts?: { synthesize?: boolean }): Promise<void> {
  ensureAudioProgressListener();
  const prevSpeed = playerState.speed;
  stopReading();

  const shouldSynthesize = opts?.synthesize !== undefined ? opts.synthesize : await canSynthesizeInCloud();
  updatePlayer({
    path,
    loading: true,
    statusText: shouldSynthesize ? 'Generating two-host audio briefing…' : 'Loading audio briefing…',
    fallbackNotice: null,
    speed: prevSpeed,
  });

  const info = await fetchAudioBriefingInfo(path, { synthesize: shouldSynthesize });
  const lines = info.lines;
  const voices = info.voices;
  playerTimings = estimateTurnTimings(lines);

  const resolvedAudioSrc = info.audioPath ? fileUrl(info.audioPath) : info.fileUrl;
  if (resolvedAudioSrc && typeof Audio !== 'undefined') {
    const el = new Audio(resolvedAudioSrc);
    el.preload = 'metadata';
    el.playbackRate = prevSpeed;
    audioElement = el;

    const syncFromAudio = () => {
      if (audioElement !== el) return;
      const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      const currentTime = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
      const active = turnAtProgress(playerTimings, progress);
      updatePlayer({
        currentTime,
        duration,
        progress,
        activeTurnIndex: active?.index ?? 0,
        currentTurn: active ? lines[active.index] ?? null : lines[0] ?? null,
      });
    };

    el.addEventListener('loadedmetadata', syncFromAudio);
    el.addEventListener('timeupdate', syncFromAudio);
    el.addEventListener('play', () => {
      if (audioElement === el) updatePlayer({ playing: true, paused: false, loading: false, statusText: '', fallbackNotice: null });
    });
    el.addEventListener('pause', () => {
      if (audioElement === el && !el.ended) updatePlayer({ playing: false, paused: true });
    });
    el.addEventListener('ended', () => {
      if (audioElement === el) {
        updatePlayer({
          playing: false,
          paused: false,
          progress: 1,
          activeTurnIndex: Math.max(0, lines.length - 1),
          currentTurn: lines[lines.length - 1] ?? null,
        });
      }
    });
    el.addEventListener('error', () => {
      if (audioElement !== el) return;
      teardownAudioElement();
      void startSpeechFallback(path, lines, voices, playerState.activeTurnIndex, 'Audio file could not be played. Using local computer speech.');
    });

    updatePlayer({
      path,
      mode: 'audio',
      loading: false,
      statusText: '',
      fallbackNotice: null,
      playing: true,
      paused: false,
      lines,
      voices,
      hasAudioFile: true,
      activeTurnIndex: 0,
      currentTurn: lines[0] ?? null,
    });

    try {
      await el.play();
      return;
    } catch {
      teardownAudioElement();
    }
  }

  const fallbackReason = shouldSynthesize
    ? 'Offline or cloud audio unavailable. Using local computer speech.'
    : 'Using local computer speech (sign in to Ironleaf AI for two-host audio).';
  await startSpeechFallback(path, lines, voices, 0, fallbackReason);
}

/** Triggers automatic transcription & indexing for an audio recording dropped into a notebook. */
export async function indexDroppedAudioSource(relPath: string): Promise<{ path: string; chunks: number; transcribed: boolean }> {
  const api = notebookBridge();
  if (!api?.indexAudio) return { path: relPath, chunks: 0, transcribed: false };
  return api.indexAudio(relPath);
}

/** Pauses playback right at the current audio time or spoken dialogue turn. */
export function pauseAudioBriefing(): void {
  if (!playerState.path) return;
  if (playerState.mode === 'audio' && audioElement) {
    audioElement.pause();
    updatePlayer({ playing: false, paused: true });
    return;
  }
  if (playerState.mode === 'speech' && typeof speechSynthesis !== 'undefined') {
    speechSessionId++;
    speechSynthesis.cancel();
    updatePlayer({ playing: false, paused: true });
  }
}

/** Resumes a paused Audio Briefing from its exact paused position or turn. */
export function resumeAudioBriefing(): void {
  if (!playerState.path) return;
  if (playerState.mode === 'audio' && audioElement) {
    audioElement.playbackRate = playerState.speed;
    void audioElement.play().then(
      () => updatePlayer({ playing: true, paused: false }),
      () => updatePlayer({ playing: false, paused: true }),
    );
    return;
  }
  if (playerState.mode === 'speech' && playerState.lines.length) {
    speakFromTurn(playerState.activeTurnIndex);
  }
}

/** Toggles play / pause for an Audio Briefing card (starts it if another or none is active). */
export async function toggleAudioBriefing(path: string): Promise<void> {
  if (playerState.path === path) {
    if (playerState.playing) return pauseAudioBriefing();
    if (playerState.paused || playerState.progress >= 1) {
      if (playerState.progress >= 1) {
        seekAudioBriefing(0);
      }
      return resumeAudioBriefing();
    }
  }
  await startAudioBriefing(path);
}

/** Seeks playback to a normalised ratio in [0, 1] (updates <audio> time or jumps speechSynthesis turn). */
export function seekAudioBriefing(ratio: number): void {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  if (playerState.mode === 'audio' && audioElement && Number.isFinite(audioElement.duration) && audioElement.duration > 0) {
    audioElement.currentTime = clamped * audioElement.duration;
    const active = turnAtProgress(playerTimings, clamped);
    updatePlayer({
      currentTime: audioElement.currentTime,
      progress: clamped,
      activeTurnIndex: active?.index ?? 0,
      currentTurn: active ? playerState.lines[active.index] ?? null : playerState.currentTurn,
    });
    return;
  }
  if (playerState.mode === 'speech' && playerState.lines.length) {
    const target = turnAtProgress(playerTimings, clamped);
    const idx = target?.index ?? Math.min(playerState.lines.length - 1, Math.floor(clamped * playerState.lines.length));
    if (playerState.playing) {
      speakFromTurn(idx);
    } else {
      updatePlayer({
        activeTurnIndex: idx,
        currentTurn: playerState.lines[idx] ?? null,
        currentTime: idx + 1,
        progress: target?.startRatio ?? clamped,
      });
    }
  }
}

/** Sets playback speed (1×, 1.25×, 1.5×, 2×) immediately on <audio> or speechSynthesis. */
export function setAudioSpeed(speed: AudioPlaybackSpeed): void {
  if (!AUDIO_PLAYBACK_SPEEDS.includes(speed)) return;
  updatePlayer({ speed });
  if (playerState.mode === 'audio' && audioElement) {
    audioElement.playbackRate = speed;
    return;
  }
  if (playerState.mode === 'speech' && playerState.playing && playerState.lines.length) {
    speakFromTurn(playerState.activeTurnIndex);
  }
}

/** Cycles to the next playback speed (1× → 1.25× → 1.5× → 2× → 1×). */
export function cycleAudioSpeed(): AudioPlaybackSpeed {
  const idx = AUDIO_PLAYBACK_SPEEDS.indexOf(playerState.speed);
  const next = AUDIO_PLAYBACK_SPEEDS[(idx + 1) % AUDIO_PLAYBACK_SPEEDS.length];
  setAudioSpeed(next);
  return next;
}

/** Backwards-compatible entry point used by note menus: toggles playback for an audio script. */
export async function readAloud(path: string): Promise<void> {
  if (playerState.path === path && playerState.playing) return stopReading();
  await startAudioBriefing(path);
}

/** Opens a note or file from a notebook's lists: beside the notebook (Ctrl+click: a new tab). */
export const openFrom = (path: string, e: { ctrlKey: boolean; metaKey: boolean }) => (e.ctrlKey || e.metaKey ? A.openPath(path, { where: 'beside' }) : openBeside(path));
