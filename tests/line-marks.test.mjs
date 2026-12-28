// Bold, slanted, struck out and highlighted put on and taken off any words of a line (src/shared/line-marks.ts).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-line-marks-'));
let M;
let md;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'm.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/line-marks.ts'))};\nexport { styleLine, marksInLine } from ${JSON.stringify(path.join(root, 'src/shared/text-style.ts'))};\nexport { default as mdit } from 'markdown-it';\n`);
  await build({ input: entry, platform: 'node', resolve: { modules: [path.join(root, 'node_modules')] }, output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
  md = M.mdit({ html: true });
});
after(() => rmSync(work, { recursive: true, force: true }));

const at = (marked) => [marked.replace(/[«»]/g, ''), marked.indexOf('«'), marked.indexOf('»') - 1];
const set = (marked, kind, value) => M.markLine(...at(marked), kind, value).text;
const RED = '<span style="color:#b3261e">';

test('on, and off again', () => {
  assert.equal(set('one «two» three', 'bold', 'on'), 'one **two** three');
  assert.equal(set('one **«two»** three', 'bold', undefined), 'one two three');
  assert.equal(set('one __«two»__ three', 'bold', undefined), 'one two three');
  assert.equal(set('«one two»', 'highlight', 'yellow'), '==one two==');
  assert.equal(set('==«one two»==', 'highlight', 'green'), '<mark class="nv-green">one two</mark>');
});

test('off one word in the middle leaves the rest', () => {
  assert.equal(set('**one «two» three**', 'bold', undefined), '**one** two **three**');
  assert.equal(set('**one «two»**', 'bold', undefined), '**one** two');
  assert.equal(set('**one** «two»', 'bold', 'on'), '**one two**');
});

test('never beside a space, never across another mark', () => {
  assert.equal(set('one« two »three', 'bold', 'on'), 'one **two** three');
  assert.equal(set('*one «two* three»', 'bold', 'on'), '*one **two*** **three**');
  assert.equal(set('one «[two](https://a.example)» three', 'bold', 'on'), 'one **[two](https://a.example)** three');
  assert.equal(set(`one ${RED}«two</span> three»`, 'bold', 'on'), `one ${RED}**two**</span> **three**`);
  assert.equal(set('- [ ] «»', 'bold', 'on'), '- [ ] ');
  assert.equal(set('«- [ ] ring them»', 'bold', 'on'), '- [ ] **ring them**');
  assert.equal(set('so«[two](https://a.example) x»', 'bold', 'on'), 'so[**two**](https://a.example) **x**');
  assert.equal(set('see `a **b` «two»', 'bold', 'on'), 'see `a **b` **two**');
});

test('bold and slanted together', () => {
  assert.equal(set('**«two»**', 'italic', 'on'), '***two***');
  assert.equal(set('***«two»***', 'bold', undefined), '*two*');
  assert.equal(set('***«two»***', 'italic', undefined), '**two**');
  assert.deepEqual(M.marksInLine('***both** one*').pairs.map((p) => p.open), [[1, 3], [0, 1]]);
});

test('what the words have', () => {
  const over = (marked, kind) => M.markOver(...at(marked), kind);
  assert.equal(over('**«one» two**', 'bold'), 'on');
  assert.equal(over('**«one** two»', 'bold'), undefined);
  assert.equal(over(`«**one** ${RED}**two**</span>»`, 'bold'), 'on');
  assert.equal(over('**one«»**', 'bold'), 'on');
  assert.equal(over('**one**«»', 'bold'), undefined);
  assert.equal(over('<mark class="nv-pink">«one»</mark>', 'highlight'), 'pink');
});

test('whatever is chosen, the line still reads, and nothing shows as stars', () => {
  const lines = ['one **two three** four *five* six', `a ${RED}red **bold** word</span> and **more ${RED}red</span>** here`, '- [ ] ring **Sam** about *the* [quote](https://a.example/x)', 'one, "two" (three) **four!** five'];
  const words = (t) => md.render(t).replace(/<[^>]+>/g, '');
  let n = 0;
  for (const line of lines)
    for (let a = 0; a < line.length; a++)
      for (let b = a + 1; b <= line.length; b += 3) {
        // Only places a caret can stand: not inside a mark or a tag.
        const { pairs, whole } = M.marksInLine(line);
        const bad = (i) => pairs.some((p) => (i > p.open[0] && i < p.open[1]) || (i > p.shut[0] && i < p.shut[1])) || whole.some((w) => i > w[0] && i < w[1]);
        // Part of a word takes a mark beside a letter; Markdown allows that only between letters.
        const edge = (i) => /\w/.test(line[i - 1] ?? ' ') !== /\w/.test(line[i] ?? ' ');
        if (bad(a) || bad(b) || !edge(a) || !edge(b)) continue;
        for (const [kind, v] of [['bold', 'on'], ['bold', undefined], ['italic', 'on'], ['italic', undefined], ['strike', 'on']]) {
          const r = M.markLine(line, a, b, kind, v);
          assert.equal(words(r.text), words(line), `${line.slice(0, a)}«${line.slice(a, b)}»${line.slice(b)} ${kind} ${v} → ${r.text}`);
          n++;
        }
      }
  assert.ok(n > 400, String(n));
});
