// node --test tests/locked-page.test.mjs — the Locked page's own promises (desk/sheets/Locked.tsx and locked/). The lock,
// the clipboard and the trail are the main side's and are tested there; here: what the window may do with a value.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const sheets = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'renderer', 'src', 'desk', 'sheets');
const read = (f) => readFileSync(path.join(sheets, f), 'utf8');
const all = () => ['Locked.tsx', ...readdirSync(path.join(sheets, 'locked')).map((f) => `locked/${f}`)].map(read).join('\n');

test('a value reaches the window only while it is held, and never after', () => {
  const src = read('locked/Secrets.tsx');
  assert.ok(src.includes('withStepUp(async () => (held.current ? window.nv.secrets.reveal(id) : null))'), 'asked for through the step-up, and only while held');
  assert.equal((all().match(/secrets\.reveal\(/g) ?? []).length, 1, 'in one place');
  assert.ok(src.includes('else if (held.current)'), 'an answer that comes after it is let go is dropped');
  assert.ok(src.includes('window.setTimeout(hide, 20_000)'), 'twenty seconds at most');
  for (const end of ["window.addEventListener('blur', hide)", 'onLostPointerCapture={hide}', 'onKeyUp={hide}', 'onBlur={hide}']) assert.ok(src.includes(end), `${end} hides it`);
});

test('copying, changing and the lock keep their checks', () => {
  const src = all();
  assert.ok(src.includes('withStepUp(() => window.nv.secrets.copy(s.id))'), 'copies go through the main side, which clears the clipboard');
  assert.ok(src.includes('withStepUp(() => window.nv.secrets.update(s.id, input))'), 'changing one asks again where it must');
  assert.ok(src.includes('withStepUp(() => window.nv.private.changePassword(password))') && src.includes('withStepUp(() => window.nv.private.addThisPc())'), 'so do the password and this computer');
  assert.ok(src.includes('usePrivateWindowUse(!!status?.unlocked)'), 'use of the page keeps the idle lock honest');
  assert.ok(src.includes('window.nv.on.privateLocked('), 'a lock from anywhere shuts the page');
  assert.ok(src.includes('unlockedPhrase(prefs.secretsKeepUnlocked, prefs.privateLockMinutes)'), 'and it says when it locks');
  assert.ok(!/console\.|localStorage/.test(src), 'nothing is logged or kept in the window');
});

test('a row of the trail opens its note by where it is, never a secret', () => {
  assert.ok(read('locked/Activity.tsx').includes("item.startsWith('Secret: ') ? null : resolveAny(item)"));
});
