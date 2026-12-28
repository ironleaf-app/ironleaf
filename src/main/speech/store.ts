// The speech model's files on this PC: fetched once when the person asks (Settings › AI › Transcription), each held to
// its known fingerprint before it is used, taken off again just as easily. Nothing about the person or their notes is
// sent to fetch them: three plain downloads from one fixed version of ClickUp's export on Hugging Face.

import { createHash } from 'node:crypto';
import { createReadStream, promises as fsp } from 'node:fs';
import path from 'node:path';
import { diskFullWords, isDiskFull } from '../../shared/recorder';
import type { SpeechHereView } from '../../shared/speech-here';
import { SPEECH_FILES } from './engine';

export interface ModelFile {
  name: string;
  size: number;
  sha256: string;
}
const FROM = 'https://huggingface.co/clickup/parakeet-tdt_ctc-110m-onnx/resolve/0806479e2d3f2096e88522ad0d428069bded99dd/';
export const MODEL_FILES: readonly ModelFile[] = [
  { name: SPEECH_FILES.words, size: 9_953, sha256: '450e56bd2f036fe5b6aa821865838cc5aa9d8b0106134ce9a9ba0664abe6cd10' },
  { name: SPEECH_FILES.decoder, size: 5_367_901, sha256: 'e1b261a5888667e38d8f700d55ea51171117e14b1e2ee5ebd22f2957dc4fe4c8' },
  { name: SPEECH_FILES.encoder, size: 131_112_569, sha256: '5a7f8c7dcba5b224b967b7b42ce4f1c84e91bc623d0cc76d954c6e0317f1325e' },
];

export type Fetch = (url: string, init: { headers?: Record<string, string>; signal: AbortSignal }) => Promise<Pick<Response, 'ok' | 'status' | 'body'>>;

const sizeOf = (file: string) => fsp.stat(file).then((s) => (s.isFile() ? s.size : 0), () => 0);

export class SpeechStore {
  private at: SpeechHereView;
  private going: AbortController | null = null;
  private readonly told = new Set<() => void>();

  constructor(readonly dir: string, private readonly fetch: Fetch, private readonly files: readonly ModelFile[] = MODEL_FILES, private readonly from = FROM) {
    this.at = { state: 'none', size: files.reduce((n, f) => n + f.size, 0), have: 0 };
  }

  view(): SpeechHereView {
    return { ...this.at };
  }
  onChange(fn: () => void): () => void {
    this.told.add(fn);
    return () => this.told.delete(fn);
  }
  private set(next: Partial<SpeechHereView>): void {
    this.at = { ...this.at, problem: undefined, ...next };
    for (const fn of this.told) fn();
  }

  /** What is here already, from an earlier day. Whole files were held to their fingerprints when they came. */
  async look(): Promise<SpeechHereView> {
    if (this.going) return this.view();
    const sizes = await Promise.all(this.files.map((f) => sizeOf(path.join(this.dir, f.name))));
    const whole = sizes.every((n, i) => n === this.files[i].size);
    this.set({ state: whole ? 'ready' : 'none', have: whole ? this.at.size : 0, problem: this.at.problem });
    return this.view();
  }

  /** Fetches what isn't here. A try that stopped part way carries on from there. */
  async get(): Promise<void> {
    if (this.going || this.at.state === 'ready') return;
    const going = (this.going = new AbortController());
    let have = 0;
    this.set({ state: 'fetching', have });
    try {
      await fsp.mkdir(this.dir, { recursive: true });
      for (const f of this.files) {
        const file = path.join(this.dir, f.name);
        if ((await sizeOf(file)) !== f.size) await this.one(f, file, going.signal, (n) => this.set({ have: have + n }));
        have += f.size;
        this.set({ have });
      }
      this.set({ state: 'ready', have: this.at.size });
    } catch (err) {
      const stopped = going.signal.aborted;
      this.set({ state: 'none', have: 0, ...(stopped ? {} : { problem: isDiskFull(err) ? diskFullWords().split('. ')[0] + '.' : err instanceof Broken ? err.message : 'The speech model couldn’t be downloaded. Check this PC’s connection and try again: it carries on from where it stopped.' }) });
    } finally {
      this.going = null;
    }
  }

  private async one(f: ModelFile, file: string, signal: AbortSignal, tell: (bytes: number) => void): Promise<void> {
    const part = `${file}.part`;
    let have = await sizeOf(part);
    if (have >= f.size) await fsp.rm(part, { force: true }).then(() => (have = 0));
    const sum = createHash('sha256');
    if (have) for await (const chunk of createReadStream(part)) sum.update(chunk as Buffer);
    // Given up when nothing at all comes for half a minute, however long the whole takes.
    const quiet = new AbortController();
    let clock = setTimeout(() => quiet.abort(), 30_000);
    try {
      const res = await this.fetch(this.from + f.name, { signal: AbortSignal.any([signal, quiet.signal]), ...(have ? { headers: { Range: `bytes=${have}-` } } : {}) });
      if (!res.ok || !res.body) throw new Error(`Answered ${res.status}.`);
      // A server that sends the whole of it again is taken from the top.
      const again = have > 0 && res.status !== 206;
      const whole = again ? createHash('sha256') : sum;
      if (again) have = 0;
      const out = await fsp.open(part, have ? 'a' : 'w');
      try {
        let told = 0;
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          clearTimeout(clock);
          clock = setTimeout(() => quiet.abort(), 30_000);
          whole.update(value);
          await out.write(value);
          have += value.byteLength;
          if (have > f.size) break;
          if (have - told > 500_000) tell((told = have));
        }
      } finally {
        await out.close();
      }
      if (have < f.size) throw new Error('It stopped part way.');
      if (have !== f.size || whole.digest('hex') !== f.sha256) {
        await fsp.rm(part, { force: true });
        throw new Broken('What was downloaded isn’t the speech model Ironleaf knows, so it was thrown away. Try again.');
      }
      await fsp.rename(part, file);
    } finally {
      clearTimeout(clock);
    }
  }

  stop(): void {
    this.going?.abort();
  }

  /** Takes it off this PC. */
  async remove(): Promise<void> {
    this.stop();
    for (const f of this.files) for (const name of [f.name, `${f.name}.part`]) await fsp.rm(path.join(this.dir, name), { force: true });
    await fsp.rmdir(this.dir).catch(() => undefined);
    this.set({ state: 'none', have: 0 });
  }
}

class Broken extends Error {}
