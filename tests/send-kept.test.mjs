// What is kept of a sending on this PC: the files made, an answer matched to its sending by the name inside it, a second
// answer from the same person, a note that moved, went private or was deleted, and files that are something else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { load } from './desk-load.mjs';

const { registerSend } = await load('src/main/parts/send.ts', { electron: 'export const app = { isPackaged: false, getPath: () => "/tmp" }, clipboard = { write: async () => {} }, shell = { showItemInFolder() {} }; export class ClipboardItem {}' });
const { readNote } = await load('src/shared/send-note.ts');
const { sendPage } = await load('src/shared/send-page.ts');

const NOTE = 'Your price [ your price ]\n- [ ] Water off';
const id = (c) => c.repeat(24);

function app(t) {
  const work = mkdtempSync(path.join(tmpdir(), 'send-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const out = path.join(work, 'out');
  mkdirSync(out);
  process.env.NV_TEST_EXPORT_DIR = out;
  const notes = new Map([['Work/Quote.md', NOTE]]);
  const told = [];
  const box = {};
  registerSend((channel, fn) => (box[channel] = fn), {
    root: () => '/notes', dataDir: path.join(work, 'data'), libraryKey: () => 'k', me: () => 'Rae', send: (c, p) => told.push([c, p]),
    index: { has: (p) => notes.has(p), resolve: (name) => [...notes.keys()].find((p) => path.posix.basename(p, '.md') === name) ?? null },
    write: async (rel, text) => void notes.set(rel, text), freePath: async (_folder, name) => `${name}.md`,
  });
  return { work, out, notes, told, ask: (channel, ...args) => box[`send:${channel}`](...args) };
}
async function make(a, names, note = 'Work/Quote.md') {
  const people = names.map((name, i) => ({ id: id('abcdef'[i]), name, file: `Quote${name ? ` (for ${name})` : ''}` }));
  const read = readNote(NOTE);
  const may = { ticks: true, words: false, remarks: true };
  const pages = [];
  for (const p of people) pages.push(await sendPage({ id: p.id, note: read, title: 'Quote', file: 'Quote', from: 'Rae', to: p.name, says: '', by: '', may }));
  const made = await a.ask('make', { record: { v: 1, id: id('r'), note, title: 'Quote', sent: new Date().toISOString(), by: '', may, gaps: {}, text: NOTE, people, back: [] }, pages });
  return { made, pages };
}
/** The page as the browser would save it, with what somebody wrote. */
const filled = (page, name, gaps) => page.replace('"answers":null', () => `"answers":${JSON.stringify({ name, at: '', gaps, ticks: {}, words: {}, remarks: {} })}`);

test('a file each, and an answer finds its person by the name in the file', async (t) => {
  const a = app(t);
  const { pages } = await make(a, ['Sam Whitlock', 'Priya Nair']);
  assert.deepEqual(readdirSync(a.out).sort(), ['Quote (for Priya Nair).html', 'Quote (for Sam Whitlock).html']);
  const back = path.join(a.work, 'anything.html');
  writeFileSync(back, filled(pages[1], 'Somebody Else', { g1: '$90' }));
  const got = await a.ask('take', back);
  assert.equal(got.kind, 'known');
  assert.equal(got.name, 'Priya Nair', 'the name it was sent to, whatever the file says');
  assert.deepEqual(got.record.back.map((b) => [b.name, b.answers.gaps.g1]), [['Priya Nair', '$90']]);
  assert.equal(a.notes.get('Work/Quote.md'), NOTE, 'the note is as it was');
});

test('a second answer takes the place of the first, and only what changed is asked again', async (t) => {
  const a = app(t);
  const { pages } = await make(a, ['']);
  await a.ask('take', undefined, filled(pages[0], 'Sam', { g1: '$90' }));
  await a.ask('settle', id('r'), id('a'), 'Sam', ['+g1'], true);
  const same = await a.ask('take', undefined, filled(pages[0], 'Sam', { g1: '$90' }));
  assert.deepEqual([same.again, same.record.back.length, same.record.back[0].settled], [true, 1, ['+g1']]);
  const changed = await a.ask('take', undefined, filled(pages[0], 'Sam', { g1: '$95' }));
  assert.deepEqual(changed.record.back[0].settled, []);
  const other = await a.ask('take', undefined, filled(pages[0], 'You', { g1: '$1' }));
  assert.equal(other.record.back.length, 2);
  assert.notEqual(other.name, 'You', 'nobody goes by a name that is somebody else’s here');
});

test('a note that moved is followed, one made private forgets, and one deleted comes back only when asked', async (t) => {
  const a = app(t);
  const { pages } = await make(a, ['Sam']);
  a.notes.delete('Work/Quote.md');
  a.notes.set('Old/Quote.md', NOTE);
  assert.equal((await a.ask('list'))[0].note, 'Old/Quote.md');
  a.notes.clear();
  const lost = await a.ask('take', undefined, filled(pages[0], 'Sam', { g1: '$90' }));
  assert.equal(lost.missing, true);
  assert.equal(a.notes.size, 0);
  const at = await a.ask('bring-back', id('r'));
  assert.equal(a.notes.get(at), NOTE);
  await a.ask('moved', at, `Private notes/${at}`);
  assert.deepEqual(await a.ask('list'), []);
  assert.deepEqual(readdirSync(path.join(a.work, 'data/sends/k')), [], 'its words aren’t left on the disk');
});

test('a private note is never sent, and other files are said to be what they are', async (t) => {
  const a = app(t);
  await assert.rejects(make(a, ['Sam'], 'Private notes/Quote.md'), /private/i);
  assert.equal(existsSync(path.join(a.work, 'data/sends/k')), false);
  assert.deepEqual(readdirSync(a.out), []);
  assert.equal((await a.ask('take', undefined, '<!doctype html><p>A news page')).kind, 'no');
  assert.equal((await a.ask('take', undefined, 'x'.repeat(32_000_000))).why, 'big');
  await assert.rejects(a.ask('take', path.join(a.work, 'gone.html')), /isn’t there/);
  const { pages } = await make(app(t), ['Sam']);
  assert.equal((await a.ask('take', undefined, filled(pages[0], 'Sam', { g1: '1' }))).kind, 'stranger');
});

test('on a sheet to sign one row is enough, and the rest are spare', async () => {
  const note = readNote('| Name | Bringing |\n| --- | --- |\n| Mum | Ham |\n|  |  |\n|  |  |\n\nChairs? [ yes / no ]');
  const page = await sendPage({ id: id('a'), note, title: 'Lunch', file: 'Lunch', from: '', to: '', says: '', by: '', may: { ticks: true, words: false, remarks: true } });
  const { ask } = JSON.parse(/id="ironleaf-sent">(.*?)<\/script>/.exec(page)[1]);
  assert.deepEqual(ask.map((q) => [q.label, !!q.spare]), [['Name 2', false], ['Bringing 2', false], ['Name 3', true], ['Bringing 3', true], ['Chairs?', false]]);
});

test('a table with more columns than a page has room for gets a wider page, and one on a small screen is told row by row', async () => {
  const at = async (n, cell = 'x') => {
    const line = (s) => `|${Array.from({ length: n }, () => ` ${s} |`).join('')}`;
    return sendPage({ id: id('a'), note: readNote([line('Head'), line('---'), line(cell)].join('\n')), title: 'T', file: 'T', from: '', to: '', says: '', by: '', may: { ticks: true, words: false, remarks: true } });
  };
  assert.match(await at(8), /<main class="wide">[\s\S]*<div class="tb stack many">/);
  assert.match(await at(5), /<main>[\s\S]*<div class="tb stack">/);
  assert.match(await at(3, 'final-final-v3(2)_signed_by_everyone.pdf'), /<td role="cell" class="[^"]*long"/);
  assert.match(await at(3, '2026-12-09'), /<td role="cell" class="[^"]*short"/, 'a date or an amount stays on one line');
});
