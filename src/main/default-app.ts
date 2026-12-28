// Double-click a Markdown file and it opens in Ironleaf (9.0): only when the person asks for it in Settings, never by
// itself. Files opened this way go where "Open with" files go already (src/main/external.ts openFile).
//
//   Windows: a program may not take a file type a person has chosen another program for, so the choice is made in
//   Windows' own Default apps page, which opens at Ironleaf. Where nobody has chosen yet, Ironleaf's own entry is written
//   (this Windows user only), which is what Windows then uses.
//   Linux: a launcher in the person's own applications folder and `xdg-mime default`, for this person only.

import { execFile } from 'node:child_process';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { PROGID, regValues, runReg, type RegRun } from './windows-entry';

export const MARKDOWN_EXTS = ['.md', '.markdown', '.mdown', '.mkd'];
export const DESKTOP_ID = 'com.kaitiaki_it.Ironleaf.desktop';
/** Windows' own page for choosing, at Ironleaf's entry (Windows 11; Windows 10 opens the list). */
export const WINDOWS_CHOICE = 'ms-settings:defaultapps?registeredAppUser=Ironleaf';
const CHOSEN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.md\\UserChoice';
const OWN = 'HKCU\\Software\\Classes\\.md';

/** Who opens a .md on a double-click: Ironleaf, another program, nobody yet; null where Ironleaf can't be it (a trial
 *  copy, a sandboxed one, a Mac). */
export type OpensMarkdown = 'ironleaf' | 'other' | 'nobody' | null;
export type Run = (file: string, args: string[]) => Promise<string>;
export const runFile: Run = (file, args) => new Promise((resolve, reject) => execFile(file, args, { timeout: 15000, windowsHide: true }, (err, out) => (err ? reject(err) : resolve(String(out)))));

export async function windowsOpens(run: RegRun = runReg): Promise<OpensMarkdown> {
  const chosen = regValues(await run(['query', CHOSEN]).catch(() => '')).ProgId?.data ?? '';
  if (chosen) return chosen.toLowerCase() === PROGID.toLowerCase() ? 'ironleaf' : 'other';
  const own = regValues(await run(['query', OWN]).catch(() => ''))['']?.data ?? '';
  return own === PROGID ? 'ironleaf' : own ? 'other' : 'nobody';
}

/** Asked for: Ironleaf's own entry where nobody has chosen; otherwise Windows' page, for the person to choose there. */
export async function windowsTake(open: (url: string) => Promise<void>, run: RegRun = runReg): Promise<{ now: OpensMarkdown; asked: boolean }> {
  if ((await windowsOpens(run)) === 'nobody') for (const ext of MARKDOWN_EXTS) await run(['add', `HKCU\\Software\\Classes\\${ext}`, '/ve', '/t', 'REG_SZ', '/d', PROGID, '/f']);
  const now = await windowsOpens(run);
  if (now === 'ironleaf') return { now, asked: false };
  await open(WINDOWS_CHOICE);
  return { now, asked: true };
}

/** One word of a launcher's Exec line, quoted the way the freedesktop.org rules ask. */
const execWord = (s: string) => `"${s.replace(/[\\"`$]/g, (c) => `\\${c}`).replace(/\\/g, '\\\\').replace(/%/g, '%%')}"`;

export function launcher(exe: string, launchArgs: readonly string[], icon: string): string {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Ironleaf',
    'Comment=Notes kept as files on this computer',
    `Exec=${[exe, ...launchArgs].map(execWord).join(' ')} %F`,
    `Icon=${icon}`,
    'Terminal=false',
    'Categories=Office;Utility;',
    'MimeType=text/markdown;text/x-markdown;x-scheme-handler/ironleaf;',
    'StartupWMClass=Ironleaf',
    '',
  ].join('\n');
}

export async function linuxOpens(run: Run = runFile): Promise<OpensMarkdown> {
  const now = (await run('xdg-mime', ['query', 'default', 'text/markdown']).catch(() => '')).trim();
  return now === DESKTOP_ID ? 'ironleaf' : now ? 'other' : 'nobody';
}

export async function linuxTake(o: { exe: string; launchArgs: readonly string[]; icon?: string; dataHome: string }, run: Run = runFile): Promise<{ now: OpensMarkdown; asked: boolean }> {
  const apps = path.join(o.dataHome, 'applications');
  const icons = path.join(o.dataHome, 'icons', 'hicolor', '512x512', 'apps');
  await fsp.mkdir(apps, { recursive: true });
  let icon = 'text-markdown';
  if (o.icon) {
    try {
      await fsp.mkdir(icons, { recursive: true });
      await fsp.writeFile(path.join(icons, 'com.kaitiaki_it.Ironleaf.png'), await fsp.readFile(o.icon));
      icon = 'com.kaitiaki_it.Ironleaf';
    } catch {
      /* the launcher works without its picture */
    }
  }
  await fsp.writeFile(path.join(apps, DESKTOP_ID), launcher(o.exe, o.launchArgs, icon));
  await run('update-desktop-database', [apps]).catch(() => '');
  for (const kind of ['text/markdown', 'text/x-markdown']) await run('xdg-mime', ['default', DESKTOP_ID, kind]);
  return { now: await linuxOpens(run), asked: false };
}
