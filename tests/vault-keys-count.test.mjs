// node --test tests/vault-keys-count.test.mjs — Settings › Keys counts what it shows (t21, 8 Nov 2026). The "N
// changed" count read every command while the list shows the survivors once, so a changed alias key the list hides
// still counted and the count and the list disagreed. The count reads the shown rows only. Since the t28 follow-up
// an alias's keys show under its survivor as sub-rows, so the shown rows are the survivors with their keyed
// aliases, and the count counts those — still never a key the list hides. Fails first: the count reads COMMANDS.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const keysFn = () => readFileSync(path.join(root, 'src/renderer/src/desk/sheets/settings/Keys.tsx'), 'utf8');

test('the changed count counts the shown rows, survivors and alias keys alike', () => {
  const keys = keysFn();
  assert.ok(keys.includes('listedCommands()'), 'the list shows the survivors once');
  assert.ok(keys.includes('keyedAliases(COMMANDS, hotkeys, c.id)'), 'each with its keyed aliases beneath');
  assert.ok(/const changed = all\.flat\(\)\.filter\(/.test(keys), 'the count reads the rows of the list, never narrowed by the box');
  assert.ok(!/const changed = COMMANDS\.filter\(/.test(keys), 'never every command behind it');
});

test('a changed row still marks itself where it shows', () => {
  const keys = keysFn();
  assert.ok(keys.includes('c.id in hotkeys && <Tool'), 'each shown row marks its own change');
  assert.ok(keys.includes('Put back the {changed} you changed'), 'the count still says what it is');
});
