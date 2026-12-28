// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a calendar connection's sign-in is kept between starts: one file per provider in Ironleaf's data folder
// (connect-microsoft.sealed, connect-google.sealed), sealed by the operating system's protected store
// (src/main/os-protect.ts: DPAPI on Windows, the Keychain on macOS, the keyring on Linux), the way the account's
// sign-in is (src/main/account/token-store.ts). The tokens are never written in plain text: on a PC with no
// protected store the connection lasts until Ironleaf quits and nothing is written. They never go to the window.
// Signing out removes the file and the copy in memory.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { KeyedQueue } from '../save-guard';
import type { Provider } from './config';
import type { ConnectTokens } from './oauth';

export interface ConnectedAccount {
  /** The person's name at the provider. */
  name: string;
  /** Their address there (shown in Settings so they know which account it is). */
  email: string;
}

export interface Connection {
  provider: Provider;
  tokens: ConnectTokens;
  account: ConnectedAccount;
  /** The app it signed in as: a sign-in made with one client ID is never renewed with another. */
  clientId: string;
  /** When it was connected (ms). */
  at: number;
}

/** The protected store, as this file needs it (src/main/os-protect.ts; the checks pass their own). */
export interface Sealer {
  available(): boolean;
  seal(plain: string): Buffer | Promise<Buffer>;
  open(sealed: Buffer): string | Promise<string>;
}

const MAGIC = 'ironleaf-connect-1\n';
export const sealedFile = (provider: Provider) => `connect-${provider}.sealed`;

export class ConnectionStore {
  private memory = new Map<Provider, Connection>();
  private loaded = new Set<Provider>();
  private writes = new KeyedQueue();

  constructor(
    private dataDir: string,
    private sealer: Sealer,
    private fs: Pick<typeof fsp, 'readFile' | 'writeFile' | 'rm' | 'rename' | 'mkdir'> = fsp,
  ) {}

  file(provider: Provider): string {
    return path.join(this.dataDir, sealedFile(provider));
  }

  /** Whether a connection can outlast this run (the OS store is there). */
  get persistent(): boolean {
    try {
      return this.sealer.available();
    } catch {
      return false;
    }
  }

  async load(provider: Provider): Promise<Connection | null> {
    if (this.loaded.has(provider)) return this.memory.get(provider) ?? null;
    this.loaded.add(provider);
    if (!this.persistent) return this.memory.get(provider) ?? null;
    let buf: Buffer;
    try {
      buf = await this.fs.readFile(this.file(provider));
    } catch {
      return null;
    }
    try {
      const text = await this.sealer.open(buf);
      if (!text.startsWith(MAGIC)) throw new Error('not ours');
      const v = JSON.parse(text.slice(MAGIC.length)) as Connection;
      if (v?.provider !== provider || !v.tokens?.accessToken || !v.account || typeof v.clientId !== 'string') throw new Error('incomplete');
      this.memory.set(provider, v);
    } catch {
      // Sealed on another PC or by another user, or damaged: as if signed out; the file goes.
      await this.fs.rm(this.file(provider), { force: true }).catch(() => {});
      this.memory.delete(provider);
    }
    return this.memory.get(provider) ?? null;
  }

  get(provider: Provider): Connection | null {
    return this.memory.get(provider) ?? null;
  }

  async save(v: Connection): Promise<void> {
    this.memory.set(v.provider, v);
    this.loaded.add(v.provider);
    if (!this.persistent) return; // No protected store: kept for this run only, never written in plain text.
    const file = this.file(v.provider);
    await this.writes.run(file, async () => {
      const sealed = await this.sealer.seal(MAGIC + JSON.stringify(v));
      if (this.memory.get(v.provider) !== v) return; // Signed out, or saved again, while it was sealed.
      await this.fs.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await this.fs.writeFile(tmp, sealed, { mode: 0o600 });
      await this.fs.rename(tmp, file);
    });
  }

  async clear(provider: Provider): Promise<void> {
    this.memory.delete(provider);
    this.loaded.add(provider);
    const file = this.file(provider);
    await this.writes.run(file, () => this.fs.rm(file, { force: true }).catch(() => {}));
  }
}
