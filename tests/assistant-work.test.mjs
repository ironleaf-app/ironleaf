// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const temp = mkdtempSync(path.join(tmpdir(), 'assistant-work-'));
const root = fileURLToPath(new URL('..', import.meta.url));
let engine, source, AssistantWork;

before(async () => {
  const entry = path.join(temp, 'entry.ts');
  await writeFile(entry, ['shared/assistant-work', 'main/assistant-source', 'main/assistant-work'].map((file, index) =>
    'export * as m' + index + ' from ' + JSON.stringify(path.join(root, 'src', file + '.ts')) + ';').join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(temp, 'engine.mjs'), format: 'esm' }, logLevel: 'silent' });
  const { m0, m1, m2 } = await import(pathToFileURL(path.join(temp, 'engine.mjs')).href);
  engine = m0;
  source = m1;
  AssistantWork = m2.AssistantWork;
});
after(() => rm(temp, { recursive: true, force: true }));

const report = (answer, time = '15:09:06') =>
  '# Cron Job: Lab overview\n**Run Time:** 2026-12-10 ' + time + '\n\n## Prompt\nPrivate instructions\n\n## Response\n' + answer;

test('reads only the last response and skips silent runs', () => {
  assert.equal(engine.parseReport('## Response\nfirst\n## Response\nlast').answer, 'last');
  for (const text of ['nothing', report('  '), report('[SILENT] no change'), report('first\n## Response\n[SILENT]')]) {
    assert.equal(engine.parseReport(text), null);
  }
  assert.equal(engine.parseReport(report('done')).at.getHours(), 15);
});

test('mentions use whole words, short years and capitalised initials', () => {
  for (const [text, group] of [['LP27', 'lp2027'], ['LP 2027', 'lp-2027'], ['Perth AV', 'av-perth'],
    ['General Coffee List', 'gcl'], ['Lantern Parade 2027', 'lp-2027']]) assert.equal(engine.mentions(text, group), true, text);
  for (const [text, group] of [['BLP27', 'lp2027'], ['LP270', 'lp2027'], ['Perth Avenue', 'av-perth'],
    ['Perth has a long agenda before AV', 'av-perth'], ['general coffee list', 'gcl'],
    ['General Coffee Listing Extra', 'gclex']]) assert.equal(engine.mentions(text, group), false, text);
});

test('joins project folders and keeps only current updates and asks above Older', () => {
  const file = (path, hash, text) => ({ path, hash, text, mtime: 1 });
  const work = engine.buildWork([
    file('work/lab/lp2027/a.md', 'one', 'First file'),
    file('work/lab/lp-2027/b.md', 'two', 'Second file'),
    file('work/lab/lp-2027/c.md', 'two', 'Second file'),
    file('cron/output/brief/a.md', 'three', report('- **LP27 budget review**\n  - Needs you: Check draft', '14:00:00')),
    file('cron/output/brief/b.md', 'four', report('- **LP27 budget review**\n  - Asked of you: Check final')),
  ], [{ path: 'Projects/LP 2027', project: true }, { path: 'Projects/Other', project: true }], 0);
  const project = work.groups.find(group => group.name !== 'Reports');
  assert.equal(work.groups.length, 2);
  assert.equal(project.files, 2);
  assert.equal(project.updates, 2);
  assert.deepEqual(project.suggested, ['Projects/LP 2027']);
  assert.equal(project.place, 'Projects/LP 2027');
  assert.deepEqual(work.requests.map(request => request.words), ['Check final']);
  assert.match(work.notes.find(note => note.path.endsWith('/Updates.md')).words, /Check final[\s\S]*## Older[\s\S]*Check draft/);
  assert.equal(work.notes.filter(note => note.path.includes('/Reports/')).length, 1);
});

test('a mixed list goes item by item, and an ordinary folder name is no match', () => {
  const file = (path, hash, text) => ({ path, hash, text, mtime: 1 });
  const work = engine.buildWork([
    file('work/lab/shop-fit/a.md', 'one', 'x'), file('work/lab/logs/b.md', 'two', 'y'),
    file('cron/output/mail/a.md', 'three', report('1. Sam Lee (mail) — the Shop Fit quote is in\n2. Ana Ruiz (chat) — send the logs please')),
  ], [], 0);
  const by = name => work.groups.find(group => group.name === name);
  assert.equal(by('Shop Fit').updates, 1);
  assert.equal(by('Logs').updates, 0);
  const note = work.notes.find(item => item.path.endsWith('Shop Fit/Updates.md')).words;
  assert.match(note, /Sam Lee/);
  assert.doesNotMatch(note, /Ana Ruiz/);
});

test('makes assistant markdown inert and counts secrets', () => {
  const safe = engine.safeWords([
    '---', 'sensitivity: open', '---', '- [x] item', '![chart](https://sample.invalid/chart.png)',
    '![[photo.png]]', '[[note|words]]', '[locked](secret:abcdefgh)', '<img src="a">',
    '```js', 'keep these words', '```', 'Password: Cobalt!Pebble72', 'contact@sample.invalid',
  ].join('\n'));
  assert.equal(safe.secrets, 1);
  assert.doesNotMatch(safe.words, /sensitivity|\[x\]|\[\[|secret:|<img|```js|Cobalt!Pebble72/);
  assert.match(safe.words, /- item\nchart\nphoto\.png\nwords/);
  assert.match(safe.words, /```text\nkeep these words/);
  assert.match(safe.words, /Password: \[left out\]/);
});

test('refuses unsafe SSH addresses and folders before starting SSH', async () => {
  for (const address of ['-user@machine', 'user@machine -v', 'user@machine;true', 'user@$(true)', 'user@machine\n', 'a b']) {
    await assert.rejects(source.list({ from: 'ssh', address, folder: '~/.hermes' }), /name@computer/);
    await assert.rejects(source.read({ from: 'ssh', address, folder: '~/.hermes' }, 'hermes', ['work/a/b.md']), /name@computer/);
  }
  for (const folder of ['', 'notes', '../x', '~/a/../b', '~/a;true', '~/$(true)', '~/a`b`', '~/a\nb', '~/a\\b', '/x/~y', '~/a"b']) {
    assert.equal(source.validRemoteFolder(folder), false, JSON.stringify(folder));
    await assert.rejects(source.list({ from: 'ssh', address: 'tester@sample.invalid', folder }), /~\/folder/);
  }
  for (const folder of ['~', '~/.hermes', "~/bot's notes", '/srv/assistant output', '~/Écrits/2026']) assert.equal(source.validRemoteFolder(folder), true, folder);
  assert.equal(source.validSshAddress('studio'), true);
});

test('SSH commands quote the folder, are one line, and start sh whatever the login shell', () => {
  assert.equal(source.folderWord('~'), '"$HOME"');
  assert.equal(source.folderWord("~/bot's notes"), `"$HOME"/'bot'"'"'s notes'`);
  assert.equal(source.folderWord('/srv/out put'), "'/srv/out put'");
  assert.equal(source.shellQuote("it's"), `'it'\\''s'`);
  for (const script of [source.listScript("~/bot's notes"), source.readScript('~/.hermes', 'hermes'), source.readScript('/srv/out', 'folder')]) {
    assert.doesNotMatch(script, /\n/);
    // A backslash before a quote, or two together, would mean something else to fish inside quotes.
    assert.doesNotMatch(script, /\\'|\\\\/);
    assert.doesNotMatch(script, /-printf|realpath|base64 -w|stat -c %s --/);
    const command = source.sshCommand(script);
    assert.ok(command.startsWith("exec sh -c '"));
  }
  assert.match(source.listScript('~/x'), /-prune/);
  assert.match(source.listScript('~/x'), /-name node_modules/);
  assert.ok(source.sshOptions.includes('PermitLocalCommand=no'));
  assert.ok(source.sshOptions.includes('StrictHostKeyChecking=yes'));
  assert.deepEqual(source.afterStart('Welcome!\nironleaf-assistant-work-start:folder\n1 2 a.md\n'), { head: 'ironleaf-assistant-work-start:folder', lines: ['1 2 a.md', ''] });
  assert.equal(source.afterStart('motd only\n'), null);
});

test('only the computer names in the SSH settings are offered, and none is contacted', () => {
  const config = `
Host studio studio-copy *.invalid
  HostName = "studio-box.invalid"
  User maker
Host archive
Host ?wild * !neg
Match all
  User ignored
Host "quoted" -bad bad;name
`;
  assert.deepEqual(source.sshHosts(config), ['studio', 'studio-copy', 'archive', 'quoted']);
  assert.equal(source.discover, undefined);
  assert.equal(source.sshCandidates, undefined);
});

async function put(rel, words) {
  await mkdir(path.dirname(rel), { recursive: true });
  await writeFile(rel, words);
}

/** A stand-in for ssh: whatever the login shell says first, then the command run as a login shell would. */
async function fakeSsh(folder) {
  const ssh = path.join(folder, 'ssh');
  await writeFile(ssh, [
    '#!/bin/sh',
    'while [ "$1" != "--" ]; do shift; done',
    'shift 2',
    'echo "Last login: a while ago"',
    'HOME="$ASSISTANT_TEST_HOME" exec sh -c "$1"',
    '',
  ].join('\n'), { mode: 0o700 });
  const oldPath = process.env.PATH;
  process.env.PATH = folder + path.delimiter + oldPath;
  process.env.ASSISTANT_TEST_HOME = folder;
  return () => {
    process.env.PATH = oldPath;
    delete process.env.ASSISTANT_TEST_HOME;
  };
}

test('SSH uses fixed commands with file names on stdin', { skip: process.platform !== 'linux' }, async () => {
  const folder = await mkdtemp(path.join(temp, 'ssh-'));
  const rel = 'work/lab/plan $(ignored).md';
  await put(path.join(folder, '.hermes', rel), 'remote words');
  await put(path.join(folder, '.hermes', 'work/lab/node_modules/pkg/readme.md'), 'never');
  const restore = await fakeSsh(folder);
  try {
    const where = { from: 'ssh', address: 'tester@sample.invalid', folder: '~/.hermes' };
    const listing = await source.list(where);
    assert.equal(listing.layout, 'hermes');
    assert.deepEqual(listing.entries.map(entry => entry.path), [rel]);
    const bytes = await source.read(where, 'hermes', [rel, 'work/../outside.md']);
    assert.deepEqual([...bytes].map(([name, data]) => [name, data.toString()]), [[rel, 'remote words']]);
    // Hermes found from the home folder too.
    assert.equal((await source.list({ ...where, folder: '~' })).layout, 'hermes');
  } finally {
    restore();
  }
});

test('any folder on another computer: each folder inside is a group, a quote in its name is fine', { skip: process.platform !== 'linux' }, async () => {
  const folder = await mkdtemp(path.join(temp, 'ssh-any-'));
  const bot = path.join(folder, "bot's notes");
  await put(path.join(bot, 'research/plan.md'), 'A plan');
  await put(path.join(bot, 'top.md'), 'At the top');
  await put(path.join(bot, 'research/costs.xlsx'), 'cells');
  await put(path.join(bot, '.venv/lib/x.md'), 'never');
  await put(path.join(bot, 'build/out.md'), 'never');
  const restore = await fakeSsh(folder);
  try {
    const where = { from: 'ssh', address: 'tester@sample.invalid', folder: "~/bot's notes" };
    const listing = await source.list(where);
    assert.equal(listing.layout, 'folder');
    assert.deepEqual(listing.entries.map(entry => entry.path).sort(), ['research/costs.xlsx', 'research/plan.md', 'top.md']);
    assert.deepEqual(listing.workPaths, ['research']);
    const bytes = await source.read(where, 'folder', ['research/costs.xlsx', 'top.md', '../x.md', '.venv/lib/x.md']);
    assert.deepEqual([...bytes].map(([name, data]) => [name, data.toString()]).sort(), [['research/costs.xlsx', 'cells'], ['top.md', 'At the top']]);
    await assert.rejects(source.read(where, 'hermes', ['work/a/b.md']), /No assistant folder/);
    await assert.rejects(source.list({ ...where, folder: '~/missing' }), /No assistant folder/);
  } finally {
    restore();
  }
});

test('reads only the two Hermes trees and rejects escapes and symlinks', async () => {
  const folder = await mkdtemp(path.join(temp, 'source-'));
  const home = path.join(folder, '.hermes');
  await put(path.join(home, 'work/lab/one.md'), 'ok');
  await put(path.join(home, 'work/lab/.env'), 'private');
  await put(path.join(home, 'work/lab/tmp/ignored.md'), 'ignored');
  await put(path.join(home, 'work/lab/.venv/ignored.md'), 'ignored');
  await put(path.join(home, 'cron/output/job/a.md'), 'a');
  await put(path.join(folder, 'outside.md'), 'outside');
  await symlink(path.join(folder, 'outside.md'), path.join(home, 'work/lab/link.md'));
  await symlink(folder, path.join(home, 'work/lab/alias'), 'junction');
  const listing = await source.list({ from: 'folder', address: folder });
  assert.equal(listing.layout, 'hermes');
  assert.equal(listing.secretFiles, 1);
  assert.deepEqual(listing.entries.map(entry => entry.path).sort(), ['cron/output/job/a.md', 'work/lab/one.md']);
  const bytes = await source.read({ from: 'folder', address: home }, 'hermes', ['work/lab/one.md', 'work/lab/link.md',
    'work/lab/alias/outside.md', 'work/../../outside.md', 'work/lab\\..\\..\\outside.md', 'outside.md']);
  assert.deepEqual([...bytes].map(([name, data]) => [name, data.toString()]), [['work/lab/one.md', 'ok']]);
});

test('any folder on this PC is read as the work itself, hidden and program folders left out', async () => {
  const folder = await mkdtemp(path.join(temp, 'any-'));
  await put(path.join(folder, 'research/plan.md'), 'A plan');
  await put(path.join(folder, 'research/deep/more.md'), 'More');
  await put(path.join(folder, 'summary.md'), 'Summary');
  await put(path.join(folder, 'report.docx'), 'words');
  await put(path.join(folder, 'node_modules/pkg/readme.md'), 'never');
  await put(path.join(folder, '__pycache__/x.md'), 'never');
  await put(path.join(folder, '.git/notes.md'), 'never');
  await put(path.join(folder, 'research/picture.png'), 'png');
  const listing = await source.list({ from: 'folder', address: folder });
  assert.equal(listing.layout, 'folder');
  assert.deepEqual(listing.entries.map(entry => entry.path).sort(), ['report.docx', 'research/deep/more.md', 'research/plan.md', 'summary.md']);
  assert.equal(listing.otherKinds, 1);
  await assert.rejects(source.list({ from: 'folder', address: tmpdir().split(path.sep)[0] + path.sep }), /whole home folder/);
  await assert.rejects(source.list({ from: 'folder', address: path.join(folder, 'nowhere') }), /No assistant folder/);
});

/** A vault in memory (its notes) and on disk (its files), with the host's side of an import. */
async function vaultFor(folder, notes, projects = [], folders = [], folderLevels = {}) {
  const vault = path.join(folder, 'vault');
  const state = { inbox: '- [ ] Original\n', binned: [], levels: {}, folderLevels: { ...folderLevels } };
  const drop = (rel) => { for (const one of [...notes.keys()]) if (one === rel || one.startsWith(rel + '/')) { state.binned.push(one); notes.delete(one); } };
  const nearest = (rel) => {
    const parts = rel.split('/');
    for (let i = parts.length; i >= 1; i--) if (state.folderLevels[parts.slice(0, i).join('/')]) return state.folderLevels[parts.slice(0, i).join('/')];
    return 'open';
  };
  state.host = {
    dataDir: path.join(folder, 'data'), library: () => vault, projects: () => projects, folders: () => folders, files: () => [...notes.keys()],
    exists: rel => notes.has(rel), readText: rel => notes.get(rel) ?? null, writeText: (rel, words) => notes.set(rel, words),
    writeFile: (rel, bytes) => { notes.set(rel, bytes); return put(path.join(vault, rel), bytes); },
    move: async (from, to) => {
      assert.equal(notes.has(to), false);
      if (typeof notes.get(from) !== 'string') await put(path.join(vault, to), notes.get(from));
      notes.set(to, notes.get(from));
      notes.delete(from);
    },
    tidy: () => {},
    toBin: drop, filesUnder: under => [...notes.keys()].filter(rel => rel.startsWith(under + '/')),
    readInbox: () => state.inbox, writeInbox: text => { state.inbox = text; },
    folderLevel: rel => (rel ? nearest(rel) : 'open'),
    ownLevel: (kind, rel) => (kind === 'folder' ? state.folderLevels[rel] : state.levels[rel]) ?? null,
    setFolderLevel: (rel, level) => { if (level) state.folderLevels[rel] = level; else delete state.folderLevels[rel]; },
    setFileLevel: (rel, level) => { if (level) state.levels[rel] = level; else delete state.levels[rel]; },
  };
  return state;
}
const everything = (look, place = '') => ({
  lookId: look.lookId, items: Object.fromEntries(look.items.map(item => [item.id, place])), levels: {}, asks: true,
  remember: { places: Object.fromEntries(look.groups.map(group => [group.id, place])), skipped: [] },
});

test('repeat imports, changed notes, and undo use a per-vault ledger', async () => {
  const folder = await mkdtemp(path.join(temp, 'bring-'));
  const hermes = path.join(folder, '.hermes');
  const sourceNote = path.join(hermes, 'work/lab/lp2027/plan.md');
  await put(sourceNote, 'First plan');
  await put(path.join(hermes, 'cron/output/brief/one.md'), report('Needs you: Check the budget'));
  const notes = new Map();
  const vault = await vaultFor(folder, notes);
  let service = new AssistantWork(vault.host);
  const look = (days = 0) => service.look({ from: 'folder', address: hermes, name: 'Hermes' }, days);
  let choice = everything(await look());
  await assert.rejects(service.bring({ ...choice, items: { fake: '' } }), /Look for/);
  const first = service.bring(choice);
  await assert.rejects(service.bring(choice), /Wait/);
  assert.equal((await first).asks, 1);
  assert.equal((await first).notes, 2);
  assert.match(vault.inbox, /Check the budget — from your assistant Hermes/);
  const repeat = await service.bring(choice);
  assert.equal(repeat.notes + repeat.files + repeat.asks + repeat.moved, 0);
  service = new AssistantWork(vault.host);
  const preview = await look();
  assert.deepEqual(preview.items.map(item => item.state), ['here', 'here']);
  assert.equal(preview.skipped.already, 2);
  const status = await service.status();
  assert.deepEqual(status.last, await first);
  assert.deepEqual(status.remembered.known, [preview.assistant]);
  // What the test version before this one kept on disk still reads.
  const ledger = path.join(vault.host.dataDir, 'assistant-work.json');
  const old = JSON.parse(await readFile(ledger, 'utf8'));
  Object.values(old)[0].remembered = { assistant: preview.assistant, areas: ['lab'], levels: { lab: 'work' }, homes: {} };
  await writeFile(ledger, JSON.stringify(old));
  assert.deepEqual((await service.status()).remembered, { assistant: preview.assistant, known: [preview.assistant], places: {}, levels: {}, skipped: [], asks: true });

  const note = [...notes.keys()].find(rel => rel.endsWith('/plan.md'));
  await put(sourceNote, 'Second plan');
  const second = await look();
  assert.equal(second.items.find(item => item.name === 'plan').state, 'changed');
  assert.equal((await service.bring(everything(second))).notes, 1);
  assert.match(notes.get(note), /Second plan/);
  service = new AssistantWork(vault.host);
  assert.equal((await service.undo()).removed, 1);
  assert.match(notes.get(note), /First plan/);
  notes.set(note, 'Edited by me');
  choice = everything(await look());
  await service.bring(choice);
  assert.equal(notes.get(note), 'Edited by me');
  const newer = note.replace('.md', ' (newer).md');
  assert.match(notes.get(newer), /Second plan/);
  assert.equal((await service.bring(choice)).notes, 0);
  assert.equal((await service.undo()).removed, 1);
  assert.deepEqual(vault.binned, [newer]);
  assert.equal(notes.get(note), 'Edited by me');
  assert.equal((await service.status()).canUndo, false);
});

test('things go in the folder chosen, move when it changes, and are found where the person put them', async () => {
  const folder = await mkdtemp(path.join(temp, 'place-'));
  const hermes = path.join(folder, '.hermes');
  await put(path.join(hermes, 'work/lab/lp2027/plan.md'), 'The plan');
  await put(path.join(hermes, 'work/lab/lp2027/costs.xlsx'), 'cells');
  const home = 'Work/Projects/LP 2027';
  const notes = new Map([[home + '/LP 2027.md', 'Its page'], [home + '/plan.md', 'My own plan']]);
  const vault = await vaultFor(folder, notes, [{ path: home + '/LP 2027.md', name: 'LP 2027' }], ['Work', 'Work/Projects', home, 'Home', 'Private notes', 'Assistant work']);
  const service = new AssistantWork(vault.host);
  const look = (days = 0) => service.look({ from: 'folder', address: hermes, name: 'Hermes' }, days);

  // Decided later at first, then put in its project: the note moves, the person's own file of that name stays.
  await service.bring(everything(await look()));
  const loose = [...notes.keys()].filter(rel => rel.startsWith('Assistant work/'));
  assert.equal(loose.length, 2);
  let seen = await look();
  assert.deepEqual(seen.places, [{ path: 'Work', project: false, level: 'open' }, { path: 'Work/Projects', project: false, level: 'open' }, { path: home, project: true, level: 'open' }, { path: 'Home', project: false, level: 'open' }]);
  assert.equal(seen.groups[0].place, '');
  const moved = await service.bring(everything(seen, 'work/projects/lp 2027'));
  assert.deepEqual([moved.notes, moved.files, moved.moved], [0, 0, 2]);
  assert.deepEqual(moved.places, [{ path: home, count: 2 }]);
  assert.equal(notes.get(home + '/plan.md'), 'My own plan');
  assert.match(notes.get(home + '/plan (2).md'), /project: "\[\[LP 2027\]\]"\nsensitivity: work\n[\s\S]*The plan/);
  assert.ok(notes.has(home + '/costs.xlsx'));
  assert.equal(vault.levels[home + '/costs.xlsx'], 'work');
  seen = await look();
  assert.equal(seen.groups[0].place, home);
  assert.deepEqual(seen.items.map(item => item.state), ['here', 'here']);

  // Undo puts both back, as they were.
  assert.deepEqual(await service.undo(), { removed: 2, kept: 0 });
  assert.deepEqual([...notes.keys()].filter(rel => rel.startsWith('Assistant work/')).sort(), loose.sort());
  assert.doesNotMatch(notes.get(loose.find(rel => rel.endsWith('.md'))), /project:/);

  // Moved by hand, it is known there: nothing is brought in twice, and it's the place offered.
  for (const rel of loose) {
    notes.set('Home/' + path.posix.basename(rel), notes.get(rel));
    notes.delete(rel);
    if (rel.endsWith('.xlsx')) await put(path.join(folder, 'vault/Home/costs.xlsx'), Buffer.from('cells'));
  }
  await put(path.join(hermes, 'work/lab/lp2027/more.md'), 'More');
  seen = await look();
  assert.deepEqual(seen.items.map(item => [item.name, item.state, item.at]).sort(), [['costs.xlsx', 'here', 'Home/costs.xlsx'], ['more', 'new', ''], ['plan', 'here', 'Home/plan.md']]);
  assert.equal(seen.groups[0].suggested[0], 'Home');

  // A new folder is fine; a hidden or private one is not.
  const more = seen.items.find(item => item.name === 'more').id;
  for (const bad of ['.secret', 'Private notes/x', 'Home/../x']) await assert.rejects(service.bring({ ...everything(seen), items: { [more]: bad } }), /can’t be used/);
  await service.bring({ ...everything(seen), items: { [more]: 'Home/New' } });
  assert.ok(notes.has('Home/New/more.md'));
  assert.deepEqual(await service.undo(), { removed: 1, kept: 0 });
  assert.deepEqual(vault.binned, ['Home/New/more.md']);
});

test('undo removes unchanged Inbox lines and keeps edited files and tasks', async () => {
  const folder = await mkdtemp(path.join(temp, 'undo-'));
  const bot = path.join(folder, 'assistant');
  await put(path.join(bot, 'work/lab/lp2027/plan.md'), 'First plan');
  await put(path.join(bot, 'cron/output/brief/one.md'), report('Needs you: First ask\nAction for you: Second ask'));
  const notes = new Map();
  const vault = await vaultFor(folder, notes);
  const service = new AssistantWork(vault.host);
  const look = await service.look({ from: 'folder', address: bot, name: 'Hermes' }, 0);
  assert.equal(Object.values(look.asks).reduce((sum, n) => sum + n, 0), 2);
  assert.equal((await service.bring({ ...everything(look), items: {}, asks: true })).asks, 0);
  await service.bring(everything(await service.look({ from: 'folder', address: bot, name: 'Hermes' }, 0)));
  const note = [...notes.keys()].find(rel => rel.endsWith('/plan.md'));
  notes.set(note, 'My edit');
  vault.inbox = vault.inbox.replace('- [ ] First ask', '- [x] First ask');
  const undone = await service.undo();
  assert.equal(undone.kept, 2);
  assert.equal(notes.get(note), 'My edit');
  assert.equal(vault.inbox, '- [ ] Original\n- [x] First ask — from your assistant Hermes\n');
});

test('places: a folder of its name is sure, two alike are only suggested', () => {
  const places = ['Work/Projects/Lantern Parade 2027 River', 'Work/Projects/Lantern Parade 2027 Hill', 'Work/Projects/Roof repair', 'Home'].map(one => ({ path: one, project: one.startsWith('Work') }));
  const two = engine.rankPlaces(['lp2027'], 'lab', '', places);
  assert.equal(two.length, 2);
  assert.equal(engine.surePlace(two), '');
  assert.equal(engine.surePlace(engine.rankPlaces(['roof-repair'], 'lab', '', places)), 'Work/Projects/Roof repair');
  assert.deepEqual(engine.rankPlaces(['Reports'], 'home', '', places).map(one => one.path), ['Home']);
  assert.deepEqual(engine.rankPlaces(['Reports'], 'lab', 'the roof repair quote', places).map(one => one.path), ['Work/Projects/Roof repair']);
});

test('safe names lose leading dots, and vault paths stay well under the Windows limit', () => {
  assert.equal(engine.safeName('..hidden'), 'hidden');
  assert.equal(engine.safeName('.env'), 'env');
  assert.equal(engine.safeName(' . ./x'), 'x');
  assert.equal(engine.safeName('...'), 'Untitled');
  assert.equal(engine.safeName('con'), '_con');
  assert.ok(engine.safeName('a'.repeat(300)).length <= 80);
  const long = 'Assistant work/' + 'Bot '.repeat(20) + '/' + 'Group '.repeat(20) + '/Files/' + 'name '.repeat(40) + 'end.xlsx';
  const fitted = engine.fitPath(long);
  assert.ok(fitted.length <= engine.MAX_PATH, String(fitted.length));
  assert.match(fitted, /^Assistant work\/.*\.xlsx$/);
  assert.equal(engine.fitPath('Short/path.md'), 'Short/path.md');
  const work = engine.buildWork([{ path: '..odd/.dotted.md', hash: 'h', text: 'x', mtime: 1 }, { path: 'g/' + 'n'.repeat(200) + '.md', hash: 'i', text: 'y', mtime: 1 }], [], 0, [], 'folder');
  assert.ok(work.notes.every(note => !note.path.split('/').some(part => part.startsWith('.')) && note.path.length <= engine.MAX_PATH), JSON.stringify(work.notes.map(n => n.path)));
});

test('levels: never below the folder, nothing written when the folder says it', () => {
  assert.equal(engine.levelAbove('work', 'open'), 'work');
  assert.equal(engine.levelAbove('open', 'open'), null);
  assert.equal(engine.levelAbove('work', 'health'), null);
  assert.equal(engine.levelAbove('personal', 'health'), null);
  assert.equal(engine.levelAbove('health', 'work'), 'health');
  assert.equal(engine.levelIn('open', 'family'), 'family');
  assert.equal(engine.isAssistantLine('- [ ] Check — from Hermes'), true);
  assert.equal(engine.isAssistantLine('- [ ] Check — from your assistant Research bot'), true);
  assert.equal(engine.isAssistantLine('- [ ] Check with Sam'), false);
});

test('the Updates note only gains entries: a shorter look takes nothing away, edits stay', () => {
  const entry = (lead, when, older = false) => ({ head: '### ' + lead + '\n\n' + when, text: '### ' + lead + '\n\n' + when + '\n\nAbout ' + lead, time: engine.parseWhen(when), older });
  assert.equal(new Date(engine.parseWhen('10 Dec 2026, 3:09 pm')).getHours(), 15);
  assert.equal(new Date(engine.parseWhen('3 Sept 2026, 12:05 am')).getMonth(), 8);
  assert.ok(Number.isNaN(engine.parseWhen('not a time')));
  const a = entry('Budget', '10 Dec 2026, 3:09 pm');
  const b = entry('Venue', '2 Dec 2026, 9:00 am');
  const c = entry('Old plan', '1 Nov 2026, 9:00 am', true);
  const note = '---\nfrom: "Bot"\n---\n\nMy own line\n\n' + a.text + '\n\n' + b.text + '\n\n## Older\n\n' + c.text + '\n';
  // A 7-day look has only the newest one: nothing to add.
  assert.deepEqual(engine.mergeUpdates(note, [a]), { text: note, added: 0 });
  // A new one goes on top of the entries, a forgotten one in its place, an older one under Older; the person's line stays.
  const d = entry('Catering', '11 Dec 2026, 8:00 am');
  const e = entry('Permit', '5 Dec 2026, 8:00 am');
  const f = entry('Ancient', '1 Oct 2026, 8:00 am', true);
  const merged = engine.mergeUpdates(note, [d, a, e, b, c, f]);
  assert.equal(merged.added, 3);
  assert.match(merged.text, /My own line\n\n### Catering[\s\S]*### Budget[\s\S]*### Permit[\s\S]*### Venue[\s\S]*## Older\n\n### Old plan[\s\S]*### Ancient/);
  assert.equal(engine.mergeUpdates(merged.text, [d, e, f]).added, 0);
  assert.match(engine.mergeUpdates('Just words', [c]).text, /^Just words\n\n## Older\n\n### Old plan/);
  assert.equal(engine.mergeUpdates('a\r\nb', [a]).text.includes('\n### Budget') && engine.mergeUpdates('a\r\nb', [a]).text.includes('\r\n### Budget'), true);
});

test('any folder: groups from its folders, notes and files brought in, Office files not ticked by themselves', async () => {
  const folder = await mkdtemp(path.join(temp, 'generic-'));
  const bot = path.join(folder, 'bot output');
  await put(path.join(bot, 'research/plan.md'), 'A plan');
  await put(path.join(bot, 'research/data.csv'), 'a,b\n1,2\n');
  await put(path.join(bot, 'research/brief.docx'), 'docx bytes');
  await put(path.join(bot, 'summary.md'), 'Summary of the week');
  await put(path.join(bot, '.cache/hidden.md'), 'never');
  const notes = new Map();
  const vault = await vaultFor(folder, notes);
  const service = new AssistantWork(vault.host);
  const assistant = { from: 'folder', address: bot, name: 'Research bot' };
  const look = await service.look(assistant, 0);
  assert.deepEqual(look.assistant, assistant);
  assert.deepEqual(look.groups.map(group => group.name).sort(), ['Main folder', 'research']);
  assert.deepEqual(look.areas.map(area => area.name), ['']);
  const docx = look.items.find(item => item.name === 'brief.docx');
  assert.equal(docx.unchecked, true);
  assert.equal(docx.size, 10);
  assert.equal(look.items.find(item => item.name === 'data.csv').unchecked, false);
  assert.equal(look.unchecked, 1);
  await service.bring(everything(look));
  assert.deepEqual([...notes.keys()].sort(), [
    'Assistant work/Research bot/Main folder/summary.md',
    'Assistant work/Research bot/research/Files/brief.docx',
    'Assistant work/Research bot/research/Files/data.csv',
    'Assistant work/Research bot/research/plan.md',
  ]);
  assert.equal(notes.get('Assistant work/Research bot/research/Files/brief.docx').toString(), 'docx bytes');
  assert.match(notes.get('Assistant work/Research bot/research/plan.md'), /from: "Research bot"/);
  // The same folder reached under the same name is the same assistant: nothing twice.
  const again = await service.look({ ...assistant, address: bot + path.sep }, 0);
  assert.deepEqual(again.items.map(item => item.state), ['here', 'here', 'here', 'here']);
  assert.equal((await service.status()).remembered.known.length, 1);
  await assert.rejects(service.look({ ...assistant, name: '  ' }, 0), /name/);
  await assert.rejects(service.look({ from: 'folder', address: folder, name: 'Vault holder' }, 0), /your vault/);
});

test('privacy: an import never lowers a folder level, and undo takes away the levels it set', async () => {
  const folder = await mkdtemp(path.join(temp, 'levels-'));
  const bot = path.join(folder, 'bot');
  await put(path.join(bot, 'clinic/visit.md'), 'Visit notes');
  await put(path.join(bot, 'clinic/results.pdf'), 'pdf');
  await put(path.join(bot, 'shop/quote.md'), 'Quote');
  await put(path.join(bot, 'shop/costs.xlsx'), 'cells');
  const notes = new Map();
  const vault = await vaultFor(folder, notes, [], ['Health', 'Health/Clinic', 'Work'], { Health: 'health' });
  const service = new AssistantWork(vault.host);
  const look = await service.look({ from: 'folder', address: bot, name: 'Bot' }, 0);
  assert.deepEqual(look.places.map(place => [place.path, place.level]), [['Health', 'health'], ['Health/Clinic', 'health'], ['Work', 'open']]);
  assert.equal(look.looseLevel, 'open');
  const clinic = look.groups.find(group => group.name === 'clinic').id;
  const shop = look.groups.find(group => group.name === 'shop').id;
  const items = Object.fromEntries(look.items.map(item => [item.id, item.group === clinic ? 'Health/Clinic' : 'Work']));
  await service.bring({ ...everything(look), items, levels: { [clinic]: 'work', [shop]: 'personal' } });
  // In Health, Work-confidential would have lowered it: nothing is written and the folder's Health applies.
  assert.doesNotMatch(notes.get('Health/Clinic/visit.md'), /sensitivity:/);
  assert.equal(vault.levels['Health/Clinic/results.pdf'], undefined);
  // In an Open folder, Personal is written.
  assert.match(notes.get('Work/quote.md'), /sensitivity: personal/);
  assert.equal(vault.levels['Work/costs.xlsx'], 'personal');
  assert.deepEqual(vault.folderLevels, { Health: 'health' });
  assert.equal((await service.status()).canUndo, true);
  await service.undo();
  assert.equal(vault.levels['Work/costs.xlsx'], undefined);
  assert.deepEqual(vault.folderLevels, { Health: 'health' });

  // Left in Assistant work: the group's folder carries the level, and goes with undo.
  await service.bring({ ...everything(await service.look({ from: 'folder', address: bot, name: 'Bot' }, 0)), levels: { [clinic]: 'health' } });
  assert.equal(vault.folderLevels['Assistant work/Bot/clinic'], 'health');
  assert.equal(vault.folderLevels['Assistant work/Bot/shop'], 'work');
  assert.doesNotMatch(notes.get('Assistant work/Bot/clinic/visit.md'), /sensitivity:/);
  await service.undo();
  assert.deepEqual(vault.folderLevels, { Health: 'health' });
});

test('what the person removed comes back unticked as removed, not as new', async () => {
  const folder = await mkdtemp(path.join(temp, 'removed-'));
  const bot = path.join(folder, 'bot');
  await put(path.join(bot, 'ideas/one.md'), 'One');
  await put(path.join(bot, 'ideas/two.md'), 'Two');
  const notes = new Map();
  const vault = await vaultFor(folder, notes);
  const service = new AssistantWork(vault.host);
  const look = () => service.look({ from: 'folder', address: bot, name: 'Bot' }, 0);
  await service.bring(everything(await look()));
  notes.delete('Assistant work/Bot/ideas/one.md');
  const seen = await look();
  assert.deepEqual(seen.items.map(item => [item.name, item.state]).sort(), [['one', 'removed'], ['two', 'here']]);
  // Ticked by the person after all, it comes back.
  await service.bring({ ...everything(seen), items: { [seen.items.find(item => item.name === 'one').id]: '' } });
  assert.ok(notes.has('Assistant work/Bot/ideas/one.md'));
});

test('Updates: a new report is added to the note the person edited, never as a copy', async () => {
  const folder = await mkdtemp(path.join(temp, 'updates-'));
  const hermes = path.join(folder, '.hermes');
  await mkdir(path.join(hermes, 'work/lab/lp2027'), { recursive: true });
  await put(path.join(hermes, 'work/lab/lp2027/plan.md'), 'Plan');
  await put(path.join(hermes, 'cron/output/lp/a.md'), report('Asked of you: nothing\n\nLP27 budget is done', '09:00:00').replace('Lab overview', 'Lab LP27 budget'));
  const notes = new Map();
  const vault = await vaultFor(folder, notes);
  const service = new AssistantWork(vault.host);
  const look = () => service.look({ from: 'folder', address: hermes, name: 'Hermes' }, 0);
  await service.bring(everything(await look()));
  const updates = [...notes.keys()].find(rel => rel.endsWith('/Updates.md'));
  assert.ok(updates, [...notes.keys()].join());
  notes.set(updates, notes.get(updates) + '\nMy own note at the end\n');
  await put(path.join(hermes, 'cron/output/lp/b.md'), report('LP27 venue is booked', '18:00:00').replace('Lab overview', 'Lab LP27 venue'));
  const seen = await look();
  assert.equal(seen.items.find(item => item.kind === 'updates').state, 'changed');
  await service.bring(everything(seen));
  assert.equal([...notes.keys()].filter(rel => /\(newer/.test(rel)).length, 0);
  assert.match(notes.get(updates), /venue is booked[\s\S]*budget is done[\s\S]*My own note at the end/);
  assert.equal((await look()).items.find(item => item.kind === 'updates').state, 'here');
  await service.undo();
  assert.doesNotMatch(notes.get(updates), /venue/);
});
