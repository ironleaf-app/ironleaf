// The models behind "find by meaning" rest when nobody is searching, and come back for the next search by themselves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { WorkerMeaningRunner } = await load('src/main/meaning-worker-client.ts');
const wait = (ms) => new Promise((k) => setTimeout(k, ms));

function threads() {
  const all = [];
  const open = () => {
    const t = { ended: false, asked: [] };
    all.push(t);
    let say = () => undefined;
    return {
      post: (m) => {
        t.asked.push(m.type);
        const value = m.type === 'start' ? { embed: { ok: true }, rerank: true, threads: 1 } : m.type === 'score' ? m.texts.map(() => all.length) : m.texts.map(() => [all.length]);
        setTimeout(() => !t.ended && say({ id: m.id, ok: true, value }), m.type === 'embed' ? 40 : 1);
      },
      onMessage: (fn) => (say = fn),
      end: async () => void (t.ended = true),
    };
  };
  return { all, open };
}

test('after a quiet while the models are let go, and a search brings them back', async () => {
  const { all, open } = threads();
  const r = new WorkerMeaningRunner(open(), { embedDir: 'e', rerankDir: 'r', again: open, restAfter: 25 });
  await r.start();
  assert.deepEqual(await r.embedQuery(['a']), [[1]]);
  await wait(60);
  assert.deepEqual([r.awake, all[0].ended, r.ready, r.rerankUp], [false, true, true, true], 'resting, and still offered');
  assert.deepEqual(await Promise.all([r.embedQuery(['b']), r.score('b', ['x', 'y'])]), [[[2]], [2, 2]]);
  assert.equal(all.length, 2, 'one thread for both');
  await r.close();
  assert.ok(all[1].ended);
  await assert.rejects(r.embedQuery(['c']));
});

test('it never rests in the middle of something', async () => {
  const { all, open } = threads();
  const r = new WorkerMeaningRunner(open(), { embedDir: 'e', rerankDir: null, again: open, restAfter: 10 });
  await r.start();
  assert.deepEqual(await r.embed(['long']), [[1]]);
  assert.equal(all.length, 1);
  await r.close();
});

test('without a way to open it again it stays', async () => {
  const { all, open } = threads();
  const r = new WorkerMeaningRunner(open(), { embedDir: 'e', rerankDir: null, restAfter: 5 });
  await r.start();
  await wait(30);
  assert.equal(all[0].ended, false);
  await r.close();
});
