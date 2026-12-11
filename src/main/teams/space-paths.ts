// SPDX-License-Identifier: AGPL-3.0-or-later
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { libraryKey } from '../library-state';

const SPACE_MARKER = '.ironleaf-team-space';
const SPACE_STYLE_FILE = '.ironleaf-space-style.json';
const TEAM_NOTICE_FILE = '.ironleaf-team-notices.json';

const ALLOWED_SPACE_ICONS = new Set([
  'folder', 'book', 'doc', 'file', 'task', 'calendar', 'people', 'board', 'home', 'sparkles', 'briefcase', 'wrench', 'chat', 'bookmark', 'tag', 'inbox', 'clock', 'lock',
]);
const ALLOWED_SPACE_COLOURS = new Set([
  'sage', 'teal', 'sky', 'ochre', 'plum', 'rose', 'clay', 'slate',
]);

export interface SavedSpaceStyle {
  icon?: string;
  colour?: string;
}

export function readSpaceStyle(root: string, folder: string): SavedSpaceStyle {
  if (!folder) return {};
  try {
    const raw = JSON.parse(readFileSync(path.join(root, ...folder.split('/'), SPACE_STYLE_FILE), 'utf8')) as SavedSpaceStyle;
    const out: SavedSpaceStyle = {};
    if (typeof raw?.icon === 'string' && ALLOWED_SPACE_ICONS.has(raw.icon)) out.icon = raw.icon;
    if (typeof raw?.colour === 'string' && ALLOWED_SPACE_COLOURS.has(raw.colour)) out.colour = raw.colour;
    return out;
  } catch {
    return {};
  }
}

export async function writeSpaceStyle(root: string, folder: string, style: SavedSpaceStyle): Promise<SavedSpaceStyle> {
  if (!folder || !(await physicalPath(root, folder))) throw new Error('That shared space folder could not be opened.');
  const clean: SavedSpaceStyle = {};
  if (typeof style.icon === 'string' && ALLOWED_SPACE_ICONS.has(style.icon)) clean.icon = style.icon;
  if (typeof style.colour === 'string' && ALLOWED_SPACE_COLOURS.has(style.colour)) clean.colour = style.colour;
  const dir = path.join(root, ...folder.split('/'));
  await fs.mkdir(dir, { recursive: true });
  const target = path.join(dir, SPACE_STYLE_FILE);
  const temp = `${target}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(clean), { mode: 0o600 });
  await fs.rename(temp, target);
  return clean;
}

export function readTeamNoticePath(data: string, root: string, teamId: string): string | null {
  try {
    const file = path.join(data, 'sync', libraryKey(root), TEAM_NOTICE_FILE);
    const map = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const val = map?.[teamId];
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export async function writeTeamNoticePath(data: string, root: string, teamId: string, notePath: string | null): Promise<void> {
  const file = path.join(data, 'sync', libraryKey(root), TEAM_NOTICE_FILE);
  let map: Record<string, string> = {};
  try {
    const prev = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    for (const [k, v] of Object.entries(prev ?? {})) {
      if (typeof v === 'string') map[k] = v;
    }
  } catch {
    // fresh file
  }
  if (notePath && notePath.trim()) map[teamId] = notePath.trim();
  else delete map[teamId];
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(map), { mode: 0o600 });
  await fs.rename(temp, file);
}

export interface SpaceMount {
  id: string;
  team: string;
  teamName: string;
  folder: string;
}

function portable(part: string): boolean {
  return !!part && !/[<>:"/\\|?*\u0000-\u001f]/.test(part) && !/[ .]$/.test(part)
    && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part);
}

export function spaceFolder(name: string): string {
  const label = name.normalize('NFC').trim();
  if (!portable(label) || label.startsWith('.') || label.length > 100) throw new Error('Use a space name without slashes, reserved characters or a final dot.');
  return `Team/${label}`;
}

const foldedPath = (rel: string) => rel.replace(/\\/g, '/').split('/').map((part) => part.normalize('NFC').replace(/[ .]+$/, '').split(':')[0]!.toLowerCase()).join('/');
export function inSpace(rel: string, folder: string): boolean {
  const r = foldedPath(rel);
  const f = foldedPath(folder);
  return !f || r === f || r.startsWith(`${f}/`);
}

/** Refuse links and aliases before a sync engine reads or writes beneath a mount. */
export async function physicalPath(root: string, rel: string): Promise<boolean> {
  if (!rel.split('/').every((part) => part && part !== '.' && part !== '..' && !part.includes('\\') && (process.platform !== 'win32' || portable(part)))) return false;
  let next = root;
  for (const segment of rel.split('/')) {
    next = path.join(next, segment);
    try {
      if ((await fs.lstat(next)).isSymbolicLink()) return false;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return true;
      return false;
    }
  }
  return true;
}

export function spaceMounts(data: string, root: string): SpaceMount[] {
  try {
    const mounts = JSON.parse(readFileSync(mountFile(data, root), 'utf8')) as SpaceMount[];
    if (!Array.isArray(mounts) || mounts.some((mount) => typeof mount.id !== 'string' || !mount.folder.startsWith('Team/') || mount.folder !== spaceFolder(mount.folder.slice(5)))) throw new Error();
    return mounts;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new Error('Shared space settings could not be read. Sync and publishing will wait.');
  }
}

const mountFile = (data: string, root: string) => path.join(data, 'sync', libraryKey(root), 'team-spaces.json');

export async function saveMount(data: string, root: string, mount: SpaceMount): Promise<void> {
  const current = spaceMounts(data, root);
  if (current.some((item) => inSpace(item.folder, mount.folder))) throw new Error('A shared space already uses that folder name.');
  if (!(await physicalPath(root, mount.folder))) throw new Error('Choose a shared space folder without shortcuts.');
  const target = path.join(root, ...mount.folder.split('/'));
  const entries = await fs.readdir(target).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return [];
    throw err;
  });
  if (entries.length) throw new Error('That folder already contains files. Start with an empty folder, then move in what the team should see.');
  const file = mountFile(data, root);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, JSON.stringify([...current, mount]), { mode: 0o600 });
  await fs.rename(temp, file);
  await fs.mkdir(target, { recursive: true });
  await fs.writeFile(path.join(target, SPACE_MARKER), 'Ironleaf shared space\n', { mode: 0o600 });
}

function directories(root: string) {
  try {
    return readdirSync(root, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

/** Paths kept out of personal services, including when a space itself is opened as the library. */
export function spaceExclusions(data: string, root: string): string[] {
  const folders = new Set(spaceMounts(data, root).map((mount) => mount.folder));
  // The marker travels with a folder copied or moved in the file manager, but stays out of every sync.
  for (const entry of directories(root)) {
    if (!entry.isDirectory() || entry.name.toLowerCase() !== 'team') continue;
    const top = path.join(root, entry.name);
    for (const child of directories(top)) {
      if (child.isDirectory() && existsSync(path.join(top, child.name, SPACE_MARKER))) folders.add(`${entry.name}/${child.name}`);
    }
  }
  let ancestor = root;
  for (;;) {
    if (existsSync(path.join(ancestor, SPACE_MARKER))) return [''];
    const parent = path.dirname(ancestor);
    if (parent === ancestor) break;
    const relative = path.relative(parent, root).split(path.sep).join('/');
    if (/^team\//i.test(relative) && spaceMounts(data, parent).some((mount) => inSpace(relative, mount.folder))) return [''];
    ancestor = parent;
  }
  return [...folders];
}
