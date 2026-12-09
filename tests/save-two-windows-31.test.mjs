// node --test tests/save-two-windows-31.test.mjs — one note typed into in two windows, one straight after the other
// (3.1 QA, 10 Dec 2026). The main window and a pop-out each keep their own copy of the note. Words typed in one and
// then, within half a second, in the other were saved on an old base: the second came back as a conflict copy beside
// the note and the two windows showed different words. Changes in different places now both land; only a real clash
// (the same spot changed on both sides) makes the copy, as before.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let work, docs, textVersion, mergeEdits;
const disk = new Map();
const copies = [];
const writes = [];
// Run while a write is in flight (after it is recorded, before it lands): typing that arrives mid-save.
let duringWrite = null;
// The main side's guard as src/main/vault.ts has it, honouring a save that asks to be turned back on a clash.
const guard = (p, t, base, reject) => {
  const cur = disk.get(p);
  if (cur === undefined) return { ok: false, missing: true };
  if (base !== null && textVersion(cur) !== base && cur !== t) {
    if (reject) return { ok: false };
    const copy = p.replace(/\.md$/, ` (conflict ${copies.length + 1}).md`);
    copies.push(copy);
    disk.set(copy, t);
    return { ok: false, conflict: copy };
  }
  disk.set(p, t);
  return { ok: true };
};

before(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'nv-two-windows-'));
  const open = async (p) => ({ text: disk.get(p), version: textVersion(disk.get(p)) });
  globalThis.window = {
    nv: {
      notes: { open, read: async (p) => disk.get(p), write: async (p, t, by, base, opts) => {
        writes.push({ p, t, by, base, opts });
        const hook = duringWrite?.(writes.length);
        if (hook) await hook;
        return guard(p, t, base ?? null, opts?.onConflict === 'reject');
      } },
      files: { openText: open, readText: async (p) => disk.get(p), writeText: async (p, t, base) => guard(p, t, base ?? null, false), trash: async () => {} },
      private: { read: async () => '', write: async () => {} },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  globalThis.document = { addEventListener: () => {}, removeEventListener: () => {}, hidden: false };
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const from = (f) => JSON.stringify(path.join(root, f));
  writeFileSync(entry, [`export { docs } from ${from('src/renderer/src/state/docs.ts')};`, `export { textVersion } from ${from('src/shared/project-file.ts')};`, `export { mergeEdits } from ${from('src/shared/merge-text.ts')};`].join('\n'));
  const actionsStub = path.join(work, 'actions-stub.ts');
  writeFileSync(actionsStub, 'export const openPath = () => {};\nexport const trashPath = async () => false;\n');
  const stubActions = { name: 'stub-actions', resolveId: (id, importer) => { const f = importer?.split(path.sep).join('/'); return id === './actions' && (f?.endsWith('state/docs.ts') || f?.endsWith('state/writeFirst.ts')) ? actionsStub : null; } };
  await build({ input: entry, platform: 'node', external: ['react'], plugins: [stubActions], output: { file: path.join(work, 'm.mjs'), format: 'esm', inlineDynamicImports: true }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules', 'react'), { recursive: true });
  writeFileSync(path.join(work, 'node_modules', 'react', 'package.json'), '{"name":"react","type":"module","main":"index.js"}');
  writeFileSync(path.join(work, 'node_modules', 'react', 'index.js'), 'export const useSyncExternalStore = (_sub, get) => get();');
  const M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
  ({ docs, textVersion, mergeEdits } = M);
});
after(() => {
  delete globalThis.window;
  delete globalThis.document;
  rmSync(work, { recursive: true, force: true });
});
beforeEach(async () => {
  await docs.reset();
  copies.length = 0;
  writes.length = 0;
  duringWrite = null;
});

test('two changes in different places both land', () => {
  assert.equal(mergeEdits('a b c', 'a X b c', 'a b c Y'), 'a X b c Y');
  assert.equal(mergeEdits('a b c', 'a b c Y', 'a X b c'), 'a X b c Y');
  assert.equal(mergeEdits('one\ntwo\nthree\n', 'ONE\ntwo\nthree\n', 'one\ntwo\nthree\nfour\n'), 'ONE\ntwo\nthree\nfour\n');
  // The case seen in the app: the other window typed before " M5", this one after it.
  assert.equal(mergeEdits('M4 M5', 'M4 M5 N0', 'M4 P5 M5'), 'M4 P5 M5 N0');
});

test('one side unchanged, or both the same, needs no merging', () => {
  assert.equal(mergeEdits('a', 'a', 'b'), 'b');
  assert.equal(mergeEdits('a', 'b', 'a'), 'b');
  assert.equal(mergeEdits('a', 'b', 'b'), 'b');
});

test('words added at the same spot on both sides are both kept, the ones on disk first', () => {
  assert.equal(mergeEdits('a b', 'a b X', 'a b Y'), 'a b Y X');
  assert.equal(mergeEdits('Bm3', 'Bm3 Bp0 Bp1', 'Bm3 Bm4'), 'Bm3 Bm4 Bp0 Bp1');
});

test('the same words changed on both sides is a clash, never a guess', () => {
  assert.equal(mergeEdits('a b c', 'a Q c', 'a R c'), null);
  assert.equal(mergeEdits('abc', 'a', 'abcd'), null, 'a deletion running up to where the other side typed');
});

test('a save on words changed in another window since lands both changes, with no conflict copy', async () => {
  disk.set('Two.md', '# Two\n\nM4 M5\n');
  await docs.acquire('Two.md');
  const seen = [];
  docs.subscribe('Two.md', (t, origin) => seen.push({ t, origin }));
  // The pop-out saved its words before this window's change reached it.
  disk.set('Two.md', '# Two\n\nM4 P5 M5\n');
  docs.update('Two.md', '# Two\n\nM4 M5 N0\n', 'editor');
  await docs.flush('Two.md');
  assert.equal(disk.get('Two.md'), '# Two\n\nM4 P5 M5 N0\n');
  assert.deepEqual(copies, [], 'no conflict copy');
  assert.equal(docs.text('Two.md'), '# Two\n\nM4 P5 M5 N0\n', 'this window shows both changes');
  assert.equal(docs.saveState('Two.md'), 'saved');
  assert.ok(seen.some((s) => s.origin === 'merge' && s.t === '# Two\n\nM4 P5 M5 N0\n'), 'the editor is told');
  // The next save is based on the merged words: no clash.
  docs.update('Two.md', '# Two\n\nM4 P5 M5 N0 N1\n', 'editor');
  await docs.flush('Two.md');
  assert.equal(disk.get('Two.md'), '# Two\n\nM4 P5 M5 N0 N1\n');
  assert.deepEqual(copies, []);
});

test('a real clash still keeps both: the conflict copy, as before', async () => {
  disk.set('Clash.md', 'the end');
  await docs.acquire('Clash.md');
  disk.set('Clash.md', 'the finish');
  docs.update('Clash.md', 'the close', 'editor');
  await docs.flush('Clash.md');
  assert.equal(disk.get('Clash.md'), 'the finish', 'the other window keeps its words on the note');
  assert.equal(copies.length, 1);
  assert.equal(disk.get(copies[0]), 'the close', 'these words are in the copy');
  assert.equal(docs.saveState('Clash.md'), 'conflict');
});

test('the window saves what it holds when it loses focus, and the main side honours a turned-back save', () => {
  const app = readFileSync(path.join(root, 'src/renderer/src/App.tsx'), 'utf8');
  assert.match(app, /addEventListener\('blur', onLeave\)/);
  const main = readFileSync(path.join(root, 'src/main/app.ts'), 'utf8');
  assert.match(main, /onConflict === 'reject'/);
  assert.match(main, /writeChecked\(rel, content, typeof base === 'string' \? base : null, reject \? 'reject' : 'keep'\)/);
});

// ── Round 5 (10 Dec 2026) ───────────────────────────────────────────────────────────────────────────────────────────

test('words typed at the same spot on both sides never double or fuse', () => {
  // One side's words already hold the other's: putting both in would say "hello" twice.
  assert.equal(mergeEdits('Notes\n', 'Notes\nhello world', 'Notes\nhello'), null);
  assert.equal(mergeEdits('Notes\n', 'Notes\nhello', 'Notes\nhello world'), null);
  // Two words with nothing between them would run together into one ("foobar").
  assert.equal(mergeEdits('Notes\n', 'Notes\nbar', 'Notes\nfoo'), null);
  // Whole lines, or words with a space between, still both land.
  assert.equal(mergeEdits('a\n', 'a\nX\n', 'a\nY\n'), 'a\nY\nX\n');
  assert.equal(mergeEdits('a b', 'a b X', 'a b Y'), 'a b Y X');
});

test('typing while the merged save is being written is kept', async () => {
  disk.set('Mid.md', 'Hello\n');
  await docs.acquire('Mid.md');
  disk.set('Mid.md', 'Hello\nFrom W1\n');
  docs.update('Mid.md', 'Hello world\n', 'editor');
  // The second write is the merged one: type "!" while it is on its way to disk.
  duringWrite = (n) => {
    if (n === 2) docs.update('Mid.md', 'Hello world!\n', 'editor');
  };
  await docs.flush('Mid.md');
  duringWrite = null;
  assert.equal(docs.text('Mid.md'), 'Hello world!\nFrom W1\n', 'the "!" is still in the editor, with both changes');
  await docs.flush('Mid.md');
  assert.equal(disk.get('Mid.md'), 'Hello world!\nFrom W1\n');
  assert.deepEqual(copies, []);
});

test('typing mid-merge that clashes with the other window still keeps every word (a conflict copy)', async () => {
  disk.set('MidClash.md', 'one two three\n');
  await docs.acquire('MidClash.md');
  disk.set('MidClash.md', 'one TWO three\n');
  docs.update('MidClash.md', 'one two three four\n', 'editor');
  duringWrite = (n) => {
    if (n === 2) docs.update('MidClash.md', 'one deux three four\n', 'editor');
  };
  await docs.flush('MidClash.md');
  duringWrite = null;
  await docs.flush('MidClash.md');
  assert.equal(docs.text('MidClash.md'), 'one deux three four\n', 'the typing stays in the editor');
  const all = [...disk.values()].join('|');
  assert.ok(all.includes('one TWO three four\n'), 'the merged words are on the note');
  assert.ok(all.includes('one deux three four\n'), 'the clashing typing is kept in a copy');
});

test('the merge retry keeps who the save is credited to, and an import stays an import', async () => {
  disk.set('Imp.md', 'top\n\nbottom\n');
  await docs.acquire('Imp.md');
  disk.set('Imp.md', 'TOP\n\nbottom\n');
  const r = docs.writeThrough('Imp.md', 'top\n\nbottom\nmore\n', 'import');
  await r;
  assert.equal(disk.get('Imp.md'), 'TOP\n\nbottom\nmore\n');
  assert.equal(writes.length, 2);
  assert.equal(writes[1].opts?.imported, true, 'the merged write is still an import (syncs nothing back)');
  disk.set('Imp.md', 'TOP\n\nbottom\nmore\nX\n');
  docs.credit('Imp.md', 'assistant');
  docs.update('Imp.md', 'TOP!\n\nbottom\nmore\n', 'editor');
  writes.length = 0;
  await docs.flush('Imp.md');
  assert.equal(disk.get('Imp.md'), 'TOP!\n\nbottom\nmore\nX\n');
  assert.equal(writes.length, 2);
  assert.equal(writes[1].by, 'assistant', 'the merged write keeps its credit');
});
