// Finding a tool by saying it plainly (src/shared/plain-words.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { build } = await import(pathToFileURL(path.resolve('node_modules/rolldown/dist/index.mjs')).href);
const out = await build({ input: 'src/shared/plain-words.ts', write: false, output: { format: 'esm' } });
const { findPlain, slips, allowed } = await import('data:text/javascript;base64,' + Buffer.from(out.output[0].code).toString('base64'));
const src = readFileSync('src/renderer/src/state/commands.ts', 'utf8');
const things = [...src.matchAll(/id: '([a-z0-9-]+)',(?: outward: true,)? name: (?:'([^']+)'|"([^"]+)")(?:, keywords: '([^']*)')?/g)].map((m) => ({ id: m[1], name: m[2] ?? m[3], keywords: m[4] }));
const first = (q, n = 3) => findPlain(q, things, n).map((t) => t.id);

test('everyday words find the button', () => {
  assert.ok(things.length > 100);
  for (const [q, id] of [
    ['make text bigger', 'bigger-words'], ['increase font size', 'bigger-words'], ['make the words smaller', 'smaller-words'], ['centre', 'align-center'], ['center this text', 'align-center'],
    ['cross out', 'strike'], ['underline', 'underline'], ['remove formatting', 'clear-looks'], ['format painter', 'copy-look'], ['bold', 'bold'], ['table', 'table'], ['checkbox', 'task'],
    ['bullet points', 'bullets'], ['link', 'link'], ['hide the toolbar', 'toolbar'], ['dark mode', 'theme'], ['align right', 'align-right'], ['highlight', 'highlight'],
  ]) assert.ok(first(q).includes(id), `${q} → ${first(q)}`);
});
test('a slip of the finger still finds it', () => {
  for (const [q, id] of [['undreline', 'underline'], ['highlite', 'highlight'], ['tabel', 'table'], ['strikethru', 'strike'], ['formating clear', 'clear-looks']]) assert.ok(first(q).includes(id), `${q} → ${first(q)}`);
});
test('nonsense finds nothing', () => assert.deepEqual(first('zzqx wvut'), []));
test('slips are counted', () => {
  assert.equal(slips('winter', 'wintr', 2), 1);
  assert.equal(slips('form', 'from', 2), 1);
  assert.equal(slips('cat', 'horse', 1), 2);
  assert.equal(allowed(3), 0);
});
