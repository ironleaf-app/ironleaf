// Speech written down on this PC, as the rest of Ironleaf asks for it: sound in, { text, segments } out, the same answer
// a connection gives (src/main/providers/index.ts). The model runs on a thread of its own, started at the first sound
// and let go after two quiet minutes, so it takes no memory while nobody is speaking.

import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { SpeechHereView } from '../../shared/speech-here';
import { soundOf } from './engine';
import { SpeechStore, type Fetch, type ModelFile } from './store';

export type Heard = { text: string; segments: { start: number; text: string }[] } | { error: string; code?: string };

/** The little of a worker this uses, so the tests can stand one in. */
export interface SpeechThread {
  postMessage(message: unknown): void;
  on(event: 'message' | 'error' | 'exit', fn: (value: any) => void): unknown;
  terminate(): Promise<unknown>;
}

const REST = 2 * 60_000;
/** One thread: the recorder, the call and the window come first. */
const THREADS = 1;

export class SpeechHere {
  readonly store: SpeechStore;
  private thread: { it: SpeechThread; ready: Promise<unknown> } | null = null;
  private waits = new Map<number, { ok(value: unknown): void; no(err: Error): void }>();
  private next = 1;
  private rest: NodeJS.Timeout | undefined;

  constructor(private readonly o: { dir: string; fetch: Fetch; files?: readonly ModelFile[]; from?: string; open?: () => SpeechThread; log?: (words: string) => void }) {
    this.store = new SpeechStore(o.dir, o.fetch, o.files, o.from);
  }

  view(): SpeechHereView {
    return this.store.view();
  }

  private ask(it: SpeechThread, message: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    const id = this.next++;
    return new Promise((ok, no) => {
      const stop = () => {
        it.postMessage({ type: 'stop', id });
        settle(() => no(new Error('Stopped.')));
      };
      const settle = (fn: () => void) => {
        if (!this.waits.delete(id)) return;
        signal?.removeEventListener('abort', stop);
        fn();
      };
      this.waits.set(id, { ok: (v) => settle(() => ok(v)), no: (e) => settle(() => no(e)) });
      signal?.addEventListener('abort', stop, { once: true });
      it.postMessage({ ...message, id });
    });
  }

  private started(): { it: SpeechThread; ready: Promise<unknown> } {
    if (this.thread) return this.thread;
    const it = this.o.open ? this.o.open() : (new Worker(path.join(__dirname, 'speech-worker.cjs')) as SpeechThread);
    const over = (why: string) => {
      if (this.thread?.it !== it) return;
      this.thread = null;
      for (const w of [...this.waits.values()]) w.no(new Error(why));
    };
    it.on('message', (m: { id: number; ok: boolean; value?: unknown; error?: string }) => {
      const w = this.waits.get(m.id);
      if (m.ok) w?.ok(m.value);
      else w?.no(new Error(m.error ?? 'It went wrong.'));
    });
    it.on('error', (err: Error) => over(err.message));
    it.on('exit', () => over('It stopped.'));
    this.thread = { it, ready: Promise.resolve() };
    this.thread.ready = this.ask(it, { type: 'start', dir: this.store.dir, threads: THREADS });
    return this.thread;
  }

  async hear(audio: Uint8Array, signal?: AbortSignal): Promise<Heard> {
    if (this.view().state !== 'ready') return { error: NOT_HERE, code: 'not-set-up' };
    const sound = soundOf(audio);
    if (!sound) return { error: 'This PC can’t write down that kind of sound file. Play it into a recording, or choose a connection in Settings › AI.', code: 'kind' };
    if (signal?.aborted) return { error: 'Stopped.', code: 'aborted' };
    clearTimeout(this.rest);
    try {
      const { it, ready } = this.started();
      await ready;
      const lines = (await this.ask(it, { type: 'hear', sound }, signal)) as { start: number; text: string }[];
      return { text: lines.map((l) => l.text).join(' '), segments: lines };
    } catch (err) {
      if (signal?.aborted) return { error: 'Stopped.', code: 'aborted' };
      this.o.log?.(`speech on this PC: ${err instanceof Error ? err.message : String(err)}`);
      // Whatever broke it, the next piece starts it afresh.
      await this.end();
      return { error: 'This PC couldn’t write that part down. The recording is kept: try again, or download the speech model again in Settings › AI.', code: 'other' };
    } finally {
      if (!this.waits.size) {
        clearTimeout(this.rest);
        this.rest = setTimeout(() => void this.end(), REST);
        this.rest.unref?.();
      }
    }
  }

  async remove(): Promise<void> {
    await this.end();
    await this.store.remove();
  }

  async end(): Promise<void> {
    clearTimeout(this.rest);
    const was = this.thread;
    this.thread = null;
    for (const w of [...this.waits.values()]) w.no(new Error('It stopped.'));
    await was?.it.terminate().catch(() => undefined);
  }
}

export const NOT_HERE = 'The speech model isn’t on this PC yet. Download it in Settings › AI.';
