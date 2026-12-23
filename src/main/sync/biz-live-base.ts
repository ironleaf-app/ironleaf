import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { hkdf, open, seal, sha256hex, type VaultKeys } from './crypto';
import type { TeamKeyRing } from './team-keys';
import { ringKey } from './team-keys';

const MAX_BASE = 8 * 1024 * 1024;
export const markdownNote = (rel: string, size: number) => /\.md$/i.test(rel) && size <= MAX_BASE;
export const structuredLiveFile = (rel: string, size: number) => /\.(?:canvas|view\.json)$/i.test(rel) && size <= MAX_BASE;
export const commentSidecarNote = (rel: string) => /^\.(?:neuralvault|ironleaf)\/comments\/(.+\.md)\.json$/i.exec(rel)?.[1];
export const hasTextBase = (rel: string, size: number) => markdownNote(rel, size) || structuredLiveFile(rel, size) || (size <= MAX_BASE && !!commentSidecarNote(rel));
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function noteText(bytes: Buffer): string | null {
  try {
    return bytes.includes(0) ? null : decoder.decode(bytes);
  } catch {
    return null;
  }
}

export interface NoteBaseStore {
  keep(slot: string, sha: string, bytes: Buffer): Promise<void>;
  read(slot: string, sha: string): Promise<Buffer | null>;
  prune(bases: Readonly<Record<string, { sha: string | null }>>): Promise<void>;
}

/** Local, encrypted copies of the last agreed note. Cloud blob retention can expire before a PC reconnects. */
export class NoteBases implements NoteBaseStore {
  private readonly keys: Buffer[];
  private dirty = true;

  constructor(private readonly dir: string, vault: VaultKeys) {
    const ring = (vault as TeamKeyRing).ring;
    const roots = ring ? [vault.vaultKey, ...Object.keys(ring.keys).map(Number).filter((epoch) => epoch !== ring.epoch).map((epoch) => ringKey(ring, epoch))] : [vault.vaultKey];
    this.keys = roots.map((root) => hkdf(root, vault.vaultId, 'ironleaf-sync/note-base/v1'));
  }

  async keep(slot: string, sha: string, bytes: Buffer): Promise<void> {
    if (bytes.length > MAX_BASE || sha256hex(bytes) !== sha) return;
    await fsp.mkdir(this.dir, { recursive: true, mode: 0o700 });
    const name = slot + '-' + sha;
    const tmp = path.join(this.dir, name + '.' + randomBytes(4).toString('hex'));
    try {
      await fsp.writeFile(tmp, seal(this.keys[0], bytes, name), { mode: 0o600 });
      await fsp.rename(tmp, path.join(this.dir, name));
      this.dirty = true;
    } finally {
      await fsp.rm(tmp, { force: true });
    }
  }

  async read(slot: string, sha: string): Promise<Buffer | null> {
    const name = slot + '-' + sha;
    if (!/^[a-f\d]{64}-[a-f\d]{64}$/.test(name)) return null;
    const bytes = await fsp.readFile(path.join(this.dir, name)).catch(() => null);
    if (bytes) for (const key of this.keys) {
      try {
        const value = open(key, bytes, name);
        if (sha256hex(value) === sha) return value;
      } catch {
        // A team PC can still use its base after a vault key changes.
      }
    }
    return null;
  }

  async prune(bases: Readonly<Record<string, { sha: string | null }>>): Promise<void> {
    if (!this.dirty) return;
    const files = await fsp.readdir(this.dir).catch(() => []);
    await Promise.all(files.map(async (file) => {
      const m = /^([a-f\d]{64})-([a-f\d]{64})$/.exec(file);
      if (m && bases[m[1]]?.sha !== m[2]) await fsp.rm(path.join(this.dir, file), { force: true });
    }));
    this.dirty = false;
  }
}
