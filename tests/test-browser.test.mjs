// The interface tests find their browser: the newest headless Chromium Playwright has installed, on any system.

import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newestShell, playwrightFolder } from './test-browser.mjs';

test('the newest installed browser is found, whatever its version', (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'ironleaf-browsers-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const put = (...parts) => {
    const file = path.join(folder, ...parts);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, '');
    return file;
  };
  assert.equal(newestShell(path.join(folder, 'not-there')), '');
  assert.equal(newestShell(folder), '');
  put('chromium-2000', 'chrome-linux64', 'chrome');
  assert.equal(newestShell(folder), '', 'a Chromium with a window is not one');
  const old = put('chromium_headless_shell-999', 'chrome-linux', 'headless_shell');
  assert.equal(newestShell(folder), old);
  const newer = put('chromium_headless_shell-1255', 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
  assert.equal(newestShell(folder), newer, '1255 is newer than 999');
  mkdirSync(path.join(folder, 'chromium_headless_shell-1300'));
  assert.equal(newestShell(folder), newer, 'one half installed is passed over');
});

test('Playwright’s folder on each system', () => {
  const home = path.join('people', 'sam');
  assert.equal(playwrightFolder({}, 'linux', home), path.join(home, '.cache', 'ms-playwright'));
  assert.equal(playwrightFolder({}, 'darwin', home), path.join(home, 'Library', 'Caches', 'ms-playwright'));
  assert.equal(playwrightFolder({}, 'win32', home), path.join(home, 'AppData', 'Local', 'ms-playwright'));
  assert.equal(playwrightFolder({ PLAYWRIGHT_BROWSERS_PATH: 'elsewhere' }, 'linux', home), 'elsewhere');
});
