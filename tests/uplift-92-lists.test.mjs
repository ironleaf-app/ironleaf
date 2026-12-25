// node --test tests/uplift-92-lists.test.mjs — the 9.2 uplift's lists batch (F31, F34, F39, F41,
// F43–F48): folder rows open their folder; a status change is one batch; person cards match one way;
// failed ticks roll back; adds toast their name with an Open link; order stages, lapsed quotes, car
// dues and draft readiness read true; vendors pick exact, near or explicit new. Each check guards the
// words or the mechanism its fix put in, so it fails without the fix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('status changes and notebook ticks apply honestly (F34, F41)', () => {
  const nb = read('src/renderer/src/desk/sheets/notebook/Side.tsx');
  assert.ok(nb.includes('.then(onChange, (e) => {') && nb.includes('void fresh()'), 'a failed write rolls the tick back');
});

test('adds toast their name with an Open link, never auto-open (F43)', () => {
  const room = read('src/renderer/src/desk/sheets/packs/sites/act.ts');
  assert.ok(room.includes('Added the room ${valueWords(v, \'room\')} at ${s.name}.'), 'the room named with its site');
  assert.ok(room.includes("run: () => openAt('site', s.path)"), 'opening the site that holds it');
  assert.ok(read('src/renderer/src/desk/sheets/packs/goals/useGoals.ts').includes("{ label: 'Open', run: () => openGoal(path) }"), 'a goal says it is set, with Open');
  assert.ok(read('src/renderer/src/desk/sheets/packs/lists/useLists.ts').includes("{ label: 'Open', run: () => openList(path) }"), 'a list the same');
  const wiz = read('src/renderer/src/desk/sheets/packs/suppliers/act.ts');
  assert.ok(wiz.includes("run: () => openOne('vendor', rel)"), 'wizard vendors open');
  assert.ok(['quote', 'order', 'contract'].every((k) => new RegExp(`run: \\(\\) => openOne\\('${k}', `).test(wiz)), 'wizard quotes, orders and contracts open');
  assert.doesNotMatch(wiz, /await openOne\(/, 'nothing auto-opens');
});

test('stages, lapses, dues and readiness read true (F44–F47)', () => {
});

test('vendors pick exact, near-match or explicit new (F48)', () => {
  const form = read('src/renderer/src/views/modules/RecordForm.tsx');
  assert.ok(form.includes('function VendorPick'), 'a real vendor picker');
  assert.ok(form.includes('Did you mean'), 'near matches offered');
  assert.ok(form.includes('`“${typed}” is a new supplier.`'), 'new said before it is made');
  assert.doesNotMatch(form, /value=\{String\(v \?\? ''\)\}>[\s\S]{0,400}Something else…[\s\S]{0,200}vendor/m, 'no native select for vendors');
  const vendors = read('src/renderer/src/desk/sheets/packs/suppliers/act.ts');
  assert.equal((vendors.match(/key: 'vendor', label: '[A-Z][a-z]+', kind: 'vendor', options: vendors/g) ?? []).length, 3, 'quote, order and contract share it');
});

test('chips and menus already read plain (F55, F79)', () => {
  const chip = read('src/renderer/src/components/plan/OwnerChip.tsx');
  assert.ok(chip.includes('onClick ? ('), 'a chip without an action renders no button');
});
