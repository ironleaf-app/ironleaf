// Speech written down on this PC (27 Dec 2026): sound in, words with their times out, nothing sent anywhere. The model
// is NVIDIA's Parakeet TDT-CTC 110M for English (CC-BY-4.0), in ClickUp's ONNX export, run on the CPU by the same
// onnxruntime-web the voices and find by meaning use. The person asks for it in Settings and it is fetched once
// (store.ts); it never comes with the app.
//
// The sums here are the model's own: NeMo's log-mel features (16 kHz, 25 ms windows every 10 ms, 80 Slaney bands, each
// band evened out over the piece) and the greedy transducer loop its papers describe, where each step gives a piece of
// a word and how many frames to move on. No Electron import, so the tests run it with a stand-in runner.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fftInPlace } from '../meeting-speaker-engine';

export const SPEECH_RATE = 16_000;
const HOP = 160;
const FFT = 512;
const WINDOW = 400;
const BANDS = 80;
/** One frame out of the encoder: eight of the 10 ms ones. */
export const FRAME_SECONDS = 0.08;

const hann = Float64Array.from({ length: FFT }, (_, i) => {
  const at = i - (FFT - WINDOW) / 2;
  return at < 0 || at >= WINDOW ? 0 : 0.5 - 0.5 * Math.cos((2 * Math.PI * at) / (WINDOW - 1));
});

/** Slaney's mel scale: straight to 1 kHz, then by thirds of an octave or so. */
const LOG_STEP = Math.log(6.4) / 27;
const toMel = (hz: number) => (hz < 1000 ? (3 * hz) / 200 : 15 + Math.log(hz / 1000) / LOG_STEP);
const toHz = (mel: number) => (mel < 15 ? (200 * mel) / 3 : 1000 * Math.exp((mel - 15) * LOG_STEP));

/** Each band's weights over the 257 frequencies, kept as where it starts and its few numbers. */
const bands: { from: number; weights: Float64Array }[] = (() => {
  const top = toMel(SPEECH_RATE / 2);
  const edges = Array.from({ length: BANDS + 2 }, (_, i) => toHz((top * i) / (BANDS + 1)));
  return Array.from({ length: BANDS }, (_, b) => {
    const [low, mid, high] = edges.slice(b, b + 3);
    const all = Array.from({ length: FFT / 2 + 1 }, (__, k) => {
      const hz = (k * SPEECH_RATE) / FFT;
      return Math.max(0, Math.min((hz - low) / (mid - low), (high - hz) / (high - mid))) * (2 / (high - low));
    });
    const from = all.findIndex((w) => w > 0);
    const to = all.findLastIndex((w) => w > 0);
    return from < 0 ? { from: 0, weights: new Float64Array(0) } : { from, weights: Float64Array.from(all.slice(from, to + 1)) };
  });
})();

export interface Features {
  /** Band by band, each with every frame: 80 × `frames`. */
  data: Float32Array;
  frames: number;
  /** Frames that are sound; the one past them is empty. */
  valid: number;
}

/** What the model hears of some sound. */
export function featuresOf(sound: Float32Array): Features {
  const valid = Math.floor(sound.length / HOP);
  const frames = valid + 1;
  const data = new Float32Array(BANDS * frames);
  // Every sound a little sharper than it was (0.97 of the last sample taken away), with quiet either side.
  const y = new Float64Array(sound.length + FFT);
  for (let i = 0; i < sound.length; i++) y[i + FFT / 2] = sound[i] - (i ? 0.97 * sound[i - 1] : 0);
  const re = new Float64Array(FFT);
  const im = new Float64Array(FFT);
  const power = new Float64Array(FFT / 2 + 1);
  for (let t = 0; t < valid; t++) {
    for (let i = 0; i < FFT; i++) re[i] = y[t * HOP + i] * hann[i];
    im.fill(0);
    fftInPlace(re, im);
    for (let k = 0; k < power.length; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    for (let b = 0; b < BANDS; b++) {
      const { from, weights } = bands[b];
      let sum = 0;
      for (let i = 0; i < weights.length; i++) sum += weights[i] * power[from + i];
      data[b * frames + t] = Math.log(sum + 2 ** -24);
    }
  }
  for (let b = 0; b < BANDS; b++) {
    const row = data.subarray(b * frames, b * frames + valid);
    let mean = 0;
    for (const x of row) mean += x / valid;
    let spread = 0;
    for (const x of row) spread += (x - mean) ** 2;
    const dev = Math.sqrt(spread / Math.max(1, valid - 1)) + 1e-5;
    for (let t = 0; t < valid; t++) row[t] = (row[t] - mean) / dev;
  }
  return { data, frames, valid };
}

/** Long sound in pieces of about half a minute at most, cut where it is quietest: [from, to] in samples. */
export function piecesOf(sound: Float32Array, least = 12, most = 28): [number, number][] {
  const out: [number, number][] = [];
  const step = SPEECH_RATE / 50;
  let from = 0;
  while (sound.length - from > most * SPEECH_RATE) {
    let at = from + most * SPEECH_RATE;
    let quietest = Infinity;
    // The quietest fifth of a second between the two.
    for (let i = from + least * SPEECH_RATE; i + step * 10 <= from + most * SPEECH_RATE; i += step) {
      let loud = 0;
      for (let k = i; k < i + step * 10; k += 4) loud += sound[k] * sound[k];
      // The later of two alike: fewer pieces, more said round each word.
      if (loud <= quietest) [quietest, at] = [loud, i + step * 5];
    }
    out.push([from, at]);
    from = at;
  }
  if (sound.length > from) out.push([from, sound.length]);
  return out;
}

// ── The runner ───────────────────────────────────────────────────────────────────────────────────────────────────────

export interface SpeechTensor {
  data: ArrayLike<number | bigint>;
  dims?: readonly number[];
  dispose?(): void;
}
export interface SpeechSession {
  inputNames: readonly string[];
  outputNames: readonly string[];
  inputMetadata?: readonly { name: string; type?: string }[];
  run(feeds: Record<string, unknown>): Promise<Record<string, SpeechTensor>>;
  release(): Promise<unknown>;
}
export interface SpeechOrt {
  Tensor: new (type: string, data: Float32Array | Int32Array | BigInt64Array, dims: number[]) => unknown;
}

export interface Word {
  text: string;
  /** Seconds into the sound. */
  start: number;
  end: number;
}

const named = (names: readonly string[], like: RegExp, what: string): string => {
  const n = names.find((x) => like.test(x));
  if (!n) throw new Error(`The speech model has no ${what}.`);
  return n;
};
const top = (a: ArrayLike<number | bigint>, from: number, to: number): number => {
  let best = from;
  for (let i = from + 1; i < to; i++) if (a[i] > a[best]) best = i;
  return best - from;
};

/** Most pieces of a word one moment of sound may give, so a stuck model always moves on. */
const MOST_AT_ONCE = 10;

export class SpeechEngine {
  private readonly pieces: string[];
  private readonly blank: number;

  constructor(private readonly ort: SpeechOrt, private readonly encoder: SpeechSession, private readonly decoder: SpeechSession, vocabulary: string) {
    this.pieces = readVocabulary(vocabulary);
    this.blank = this.pieces.length - 1;
  }

  /** Whole numbers in the size the model was saved with. */
  private whole(s: SpeechSession, name: string, n: number, dims: number[]): unknown {
    const type = s.inputMetadata?.find((m) => m.name === name)?.type ?? 'int64';
    return type === 'int32' ? new this.ort.Tensor('int32', Int32Array.of(n), dims) : new this.ort.Tensor('int64', BigInt64Array.of(BigInt(n)), dims);
  }

  /** One piece of sound (half a minute or less) as words. */
  private async piece(sound: Float32Array, at: number): Promise<Word[]> {
    const f = featuresOf(sound);
    if (f.valid < 8) return [];
    const { encoder: e, decoder: d } = this;
    const long = named(e.inputNames, /length/i, 'length');
    const heard = await e.run({ [named(e.inputNames, /signal|audio(?!.*length)|features/i, 'sound')]: new this.ort.Tensor('float32', f.data, [1, BANDS, f.frames]), [long]: this.whole(e, long, f.valid, [1]) });
    const out = heard[named(e.outputNames, /^(?!.*length)/i, 'answer')];
    const lengths = heard[named(e.outputNames, /length/i, 'answer length')];
    const depth = out.dims?.[1] ?? 512;
    const wide = out.dims?.[2] ?? out.data.length / depth;
    const frames = Math.min(wide, Number(lengths.data[0]));
    const [frameIn, before, howMany] = [named(d.inputNames, /encoder/i, 'frame'), named(d.inputNames, /^(?!.*length).*target/i, 'last piece'), named(d.inputNames, /length/i, 'count')];
    const statesIn = d.inputNames.filter((n) => /state/i.test(n));
    const statesOut = d.outputNames.filter((n) => /state/i.test(n));
    const scores = named(d.outputNames, /^(?!.*(?:state|length))/i, 'scores');
    let states: ArrayLike<number | bigint>[] = statesIn.map(() => new Float32Array(640));
    const frame = new Float32Array(depth);
    const said: { id: number; from: number; to: number }[] = [];
    let last = this.blank;
    let here = 0;
    for (let t = 0; t < frames; ) {
      for (let i = 0; i < depth; i++) frame[i] = Number(out.data[i * wide + t]);
      const r = await d.run({
        [frameIn]: new this.ort.Tensor('float32', frame.slice(), [1, depth, 1]),
        [before]: this.whole(d, before, last, [1, 1]),
        [howMany]: this.whole(d, howMany, 1, [1]),
        ...Object.fromEntries(statesIn.map((n, i) => [n, new this.ort.Tensor('float32', Float32Array.from(states[i] as ArrayLike<number>), [1, 1, states[i].length])])),
      });
      const s = r[scores].data;
      const id = top(s, 0, this.blank + 1);
      const step = top(s, this.blank + 1, s.length);
      if (id !== this.blank) {
        said.push({ id, from: t, to: t + Math.max(1, step) });
        last = id;
        states = statesOut.map((n) => Float32Array.from(r[n].data as ArrayLike<number>));
        here++;
      }
      for (const x of Object.values(r)) x.dispose?.();
      if (step > 0) [t, here] = [t + step, 0];
      else if (id === this.blank || here >= MOST_AT_ONCE) [t, here] = [t + 1, 0];
    }
    for (const x of Object.values(heard)) x.dispose?.();
    return wordsFrom(said, this.pieces, at);
  }

  /** Sound of any length (16 kHz, one channel) as words. `gone`: asked between pieces, stops early. */
  async hear(sound: Float32Array, o: { gone?: () => boolean } = {}): Promise<Word[]> {
    const words: Word[] = [];
    for (const [from, to] of piecesOf(sound)) {
      if (o.gone?.()) break;
      words.push(...(await this.piece(sound.subarray(from, to), from / SPEECH_RATE)));
    }
    return words;
  }

  async end(): Promise<void> {
    await Promise.all([this.encoder.release(), this.decoder.release()]);
  }
}

/** The pieces of words by their number: "▁the 5" a line. The last is the one that says nothing. */
export function readVocabulary(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const at = line.lastIndexOf(' ');
    const n = Number(line.slice(at + 1));
    if (at > 0 && Number.isInteger(n)) out[n] = line.slice(0, at);
  }
  if (out.length < 100 || out.includes(undefined as unknown as string)) throw new Error('The speech model’s words can’t be read.');
  return out;
}

export function wordsFrom(said: readonly { id: number; from: number; to: number }[], pieces: readonly string[], at = 0): Word[] {
  const words: Word[] = [];
  for (const { id, from, to } of said) {
    const p = pieces[id];
    if (/^<.*>$/.test(p)) continue;
    const [start, end] = [at + from * FRAME_SECONDS, at + to * FRAME_SECONDS];
    if (p.startsWith('▁') || !words.length) words.push({ text: p.replace(/^▁/, ''), start, end });
    else Object.assign(words.at(-1)!, { text: words.at(-1)!.text + p, end });
  }
  return words.map((w) => ({ ...w, text: w.text.replaceAll('▁', ' ').trim() })).filter((w) => w.text);
}

/** Words as the lines a transcript keeps: a sentence or so each, a new one after a pause. */
export function linesFrom(words: readonly Word[]): { start: number; text: string }[] {
  const out: { start: number; text: string }[] = [];
  let open: Word[] = [];
  const close = () => {
    if (open.length) out.push({ start: Math.round(open[0].start * 100) / 100, text: open.map((w) => w.text).join(' ') });
    open = [];
  };
  for (const w of words) {
    const last = open.at(-1);
    if (last && (w.start - last.end > 1.2 || (/[.?!]$/.test(last.text) && (open.length > 5 || w.start - last.end > 0.5)) || open.length > 60)) close();
    open.push(w);
  }
  close();
  return out;
}

/** 16-bit sound out of a WAV, as numbers from -1 to 1 at 16 kHz. Null when it isn't one this can read. */
export function soundOf(bytes: Uint8Array): Float32Array | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (at: number) => (at + 4 <= bytes.length ? String.fromCharCode(...bytes.subarray(at, at + 4)) : '');
  if (word(0) !== 'RIFF' || word(8) !== 'WAVE') return null;
  let [channels, rate, bits] = [0, 0, 0];
  for (let at = 12; at + 8 <= bytes.length; ) {
    const size = v.getUint32(at + 4, true);
    if (word(at) === 'fmt ') [channels, rate, bits] = [v.getUint16(at + 10, true), v.getUint32(at + 12, true), v.getUint16(at + 22, true)];
    else if (word(at) === 'data') {
      if (bits !== 16 || !channels || !rate) return null;
      const from = at + 8;
      const n = Math.floor(Math.min(size, bytes.length - from) / 2 / channels);
      const mono = new Float32Array(n);
      for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) mono[i] += v.getInt16(from + (i * channels + c) * 2, true) / 32768 / channels;
      return rate === SPEECH_RATE ? mono : atRate(mono, rate);
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/** Sound at another rate brought to 16 kHz: each new sample the average of those it stands for. */
function atRate(x: Float32Array, rate: number): Float32Array {
  const by = rate / SPEECH_RATE;
  const out = new Float32Array(Math.floor(x.length / by));
  for (let i = 0; i < out.length; i++) {
    if (by <= 1) {
      const at = i * by;
      const k = Math.floor(at);
      out[i] = x[k] + ((x[k + 1] ?? x[k]) - x[k]) * (at - k);
      continue;
    }
    const [from, to] = [Math.floor(i * by), Math.min(x.length, Math.max(Math.floor(i * by) + 1, Math.floor((i + 1) * by)))];
    let sum = 0;
    for (let k = from; k < to; k++) sum += x[k];
    out[i] = sum / (to - from);
  }
  return out;
}

/** The files a model's folder holds, by what they are for. */
export const SPEECH_FILES = { encoder: 'encoder-model.int8.onnx', decoder: 'decoder_joint-model.int8.onnx', words: 'vocab.txt' } as const;
export const vocabularyIn = (dir: string): string => readFileSync(path.join(dir, SPEECH_FILES.words), 'utf8');
