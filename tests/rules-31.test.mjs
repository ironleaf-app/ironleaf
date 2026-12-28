// node --test tests/rules-31.test.mjs — rules and buttons (3.1 wave B, #4; src/shared/rules.ts). Made-up notes.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-rules-'));
let R;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/rules.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('only tasks that went from open to done count as ticked, with their tags', () => {
  const before = '- [ ] Send the bakery invoice #invoice\n- [x] Old one #invoice\n- [ ] Water plants';
  const after = '- [x] Send the bakery invoice #invoice ✅ 2026-12-09\n- [x] Old one #invoice\n- [ ] Water plants';
  assert.deepEqual(R.newlyTicked(before, after), [{ words: 'Send the bakery invoice #invoice', tags: ['invoice'] }]);
  assert.deepEqual(R.newlyTicked(after, after), []);
});

test('the rule line is filled in, tags left out of the task words', () => {
  assert.equal(R.fillRuleLine('- {{task}} ({{date}}, from {{note}})', { task: 'Send the invoice #invoice', date: '2026-12-09', note: 'Bakery' }), '- Send the invoice (2026-12-09, from [[Bakery]])');
});

test('rules read safely: unknown kinds dropped, defaults filled, on unless switched off', () => {
  const r = R.cleanRules({ rules: [{ when: 'task-ticked', tag: '#Invoice', note: '[[Money log]]' }, { when: 'run-code', code: 'x' }, { when: 'note-made', folder: '/Meetings/', template: 'Notes/Meeting' }] });
  assert.equal(r.on, true);
  assert.equal(r.rules.length, 2);
  assert.deepEqual([r.rules[0].tag, r.rules[0].note, r.rules[0].line], ['invoice', 'Money log', '- {{task}} ({{date}})']);
  assert.equal(r.rules[1].folder, 'Meetings');
  assert.equal(R.cleanRules({ on: false }).on, false);
  assert.match(R.ruleWords(r.rules[0]), /^When a task tagged #invoice is ticked/);
});

test('button blocks: several buttons, each doing one thing or several in turn; what is not understood is said', () => {
  const b = R.parseButtons('label: Plan my week\ntemplate: Weekly review\n\nlabel: Ring the plumber\ntask: Ring the plumber #home\nto: [[Home]]\nlabel: Journal\nrun: journal\nopen: Weekly plan\nhello there');
  assert.deepEqual(b.map((x) => x.label), ['Plan my week', 'Ring the plumber', 'Journal']);
  assert.deepEqual(b[0].steps, [{ kind: 'template', name: 'Weekly review' }]);
  assert.deepEqual(b[1].steps, [{ kind: 'task', words: 'Ring the plumber #home', to: 'Home' }]);
  assert.deepEqual(b[2].steps, [{ kind: 'command', id: 'journal' }, { kind: 'open', target: 'Weekly plan' }]);
  assert.deepEqual(b[2].unread, ['hello there']);
  assert.equal(R.parseButtons('open: [[Inbox]]')[0].label, 'Open Inbox');
});
