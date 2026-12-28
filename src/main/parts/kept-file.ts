// A small file of Ironleaf's own on this PC, read with care and written whole, one change at a time. One that can't be read
// is put aside, never written over, so nothing in it is lost.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from '../save-guard';

export class KeptFile<T> {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private at: () => string,
    private clean: (v: unknown) => T,
    /** How it stands in the file, where that isn't just the value. */
    private written: (v: T) => unknown = (v) => v,
  ) {}

  private async readNow(file: string): Promise<T> {
    const text = await fsp.readFile(file, 'utf8').catch(() => null);
    if (text === null) return this.clean(null);
    try {
      return this.clean(JSON.parse(text));
    } catch {
      await fsp.rename(file, `${file}.unread-${Date.now()}`).catch(() => {});
      return this.clean(null);
    }
  }

  private next<R>(fn: (file: string) => Promise<R>): Promise<R> {
    // The library open when it was asked for, whatever is open by the time its turn comes.
    const file = this.at();
    const run = this.queue.then(() => fn(file));
    this.queue = run.catch(() => {});
    return run;
  }

  read(): Promise<T> {
    return this.next((file) => this.readNow(file));
  }

  change(how: (v: T) => T): Promise<T> {
    return this.next(async (file) => {
      const value = how(await this.readNow(file));
      await fsp.mkdir(path.dirname(file), { recursive: true });
      await writeFileAtomic(file, JSON.stringify(this.written(value)));
      return value;
    });
  }
}
