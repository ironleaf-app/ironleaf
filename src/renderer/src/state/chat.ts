// The conversation with the assistant: what was asked, what was answered, and what came of it. One answer is written at
// a time; anything asked meanwhile waits its turn. It is kept on this computer, so closing the window loses nothing,
// and earlier conversations stay to read or pick up again.

import { useSyncExternalStore } from 'react';
import { ATTACH_LIMITS } from '../../../shared/chat-attach';
import { addStep } from '../../../shared/chat-steps';
import { formatDate } from '../../../shared/dates';
import { isPrivatePath } from '../../../shared/private';
import { saysGo, saysNo } from '../../../shared/said-go';
import { changeWords } from '../../../shared/search-ask-87';
import type { ChatAttachment, ChatChanges, ChatFolderCard, ChatProposal, ChatResult, ChatSource, ChatStep, ChatSuggested, ChatTurn, ChatWaiting } from '../../../shared/types';
import { focusLine } from '../desk/lineFocus';
import { prepareAttachment } from '../lib/attach';
import { errorMessage } from '../lib/errors';
import { docs } from './docs';
import { openTalk } from './fit';
import { getState, showError, toast } from './store';
import * as W from './workspace';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** Still being written. */
  pending?: boolean;
  stopped?: boolean;
  error?: string;
  /** Where to put right what went wrong. */
  mend?: { label: string; place: string };
  attachments?: ChatAttachment[];
  /** The note that lay beside the question, and whether only that note was asked about. */
  note?: string;
  only?: boolean;
  sources?: ChatSource[];
  /** What of it is from no note of theirs. */
  none?: ChatResult['none'];
  steps?: ChatStep[];
  did?: ChatTurn['did'];
  used?: ChatResult['used'];
  /** What was kept from the model. */
  left?: ChatResult['left'];
  /** What it changed in the notes (undone as one), and the words once it was. */
  changes?: ChatChanges;
  undone?: string;
  /** The app no longer holds what it would put back. */
  undoGone?: boolean;
  /** What it would like to do, for a yes. */
  waiting?: ChatWaiting[];
  proposals?: ProposalCard[];
  changeSetId?: string;
  /** Changes written into notes in pencil, and what the person did with each from here. */
  suggested?: ChatSuggested[];
  chose?: Record<string, 'kept' | 'discarded' | 'undone'>;
  folders?: ChatFolderCard[];
  /** The note it was kept as. */
  savedAs?: string;
}

export interface ProposalCard extends ChatProposal {
  state?: 'accepted' | 'dismissed' | 'failed' | 'undone';
  words?: string;
  /** To undo an accepted change. */
  turnId?: string;
}

/** A conversation put away: listed under Earlier, to open again. */
export interface PastChat {
  id: string;
  title: string;
  at: number;
  library: string;
  messages: ChatMessage[];
}

/** A question waiting for the answer before it. */
export interface QueuedAsk {
  id: string;
  question: string;
  note?: string;
  only?: boolean;
  attachments: ChatAttachment[];
}

/** A file on the question being written: being read, then ready to go. */
export interface DraftAttachment {
  id: string;
  name: string;
  ready?: ChatAttachment;
}

interface ChatStore {
  /** The conversation on show, so one opened again is kept as itself. */
  id: string;
  messages: ChatMessage[];
  /** The answer being written now. */
  requestId: string | null;
  queued: QueuedAsk[];
  attachments: DraftAttachment[];
  /** Folders on this PC the assistant may read, chosen in the system's own window. */
  folders: string[];
  /** Ask only about the note beside the conversation. */
  only: boolean;
  /** The pack whose jobs the empty conversation lists. */
  pack?: string;
  /** Everything waiting for a yes, from any conversation, newest first. */
  waiting: ChatWaiting[];
}

// ── Kept on this computer ──

const KEPT = 'nv.chat.v1';
const PAST = 'nv.chats.v1';
const PAST_MOST = 40;
/** A conversation left this long is put away, and the next question starts a new one. */
const STILL_ON = 12 * 3_600_000;
/** The notes the conversation is about: other notes start a new one. */
let library = '';

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
let past: PastChat[] = ((v) => (Array.isArray(v) ? v.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages)) : []))(read(PAST));

function writePast(list: PastChat[]): void {
  past = list.slice(0, PAST_MOST);
  // The oldest go first when they no longer fit.
  for (let keep = past.length; keep >= 0; keep--) {
    try {
      localStorage.setItem(PAST, JSON.stringify(past.slice(0, keep)));
      past = past.slice(0, keep);
      return;
    } catch {
      // One fewer.
    }
  }
}

/** As they are kept: no half-written answer, and files by name rather than all their bytes. */
const keepable = (messages: ChatMessage[]): ChatMessage[] =>
  messages.filter((m) => !m.pending).slice(-60).map((m) => (m.attachments ? { ...m, attachments: m.attachments.map((a) => ({ id: a.id, name: a.name, kind: a.kind, size: a.size })) } : m));

/** Its name: the first words of its first question, cut at a word. */
export function chatTitle(messages: readonly ChatMessage[]): string {
  const words = (messages.find((m) => m.role === 'user' && m.content.trim())?.content ?? '').replace(/\s+/g, ' ').trim().split(' ');
  let title = '';
  for (const w of words) {
    if (title && `${title} ${w}`.length > 64) break;
    title = title ? `${title} ${w}` : w.slice(0, 64);
  }
  return title || 'A conversation';
}

function putAway(id: string, messages: ChatMessage[], at = Date.now()): void {
  const kept = keepable(messages);
  // One that was only read again keeps the day it is from.
  const had = past.find((c) => c.id === id);
  const when = had && had.messages.length === kept.length ? had.at : at;
  if (kept.some((m) => m.role === 'user')) writePast([{ id, title: chatTitle(kept), at: when, library, messages: kept }, ...past.filter((c) => c.id !== id)].toSorted((a, b) => b.at - a.at));
}

const newId = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function lastLeft(): Pick<ChatStore, 'id' | 'messages'> | null {
  const v = read(KEPT) as { id?: string; messages?: ChatMessage[]; library?: string; at?: number } | null;
  library = typeof v?.library === 'string' ? v.library : '';
  if (!v || !Array.isArray(v.messages)) return null;
  const at = Number(v.at || 0);
  const id = typeof v.id === 'string' ? v.id : `kept-${at}`;
  const messages = v.messages.map((m) => ({ ...m, pending: false }));
  if (Date.now() - at < STILL_ON) return { id, messages };
  putAway(id, messages, at);
  return null;
}

let store: ChatStore = { id: newId(), messages: [], requestId: null, queued: [], attachments: [], folders: [], only: false, waiting: [], ...(lastLeft() ?? {}) };
const listeners = new Set<() => void>();
let keeping: ReturnType<typeof setTimeout> | undefined;

function set(patch: Partial<ChatStore>): void {
  store = { ...store, ...patch };
  for (const fn of listeners) fn();
  if (!('messages' in patch)) return;
  clearTimeout(keeping);
  keeping = setTimeout(() => {
    try {
      localStorage.setItem(KEPT, JSON.stringify({ id: store.id, messages: keepable(store.messages), library, at: Date.now() }));
    } catch {
      // Kept while it fits; it works the same without.
    }
  }, 400);
}
const change = (id: string, to: Partial<ChatMessage>) => set({ messages: store.messages.map((m) => (m.id === id ? { ...m, ...to } : m)) });
const find = (id: string) => store.messages.find((m) => m.id === id);

// ── What the main side says ──

/** Answers stopped by the person: when they land late, only what they changed counts. */
const stopped = new Set<string>();

/** Which answers can still be undone, asked once when a conversation comes back. */
async function checkUndoable(): Promise<void> {
  const ids = store.messages.flatMap((m) => (m.changes && !m.undone && !m.undoGone ? [m.changes.turnId] : []));
  if (!ids.length) return;
  const held = new Set(await window.nv.ai.undoable(ids).catch(() => ids));
  if (ids.some((id) => !held.has(id))) set({ messages: store.messages.map((m) => (m.changes && !m.undone && !held.has(m.changes.turnId) ? { ...m, undoGone: true } : m)) });
}

/** The cards of this conversation as they stand now: one may have been answered from Today, or from another window. */
async function freshCards(): Promise<void> {
  const ids = store.messages.flatMap((m) => m.waiting?.filter((w) => w.state === 'waiting').map((w) => w.id) ?? []);
  if (!ids.length) return;
  const now = new Map((await window.nv.ai.waiting(ids).catch(() => [])).map((w) => [w.id, w]));
  if (now.size) set({ messages: store.messages.map((m) => (m.waiting?.some((w) => now.has(w.id)) ? { ...m, waiting: m.waiting.map((w) => now.get(w.id) ?? w) } : m)) });
}

const carried = (at: string, from: string, to: string): string => (at === from ? to : at.startsWith(`${from}/`) ? to + at.slice(from.length) : at);

let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  void checkUndoable();
  void freshCards();
  void window.nv.ai.waiting().then((waiting) => set({ waiting }), () => undefined);
  window.nv.ai.onWaiting((waiting) => {
    set({ waiting });
    void freshCards();
  });
  docs.onRename((from, to) => {
    const touches = (p: string) => p === from || p.startsWith(`${from}/`);
    if (!store.messages.some((m) => m.sources?.some((s) => touches(s.path)) || m.changes?.paths.some(touches) || (m.savedAs && touches(m.savedAs)))) return;
    set({
      messages: store.messages.map((m) => ({
        ...m,
        ...(m.sources ? { sources: m.sources.map((s) => ({ ...s, path: carried(s.path, from, to) })) } : {}),
        ...(m.changes ? { changes: { ...m.changes, paths: m.changes.paths.map((p) => carried(p, from, to)) } } : {}),
        ...(m.savedAs ? { savedAs: carried(m.savedAs, from, to) } : {}),
      })),
    });
  });
  window.nv.on.chatDelta(({ requestId, text }) => {
    if (requestId === store.requestId) set({ messages: store.messages.map((m) => (m.pending ? { ...m, content: m.content + text } : m)) });
  });
  window.nv.on.chatStep(({ requestId, step, clearText }) => {
    if (requestId === store.requestId) set({ messages: store.messages.map((m) => (m.pending ? { ...m, content: clearText ? '' : m.content, steps: addStep(m.steps ?? [], step) } : m)) });
  });
}

export function useChat(): ChatStore {
  listen();
  return useSyncExternalStore(
    (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    () => store,
  );
}

// ── Asking ──

const canAnswer = (): boolean => getState().settings?.ai.ready !== false;

/** The pages the assistant can be asked about when they lie beside the conversation. */
const ABOUT = new Set<W.TabState['type']>(['note', 'canvas']);

/** The note a question is about: the sheet in front, or the one lying beside the conversation. Never a locked one. */
export function noteBeside(ws: W.Workspace): string | undefined {
  const { tabs, active } = W.activeGroup(ws);
  const at = tabs.findIndex((t) => t.id === active);
  const near = tabs[at]?.type === 'ask' ? [tabs[at - 1], tabs[at + 1]] : [tabs[at]];
  return near.find((t) => t?.path && ABOUT.has(t.type) && !isPrivatePath(t.path))?.path;
}

/** Only the note beside it, or all the notes. */
export const askOnly = (only: boolean): void => set({ only });

/** Asks. While an answer is being written the question waits, and goes when its turn comes. */
export async function sendChat(question: string, note?: string, attachments?: ChatAttachment[]): Promise<void> {
  listen();
  if (!canAnswer()) return draftInChat(question, note);
  const files = attachments ?? store.attachments.flatMap((a) => (a.ready ? [a.ready] : []));
  const words = question.trim();
  if (!words && !files.length) return;
  const ask: QueuedAsk = { id: newId(), question: words, attachments: files, ...(note ? { note } : {}), ...(note && store.only ? { only: true } : {}) };
  set({ queued: [...store.queued, ask], ...(attachments ? {} : { attachments: [] }) });
  await next();
}

/** The next question in the queue, once nothing is being written. */
async function next(): Promise<void> {
  const [ask, ...rest] = store.queued;
  if (!ask || store.requestId) return;
  const q: ChatMessage = { id: ask.id, role: 'user', content: ask.question, ...(ask.note ? { note: ask.note } : {}), ...(ask.only ? { only: true } : {}), ...(ask.attachments.length ? { attachments: ask.attachments } : {}) };
  const done = settled(q, rest);
  if (done) {
    await done;
    return next();
  }
  const messages = [...store.messages, q];
  await write(messages, q, { queued: rest });
}

/** What an answer wrote in pencil in a note, to keep or rub out from here. state/suggestions.ts says how: this file knows
 *  no editor. */
interface Pencil { left(path: string): number; keep(path: string): Promise<number>; rubOut(path: string): void }
let inPencil: Pencil = { left: () => 0, keep: async () => 0, rubOut: () => undefined };
export const pencilBy = (p: Pencil): void => void (inPencil = p);

/** A yes or a no typed under something that waits for one: it is done here, as its button would do it, and no AI is asked. */
function settled(q: ChatMessage, queued: QueuedAsk[]): Promise<void> | null {
  const under = store.messages.at(-1);
  const yes = saysGo(q.content);
  if (under?.role !== 'assistant' || q.attachments?.length || (!yes && !saysNo(q.content))) return null;
  const cards = under.waiting?.filter((w) => w.state === 'waiting') ?? [];
  const changes = under.proposals?.filter((p) => !p.state) ?? [];
  const pencil = under.suggested?.filter((s) => inPencil.left(s.path)) ?? [];
  if (!cards.length && !changes.length && !pencil.length) return null;
  // What waited goes with the yes, so it is said once, where they are looking.
  const answer: ChatMessage = { id: newId(), role: 'assistant', content: '', ...(under.waiting ? { waiting: cards } : {}), ...(changes.length ? { proposals: changes } : {}), ...(pencil.length ? { suggested: pencil } : {}) };
  const rest = store.messages.map((m) => {
    if (m.id !== under.id) return m;
    const waiting = m.waiting?.filter((w) => w.state !== 'waiting');
    const proposals = m.proposals?.filter((p) => p.state);
    const suggested = m.suggested?.filter((s) => !pencil.includes(s));
    return { ...m, waiting: waiting?.length ? waiting : undefined, proposals: proposals?.length ? proposals : undefined, suggested: suggested?.length ? suggested : undefined };
  });
  set({ messages: [...rest, q, answer], queued, requestId: answer.id });
  const all = async () => {
    if (yes) await doEvery(cards.map((c) => c.id));
    else for (const c of cards) await leaveWaiting(c.id);
    for (const p of changes) {
      if (yes) await acceptProposal(answer.id, p.id);
      else dismissProposal(answer.id, p.id);
    }
    for (const s of pencil) {
      if (yes && (await inPencil.keep(s.path))) continue;
      if (!yes) inPencil.rubOut(s.path);
      choseFor(answer.id, s.path, yes ? 'kept' : 'discarded');
    }
  };
  return all().catch(showError).finally(() => store.requestId === answer.id && set({ requestId: null }));
}

/** What came of what an answer put to them, in words for the next question: its own words were written before it. */
function cameOf(m: ChatMessage): string[] {
  // "Move 5 things to Recently deleted" says nothing later without their names.
  const of = (w: ChatWaiting) => { const what = w.facts?.find((f) => f.label === 'What')?.value; return what ? ` (${what})` : ''; };
  const how = { done: 'they said yes and it is done', left: 'they said no, or put it back', waiting: 'it still waits for their yes' };
  return [
    ...(m.waiting ?? []).map((w) => `${w.words}${of(w)}: ${how[w.state]}`),
    ...(m.proposals ?? []).map((p) => `Changes to ${p.name}: ${p.state === 'accepted' ? how.done : p.state ? how.left : how.waiting}`),
    ...(m.undone ? ['They undid what this answer changed'] : []),
  ];
}

/** Changes its mind about a question still waiting. */
export const dropQueued = (id: string): void => set({ queued: store.queued.filter((q) => q.id !== id) });

/** The turns sent for a question: the conversation up to it, a failed answer with no words left out. */
export function turnsUpTo(messages: readonly ChatMessage[], questionId: string): ChatTurn[] {
  return messages
    .slice(0, messages.findIndex((m) => m.id === questionId) + 1)
    .map((m) => ({ m, came: m.role === 'assistant' ? cameOf(m) : [] }))
    .filter(({ m, came }) => m.content.trim() || m.attachments?.length || came.length)
    .map(({ m, came }) => ({ role: m.role, content: m.content.trim() ? m.content : came.map((c) => `${c}.`).join(' '), ...(m.attachments?.length ? { attachments: m.attachments } : {}), ...(m.did || came.length ? { did: { ...m.did, ...(came.length ? { came } : {}) } } : {}) }));
}

/** One answer written under its question. */
async function write(messages: ChatMessage[], q: ChatMessage, patch: Partial<ChatStore> = {}): Promise<void> {
  const requestId = crypto.randomUUID();
  const answer: ChatMessage = { id: newId(), role: 'assistant', content: '', pending: true };
  set({ ...patch, messages: [...messages, answer], requestId });
  const r: ChatResult = await window.nv.ai
    .chat(requestId, turnsUpTo(messages, q.id), { scope: q.only ? 'note' : 'all', ...(q.note ? { note: q.note, noteText: docs.text(q.note) } : {}), folders: store.folders })
    .catch((err: unknown) => ({ text: '', sources: [], error: errorMessage(err) }));
  const cards = { ...(r.changes ? { changes: r.changes } : {}), ...(r.waiting?.length ? { waiting: r.waiting } : {}) };
  if (stopped.delete(requestId)) {
    // It already reads as stopped. What it changed before it noticed can still be undone.
    if (r.changes || r.waiting?.length) change(answer.id, cards);
    return;
  }
  const { text, changes, waiting, ...rest } = r;
  const was = find(answer.id);
  set({
    // A conversation begun since has its own answer coming.
    requestId: store.requestId === requestId ? null : store.requestId,
    messages: store.messages.map((m) => (m.id === answer.id ? { ...m, ...rest, ...cards, content: text || (r.waiting?.length ? '' : m.content), steps: r.steps ?? m.steps, pending: false } : m)),
  });
  if (!was || !onShow()) said(answer.id, r);
  await next();
}

/** Whether the conversation can be read now, where it lies on the desk. */
const onShow = (): boolean => !!document.querySelector('.d-sheet[data-type="ask"]:not([data-folded])');

/** An answer that landed while the person was elsewhere. */
function said(answerId: string, r: ChatResult): void {
  if (r.changes) return toast(`${changeWords(r.changes)}.`, { label: 'Undo', run: () => void undoFrom(answerId, r.changes!.turnId) });
  toast(r.waiting?.length ? 'The assistant would like a yes before it goes on.' : r.error ? 'The assistant couldn’t answer.' : 'Your answer is ready.', { label: 'Read it', run: openTalk });
}

/** Opens the conversation and asks, about a note when one is given. */
export function askInChat(text: string, note?: string): void {
  if (!canAnswer()) return draftInChat(text, note);
  openTalk();
  if (text.trim()) void sendChat(text, note, []);
}

/** Opens the conversation with words in the line, for the person to finish: nothing is asked until they press Enter. */
export function draftInChat(text: string, _note?: string): void {
  openTalk();
  // The line takes the keys once the sheet is in front.
  requestAnimationFrame(() => focusLine(text));
}

/** What the assistant can do in a pack, listed to choose from. */
export function askAboutPack(pack: string): void {
  newChat();
  set({ pack });
  openTalk();
}

/** Carries on from something already asked and answered elsewhere: it starts a conversation, and nothing is asked twice. */
export function carryOn(question: string, answer: Omit<ChatMessage, 'id' | 'role'>): void {
  newChat();
  set({ messages: [{ id: newId(), role: 'user', content: question }, { ...answer, id: newId(), role: 'assistant', pending: false }] });
  openTalk();
  requestAnimationFrame(() => focusLine(''));
}

/** Asks the last question again. The answers it already had stay, with their Undo. */
export async function retryChat(): Promise<void> {
  const q = store.messages.findLast((m) => m.role === 'user');
  if (q && !store.requestId) await write(store.messages, q);
}

export function stopChat(): void {
  const { requestId } = store;
  if (!requestId) return;
  // The answer settles at once: a long look can take a moment to notice.
  stopped.add(requestId);
  void window.nv.ai.cancel(requestId);
  set({ requestId: null, messages: store.messages.map((m) => (m.pending ? { ...m, pending: false, stopped: true } : m)) });
}

/** Sends what was waiting when the answer before it was stopped. */
export const goOn = (): void => void next();

// ── Conversations ──

/** A clean sheet: the conversation on show is put away. */
export function newChat(): void {
  putAway(store.id, store.messages);
  stopChat();
  set({ id: newId(), messages: [], requestId: null, queued: [], attachments: [], folders: [], only: false, pack: undefined });
}

/** The same, with the cursor in the line for the first question. */
export function startAgain(): void {
  newChat();
  requestAnimationFrame(() => focusLine(''));
}

/** Earlier conversations about these notes, newest first. */
export const pastChats = (): PastChat[] => past.filter((c) => c.library === library && c.id !== store.id);

/** When a conversation was put away: the time today, else the day. */
export function pastWhen(at: number): string {
  const d = new Date(at);
  return formatDate(d.toDateString() === new Date().toDateString() ? 'h:mm a' : d.getFullYear() === new Date().getFullYear() ? 'D MMM' : 'D MMM YYYY', d);
}

export function openPastChat(id: string): void {
  const chat = past.find((c) => c.id === id);
  if (!chat || chat.id === store.id) return;
  newChat();
  set({ id: chat.id, messages: chat.messages });
  void checkUndoable();
  void freshCards();
}

/** One earlier conversation let go, or all of them. What they changed in the notes stays as it is. */
export function forgetPastChats(id?: string): void {
  writePast(past.filter((c) => (id ? c.id !== id : c.library !== library)));
  set({});
}

/** The notes now open: a conversation about others is put away under them. */
export function chatLibrary(next: string | null): void {
  const now = next ?? '';
  if (now === library) return;
  if (library) newChat();
  library = now;
  void window.nv.ai.waiting().then((waiting) => set({ waiting }), () => undefined);
}

/** One answer taken out, with its question when no other answer is left under it. */
export function removeAnswer(id: string): void {
  const at = store.messages.findIndex((m) => m.id === id);
  if (at < 0 || store.messages[at].pending) return;
  const alone = store.messages[at - 1]?.role === 'user' && store.messages[at + 1]?.role !== 'assistant';
  set({ messages: store.messages.filter((_, i) => i !== at && !(alone && i === at - 1)) });
}

export const markAnswer = (id: string, to: Pick<ChatMessage, 'savedAs'>): void => change(id, to);
export const choseFor = (id: string, path: string, what: 'kept' | 'discarded' | 'undone'): void => change(id, { chose: { ...find(id)?.chose, [path]: what } });

// ── What came of an answer ──

const putCard = (card: ChatWaiting | null): void => {
  if (card) set({ messages: store.messages.map((m) => (m.waiting?.some((w) => w.id === card.id) ? { ...m, waiting: m.waiting.map((w) => (w.id === card.id ? card : w)) } : m)) });
};

/** Yes: it is done now, exactly as it was offered. */
export async function doWaiting(id: string): Promise<void> {
  try {
    const card = await window.nv.ai.doWaiting(id);
    putCard(card);
    if (card?.state === 'waiting' && card.result) toast(card.result);
  } catch (err) {
    showError(err);
  }
}
export async function leaveWaiting(id: string): Promise<void> {
  try {
    putCard(await window.nv.ai.leaveWaiting(id));
  } catch (err) {
    showError(err);
  }
}
/** Yes to all of them, one after the other, stopping at the first that can't be done. */
export async function doEvery(ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    await doWaiting(id);
    if (store.messages.some((m) => m.waiting?.some((w) => w.id === id && w.state === 'waiting'))) return;
  }
}
/** What a card did, put back. */
export async function undoWaiting(card: ChatWaiting): Promise<void> {
  if (!card.changes) return;
  try {
    const r = await window.nv.ai.undo(card.changes.turnId);
    if (r.ok) putCard({ ...card, changes: undefined, result: r.words });
    else toast(r.words);
  } catch (err) {
    showError(err);
  }
}

/** Everything an answer changed, put back. */
export async function undoAnswer(id: string): Promise<void> {
  const m = find(id);
  if (!m?.changes || m.undone || m.undoGone) return;
  try {
    const r = await window.nv.ai.undo(m.changes.turnId);
    change(id, r.ok ? { undone: r.words } : { undoGone: true });
    if (!r.ok) toast(r.words);
  } catch (err) {
    showError(err);
  }
}
/** Undo from the word at the foot: works after the conversation has been put away too. */
async function undoFrom(id: string, turnId: string): Promise<void> {
  if (find(id)) return undoAnswer(id);
  try {
    toast((await window.nv.ai.undo(turnId)).words);
  } catch (err) {
    showError(err);
  }
}

const setProposal = (messageId: string, id: string, to: Partial<ProposalCard>) => change(messageId, { proposals: find(messageId)?.proposals?.map((p) => (p.id === id ? { ...p, ...to } : p)) });

/** A change to a project, said yes to: written if the project hasn't changed since. */
export async function acceptProposal(messageId: string, id: string): Promise<void> {
  const r = await window.nv.ai.applyProposal(id).catch((err: unknown) => ({ ok: false, words: errorMessage(err), turnId: undefined }));
  setProposal(messageId, id, r.ok ? { state: 'accepted', words: r.words, turnId: r.turnId } : { state: 'failed', words: r.words });
}
export async function acceptAllProposals(messageId: string): Promise<void> {
  for (const p of find(messageId)?.proposals ?? []) if (!p.state) await acceptProposal(messageId, p.id);
}
export const dismissProposal = (messageId: string, id: string): void => setProposal(messageId, id, { state: 'dismissed', words: 'Left as it was.' });
export async function undoProposal(messageId: string, id: string): Promise<void> {
  const p = find(messageId)?.proposals?.find((x) => x.id === id);
  if (!p?.turnId) return;
  try {
    const r = await window.nv.ai.undo(p.turnId);
    if (r.ok) setProposal(messageId, id, { state: 'undone', words: r.words });
    else toast(r.words);
  } catch (err) {
    showError(err);
  }
}

// ── What goes with a question ──

/** Files dropped, pasted or chosen: each made ready (a picture sized, a document read), or said why it can't go. */
export function attachFiles(files: File[]): void {
  const room = ATTACH_LIMITS.perMessage - store.attachments.length;
  if (files.length > room) toast(room > 0 ? `Up to ${ATTACH_LIMITS.perMessage} files go with one question: the first ${room} were taken.` : `Up to ${ATTACH_LIMITS.perMessage} files go with one question.`);
  for (const file of files.slice(0, Math.max(0, room))) {
    const id = newId();
    set({ attachments: [...store.attachments, { id, name: file.name || 'Pasted picture' }] });
    prepareAttachment(file).then(
      (ready) => set({ attachments: store.attachments.map((a) => (a.id === id ? { id, name: ready.name, ready } : a)) }),
      (err: unknown) => {
        const there = store.attachments.some((a) => a.id === id);
        set({ attachments: store.attachments.filter((a) => a.id !== id) });
        if (there) toast(`“${file.name || 'The picture'}” can’t go with it. ${errorMessage(err)}`, undefined, 7000);
      },
    );
  }
}
export const removeAttachment = (id: string): void => set({ attachments: store.attachments.filter((a) => a.id !== id) });

/** A folder on this PC for the assistant to read, chosen in the system's own window: null when none was. */
export async function addChatFolder(): Promise<string | null> {
  const folder = await window.nv.ai.addFolder();
  if (folder && !store.folders.includes(folder)) set({ folders: [...store.folders, folder] });
  return folder || null;
}
export const removeChatFolder = (folder: string): void => set({ folders: store.folders.filter((f) => f !== folder) });

/** Projects set up from a folder the person picks, which the assistant then reads. */
export async function setUpProjectsFromFolder(): Promise<void> {
  if (!canAnswer()) return draftInChat('');
  if (!(await addChatFolder())) return;
  askInChat('Set up my projects from the folder I added: one project for each project in it, read properly, with everything a progress report needs.');
}
