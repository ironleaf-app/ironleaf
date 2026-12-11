// node --test tests/chat-choices.test.mjs — the chat's choices show (11 Dec 2026): a card once decided folds to one
// line, New chat puts the old one under Past chats, and nothing in the chat scrolls sideways.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, 'src/renderer/src', p), 'utf8');
const panel = read('panels/ChatPanel.tsx');
const chat = read('state/chat.ts');

test('a decided card says what was chosen, and folds', () => {
  for (const words of ["'Kept'", "'Discarded'", "'Reviewed'"]) assert.ok(panel.includes(words), words);
  assert.ok(panel.includes('is-settled'), 'the decided card folds to its one line');
  // Changes are only ever put into a loaded note: kept from the card, the note is loaded first, or they would be lost.
  const keep = read('state/suggestions.ts').match(/export async function keepAllFromChat[\s\S]*?\n}/)[0];
  assert.ok(keep.indexOf('docs.acquire(path)') > 0 && keep.indexOf('docs.acquire(path)') < keep.indexOf('keepAllSuggestions(path)'), 'the note is loaded before its changes go in');
});

test('New chat keeps the old one, under the notes it was about', () => {
  const clear = chat.match(/export function clearChat\(\): void \{[\s\S]*?\n}/)[0];
  assert.ok(clear.indexOf('putAway(') > 0 && clear.indexOf('putAway(') < clear.indexOf('messages: []'), 'put away before it is emptied');
  const library = chat.match(/export function chatLibrary[\s\S]*?\n}/)[0];
  assert.ok(library.indexOf('clearChat()') < library.indexOf('keptLibrary = now'), 'another vault’s chat is filed under its own vault');
  assert.ok(chat.includes('past.filter((c) => c.library === keptLibrary && c.id !== store.id)'), 'only this vault’s chats are listed');
  assert.ok(chat.includes('requestId: store.requestId === requestId ? null : store.requestId'), 'a late answer never ends a new chat’s own');
});

test('the chat never scrolls sideways; wide tables and code scroll inside themselves', () => {
  const css = read('styles/search-ask-87.css');
  assert.match(css, /\.app \.chat-log \{ overflow-x: hidden; \}/);
  assert.match(css, /\.chat \.chat-answer table \{[^}]*overflow-x: auto/);
  assert.match(css, /\.chat \.chat-answer pre \{[^}]*overflow-x: auto/);
});
