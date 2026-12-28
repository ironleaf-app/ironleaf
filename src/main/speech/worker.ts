// Writing speech down on its own thread, so the recorder, the call and the window are never held up. Built by
// tools/build-speech-worker.mjs into out/main/speech-worker.cjs. No Electron import here.
//
// Each way with an id: { type: 'start', dir, threads } gives true; { type: 'hear', sound } gives [{ start, text }];
// { type: 'stop' } with the same id leaves that one at its next piece. Answers { id, ok, value?, error? }.

import path from 'node:path';
import { parentPort } from 'node:worker_threads';
import { loadSpeakerOrt, ortSpeakerFactory } from '../meeting-speaker-engine';
import { linesFrom, SPEECH_FILES, SpeechEngine, vocabularyIn, type SpeechOrt, type SpeechSession } from './engine';

const port = parentPort;
if (!port) throw new Error('Speech is written down on its own thread.');

let engine: SpeechEngine | null = null;
const stopped = new Set<number>();

async function start(dir: string, threads: number): Promise<true> {
  const loaded = loadSpeakerOrt(__dirname);
  if (!loaded) throw new Error('The runner for the speech model isn’t on this PC.');
  const open = ortSpeakerFactory(loaded.ort, loaded.wasmDir, { enableCpuMemArena: false }); // about 75 MB less held, no slower
  const encoder = (await open(path.join(dir, SPEECH_FILES.encoder), threads)) as unknown as SpeechSession;
  const decoder = (await open(path.join(dir, SPEECH_FILES.decoder), threads)) as unknown as SpeechSession;
  engine = new SpeechEngine(loaded.ort as unknown as SpeechOrt, encoder, decoder, vocabularyIn(dir));
  return true;
}

let turn: Promise<unknown> = Promise.resolve();
port.on('message', (m: { id: number; type: string; dir?: string; threads?: number; sound?: Float32Array }) => {
  if (m.type === 'stop') return void stopped.add(m.id);
  // One at a time, in the order they came.
  turn = turn.then(async () => {
    try {
      const value = m.type === 'start' ? await start(String(m.dir), m.threads ?? 1) : engine && m.sound ? linesFrom(await engine.hear(m.sound, { gone: () => stopped.has(m.id) })) : null;
      if (value === null) throw new Error('The speech model isn’t started.');
      port.postMessage({ id: m.id, ok: true, value });
    } catch (err) {
      port.postMessage({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) });
    } finally {
      stopped.delete(m.id);
    }
  });
});
