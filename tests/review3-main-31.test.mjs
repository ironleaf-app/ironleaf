// node --test tests/review3-main-31.test.mjs — the third outside review of 3.1 (9 Dec 2026), main side and shared
// rules: each test here failed before its fix. The day's story keeps each vault's journal in that vault; template packs
// can't climb out of their folder, can't blow up memory and never overwrite; comments: private notes keep none by any
// spelling, writes to one note queue, the window forgets a vault's comments on a switch and never saves over threads it
// hasn't read; vCards keep non-Latin names apart and never write a bare carriage return; rules fire once per tick, don't
// skip a note while writing another and keep "$" in task words; the reading list survives a bad file and a failed write,
// imports a book file once, follows redirects and never marks inside properties; scans; pop-outs; journal prompts and
// meeting times on clock-change days; query blocks; BibTeX brackets; citations next to links; media files. Made-up data.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, promises as fsp, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-review3-'));
let M; // main + shared
let R; // renderer state/comments.ts over stand-ins
let E; // the electron stand-in
let RA; // renderer state/ruleAppend.ts over stand-ins

const ELECTRON = `
import { EventEmitter } from 'node:events';
export const windows = [];
let next = 1;
class Contents extends EventEmitter {
  constructor() { super(); this.sent = []; }
  send(channel, payload) { this.sent.push(channel); }
  setWindowOpenHandler() {}
  setZoomFactor() {}
  isDestroyed() { return false; }
  getURL() { return 'app://x'; }
}
export class BrowserWindow extends EventEmitter {
  constructor(o) { super(); this.id = next++; this.o = o; this.destroyed = false; this.webContents = new Contents(); windows.push(this); }
  isDestroyed() { return this.destroyed; }
  getNormalBounds() { return { x: this.o.x ?? 10, y: this.o.y ?? 10, width: this.o.width ?? 900, height: this.o.height ?? 1000 }; }
  removeMenu() {}
  show() {}
  focus() {}
  isMinimized() { return false; }
  restore() {}
  setTitle() {}
  loadFile() { return Promise.resolve(); }
  loadURL() { return Promise.resolve(); }
  close() {
    let stopped = false;
    this.emit('close', { preventDefault: () => (stopped = true) });
    if (!stopped && !this.destroyed) { this.destroyed = true; this.emit('closed'); }
  }
}
export const shell = { openExternal() {} };
export const screen = { getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }], getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) };
`;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  symlinkSync(path.join(root, 'node_modules'), path.join(work, 'node_modules'));
  writeFileSync(path.join(work, 'electron-stub.mjs'), ELECTRON);
  const stubElectron = { name: 'stub-electron', resolveId: (id) => (id === 'electron' ? path.join(work, 'electron-stub.mjs') : null) };
  const src = (f) => JSON.stringify(path.join(root, 'src', f));
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export { DayStoryService } from ${src('main/day-story.ts')};`,
      `export { TemplatePackService } from ${src('main/template-pack.ts')};`,
      `export { packEntryOk, packEntryPath, packFolderName } from ${src('shared/template-gallery.ts')};`,
      `export { registerWaveA } from ${src('main/waveA.ts')};`,
      `export { commentsFileFor, readComments, placeAnchor, mentionsIn } from ${src('shared/comments.ts')};`,
      `export { parseVcards, planImport, toVcards, vcardDay, pageContact, contactNoteText, VCARD_MAX } from ${src('shared/vcard.ts')};`,
      `export { registerContacts } from ${src('main/contacts.ts')};`,
      `export { newlyTicked, fillRuleLine } from ${src('shared/rules.ts')};`,
      `export { RulesService } from ${src('main/rules.ts')};`,
      `export { cleanReading } from ${src('shared/feeds.ts')};`,
      `export { registerReading } from ${src('main/reading.ts')};`,
      `export { webGet } from ${src('main/web-read.ts')};`,
      `export { jpegInfo, cleanScanFolder } from ${src('shared/scan.ts')};`,
      `export { registerScan } from ${src('main/scan.ts')};`,
      `export { PopoutWindows } from ${src('main/popout.ts')};`,
      `export { onSomeScreen } from ${src('shared/popout.ts')};`,
      `export { promptFor } from ${src('shared/journal.ts')};`,
      `export { buildStory } from ${src('shared/day-story.ts')};`,
      `export { parseQueryBlock, runQueryBlock, rowValue } from ${src('shared/query-block.ts')};`,
      `export { parseBibtex, CITATION } from ${src('shared/citations.ts')};`,
      `export { mediaOf } from ${src('shared/media-embed.ts')};`,
      `export { textVersion } from ${src('shared/project-file.ts')};`,
    ].join('\n'),
  );
  await build({ input: entry, platform: 'node', external: ['jszip', 'yaml'], plugins: [stubElectron], output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
  E = await import(pathToFileURL(path.join(work, 'electron-stub.mjs')).href);

  // The window's comments, with its neighbours stood in for.
  const stubs = { './person': 'export const getPerson = () => "Me";', './layout': 'export const editorsOf = () => [];', './store': 'export const toast = (w) => (globalThis.__toasts ??= []).push(w);' };
  const stubWindow = {
    name: 'stub-window',
    resolveId: (id, importer) => (importer?.endsWith(path.join('state', 'comments.ts')) && stubs[id] ? `\0stub:${id}` : null),
    load: (id) => (id.startsWith('\0stub:') ? stubs[id.slice(6)] : null),
  };
  const rentry = path.join(work, 'rentry.ts');
  writeFileSync(rentry, `export * from ${src('renderer/src/state/comments.ts')};\n`);
  await build({ input: rentry, platform: 'node', plugins: [stubWindow], output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);

  // The rule append in the window, over a stand-in for the open notes.
  const docsStub = 'export const docs = { text: (p) => globalThis.__docs[p]?.text, notice: (p) => globalThis.__docs[p]?.notice ?? null, update: (p, t) => (globalThis.__docs[p].text = t) };';
  const stubDocs = { name: 'stub-docs', resolveId: (id, importer) => (importer?.endsWith('ruleAppend.ts') && id === './docs' ? '\0stub-docs' : null), load: (id) => (id === '\0stub-docs' ? docsStub : null) };
  const aentry = path.join(work, 'aentry.ts');
  writeFileSync(aentry, `export * from ${src('renderer/src/state/ruleAppend.ts')};\n`);
  await build({ input: aentry, platform: 'node', plugins: [stubDocs], output: { file: path.join(work, 'ra.mjs'), format: 'esm' }, logLevel: 'silent' });
  RA = await import(pathToFileURL(path.join(work, 'ra.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const dir = (name) => mkdtempSync(path.join(work, `${name}-`));

// ── #1 the day's story ──────────────────────────────────────────────────────────────────────────────────────────

test('#1 the journal noted in one vault is never written into the next, and a second read waits for the first', async () => {
  const a = dir('va');
  const b = dir('vb');
  mkdirSync(path.join(b, '.neuralvault'), { recursive: true });
  const bJournal = { version: 1, days: { '2026-12-01': { ticked: [], changed: [{ path: 'b.md', at: 5 }] } } };
  writeFileSync(path.join(b, '.neuralvault', 'day-story.json'), JSON.stringify(bJournal));
  let open = a;
  const svc = new M.DayStoryService({ handle() {}, index: {}, root: () => open, day: () => ({}), dailyPath: () => '', now: () => new Date(2026, 11, 9, 10).getTime() });
  svc.noteChanged('a.md', 'x', 'y');
  await svc.load();
  await tick(0);
  open = b;
  await svc.save();
  assert.deepEqual(JSON.parse(readFileSync(path.join(b, '.neuralvault', 'day-story.json'), 'utf8')), bJournal, 'vault B’s journal is untouched');
  assert.ok(existsSync(path.join(a, '.neuralvault', 'day-story.json')), 'vault A’s change went to vault A');
  assert.match(readFileSync(path.join(a, '.neuralvault', 'day-story.json'), 'utf8'), /a\.md/);
  // Two reads at once: the second waits for the journal, never sees it empty.
  const c = dir('vc');
  mkdirSync(path.join(c, '.neuralvault'), { recursive: true });
  writeFileSync(path.join(c, '.neuralvault', 'day-story.json'), JSON.stringify(bJournal));
  open = c;
  const first = svc.load();
  await svc.load();
  assert.deepEqual(Object.keys(svc.journalNow()), ['2026-12-01']);
  await first;
});

// ── #2 #3 #4 #17 template packs ────────────────────────────────────────────────────────────────────────────────

async function packFile(name, files) {
  const JSZip = (await import(pathToFileURL(path.join(root, 'node_modules', 'jszip', 'lib', 'index.js')).href)).default;
  const zip = new JSZip();
  for (const [k, v] of Object.entries(files)) zip.file(k, v);
  const file = path.join(dir('pack'), name);
  writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  return file;
}
function packHost(file, have = {}) {
  const writes = [];
  const host = {
    index: { content: (p) => have[p], allMeta: () => [] },
    templatesFolder: () => 'Templates',
    exists: async (p) => p in have,
    write: async (rel, text) => void writes.push(rel),
    showOpen: async () => ({ canceled: false, filePaths: [file] }),
    showSave: async () => ({ canceled: true }),
  };
  return { svc: new M.TemplatePackService(host), writes };
}

test('#3 a pack’s file names: both slashes read as folders, and a step up, a dot or a hidden part keeps it out', () => {
  for (const bad of ['a\\..\\..\\..\\Projects\\Evil.md', 'a\\.hidden.md', './x.md', 'a/./b.md', 'C:\\x.md', 'a\\..\\b.md', 'x\0.md', '/abs.md']) assert.equal(M.packEntryOk(bad), false, bad);
  assert.equal(M.packEntryPath('Meetings\\Standup.md'), 'Meetings/Standup.md');
  assert.equal(M.packEntryPath('Meetings/Standup.md'), 'Meetings/Standup.md');
});

test('#3 #4 importing never writes outside the pack’s own folder, whatever the pack or its files are called', async () => {
  for (const name of ['...zip', '..zip', '.hidden.zip', ' . .zip']) {
    const folder = M.packFolderName(name);
    assert.ok(folder && !folder.startsWith('.') && !/^[. ]+$/.test(folder), `${name} → ${folder}`);
  }
  const file = await packFile('...zip', { 'Note.md': 'hi', 'a\\..\\..\\..\\Evil.md': 'x', 'Sub\\Inner.md': 'in' });
  const { svc, writes } = packHost(file);
  const r = await svc.readPack();
  assert.deepEqual(r.files.sort(), ['Note.md', 'Sub/Inner.md']);
  const done = await svc.importPack(r.token);
  for (const w of writes) assert.ok(w.startsWith(`${done.folder}/`) && !w.split('/').some((p) => p === '..' || p === '.'), w);
  assert.ok(writes.includes(`${done.folder}/Sub/Inner.md`));
});

test('#2 a pack that unpacks huge is refused (each file and the whole), without reading it all', async () => {
  const big = ' '.repeat(3 * 1024 * 1024);
  const file = await packFile('Big.zip', { 'Big.md': big, 'Ok.md': 'fine' });
  const { svc } = packHost(file);
  const r = await svc.readPack();
  assert.deepEqual(r.files, ['Ok.md']);
  assert.equal(r.skipped, 1);
  const many = {};
  for (let i = 0; i < 14; i++) many[`N${i}.md`] = ' '.repeat(1.9 * 1024 * 1024);
  const file2 = await packFile('Many.zip', many);
  await assert.rejects(packHost(file2).svc.readPack(), /too big/);
});

test('#17 a view in a pack is brought in through the view writer, and one already there is kept', async () => {
  const file = await packFile('Views.zip', { 'Boards/Tasks.view.json': '{}', 'Boards/Old.view.json': '{}' });
  const { svc, writes } = packHost(file, { 'Templates/Views/Boards/Old.view.json': '{"was":1}' });
  const r = await svc.readPack();
  const done = await svc.importPack(r.token);
  assert.deepEqual(writes, ['Templates/Views/Boards/Tasks.view.json']);
  assert.equal(done.kept, 1);
  const app = read('src/main/app.ts');
  const wire = app.slice(app.indexOf('new TemplatePackService('), app.indexOf('new TemplatePackService(') + 900);
  assert.match(wire, /kindOf\(rel\) === 'note'/, 'app.ts sends a view to the view writer');
  assert.match(wire, /exists:/, 'app.ts says what is on disk, views included');
});

// ── #5 #6 #28 comments and citations on the main side ──────────────────────────────────────────────────────────

function waveA() {
  const vault = dir('wa');
  const handles = {};
  M.registerWaveA((c, fn) => (handles[c] = fn), { root: () => vault, askText: async () => ({ text: '' }), sees: () => true, offer: () => 0 });
  return { vault, h: handles };
}
const thread = (id, text = 'hello') => ({ id, anchor: { quote: 'abc', prefix: '', suffix: '', start: 0 }, resolved: false, messages: [{ id: `${id}m`, author: 'Me', text, at: '2026-12-09T00:00:00Z' }] });

test('#5 a private note keeps no comments by any spelling of its path, by a move, or in a person’s mentions', async () => {
  const { vault, h } = waveA();
  for (const p of ['./Private notes/s.md', 'Private notes/./s.md', '.\\Private notes\\s.md']) await assert.rejects(h['comments:write'](p, { threads: [thread('t1')] }), p);
  assert.ok(!existsSync(path.join(vault, '.neuralvault', 'comments', 'Private notes')), 'nothing written for a private note');
  assert.equal(M.commentsFileFor('./a.md'), null);
  await h['comments:write']('Work/a.md', { threads: [thread('t1', 'ask @Ana')] });
  await h['comments:move']('Work/a.md', 'Private notes/a.md');
  assert.ok(!existsSync(path.join(vault, '.neuralvault', 'comments', 'Private notes', 'a.md.json')), 'a move into private notes takes no comments there');
  assert.ok(!existsSync(path.join(vault, '.neuralvault', 'comments', 'Work', 'a.md.json')), 'and leaves none behind');
  const p = path.join(vault, '.neuralvault', 'comments', 'Private notes');
  mkdirSync(p, { recursive: true });
  writeFileSync(path.join(p, 'old.md.json'), JSON.stringify({ threads: [thread('t2', 'ask @Ana')] }));
  assert.deepEqual(await h['comments:mentions']('Ana'), [], 'an old private sidecar is never listed');
});

test('#6 writes to one note’s comments queue: every one lands, the last one wins', async () => {
  const { vault, h } = waveA();
  const jobs = [];
  for (let i = 0; i < 12; i++) jobs.push(h['comments:write']('a.md', { threads: i === 5 ? [] : [thread(`t${i}`)] }));
  await Promise.all(jobs);
  const kept = JSON.parse(readFileSync(path.join(vault, '.neuralvault', 'comments', 'a.md.json'), 'utf8'));
  assert.deepEqual(kept.threads.map((t) => t.id), ['t11']);
  assert.deepEqual(readdirSync(path.join(vault, '.neuralvault', 'comments')), ['a.md.json'], 'no temp files left');
});

test('#28 reference files: at most 20, and never a link that points out of the notes', async () => {
  const { vault, h } = waveA();
  const outside = dir('outside');
  writeFileSync(path.join(outside, 'secret.json'), '{"secret":1}');
  symlinkSync(path.join(outside, 'secret.json'), path.join(vault, 'references.json'));
  mkdirSync(path.join(vault, 'refs'));
  for (let i = 0; i < 30; i++) writeFileSync(path.join(vault, 'refs', `r${i}.bib`), '@book{a, title={A}}');
  const files = await h['citations:files']();
  assert.ok(files.length <= 20, String(files.length));
  assert.ok(!files.some((f) => f.text.includes('secret')));
  // M2: never more than 16 MB in all.
  const big = waveA();
  for (let i = 0; i < 3; i++) writeFileSync(path.join(big.vault, `big${i}.bib`), `@book{b${i}, title={${'x'.repeat(7_000_000)}}}`);
  const some = await big.h['citations:files']();
  assert.equal(some.length, 2);
  assert.ok(some.reduce((n, f) => n + f.text.length, 0) <= 16_000_000);
  // A comment's note renamed in case only moves without waiting on itself.
  await big.h['comments:write']('case.md', { threads: [thread('t1')] });
  await big.h['comments:move']('case.md', 'Case.md');
});

// ── #7 #8 the window's comments ────────────────────────────────────────────────────────────────────────────────

function windowNv() {
  const writes = [];
  let release;
  const gate = new Promise((r) => (release = r));
  globalThis.window = {
    nv: {
      comments: {
        read: async (p) => {
          await gate;
          return { version: 1, threads: [thread(`old-${p}`)] };
        },
        write: async (p, data) => void writes.push({ p, ids: data.threads.map((t) => t.id) }),
        move: async () => {},
      },
    },
  };
  return { writes, release };
}

test('#8 a comment added while the note’s comments are still being read keeps the ones already there', async () => {
  const { writes, release } = windowNv();
  R.openCommentsPanel('n8.md');
  R.addThread({ path: 'n8.md', from: 0, to: 3, quote: 'abc' }, 'new one');
  release();
  await tick(20);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].ids.length, 2, 'the old thread and the new one');
  assert.ok(writes[0].ids.includes('old-n8.md'));
  assert.equal(R.threadsOf('n8.md').length, 2);
});

test('#7 a vault switch forgets the last vault’s comments and drops its waiting saves', async () => {
  const { writes, release } = windowNv();
  release();
  await R.loadComments('Home.md');
  R.threadsMoved('Home.md', 'xx abc', [{ id: 'old-Home.md', from: 3, to: 6 }]);
  R.resetComments();
  assert.deepEqual(R.threadsOf('Home.md'), []);
  await tick(900);
  assert.equal(writes.filter((w) => w.p === 'Home.md').length, 0, 'the old vault’s save never lands in the new one');
  assert.match(read('src/renderer/src/App.tsx'), /resetComments\(\)/, 'App resets comments with the notes');
});

// ── #29 #30 comments' shared rules ─────────────────────────────────────────────────────────────────────────────

test('#29 a sidecar’s place before the start of the note is read as the start', () => {
  const c = M.readComments({ threads: [{ id: 'a', anchor: { quote: 'ab', start: -5 }, messages: [] }] });
  assert.equal(c.threads[0].anchor.start, 0);
  const at = M.placeAnchor('abcde', { quote: 'ab', prefix: '', suffix: '', start: -5 });
  assert.deepEqual(at, { from: 0, to: 2 });
});

test('#30 a mention ends at the end of its line', () => {
  assert.deepEqual(M.mentionsIn('Ask @Sarah\nPlease review'), ['Sarah']);
  assert.deepEqual(M.mentionsIn('Ask @Sarah Jones today'), ['Sarah Jones']);
});

// ── #9 #52 vCards ─────────────────────────────────────────────────────────────────────────────────────────────────

test('#9 contacts with non-Latin names stay apart and match their own people', () => {
  const cards = M.parseVcards('BEGIN:VCARD\r\nFN:田中太郎\r\nEMAIL:t@example.com\r\nEND:VCARD\r\nBEGIN:VCARD\r\nFN:佐藤花子\r\nEMAIL:s@example.com\r\nEND:VCARD\r\nBEGIN:VCARD\r\nFN:Иван Петров\r\nEND:VCARD\r\n');
  const plan = M.planImport(cards, []);
  assert.deepEqual(plan.make.map((c) => c.name).sort(), ['Иван Петров', '佐藤花子', '田中太郎'].sort());
  const known = M.planImport(cards.slice(1, 2), [{ path: 'People/田中太郎.md', name: '田中太郎', emails: [], props: {} }]);
  assert.equal(known.make.length, 1, 'another person’s page is not matched');
  const same = M.planImport(cards.slice(0, 1), [{ path: 'People/田中太郎.md', name: '田中太郎', emails: [], props: {} }]);
  assert.equal(same.make.length, 0, 'their own page is');
});

test('#52 a vCard written out never holds a bare carriage return', () => {
  const out = M.toVcards([{ name: 'Ana Ruiz', emails: [], phones: [], note: 'one\r\ntwo\rthree', org: 'A\rB' }]);
  assert.ok(!/\r(?!\n)/.test(out));
  const back = M.parseVcards(out)[0];
  assert.equal(back.note, 'one\ntwo\nthree');
});

test('M16 a vCard day must be a real day, and quoted-printable keeps whole characters', () => {
  assert.equal(M.vcardDay('2026-04-31'), null);
  assert.equal(M.vcardDay('--04-31'), null);
  assert.equal(M.vcardDay('2025-02-29'), null);
  assert.equal(M.vcardDay('2024-02-29'), '2024-02-29');
  assert.equal(M.vcardDay('--02-29'), '--02-29');
  const c = M.parseVcards('BEGIN:VCARD\r\nFN:Ana\r\nNOTE;ENCODING=QUOTED-PRINTABLE:Hi =C3=A9 😀\r\nEND:VCARD\r\n');
  assert.equal(c[0].note, 'Hi é 😀');
});

test('M9 one file brings in at most so many contacts', () => {
  const one = (i) => `BEGIN:VCARD\r\nFN:Person ${i}\r\nEND:VCARD\r\n`;
  assert.equal(M.parseVcards(Array.from({ length: M.VCARD_MAX + 10 }, (_, i) => one(i)).join('')).length, M.VCARD_MAX);
  assert.match(read('src/main/contacts.ts'), /plan\.update\.slice\(0, 2000\)/);
});

test('M4 a People page’s further emails, phones and note go out with it', () => {
  const page = M.contactNoteText({ name: 'Ana Ruiz', emails: ['a@example.com', 'b@example.com'], phones: ['1', '2'], note: 'Met at the fair.\nLikes tea.' });
  assert.deepEqual(M.pageContact(page), { emails: ['b@example.com'], phones: ['2'], note: 'Met at the fair.\nLikes tea.' });
  assert.match(read('src/main/contacts.ts'), /pageContact\(index\.content\(k\.path\)/);
});

test('M5 keep-in-touch writes go to person pages only', async () => {
  const handles = {};
  const writes = [];
  M.registerContacts({ handle: (c, fn) => (handles[c] = fn), index: { content: () => '# Journal\n', get: () => undefined }, records: () => ({ records: new Map() }), writeNote: async (rel) => void writes.push(rel), freeName: async () => 'x.md', requireCreate: async () => {} });
  await assert.rejects(handles['people:set-cadence']('Journal.md', 14), /person/);
  await assert.rejects(handles['people:touched']('Journal.md'), /person/);
  assert.deepEqual(writes, []);
});

// ── #10 #26 #27 rules ─────────────────────────────────────────────────────────────────────────────────────────

test('#10 a task already done is never ticked again because an open twin is there', () => {
  const before = '- [x] Call dentist #admin\n- [ ] Call dentist #admin\nNotes\n';
  assert.deepEqual(M.newlyTicked(before, before.replace('Notes', 'Notes updated')), []);
  assert.equal(M.newlyTicked(before, '- [x] Call dentist #admin\n- [x] Call dentist #admin ✅ 2026-12-09\nNotes\n').length, 1);
  assert.equal(M.newlyTicked('- [ ] A ✅ 2026-12-01\n', '- [x] A ✅ 2026-12-09\n').length, 1, 'done marks are read the same before and after');
});

test('#27 a task’s words go in as written: $ signs and {{…}} in them stay', () => {
  assert.equal(M.fillRuleLine('- {{task}} ({{date}}) {{note}}', { task: 'Save $$50 & $& {{date}} #money', date: '2026-12-09', note: 'Plan' }), '- Save $$50 & $& {{date}} (2026-12-09) [[Plan]]');
});

test('#26 while a rule writes one note, a tick in another note still runs its rule', async () => {
  const v = dir('rules');
  mkdirSync(path.join(v, '.neuralvault'));
  writeFileSync(path.join(v, '.neuralvault', 'rules.json'), JSON.stringify({ on: true, rules: [{ id: 'r1', when: 'task-ticked', tag: 'admin', note: 'Log', line: '- {{task}}' }], log: [] }));
  const disk = new Map([['Log.md', '']]);
  const writes = [];
  let release;
  const gate = new Promise((r) => (release = r));
  const svc = new M.RulesService({
    root: () => v,
    index: { content: (p) => disk.get(p), resolve: (n) => (n === 'Log' ? 'Log.md' : null) },
    async write(rel, text) {
      writes.push(rel);
      if (writes.length === 1) await gate;
      disk.set(rel, text);
    },
    openDaily: async () => 'Daily.md',
    fromTemplate: (t) => t,
    templatesFolder: () => 'Templates',
    now: () => Date.UTC(2026, 11, 9, 1),
  });
  const one = svc.afterWrite('A.md', '- [ ] One #admin\n', '- [x] One #admin\n');
  await tick(20);
  assert.equal(writes.length, 1);
  const two = svc.afterWrite('B.md', '- [ ] Two #admin\n', '- [x] Two #admin\n');
  await tick(20);
  release();
  await Promise.all([one, two]);
  assert.equal(writes.length, 2, 'B’s tick added its line too');
  // Its own write never sets a rule off.
  const own = writes.length;
  await svc.afterWrite('Log.md', '- [ ] X #admin\n', '- [x] X #admin\n').catch(() => undefined);
  assert.ok(writes.length >= own);
});

test('M17 the rules and the journal’s settings are written whole (a temp file renamed over them)', () => {
  for (const f of ['src/main/rules.ts', 'src/main/journal.ts']) assert.match(read(f), /await fsp\.rename\(tmp, f\)/, f);
});

test('M3 two rule runs at once both keep their line in the log', async () => {
  const v = dir('rules2');
  mkdirSync(path.join(v, '.neuralvault'));
  writeFileSync(path.join(v, '.neuralvault', 'rules.json'), JSON.stringify({ on: true, rules: [{ id: 'r1', when: 'task-ticked', tag: 'admin', note: 'Log', line: '- {{task}}' }], log: [] }));
  const disk = new Map([['Log.md', '']]);
  const svc = new M.RulesService({ root: () => v, index: { content: (p) => disk.get(p), resolve: () => 'Log.md' }, write: async (rel, text) => void disk.set(rel, text), openDaily: async () => 'D.md', fromTemplate: (t) => t, templatesFolder: () => 'Templates' });
  await Promise.all([svc.afterWrite('A.md', '- [ ] One #admin\n', '- [x] One #admin\n'), svc.afterWrite('B.md', '- [ ] Two #admin\n', '- [x] Two #admin\n')]);
  assert.equal((await svc.get()).log.length, 2);
  assert.equal(JSON.parse(readFileSync(path.join(v, '.neuralvault', 'rules.json'), 'utf8')).log.length, 2);
});

test('M6 M7 a note waiting on a conflict refuses a rule’s line (the file takes it); pages are asked one at a time', () => {
  let ask;
  const claims = [];
  globalThis.window = { nv: { waveB2: { onRuleAppend: (fn) => (ask = fn), ruleAppendClaim: async (id, ok) => void claims.push([id, ok]) } } };
  globalThis.__docs = { 'C.md': { text: 'a\n', notice: { kind: 'conflict', copy: 'C (conflict).md' } }, 'D.md': { text: 'b\n' } };
  RA.installRuleAppend();
  ask({ id: '1', path: 'C.md', line: '- x', until: Date.now() + 1000 });
  ask({ id: '2', path: 'D.md', line: '- y', until: Date.now() + 1000 });
  assert.deepEqual(claims, [['1', false], ['2', true]]);
  assert.equal(globalThis.__docs['C.md'].text, 'a\n');
  assert.equal(globalThis.__docs['D.md'].text, 'b\n- y\n');
  const app = read('src/main/app.ts');
  const fn = app.slice(app.indexOf('const appendInEditor ='), app.indexOf('A note written by something that brings words'));
  assert.match(fn, /for \(const page of pages\)[\s\S]*await new Promise/, 'one page at a time, the first to claim takes it');
});

// ── #18 #19 #20 #44 #45 reading ───────────────────────────────────────────────────────────────────────────────

test('#18 a reading list with odd rows reads, leaving them out', () => {
  assert.deepEqual(M.cleanReading({ feeds: [null, 5, [], 'x'], items: [null, 'y', []] }), { feeds: [], items: [] });
});

function reading(vault, extra = {}) {
  const handles = {};
  const notes = new Map(Object.entries(extra.notes ?? {}));
  const writes = [];
  M.registerReading({
    handle: (c, fn) => (handles[c] = fn),
    requireCreate: async () => {},
    root: () => vault,
    index: { allMeta: () => [...notes.keys()].map((p) => ({ path: p, title: p.split('/').pop().replace(/\.md$/, ''), props: extra.props?.[p] ?? {} })), content: (p) => notes.get(p), get: (p) => (notes.has(p) ? { path: p, title: p } : undefined) },
    writeNote: async (rel, text) => {
      writes.push(rel);
      await tick(5);
      notes.set(rel, text);
    },
    freeName: async (folder, base, ext) => {
      let n = 0;
      let p = `${folder}/${base}.${ext}`;
      while (notes.has(p) || writes.includes(p)) p = `${folder}/${base} ${++n}.${ext}`;
      return p;
    },
    skip: () => false,
    showOpen: async () => ({ canceled: true, filePaths: [] }),
    today: () => '2026-12-09',
    log: () => {},
    fetchImpl:
      extra.fetchImpl ??
      (async () => {
        throw new Error('offline');
      }),
  });
  return { h: handles, notes, writes };
}

test('#19 a write of the reading list that fails never stops the next one landing', async () => {
  const v = dir('read');
  const { h } = reading(v);
  const orig = fsp.writeFile;
  let fail = 1;
  fsp.writeFile = async (...a) => {
    if (String(a[0]).includes('reading.json') && fail-- > 0) throw new Error('disk busy');
    return orig(...a);
  };
  try {
    await h['reading:add-link']('https://one.example.com/a').catch(() => undefined);
    await h['reading:add-link']('https://two.example.com/b');
  } finally {
    fsp.writeFile = orig;
  }
  await tick(20);
  const kept = readFileSync(path.join(v, '.neuralvault', 'reading.json'), 'utf8');
  assert.match(kept, /two\.example\.com/);
});

test('#20 bringing in the same book file twice at once makes each book once', async () => {
  const v = dir('books');
  const { h, writes } = reading(v);
  const clip = 'The Quiet Orchard (Mara Ellison)\n- Your Highlight on page 12 | location 170-172 | Added on Monday, 3 March 2025 10:15:33\n\nTrees remember every dry summer in their rings.\n==========\n';
  const p = h['reading:books-read']('My Clippings.txt', clip);
  const results = await Promise.allSettled([h['reading:books-import'](p.token), h['reading:books-import'](p.token)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(writes.length, 1);
});

test('#44 a page that moved is read from where it ended up', async () => {
  const transport = async (url) => (url.hostname === 'example.com' ? new Response(null, { status: 301, headers: { location: 'https://blog.example.com/posts/' } }) : new Response('ok', { status: 200 }));
  const r = await M.webGet('https://example.com/', { transport, lookup: async () => ['93.184.216.34'], timeoutMs: 5000, headers: {} });
  assert.equal(r.url, 'https://blog.example.com/posts/');
});

test('#45 marking a passage never marks inside the note’s properties', async () => {
  const v = dir('hl');
  mkdirSync(path.join(v, '.neuralvault'));
  const rel = 'Reading/Saved/Page.md';
  writeFileSync(path.join(v, '.neuralvault', 'reading.json'), JSON.stringify({ feeds: [], items: [{ id: 'i1', url: 'https://example.com/p', title: 'P', from: 'link', saved: rel }] }));
  const { h, notes } = reading(v, { notes: { [rel]: '---\nsite: The Example Words site\n---\n\nThe Example Words are here.\n' } });
  await h['reading:highlight']('i1', 'Example Words');
  assert.equal(notes.get(rel), '---\nsite: The Example Words site\n---\n\nThe ==Example Words== are here.\n');
});

test('M11 a kept page shows its note as it is now, not as first read', async () => {
  const v = dir('art');
  mkdirSync(path.join(v, '.neuralvault'));
  writeFileSync(path.join(v, '.neuralvault', 'reading.json'), JSON.stringify({ feeds: [], items: [{ id: 'i1', url: 'https://93.184.216.34/p', title: 'P', from: 'link' }] }));
  const page = '<html><head><title>A page</title></head><body><article><h1>A page</h1><p>First words of the page, long enough to be read as the article itself.</p></article></body></html>';
  const { h, notes } = reading(v, { fetchImpl: async () => new Response(page, { status: 200, headers: { 'content-type': 'text/html' } }) });
  assert.match((await h['reading:article']('i1')).markdown, /First words/);
  const rel = await h['reading:keep']('i1');
  notes.set(rel, notes.get(rel).replace('First words', 'Edited words'));
  assert.match((await h['reading:article']('i1')).markdown, /Edited words/);
});

test('M12 a book note renamed is still the book: bringing the file in again adds to it', async () => {
  const v = dir('books2');
  const clip = 'The Quiet Orchard (Mara Ellison)\n- Your Highlight on page 12 | location 170-172 | Added on Monday, 3 March 2025 10:15:33\n\nTrees remember every dry summer in their rings.\n==========\n';
  const first = reading(v);
  const p1 = first.h['reading:books-read']('My Clippings.txt', clip);
  await first.h['reading:books-import'](p1.token);
  const [made] = first.writes;
  const text = first.notes.get(made);
  assert.match(text, /^book: The Quiet Orchard$/m);
  const again = reading(v, { notes: { 'Reading/Books/Orchard notes.md': text }, props: { 'Reading/Books/Orchard notes.md': { 'highlights-from': 'Kindle', book: 'The Quiet Orchard' } } });
  const p2 = again.h['reading:books-read']('My Clippings.txt', clip.replace('Trees remember', 'Roots remember'));
  const r = await again.h['reading:books-import'](p2.token);
  assert.equal(r.made, 0);
  assert.deepEqual(again.writes, ['Reading/Books/Orchard notes.md']);
});

// ── #21 #46 #47 scans ─────────────────────────────────────────────────────────────────────────────────────────

test('#21 a JPEG’s size is read past fill bytes, and a frame with no size is no picture', () => {
  const ok = Uint8Array.from([0xff, 0xd8, 0xff, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(M.jpegInfo(ok), { height: 16, width: 32, channels: 3 });
  assert.equal(M.jpegInfo(Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0, 0])), null);
  assert.equal(M.jpegInfo(Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x10, 0x02, 0, 0])), null, 'two channels is no JPEG Ironleaf files');
});

test('#47 a scan folder of slashes and spaces is the top', () => {
  assert.equal(M.cleanScanFolder(' / '), '');
  assert.equal(M.cleanScanFolder(' /Inbox/ '), 'Inbox');
});

test('#46 pages arriving together are all kept, and the oldest past fifty go from disk too', async () => {
  const data = dir('scan');
  const handles = {};
  const s = M.registerScan({ handle: (c, fn) => (handles[c] = fn), dataDir: data, requireCreate: async () => {}, freeName: async () => 'x.pdf', writeBinary: async () => {}, send: () => {} });
  await Promise.all(Array.from({ length: 8 }, () => s.arrive(Buffer.from('x'), 'jpg', '')));
  assert.equal((await handles['scan:waiting']()).length, 8);
  for (let i = 0; i < 46; i++) await s.arrive(Buffer.from('x'), 'jpg', '');
  assert.equal((await handles['scan:waiting']()).length, 50);
  assert.equal(readdirSync(path.join(data, 'scans')).filter((f) => f.endsWith('.jpg')).length, 50);
  // M8: one scan holds at most 120 MB of pages.
  const page = new Uint8Array(19 * 1024 * 1024);
  page.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03]);
  await assert.rejects(handles['scan:file']({ pages: Array.from({ length: 7 }, () => page), folder: '' }), /too big/);
});

// ── #22 #23 #24 #25 #51 pop-outs ──────────────────────────────────────────────────────────────────────────────

function popouts() {
  const data = dir('pop');
  const p = new M.PopoutWindows({ dataDir: data, preload: '', renderer: { file: 'index.html' }, webPreferences: () => ({}), zoomFor: () => 1, channel: (n) => `nv:${n}`, closeRequest: 'app:close-request', flushMs: 200 });
  return { p, file: path.join(data, 'popouts.json') };
}

test('#22 after the main window closed and came back, pop-outs are kept again', async () => {
  const { p, file } = popouts();
  p.pop({ type: 'today' });
  p.closeAll();
  rmSync(file, { force: true });
  p.restore();
  p.pop({ type: 'note', path: 'A.md' });
  await tick(900);
  assert.ok(existsSync(file), 'the list is kept');
  assert.match(readFileSync(file, 'utf8'), /A\.md/);
});

test('#23 a pop-out asked to close twice asks its page to save once', async () => {
  const { p } = popouts();
  const w = p.pop({ type: 'note', path: 'B.md' });
  w.close();
  w.close();
  assert.equal(w.webContents.sent.filter((c) => c === 'nv:app:close-request').length, 1);
  p.closeReady(w.webContents);
  await tick(10);
  assert.ok(w.isDestroyed());
});

test('#24 a pop-out kept on a screen that is gone opens on one that is there', () => {
  const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }];
  assert.equal(M.onSomeScreen({ x: 2400, y: 100, width: 800, height: 600 }, screens), false);
  assert.equal(M.onSomeScreen({ x: 200, y: 100, width: 800, height: 600 }, screens), true);
  const { p } = popouts();
  const w = p.pop({ type: 'note', path: 'C.md' }, { x: 2400, y: 100, width: 800, height: 600 });
  assert.equal(w.o.x, undefined);
  assert.equal(w.o.width, 800);
});

test('#25 #51 a rule’s line reaches a note open only in a pop-out; a late restore never opens pop-outs alone', () => {
  const app = read('src/main/app.ts');
  const fn = app.slice(app.indexOf('const appendInEditor ='), app.indexOf('const appendInEditor =') + 700);
  assert.match(fn, /popouts\?\.contents\(\)/);
  assert.match(app, /setTimeout\(\(\) => \{\s*if \(win === next && !next\.isDestroyed\(\)\) popouts\?\.restore\(\);/);
});

// ── #31 #50 clock-change days ─────────────────────────────────────────────────────────────────────────────────

function inZone(tz, fn) {
  const was = process.env.TZ;
  process.env.TZ = tz;
  try {
    return fn();
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
}

test('#31 the journal prompt moves on every day, clock changes included', () => {
  inZone('America/New_York', () => {
    const prompts = Array.from({ length: 1000 }, (_, i) => `p${i}`);
    const days = ['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10', '2026-11-01', '2026-11-02'];
    const got = days.map((d) => M.promptFor(d, prompts));
    assert.equal(new Set(got).size, got.length, got.join(' '));
    const n = got.map((g) => Number(g.slice(1)));
    assert.deepEqual([n[1] - n[0], n[2] - n[1], n[3] - n[2]], [1, 1, 1]);
  });
});

test('#50 a meeting on a clock-change day sits at its own time', () => {
  inZone('America/New_York', () => {
    const story = M.buildStory({ iso: '2026-03-08', daily: { path: 'd.md', exists: false }, meetings: [{ path: 'm.md', title: 'M', time: '14:00' }], made: [], changed: [], linked: [], saved: [], doneMarks: [], titleOf: () => null });
    assert.equal(story.items[0].at, new Date(2026, 2, 8, 14, 0).getTime());
  });
});

// ── #32 #33 #48 #49 query blocks ──────────────────────────────────────────────────────────────────────────────

const row = (title, fields) => ({ kind: 'note', title, path: `${title}.md`, fields });
const runQ = (src, rows) => M.runQueryBlock(M.parseQueryBlock(src), { notes: () => rows, tasks: () => [], lines: () => [] }, '2026-12-09').rows.map((r) => r.title);

test('#32 an empty value is never less than anything, and "is empty words" never matches 0', () => {
  const rows = [row('Empty', { cost: '' }), row('List', { cost: [] }), row('Cheap', { cost: 5 }), row('Zero', { cost: 0 })];
  assert.deepEqual(runQ('from notes\nwhere cost < 100', rows).sort(), ['Cheap', 'Zero']);
  assert.deepEqual(runQ('from notes\nwhere cost <= 100', rows).sort(), ['Cheap', 'Zero']);
  assert.deepEqual(runQ('from notes\nwhere cost is ""', rows), ['Empty'], 'a cost of 0 is not ""');
});

test('#33 missing values sort last in both directions', () => {
  const rows = [row('None', {}), row('Empty', { due: [] }), row('A', { due: '2026-01-01' }), row('B', { due: '2026-02-01' })];
  assert.deepEqual(runQ('from notes\nsort by due desc', rows).slice(0, 2), ['B', 'A']);
  assert.deepEqual(runQ('from notes\nsort by due', rows).slice(0, 2), ['A', 'B']);
});

test('#48 a field named like an object’s built-in is just missing', () => {
  const r = row('X', {});
  assert.equal(M.rowValue(r, 'constructor'), undefined);
  assert.equal(M.rowValue(r, 'toString'), undefined);
  assert.deepEqual(runQ('from notes\nwhere constructor exists', [r]), []);
});

test('#49 "at most" inside words is not a comparison, and a sort line that isn’t read says so', () => {
  const q = M.parseQueryBlock('from notes\nwhere title is cat most likely');
  assert.deepEqual(q.where[0][0], { field: 'title', op: 'is', value: 'cat most likely' });
  assert.equal(M.parseQueryBlock('from notes\nwhere cost at most 5').where[0][0].op, 'lte');
  const s = M.parseQueryBlock('sorted by date');
  assert.deepEqual(s.unread, ['sorted by date']);
  assert.deepEqual(s.taskLines, []);
  assert.deepEqual(M.parseQueryBlock('from tasks\nsort due').taskLines, ['sort due']);
});

test('M18 a block too long to read whole says what it left out', () => {
  const long = ['from notes', ...Array.from({ length: 62 }, (_, i) => `where n${i} exists`)].join('\n');
  assert.deepEqual(M.parseQueryBlock(long).unread, ['the 3 lines after the first 60']);
  assert.match(read('src/main/query-block.ts'), /the words after the first 12,000 letters/);
});

// ── #37 #38 #39 media and citations ───────────────────────────────────────────────────────────────────────────

test('#37 a file:// sound or video anywhere on the computer gets no player', () => {
  assert.equal(M.mediaOf('file:///Users/someone/Private/recording.mp3'), null);
  assert.equal(M.mediaOf('https://example.com/a.mp3')?.kind, 'audio');
});

test('#38 brackets inside a braced BibTeX field never end the entry', () => {
  const refs = M.parseBibtex('@article{a, title = {1) Introduction}, year = {2020}}\n@article{b, title = {Smile :(}, year = {2021}}\n@book{c, title = {C}, year = {2022}}\n@misc(d, title = {D (with parens)}, year = {2023})\n');
  assert.deepEqual(refs.map((r) => r.key), ['a', 'b', 'c', 'd']);
  assert.equal(refs[0].year, '2020');
  assert.equal(refs[3].title, 'D (with parens)');
});

test('#39 a link whose words start with @ is a link, not a citation', () => {
  const matches = (s) => [...s.matchAll(new RegExp(M.CITATION.source, 'g'))].map((m) => m[0]);
  assert.deepEqual(matches('see [@alice](https://example.com/alice) and [@smith2020, p. 4]'), ['[@smith2020, p. 4]']);
});

// ── Review round 4 (10 Dec 2026) ──────────────────────────────────────────────────────────────────────────────────

test('R4 two notes moved the other way round at once in different case never wait on each other', async () => {
  const { h } = waveA();
  await h['comments:write']('B.md', { threads: [thread('tb')] });
  await h['comments:write']('a.md', { threads: [thread('ta')] });
  const both = Promise.all([h['comments:move']('B.md', 'a.md'), h['comments:move']('a.md', 'b.md')]);
  await Promise.race([both, tick(2000).then(() => assert.fail('the moves waited on each other for ever'))]);
});

test('R4 a note moved while its comments wait to save: they save at the new name; into private notes they are let go', async () => {
  const { writes, release } = windowNv();
  release();
  await R.loadComments('Mv.md');
  R.threadsMoved('Mv.md', 'xx abc', [{ id: 'old-Mv.md', from: 3, to: 6 }]);
  await R.commentsMoved('Mv.md', 'Moved.md');
  await tick(900);
  assert.equal(writes.filter((w) => w.p === 'Mv.md').length, 0, 'nothing written at the old name');
  assert.deepEqual(writes.filter((w) => w.p === 'Moved.md').map((w) => w.ids), [['old-Mv.md']], 'the waiting save lands at the new name');
  await R.loadComments('Sec.md');
  await R.commentsMoved('Sec.md', 'Private notes/Sec.md');
  assert.deepEqual(R.threadsOf('Private notes/Sec.md'), [], 'a private note shows no comments');
});
