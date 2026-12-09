// node --test tests/find-tasks.test.mjs — tasks found in any note or pasted text (3.1, 9 Dec 2026;
// src/shared/find-tasks.ts): the meetings' action reading first, then a plain-words pass ("need to", "remember to",
// "TODO:", "by Friday"); tick boxes are never offered again; each found job becomes one tick-box line. Made-up text;
// a fixed today (Wednesday 9 December 2026).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-find-tasks-'));
let F;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/find-tasks.ts'))};\n`);
  await build({ input: entry, platform: 'node', external: ['yaml'], output: { file: path.join(work, 'f.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'));
  F = await import(pathToFileURL(path.join(work, 'f.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = new Date(2026, 11, 9, 10);

test('plain words that read as jobs are found, tick boxes are not', () => {
  const text = [
    '---',
    'type: note',
    '---',
    '# Kitchen ideas',
    'The bench is too low. We need to ring the joiner by Friday.',
    '- [ ] Order the tiles',
    'TODO: measure the window',
    'Remember to send Priya the drawings.',
    'Lovely light in the morning.',
    '```',
    'need to ignore code',
    '```',
  ].join('\n');
  const found = F.findJobs(text, { date: TODAY });
  assert.deepEqual(found.map((j) => j.what), ['Ring the joiner', 'Measure the window', 'Send Priya the drawings']);
  assert.equal(found[0].due, '2026-12-11');
  assert.equal(found[0].line, 4);
  assert.ok(!found.some((j) => /tiles|code/i.test(j.what)));
});

test('an Actions heading is read the meetings way', () => {
  const text = '## Actions\n- Sam to send the quote by Friday\n- Book the crane\n';
  const found = F.findJobs(text, { date: TODAY, people: ['Sam Okafor'] });
  assert.ok(found.length >= 2);
  assert.ok(found.some((j) => /send the quote/i.test(j.what)));
  assert.ok(found.some((j) => /Book the crane/.test(j.what)));
});

test('each job once, and its line', () => {
  const found = F.findJobs('I need to call the bank.\nNeed to call the bank.', { date: TODAY });
  assert.equal(found.length, 1);
  assert.equal(F.jobLine({ what: 'Call the bank', who: 'Sam Okafor', due: '2026-12-11' }), '- [ ] Call the bank — Sam Okafor 📅 2026-12-11');
  assert.equal(F.jobLine({ what: 'Call the bank' }), '- [ ] Call the bank');
});
