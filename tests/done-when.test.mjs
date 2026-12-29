// "Done when …", and which steps do nothing towards it: the AI points at numbers, and only what holds up is shown.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [D, { registerServes }, { VaultIndex }, { TasksService }] = await Promise.all(['src/shared/done-when.ts', 'src/main/parts/serves.ts', 'src/main/indexer.ts', 'src/main/tasks.ts'].map((f) => load(f)));

test('the sentence is kept as it reads after "Done when"', () => {
  assert.equal(D.tidyDoneWhen('Done when: The last room is painted. '), 'the last room is painted');
  assert.equal(D.tidyDoneWhen('It is finished when Mia has the keys'), 'Mia has the keys');
  assert.equal(D.tidyDoneWhen('Anna signs it off'), 'Anna signs it off');
  assert.equal(D.doneWhenOf({ done_when: 4 }), '');
});

test('what the AI says is held to steps that are there', () => {
  const ask = D.servesAsk('Yard', 'the gate shuts', ['Oil the gate', 'Print the summer menu for Tom', 'Sweep up']);
  const read = (said) => D.readServes(said, ask, 3);
  assert.deepEqual(read('The gate has to shut.\nANSWER\n[2]: This is for the menu — not the yard.'), [{ at: 1, why: 'This is for the menu, not the yard' }]);
  assert.deepEqual(read('ANSWER\nnone'), []);
  assert.equal(read('I think step 2 is odd.'), null, 'nothing it can be held to');
  assert.deepEqual(read('ANSWER\n[9]: Not there\n[2]: It is for Leo\n[1]: It is for 14 March\n[3]: It is for Tom'), [{ at: 2, why: 'It is for Tom' }], 'a step, a name and a day nobody wrote are left out, the rest stays');
  assert.deepEqual(read('ANSWER\n[1]: Oiling is upkeep, so this serves it; not listed\n[3]: Sweeping is part of the job\n[2]: The menu is not part of the job'), [{ at: 1, why: 'The menu is not part of the job' }], 'a reason that says it does serve it');
  assert.equal(D.tooMany(2, 3), true);
  assert.equal(D.tooMany(2, 4), false);
});

test('asked once for the same steps, a step that belongs is not pointed at again, a new step asks again', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'serves-'));
  const index = new VaultIndex();
  const put = (steps, done = 'the gate shuts') => index.set('Yard.md', `---\ntype: project\nstatus: active\ndone_when: ${done}\n---\n# Yard\n\n## What’s next\n\n${steps.map((s) => `- [ ] ${s}`).join('\n')}\n`, Date.now(), 10);
  const tasks = new TasksService({ index, templatesFolder: () => 'Templates', write: async () => {} });
  const calls = {};
  const asked = [];
  /** Points at these steps, wherever they stand in what it is given. */
  const points = (at) => (words) => `ANSWER\n${Object.entries(at).map(([step, why]) => `[${new RegExp(`\\[(\\d+)\\] ${step}`).exec(words)?.[1] ?? 99}]: ${why}`).join('\n')}`;
  let said = points({ 'Print the menu': 'This is for the menu' });
  registerServes((name, fn) => (calls[name] = fn), { dataDir: dir, index, libraryKey: () => 'test', tasks: () => tasks.view(), aiMayRead: (p) => [...p], askAi: async (o) => (asked.push(o.words), typeof said === 'function' ? said(o.words, asked.length) : said) });
  const look = () => calls['serves:look']('Yard.md');
  put(['Oil the gate', 'Print the menu', 'Sweep up', 'Hang the bell']);
  const one = await look();
  assert.deepEqual([one.of, one.marks.map((m) => [m.words, m.why, m.raw])], [4, [['Print the menu', 'This is for the menu', '- [ ] Print the menu']]]);
  await look();
  assert.equal(asked.length, 2, 'read from both ends');
  assert.match(asked[1], /\[1\] Hang the bell[\s\S]*\[4\] Oil the gate/);
  await calls['serves:belongs']('Yard.md', one.marks[0].key);
  assert.deepEqual((await look()).marks, []);
  await calls['serves:belongs']('Yard.md', one.marks[0].key, true);
  assert.equal((await look()).marks.length, 1);
  put(['Oil the gate', 'Print the menu', 'Sweep up', 'Hang the bell', 'Ring Mia']);
  await calls['serves:belongs']('Yard.md', one.marks[0].key);
  assert.deepEqual((await look()).marks, [], 'still said to belong');
  assert.equal(asked.length, 4);
  put(['Oil the gate', 'Print the menu', 'Sweep up'], 'the menu is out');
  said = points({ 'Oil the gate': 'This is for the gate', 'Sweep up': 'This is for the yard' });
  const most = await look();
  assert.deepEqual([most.most, most.marks], [true, []], 'most of them: the sentence says too little');
  said = 'No idea.';
  put(['Oil the gate', 'Sweep up', 'Hang the bell']);
  await assert.rejects(look, /couldn’t be read/);
  assert.equal(asked.length, 8, 'asked twice, then it says so');
  put(['Oil the gate', 'Print the menu', 'Sweep up', 'Hang the bell', 'Ring the painter'], 'the gate shuts and stays shut');
  said = (words, n) => points(n % 2 ? { 'Print the menu': 'This is for the menu', 'Ring the painter': 'This is for the shop', 'Oil the gate': 'This is upkeep' } : { 'Print the menu': 'It is for the menu', 'Sweep up': 'This is upkeep', 'Oil the gate': 'This is upkeep' })(words);
  assert.deepEqual((await look()).marks, [], 'the menu was said to belong');
  await calls['serves:belongs']('Yard.md', one.marks[0].key, true);
  assert.deepEqual((await look()).marks.map((m) => m.words), ['Print the menu'], 'only what both readings say, and never what the sentence names');
  put(['Oil the gate', 'Sweep up']);
  assert.deepEqual(await look(), { marks: [], of: 2 });
  rmSync(dir, { recursive: true, force: true });
});
