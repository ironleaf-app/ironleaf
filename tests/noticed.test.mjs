// node --test tests/noticed.test.mjs — what is noticed in the notes: gathered once, each finder on its own, few at a time.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';
import { iso, library } from './noticed-kit.mjs';

const N = await load('src/shared/noticed/index.ts');
const open = [];
const lib = async (...a) => { const l = await library(...a); open.push(l); return l; };
after(() => open.forEach((l) => l.close()));

const YARD = `---\ntype: project\nstatus: active\n---\n# Yard\n\n## What's next\n- [x] Order the gravel — Mia Tran ✅ ${iso(-9)}\n- [x] Order the edging — Mia Tran ✅ ${iso(-6)}\n- [ ] Order the plants 📅 ${iso(2)}\n- [ ] Dig the beds — Tom Bell\n- [ ] Sweep the path — Sam Rivers\n`;
const PEOPLE = { 'People/Mia Tran.md': '---\ntype: person\n---\n# Mia Tran\n', 'People/Tom Bell.md': '---\ntype: person\n---\n# Tom Bell\n' };

test('a step with nobody against it is named, with whoever has done the most like it', async () => {
  const l = await lib({ 'Projects/Yard/Yard.md': YARD, ...PEOPLE });
  const [n, ...more] = await l.found('nobody');
  assert.equal(more.length, 0);
  assert.equal(n.words, 'Nobody has “Order the plants”');
  assert.match(n.say, /Mia Tran has done the most like it/);
  assert.deepEqual(n.about, ['Projects/Yard/Yard.md']);
  assert.equal(n.acts[0].with[0].who, 'Mia Tran');
  assert.equal(n.acts[0].with[0].raw, `- [ ] Order the plants 📅 ${iso(2)}`, 'the whole line, so it can be changed where it stands');
});

test('nothing is asked of a project where nobody is ever named, or that is finished or resting', async () => {
  const alone = '---\ntype: project\nstatus: active\n---\n# Shed\n\n## What\'s next\n- [ ] Clear it\n- [ ] Paint it\n- [ ] Roof it\n';
  for (const text of [alone, YARD.replace('active', 'done'), YARD.replace('active', 'on hold')]) assert.deepEqual(await (await lib({ 'Projects/Shed/Shed.md': text, ...PEOPLE })).found('nobody'), []);
});

test('“not this” keeps that one away until it changes, and the kind can be left out and had back', async () => {
  const l = await lib({ 'Projects/Yard/Yard.md': YARD, ...PEOPLE });
  const [n] = await l.found('nobody');
  await l.call('noticed:not', n.key);
  assert.deepEqual(await l.found('nobody'), []);
  l.put('Projects/Yard/Yard.md', `${YARD}- [ ] Order the lamps\n`);
  assert.match((await l.found('nobody'))[0].words, /^2 steps of Yard have nobody’s name$/, 'something new is said again');
  await l.call('noticed:not', n.key, true);
  await l.call('noticed:off', 'nobody');
  assert.deepEqual(await l.found('nobody'), []);
  assert.equal((await l.call('noticed:kinds')).find((k) => k.id === 'nobody').on, false);
  await l.call('noticed:off', 'nobody', true);
  assert.equal((await l.found('nobody')).length, 1);
});

test("what is private is never read", async () => {
  const l = await lib({ 'Private notes/Yard/Yard.md': YARD, ...PEOPLE });
  assert.deepEqual(await l.found('nobody'), []);
});

test('no finder fills the list: each has its turn, and the most pressing leads', () => {
  const of = (by, rank, i) => ({ by, rank, key: `${by}${i}`, words: 'x', on: ['today'], about: [], from: [], acts: [] });
  const got = N.inOrder([...[0, 1, 2, 3, 4].map((i) => of('a', 0.6, i)), of('b', 0.5, 0), of('c', 0.4, 0), of('d', 0.9, 0)]).map((n) => n.key);
  assert.deepEqual(got.slice(0, 5), ['d0', 'a0', 'a1', 'b0', 'a2']);
});

test('every finder has its own name and says what it looks for', () => {
  const ids = N.FINDERS.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const f of N.FINDERS) assert.match(f.name, /^\p{Lu}[^.]+$/u, f.id);
});
