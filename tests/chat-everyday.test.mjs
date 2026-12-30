// The conversation as a person uses it: asking again asks the question (never the answer it had), a question asked while
// one is being answered waits its turn, Stop settles at once and keeps what was changed, Undo that has gone says so, and
// conversations stay with the notes they are about. The app's own code, with its window stood in; no model is called.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { load } from './desk-load.mjs';

const kept = new Map();
const asked = [];
const undone = [];
let answer, undo, held, cards, library = 0;
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k) };
globalThis.document = { querySelector: () => ({}) };
globalThis.requestAnimationFrame = (fn) => fn();
globalThis.window = {
  nv: {
    ai: {
      chat: (id, turns, options) => (asked.push({ id, turns, options }), answer(id, turns, options)),
      cancel: async () => undefined,
      undo: async (turnId) => (undone.push(turnId), undo(turnId)),
      undoable: async (ids) => held(ids),
      waiting: async () => cards,
      onWaiting() {},
    },
    on: { chatDelta() {}, chatStep() {} },
  },
};
globalThis.said = [];
const C = await load('src/renderer/src/state/chat.ts', {
  react: 'export const useSyncExternalStore = (on, now) => now();',
  '../desk/lineFocus': 'export const focusLine = (words) => globalThis.said.push(["line", words]);',
  '../lib/attach': 'export const prepareAttachment = async () => { throw new Error("none here"); };',
  './docs': 'export const docs = { onRename() {}, text: () => undefined };',
  './fit': 'export const openTalk = () => {};',
  './store': 'export const getState = () => ({ settings: { ai: { ready: true } } }); export const showError = (e) => globalThis.said.push(["error", String(e)]); export const toast = (words) => globalThis.said.push(["toast", words]);',
});
const now = () => C.useChat();
const lines = () => now().messages.map((m) => [m.role, m.content]);
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  C.chatLibrary(`/notes-${++library}`);
  asked.length = undone.length = globalThis.said.length = 0;
  answer = async () => ({ text: 'An answer.', sources: [] });
  undo = async () => ({ ok: true, words: 'Put back.' });
  held = async (ids) => ids;
  cards = [];
});

test('asking again sends the question again, never the answer it had', async () => {
  await C.sendChat('What is on the porch list?');
  await C.sendChat('And the gate?');
  await C.retryChat();
  assert.deepEqual(asked.at(-1).turns.map((t) => [t.role, t.content]), [['user', 'What is on the porch list?'], ['assistant', 'An answer.'], ['user', 'And the gate?']]);
  assert.equal(now().messages.filter((m) => m.role === 'assistant').length, 3, 'the answers it had stay');
});

test('a question asked while one is being answered waits its turn, and can be taken back', async () => {
  const land = [];
  answer = () => new Promise((r) => land.push(r));
  const first = C.sendChat('When does the shed roof go on?');
  void C.sendChat('And the gutters?');
  void C.sendChat('Never mind this one');
  assert.equal(asked.length, 1);
  assert.deepEqual(now().queued.map((q) => q.question), ['And the gutters?', 'Never mind this one']);
  C.dropQueued(now().queued[1].id);
  land[0]({ text: 'Friday.', sources: [] });
  await settle();
  assert.equal(asked.length, 2);
  assert.equal(asked[1].turns.at(-1).content, 'And the gutters?');
  land[1]({ text: 'Saturday.', sources: [] });
  await first;
  await settle();
  assert.deepEqual(lines(), [['user', 'When does the shed roof go on?'], ['assistant', 'Friday.'], ['user', 'And the gutters?'], ['assistant', 'Saturday.']]);
});

test('Stop settles the answer at once; what lands late brings only what it changed, with its Undo', async () => {
  let land;
  answer = () => new Promise((r) => (land = r));
  const asking = C.sendChat('Tidy the porch notes');
  C.stopChat();
  assert.equal(now().requestId, null, 'free to ask again');
  assert.equal(now().messages.at(-1).stopped, true);
  land({ text: 'Late words.', sources: [], changes: { turnId: 'late', made: 0, changed: 1, moved: 0, paths: ['Porch.md'] } });
  await asking;
  assert.equal(now().messages.at(-1).content, '');
  assert.equal(now().messages.at(-1).changes.turnId, 'late');
});

test('an Undo Ironleaf no longer holds says so once, and is never shown as done', async () => {
  answer = async () => ({ text: 'Added.', sources: [], changes: { turnId: 'turn-1', made: 1, changed: 0, moved: 0, paths: ['Inbox.md'] } });
  await C.sendChat('Add a task to call the plumber');
  undo = async () => ({ ok: false, words: 'Those changes can’t be undone any more.' });
  const { id } = now().messages.at(-1);
  await C.undoAnswer(id);
  await C.undoAnswer(id);
  assert.equal(now().messages.at(-1).undone, undefined);
  assert.equal(now().messages.at(-1).undoGone, true);
  assert.deepEqual(globalThis.said, [['toast', 'Those changes can’t be undone any more.']]);
  assert.equal(undone.length, 1);
});

test('a conversation opened again offers Undo only for what can still be undone', async () => {
  answer = async (id) => ({ text: 'Done.', sources: [], changes: { turnId: id, made: 1, changed: 0, moved: 0, paths: ['A.md'] } });
  await C.sendChat('Make a note about the fence');
  await C.sendChat('And one about the gate');
  const { id, messages } = now();
  const second = messages.at(-1).changes.turnId;
  C.newChat();
  assert.deepEqual(C.pastChats().map((c) => c.title), ['Make a note about the fence']);
  held = async (ids) => ids.filter((x) => x === second);
  C.openPastChat(id);
  await settle();
  assert.deepEqual(now().messages.filter((m) => m.changes).map((m) => !!m.undoGone), [true, false]);
});

test('a question goes with the note beside it, and only that note when the person says so', async () => {
  await C.sendChat('Summarise this', 'Projects/Shed.md');
  assert.equal(asked.at(-1).options.scope, 'all');
  assert.equal(asked.at(-1).options.note, 'Projects/Shed.md');
  C.askOnly(true);
  await C.sendChat('And here?', 'Projects/Shed.md');
  assert.equal(asked.at(-1).options.scope, 'note');
  C.newChat();
  assert.equal(now().only, false, 'a new conversation starts with all the notes');
});

test('conversations stay with the notes they are about', async () => {
  await C.sendChat('What is due at the café?');
  const here = `/notes-${library}`;
  C.chatLibrary('/another');
  assert.equal(now().messages.length, 0, 'other notes start clean');
  assert.deepEqual(C.pastChats(), []);
  C.chatLibrary(here);
  assert.equal(C.pastChats().length, 1);
});

test('a card said yes to somewhere else reads as done here', async () => {
  answer = async () => ({ text: 'Ready.', sources: [], waiting: [{ id: 'w1', state: 'waiting', title: 'Move Suppliers' }] });
  await C.sendChat('Move Suppliers to Contacts');
  const { id } = now();
  C.newChat();
  cards = [{ id: 'w1', state: 'done', title: 'Move Suppliers' }];
  C.openPastChat(id);
  await settle();
  assert.equal(now().messages.at(-1).waiting[0].state, 'done');
});

test('“do it” under something that waits does it, there and then, and no AI is asked; “no” leaves it', async () => {
  const w = { id: 'w9', state: 'waiting', words: 'Move Suppliers to Recently deleted' };
  answer = async () => ({ text: 'Suppliers is out of date.', sources: [], waiting: [w] });
  await C.sendChat('Is anything out of date?');
  cards = [w];
  await C.sendChat('do it..');
  assert.equal(asked.length, 1, 'the AI was not asked again');
  assert.equal(now().requestId, null);
  assert.equal(now().messages.at(-3).waiting, undefined, 'the card went with the yes');
  assert.equal(now().messages.at(-1).waiting?.[0].id, 'w9');
  await C.sendChat('what did you do?');
  assert.equal(asked.length, 2);
});

test('an old conversation only read again keeps the day it is from', async () => {
  await C.sendChat('What is on the porch list?');
  const { id } = now();
  C.newChat();
  const at = C.pastChats().find((c) => c.id === id).at;
  await new Promise((r) => setTimeout(r, 15));
  C.openPastChat(id);
  await settle();
  C.newChat();
  assert.equal(C.pastChats().find((c) => c.id === id).at, at);
});
