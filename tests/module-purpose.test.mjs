// node --test tests/module-purpose.test.mjs — modules with a purpose (8.0 SPEC section D): what needs the person
// comes first in a stable order, and Finance's spent words never contradict the figure beside them.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-purpose-'));
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as P from ${JSON.stringify(path.join(root, 'src/shared/module-purpose.ts'))};`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'purpose.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ P } = await import(pathToFileURL(path.join(work, 'purpose.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

test('what needs the person first: overdue, then today, then soon, then the rest, done left out', () => {
  const items = [
    { title: 'Later bill', due: '2026-11-20' },
    { title: 'No day', due: null },
    { title: 'Done one', due: '2026-10-01', done: true },
    { title: 'Due today', due: '2026-10-29' },
    { title: 'Most overdue', due: '2026-10-10' },
    { title: 'A bit overdue', due: '2026-10-28' },
    { title: 'Due soon', due: '2026-11-02' },
  ];
  assert.deepEqual(P.attentionOrder(items, '2026-10-29').map((i) => i.title), ['Most overdue', 'A bit overdue', 'Due today', 'Due soon', 'Later bill', 'No day']);
  // The input is not rearranged.
  assert.equal(items[0].title, 'Later bill');
});
