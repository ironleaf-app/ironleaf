import { promises as fsp } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { LiveActivityView, LiveChange } from '../../shared/biz-live-wire';
import type { Protector } from './service';

interface ActivityData {
  changes: LiveChange[];
  read: Record<string, number>;
}

const LIMIT = 300;

export class LiveActivity {
  private data: ActivityData = { changes: [], read: {} };
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue = Promise.resolve();

  constructor(private readonly file: string, private readonly protect: Protector, private readonly changed: () => void) {}

  async load(): Promise<void> {
    if (!this.protect.available()) return;
    try {
      const saved = JSON.parse(await this.protect.decrypt(await fsp.readFile(this.file))) as ActivityData;
      if (Array.isArray(saved.changes) && saved.read) this.data = saved;
    } catch {
      // A new space has no versions yet.
    }
  }

  record(change: LiveChange): void {
    if (this.data.changes.some(({ seq }) => seq === change.seq)) return;
    this.data.changes.push(change);
    this.data.changes.sort((a, b) => b.seq - a.seq);
    const removed = this.data.changes.splice(LIMIT);
    for (const { path } of removed) if (!this.data.changes.some((entry) => entry.path === path)) delete this.data.read[path];
    this.saveSoon();
  }

  view(): LiveActivityView {
    const unread = new Set<string>();
    for (const change of this.data.changes) if (change.seq > (this.data.read[change.path] ?? 0)) unread.add(change.path);
    return { changes: this.data.changes, unread: [...unread] };
  }

  read(rel: string): void {
    const latest = this.data.changes.find((change) => change.path === rel);
    if (!latest || (this.data.read[rel] ?? 0) >= latest.seq) return;
    this.data.read[rel] = latest.seq;
    this.saveSoon();
  }

  private saveSoon(): void {
    this.dirty = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.flush();
    }, 120);
  }

  flush(): Promise<void> {
    clearTimeout(this.timer);
    if (!this.dirty || !this.protect.available()) return this.queue;
    this.dirty = false;
    this.changed();
    const snapshot = JSON.stringify(this.data);
    const write = async () => {
      await fsp.mkdir(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.' + randomUUID() + '.tmp';
      try {
        await fsp.writeFile(tmp, await this.protect.encrypt(snapshot), { mode: 0o600 });
        await fsp.rename(tmp, this.file);
      } finally {
        await fsp.rm(tmp, { force: true });
      }
    };
    this.queue = this.queue.then(write).catch(() => { this.dirty = true; });
    return this.queue;
  }
}
