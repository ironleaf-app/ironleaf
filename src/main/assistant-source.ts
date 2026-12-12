// SPDX-License-Identifier: AGPL-3.0-or-later
// Find assistant work, the reading side: a folder an assistant writes to, on this PC or on another computer reached
// with SSH, listed and read and never changed. Two layouts: Hermes's own (reports in cron/output, files in
// work/<area>/<project>) and any other folder, where each folder inside is a group. Nothing here looks anywhere the
// person didn't choose: no computer is contacted until they name it, and only the folder they give is read.
import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, open, readFile, readdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { secretFileWhy } from '../shared/secret-scan';
import type { Layout } from '../shared/assistant-work';
import type { AssistantFrom } from '../shared/assistant-work-types';

/** Where to read: a folder on this PC (address), or a folder (folder) on another computer (address). */
export interface Where { from: AssistantFrom; address: string; folder?: string }
export interface SourceEntry { path: string; size: number; mtime: number }
const maxFile = 25_000_000;
const maxTotal = 200_000_000;
/** Notes and tables read when looking; the rest is read only when brought in. */
const maxLookFiles = 400;
const maxLookBytes = 50_000_000;
/** Things listed at most, and files brought in at once. */
const maxListed = 4000;
export const maxBring = 400;
/** Folders never looked in: hidden ones, and the ones programs fill. */
const prunedNames = ['tmp', 'cache', 'renders', 'src', 'node_modules', '__pycache__', 'dist', 'build', 'venv'];
export const excluded = new RegExp('^(\\..*|' + prunedNames.join('|') + ')$', 'i');
const kinds = /\.(md|docx|xlsx|pptx|pdf|csv)$/i;
/** Read when looking, so they can be shown and checked for passwords. */
export const textKinds = /\.(md|csv)$/i;

const missing = 'No assistant folder was found there. Check the folder and try again.';
const whole = 'Choose the folder your assistant writes to, not a whole home folder or drive.';
const unreachable = 'Could not reach that computer.';
const tooMuch = 'There is too much in that folder to look at in one go. Choose the folder your assistant writes to.';
const tooSlow = 'That computer took too long to answer. Try again, or choose a smaller folder.';

const addressPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*(?:@[A-Za-z0-9][A-Za-z0-9.:-]*)?$/;
/** "name@computer", or a computer's name from the SSH settings. Never anything SSH could take as an option. */
export const validSshAddress = (address: string) => address.length <= 255 && addressPattern.test(address);
/** A folder on another computer: "~", "~/…" or "/…", in ordinary characters, with no "." or ".." parts. */
export function validRemoteFolder(folder: string): boolean {
  if (folder.length > 300 || /[\x00-\x1f\x7f\\`$"]/.test(folder)) return false;
  if (!/^(~|~\/.*|\/.*)$/s.test(folder) || folder.indexOf('~', 1) >= 0) return false;
  if (!/^[\p{L}\p{N} ._~/+@,=()'&-]+$/u.test(folder)) return false;
  return folder.split('/').slice(1).every(part => part !== '.' && part !== '..');
}

/** A word for the shell, in single quotes: a quote inside is closed, written as \', and opened again. */
export const shellQuote = (text: string) => "'" + text.replace(/'/g, "'\\''") + "'";
/** The same for a word inside the script: a quote inside is written in double quotes, so the script never has a
 *  backslash before a quote (fish reads that differently inside quotes). */
const scriptQuote = (text: string) => "'" + text.replace(/'/g, `'"'"'`) + "'";
/** The folder as the shell on that computer should read it: "~" is its home folder, the rest exactly as written. */
export function folderWord(folder: string): string {
  if (!validRemoteFolder(folder)) throw new Error('Enter the folder as ~/folder or /full/path.');
  if (folder === '~') return '"$HOME"';
  if (folder.startsWith('~/')) return '"$HOME"/' + scriptQuote(folder.slice(2) || '.');
  return scriptQuote(folder);
}

/** Set in every script before anything is printed, so what a login shell says first is never taken for a file. */
export const START = 'ironleaf-assistant-work-start';
/** The scripts are one line, with no backslash before a quote, so any login shell (sh, bash, zsh, fish, csh) hands them
 *  to sh unchanged; they use only what POSIX sh, BSD and BusyBox have. */
function prelude(folder: string): string {
  return [
    'R=' + folderWord(folder),
    // Hermes's own layout: reports in cron/output, or a work folder inside a folder called .hermes.
    'h() { if [ -d cron/output ]; then if [ -L cron ] || [ -L cron/output ]; then :; else return 0; fi; fi; '
      + 'case "$(pwd -P)" in */.hermes) if [ -d work ]; then if [ -L work ]; then :; else return 0; fi; fi;; esac; return 1; }',
    'if [ -L "$R" ]; then exit 44; fi',
    'cd -- "$R" 2>/dev/null || exit 44',
    'L=folder',
    'if h; then L=hermes; elif [ -d .hermes ]; then if [ -L .hermes ]; then :; else cd .hermes || exit 44; if h; then L=hermes; else cd .. || exit 44; fi; fi; fi',
    'root=$(pwd -P) || exit 44',
    'home=$(cd ~ 2>/dev/null && pwd -P)',
    'if [ "$L" = folder ]; then case "$root" in /|"$home") exit 45;; esac; fi',
  ].join('; ');
}

/** Lists every file as "size seconds path" under the line START:<layout>, hidden and program folders left out. */
export function listScript(folder: string): string {
  const prune = ["-name '.?*'", ...prunedNames.map(name => '-name ' + name)].join(' -o ');
  return [
    prelude(folder),
    'printf "%s\\n" "' + START + ':$L"',
    'if [ "$L" = hermes ]; then set --; if [ -d cron/output ]; then set -- cron/output; fi; if [ -d work ]; then if [ -L work ]; then :; else set -- "$@" work; fi; fi; else set -- .; fi',
    '[ "$#" -gt 0 ] || exit 44',
    "if stat -c %s . >/dev/null 2>&1; then F=-c; S='%s %Y %n'; else F=-f; S='%z %m %N'; fi",
    "find \"$@\" '(' -type d '(' " + prune + " ')' ')' -prune -o -type f -exec stat \"$F\" \"$S\" '{}' + 2>/dev/null",
    'exit 0',
  ].join('; ');
}

/** Reads the files named on stdin, one per line, each as "b <path>" or "h <path>" and its bytes in base64 or hex. A
 *  name outside the folder, through a link, or not a plain file is passed over. */
export function readScript(folder: string, layout: Layout): string {
  return [
    prelude(folder),
    '[ "$L" = ' + layout + ' ] || exit 44',
    'printf "%s\\n" "' + START + '"',
    'remaining=' + maxTotal,
    'if command -v base64 >/dev/null 2>&1; then E=b; else E=h; fi',
    'while IFS= read -r f; do '
      + "case \"$f\" in ''|-*|/*|.*|*/.*|*//*) continue;; esac; "
      + (layout === 'hermes' ? 'case "$f" in cron/output/*|work/*) ;; *) continue;; esac; ' : '')
      + 'case "$f" in */*) d=${f%/*}; want="$root/$d";; *) d=.; want=$root;; esac; '
      + 'real=$(cd -P -- "$d" 2>/dev/null && pwd -P) || continue; '
      + '[ "$real" = "$want" ] || continue; '
      + 'if [ -L "$f" ]; then continue; fi; [ -f "$f" ] || continue; '
      + 'size=$(wc -c < "$f" | tr -d " ") || continue; [ "$size" -ge 0 ] 2>/dev/null || continue; '
      + 'if [ "$size" -gt ' + maxFile + ' ] || [ "$size" -gt "$remaining" ]; then continue; fi; '
      + 'remaining=$((remaining - size)); '
      + 'printf "%s %s\\n" "$E" "$f"; '
      + 'if [ "$E" = b ]; then head -c ' + (maxFile + 1) + ' < "$f" | base64 | tr -d " \\r\\n"; '
      + 'else head -c ' + (maxFile + 1) + ' < "$f" | od -An -v -tx1 | tr -d " \\r\\n"; fi; '
      + 'printf "\\n"; done',
  ].join('; ');
}

/** What is sent to SSH: the login shell, whatever it is, starts sh with the script as one word. */
export const sshCommand = (script: string) => 'exec sh -c ' + shellQuote(script);

/** SSH's own options: keys only, a known computer only, nothing forwarded and nothing run on this PC. */
export const sshOptions = ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'StrictHostKeyChecking=yes',
  '-o', 'ForwardAgent=no', '-o', 'ClearAllForwardings=yes', '-o', 'PermitLocalCommand=no'];

function ssh(address: string, script: string, input = '', limit = 8_000_000, timeLimit = 120_000): Promise<string> {
  if (!validSshAddress(address)) throw new Error('Enter the computer as name@computer, or a name from your SSH settings.');
  return new Promise((resolve, reject) => {
    const child = spawn('ssh', [...sshOptions, '--', address, sshCommand(script)], { windowsHide: true });
    const output: Buffer[] = [];
    let size = 0;
    let stderr = '';
    let done = false;
    const stop = (why: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.kill('SIGKILL');
      reject(new Error(why));
    };
    const timer = setTimeout(() => stop(tooSlow), timeLimit);
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) stop(tooMuch);
      else output.push(chunk);
    });
    child.stderr.on('data', chunk => { if (stderr.length < 4096) stderr += chunk.toString(); });
    child.on('error', () => stop(unreachable));
    child.stdin.on('error', () => {});
    child.on('close', code => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(output).toString());
      else if (code === 44) reject(new Error(missing));
      else if (code === 45) reject(new Error(whole));
      else if (/host key verification|host identification has changed|no .* host key/i.test(stderr)) {
        reject(new Error('Connect to that computer once from a terminal first, so this PC knows it.'));
      } else if (/permission denied|authentication failed/i.test(stderr)) {
        reject(new Error("This PC can't sign in to that computer yet. Set up an SSH key first."));
      } else reject(new Error(unreachable));
    });
    child.stdin.end(input);
  });
}

/** What came after the start line; null when it never came. */
export function afterStart(output: string): { head: string; lines: string[] } | null {
  const lines = output.split('\n');
  const at = lines.findIndex(line => line.replace(/\r$/, '').startsWith(START));
  return at < 0 ? null : { head: lines[at].replace(/\r$/, ''), lines: lines.slice(at + 1) };
}

/** The computer names in an SSH settings file (its Host lines), wildcards and anything odd left out. */
export function sshHosts(config: string): string[] {
  const hosts = new Set<string>();
  for (const line of config.split(/\r?\n/)) {
    const [key, ...values] = line.replace(/#.*/, '').trim().split(/\s*=\s*|\s+/);
    if (key.toLowerCase() !== 'host') continue;
    for (const value of values.map(one => one.replace(/^"(.*)"$/, '$1'))) {
      if (!/[*?!]/.test(value) && validSshAddress(value) && !value.includes('@')) hosts.add(value);
    }
  }
  return [...hosts].slice(0, 50);
}

export async function sshHostsHere(): Promise<string[]> {
  return sshHosts(await readFile(path.join(homedir(), '.ssh', 'config'), 'utf8').catch(() => ''));
}

function safePath(rel: string, layout: Layout): boolean {
  const parts = rel.split('/');
  if (/[\\:\x00-\x1f\x7f]/.test(rel) || parts.some(part => !part || part.startsWith('.') || part.startsWith('-'))) return false;
  if (parts.slice(0, -1).some(part => excluded.test(part))) return false;
  if (layout === 'folder') return parts.length <= 8;
  return parts[0] === 'work' && parts.length >= 3 || parts[0] === 'cron' && parts[1] === 'output' && parts.length === 4;
}

function wanted(rel: string, layout: Layout): boolean {
  return safePath(rel, layout) && (layout === 'hermes' && rel.startsWith('cron/') ? /\.md$/i.test(rel) : kinds.test(rel));
}

async function inside(root: string, rel: string, directory: boolean): Promise<boolean> {
  let current = root;
  const parts = rel ? rel.split('/') : [];
  const rootInfo = await lstat(root).catch(() => null);
  if (!rootInfo?.isDirectory() || await realpath(root).catch(() => '') !== root) return false;
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const info = await lstat(current).catch(() => null);
    const dir = directory || index < parts.length - 1;
    if (!info || !(dir ? info.isDirectory() : info.isFile())) return false;
  }
  return await realpath(current).catch(() => '') === current;
}

const isHermes = async (root: string) => await inside(root, 'cron/output', true)
  || path.basename(root) === '.hermes' && await inside(root, 'work', true);

/** The folder to read on this PC and how it is laid out. A folder with Hermes in it (or Hermes's own) is read as
 *  Hermes; any other folder is the work itself. */
export async function localRoot(where: Where): Promise<{ root: string; layout: Layout }> {
  const chosen = where.from === 'this-pc' ? path.join(homedir(), '.hermes') : where.address;
  if (!chosen || !path.isAbsolute(chosen)) throw new Error(missing);
  if (!(await lstat(path.resolve(chosen)).catch(() => null))?.isDirectory()) throw new Error(missing);
  const selected = await realpath(path.resolve(chosen));
  const roots = path.basename(selected) === '.hermes' ? [selected] : [path.join(selected, '.hermes'), selected];
  for (const root of roots) if (await isHermes(root)) return { root, layout: 'hermes' };
  if (where.from === 'this-pc') throw new Error(missing);
  const home = await realpath(homedir()).catch(() => homedir());
  if (selected === home || path.dirname(selected) === selected) throw new Error(whole);
  return { root: selected, layout: 'folder' };
}

export async function findLocal(): Promise<string | null> {
  const root = path.join(homedir(), '.hermes');
  return await isHermes(root).catch(() => false) ? root : null;
}

const checkWhere = (where: Where) => {
  if (!['this-pc', 'folder', 'ssh'].includes(where.from)) throw new Error(missing);
  if (where.from === 'ssh') {
    if (!validSshAddress(where.address)) throw new Error('Enter the computer as name@computer, or a name from your SSH settings.');
    folderWord(where.folder ?? '');
  }
};

export interface Listing {
  layout: Layout;
  /** The folder read, on this PC; '' for another computer. */
  root: string;
  entries: SourceEntry[];
  /** Over 25 MB each, or past 200 MB in all. */
  tooBig: number;
  /** Past the number looked at in one go. */
  tooMany: number;
  otherKinds: number;
  secretFiles: number;
  /** Hermes: work/<area>/<project>; any folder: each folder inside with something in it. */
  workPaths: string[];
}

export async function list(where: Where, since = -Infinity): Promise<Listing> {
  checkWhere(where);
  const entries: SourceEntry[] = [];
  const workPaths = new Set<string>();
  let otherKinds = 0;
  let secretFiles = 0;
  let seen = 0;
  let layout: Layout = 'folder';
  let root = '';
  const add = (rel: string, size: number, mtime: number) => {
    seen++;
    if (!Number.isFinite(mtime) || !Number.isSafeInteger(size) || size < 0) return;
    const parts = rel.split('/');
    if (parts.slice(0, -1).some(part => excluded.test(part) || !part)) return;
    const work = layout === 'folder' || rel.startsWith('work/');
    if (work && wanted(rel, layout)) {
      if (layout === 'folder') {
        if (parts.length > 1) workPaths.add(parts[0]);
      } else workPaths.add(parts.slice(0, parts.length > 3 ? 3 : 2).join('/'));
    }
    if (work && mtime < since) return;
    if (secretFileWhy(rel)) secretFiles++;
    else if (wanted(rel, layout)) entries.push({ path: rel, size, mtime });
    else otherKinds++;
  };
  if (where.from === 'ssh') {
    const out = afterStart(await ssh(where.address, listScript(where.folder ?? '')));
    if (!out) throw new Error(unreachable);
    layout = out.head.endsWith(':hermes') ? 'hermes' : 'folder';
    for (const line of out.lines) {
      const match = /^(\d+) (\d+) (.+)$/.exec(line.replace(/\r$/, ''));
      if (match) add(match[3].replace(/^\.\//, ''), Number(match[1]), Number(match[2]) * 1000);
    }
  } else {
    ({ root, layout } = await localRoot(where));
    const walk = async (rel: string): Promise<void> => {
      if (seen > maxListed * 5 || !await inside(root, rel, true)) return;
      for (const item of await readdir(rel ? path.join(root, rel) : root, { withFileTypes: true })) {
        if (/[\\:\x00-\x1f\x7f]/.test(item.name)) continue;
        const child = rel ? rel + '/' + item.name : item.name;
        if (item.isDirectory() && !excluded.test(item.name)) await walk(child);
        if (item.isFile()) {
          const stat = await lstat(path.join(root, child)).catch(() => null);
          if (stat?.isFile()) add(child, stat.size, stat.mtimeMs);
        }
      }
    };
    if (layout === 'hermes') {
      await walk('cron/output');
      await walk('work');
    } else await walk('');
  }
  entries.sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path));
  let total = 0;
  let read = 0;
  let tooBig = 0;
  let tooMany = 0;
  let selectedCount = 0;
  const selected = entries.filter(entry => {
    if (entry.size > maxFile) return !++tooBig;
    if (selectedCount >= maxListed) return !++tooMany;
    if (textKinds.test(entry.path)) {
      if (read >= maxLookFiles || total + entry.size > maxLookBytes) return !++tooMany;
      read++;
      total += entry.size;
    }
    selectedCount++;
    return true;
  });
  return { layout, root, entries: selected, tooBig, tooMany: tooMany + (seen > maxListed * 5 ? 1 : 0), otherKinds, secretFiles, workPaths: [...workPaths].sort() };
}
/** The bytes of these files, as listed before. Up to 400 at once and 200 MB in all; the rest are left out. */
/** `bytes` is how much they come to as listed, for how long to wait on another computer. */
export async function read(where: Where, layout: Layout, paths: string[], bytes = maxTotal): Promise<Map<string, Buffer>> {
  checkWhere(where);
  const selected = [...new Set(paths.filter(rel => wanted(rel, layout) && !secretFileWhy(rel)))].slice(0, maxBring);
  const result = new Map<string, Buffer>();
  let total = 0;
  const add = (rel: string, bytes: Buffer) => {
    if (bytes.length <= maxFile && total + bytes.length <= maxTotal) {
      result.set(rel, bytes);
      total += bytes.length;
    }
  };
  if (!selected.length) return result;
  if (where.from === 'ssh') {
    // A minute, and a second more for each megabyte it may send.
    const output = await ssh(where.address, readScript(where.folder ?? '', layout), selected.map(rel => rel + '\n').join(''),
      Math.ceil(maxTotal * 2.2), 60_000 + Math.min(540_000, Math.round(Math.min(bytes, maxTotal) / 1_000_000) * 1000));
    const out = afterStart(output);
    if (!out) throw new Error(unreachable);
    const allowed = new Set(selected);
    for (let index = 0; index + 1 < out.lines.length; index += 2) {
      const head = /^([bh]) (.+)$/.exec(out.lines[index].replace(/\r$/, ''));
      if (!head || !allowed.delete(head[2])) continue;
      add(head[2], Buffer.from(out.lines[index + 1].replace(/\r$/, ''), head[1] === 'b' ? 'base64' : 'hex'));
    }
  } else {
    const { root, layout: here } = await localRoot(where);
    if (here !== layout) throw new Error(missing);
    for (const rel of selected) {
      if (!await inside(root, rel, false)) continue;
      const file = await open(path.join(root, rel), constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0)).catch(() => null);
      if (!file) continue;
      try {
        const info = await file.stat();
        const available = Math.min(maxFile, maxTotal - total);
        if (!info.isFile() || info.size > available || !await inside(root, rel, false)) continue;
        const bytes = Buffer.alloc(info.size + 1);
        let offset = 0;
        while (offset < bytes.length) {
          const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
          if (!bytesRead) break;
          offset += bytesRead;
        }
        if (offset <= info.size) add(rel, bytes.subarray(0, offset));
      } finally {
        await file.close();
      }
    }
  }
  return result;
}
