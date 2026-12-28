// What a new note starts from, and a plain line with a day in it (9.0).
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './desk-load.mjs';

const { templateFor } = await load('src/shared/folder-templates.ts');
const { plainOffer } = await load('src/shared/note-task.ts');
const { readView, writeView } = await load('src/shared/views.ts');
const { mergePrefs, DEFAULT_PREFS } = await load('src/shared/prefs.ts');

test('the nearest folder with a template gives it', () => {
  const all = { Clients: 'Templates/Client.md', 'Clients/Harbour': 'Templates/Job.md' };
  assert.equal(templateFor(all, 'Clients/Harbour/2026'), 'Templates/Job.md');
  assert.equal(templateFor(all, 'clients/Bakery'), 'Templates/Client.md');
  assert.equal(templateFor(all, 'Home'), undefined);
  assert.equal(templateFor(all, ''), undefined);
  assert.equal(templateFor(undefined, 'Clients'), undefined);
});

test('a view keeps its template, and a view without one says nothing of it', () => {
  const { def } = readView(JSON.stringify({ version: 1, source: { kind: 'all' }, layout: 'table', columns: [], template: 'Templates/Job.md' }));
  assert.equal(def.template, 'Templates/Job.md');
  assert.match(writeView(def), /"template": "Templates\/Job\.md"/);
  assert.doesNotMatch(writeView(readView('{}').def), /template/);
});

test('the folders’ templates keep only what makes sense', () => {
  const next = mergePrefs(DEFAULT_PREFS, { folderTemplates: { 'Clients/': 'Templates/Client.md', Bad: 4, '': 'x.md' } });
  assert.deepEqual(next.folderTemplates, { Clients: 'Templates/Client.md' });
  assert.deepEqual(mergePrefs(next, { folderTemplates: 'no' }).folderTemplates, { Clients: 'Templates/Client.md' });
});

const day = new Date(2026, 11, 27, 10);
test('a plain line with a day offers to be a task', () => {
  assert.deepEqual(plainOffer('Ring the plumber tomorrow at 3pm', day), { line: '- [ ] Ring the plumber 📅 2026-12-28 15:00', day: 'tomorrow at 3 pm' });
  assert.equal(plainOffer('- Pay the rates by Friday', day).line, '- [ ] Pay the rates 📅 2027-01-01');
  assert.equal(plainOffer('  2. Book the van 13 jan', day).line, '  2. [ ] Book the van 📅 2027-01-13');
  assert.equal(plainOffer('Send the invoice friday 9am to Priya', day).line, '- [ ] Send the invoice to Priya 📅 2027-01-01 09:00');
});
test('writing is left as writing', () => {
  for (const line of ['We met on Friday', 'Friday', '# Plan for Friday', 'The market is on Friday.', 'Pick up flour on 3 Dec', '> Ring them tomorrow', '| Ring | tomorrow', '- [ ] Ring them tomorrow', 'due:: tomorrow', 'The new oven comes on Tuesday and Sam will be there tomorrow', '']) assert.equal(plainOffer(line, day), null, line);
});
