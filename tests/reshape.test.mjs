// A page rearranged is kept as one job: every file checked first, the page written last, one Undo for all of it, and
// nothing put back over somebody's later words. No window.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { load } from './desk-load.mjs';

const { ReshapeStore } = await load('src/main/reshape.ts');

const world = (notes, broken = '') => {
  const on = new Map(Object.entries(notes));
  const bin = [];
  const order = [];
  return {
    on, bin, order,
    host: {
      read: async (p) => on.get(p) ?? null,
      write: async (p, text) => {
        if (p === broken) throw new Error('The disk is full.');
        order.push(p);
        on.set(p, text);
      },
      back: async (p, text) => void on.set(p, text),
      bin: async (p) => (bin.push([p, on.get(p)]), void on.delete(p)),
      free: async (beside, title) => `${path.posix.dirname(beside)}/${title}.md`,
    },
  };
};
const store = async (w, t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'reshape-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const make = async () => {
    const s = new ReshapeStore(dir, w.host);
    await s.use('/library');
    return s;
  };
  return { s: await make(), make };
};
const JOB = { path: 'N/Page.md', said: 'Money moved', files: [{ path: 'N/Page.md', was: 'a\nb', text: 'a' }, { path: 'N/Money.md', was: null, text: 'b' }], bin: [] };

test('the notes words go to are written before the page they left', async (t) => {
  const w = world({ 'N/Page.md': 'a\nb' });
  const { s } = await store(w, t);
  const got = await s.apply(JOB);
  assert.deepEqual(w.order, ['N/Money.md', 'N/Page.md']);
  assert.deepEqual([got.made, got.changed], [['N/Money.md'], ['N/Page.md']]);
});

test('one that changed underneath stops the whole job, and nothing is written', async (t) => {
  const w = world({ 'N/Page.md': 'a\nb\nsomething new' });
  const { s } = await store(w, t);
  await assert.rejects(s.apply(JOB), /was changed since you opened this\. Nothing was changed/);
  assert.deepEqual(w.order, []);
  const taken = world({ 'N/Page.md': 'a\nb', 'N/Money.md': 'mine' });
  await assert.rejects((await store(taken, t)).s.apply(JOB), /already a note called “Money”/);
  assert.equal(taken.on.get('N/Money.md'), 'mine');
});

test('a page that can’t be written takes the others back with it', async (t) => {
  const w = world({ 'N/Page.md': 'a\nb' }, 'N/Page.md');
  const { s } = await store(w, t);
  await assert.rejects(s.apply(JOB), /disk is full/);
  assert.equal(w.on.get('N/Page.md'), 'a\nb');
  assert.equal(w.on.has('N/Money.md'), false, 'the note it made is gone again');
  assert.deepEqual(s.list(), []);
});

test('undo puts every file back, after a restart too', async (t) => {
  const w = world({ 'N/Page.md': 'a\nb' });
  const { s, make } = await store(w, t);
  const { id } = await s.apply(JOB);
  const again = await make();
  assert.equal(again.list().length, 1);
  const got = await again.undo(id);
  assert.equal(got.words, 'Put back as it was.');
  assert.deepEqual([...w.on], [['N/Page.md', 'a\nb']]);
  assert.deepEqual(w.bin, [['N/Money.md', 'b']], 'the note it made is in the bin, not lost');
  await assert.rejects(again.undo(id), /Earlier versions/);
});

test('later words are never written over', async (t) => {
  const w = world({ 'N/Page.md': 'a\nb' });
  const { s } = await store(w, t);
  const { id } = await s.apply(JOB);
  w.on.set('N/Page.md', 'a and more');
  const got = await s.undo(id);
  assert.match(got.words, /“Page” was changed since, so nothing was undone/);
  assert.equal(w.on.get('N/Page.md'), 'a and more');
  assert.equal(w.on.get('N/Money.md'), 'b', 'where its words went stays');
  // Only the other note was changed: the page comes back, that one stays.
  const x = world({ 'N/Page.md': 'a\nb' });
  const two = await store(x, t);
  const job = await two.s.apply(JOB);
  x.on.set('N/Money.md', 'b and my own');
  const back = await two.s.undo(job.id);
  assert.match(back.words, /except “Money”, which was changed since/);
  assert.deepEqual([x.on.get('N/Page.md'), x.on.get('N/Money.md')], ['a\nb', 'b and my own']);
});

test('parts taken off are kept in the bin, and only the last twenty jobs are', async (t) => {
  const w = world({ 'N/Page.md': '0' });
  const { s } = await store(w, t);
  await s.apply({ path: 'N/Page.md', said: '', files: [{ path: 'N/Page.md', was: '0', text: '1' }], bin: [{ title: 'Old part', text: 'words' }] });
  assert.deepEqual(w.bin, [['N/Old part.md', 'words']]);
  for (let i = 1; i < 25; i++) await s.apply({ path: 'N/Page.md', said: `${i}`, files: [{ path: 'N/Page.md', was: `${i}`, text: `${i + 1}` }], bin: [] });
  assert.equal(s.list().length, 20);
});
