// node --test tests/rules-safe-31.test.mjs — rules write safely and fire for every way a note is made (3.1 wave B2;
// src/main/rules.ts). A made-up vault in memory: a disk with fingerprints like the real guarded write, and a window
// that may have the note open with typing not yet saved.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-rules-safe-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/main/rules.ts'))};\nexport * from ${JSON.stringify(path.join(root, 'src/shared/rules.ts'))};\nexport { textVersion } from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

/** A vault: notes on disk, a guarded write (refused when the base isn't what is there), and an optional window. */
function vault(notes, rules, { window = null, beforeWrite = null } = {}) {
  const disk = new Map(Object.entries(notes));
  const writes = [];
  const dir = mkdtempSync(path.join(work, 'v-'));
  writeFileSync(path.join(dir, 'x'), '');
  const host = {
    root: () => dir,
    index: {
      content: (p) => disk.get(p),
      resolve: (n) => [...disk.keys()].find((k) => k.replace(/\.md$/i, '').toLowerCase() === n.toLowerCase()) ?? null,
    },
    async write(rel, text, base) {
      if (beforeWrite) await beforeWrite(rel, disk);
      const now = disk.get(rel);
      const expect = now === undefined ? null : M.textVersion(now);
      if (base !== undefined && base !== expect) throw new Error('That note changed just now somewhere else, so this change didn’t land. Try it again.');
      disk.set(rel, text);
      writes.push(rel);
    },
    openDaily: async () => 'Daily.md',
    fromTemplate: (t, title) => t.replace(/\{\{title\}\}/g, title),
    templatesFolder: () => 'Templates',
    now: () => Date.UTC(2026, 11, 9, 1),
    ...(window ? { appendInEditor: (rel, line) => window.claim(rel, line) } : {}),
  };
  const svc = new M.RulesService(host);
  return { svc, disk, writes, ready: svc.save({ on: true, rules }) };
}

/** The window as state/ruleAppend.ts runs it: a note open in a tab takes the line onto its own words. */
function windowWith(open) {
  return {
    open,
    async claim(rel, line) {
      if (!(rel in this.open)) return false;
      this.open[rel] = M.appendRuleLine(this.open[rel], line);
      return true;
    },
  };
}

const tickRule = { id: 'r1', when: 'task-ticked', tag: 'invoice', note: 'Money log', line: '- {{task}} ({{date}})' };

test('a note open with unsaved typing gets the line in the editor, the file untouched (no conflict, nothing lost)', async () => {
  const saved = '# Money log\n- Rent (2026-12-01)\n';
  const win = windowWith({ 'Money log.md': `${saved}- typing not saved yet` });
  const v = vault({ 'Money log.md': saved, 'Bakery.md': '- [ ] Send invoice #invoice\n' }, [tickRule], { window: win });
  await v.ready;
  await v.svc.afterWrite('Bakery.md', '- [ ] Send invoice #invoice\n', '- [x] Send invoice #invoice\n');
  assert.equal(win.open['Money log.md'], `${saved}- typing not saved yet\n- Send invoice (2026-12-09)\n`, 'the unsaved words stay, the line follows them');
  assert.equal(v.disk.get('Money log.md'), saved, 'the file waits for the editor’s own guarded save');
  assert.deepEqual(v.writes, []);
  const log = (await v.svc.get()).log;
  assert.match(log.at(-1).words, /Send invoice/);
});

test('not open in the window: the file gets the line through the guarded write', async () => {
  const v = vault({ 'Money log.md': '# Money log\n', 'Bakery.md': '' }, [tickRule], { window: windowWith({}) });
  await v.ready;
  await v.svc.afterWrite('Bakery.md', '- [ ] Send invoice #invoice', '- [x] Send invoice #invoice ✅ 2026-12-09');
  assert.equal(v.disk.get('Money log.md'), '# Money log\n- Send invoice (2026-12-09)\n');
});

test('a save landing between the rule’s read and its write is never overwritten: read again, then added', async () => {
  let raced = false;
  const v = vault({ 'Money log.md': '# Money log\n', 'Bakery.md': '' }, [tickRule], {
    beforeWrite: async (rel, disk) => {
      // The editor's save lands first, once (the person typed a line in Money log a moment ago).
      if (rel === 'Money log.md' && !raced) {
        raced = true;
        disk.set(rel, '# Money log\n- typed and saved\n');
      }
    },
  });
  await v.ready;
  await v.svc.afterWrite('Bakery.md', '- [ ] Send invoice #invoice', '- [x] Send invoice #invoice');
  assert.equal(v.disk.get('Money log.md'), '# Money log\n- typed and saved\n- Send invoice (2026-12-09)\n');
});

test('a button’s task goes the same safe way', async () => {
  const win = windowWith({ 'Home.md': '# Home\nhalf a senten' });
  const v = vault({ 'Home.md': '# Home\n' }, [], { window: win });
  await v.ready;
  assert.equal(await v.svc.addTask('Ring the plumber', 'Home'), 'Home.md');
  assert.equal(win.open['Home.md'], '# Home\nhalf a senten\n- [ ] Ring the plumber\n');
  assert.equal(v.disk.get('Home.md'), '# Home\n');
});

const madeRule = { id: 'r2', when: 'note-made', folder: 'Meetings', template: 'Meeting' };
const tpl = '---\ntype: meeting\nstatus: open\n---\n# {{title}}\n\n## Agenda\n\n## Actions\n';

test('an empty note made in the folder (New note, a link, a table row) gets the template', async () => {
  const v = vault({ 'Templates/Meeting.md': tpl, 'Meetings/Standup.md': '' }, [madeRule]);
  await v.ready;
  await v.svc.afterCreate('Meetings/Standup.md', 'made');
  assert.equal(v.disk.get('Meetings/Standup.md'), tpl.replace('{{title}}', 'Standup'));
});

test('a note that arrived with words (quick capture, phone, mail, bot) gets the template with its words kept under it', async () => {
  const captured = '---\ncaptured: 2026-12-09 10:00\nstatus: new\n---\n\nTalked about the bakery fit-out.\n';
  const v = vault({ 'Templates/Meeting.md': tpl, 'Meetings/Bakery.md': captured }, [madeRule]);
  await v.ready;
  await v.svc.afterCreate('Meetings/Bakery.md', 'arrived');
  const out = v.disk.get('Meetings/Bakery.md');
  assert.match(out, /^---\ntype: meeting\nstatus: new\ncaptured: 2026-12-09 10:00\n---\n/, 'the arrival’s properties win and join the template’s');
  assert.match(out, /# Bakery\n\n## Agenda\n\n## Actions\n\nTalked about the bakery fit-out\.\n$/);
});

test('a "made" note that already has words (made from a template or a link with words) is left alone', async () => {
  const v = vault({ 'Templates/Meeting.md': tpl, 'Meetings/Plan.md': '# Plan\nfrom another template\n' }, [madeRule]);
  await v.ready;
  await v.svc.afterCreate('Meetings/Plan.md', 'made');
  assert.equal(v.disk.get('Meetings/Plan.md'), '# Plan\nfrom another template\n');
  assert.deepEqual(v.writes, []);
});

test('other folders, templates, canvases and a rule switched off never fire', async () => {
  const v = vault({ 'Templates/Meeting.md': tpl, 'Notes/A.md': '', 'Meetings/b.canvas': '' }, [madeRule]);
  await v.ready;
  await v.svc.afterCreate('Notes/A.md', 'arrived');
  await v.svc.afterCreate('Templates/Meeting.md', 'made');
  await v.svc.afterCreate('Meetings/b.canvas', 'made');
  await v.svc.save({ on: false });
  v.disk.set('Meetings/C.md', '');
  await v.svc.afterCreate('Meetings/C.md', 'made');
  assert.deepEqual(v.writes, []);
});

test('imports, sync arrivals and restores never ask: only the make paths call the rule (wired in app.ts)', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(path.join(root, 'src/main/app.ts'), 'utf8');
  // note:create keeps its import guard; the New note / link door, mail-in, capture and assistants are wired.
  assert.match(app, /imported\?: unknown \} \| undefined\)\?\.imported !== true\) await rules\.afterCreate\(p\)/);
  assert.match(app, /if \(extension === '\.md'\) await rules\.afterCreate\(rel, 'made'\)/);
  assert.match(app, /await rules\.afterCreate\(landed\.path, 'arrived'\)/);
  assert.equal((app.match(/writeNote: \(rel, text\) => writeArrived\(rel, text\)/g) ?? []).length, 2, 'quick capture (and the phone) and the bots');
  assert.match(app, /if \(fresh && by !== 'restored'\) await rules\.afterCreate\(rel, 'arrived'\)/);
  // The watcher (sync arrivals) and note:write (imports' merges, restores) never call it.
  const watcher = app.slice(app.indexOf("handle('note:write'"), app.indexOf("handle('suggestions:list'"));
  assert.doesNotMatch(watcher, /afterCreate/);
});
