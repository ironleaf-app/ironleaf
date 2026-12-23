// SPDX-License-Identifier: AGPL-3.0-or-later
// What the phone keeps between visits, as the sync engine sees it: the files the server knows (one entry per slot), the
// notes' contents, the cursor, and the outbox of changes made here that haven't reached the server yet. The browser keeps
// it in IndexedDB, sealed with a key from the vault key (idb.ts); the checks keep it in memory (MemoryStore below).

export interface Entry {
  slot: string;
  path: string;
  /** The file's id (stable across renames; seeds its file key). */
  id: string;
  /** SHA-256 of the plaintext; null for a file deleted everywhere (a tombstone keeps the slot's head). */
  sha: string | null;
  size: number;
  /** The slot's latest server sequence this phone knows (the base for its next change). */
  head: number;
  mtime: number;
  chunks: { h: string; n: number }[];
}

/** A change made on the phone, kept until the server has it. Each is applied to the latest version when it is sent,
 *  so a tick, edit, or capture made offline lands cleanly on top of the synced vault. */
export type Op =
  | { kind: 'create'; key: string; at: number; path: string; bytes: Uint8Array; id?: string; nonces?: string[] }
  | { kind: 'write'; key: string; at: number; path: string; text: string }
  | { kind: 'append'; key: string; at: number; path: string; lines: string[]; heading?: string }
  | { kind: 'tick'; key: string; at: number; path: string; line: number; text: string; done: boolean };

export interface PhoneStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  entries(): Promise<Entry[]>;
  putEntries(list: Entry[]): Promise<void>;
  content(slot: string, sha: string): Promise<Uint8Array | undefined>;
  putContent(slot: string, sha: string, bytes: Uint8Array): Promise<void>;
  dropContent(slot: string): Promise<void>;
  ops(): Promise<Op[]>;
  putOp(op: Op): Promise<void>;
  dropOp(key: string): Promise<void>;
}

export class MemoryStore implements PhoneStore {
  kv = new Map<string, unknown>();
  files = new Map<string, Entry>();
  blobs = new Map<string, { sha: string; bytes: Uint8Array }>();
  outbox = new Map<string, Op>();
  async get<T>(key: string) {
    return this.kv.get(key) as T | undefined;
  }
  async set(key: string, value: unknown) {
    this.kv.set(key, value);
  }
  async entries() {
    return [...this.files.values()].map((e) => ({ ...e }));
  }
  async putEntries(list: Entry[]) {
    for (const e of list) this.files.set(e.slot, { ...e });
  }
  async content(slot: string, sha: string) {
    const b = this.blobs.get(slot);
    return b && b.sha === sha ? b.bytes : undefined;
  }
  async putContent(slot: string, sha: string, bytes: Uint8Array) {
    this.blobs.set(slot, { sha, bytes: Uint8Array.from(bytes) });
  }
  async dropContent(slot: string) {
    this.blobs.delete(slot);
  }
  async ops() {
    return [...this.outbox.values()].sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
  }
  async putOp(op: Op) {
    this.outbox.set(op.key, op);
  }
  async dropOp(key: string) {
    this.outbox.delete(key);
  }
}
