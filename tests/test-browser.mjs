// The browser the interface tests drive: a headless Chromium. HEADLESS_SHELL names one; otherwise it is the newest one
// Playwright has installed, whatever its version. SHELL is its path, or '' when there is none; NO_SHELL says what to do.
// `npx playwright install --only-shell chromium` installs one (CONTRIBUTING.md, "The interface tests").

import { existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Where Playwright keeps its browsers on this computer. */
export function playwrightFolder(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.PLAYWRIGHT_BROWSERS_PATH && env.PLAYWRIGHT_BROWSERS_PATH !== '0') return env.PLAYWRIGHT_BROWSERS_PATH;
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'ms-playwright');
  if (platform === 'darwin') return path.join(home, 'Library', 'Caches', 'ms-playwright');
  return path.join(env.XDG_CACHE_HOME || path.join(home, '.cache'), 'ms-playwright');
}

const list = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

/** The newest headless Chromium in a Playwright folder, or ''. */
export function newestShell(folder) {
  const versions = list(folder)
    .map((name) => ({ name, version: Number(/^chromium_headless_shell-(\d+)$/.exec(name)?.[1] ?? NaN) }))
    .filter((v) => Number.isFinite(v.version))
    .sort((a, b) => b.version - a.version);
  for (const { name } of versions) {
    // One folder for the system it runs on; its name and the program's have both changed between versions.
    for (const system of list(path.join(folder, name))) {
      for (const program of ['chrome-headless-shell', 'chrome-headless-shell.exe', 'headless_shell', 'headless_shell.exe']) {
        const file = path.join(folder, name, system, program);
        if (existsSync(file)) return file;
      }
    }
  }
  return '';
}

export const SHELL = process.env.HEADLESS_SHELL || newestShell(playwrightFolder());

export const NO_SHELL = process.env.HEADLESS_SHELL
  ? `HEADLESS_SHELL names a file that isn’t there: ${process.env.HEADLESS_SHELL}`
  : 'no headless Chromium: run "npx playwright install --only-shell chromium", or set HEADLESS_SHELL to one you have';
