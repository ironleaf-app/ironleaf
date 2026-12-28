// What a property holds (src/shared/prop-book.ts) and one renamed everywhere (src/shared/prop-rename.ts, src/main/prop-book.ts).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { load } from './desk-load.mjs';

const book = await load('src/shared/prop-book.ts');
const ren = await load('src/shared/prop-rename.ts');
const { PropService, readPropsFile, writePropsFile } = await load('src/main/prop-book.ts');
const { defaultView, readView, writeView } = await load('src/shared/views.ts');

test('the book keeps what is understood and gives a colour where none was chosen', () => {
  const b = book.readPropBook(JSON.stringify({ properties: [{ name: 'Stage', holds: 'choice', choices: [{ name: 'Draft', colour: 'blue' }, 'Sent', { name: 'draft' }, { name: 'Odd', colour: 'red' }] }, { name: '__proto__', holds: 'url' }, { name: 'Site', holds: 'url' }, { name: 'Bad', holds: 'nonsense' }] }));
  assert.deepEqual(Object.keys(b), ['stage', 'site']);
  assert.deepEqual(b.stage.choices.map((c) => c.name), ['Draft', 'Sent', 'Odd']);
  assert.equal(book.colourOf(b, 'STAGE', 'draft'), 'blue');
  assert.equal(book.colourOf(b, 'stage', 'Blocked'), 'pink', 'a word that means trouble is said in pink');
  assert.equal(book.colourOf(b, 'x', 'Harbour'), book.colourOf({}, 'y', 'harbour '), 'the same word is the same colour everywhere');
  assert.deepEqual(book.readPropBook(book.writePropBook(b)), b);
  assert.deepEqual(book.readPropBook('not a file'), {});
  assert.deepEqual(book.choicesFor(b, 'stage', ['sent', 'Paid']).map((c) => c.name), ['Draft', 'Sent', 'Odd', 'Paid']);
  assert.deepEqual(book.sayOf(book.sayOf({}, 'Site', { kind: 'url' }), 'site', { kind: undefined }), {});
});

test('addresses and numbers go where they say, and nowhere else', () => {
  assert.equal(book.webOf('example.com/menu'), 'https://example.com/menu');
  assert.equal(book.webOf('https://www.example.com/a?b=1'), 'https://www.example.com/a?b=1');
  for (const no of ['javascript:alert(1)', 'file:///etc/passwd', 'just words', 'https://', '']) assert.equal(book.webOf(no), null, no);
  assert.equal(book.webWords('https://www.example.com/menu/?utm=1'), 'example.com/menu');
  assert.equal(book.mailOf('mailto:sam@example.com'), 'sam@example.com');
  assert.equal(book.mailOf('sam at example'), null);
  assert.equal(book.phoneOf('(02) 9555 0134'), '0295550134');
  assert.equal(book.phoneOf('+61 491 570 156'), '+61491570156');
  assert.equal(book.phoneOf(412555010), '412555010');
  for (const no of ['ring the office', '12', '']) assert.equal(book.phoneOf(no), null, no);
});

test('a property takes another name in a note, and nothing else moves', () => {
  const note = '---\n# about\nStage: Draft # soon\nparts: [a, b]\nstage kind: x\n---\nStage is a word here.\nstage:: Sent\n- [ ] ring [stage:: Paid] `stage:: no`\n\n```query\nfrom notes\nwhere stage is Draft and stage is not Paid\nsort by stage desc\nfields title, stage, due\n```\n\n```button\nlabel: Go\nset: stage to Sent\n```\n\n```\nstage:: code\n```\n';
  const { text } = ren.renameProp(note, 'stage', 'Step');
  const all = ren.renameInWords(text, 'stage', 'Step');
  assert.match(all, /^---\n# about\nStep: Draft # soon\nparts: \[a, b\]\n/);
  assert.match(all, /Stage is a word here\.\nStep:: Sent\n- \[ \] ring \[Step:: Paid\] `stage:: no`/);
  assert.match(all, /where Step is Draft and Step is not Paid\nsort by Step desc\nfields title, Step, due/);
  assert.match(all, /set: Step to Sent/);
  assert.match(all, /```\nstage:: code\n```/);
  assert.equal(ren.renameProp('---\nstage: a\nstep: b\n---\n', 'stage', 'Step'), 'both');
  assert.equal(ren.renameProp('no details', 'stage', 'Step'), null);
});

test('a choice takes another name, alone and in a list, and two become one', () => {
  assert.equal(ren.renameChoice('---\nstage: draft\n---\nx', 'Stage', 'Draft', 'Started'), '---\nstage: Started\n---\nx');
  assert.equal(ren.renameChoice('---\nkinds: [Bread, Cake, Bun]\n---\n', 'kinds', 'cake', 'Bun'), '---\nkinds: [Bread, Bun]\n---\n');
  assert.equal(ren.renameChoice('---\nstage: Sent\n---\n', 'stage', 'Draft', 'x'), null);
  const words = 'stage:: Draft\nDraft words\n```query\nwhere stage is Draft and room is Draft room\n```\n```button\nset: stage to Draft\n```\n';
  assert.equal(ren.renameChoiceInWords(words, 'stage', 'Draft', 'Started'), 'stage:: Started\nDraft words\n```query\nwhere stage is Started and room is Draft room\n```\n```button\nset: stage to Started\n```\n');
});

test('formulas, filters, columns and boards follow', () => {
  assert.equal(ren.renameInFormula('price * qty + note["price"] + "price" + price(2) + x.price', 'price', 'unit cost'), 'note["unit cost"] * qty + note["unit cost"] + "price" + price(2) + x.price');
  const def = { ...defaultView(), columns: ['Stage', 'due'], groupBy: 'stage', groupOrder: ['Draft', 'Sent'], filters: [{ prop: 'STAGE', op: 'is', value: 'Draft' }], formulas: { late: 'stage == "Draft"' }, labels: { stage: 'Where it is' }, summaries: { stage: 'count' } };
  const next = ren.renameInView(def, 'stage', 'Step');
  assert.deepEqual([next.columns, next.groupBy, next.filters[0].prop, next.formulas.late, next.labels, next.summaries], [['Step', 'due'], 'Step', 'Step', 'Step == "Draft"', { Step: 'Where it is' }, { Step: 'count' }]);
  assert.equal(ren.renameInView(def, 'other', 'x'), def);
  const choice = ren.renameChoiceInView(def, 'stage', 'draft', 'Started');
  assert.deepEqual([choice.groupOrder, choice.filters[0].value], [['Started', 'Sent'], 'Started']);
});

function vault(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'props-'));
  const at = (rel) => path.join(root, rel);
  for (const [rel, text] of Object.entries(files)) fs.mkdirSync(path.dirname(at(rel)), { recursive: true }), fs.writeFileSync(at(rel), text);
  const list = (dir = '') => fs.readdirSync(at(dir), { withFileTypes: true }).flatMap((d) => (d.name.startsWith('.') ? [] : d.isDirectory() ? list(path.posix.join(dir, d.name)) : [path.posix.join(dir, d.name)]));
  let rules = { rules: [{ id: 'r1', enabled: true, when: 'property-changed', propKey: 'stage', propValue: 'Draft', then: 'set-property', setKey: 'stage', setValue: 'Sent' }], log: [] };
  const read = async (rel) => fs.readFileSync(at(rel), 'utf8');
  const write = async (rel, text, was) => (fs.readFileSync(at(rel), 'utf8') === was ? (fs.writeFileSync(at(rel), text), true) : false);
  const changed = [];
  const service = new PropService({
    root: () => root, requireCreate: async () => {}, notes: () => list().filter((f) => f.endsWith('.md')).map((p) => ({ path: p, text: fs.readFileSync(at(p), 'utf8') })),
    views: async () => list().filter((f) => /\.(view\.json|base)$/.test(f)), readView: read, writeView: write, readNote: read, writeNote: write,
    rules: async () => rules, saveRules: async (p) => void (rules = { ...rules, ...p }), typeContext: () => ({ topFolders: [] }), changed: (p) => changed.push(...p),
  });
  return { root, at, service, changed, rules: () => rules, text: (rel) => fs.readFileSync(at(rel), 'utf8') };
}

test('renamed everywhere in one go, and one Undo puts it all back', async () => {
  const files = {
    'a.md': '---\nstage: Draft\n---\nHello\n',
    'b.md': '---\nstage: Sent\nstep: one\n---\n',
    'Work/bill.md': '---\ntype: job-application\nstage: Draft\n---\n',
    'Work/c.md': 'Plain words about the stage.\n',
    'Work/d.md': '---\nStage: Draft\n---\nstage:: x\n',
    'Views/Jobs.view.json': writeView({ ...defaultView(), columns: ['stage'], groupBy: 'stage' }),
    'Views/All.base': 'views:\n  - type: table\n    name: One\n    order: [file.name, stage]\n  - type: table\n    name: Two\n    order: [note.stage, due]\n',
    '.neuralvault/types.json': JSON.stringify({ version: 1, types: [{ id: 'job', custom: true, name: 'Job', plural: 'Jobs', fields: [{ key: 'stage', kind: 'choice', options: ['Draft', 'Sent'] }] }] }),
  };
  const v = vault(files);
  await writePropsFile(v.root, JSON.stringify({ properties: [{ name: 'stage', holds: 'choice', choices: [{ name: 'Draft', colour: 'blue' }] }] }));
  const kept = await readPropsFile(v.root);
  const types = v.text('.neuralvault/types.json');

  assert.deepEqual(await v.service.uses('stage', 'Step'), { notes: 2, views: 2, rules: 1, both: 1 });
  const done = await v.service.rename('stage', 'Step');
  assert.deepEqual([done.notes, done.views, done.rules, done.both, done.missed], [2, 2, 1, 1, 0]);
  assert.equal(v.text('a.md'), '---\nStep: Draft\n---\nHello\n');
  assert.equal(v.text('b.md'), files['b.md'], 'a note with both keeps both');
  assert.equal(v.text('Work/c.md'), files['Work/c.md']);
  assert.equal(v.text('Work/bill.md'), files['Work/bill.md'], 'a record its own page reads by name');
  assert.equal(v.text('Work/d.md'), '---\nStep: Draft\n---\nStep:: x\n');
  assert.deepEqual(readView(v.text('Views/Jobs.view.json')).def.columns, ['Step']);
  assert.equal(/stage/.test(v.text('Views/All.base')), false, 'every view in a file of several');
  assert.match(v.text('.neuralvault/types.json'), /"Step"/);
  assert.equal(v.rules().rules[0].propKey, 'Step');
  assert.match(await readPropsFile(v.root), /"Step"/);
  assert.ok(v.changed.includes('Views/Jobs.view.json'));

  // One of them was written in since: its words stay, its name goes back.
  fs.writeFileSync(v.at('a.md'), '---\nStep: Draft\n---\nHello again\n');
  assert.deepEqual(await v.service.undo(done.undo), { ok: true, notes: 2, left: 0 });
  assert.equal(v.text('a.md'), '---\nstage: Draft\n---\nHello again\n');
  for (const rel of ['Work/d.md', 'Views/Jobs.view.json', 'Views/All.base']) assert.equal(v.text(rel), files[rel], rel);
  assert.equal(v.rules().rules[0].propKey, 'stage');
  assert.equal(await readPropsFile(v.root), kept);
  assert.deepEqual(JSON.parse(v.text('.neuralvault/types.json')).types.find((e) => e.id === 'job').fields, JSON.parse(types).types[0].fields);
  assert.equal((await v.service.undo(done.undo)).ok, false, 'once');
});

test('a choice renamed everywhere, and names the app needs are left alone', async () => {
  const v = vault({ 'a.md': '---\nstage: Draft\n---\n', 'b.md': '---\nstage: [Sent, draft]\n---\n' });
  await writePropsFile(v.root, JSON.stringify({ properties: [{ name: 'stage', holds: 'choice', choices: [{ name: 'Draft', colour: 'blue' }, { name: 'Sent', colour: 'green' }] }] }));
  assert.equal((await v.service.choiceUses('stage', 'Draft')).notes, 2);
  const done = await v.service.renameChoice('stage', 'Draft', 'Sent');
  assert.equal(done.notes, 2);
  assert.equal(v.text('b.md'), '---\nstage: [Sent]\n---\n');
  assert.deepEqual(book.readPropBook(await readPropsFile(v.root)).stage.choices, [{ name: 'Sent', colour: 'green' }]);
  assert.equal(v.rules().rules[0].propValue, 'Sent');
  await v.service.undo(done.undo);
  assert.equal(v.text('b.md'), '---\nstage: [Sent, draft]\n---\n');
  assert.equal((await v.service.uses('due')).own, true);
  assert.throws(() => v.service.rename('due', 'by'), /by its name/);
  for (const bad of ['', 'type', 'a: b', 'file.name']) assert.throws(() => v.service.rename('stage', bad), /can’t be used/, bad);
});
