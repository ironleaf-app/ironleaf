// node --test tests/t11-standing-break.test.mjs — break tonight's one project standing (t11, 8 Nov 2026).
// The brief: status words in any case or spelling, front matter as a list/number/empty/missing, a due day in
// every written form, and counts agreeing between Projects, the Graph, Today and area cards. Each check below
// failed on the merged code: "Shipped" read open while a shipped key date read finished, Today and the cards
// weighed liveness with their own word lists instead of the one rule, and the Graph read due days with its own
// weaker reader (no "tomorrow", no month-first, no slashes, year-less dates pinned to this year).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-t11-standing-'));
let S, TC, F;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const one = async (inFile, outFile) => {
    await build({ input: path.join(root, inFile), platform: 'node', output: { file: path.join(work, outFile), format: 'esm' }, logLevel: 'silent' });
    return import(pathToFileURL(path.join(work, outFile)).href);
  };
  S = await one('src/shared/project-standing.ts', 's.mjs');
  TC = await one('src/shared/today-count.ts', 'tc.mjs');
  F = await one('src/shared/finished.ts', 'f.mjs');
});
after(() => rmSync(work, { recursive: true, force: true }));

// Front matter as the person (or another app) left it: a list holding done, a number, empty or missing.
test('odd front matter never reads open when it says over', () => {
  assert.equal(F.isFinished(['done']), true, 'a one-word list reading done is finished');
  assert.equal(TC.isLive(['done']), false, 'and not live');
  assert.equal(TC.isLive(1), true, 'a number is not a status, so it stays open');
  assert.equal(TC.isLive(''), true, 'empty stays open');
  assert.equal(TC.isLive(undefined), true, 'missing stays open');
});
