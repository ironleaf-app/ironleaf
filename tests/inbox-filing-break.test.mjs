// node --test tests/inbox-filing-break.test.mjs — trying to break the Inbox filing
// (shared/inbox-file.ts, main/life.ts inbox:file, inbox:undo-auto,
// views/InboxPage.tsx, state/noteTypes.ts write-first, state/docs.ts close hook).
// Not here to confirm it works: every test attacks it with invented captures on a
// real vault on disk. Each fault first fails, then proves its fix at the cause.
// When unsure, a capture stays where it is. Worst first.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-inbox-filing-break-'));
let F; // shared/inbox-file.ts
let S; // shared helpers (reminders, note-types, project-file, capture-flows, frontmatter, writeFirst)
let L; // main/life.ts
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const fEntry = path.join(work, 'fentry.ts');
  writeFileSync(fEntry, `export * from ${JSON.stringify(path.join(root, 'src/shared/inbox-file.ts'))};\n`);
  await build({ input: fEntry, platform: 'node', output: { file: path.join(work, 'f.mjs'), format: 'esm' }, logLevel: 'silent' });
  F = await import(pathToFileURL(path.join(work, 'f.mjs')).href);
  const sEntry = path.join(work, 'sentry.ts');
  writeFileSync(
    sEntry,
    [
      `export * as rem from ${JSON.stringify(path.join(root, 'src/shared/reminders.ts'))};`,
      `export * as nt from ${JSON.stringify(path.join(root, 'src/shared/note-types.ts'))};`,
      `export * as proj from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};`,
      `export * as flows from ${JSON.stringify(path.join(root, 'src/shared/capture-flows.ts'))};`,
      `export * as fm from ${JSON.stringify(path.join(root, 'src/shared/frontmatter.ts'))};`,
      `export * as wf from ${JSON.stringify(path.join(root, 'src/renderer/src/state/writeFirst.ts'))};`,
    ].join('\n'),
  );
  // writeFirst's dynamic import of actions is stood in for, the seam tests/save-docs.test.mjs names: the real
  // module pulls the window's asset imports with it, and only the pure marks are under test here.
  const actionsStub = path.join(work, 'actions-stub.ts');
  writeFileSync(actionsStub, 'export const trashPath = async () => false;\n');
  const stubActions = { name: 'stub-actions', resolveId: (id, importer) => (id === './actions' && importer?.endsWith('state/writeFirst.ts') ? actionsStub : null) };
  await build({ input: sEntry, platform: 'node', external: ['yaml'], plugins: [stubActions], output: { file: path.join(work, 's.mjs'), format: 'esm', inlineDynamicImports: true }, logLevel: 'silent' });
  const lEntry = path.join(work, 'lentry.ts');
  writeFileSync(lEntry, `export { registerLife } from ${JSON.stringify(path.join(root, 'src/main/life.ts'))};\n`);
  const stub = path.join(work, 'electron-stub.mjs');
  writeFileSync(stub, 'export const shell = {};\nexport default {};\n');
  await build({ input: lEntry, platform: 'node', external: ['yaml', /^node:/], plugins: [{ name: 'electron-stub', resolveId: (id) => (id === 'electron' ? stub : null) }], output: { file: path.join(work, 'l.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
  L = await import(pathToFileURL(path.join(work, 'l.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

// ── An invented vault on real files ──────────────────────────────────────────
// Shaped like a real one: an active project (no log yet), a finished project, a
// doc, a person-less vault (notes cover the person||note branch), a private note
// the vault never lists, one area. Never a real person's vault.
const HARBOUR = 'Projects/Harbour/Harbour.md';
const STORE = 'Projects/Store/Store.md';
const OVEN = 'Docs/Oven manual.md';
const AREAS = JSON.stringify({ version: 1, areas: [{ id: 'work', name: 'Work', folder: 'Work' }] });
const vaultFiles = () => ({
  'Inbox.md': '# Inbox\n\n## Captured\n\n- An old capture from before the update\n',
  [HARBOUR]: '---\ntype: project\nstatus: active\n---\n# Harbour fit-out\n\n## Summary\n\nThe cafe fit-out.\n\n## What\'s next\n\n- [ ] Chase the benchtop delivery\n',
  [STORE]: '---\ntype: project\nstatus: Done\n---\n# Studio upgrade\n\n## Summary\n\nDone last year.\n\n## What\'s next\n',
  [OVEN]: '# Oven manual\n\n## Notes\n\nDescale monthly.\n',
  'Private Notes/Diary.md': '# Diary\n\nNot for filing.\n',
  '.neuralvault/areas.json': AREAS,
});

function rig(files) {
  const dir = mkdtempSync(path.join(work, 'vault-'));
  const abs = (rel) => path.join(dir, ...rel.split('/'));
  const put = (rel, text) => {
    mkdirSync(path.dirname(abs(rel)), { recursive: true });
    writeFileSync(abs(rel), String(text));
  };
  for (const [rel, text] of Object.entries(files)) put(rel, text);
  const readDisk = (rel) => {
    try {
      return readFileSync(abs(rel), 'utf8');
    } catch {
      return null;
    }
  };
  const metas = new Map();
  const walk = (d, base) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const rel = base ? `${base}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name.startsWith('.') || rel.toLowerCase().startsWith('private notes/')) continue;
        walk(path.join(d, e.name), rel);
      } else if (e.isFile() && rel.endsWith('.md')) {
        const text = readFileSync(path.join(d, e.name), 'utf8');
        const title = e.name.replace(/\.md$/i, '');
        metas.set(rel, { path: rel, title, label: title, props: S.fm.readProps(text), tags: [], links: [], mtime: 0 });
      }
    }
  };
  const rebuild = () => {
    metas.clear();
    walk(dir, '');
  };
  rebuild();
  const vault = {
    root: dir,
    exists: async (rel) => readDisk(rel) !== null,
    read: async (rel) => {
      const t = readDisk(rel);
      if (t === null) throw new Error(`missing ${rel}`);
      return t;
    },
    write: async (rel, text) => {
      put(rel, String(text));
      rebuild();
    },
    create: async (rel, text = '') => {
      if (readDisk(rel) !== null) throw Object.assign(new Error('exists'), { code: 'EEXIST' });
      put(rel, text);
      rebuild();
    },
    any: async (rel) => readDisk(rel) !== null,
    listAll: async () => {
      const out = [];
      const folders = new Set();
      const scan = (d, base) => {
        for (const e of readdirSync(d, { withFileTypes: true })) {
          const rel = base ? `${base}/${e.name}` : e.name;
          if (e.isDirectory()) {
            if (e.name === '.git') continue;
            folders.add(rel);
            scan(path.join(d, e.name), rel);
          } else if (e.isFile()) out.push({ rel, mtime: 0, size: 0, kind: rel.endsWith('.md') ? 'note' : 'file' });
        }
      };
      scan(dir, '');
      return { files: out, folders: [...folders] };
    },
  };
  const handlers = new Map();
  L.registerLife({
    handle: (ch, fn) => handlers.set(ch, fn),
    vault: () => vault,
    index: {
      allMeta: () => [...metas.values()],
      content: (rel) => readDisk(rel),
      get: (rel) => metas.get(rel),
      resolveAny: (t) => {
        const clean = String(t ?? '').replace(/\.md$/i, '');
        for (const m of metas.values()) if (m.title === clean || m.path === t) return m.path;
        return null;
      },
      delete: (rel) => void metas.delete(rel),
    },
    prefs: () => ({ templatesFolder: 'Templates', assetsFolder: 'Assets', attachmentsFolder: 'Attachments' }),
    dailyFolder: () => 'Daily',
    records: () => ({ records: new Map() }),
    movePath: async (from, to) => {
      const t = readDisk(from);
      if (t === null) throw new Error(`missing ${from}`);
      put(to, t);
      rmSync(abs(from));
      rebuild();
      return { path: to, linksUpdated: 0, notesUpdated: 0 };
    },
    indexFile: async () => {
      rebuild();
      return null;
    },
    refreshFiles: async () => {},
    changed: () => {},
    filesChanged: () => {},
    requireCreate: async () => {},
    editProject: async (rel, edit) => {
      const before = readDisk(rel);
      if (before === null) throw new Error(`missing ${rel}`);
      // The real path (src/main/app.ts editProject): mutate, then write back the file.
      const p = S.proj.parseProject(before, rel);
      S.proj.applyProjectEdit(p, edit, '');
      put(rel, S.proj.serializeProject(p, before));
      rebuild();
      return {};
    },
  });
  return {
    handlers,
    dir,
    read: readDisk,
    put: (rel, text) => {
      put(rel, text);
      rebuild();
    },
    appendInbox: (line) => put('Inbox.md', `${readDisk('Inbox.md') ?? ''}${line}\n`),
  };
}

/** The line waiting in the Inbox that says `words`. */
async function waiting(r, words) {
  const { items } = await r.handlers.get('inbox:list')();
  return items.find((i) => i.kind === 'line' && i.words.includes(words));
}
/** One tap: a line put in the Inbox and filed to a home. */
async function tap(r, line, target) {
  r.appendInbox(line);
  return r.handlers.get('inbox:file')((await waiting(r, line.replace(/^- (\[ \] )?/, ''))).id, target);
}
const OVEN_NOTE = { kind: 'note', path: OVEN, name: 'Oven manual' };
const HARBOUR_PROJECT = { kind: 'project', path: HARBOUR, name: 'Harbour fit-out' };

// ── Where nothing may be filed ───────────────────────────────────────────────

test('break: a tap can’t file outside the vault, somewhere that isn’t there, into a private note or a finished project', async () => {
  const r = rig(vaultFiles());
  r.appendInbox('- Something to file somewhere');
  const before = r.read('Inbox.md');
  const { id } = await waiting(r, 'Something to file');
  for (const [kind, path] of [['note', '../outside.md'], ['note', '/etc/passwd'], ['note', 'Nowhere/Made up.md'], ['project', 'Projects/Harbour'], ['note', 'Private Notes/Diary.md'], ['note', 'Private Notes'], ['project', STORE], ['note', 'Inbox.md']]) {
    await assert.rejects(r.handlers.get('inbox:file')(id, { kind, path, name: 'Somewhere' }), Error, `${path} is refused`);
  }
  assert.equal(r.read('Inbox.md'), before, 'the capture stays for the person');
  assert.equal(r.read('../outside.md'), null, 'nothing escapes the vault');
});

test('break: a private path is private however it is written (one rule)', () => {
  assert.equal(F.isPrivateTarget({ path: 'Private Notes/Diary.md' }), true);
  assert.equal(F.isPrivateTarget({ path: 'Private notes/Diary.md' }), true);
  assert.equal(F.isPrivateTarget({ path: 'Private Notes' }), true, 'the folder itself');
  assert.equal(F.isPrivateTarget({ path: 'Private Notes\\Diary.md' }), true, 'a backslash path');
  assert.equal(F.isPrivateTarget({ path: 'Notes/Diary.md' }), false);
  assert.equal(F.isPrivateTarget({ path: '' }), false);
});

test('break: Undo itself still works after a restart', async () => {
  const first = rig(vaultFiles());
  const filed = await tap(first, '- How to descale the oven', OVEN_NOTE);
  assert.ok(filed.undo);
  const files = {};
  const scan = (d, base) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const rel = base ? `${base}/${e.name}` : e.name;
      if (e.isDirectory()) scan(path.join(d, e.name), rel);
      else if (e.isFile()) files[rel] = readFileSync(path.join(d, e.name), 'utf8');
    }
  };
  scan(first.dir, '');
  const second = rig(files);
  const undone = await second.handlers.get('inbox:undo-auto')(filed.undo);
  assert.match(undone.words, /back in the Inbox/);
  assert.ok((second.read('Inbox.md') ?? '').includes('descale the oven'), 'the line comes back');
  assert.ok(!(second.read(OVEN) ?? '').includes('descale the oven'), 'the manual reads as it did');
  await assert.rejects(second.handlers.get('inbox:undo-auto')(filed.undo), /already undone/, 'a second Undo says so');
});

// ── Undo keeps what the person did since ─────────────────────────────────────

test('break: undoing a log made by filing keeps what the person wrote in it since', async () => {
  const r = rig(vaultFiles());
  const log = S.flows.projectLogPath(HARBOUR, 'Harbour fit-out');
  const filed = await tap(r, '- The benchtop stone arrived cracked on one corner', HARBOUR_PROJECT);
  assert.ok((r.read(log) ?? '').includes('cracked on one corner'), 'filed into the new log: ' + log);
  r.put(log, `${r.read(log)}\n- Supplier rang back: a replacement comes Monday\n`);
  const undone = await r.handlers.get('inbox:undo-auto')(filed.undo);
  assert.match(undone.words, /back in the Inbox/);
  assert.ok((r.read(log) ?? '').includes('replacement comes Monday'), 'the person’s later line survives the Undo');
  assert.ok(!(r.read(log) ?? '').includes('cracked on one corner'), 'the filed line comes out');
  assert.ok((r.read('Inbox.md') ?? '').includes('cracked on one corner'), 'and back in the Inbox');
});

test('break: undoing after the destination changed keeps both and says so', async () => {
  const r = rig(vaultFiles());
  const filed = await tap(r, '- Descale the oven with vinegar, not the harsh powder', OVEN_NOTE);
  r.put(OVEN, (r.read(OVEN) ?? '').replace('not the harsh powder', 'not the harsh powder (tried Sunday, worked)'));
  const undone = await r.handlers.get('inbox:undo-auto')(filed.undo);
  assert.match(undone.words, /back in the Inbox/);
  assert.match(undone.words, /kept/i, `it says the changed words stay: ${undone.words}`);
  assert.ok((r.read(OVEN) ?? '').includes('tried Sunday, worked'), 'the edited line stays in the manual');
  assert.ok((r.read('Inbox.md') ?? '').includes('Descale the oven with vinegar'), 'the capture is back too');
});

test('break: undoing a filed next step the person since ticked keeps the tick and says so', async () => {
  const r = rig(vaultFiles());
  const filed = await tap(r, '- [ ] Ring the stone supplier about the cracked corner', HARBOUR_PROJECT);
  assert.ok((r.read(HARBOUR) ?? '').includes('Ring the stone supplier'), 'a tick-box becomes a next step');
  r.put(HARBOUR, (r.read(HARBOUR) ?? '').replace('- [ ] Ring the stone supplier', '- [x] Ring the stone supplier'));
  const undone = await r.handlers.get('inbox:undo-auto')(filed.undo);
  assert.match(undone.words, /back in the Inbox/);
  assert.match(undone.words, /kept/i, `it says the ticked step stays: ${undone.words}`);
  assert.ok((r.read(HARBOUR) ?? '').includes('- [x] Ring the stone supplier'), 'the ticked step stays ticked');
  assert.ok((r.read('Inbox.md') ?? '').includes('Ring the stone supplier'), 'the capture is back too');
});

test('break: undoing a filed next step nobody touched takes the step back out', async () => {
  const r = rig(vaultFiles());
  const filed = await tap(r, '- [ ] Ring the stone supplier about the cracked corner', HARBOUR_PROJECT);
  const undone = await r.handlers.get('inbox:undo-auto')(filed.undo);
  assert.match(undone.words, /back in the Inbox/);
  assert.doesNotMatch(undone.words, /kept/i, 'nothing changed since, so nothing to name');
  assert.ok(!(r.read(HARBOUR) ?? '').includes('Ring the stone supplier'), 'the step comes back out');
  assert.ok((r.read('Inbox.md') ?? '').includes('Ring the stone supplier'), 'the capture is back');
});

test('break: a journal that cannot be read refuses in plain words, never a crash', async () => {
  const r = rig(vaultFiles());
  r.put('.neuralvault/journal/inbox-auto-abc123.json', 'not json {{{');
  await assert.rejects(r.handlers.get('inbox:undo-auto')('inbox-auto-abc123'), /can’t be undone any more/, 'garbage reads as gone');
  r.put('.neuralvault/journal/inbox-auto-def456.json', JSON.stringify({ journal: { nope: true } }));
  await assert.rejects(r.handlers.get('inbox:undo-auto')('inbox-auto-def456'), /can’t be undone any more/, 'the wrong shape reads as gone');
  await assert.rejects(r.handlers.get('inbox:undo-auto')('inbox-auto-missing'), /can’t be undone any more/, 'a missing one reads as gone');
});

// ── Races: two hands on the Inbox at once ────────────────────────────────────

test('break: filing one capture twice at once files it once, never twice', async () => {
  const r = rig(vaultFiles());
  r.appendInbox('- Descale the oven before the weekend rush');
  const { items } = await r.handlers.get('inbox:list')();
  const it = items.find((i) => i.kind === 'line' && i.words.includes('Descale'));
  const [a, b] = await Promise.allSettled([
    r.handlers.get('inbox:file')(it.id, { kind: 'note', path: OVEN, name: 'Oven manual' }),
    r.handlers.get('inbox:file')(it.id, { kind: 'note', path: OVEN, name: 'Oven manual' }),
  ]);
  assert.equal([a, b].filter((x) => x.status === 'fulfilled').length, 1, 'one wins');
  assert.equal([a, b].filter((x) => x.status === 'rejected').length, 1, 'one is told it is gone');
  const copies = ((r.read(OVEN) ?? '').match(/Descale the oven before the weekend rush/g) ?? []).length;
  assert.equal(copies, 1, 'its words arrive exactly once');
  assert.ok(!(r.read('Inbox.md') ?? '').includes('descale the oven'), 'and leave the Inbox');
});

test('break: a capture edited since it was listed is left alone, never half-filed', async () => {
  const r = rig(vaultFiles());
  r.appendInbox('- A fresh capture about the ovens');
  const { id } = await waiting(r, 'fresh capture');
  r.put('Inbox.md', (r.read('Inbox.md') ?? '').replace('A fresh capture about the ovens', 'A fresh capture about the ovens (edited while filing)'));
  await assert.rejects(r.handlers.get('inbox:file')(id, OVEN_NOTE), Error, 'the changed capture is not filed on stale words');
  assert.ok(!(r.read(OVEN) ?? '').includes('fresh capture'), 'nothing half-arrived in the manual');
  assert.ok((r.read('Inbox.md') ?? '').includes('(edited while filing)'), 'the person’s edit stands');
});

// ── Twins, reminders ─────────────────────────────────────────────────────────

test('break: two captures with the same words file and undo as two, word for word', async () => {
  const r = rig(vaultFiles());
  r.appendInbox('- Order more descaling powder for the ovens');
  r.appendInbox('- Order more descaling powder for the ovens');
  const { items } = await r.handlers.get('inbox:list')();
  const twins = items.filter((i) => i.kind === 'line' && i.words.includes('descaling powder'));
  assert.equal(twins.length, 2, 'two captures, two items');
  assert.notEqual(twins[0].id, twins[1].id, 'their own ids');
  const undos = [];
  for (let n = 0; n < 2; n++) undos.push((await r.handlers.get('inbox:file')((await waiting(r, 'descaling powder')).id, OVEN_NOTE)).undo);
  const copies = ((r.read(OVEN) ?? '').match(/Order more descaling powder/g) ?? []).length;
  assert.equal(copies, 2, 'both words arrive');
  for (const undo of undos.reverse()) await r.handlers.get('inbox:undo-auto')(undo);
  const back = ((r.read('Inbox.md') ?? '').match(/Order more descaling powder/g) ?? []).length;
  assert.equal(back, 2, 'both come back');
  assert.ok(!(r.read(OVEN) ?? '').includes('descaling powder'), 'the manual reads as it did');
});

test('break: a reminder home with a past moment stays; "next Friday" on a Friday is a week out', () => {
  const friday = new Date(2026, 10, 6, 8, 0); // Friday 6 November 2026, 8:00 am
  assert.equal(friday.getDay(), 5, 'the test day is a Friday');
  assert.equal(F.reminderLineFor('Ring Priya', '2026-11-01 09:00', friday), null, 'past: stays');
  assert.equal(F.reminderLineFor('Ring Priya', 'yesterday at 3pm', friday), null, 'past words: stays');
  const next = F.reminderLineFor('Ring Priya', 'next Friday', friday);
  assert.ok(next && next.line.includes('2026-11-13 09:00'), `next Friday on a Friday is the 13th: ${next?.line}`);
  const plain = F.reminderLineFor('Ring Priya', 'Friday', friday);
  assert.ok(plain && plain.line.includes('2026-11-06 09:00'), `this Friday on a Friday is today: ${plain?.line}`);
  for (const [when, iso] of [['06/11/2026 at 3pm', '2026-11-06 15:00'], ['2026-11-06 15:00', '2026-11-06 15:00'], ['6 November at 3pm', '2026-11-06 15:00'], ['November 6 at 3pm', '2026-11-06 15:00']]) {
    const r = F.reminderLineFor('Ring Priya', when, friday);
    assert.ok(r && r.line.includes(iso), `${when} reads as ${iso}: ${r?.line}`);
  }
});

test('break: filing into an area takes only a real note type, never front matter smuggled in', async () => {
  const r = rig(vaultFiles());
  r.appendInbox('- A long note about how the ovens are cleaned each night');
  const { items } = await r.handlers.get('inbox:list')();
  const it = items.find((i) => i.kind === 'line' && i.words.includes('ovens are cleaned'));
  const made = await r.handlers.get('inbox:file')(it.id, { kind: 'area', area: 'work', type: 'note\npinned: true', name: 'Work' });
  const [rel] = made.paths;
  assert.ok(rel.startsWith('Work/'), `made in the area: ${rel}`);
  assert.ok(!(r.read(rel) ?? '').includes('pinned'), 'no smuggled property');
  assert.ok((r.read(rel) ?? '').includes('ovens are cleaned'), 'its words arrive');
});

test('break: old Undo journals are pruned, recent ones kept', async () => {
  const r = rig(vaultFiles());
  const old = await tap(r, '- Descale the oven', OVEN_NOTE);
  const age = (name) => utimesSync(path.join(r.dir, '.neuralvault/journal', `${name}.json`), new Date(Date.now() - 40 * 86400000), new Date(Date.now() - 40 * 86400000));
  age(old.undo);
  // What the filer that ran by itself had seen: nothing reads it any more, so it goes the same way.
  r.put('.neuralvault/journal/inbox-auto-seen.json', '{"ids":[]}');
  age('inbox-auto-seen');
  const recent = await tap(r, '- Polish the oven door', OVEN_NOTE);
  await tap(r, '- Oil the oven hinges', OVEN_NOTE);
  assert.equal(r.read(`.neuralvault/journal/${old.undo}.json`), null, 'a 40-day-old journal is pruned');
  assert.equal(r.read('.neuralvault/journal/inbox-auto-seen.json'), null);
  assert.ok(r.read(`.neuralvault/journal/${recent.undo}.json`), 'a recent one is kept');
});

// ── New writes first: the empty-note drop and the offered home ───────────────

test('break: a blank note closed empty leaves nothing; anything with words stays', () => {
  const empty = S.nt.isEmptyNote;
  assert.equal(empty(''), true, 'nothing');
  assert.equal(empty('   \n  \n'), true, 'only spaces');
  assert.equal(empty('---\ntype: note\n---\n'), true, 'front matter only');
  assert.equal(empty('---\ntype: note\n---\n   \n'), true, 'front matter and spaces');
  assert.equal(empty('- [ ] \n'), true, 'an empty tick box is not words');
  assert.equal(empty('Buy milk'), false, 'words stay');
  assert.equal(empty('123'), false, 'numbers stay');
  assert.equal(empty('![[oven-photo.png]]'), false, 'a picture stays (its name is words)');
  assert.equal(empty('## Just a heading'), false, 'a heading stays');
});

test('break: a note a template made is never an empty write-first note', () => {
  // Every built-in with a template or fields starts with content, so the New
  // button's write-first mark (empty + Untitled) never lands on it.
  const { resolveTypes, emptyConfig } = S.nt;
  const types = resolveTypes(emptyConfig(), { topFolders: [], templatesFolder: 'Templates', docsFolder: 'Docs' });
  for (const t of types.filter((x) => !['note', 'project', 'doc'].includes(x.id))) {
    const text = S.nt.newTypedNoteText(t, { title: `Untitled ${t.name.toLowerCase()}`, dateFormat: 'YYYY-MM-DD', timeFormat: 'HH:mm' });
    assert.ok(text.length > 0, `${t.id} starts with content, never write-first: ${JSON.stringify(text.slice(0, 60))}`);
  }
  const note = types.find((t) => t.id === 'note');
  assert.equal(S.nt.newTypedNoteText(note, { title: 'Untitled', dateFormat: 'YYYY-MM-DD', timeFormat: 'HH:mm' }), '', 'a plain note starts empty: write-first');
});

test('break: write-first marks never leak from one vault into another', () => {
  S.wf.markWriteFirst('Untitled.md');
  assert.equal(S.wf.isWriteFirst('Untitled.md'), true, 'marked while writing');
  assert.equal(typeof S.wf.clearAllWriteFirst, 'function', 'there is one way to clear every mark');
  S.wf.clearAllWriteFirst();
  assert.equal(S.wf.isWriteFirst('Untitled.md'), false, 'another vault starts unmarked');
  assert.equal(S.wf.takePropose('Untitled.md'), true, 'its proposal is its own again');
  const src = read('src/renderer/src/state/noteTypes.ts');
  assert.ok(/loadNoteTypes[\s\S]{0,800}clearAllWriteFirst/.test(src), 'opening notes clears the marks, so vault B never drops vault A’s Untitled');
});

test('break: closing an empty note says nothing alarming (no “Deleted Untitled”)', () => {
  // The merge with main keeps the drop in writeFirst (the save-docs bundle seam); the quiet is kept with it.
  const drop = read('src/renderer/src/state/writeFirst.ts');
  assert.match(drop, /trashPath\(path,\s*\{\s*quiet:\s*true\s*\}\)/, 'the empty-note drop trashes quietly');
  const actions = read('src/renderer/src/state/actions.ts');
  assert.match(actions, /trashPath\(path:\s*string[^)]*quiet\?: boolean/, 'trashing takes a quiet flag');
});

test('break: the offered home only ever moves the note it was offered for', () => {
  const src = read('src/renderer/src/state/noteTypes.ts');
  assert.match(src, /fileWriteFirstNote[\s\S]{0,400}isWriteFirst\(path\)/, 'filing where proposed checks the note is still a write-first note');
});

test('break: one tap’s Undo survives a restart (9 Nov 2026, t119 one-tap filing: nothing files itself, so the kept banner is gone; one tap’s Undo is the journal on disk)', async () => {
  const r = rig(vaultFiles());
  r.appendInbox('- Descale the oven before the weekend rush');
  const { items } = await r.handlers.get('inbox:list')();
  const it = items.find((i) => i.kind === 'line' && i.words.includes('Descale'));
  const res = await r.handlers.get('inbox:file')(it.id, { kind: 'note', path: OVEN, name: 'Oven manual' });
  assert.ok(res.undo, 'one tap carries Undo');
  // A restart: fresh handlers over the same vault on disk, the journal still there.
  const handlers = new Map();
  const abs = (rel) => path.join(r.dir, ...rel.split('/'));
  L.registerLife({
    handle: (ch, fn) => handlers.set(ch, fn),
    vault: () => ({
      root: r.dir,
      exists: async (rel) => {
        try {
          statSync(abs(rel));
          return true;
        } catch {
          return false;
        }
      },
      read: async (rel) => readFileSync(abs(rel), 'utf8'),
      write: async (rel, text) => void writeFileSync(abs(rel), String(text)),
      create: async () => {
        throw new Error('no create after a restart');
      },
      any: async (rel) => {
        try {
          statSync(abs(rel));
          return true;
        } catch {
          return false;
        }
      },
      listAll: async () => ({ files: [], folders: [] }),
    }),
    index: { allMeta: () => [], content: () => null, get: () => undefined, resolveAny: () => null },
    prefs: () => ({ templatesFolder: 'Templates', assetsFolder: 'Assets', attachmentsFolder: 'Attachments' }),
    dailyFolder: () => 'Daily',
    records: () => ({ records: new Map() }),
    movePath: async () => {
      throw new Error('no move after a restart');
    },
    indexFile: async () => null,
    refreshFiles: async () => {},
    changed: () => {},
    filesChanged: () => {},
    requireCreate: async () => {},
    editProject: async () => {
      throw new Error('no projects after a restart');
    },
  });
  const undone = await handlers.get('inbox:undo-auto')(res.undo);
  assert.match(undone.words, /back in the Inbox/);
  assert.ok(readFileSync(abs('Inbox.md'), 'utf8').includes('Descale the oven before the weekend rush'), 'the line is back after the restart');
  assert.ok(!readFileSync(abs(OVEN), 'utf8').includes('Descale the oven before the weekend rush'), 'and out of the note');
});

test('break: File… offers no finished project, by the one finished rule', () => {
  const src = read('src/renderer/src/desk/sheets/inbox/where.ts');
  assert.match(src, /isFinished\(/, 'the picker asks the one rule');
  assert.doesNotMatch(src, /done\|archived/, 'its own status words are gone');
});

test('break: a model’s suggestion words can never run as markup', () => {
  const row = read('src/renderer/src/desk/sheets/inbox/Caught.tsx');
  for (const src of [row, read('src/renderer/src/desk/sheets/Inbox.tsx')]) assert.doesNotMatch(src, /dangerouslySetInnerHTML/, 'suggestions render as text');
  assert.ok(row.includes('{placeWords(first).why}'), 'the suggestion’s own words, escaped by React');
});

test('break: no keyword gates: filing never matches the capture’s words against a list', () => {
  for (const f of ['src/shared/inbox-file.ts', 'src/main/life.ts']) {
    assert.doesNotMatch(read(f), /keyword|grocery|groceries|invoice/i, `${f}: the model reads the words; no list`);
  }
});

// ── Untitled never a home, new homes file ─────────────────────────────────────

test('break: Untitled, empty and daily notes are never offered', async () => {
  const files = vaultFiles();
  files['Business/Notes/Untitled.md'] = '# Untitled\n\nSome words without a name.\n';
  files['Notes/Empty.md'] = '---\ntype: note\n---\n';
  files['Daily/2026-11-06.md'] = '# 6 November\n\n- Something from the day\n';
  files['Inbox.md'] += '- See [[Untitled]], [[Empty]], [[2026-11-06]] and [[Oven manual]]\n';
  const r = rig(files);
  const { suggestions } = await r.handlers.get('inbox:list')();
  const offered = Object.values(suggestions).flat().map((s) => s.target.path ?? '');
  for (const bad of ['Business/Notes/Untitled.md', 'Notes/Empty.md', 'Daily/2026-11-06.md']) assert.ok(!offered.includes(bad), `${bad} is never offered`);
});

test('break: a new doc from a capture; Undo puts the line back and names the note that stays', async () => {
  const r = rig(vaultFiles());
  const filed = await tap(r, '- How to descale the oven: run the cycle with citric acid, then rinse twice', { kind: 'area', type: 'doc', title: 'Descaling the oven', name: 'Descaling the oven' });
  const doc = 'Docs/Descaling the oven.md';
  assert.ok((r.read(doc) ?? '').includes('type: doc'), 'made as a doc');
  assert.ok((r.read(doc) ?? '').includes('citric acid'), 'its words arrive');
  assert.ok(!(r.read('Inbox.md') ?? '').includes('citric acid'), 'the line leaves the Inbox');
  const undone = await r.handlers.get('inbox:undo-auto')(filed.undo);
  assert.match(undone.words, /back in the Inbox/);
  assert.ok((r.read('Inbox.md') ?? '').includes('citric acid'), 'the line comes back');
  assert.match(undone.words, /stays as its own note/, `the made doc is named, never silently kept: ${undone.words}`);
});

test('break: a new note from a capture goes in the area it was given, under the title it was given', async () => {
  const r = rig(vaultFiles());
  const filed = await tap(r, '- The soil order arrived, twelve bags stacked by the shed', { kind: 'area', area: 'work', title: 'Soil order', name: 'Work' });
  const rel = 'Work/Notes/Soil order.md';
  assert.ok((r.read(rel) ?? '').includes('twelve bags'), `its words arrive in the area: ${rel}`);
  assert.ok(!(r.read('Inbox.md') ?? '').includes('twelve bags'), 'the line leaves the Inbox');
  const undone = await r.handlers.get('inbox:undo-auto')(filed.undo);
  assert.match(undone.words, /back in the Inbox/);
  assert.ok((r.read('Inbox.md') ?? '').includes('twelve bags'), 'the line comes back');
});

test('break: a plain line filed as the project’s next step, and Undo takes it back out', async () => {
  const r = rig(vaultFiles());
  const filed = await tap(r, '- Order soil for the new beds by Thursday', { ...HARBOUR_PROJECT, step: true });
  assert.ok((r.read(HARBOUR) ?? '').includes('Order soil for the new beds'), 'it arrives as a next step, not a log line');
  await r.handlers.get('inbox:undo-auto')(filed.undo);
  assert.ok(!(r.read(HARBOUR) ?? '').includes('Order soil for the new beds'), 'the step comes back out');
  assert.ok((r.read('Inbox.md') ?? '').includes('Order soil for the new beds'), 'the capture is back');
});

test('break: filing by hand honours the model’s title and step, and never overwrites', async () => {
  const r = rig(vaultFiles());
  r.appendInbox('- How to descale the oven before the weekend rush');
  const { items } = await r.handlers.get('inbox:list')();
  const it = items.find((i) => i.kind === 'line' && i.words.includes('descale'));
  const made = await r.handlers.get('inbox:file')(it.id, { kind: 'area', type: 'doc', title: 'Descaling the oven', name: 'Descaling the oven' });
  assert.equal(made.paths[0], 'Docs/Descaling the oven.md', 'the title names the doc');
  assert.equal(made.words, 'Made “Descaling the oven” in Docs.', 'said in plain words');
  assert.ok((r.read(made.paths[0]) ?? '').includes('type: doc'), 'made as a doc');
  r.appendInbox('- Descale the oven again next month');
  const { items: items2 } = await r.handlers.get('inbox:list')();
  const it2 = items2.find((i) => i.kind === 'line' && i.words.includes('again next month'));
  const made2 = await r.handlers.get('inbox:file')(it2.id, { kind: 'area', type: 'doc', title: 'Descaling the oven', name: 'Descaling the oven' });
  assert.notEqual(made2.paths[0], made.paths[0], 'the same title twice never overwrites');
  assert.ok((r.read(made.paths[0]) ?? '').includes('weekend rush'), 'the first doc reads as it did');
  r.appendInbox('- Ring the stone supplier about delivery');
  const { items: items3 } = await r.handlers.get('inbox:list')();
  const it3 = items3.find((i) => i.kind === 'line' && i.words.includes('stone supplier'));
  await r.handlers.get('inbox:file')(it3.id, { kind: 'project', path: HARBOUR, name: 'Harbour fit-out', step: true });
  assert.ok((r.read(HARBOUR) ?? '').includes('Ring the stone supplier'), 'a plain line files as a next step when asked');
});
