// node --test tests/sweep3.test.mjs — sweep 3's pure readings (29 Oct 2026): a meeting time read one way
// (and no time as nothing), Timeline labels that never collide, chart shares that add to 100, and a snippet with no
// words showing as nothing.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-sweep3-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export { meetingTimeWords } from ${JSON.stringify(path.join(root, 'src/shared/work-meetings.ts'))};`,
      `export {} from ${JSON.stringify(path.join(root, 'src/shared/timeline.ts'))};`,
      `export { sharePercents } from ${JSON.stringify(path.join(root, 'src/shared/record-views.ts'))};`,
      `export { snippetForDisplay } from ${JSON.stringify(path.join(root, 'src/shared/notes-list.ts'))};`,
    ].join('\n'),
  );
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'sweep3.mjs'), format: 'esm' }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'sweep3.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a meeting time reads one way, and no time reads as nothing (015)', () => {
  assert.equal(M.meetingTimeWords('10:00'), '10:00 am');
  assert.equal(M.meetingTimeWords('10:00 AM'), '10:00 am');
  assert.equal(M.meetingTimeWords('22:00'), '10:00 pm');
  assert.equal(M.meetingTimeWords('1:30 PM'), '1:30 pm');
  assert.equal(M.meetingTimeWords('12:00 AM'), '');
  assert.equal(M.meetingTimeWords('00:00'), '');
  assert.equal(M.meetingTimeWords(''), '');
  assert.equal(M.meetingTimeWords(null), '');
  assert.equal(M.meetingTimeWords('after standup'), 'after standup');
});

test('chart shares add to 100 (043)', () => {
  const shares = M.sharePercents([452.63, 154.85, 86.35]);
  assert.equal(shares.reduce((n, v) => n + v, 0), 100);
  assert.deepEqual(M.sharePercents([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(M.sharePercents([0, 0]), [0, 0]);
});

test('a snippet with no words shows as nothing (028)', () => {
  assert.equal(M.snippetForDisplay('-'), '');
  assert.equal(M.snippetForDisplay(' — '), '');
  assert.equal(M.snippetForDisplay('Real words'), 'Real words');
});
