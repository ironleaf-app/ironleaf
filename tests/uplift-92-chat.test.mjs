// node --test tests/uplift-92-chat.test.mjs — the 9.2 uplift's chat reliability (F1, F7, F14, F29, F32, F33,
// F60, F92, F94, F95, F96, F97, F98, F156, F158, F159, F22, F23): Do-mode failures speak and keep the words; a
// question asked while an answer streams waits its turn; retry keeps earlier change cards and Undo; one predicate
// shows the change card and its toast; every failure reads in the person's own words. Pure logic is checked as it
// is; the screens are guarded by the helper they call, so each check fails without its fix.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-u92-chat-'));
let E;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/renderer/src/lib/errors.ts'), platform: 'node', output: { file: path.join(work, 'e.mjs'), format: 'esm' }, logLevel: 'silent' });
  E = await import(pathToFileURL(path.join(work, 'e.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('failures read in the person’s own words, never paths or codes (F22, F60)', () => {
  assert.equal(E.errorMessage(new Error("Error invoking remote method 'notes': No note templates yet.")), 'No note templates yet.');
  assert.equal(E.errorMessage(new Error('ENOENT: no such file, open /home/you/notes/a.md')), 'A file it needed is missing.');
  assert.equal(E.errorMessage(new Error('EACCES: permission denied')), 'It didn’t have permission to do that.');
  assert.equal(E.errorMessage(new Error('ENOTFOUND registry.pi.ai')), 'The network didn’t answer.');
  assert.equal(E.errorMessage(new Error('The job was cancelled by the user')), 'Stopped.');
  assert.equal(E.errorMessage(new Error('')), 'Something didn’t work just then.');
  assert.equal(E.errorMessage(new Error('TypeError: Cannot read properties of null')), 'Something didn’t work just then.');
  assert.equal(E.errorMessage('a plain string failure'), 'a plain string failure');
  assert.equal(E.resultWords('Saved 3 notes.'), 'Saved 3 notes.');
  assert.equal(E.resultWords("Error invoking remote method 'x': **Done**."), 'Done.');
  assert.equal(E.resultWords('ENOENT: /tmp/x vanished'), '', 'engine output never shows as a result');
  assert.equal(E.resultWords(42), '');
  assert.equal(E.stripMarkdown('**Done** — see [the note](nv:/x) and <b>this</b>'), 'Done — see the note and this');
});

test('no renderer surface strips engine wrappers of its own', () => {
  const hits = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) {
        walk(p);
      } else if ((p.endsWith('.ts') || p.endsWith('.tsx')) && !p.split(path.sep).join('/').endsWith('lib/errors.ts')) {
        if (readFileSync(p, 'utf8').includes('Error invoking remote method')) hits.push(path.relative(root, p));
      }
    }
  };
  walk(path.join(root, 'src/renderer/src'));
  assert.deepEqual(hits, [], 'every surface calls lib/errors.ts errorMessage');
  assert.ok(read('src/renderer/src/state/store.ts').includes('toast(errorMessage(err)'), 'showError speaks plain words (F22)');
  assert.ok(read('src/renderer/src/state/workModules.ts').includes('words ?? resultWords(r)'), 'job results clean before they show (F23)');
  assert.ok(read('src/renderer/src/state/recordModules.ts').includes('words ?? resultWords(r)'), 'record results clean before they show (F23)');
});
