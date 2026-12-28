// What a starting point comes to: the notes made from a template, and what a whole set holds before it is made.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { load } from './desk-load.mjs';

let T, S;
before(async () => {
  T = await load('src/shared/template-makes.ts');
  S = await load('src/shared/starter-templates.ts');
});

test('a note counts for the template it names, by its path or its name, whatever the capitals', () => {
  const templates = ['Templates/Notes/Meeting notes.md', 'Templates/Notes/Site visit.md', 'Templates/Docs/Runbook.md'];
  const note = (path, made_from, mtime) => ({ path, mtime, props: { made_from } });
  const made = T.madeFromEach(
    [note('A.md', '[[Templates/Notes/Meeting notes]]', 1), note('B.md', '[[meeting Notes|as said]]', 3), note('C.md', 'Site visit', 2), note('D.md', '[[Gone]]', 9), { path: 'E.md', mtime: 5 }],
    templates,
  );
  assert.deepEqual(made.get(templates[0]).map((n) => n.path), ['B.md', 'A.md'], 'the last changed first');
  assert.deepEqual(made.get(templates[1]).map((n) => n.path), ['C.md']);
  assert.deepEqual(made.get(templates[2]), [], 'one nothing was made from is still there');
});

test('a template was last used on the day of its newest note, or when this computer last used it', () => {
  assert.equal(T.lastUsed([]), 0, 'never');
  assert.equal(T.lastUsed([], 7), 7);
  assert.equal(T.lastUsed([{ path: 'A.md', born: 3, mtime: 9 }, { path: 'B.md', born: 5, mtime: 6 }], 4), 5, 'the day it was made, not changed');
  assert.equal(T.lastUsed([{ path: 'A.md', born: 8, mtime: 2 }]), 2, 'a file copied here later');
  assert.equal(T.lastUsed([{ path: 'A.md', mtime: 6 }]), 6);
});

test('what a page says of itself reads as a person would say it', () => {
  assert.deepEqual(T.factLines(['project: "[[Wholesale prices for 2027]]"', 'people: ["[[People/Mia Tran|Mia]]", "[[Sam Okafor]]"]', 'tags: [meeting]', 'date: 2026-12-10', 'status:', '  - inside']), [
    ['project', 'Wholesale prices for 2027'],
    ['people', 'Mia, Sam Okafor'],
    ['tags', 'meeting'],
    ['date', '2026-12-10'],
  ]);
});

test('a set says every note and view it makes, once', () => {
  for (const set of S.STARTER_TEMPLATES) {
    const files = S.starterFiles(set.id, set.folder, '2026-12-10');
    const holds = T.setHolds(set, '2026-12-10');
    assert.equal(holds.notes + holds.views.length, files.length, set.name);
    assert.equal(holds.folders.reduce((n, f) => n + f.notes.length, 0), holds.notes, `${set.name}: every note is under its folder`);
    assert.ok('text' in holds.first ? holds.first.text.length : holds.first.rows.length, `${set.name}: its first page has something on it`);
  }
});

test('a set opens on its own examples', () => {
  const crm = T.setHolds(S.starterById('crm'), '2026-12-10');
  assert.equal(crm.first.name, 'Deals board');
  assert.equal(crm.first.def.layout, 'board');
  assert.deepEqual(crm.first.rows.map((r) => [r.title, r.props.stage]), [['Acme van signs', 'Prospect'], ['Bakery shopfront sign', 'Won'], ['Harbourline install', 'Negotiation']]);
  assert.deepEqual(crm.folders.map((f) => f.name), ['', 'People', 'Companies', 'Deals']);
  const weekly = T.setHolds(S.starterById('weekly'), '2026-12-10');
  assert.equal(weekly.first.name, 'This week');
  assert.match(weekly.first.text, /Next week matters most/);
});
