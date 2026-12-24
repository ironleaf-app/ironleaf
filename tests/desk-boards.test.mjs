// node --test tests/desk-boards.test.mjs — what the stickies page works out for itself: a sticky’s lines and ticks, and
// the order the slips lie in, and the name a popped-out one goes by.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'desk-boards-'));
let W;
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const file = path.join(work, 'words.mjs');
  await build({ input: path.join(root, 'src/renderer/src/desk/sheets/stickies/words.ts'), platform: 'node', output: { file, format: 'esm' }, logLevel: 'silent' });
  W = await import(pathToFileURL(file).href);
  const pop = path.join(work, 'popout.mjs');
  await build({ input: path.join(root, 'src/shared/popout.ts'), platform: 'node', output: { file: pop, format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(pop).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const list = 'Pack list\n- [ ] Passport\n- [x] Charger\nCall the hotel';

test('a sticky reads line by line, and a tick changes only its own line', () => {
  assert.deepEqual(W.linesOf(list).map((l) => [l.kind, l.text, l.checked]), [['text', 'Pack list', undefined], ['task', 'Passport', false], ['task', 'Charger', true], ['text', 'Call the hotel', undefined]]);
  const ticked = W.tickLine(list, 1);
  assert.equal(ticked, 'Pack list\n- [x] Passport\n- [x] Charger\nCall the hotel');
  assert.equal(W.tickLine(ticked, 1), list);
  assert.equal(W.tickLine(list, 0), list, 'a plain line has nothing to tick');
});

test('Enter after a tick starts the next one; after an empty tick it ends the list', () => {
  assert.deepEqual(W.nextLine('- [x] Milk', 10), { text: '- [x] Milk\n- [ ] ', at: 17 });
  assert.deepEqual(W.nextLine('- [x] Milk\n- [ ] ', 17), { text: '- [x] Milk\n', at: 11 });
  assert.equal(W.nextLine('Milk', 4), null);
});

test('a slip goes where it is put, and the ones never moved come newest first', () => {
  const at = (path, updated = 0) => ({ path, updated });
  assert.deepEqual(W.moved([at('a'), at('b'), at('c')], 'c', 'a').map((x) => x.path), ['c', 'a', 'b']);
  assert.deepEqual(W.moved([at('a'), at('b'), at('c')], 'a', 'c').map((x) => x.path), ['b', 'c', 'a']);
  assert.deepEqual(W.moved([at('a'), at('b')], 'a', 'gone').map((x) => x.path), ['a', 'b']);
  const kept = {};
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = v) };
  assert.deepEqual(W.inOrder([at('old', 1), at('new', 9)]).map((x) => x.path), ['new', 'old']);
  W.keepOrder([at('old'), at('new')]);
  assert.deepEqual(W.inOrder([at('fresh', 20), at('new', 9), at('old', 1)]).map((x) => x.path), ['old', 'new', 'fresh']);
});

test('a sticky pops out whatever its file is called, and only a sticky does', () => {
  for (const id of ['call-sam', 'drain slope', 'Café order', '2 keys']) {
    assert.equal(P.cleanStickyId(id), id);
    assert.equal(P.readPopoutQuery(`?popout=${encodeURIComponent(P.popoutQuery({ kind: 'sticky', id, alwaysOnTop: true }))}`)?.id, id);
  }
  for (const no of ['../plan', 'Work/plan', '/etc', 'a;color=leaf', 'x?y', '', '.hidden']) assert.equal(P.cleanStickyId(no), null, no);
});
