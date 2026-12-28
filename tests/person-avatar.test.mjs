// node --test tests/person-avatar.test.mjs — never initials from the "You" placeholder (v10shell2, 2 Nov 2026,
// the reviewer from inputs/vault-today-shell.png: the header avatar showed "YO", the initials of the placeholder
// word "You", before the person's name landed). The foot and the header both read the one account chain now
// (p11-uniform-account round 2, 4 Nov 2026: licence name, then the notes' person, then "My account"), so neither
// ever sees the placeholder: the chain always yields words, and its first letter is the avatar. Each test fails
// without its fix.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const bar = () => read('src/renderer/src/views/ViewHeader.tsx');

test('no header avatar: whose notes these are is said once, in the band', () => {
  assert.ok(!bar().includes('HeaderAvatar') && !bar().includes('usePerson'), 'the header draws no avatar');
});

test('the person state stays null until the real name lands (no placeholder default)', () => {
  const src = noComments(read('src/renderer/src/state/person.ts'));
  assert.ok(src.includes('string | null'), 'the name is nullable');
  assert.ok(!src.includes("'You'") && !src.includes('"You"'), 'no placeholder in the state');
});
