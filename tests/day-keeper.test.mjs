// When each line was written, kept across looks, new names and restarts; and Gone by over a whole library, quick enough.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, mock, test } from 'node:test';
import { load } from './desk-load.mjs';
import { ROOM } from './room.mjs';

const { DayKeeper } = await load('src/main/parts/days/keeper.ts');
const { readProps } = await load('src/shared/frontmatter.ts');
const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const at = (day, time = '10:00') => new Date(`${day}T${time}:00`).getTime();
/** Notes in memory, their kept copies, and a folder of Ironleaf's own. */
function library() {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), 'days-'));
  dirs.push(dataDir);
  const notes = new Map();
  const copies = new Map();
  let turns = 0;
  const host = {
    root: () => '/notes',
    libraryKey: () => 'lib',
    dataDir,
    log: () => {},
    index: {
      allMeta: () => [...notes.values()].map((n) => n.meta),
      get: (p) => notes.get(p)?.meta,
      content: (p) => notes.get(p)?.text,
      generation: () => turns,
      isExcluded: () => false,
      isTemplate: (p) => p.startsWith('Templates/'),
      linkCount: (p) => notes.get(p)?.links ?? 0,
    },
    recovery: { versions: async (p) => (copies.get(p) ?? []).map(([time]) => ({ id: String(time), time })).toReversed(), read: async (p, id) => copies.get(p).find(([t]) => String(t) === id)[1] },
  };
  const put = (p, text, day, more = {}) => {
    turns++;
    const title = path.basename(p, '.md');
    notes.set(p, { text, links: more.links, meta: { path: p, title, label: title, mtime: at(day, more.time), size: text.length, born: more.born && at(more.born), props: readProps(text) } });
  };
  const drop = (p) => notes.delete(p);
  return { host, put, drop, copies, keeper: () => new DayKeeper(host), file: () => readFileSync(path.join(dataDir, 'days', 'lib.json'), 'utf8') };
}
const on = (day) => mock.timers.setTime(at(day, '12:00'));
mock.timers.enable({ apis: ['Date'], now: at('2026-11-18', '12:00') });
const lineDays = async (k, p) => Object.values((await k.note(p)).days?.lines ?? {}).map((w) => `${w.from}/${w.to}`);

test('a daily note and a meeting know their day; a note nobody saw written says nothing', async () => {
  const l = library();
  l.put('Daily/2026-11-10.md', 'Ring her tomorrow', '2026-11-10');
  l.put('Meetings/Roast.md', '---\ntype: meeting\ndate: 2026-11-12\n---\nProofs by Friday', '2026-11-15');
  l.put('Notes/Old.md', 'Ring her tomorrow', '2026-11-10');
  const k = l.keeper();
  assert.deepEqual((await k.note('Daily/2026-11-10.md')).days.all, { from: '2026-11-10', to: '2026-11-10', how: 'daily' });
  assert.deepEqual((await k.note('Meetings/Roast.md')).days.all, { from: '2026-11-12', to: '2026-11-12', how: 'meeting' });
  assert.deepEqual(await lineDays(k, 'Notes/Old.md'), []);
});

test('the first kept copy with the line, and the one before it', async () => {
  const l = library();
  l.put('Notes/A.md', 'One\nRing her tomorrow\nTwo', '2026-11-17');
  l.copies.set('Notes/A.md', [[at('2026-11-12'), 'One'], [at('2026-11-14'), 'One\nring her tomorrow'], [at('2026-11-16'), 'One\nRing her tomorrow\nTwo']]);
  assert.deepEqual(await lineDays(l.keeper(), 'Notes/A.md'), ['2026-11-12/2026-11-14']);
});

test('a line that came between two looks, one put right since, and one kept through a new name and a restart', async () => {
  const l = library();
  on('2026-11-18');
  l.put('Notes/A.md', 'Nothing yet', '2026-11-01');
  let k = l.keeper();
  await k.sync();
  on('2026-11-19');
  await k.sync();
  l.put('Notes/A.md', 'Nothing yet\nRing the painter abuot the awning tomorrow', '2026-11-19');
  assert.deepEqual(await lineDays(k, 'Notes/A.md'), ['2026-11-19/2026-11-19']);
  on('2026-12-02');
  l.drop('Notes/A.md');
  l.put('Notes/B.md', 'Nothing yet\nRing the painter abuot the awning tomorrow', '2026-11-19');
  k = l.keeper();
  await k.sync();
  assert.deepEqual(await lineDays(k, 'Notes/B.md'), ['2026-11-19/2026-11-19']);
  l.put('Notes/B.md', 'Nothing yet\nRing the painter about the awning tomorrow', '2026-12-02');
  assert.deepEqual(await lineDays(k, 'Notes/B.md'), ['2026-11-19/2026-11-19'], 'a typo put right doesn’t make it today’s line');
});

test('a line taken out and brought back, and one with a day written in, are as old as they were', async () => {
  on('2026-11-19');
  const l = library();
  const text = 'Priya sends the proofs by Monday, and the hampers go out next week';
  l.put('Notes/A.md', `${text}\n- Ring Fenwick by the end of the month`, '2026-11-19');
  const k = l.keeper();
  l.copies.set('Notes/A.md', [[at('2026-11-19'), '']]);
  await k.sync();
  on('2026-12-08');
  l.put('Notes/A.md', `${text}\n- [ ] Ring Fenwick 📅 2026-11-30`, '2026-12-08');
  assert.deepEqual(await lineDays(k, 'Notes/A.md'), ['2026-11-19/2026-11-19']);
  l.put('Notes/A.md', `${text.replace('Monday', 'Monday (23 Nov)')}\n- Ring Fenwick by the end of the month`, '2026-12-08', { time: '11:00' });
  assert.deepEqual(await lineDays(k, 'Notes/A.md'), ['2026-11-19/2026-11-19', '2026-11-19/2026-11-19']);
});

test('files copied here in a crowd have no birthday worth the name', async () => {
  const l = library();
  for (let i = 0; i < 12; i++) l.put(`Notes/${i}.md`, 'Ring her tomorrow', '2026-11-17', { born: '2026-11-17', time: '18:00' });
  assert.deepEqual(await lineDays(l.keeper(), 'Notes/3.md'), []);
  l.put('Notes/one.md', 'Ring her tomorrow', '2026-11-16', { born: '2026-11-16', time: '18:00' });
  assert.deepEqual(await lineDays(l.keeper(), 'Notes/one.md'), ['2026-11-16/2026-11-16']);
});

test('private notes leave no trace in what is kept', async () => {
  const l = library();
  l.put('Private notes/Secret.md', 'The surgeon rings tomorrow. We open on 4 November', '2026-11-10');
  l.put('Notes/A.md', 'We open on 4 November', '2026-10-20');
  const k = l.keeper();
  await k.checked('Private notes/Secret.md', '2026-11-18', 'surgeon');
  assert.deepEqual((await k.gone()).map((g) => g.path), ['Notes/A.md']);
  assert.doesNotMatch(l.file(), /Secret|surgeon/i);
});

test('put aside for three months, for good, and brought back', async () => {
  on('2026-12-10');
  const l = library();
  l.put('Notes/A.md', 'We open on 4 December\n\nThe price holds until 30 November', '2026-11-20');
  const k = l.keeper();
  const [open, price] = await k.gone();
  await k.aside(open.path, open.key, 'rest');
  await k.aside(price.path, price.key, 'never');
  assert.deepEqual(await k.gone(), []);
  assert.doesNotMatch(l.file(), /price holds/);
  await k.aside(price.path, price.key, null);
  assert.deepEqual((await l.keeper().gone()).map((g) => g.words), ['The price holds until 30 November']);
  on('2027-03-20');
  assert.equal((await l.keeper().gone()).length, 2, 'the rested one is back after its three months');
});

test('a checked note says when its words changed since', async () => {
  on('2026-12-10');
  const l = library();
  const text = '---\nchecked: 2026-12-10\n---\nHire is $85\n';
  l.put('Notes/Hire.md', text, '2026-12-10');
  const k = l.keeper();
  await k.checked('Notes/Hire.md', '2026-12-10', text);
  assert.equal((await k.note('Notes/Hire.md')).changed, false);
  l.put('Notes/Hire.md', text.replace('85', '95'), '2026-12-10');
  assert.equal((await k.note('Notes/Hire.md')).changed, true);
});

// By the processor's time, not the clock's: other work on the computer doesn't count against it.
test('3,000 notes full of days cost a few seconds once, and next to nothing after', async () => {
  on('2026-12-10');
  const l = library();
  const page = Array.from({ length: 40 }, (_, i) => `- The grinder on shelf ${i} needs a new burr, and Sam said the ${i % 7 ? 'yard is fine as it is' : 'painter comes on Friday'}.\n`).join('');
  for (let i = 0; i < 3000; i++) l.put(`Notes/${i % 90}/Note ${i}.md`, `---\ncreated: 2026-10-01\n---\n# Note ${i}\n\n${page}${i % 10 ? '' : 'We open on 4 December\n'}`, '2026-10-01', { links: 0 });
  const k = l.keeper();
  const cost = async (run) => {
    const was = process.cpuUsage();
    await run();
    const { user, system } = process.cpuUsage(was);
    return (user + system) / 1000;
  };
  const first = await cost(async () => assert.ok((await k.gone()).length >= 300));
  const again = await cost(() => k.gone());
  console.log(`# 3,000 notes: ${Math.round(first)} ms, then ${Math.round(again)} ms`);
  assert.ok(first < 5000 * ROOM && again < 300 * ROOM, 'slow');
});

test('a note opened while all of them are being read doesn’t wait for the rest', async () => {
  on('2026-12-10');
  const l = library();
  for (let i = 0; i < 60; i++) l.put(`Notes/N${i}.md`, `---\ncreated: 2026-11-19\n---\nNote ${i}: ring her tomorrow\n`, '2026-11-19');
  l.host.recovery.versions = async () => (await new Promise((r) => setTimeout(r, 20)), []);
  const k = l.keeper();
  await k.note('Notes/N0.md');
  let done = false;
  const all = k.sync().then(() => (done = true));
  await new Promise((r) => setTimeout(r, 60));
  assert.ok((await k.note('Notes/N59.md')).days.lines, 'it is answered');
  assert.equal(done, false, 'before the rest are read');
  await all;
  assert.equal(Object.keys((await k.note('Notes/N30.md')).days.lines).length, 1);
});

test('a note with a new name, opened before the next look, is as old as it was', async () => {
  const l = library();
  const k = l.keeper();
  const text = 'Other words\nThe signwriter comes tomorrow\n';
  on('2026-11-19');
  l.put('Notes/Cart.md', 'Other words\n', '2026-11-18');
  await k.sync();
  l.put('Notes/Cart.md', text, '2026-11-19');
  await k.sync();
  on('2026-12-03');
  l.put('Notes/Cart.md', `${text}The cart is $85\n`, '2026-12-03');
  await k.sync();
  assert.deepEqual(await lineDays(k, 'Notes/Cart.md'), ['2026-11-19/2026-11-19']);
  l.drop('Notes/Cart.md');
  l.put('Notes/The cart.md', `${text}The cart is $85\n`, '2026-12-03');
  assert.deepEqual(await lineDays(k, 'Notes/The cart.md'), ['2026-11-19/2026-11-19'], 'not the day it was given its name');
});
