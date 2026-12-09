// SPDX-License-Identifier: AGPL-3.0-or-later
// Style snippets, the main side (3.1, 10 Dec 2026, plan row #30). The snippets folder is in the vault's own settings
// folder (.neuralvault/snippets/), beside plugins (src/main/plugins.ts), so a vault's looks travel with it, and which
// ones are switched on is the vault's setting too (prefs.snippets, src/shared/vault-settings.ts); nothing is on until the
// person turns it on, and a vault from elsewhere runs none on this PC until its person says yes here (3.1 round 5:
// prefs.snippetsOkHere, src/renderer/src/lib/snippets.ts). Each file is read only by a plain name, no bigger than the limit, and cleaned
// (src/shared/css-snippets.ts) before the window ever sees it.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { cleanSnippet, isSnippetName, SNIPPET_MAX_BYTES, SNIPPETS_DIR, type SnippetInfo } from '../shared/css-snippets';
import { ID_DIR } from '../shared/vault-home';

export interface SnippetsDeps {
  handle(channel: string, fn: (...args: any[]) => unknown): void;
  /** The open vault's folder, or null while none is. */
  vaultRoot(): string | null;
  openPath(abs: string): Promise<string>;
}

export const snippetsDir = (vaultRoot: string): string => path.join(vaultRoot, ID_DIR, SNIPPETS_DIR);

/** The snippets in the folder (plain .css names only), each with what cleaning would take out. */
export async function listSnippets(vaultRoot: string): Promise<SnippetInfo[]> {
  const dir = snippetsDir(vaultRoot);
  const names = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: SnippetInfo[] = [];
  for (const e of names) {
    if (!e.isFile() || !isSnippetName(e.name)) continue;
    const got = await readSnippet(vaultRoot, e.name);
    if (got) out.push({ name: e.name, size: got.size, dropped: got.dropped });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 50);
}

/** One snippet, cleaned; null when it isn't there or isn't a plain name. */
export async function readSnippet(vaultRoot: string, name: string): Promise<{ css: string; dropped: string[]; size: number } | null> {
  if (!isSnippetName(name)) return null;
  const dir = snippetsDir(vaultRoot);
  const abs = path.join(dir, name);
  if (path.dirname(abs) !== dir) return null;
  const st = await fsp.lstat(abs).catch(() => null);
  if (!st || !st.isFile()) return null;
  if (st.size > SNIPPET_MAX_BYTES)
    return {
      css: '',
      dropped: ['the whole file: it is too big'],
      size: st.size,
    };
  const text = await fsp.readFile(abs, 'utf8').catch(() => null);
  if (text === null) return null;
  return { ...cleanSnippet(text), size: st.size };
}

export function registerSnippets(d: SnippetsDeps): void {
  const root = (): string => {
    const r = d.vaultRoot();
    if (!r) throw new Error('Open a vault first.');
    return r;
  };
  d.handle('snippets:list', async () => {
    const r = d.vaultRoot();
    return r ? listSnippets(r) : [];
  });
  d.handle('snippets:read', async (names: unknown) => {
    const r = d.vaultRoot();
    if (!r || !Array.isArray(names)) return [];
    const out: { name: string; css: string }[] = [];
    for (const n of names.slice(0, 50)) {
      if (typeof n !== 'string') continue;
      const got = await readSnippet(r, n);
      if (got?.css) out.push({ name: n, css: got.css });
    }
    return out;
  });
  d.handle('snippets:open-folder', async () => {
    const dir = snippetsDir(root());
    await fsp.mkdir(dir, { recursive: true });
    const failed = await d.openPath(dir);
    if (failed) throw new Error(failed);
    return true;
  });
}
