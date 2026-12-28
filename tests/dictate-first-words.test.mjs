// The first words of a sentence said quickly are kept (9.0): "So I just…" has gaps in it, and each used to start the count again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const { DICTATE_BEFORE_MS, dictateInitial, dictateStep } = await load('src/shared/dictate.ts');
const { soundRunning } = await load('src/renderer/src/lib/soundRunning.ts');
/** Levels every 40 ms, from `at`: when the piece is said to begin. */
const begins = (levels, state = dictateInitial()) => {
  for (const [i, level] of levels.entries()) {
    const r = dictateStep(state, { type: 'level', level, at: 1000 + i * 40 });
    state = r.state;
    const start = r.effects.find((e) => e.type === 'startSegment');
    if (start) return start.from - 1000;
  }
  return null;
};
const [loud, soft, hush] = [0.05, 0.006, 0.001];
const run = (level, ms) => Array(Math.round(ms / 40)).fill(level);

test('short words with gaps between them are kept from the first of them', () => {
  assert.equal(begins([...run(hush, 400), ...run(loud, 120), ...run(hush, 200), ...run(loud, 120), ...run(soft, 200), ...run(loud, 120), ...run(hush, 160), ...run(loud, 400)]), 400);
});
test('a click well before the words is not part of them', () => {
  assert.equal(begins([...run(loud, 40), ...run(hush, 1200), ...run(loud, 400)]), 1240);
});
test('each piece starts afresh', () => {
  let state = dictateInitial();
  state = { ...state, stirAt: 5, stirredAt: 10 };
  assert.equal(begins([...run(hush, 1000), ...run(loud, 400)], state), 1000);
  assert.ok(DICTATE_BEFORE_MS >= 2000);
});
/** A sound clock: ticks once at the start, stands still, then runs from `wakes`. */
const clock = (wakes) => {
  const from = performance.now();
  return { get currentTime() { const t = performance.now() - from; return 0.05 + Math.max(0, t - wakes) / 1000; } };
};
test('nothing says it is listening while the sound is still waking', async () => {
  const from = performance.now();
  assert.equal(await soundRunning(clock(400), 2000), true);
  assert.ok(performance.now() - from >= 395);
});
test('sound that is awake already is not waited for long, and sound that never comes is given up on', async () => {
  const from = performance.now();
  assert.equal(await soundRunning(clock(0), 2000), true);
  assert.ok(performance.now() - from < 350);
  assert.equal(await soundRunning(clock(1e9), 200), false);
});
