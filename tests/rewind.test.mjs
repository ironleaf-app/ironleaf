// node --test tests/rewind.test.mjs — Rewind (src/shared/rewind.ts, src/main/parts/story-copies.ts, story-lines.ts and
// src/main/recovery.ts): all the notes as they were at the end of any day, from the copies that are kept; what isn't
// known said to be not known; and answers in time on 3,000 notes with 40,000 copies. Made-up notes only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOM } from './room.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-rewind-'));
let R;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['shared/rewind', 'shared/line-source', 'main/parts/story-copies', 'main/parts/story-lines', 'main/recovery'].map((f) => `export * from ${JSON.stringify(path.join(root, 'src', `${f}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', external: ['electron'], output: { file: path.join(work, 'r.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
  R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-12-10';
const at = (iso, h = 10, m = 0) => new Date(`${iso}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime();
const keyOf = (rel) => createHash('sha1').update(rel.toLowerCase()).digest('hex').slice(0, 24);
/** Copies as Recovery keeps them. */
function keepCopies(dir, rel, copies, made) {
  const folder = path.join(dir, keyOf(rel));
  mkdirSync(folder, { recursive: true });
  for (const c of copies) writeFileSync(path.join(folder, `${c.at}.md`), c.text);
  writeFileSync(path.join(folder, 'meta.json'), JSON.stringify({ path: rel, by: Object.fromEntries(copies.filter((c) => c.by).map((c) => [String(c.at), c.by])), ...(made && { made: String(copies[0].at) }) }));
}
const note = (p, text, mtime, more = {}) => ({ path: p, title: p.split('/').at(-1).replace(/\.md$/, ''), mtime, text: () => text, ...more });
const shelf = (name) => {
  const base = path.join(work, name);
  mkdirSync(path.join(base, 'copies'), { recursive: true });
  return { base, copies: path.join(base, 'copies'), file: path.join(base, 'story', 'copies.json') };
};

test('each note at the end of a day: as it is now, different, gone, not yet written, and words not kept', async () => {
  const s = shelf('day');
  keepCopies(s.copies, 'Kiosk.md', [
    { at: at('2026-11-01'), by: 'you', text: '# Kiosk\n\nThe budget is $4,200.\n\n- [ ] Order the tiles\n- [ ] Ring June (due 2026-11-20)\n' },
    { at: at('2026-11-12'), by: 'assistant', text: '# Kiosk\n\nThe budget is $4,650.\n\n- [x] Order the tiles ✅ 2026-11-12\n- [ ] Ring June about the lease (due 2026-11-20)\n' },
  ], true);
  keepCopies(s.copies, 'Old supplier.md', [{ at: at('2026-11-05'), by: 'you', text: 'Harbour Bakes, closed in spring\n' }]);
  const index = new R.CopyIndex(s.copies, s.file);
  await index.ready();
  const kiosk = readFileSync(path.join(s.copies, keyOf('Kiosk.md'), `${at('2026-11-12')}.md`), 'utf8');
  const lib = index.library([note('Kiosk.md', kiosk, at('2026-11-12')), note('New idea.md', 'x', at('2026-12-01')), note('Ledger.md', 'x', at('2026-12-02'), { born: at('2026-06-01') }), note('Recipe.md', 'x', at('2026-03-01'))], { days: 90, minutes: 5 });
  const state = (iso) => Object.fromEntries(R.asOf(lib, iso).all.map((t) => [t.note.title, t.state]));
  assert.deepEqual(state('2026-11-05'), { 'Old supplier': 'gone', Kiosk: 'changed', 'New idea': 'new', Ledger: 'unkept', Recipe: 'same' });
  assert.deepEqual(state('2026-11-20'), { Kiosk: 'same', 'New idea': 'new', Ledger: 'unkept', Recipe: 'same' });
  assert.equal(state('2026-10-20').Kiosk, 'new', 'it was made on 1 Nov');

  const then = R.asOf(lib, '2026-11-05');
  assert.deepEqual(then.todos.map((t) => [R.todoThen(t.todo, then.t).words, t.now]), [['Order the tiles', 'done'], ['Ring June', 'open']], 'a task put another way is the same task');
  assert.equal(R.daySaid(then, TODAY), 'You had 4 notes and 2 things to do. Since then 2 have changed, 1 is new and 1 is gone; 1 of those 2 is done.');
  assert.equal(R.daySaid(R.asOf(lib, TODAY), TODAY), 'You have 4 notes and 1 thing to do.');
  assert.match(R.daySaid(R.asOf(lib, '2020-01-01'), TODAY), /^By their files’ dates, none of your \d+ notes was here yet\. Copying notes/, 'file dates are never put as fact');
  const wrote = R.writtenOn(lib);
  assert.equal(wrote.get('2026-11-01').words, 12, 'the note was made that day, so all of it was written then');
  assert.equal(wrote.get('2026-11-05').words, 0, 'an oldest copy doesn’t say when its words were written');
  assert.deepEqual(lib.notes.find((n) => n.title === 'Kiosk').said.map((x) => x[1]), ['The budget is $4,200. Order the tiles, Ring June (due 2026-11-20)', 'The budget is $4,650. Order the tiles, Ring June about the lease (due 2026-11-20)']);
  await index.close();
});

test('new copies are added, pruned copies dropped, and a lost index read again', async () => {
  const s = shelf('follow');
  keepCopies(s.copies, 'A.md', [{ at: at('2026-11-01'), by: 'you', text: 'one\n- [ ] Buy cups\n' }, { at: at('2026-11-03'), by: 'you', text: 'one two\n- [ ] Buy cups\n' }], true);
  let index = new R.CopyIndex(s.copies, s.file);
  await index.ready();
  keepCopies(s.copies, 'A.md', [{ at: at('2026-11-01'), by: 'you', text: 'one\n- [ ] Buy cups\n' }, { at: at('2026-11-03'), by: 'you', text: 'one two\n- [ ] Buy cups\n' }, { at: at('2026-11-09'), by: 'agent:Research', text: 'one two three\n' }], true);
  index.kept(keyOf('A.md'));
  await index.ready();
  await index.close();
  assert.ok(existsSync(s.file), 'kept for next time');
  rmSync(path.join(s.copies, keyOf('A.md'), `${at('2026-11-01')}.md`));
  index = new R.CopyIndex(s.copies, s.file);
  await index.ready();
  const [n] = index.library([], { days: 7, minutes: 5 }).notes;
  assert.deepEqual(n.at, [at('2026-11-03'), at('2026-11-09')]);
  assert.deepEqual(n.words, [1, 1]);
  assert.equal(n.todos[0].end, 'gone');
  assert.equal(n.here, false);
  writeFileSync(s.file, '{"version":1,"rows":');
  index = new R.CopyIndex(s.copies, s.file);
  await index.ready();
  assert.equal(index.library([], { days: 7, minutes: 5 }).notes.length, 1, 'half a file is read as none');
  await index.close();
});

test('a project as it stood, and a day as people type it', async () => {
  const s = shelf('project');
  const page = (done, status) => `---\ntype: project\nstatus: ${status}\n---\n# Harbour Street\n\n## Next steps\n\n${[0, 1, 2, 3].map((i) => `- [${i < done ? 'x' : ' '}] Step number ${i}`).join('\n')}\n`;
  keepCopies(s.copies, 'Projects/H/H.md', [{ at: at('2026-11-01'), by: 'you', text: page(1, 'planning') }, { at: at('2026-11-21'), by: 'you', text: page(3, 'active') }]);
  const index = new R.CopyIndex(s.copies, s.file);
  await index.ready();
  const lib = index.library([note('Projects/H/H.md', page(3, 'active'), at('2026-11-21'))], { days: 90, minutes: 5 });
  const [p] = R.asOf(lib, '2026-11-10').projects;
  assert.deepEqual([p.then.done, p.then.open, p.then.status, p.now.done, p.now.status], [1, 3, 'planning', 3, 'active']);
  await index.close();
  for (const [typed, iso] of [['yesterday', '2026-12-09'], ['a week ago', '2026-12-03'], ['3 weeks ago', '2026-11-19'], ['last month', '2026-11-10'], ['12 nov', '2026-11-12'], ['24 dec', '2025-12-24'], ['tuesday', '2026-12-08'], ['last friday', '2026-12-04'], ['1/10/2026', '2026-10-01'], ['3 nov 2025', '2025-11-03'], ['october', '2026-10-01'], ['whenever', null], ['', null], ['x'.repeat(48_000), null]]) assert.equal(R.dayTyped(typed, TODAY), iso, typed.slice(0, 20));
  assert.deepEqual(['2026-12-10', '2026-12-09', '2026-12-05', '2026-11-12', '2026-09-10'].map((d) => R.agoSaid(d, TODAY)), ['today', 'yesterday', '5 days ago', '4 weeks ago', '3 months ago']);
});

test('the first change to a note keeps what it said until then, and a note made here says so', async () => {
  const dir = path.join(work, 'rec');
  const rec = new R.Recovery(dir, () => ({ minutes: 5, days: 7 }));
  rec.use(path.join(work, 'notes'));
  const folder = (rel) => path.join(dir, 'recovery', readdirSync(path.join(dir, 'recovery'))[0], keyOf(rel));
  const saved = Date.now() - 30 * 86_400_000;
  await rec.keep('Old.md', 'It said this\n\nand more\n', { by: 'you', was: { text: 'It said this\n', at: saved } });
  let copies = await rec.versions('Old.md');
  assert.deepEqual(copies.map((c) => [c.time === saved, c.by]), [[false, 'you'], [true, undefined]]);
  assert.equal(await rec.read('Old.md', copies[1].id), 'It said this\n');
  await rec.prune();
  assert.equal((await rec.versions('Old.md')).length, 2, 'the words from before the days kept stay while newer ones do');
  await rec.keep('New.md', 'Fresh\n', { by: 'you', was: null });
  assert.equal(await rec.madeWith('New.md'), (await rec.versions('New.md'))[0].id);
  assert.equal(await rec.madeWith('Old.md'), undefined);

  // One that went, with its last copy from days before, was there until it went.
  const before = path.join(dir, 'recovery', readdirSync(path.join(dir, 'recovery'))[0]);
  const s = shelf('went');
  keepCopies(before, 'Went.md', [{ at: Date.now() - 5 * 86_400_000, by: 'you', text: 'Here for a while\n' }]);
  await rec.gone(['Went.md', 'Never kept.md']);
  const index = new R.CopyIndex(before, s.file);
  await index.ready();
  await index.findGone([]);
  assert.ok(Date.now() - index.library([], { days: 7, minutes: 5 }).notes.find((n) => n.path === 'Went.md').went < 60_000);
  await index.close();

  const lines = new R.LineStories(rec);
  const told = await lines.of('Old.md', 'It said this\n\nand more\nunsaved\n', { text: 'It said this\n\nand more\n', at: Date.now() });
  assert.equal(told.of[0].before, true);
  assert.equal(told.of[2].by, 'you');
  assert.equal(told.of[3].by, 'you');
  assert.equal(told.copies, 2);
  // Every copy too old and nothing newer: all of them go.
  const old = folder('Gone.md');
  mkdirSync(old, { recursive: true });
  writeFileSync(path.join(old, 'meta.json'), '{"path":"Gone.md"}');
  writeFileSync(path.join(old, `${saved}.md`), 'x');
  await rec.prune();
  assert.equal(existsSync(old), false);
});

test('a renamed note keeps its days and what it was called, and one only moved has no old name', async () => {
  const dir = path.join(work, 'names');
  const rec = new R.Recovery(dir, () => ({ minutes: 5, days: 7 }));
  rec.use(path.join(work, 'notes'));
  await rec.keep('Shed.md', 'Paint the shed\n', { by: 'you' });
  const copies = path.join(dir, 'recovery', readdirSync(path.join(dir, 'recovery'))[0]);
  const index = new R.CopyIndex(copies, path.join(work, 'names.json'));
  rec.onKept = (rel) => index.kept(keyOf(rel));
  rec.onRenamed = (from, to) => index.renamed(from, keyOf(from), keyOf(to));
  await index.ready();
  const before = Date.now();
  await rec.renamed('Shed.md', 'Garage.md');
  await rec.renamed('Garage.md', 'Home/Garage.md');
  await rec.keep('Home/Garage.md', 'Paint the garage\n', { force: true, by: 'you' });
  await index.ready();
  const { notes } = index.library([note('Home/Garage.md', 'Paint the garage\n', Date.now())], { days: 7, minutes: 5 });
  assert.deepEqual(notes.map((n) => [n.path, n.title, n.here, n.at.length]), [['Home/Garage.md', 'Garage', true, 2]]);
  assert.deepEqual(notes[0].names.map((n) => n[1]), ['Shed']);
  assert.ok(notes[0].names[0][0] >= before, 'called that until it was renamed');
  await index.close();
});

test('a paste is remembered by marks alone, follows its note, and a copy between notes keeps its page', async () => {
  const file = path.join(work, 'pastes.json');
  const p = new R.Pastes(file);
  const line = 'Magnesium and calcium pull the flavour out of the grounds';
  await p.add('A.md', { lines: [R.lineMark(line)] }, { html: '', page: 'https://beanjournal.example/water?utm_source=x' }, 5);
  await p.add('B.md', { lines: [R.lineMark(line)], note: 'A.md' }, { html: '', page: '' }, 6);
  await p.renamed('A.md', 'Water.md');
  await p.written();
  assert.ok(!readFileSync(file, 'utf8').includes('Magnesium'), 'no words are kept');
  const again = new R.Pastes(file);
  assert.equal((await again.in('water.md'))[0].url, 'https://beanjournal.example/water');
  assert.deepEqual((await again.in('B.md')).map((x) => [x.url, x.note]), [['https://beanjournal.example/water', 'Water.md']]);
  assert.deepEqual(await again.in('A.md'), []);
  await p.add('C.md', { lines: ['<script>', '', 'x'.repeat(500)] }, { html: '', page: '' });
  assert.deepEqual(await p.in('C.md'), [], 'only marks are taken');
});

test('3,000 notes and 40,000 copies: a day in under 50 ms', async () => {
  const start = at('2026-09-11');
  const words = 'the roast curve for winter blend holds its first crack longer than last year'.split(' ');
  const s = shelf('big');
  const rows = {};
  const notes = [];
  for (let i = 0; i < 3000; i++) {
    const n = 10 + (i % 8);
    const stamps = Array.from({ length: n }, (_, k) => start + ((i * 7919 + k * 6_100_000) % (88 * 86_400_000))).sort((a, b) => a - b);
    const rel = `Folder ${i % 40}/Note ${i}.md`;
    const todos = Array.from({ length: i % 5 }, (_, k) => ({ words: `Do thing ${k} of note ${i}`, from: stamps[0], ...(k % 2 && { to: stamps[n >> 1], end: 'done' }) }));
    rows[keyOf(rel)] = { path: rel, at: stamps, by: stamps.map((_, k) => k % 3), hash: stamps.map((t) => t.toString(36)), words: stamps.map((_, k) => k * 3), said: stamps.map((t, k) => [t, words.slice(k % 6).join(' ')]), todos };
    mkdirSync(path.join(s.copies, keyOf(rel)), { recursive: true });
    notes.push(note(rel, words.join(' ').repeat(20), stamps.at(-1)));
  }
  // The folders here are empty, so the index is asked before it looks at them.
  const index = new R.CopyIndex(path.join(s.base, 'none'), s.file);
  await index.ready();
  index.data = { version: 1, authors: ['you', 'assistant', 'agent:Research'], seen: 0, rows };
  // The best of several goes: how long the sums take, not how busy the machine is.
  const best = (goes, run) => Math.min(...Array.from({ length: goes }, (_, i) => {
    const t = performance.now();
    run(i);
    return performance.now() - t;
  }));
  let lib;
  const built = best(4, () => {
    index.now.clear();
    lib = index.library(notes, { days: 90, minutes: 5 });
  });
  assert.equal(lib.notes.length, 3000);
  const each = best(20, (i) => R.asOf(lib, `2026-11-${String(i + 1).padStart(2, '0')}`));
  assert.ok(each < 50, `a day took ${each.toFixed(1)} ms`);
  assert.ok(built < 300 * ROOM, `the library took ${built.toFixed(0)} ms`);
  assert.ok(best(4, () => R.writtenOn(lib)) < 100 * ROOM, 'the scale’s bars');
  await index.close();
});
