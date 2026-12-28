// What Ironleaf puts in the computer's temporary folder: a note shared by e-mail with its PDF, a page of a scan while
// it is read, a file on its way into the vault. On Linux anybody with a login can look in that folder, so each is made
// in a folder only its owner can open. And none is left lying there: what is finished with goes at once, a shared note
// an hour after (the mail program has it by then) or on quitting, and whatever a crash left goes at the next start.

import { lstatSync, promises as fsp, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type TempKind = 'share' | 'asset' | 'ocr-pdf';

const MINUTE = 60_000;
/** Long enough for a mail program to have opened the draft. */
export const TEMP_KEEP_MS = 60 * MINUTE;

/** Only names Ironleaf gives, those of versions before 10 too: nothing else in the folder is ever touched. */
const OURS = /^(?:ironleaf-(?:share|asset|ocr-pdf)-[A-Za-z0-9]{6}|nv-asset-[A-Za-z0-9]{6}|nv-share-\d+-\d+\.(?:pdf|eml)|nv-edition-\d+-\d+\.pdf|nv-ink-\d+-\d+-[a-z0-9]+\.png|nv-site-preview)$/;

/** The folders this run made that are done with as soon as it ends. */
const working = new Set<string>();

/** A new folder nobody else can open. */
export async function privateTemp(kind: TempKind, base = os.tmpdir()): Promise<string> {
  await fsp.mkdir(base, { recursive: true });
  const dir = await fsp.mkdtemp(path.join(base, `ironleaf-${kind}-`));
  if (kind !== 'share') working.add(dir);
  return dir;
}

export async function dropTemp(dir: string): Promise<void> {
  working.delete(dir);
  await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
}

/** Clears what Ironleaf left that is older than `olderThan`. Never a link, never another person's. How many went. */
export function clearTemp({ olderThan = TEMP_KEEP_MS, base = os.tmpdir(), now = Date.now() }: { olderThan?: number; base?: string; now?: number } = {}): number {
  const me = process.getuid?.();
  let names: string[];
  try {
    names = readdirSync(base).filter((n) => OURS.test(n));
  } catch {
    return 0;
  }
  let gone = 0;
  for (const name of names) {
    const at = path.join(base, name);
    try {
      const st = lstatSync(at);
      if (st.isSymbolicLink() || (me !== undefined && st.uid !== me) || now - st.mtimeMs < olderThan) continue;
      rmSync(at, { recursive: true, force: true });
      gone++;
    } catch {
      // Gone already, or held open by the mail program: the next start has another go.
    }
  }
  return gone;
}

/** On quitting: what this run was still working on, and any shared note the mail program has had ten minutes for. */
export function leaveTemp(base = os.tmpdir()): void {
  for (const dir of working) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // The next start clears it.
    }
  }
  working.clear();
  clearTemp({ olderThan: 10 * MINUTE, base });
}
