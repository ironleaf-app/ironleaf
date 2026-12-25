// The one recording that can be heard at a time: which it is and where it has got to. Pages read it; the strip at the
// foot of the sheet steers it.

import { useEffect, useState, useSyncExternalStore } from 'react';
import { loudness } from '../../../../../shared/meeting-sums';
import { fileUrl } from '../../../lib/resolve';

export interface Sound {
  rel: string;
  at: number;
  length: number;
  playing: boolean;
  rate: number;
  /** The quiet stretches are stepped over. */
  brisk: boolean;
  /** The file is not there, or can't be played. */
  gone: boolean;
}

let now: Sound | null = null;
let audio: HTMLAudioElement | null = null;
let quiet: { from: number; to: number }[] = [];
const listeners = new Set<() => void>();
const listen = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
function set(patch: Partial<Sound>): void {
  if (!now) return;
  now = { ...now, ...patch };
  listeners.forEach((fn) => fn());
}

function player(): HTMLAudioElement {
  if (audio) return audio;
  const a = (audio = new Audio());
  a.preload = 'metadata';
  // Some recordings only know their length once their end has been asked for.
  a.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(a.duration)) return set({ length: a.duration });
    const back = a.currentTime;
    const known = () => {
      if (!Number.isFinite(a.duration)) return;
      a.removeEventListener('durationchange', known);
      a.currentTime = back;
      set({ length: a.duration });
    };
    a.addEventListener('durationchange', known);
    a.currentTime = 1e9;
  });
  a.addEventListener('timeupdate', () => {
    if (!Number.isFinite(a.duration)) return;
    const hush = now?.brisk && now.playing ? quiet.find((q) => a.currentTime >= q.from && a.currentTime < q.to - 0.4) : undefined;
    if (hush) a.currentTime = hush.to;
    set({ at: a.currentTime });
  });
  a.addEventListener('play', () => set({ playing: true }));
  a.addEventListener('pause', () => set({ playing: false }));
  a.addEventListener('ended', () => set({ playing: false }));
  a.addEventListener('error', () => a.getAttribute('src') && set({ gone: true, playing: false }));
  return a;
}

/** Puts a recording under the needle without playing it. */
export function ready(rel: string): void {
  if (now?.rel === rel) return;
  const a = player();
  a.pause();
  now = { rel, at: 0, length: 0, playing: false, rate: now?.rate ?? 1, brisk: false, gone: false };
  a.src = fileUrl(rel);
  a.defaultPlaybackRate = a.playbackRate = now.rate;
  listeners.forEach((fn) => fn());
}

export function play(rel: string, at?: number): void {
  ready(rel);
  const a = player();
  if (at !== undefined) seek(at);
  void a.play().catch(() => undefined);
}

export function pause(): void {
  audio?.pause();
}

export const toggle = (rel: string): void => (now?.rel === rel && now.playing ? pause() : play(rel));

export function seek(at: number): void {
  if (!audio || !now) return;
  audio.currentTime = Math.max(0, now.length ? Math.min(now.length - 0.1, at) : at);
  set({ at: audio.currentTime });
}

export function setRate(rate: number): void {
  if (audio) audio.defaultPlaybackRate = audio.playbackRate = rate;
  set({ rate });
}

/** Steps over the quiet stretches, or stops doing so. The whole recording is read for this, so only when asked. */
export async function setBrisk(on: boolean): Promise<void> {
  const rel = now?.rel;
  if (!rel) return;
  if (on) {
    const { data, rate } = await soundOf(rel);
    const step = Math.floor(rate / 4);
    const loud: number[] = [];
    for (let i = 0; i < data.length; i += step) {
      let sum = 0;
      for (let j = i; j < Math.min(data.length, i + step); j += 4) sum += data[j] * data[j];
      loud.push(Math.sqrt(sum / (step / 4)));
    }
    const floor = loud.reduce((top, v) => Math.max(top, v), 0.001) * 0.12;
    quiet = [];
    for (let i = 0, from = -1; i <= loud.length; i++) {
      if (i < loud.length && loud[i] <= floor) from = from < 0 ? i : from;
      else if (from >= 0) {
        if (i - from >= 5) quiet.push({ from: from / 4 + 0.2, to: i / 4 - 0.15 });
        from = -1;
      }
    }
  }
  if (now?.rel === rel) set({ brisk: on });
}

/** The sheet it belongs to has gone: it stops with it. */
export function leave(rel: string): void {
  if (now?.rel !== rel) return;
  audio?.pause();
  audio?.removeAttribute('src');
  now = null;
  listeners.forEach((fn) => fn());
}

/** The recording as it plays, while it is one of these. */
export function useSound(rels: readonly (string | null)[]): Sound | null {
  return useSyncExternalStore(listen, () => (now && rels.includes(now.rel) ? now : null));
}

/** Which of these moments the recording has got to (-1: none, or it isn't this one). */
export function useReached(rel: string | null, moments: readonly { at: number }[]): number {
  return useSyncExternalStore(listen, () => (now && now.rel === rel && (now.playing || now.at > 0) ? moments.findLastIndex((m) => m.at <= now!.at + 0.25) : -1));
}

/** A recording's first channel, read whole. */
export async function soundOf(rel: string): Promise<{ data: Float32Array; rate: number }> {
  const res = await fetch(fileUrl(rel));
  if (!res.ok) throw new Error('The recording couldn’t be read.');
  const ctx = new AudioContext();
  try {
    const heard = await ctx.decodeAudioData(await res.arrayBuffer());
    return { data: heard.getChannelData(0), rate: heard.sampleRate };
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

/** A file past this is not read whole only to draw it. */
const DRAWN = 150_000_000;
const waves = new Map<string, Promise<readonly number[]>>();
const lengths = new Map<string, number>();
/** How long a recording is, once it has been read to be drawn. */
export const lengthOf = (rel: string): number => lengths.get(rel) ?? 0;
/** Read at a low rate: an hour is some 40 MB that way, and 700 as it was recorded. */
async function readWave(rel: string): Promise<readonly number[]> {
  const res = await fetch(fileUrl(rel));
  if (!res.ok || Number(res.headers.get('content-length')) > DRAWN) {
    void res.body?.cancel();
    return [];
  }
  const heard = await new OfflineAudioContext(1, 1, 3000).decodeAudioData(await res.arrayBuffer());
  lengths.set(rel, heard.duration);
  return loudness(heard.getChannelData(0), 600);
}
/** How loud a recording is along its length, once it has been read. Empty when it can't be drawn. */
export function useWave(rel: string): readonly number[] {
  const [wave, setWave] = useState<readonly number[]>([]);
  useEffect(() => {
    let live = true;
    setWave([]);
    if (!waves.has(rel)) waves.set(rel, readWave(rel).catch(() => []));
    void waves.get(rel)!.then((w) => live && setWave(w));
    return () => void (live = false);
  }, [rel]);
  return wave;
}
