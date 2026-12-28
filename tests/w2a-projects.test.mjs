// node --test tests/w2a-projects.test.mjs — the Vault redesign's projects (8.7 wave 2a): one view switch over the
// same projects (rows, cards, a board grouped by health or status, every project's dates on one gantt with the
// Timeline's own clash reading), and one project page with seven tabs (Overview, Tasks, Notes, Files, People,
// Decisions, Timeline) and facts that edit in place. Fails without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-w2a-'));
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/projects-87.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'w2a.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'w2a.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('the one Status reads finished first, else the health', () => {
  assert.equal(P.propStatus({ status: 'done', health: 'on track' }), 'finished');
  assert.equal(P.propStatus({ status: 'Archived', health: 'at risk' }), 'finished');
  assert.equal(P.propStatus({ status: 'active', health: 'at risk' }), 'at-risk');
  assert.equal(P.propStatus({ status: 'active', health: 'Off track' }), 'off-track');
  assert.equal(P.propStatus({ status: 'active', health: 'On track' }), 'on-track');
  assert.equal(P.propStatus({ status: 'active' }), 'active');
  assert.equal(P.propStatus({ status: 'active', health: 'Overdue' }), 'off-track');
  assert.equal(P.propStatus({ status: 'active', health: 'Offer extended' }), 'active', '"offer" is not "off track"');
  assert.equal(P.propStatus({ status: 'active', health: 'Delivered' }), 'active', '"delivered" is not "red"');
  assert.equal(P.PROP_STATUS_WORDS['at-risk'], 'At risk');
  // Shelved reads as shelved (b6 break job: on hold read as Active while its tasks counted nowhere).
  assert.equal(P.propStatus({ status: 'on hold' }), 'on-hold');
  assert.equal(P.propStatus({ status: 'idea' }), 'idea');
  assert.equal(P.propStatus({ status: 'on hold', health: 'at risk' }), 'on-hold', 'a paused health is history, like a finished one (one standing, 8 Nov 2026)');
  assert.equal(P.PROP_STATUS_WORDS['on-hold'], 'On hold');
  assert.equal(P.PROP_STATUS_WORDS['idea'], 'Idea');
});

test('choosing a Status writes the status or the health, never both wrong', () => {
  assert.deepEqual(P.propStatusEdits('finished', { status: 'active', health: 'on track' }), [{ field: 'status', value: 'done' }]);
  assert.deepEqual(P.propStatusEdits('at-risk', { status: 'done', health: 'on track' }), [
    { field: 'status', value: 'active' },
    { field: 'health', value: 'at risk' },
  ]);
  assert.deepEqual(P.propStatusEdits('active', { status: 'active', health: 'at risk' }), [{ field: 'health', value: null }]);
  assert.deepEqual(P.propStatusEdits('on-track', { status: 'active' }), [{ field: 'health', value: 'on track' }]);
  assert.deepEqual(P.propStatusEdits('on-hold', { status: 'active', health: 'on track' }), [{ field: 'status', value: 'on hold' }], 'pausing moves the status, the health stays as history');
  assert.deepEqual(P.propStatusEdits('idea', { status: 'active' }), [{ field: 'status', value: 'idea' }]);
  assert.deepEqual(P.propStatusEdits('active', { status: 'on hold', health: 'at risk' }), [
    { field: 'status', value: 'active' },
    { field: 'health', value: null },
  ], 'resuming clears the shelf and the health');
  assert.deepEqual(P.propStatusEdits('at-risk', { status: 'on hold' }), [
    { field: 'status', value: 'active' },
    { field: 'health', value: 'at risk' },
  ], 'a track word from the shelf resumes with that health');
});

test('the projects board groups by health with Done for the finished', () => {
  assert.deepEqual(P.projectBoardDrop('done', { status: 'active' }), [{ field: 'status', value: 'done' }]);
  assert.deepEqual(P.projectBoardDrop('at-risk', { status: 'done' }), [
    { field: 'status', value: 'active' },
    { field: 'health', value: 'at risk' },
  ]);
});
