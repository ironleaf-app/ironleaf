// node --test tests/put-down.test.mjs — Put it down (src/shared/put-down*.ts, src/main/parts/trial.ts): what was next is
// only ever the note's own words, what has changed since is said with its place, and what is kept is read back with care.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOM } from './room.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-put-down-'));
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['src/shared/put-down', 'src/shared/put-down-next', 'src/shared/put-down-news', 'src/main/parts/trial'].map((f) => `export * from ${JSON.stringify(path.join(root, `${f}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'p.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const NOTE = `---
type: project
updated: 2026-12-03
---
# Harbour Street

## Next

- [ ] Order tiles — Sam Okafor · by 2026-12-08
- [ ] Ring the tiler about the grout — by 2026-12-18
- [ ] Book the skip

## Budget

| Item | Cost |
|---|---|
| Tiles | $4,200 |

## Notes

The grout has to be warm grey, and
`;
const words = (n) => n.map((x) => x.words);
const news = (now, more = {}) => P.newsOf({ was: NOTE, now, at: '2026-12-03', today: '2026-12-10', title: 'Harbour Street', path: 'H.md', ...more });

test('what was next: the unfinished sentence at the caret, then the open tasks, in the note’s own words', () => {
  const caret = NOTE.trimEnd().length;
  const all = P.guesses([{ title: 'Harbour Street', path: 'H.md', text: NOTE, caret }], new Date('2026-12-10T09:00:00'));
  assert.deepEqual(all[0], { words: 'The grout has to be warm grey, and', from: 'Harbour Street', is: 'writing' });
  assert.equal(all[1].words, 'Order tiles', 'the soonest, without its day or its name');
  const reading = P.guesses([{ title: 'H', text: NOTE, caret: NOTE.indexOf('Ring the') + 3 }], new Date('2026-12-10T09:00:00'));
  assert.deepEqual(reading.map((g) => [g.is, g.words]), [['task', 'Ring the tiler about the grout']], 'the one the caret is on');
  assert.deepEqual(P.guesses([{ title: 'P', path: 'Private notes/x.md', text: NOTE, caret }], new Date()), [], 'nothing of a private note');
  assert.deepEqual(P.guesses([{ title: 'P', text: 'All done here.\n', caret: 14 }], new Date()), []);
  for (const g of all) assert.ok(g.words.split(' ').every((w) => NOTE.includes(w)));
});

test('what has changed since: ticked, new, moved, late, and which part was changed how often and by whom', () => {
  assert.deepEqual(words(news(NOTE)), ['‘Order tiles’ is now late.'], 'time alone makes one late');
  const ticked = NOTE.replace('- [ ] Order', '- [x] Order');
  assert.deepEqual(news(ticked), [{ words: '‘Order tiles’ was ticked (Sam Okafor).', path: 'H.md', line: 8 }]);
  const moved = ticked.replace('by 2026-12-18', 'by 2026-12-21').replace('- [ ] Book the skip', '- [ ] Book the truck');
  assert.deepEqual(words(news(moved)), ['‘Order tiles’ was ticked (Sam Okafor).', '‘Ring the tiler about the grout’ moved from Fri 18 Dec to Mon 21 Dec.', '‘Book the truck’ is a new task.', '‘Book the skip’ is no longer there.']);
  const once = ticked.replace('$4,200', '$4,900');
  const twice = ticked.replace('$4,200', '$5,100');
  assert.deepEqual(words(news(twice, { between: [{ text: once, by: 'agent:Claude' }, { text: twice, by: 'you' }] })), ['‘Order tiles’ was ticked (Sam Okafor).', '‘Budget’ was changed twice, by Claude.']);
  assert.deepEqual(words(news(ticked.replace('## Notes', '## Loose ends').replace('updated: 2026-12-03', 'updated: 2026-12-09'))).slice(1), ['‘Loose ends’ is new.', '‘Notes’ was taken out.'], 'the day a file was last changed is not news');
  const same = words(news(NOTE.replace(/\n/g, '\r\n')));
  assert.ok(!same.some((w) => /Budget|Notes|ticked/.test(w)), 'line ends are no change to its parts');
});

test('what is kept is read back with care, newest first, and never a private note', () => {
  const down = { id: 'd1', name: 'Harbour Street', line: 'ring the tiler', at: '2026-12-03T05:00:00.000Z', front: 't1', sheets: [{ id: 't1', type: 'note', title: 'Harbour Street', path: 'H.md', mode: 'live', pinned: true, top: 420, caret: 88 }, { id: 't2', type: 'today', title: 'Today', from: 't1' }] };
  const older = { ...down, id: 'd0', at: '2026-11-03T05:00:00.000Z' };
  assert.deepEqual(P.cleanAllDown(JSON.parse(JSON.stringify([older, down, down]))), [down, older]);
  for (const bad of [null, 'x', 7, {}, [null, 1, 'a', {}, { id: '../../x', at: down.at }, { id: 'x', at: 'whenever' }]]) assert.deepEqual(P.cleanAllDown(bad), []);
  const mean = P.cleanPutDown({ ...down, sheets: [{ id: 't1', type: '<img>', title: 'x' }, { id: 't2', type: 'note', path: 'Private notes/x.nvp' }, { id: 't3', type: 'note', title: 'ok', path: 'a.md', top: -5, caret: NaN }, { id: 't3', type: 'note', title: 'twice' }] });
  assert.deepEqual(mean.sheets, [{ id: 't3', type: 'note', title: 'ok', path: 'a.md' }]);
  assert.deepEqual({ ...P.cleanPrints({ 'a.md': 'one', 'Private notes/b.md': 'two', c: 4 }) }, { 'a.md': 'one' });
  assert.deepEqual(P.followedDown(down, 'H.md', 'Done/H.md').sheets[0].path, 'Done/H.md');
  assert.equal(P.followed('Projects/A/b.md', 'Projects/A', 'Old/A'), 'Old/A/b.md');
  assert.equal(P.followed('Projects/Ab.md', 'Projects/A', 'Old/A'), 'Projects/Ab.md');
});

/** The side that reads and writes files, on a made-up library held in memory. */
function side(notes) {
  const dataDir = mkdtempSync(path.join(work, 'data-'));
  const on = new Map();
  const sent = [];
  const index = { has: (p) => p in notes, content: (p) => notes[p], allMeta: () => Object.keys(notes).map((p) => ({ path: p })) };
  P.registerTrial((name, fn) => on.set(name, fn), { dataDir, index, libraryKey: () => 'lib', send: (c) => sent.push(c), recovery: { versions: async () => [], read: async () => '' } });
  return { dataDir, sent, ask: (name, ...args) => Promise.resolve().then(() => on.get(`trial:${name}`)(...args)) };
}

test('put down, moved about, picked up and forgotten: files of Ironleaf’s own, nothing in the notes', async () => {
  const notes = { 'H.md': NOTE, 'B.md': 'one\n' };
  const s = side(notes);
  const down = { id: 'd1', name: 'Harbour', line: 'ring the tiler', at: '2026-12-03T05:00:00.000Z', front: 't1', sheets: [{ id: 't1', type: 'note', title: 'H', path: 'H.md' }, { id: 't2', type: 'note', title: 'B', path: 'B.md' }] };
  await s.ask('put-down', down);
  assert.deepEqual(readdirSync(path.join(s.dataDir, 'put-down', 'lib')).sort(), ['d1.json', 'list.json']);
  assert.deepEqual(await s.ask('downs'), [down]);
  // Moved outside Ironleaf: found by its words. Deleted: said.
  notes['Old/Harbour St.md'] = NOTE;
  delete notes['H.md'];
  delete notes['B.md'];
  const since = await s.ask('since', 'd1');
  assert.equal(since['H.md'].path, 'Old/Harbour St.md');
  assert.equal(since['H.md'].news[0].words, '‘H’ is called ‘Harbour St’ now.');
  assert.deepEqual(since['B.md'], { path: null, news: [{ words: '‘B’ isn’t in your notes any more.', tone: 'gone' }] });
  await s.ask('moved', 'H.md', 'Old/Harbour St.md');
  assert.equal((await s.ask('downs'))[0].sheets[0].path, 'Old/Harbour St.md');
  await s.ask('change-down', 'd1', { line: 'call Leo', name: '  ' });
  await s.ask('forget', 'd1');
  assert.deepEqual(await s.ask('downs'), []);
  assert.deepEqual(readdirSync(path.join(s.dataDir, 'put-down', 'lib')), ['list.json']);
  await s.ask('remember', 'd1');
  const [back] = await s.ask('downs');
  assert.deepEqual([back.line, back.name], ['call Leo', 'Harbour']);
  assert.ok(s.sent.includes('trial:downs-changed'));
});

test('a file that can’t be read is put aside, not written over; tries follow their project', async () => {
  const s = side({});
  const at = path.join(s.dataDir, 'trials', 'lib.json');
  const one = [{ id: 'a', name: 'If the tiler is late', made: '2026-12-10', changes: [{ kind: 'drop', key: 'task:x', what: 'x' }] }];
  await s.ask('save-tries', 'P/X.md', one);
  assert.deepEqual({ ...(await s.ask('tries')) }, { 'P/X.md': one });
  await s.ask('save-tries', 'Private notes/X.md', one);
  await s.ask('moved', 'P', 'Q');
  assert.deepEqual(Object.keys(await s.ask('tries')), ['Q/X.md']);
  assert.deepEqual(JSON.parse(readFileSync(at, 'utf8')).version, 1);
  writeFileSync(at, '{"version":1,"projects":{"Q/X.md":[{"id"');
  assert.deepEqual({ ...(await s.ask('tries')) }, {});
  assert.equal(readdirSync(path.dirname(at)).filter((f) => /unread/.test(f)).length, 1);
  await s.ask('save-tries', 'Q/X.md', []);
  assert.deepEqual({ ...(await s.ask('tries')) }, {});
});

test('a line of 48,000 letters is read quickly', () => {
  const long = `- [ ] ${'by the way, '.repeat(4000)}\n${'—'.repeat(48_000)}\n${'a b '.repeat(12_000)}`;
  const at = performance.now();
  P.guesses([{ title: 'x', text: long, caret: long.length }], new Date('2026-12-10T09:00:00'));
  P.newsOf({ was: long, now: `${long}\n- [ ] ${'x '.repeat(24_000)}`, at: '2026-12-03', today: '2026-12-10', title: 'x', path: 'x.md' });
  assert.ok(performance.now() - at < 1500 * ROOM, `took ${Math.round(performance.now() - at)} ms`);
});
