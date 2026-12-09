// node --test tests/save-race-31.test.mjs — 3.1 saves (9 Dec 2026): nobody's words are ever lost or doubled. The main
// side is a stand-in with the real guard (the fingerprint each save carries must match what is on disk, else the words
// go into a conflict copy) and writes held by hand, so every race here is played out step by step, not by luck.
//  - many saves asked for during a slow one make exactly one more write, on the right base, never a conflict copy;
//  - typing during a slow save always lands; a failed save tries again and drops nothing;
//  - a save asked for from a save-state or text listener never deadlocks;
//  - a conflict on one note never stops the others saving;
//  - an open note stays open while anything shows it: the same vault announced again keeps it (it was dropped under
//    the editor, so typing went nowhere and the status said Saved), and an editor still on a moved note's old name
//    saves at the new one;
//  - a disk reload racing a save never puts older words back in the editor.
// The races fail on the 3.0.6 docs.ts; the listener, conflict-isolation and fails-at-once tests guard the fix's own
// new wait loop (a `while` wait spins for ever on a save that finished before it was recorded).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let M, work, docs, textVersion;

// ── The main side: the real guard, writes held until landed by hand (or landed at once in `auto` mode) ──────────────
const disk = new Map();
const conflicts = [];
let writes = [];
let held = [];
let auto = true;
let reads = [];
let holdReads = false;
const guard = (p, t, base) => {
  const cur = disk.get(p);
  if (cur === undefined) return { ok: false, missing: true };
  if (base !== null && textVersion(cur) !== base && cur !== t) {
    const copy = p.replace(/\.md$/, ` (conflict ${conflicts.length + 1}).md`);
    conflicts.push({ path: p, copy, text: t });
    disk.set(copy, t);
    return { ok: false, conflict: copy };
  }
  disk.set(p, t);
  return { ok: true };
};
let throwNow = false;
const write = (p, t, base) => {
  const w = { path: p, text: t, base };
  writes.push(w);
  if (throwNow) {
    // The bridge refusing before anything is sent: a throw, not a rejected promise.
    throwNow = false;
    throw new Error('The window could not reach the disk.');
  }
  if (auto) return Promise.resolve(guard(p, t, base));
  return new Promise((resolve, reject) => {
    w.land = () => resolve(guard(p, t, base));
    w.fail = (e) => reject(e);
    held.push(w);
  });
};
const openNote = (p) => {
  const answer = () => {
    const t = disk.get(p);
    if (t === undefined) throw new Error(`missing: ${p}`);
    return { text: t, version: textVersion(t) };
  };
  if (!holdReads) return Promise.resolve(answer());
  // The read happens now (what was on disk at this moment); its answer arrives when let go.
  const r = answer();
  return new Promise((resolve) => reads.push(() => resolve(r)));
};
const flushMicro = async (n = 20) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms, what) => Promise.race([p, sleep(ms).then(() => assert.fail(`${what} never finished (deadlock)`))]);

before(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'nv-saverace-'));
  globalThis.window = {
    nv: {
      notes: {
        open: openNote,
        read: async (p) => disk.get(p),
        write: (p, t, _by, base) => write(p, t, base),
      },
      files: {
        openText: openNote,
        readText: async (p) => disk.get(p),
        writeText: async (p, t, base) => write(p, t, base),
        trash: async () => {},
      },
      private: { read: async () => '', write: async () => {} },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  globalThis.document = { addEventListener: () => {}, removeEventListener: () => {}, hidden: false };
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const from = (f) => JSON.stringify(path.join(root, f));
  writeFileSync(entry, [`export { docs } from ${from('src/renderer/src/state/docs.ts')};`, `export { textVersion } from ${from('src/shared/project-file.ts')};`].join('\n'));
  // The toast actions and the empty-note cleanup reach the window's actions dynamically; stood in (not under test).
  const actionsStub = path.join(work, 'actions-stub.ts');
  writeFileSync(actionsStub, 'export const openPath = () => {};\nexport const trashPath = async () => false;\n');
  const stubActions = { name: 'stub-actions', resolveId: (id, importer) => { const f = importer?.split(path.sep).join('/'); return id === './actions' && (f?.endsWith('state/docs.ts') || f?.endsWith('state/writeFirst.ts')) ? actionsStub : null; } };
  await build({ input: entry, platform: 'node', external: ['react'], plugins: [stubActions], output: { file: path.join(work, 'm.mjs'), format: 'esm', inlineDynamicImports: true }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules', 'react'), { recursive: true });
  writeFileSync(path.join(work, 'node_modules', 'react', 'package.json'), '{"name":"react","type":"module","main":"index.js"}');
  writeFileSync(path.join(work, 'node_modules', 'react', 'index.js'), 'export const useSyncExternalStore = (_sub, get) => get();');
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
  docs = M.docs;
  textVersion = M.textVersion;
});
after(() => {
  delete globalThis.window;
  delete globalThis.document;
  rmSync(work, { recursive: true, force: true });
});
beforeEach(async () => {
  auto = true;
  holdReads = false;
  for (const w of held) w.land();
  held = [];
  for (const r of reads) r();
  reads = [];
  await docs.reset();
  writes = [];
  conflicts.length = 0;
});

test('many saves asked for during a slow save make exactly one more write, on the right base, never a conflict', async () => {
  disk.set('Race.md', 'one\n');
  await docs.acquire('Race.md');
  auto = false;
  docs.update('Race.md', 'one\ntwo\n', 'editor');
  const first = docs.flush('Race.md');
  await flushMicro();
  assert.equal(writes.length, 1, 'the first save is under way');
  // More typing, then saves asked for from everywhere at once (the typing timer, the retry, the status bar's Save,
  // a background writer, closing).
  docs.update('Race.md', 'one\ntwo\nthree\n', 'editor');
  const waiting = [docs.flush('Race.md'), docs.flush('Race.md'), docs.flush('Race.md'), docs.flush(), docs.flush('Race.md')];
  await flushMicro();
  assert.equal(writes.length, 1, 'nothing else writes while one save is under way');
  held.shift().land();
  await flushMicro(60);
  assert.equal(writes.length, 2, 'exactly one more write for everything asked');
  assert.equal(writes[1].text, 'one\ntwo\nthree\n');
  assert.equal(writes[1].base, textVersion('one\ntwo\n'), 'based on what the first save left on disk');
  held.shift().land();
  await within(Promise.all([first, ...waiting]), 2000, 'the saves');
  assert.equal(writes.length, 2, 'and no third');
  assert.deepEqual(conflicts, [], 'no conflict copy');
  assert.equal(disk.get('Race.md'), 'one\ntwo\nthree\n');
  assert.equal(docs.saveState('Race.md'), 'saved');
  docs.release('Race.md');
});

test('typing during a slow save always lands, without another keystroke', async () => {
  disk.set('Slow.md', '');
  await docs.acquire('Slow.md');
  auto = false;
  docs.update('Slow.md', 'a', 'editor');
  void docs.flush('Slow.md');
  await flushMicro();
  for (const t of ['ab', 'abc', 'abcd']) docs.update('Slow.md', t, 'editor');
  // The typing's own timer comes due while the first save is still out, and the person presses Save now too.
  await sleep(600);
  void docs.flush('Slow.md');
  assert.equal(writes.length, 1, 'the timer waits for the save under way');
  held.shift().land();
  await flushMicro(60);
  assert.equal(writes.length, 2);
  held.shift().land();
  await sleep(450);
  assert.equal(disk.get('Slow.md'), 'abcd', 'every word typed is on disk');
  assert.equal(writes.length, 2);
  assert.deepEqual(conflicts, []);
  docs.release('Slow.md');
});

test('a save asked for from a save-state or text listener never deadlocks', async () => {
  disk.set('Loop.md', 'x');
  await docs.acquire('Loop.md');
  const done = [];
  const offSave = docs.onSaveState(() => {
    if (docs.saveState('Loop.md') === 'saving' && done.length < 3) done.push(docs.flush('Loop.md'));
  });
  const offText = docs.onText((p) => {
    if (p === 'Loop.md') done.push(docs.flush('Loop.md'));
  });
  docs.update('Loop.md', 'xy', 'editor');
  await within(docs.flush('Loop.md'), 2000, 'the flush');
  await within(Promise.all(done), 2000, 'the listeners’ flushes');
  offSave();
  offText();
  assert.equal(disk.get('Loop.md'), 'xy');
  assert.equal(writes.length, 1, 'one write for the one change');
  assert.equal(docs.saveState('Loop.md'), 'saved');
  docs.release('Loop.md');
});

test('a failed save tries again and drops nothing; a retry never runs beside a save', async () => {
  disk.set('Fail.md', 'start');
  await docs.acquire('Fail.md');
  auto = false;
  docs.update('Fail.md', 'start more', 'editor');
  const first = docs.flush('Fail.md');
  await flushMicro();
  docs.update('Fail.md', 'start more words', 'editor');
  const again = [docs.flush('Fail.md'), docs.flush('Fail.md')];
  held.shift().fail(new Error('The disk is busy.'));
  await first;
  await flushMicro(60);
  assert.equal(writes.length, 2, 'one try again for the waiting saves, not one each');
  assert.equal(writes[1].text, 'start more words');
  assert.equal(writes[1].base, textVersion('start'), 'still based on what is on disk');
  held.shift().land();
  await within(Promise.all(again), 2000, 'the saves');
  // The retry timer the failure set never fires a write of its own once the words landed.
  await sleep(2300);
  assert.equal(writes.length, 2);
  assert.equal(disk.get('Fail.md'), 'start more words');
  assert.equal(docs.saveState('Fail.md'), 'saved');
  docs.release('Fail.md');
});

test('a conflict on one note never stops the others saving', async () => {
  disk.set('Mine.md', 'm');
  disk.set('Theirs.md', 't');
  await docs.acquire('Mine.md');
  await docs.acquire('Theirs.md');
  disk.set('Theirs.md', 't changed elsewhere');
  docs.update('Theirs.md', 't typed here', 'editor');
  docs.update('Mine.md', 'm typed', 'editor');
  await docs.flush();
  assert.equal(docs.saveState('Theirs.md'), 'conflict', 'said, never silent');
  assert.equal(conflicts.length, 1);
  assert.equal(disk.get(conflicts[0].copy), 't typed here', 'the words are kept beside it');
  assert.equal(disk.get('Mine.md'), 'm typed');
  docs.update('Mine.md', 'm typed on', 'editor');
  await docs.flush();
  assert.equal(disk.get('Mine.md'), 'm typed on', 'the other note keeps saving');
  docs.release('Mine.md');
  docs.release('Theirs.md');
});

test('an open note stays open while anything shows it, and the same vault announced again keeps it', async () => {
  disk.set('Kept.md', 'k');
  await docs.acquire('Kept.md'); // the editor
  await docs.acquire('Kept.md'); // the page around it
  docs.release('Kept.md'); // the page goes
  await docs.flush();
  await flushMicro(60);
  assert.equal(docs.isOpen('Kept.md'), true, 'the editor still holds it');
  // vault:opened again once indexing finished (the window shown again): the editor stays mounted.
  await docs.reopened();
  assert.equal(docs.isOpen('Kept.md'), true, 'still open under the editor');
  docs.update('Kept.md', 'k typed after', 'editor');
  await docs.flush('Kept.md');
  assert.equal(disk.get('Kept.md'), 'k typed after', 'typing after it lands');
  docs.release('Kept.md');
  await flushMicro(60);
  assert.equal(docs.isOpen('Kept.md'), false, 'let go once nothing shows it');
});

test('an editor still on a moved note’s old name types, saves and lets go at the new one', async () => {
  disk.set('Old.md', 'o');
  await docs.acquire('Old.md');
  disk.set('New.md', disk.get('Old.md'));
  disk.delete('Old.md');
  await docs.renamed('Old.md', 'New.md');
  docs.update('Old.md', 'o typed in the gap', 'editor');
  assert.equal(docs.text('New.md'), 'o typed in the gap');
  await docs.flush('Old.md');
  assert.equal(disk.get('New.md'), 'o typed in the gap');
  assert.equal(disk.has('Old.md'), false, 'nothing recreated at the old name');
  docs.release('Old.md');
  await flushMicro(60);
  assert.equal(docs.isOpen('New.md'), false, 'the old name’s release lets the new one go');
});

test('a disk reload racing a save never puts older words back in the editor', async () => {
  disk.set('Reload.md', 'before');
  await docs.acquire('Reload.md');
  let shown = null;
  const off = docs.subscribe('Reload.md', (t, origin) => {
    if (origin === 'disk') shown = t;
  });
  // Something else wrote the file a moment ago; the window starts reading it (the read is held).
  disk.set('Reload.md', 'from elsewhere');
  holdReads = true;
  const reload = docs.changedOnDisk(['Reload.md']);
  await flushMicro();
  holdReads = false;
  // The other change was a passing one (a sync putting it back); meanwhile the person types and it saves. The read
  // taken before that save is older than the save now, and must not land in the editor.
  disk.set('Reload.md', 'before');
  docs.update('Reload.md', 'before and typed', 'editor');
  await docs.flush('Reload.md');
  assert.equal(disk.get('Reload.md'), 'before and typed');
  reads.shift()();
  await reload;
  assert.equal(shown, null, 'the older read never reached the editor');
  assert.equal(docs.text('Reload.md'), 'before and typed');
  assert.equal(docs.saveState('Reload.md'), 'saved');
  off();
  docs.release('Reload.md');
});

test('a save that fails at once never leaves the note stuck saving, and the next save lands', async () => {
  disk.set('Throw.md', 'q');
  await docs.acquire('Throw.md');
  docs.update('Throw.md', 'q typed', 'editor');
  throwNow = true;
  await within(docs.flush('Throw.md'), 2000, 'the failed flush');
  assert.equal(docs.saveState('Throw.md'), 'error', 'said, and kept here');
  assert.equal(disk.get('Throw.md'), 'q');
  // The next save (Save now, the retry, more typing) is not held behind a save that never ends.
  await within(docs.flush('Throw.md'), 2000, 'the next flush');
  assert.equal(disk.get('Throw.md'), 'q typed');
  assert.equal(docs.saveState('Throw.md'), 'saved');
  docs.release('Throw.md');
});

// 3.1 (10 Dec 2026, review round 4): a save asked for and waited on (closing the window, another vault, a delete, a
// tab let go) ends only once every word typed is on disk or a save failed. Before, typing that arrived while a save
// was out was left to a timer, and the wait ended with it unsaved: another vault cleared it, closing lost it.
test('waiting on a save covers typing that arrived while it was out, before another vault or closing', async () => {
  disk.set('Close.md', 'hello');
  await docs.acquire('Close.md');
  auto = false;
  docs.update('Close.md', 'hello there', 'editor');
  const closing = docs.flush();
  await flushMicro();
  assert.equal(writes.length, 1, 'the first save is out');
  docs.update('Close.md', 'hello there world', 'editor');
  held.shift().land();
  await flushMicro(60);
  assert.equal(writes.length, 2, 'the words typed meanwhile are written straight away, not left to a timer');
  held.shift().land();
  await within(closing, 2000, 'the wait');
  assert.equal(disk.get('Close.md'), 'hello there world', 'on disk before the wait ends');
  assert.equal(docs.saveState('Close.md'), 'saved');
  // And through another vault: everything typed lands before the documents are let go.
  docs.update('Close.md', 'hello there world again', 'editor');
  const resetting = docs.reset();
  await flushMicro();
  docs.update('Close.md', 'hello there world again and more', 'editor');
  held.shift().land();
  await flushMicro(60);
  held.shift()?.land();
  await within(resetting, 2000, 'the reset');
  assert.equal(disk.get('Close.md'), 'hello there world again and more');
  assert.deepEqual(conflicts, []);
});

test('a tab let go while typing was still saving is let go once it lands', async () => {
  disk.set('Let.md', 'a');
  await docs.acquire('Let.md');
  auto = false;
  docs.update('Let.md', 'ab', 'editor');
  docs.release('Let.md');
  await flushMicro();
  assert.equal(writes.length, 1, 'letting go saves');
  // The editor's last keystroke arrives as it unmounts, while that save is out.
  docs.update('Let.md', 'abc', 'editor');
  held.shift().land();
  await flushMicro(60);
  held.shift()?.land();
  await flushMicro(60);
  assert.equal(disk.get('Let.md'), 'abc');
  assert.equal(docs.isOpen('Let.md'), false, 'nothing left open behind the closed tab');
});
