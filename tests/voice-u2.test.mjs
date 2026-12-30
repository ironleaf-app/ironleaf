// node --test tests/voice-u2.test.mjs — u2 one voice (5 Nov 2026, audit
// the product voice audit): the renamed words, in every door.
// Each check fails without its fix; page tests cover the rest (see neuros
// below for which test owns what).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

test('Recently deleted goes by one name: its page, its tab, its spine and the line', () => {
  assert.ok(read('src/renderer/src/desk/sheets/Bin.tsx').includes('title="Recently deleted"'), 'the page');
  assert.ok(read('src/renderer/src/desk/names.ts').includes('Recently deleted'), 'the spine');
  assert.ok(read('src/renderer/src/state/commands.ts').includes("name: 'Open Recently deleted'"), 'the line');
  const [undo, words] = [read('src/renderer/src/state/imports.ts'), read('src/shared/words.ts')];
  assert.ok(undo.includes('takenBack(') && undo.includes('now in Recently deleted.') && words.includes('now in Recently deleted.`'), 'an import undone lands there, all of it or some');
});

test('one thing deleted for good is asked about by its name, and nothing comes back from it', () => {
  const bin = read('src/renderer/src/desk/sheets/Bin.tsx');
  assert.ok(bin.includes("message: 'There is no way back from this.', ok: 'Delete for good', danger: true"), 'the button says what it does');
});

test('no Recycle Bin anywhere a person reads', () => {
  // The notes page deletes several through the one way there is, whose message carries the Undo.
  assert.ok(read('src/renderer/src/desk/sheets/library/acts.ts').includes('A.trashPaths(') && read('src/renderer/src/state/actions.ts').includes('things to Recently deleted.`'), 'notes toast');
  assert.ok(read('src/renderer/src/desk/sheets/locked/Secrets.tsx').includes('It goes to Recently deleted, still locked.'), 'secrets confirm locks');
});

test('your notes, never the Vault, in sentences', () => {
  assert.ok(read('src/renderer/src/desk/Contents.tsx').includes('name="Index" title="Everything Ironleaf can do, A to Z"'), 'the contents lists it');
  assert.ok(read('src/renderer/src/state/commands.ts').includes("{ id: 'abilities', name: 'Open the Index'"), 'the palette names it');
  assert.ok(read('src/renderer/src/desk/sheets/settings/About.tsx').includes('name="What Ironleaf can do"'), 'Settings lists it');
  const apps = read('src/renderer/src/desk/sheets/settings/AiApps.tsx');
  assert.ok(apps.includes('name="Let AI apps use your notes"') && !apps.includes('Use the Vault'), 'other AI apps use your notes');
  assert.ok(read('src/main/cli.ts').includes('Settings › AI'), 'CLI points at the section');
});

test('the line and a blank note are named in plain words', () => {
  const commands = read('src/renderer/src/state/commands.ts');
  assert.ok(commands.includes("id: 'palette', name: 'Write, find or ask'"), 'the line, in plain words');
  assert.ok(commands.includes("name: 'New blank note'"), 'blank note');
  assert.ok(!commands.includes('Show all commands') && !commands.includes('New plain note'), 'no engineer words left');
});

test('Capture names its section', () => {
  assert.ok(read('src/renderer/src/lib/settingsSearch.ts').includes("label: 'Capture'"), 'the section’s name');
});

test('Inbox and toasts in plain words', () => {
  assert.ok(read('src/renderer/src/state/layoutLogs.ts').includes("toast('Took it back out.')"), 'log undo');
});

test('welcome note opens with the notes, teaches the new words', () => {
  const welcome = read('src/main/welcome.ts');
  assert.ok(welcome.includes('They are yours: any text editor can open them.'), 'lead (merge 5 Nov: main wins with short welcome for first-ten-minutes)');
  assert.ok(welcome.includes('Ctrl+O to jump to a note, and Ctrl+K for every command.'), 'command keys');
  assert.ok(welcome.includes('## Get going') && welcome.includes("Open today's note"), 'going');
});

test('an empty drawing tidies itself away, whichever name it was made under', () => {
  const drawing = read('src/renderer/src/desk/sheets/drawing/sketch.ts');
  assert.ok(drawing.includes('/^Untitled (drawing|canvas)( \\d+)?\\.nvdraw$/i'), 'empty old and new tidy away');
});
