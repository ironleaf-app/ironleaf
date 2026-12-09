// node --test tests/vault-replace.test.mjs — find and replace across the notes (3.1, 9 Dec 2026;
// src/shared/vault-replace.ts): plain words, patterns with groups, match case, whole words, one folder, only the ticked
// changes applied, private notes left alone, and the panel, command and main-side Undo wired.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-replace-'));
let R;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/vault-replace.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const Q = (o) => R.cleanReplaceQuery({ find: '', replace: '', ...o });

test('plain words: every match found, each with its line before and after', () => {
  const text = 'Acme met Acme.\nNothing here\nacme in lower case';
  const m = R.findInNote(text, Q({ find: 'Acme', replace: 'Birch' }));
  assert.equal(m.length, 3, 'case is ignored unless asked');
  assert.equal(m[0].line, 0);
  assert.equal(m[0].after, 'Birch met Acme.');
  assert.equal(m[1].after, 'Acme met Birch.');
  assert.equal(m[2].line, 2);
  assert.equal(R.findInNote(text, Q({ find: 'Acme', matchCase: true })).length, 2);
  assert.equal(R.findInNote('a.b axb', Q({ find: 'a.b' })).length, 1, 'plain words are never a pattern');
});

test('only the ticked changes are made; line ends are kept', () => {
  const text = 'one Acme\r\ntwo Acme\r\nthree Acme';
  assert.equal(R.replaceInNote(text, Q({ find: 'Acme', replace: 'Birch' }), [0, 2]), 'one Birch\r\ntwo Acme\r\nthree Birch');
  assert.equal(R.replaceInNote(text, Q({ find: 'Acme', replace: '' }), 'all'), 'one \r\ntwo \r\nthree ');
});

test('whole words leave longer words alone', () => {
  const q = Q({ find: 'cat', replace: 'dog', wholeWord: true });
  assert.equal(R.replaceInNote('cat catalogue the cat. concat', q, 'all'), 'dog catalogue the dog. concat');
});

test('patterns: groups in the replacement, and a pattern that does not read says so', () => {
  const q = Q({ find: '(\\d{4})-(\\d{2})-(\\d{2})', replace: '$3/$2/$1', regex: true });
  assert.equal(R.replaceInNote('Due 2026-12-09 and 2027-01-02', q, 'all'), 'Due 09/12/2026 and 02/01/2027');
  assert.equal(R.replaceInNote('price $5', Q({ find: 'price', replace: 'cost $$ $&', regex: true }), 'all'), 'cost $ price $5');
  assert.equal(typeof R.compileFind(Q({ find: '(oops', regex: true })), 'string');
  assert.ok(R.previewReplace([{ path: 'a.md', title: 'a', text: 'x' }], Q({ find: '(oops', regex: true })).error);
  assert.equal(R.findInNote('aaa', Q({ find: 'b*', regex: true })).length, 0, 'empty matches are never changes');
});

test('the preview: one folder, private notes left out and counted, notes in path order', () => {
  const notes = [
    { path: 'Projects/X/plan.md', title: 'plan', text: 'Acme Acme' },
    { path: 'Clients/Acme.md', title: 'Acme', text: 'Acme' },
    { path: 'Private/secret.md', title: 'secret', text: 'Acme' },
    { path: 'Other.md', title: 'Other', text: 'nothing' },
  ];
  const all = R.previewReplace(notes, Q({ find: 'acme' }), (p) => p.startsWith('Private/'));
  assert.deepEqual(all.files.map((f) => f.path), ['Clients/Acme.md', 'Projects/X/plan.md']);
  assert.equal(all.total, 3);
  assert.equal(all.skipped, 1);
  const one = R.previewReplace(notes, Q({ find: 'acme', folder: 'Projects/' }));
  assert.deepEqual(one.files.map((f) => f.path), ['Projects/X/plan.md']);
  assert.equal(R.cleanReplaceQuery({ find: 'x', folder: '../up' }).folder, '');
});

test('the words after: changes, notes, and notes left alone', () => {
  assert.equal(R.replaceWords(3, 2, 0), 'Changed 3 places in 2 notes.');
  assert.equal(R.replaceWords(1, 1, 1), 'Changed 1 place in 1 note. 1 note changed meanwhile, so it was left alone.');
});

test('wired: the command, the panel, preview/apply/undo in main with file recovery and the guarded write', () => {
  assert.ok(read('src/renderer/src/state/commands.ts').includes("name: 'Find and replace in all notes'"));
  assert.ok(read('src/renderer/src/App.tsx').includes('<FindReplacePanel'));
  const app = read('src/main/app.ts');
  for (const h of ["handle('replace:preview'", "handle('replace:apply'", "handle('replace:undo'"]) assert.ok(app.includes(h), h);
  const apply = app.slice(app.indexOf("handle('replace:apply'"), app.indexOf("handle('replace:undo'"));
  assert.ok(apply.includes('recovery.keep(rel, before, true)'), 'the words before are kept in file recovery');
  assert.ok(apply.includes('writeNote(rel, after'), 'written through the guarded write');
  const undo = app.slice(app.indexOf("handle('replace:undo'"), app.indexOf("handle('periodic:open'"));
  assert.ok(undo.includes('now !== f.after'), 'a note changed since is left alone');
  const panel = read('src/renderer/src/components/FindReplacePanel.tsx');
  for (const w of ['Match case', 'Whole words', 'Pattern', "label: 'Undo'"]) assert.ok(panel.includes(w), w);
});
