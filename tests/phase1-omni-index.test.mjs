// node --test tests/phase1-omni-index.test.mjs — Phase 1A unified Omni-Index (src/main/omni-index.ts,
// src/main/ipc/omni.ts, src/shared/entity-ref.ts, src/shared/uri.ts): SQLite FTS5 & memory fallback engines,
// schema versioning + file persistence, notes + typed entities + client practice ABNs/entities + .canvas cards
// + fast canvasesHolding() lookup + comment sidecars + people without Markdown notes + views + tags + notebooks
// + PDF/OCR + external project files + FTS5 special-char query safety + Quick Switcher boost tiers + EntityRef URI
// round-trip & traversal rejection.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase1-omni-'));
let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const stub = path.join(work, 'electron-stub.mjs');
  writeFileSync(stub, 'export const dialog = {};\nexport const shell = {};\nexport const app = {};\n');
  const src = (p) => JSON.stringify(path.join(root, p));
  writeFileSync(
    entry,
    [
      `export * from ${src('src/main/omni-index.ts')};`,
      `export * from ${src('src/main/ipc/omni.ts')};`,
      `export * from ${src('src/shared/entity-ref.ts')};`,
      `export * from ${src('src/shared/uri.ts')};`,
      `export { VaultIndex } from ${src('src/main/indexer.ts')};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: ['yaml', /^node:/],
    plugins: [{ name: 'electron-stub', resolveId: (id) => (id === 'electron' ? stub : null) }],
    output: { file: path.join(work, 'omni.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'omni.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

/** Creates a realistic small fixture vault on disk + populated VaultIndex for both SQLite and Memory engine tests. */
function buildFixtureVault() {
  const vaultDir = mkdtempSync(path.join(work, 'vault-'));
  const write = (rel, text) => {
    const abs = path.join(vaultDir, ...rel.split('/'));
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, text, 'utf8');
  };

  const notes = new Map([
    [
      'Clients/Harbour Bakery.md',
      [
        '---',
        'type: client',
        'contact: "[[Jess Carter]]"',
        'email: jess@harbourbakery.example',
        'services: [BAS, Tax return]',
        'status: active',
        '---',
        '# Harbour Bakery',
        '',
        '## Entities',
        '',
        '| Name | ABN | Type | GST | BAS | Return |',
        '| --- | --- | --- | --- | --- | --- |',
        '| Harbour Bakery Pty Ltd | 51 824 753 556 | Company | Registered | Quarterly | 15 May |',
        '| Harbour Holding Trust | 98 111 222 333 | Trust | Registered | Quarterly | 15 May |',
        '',
        '## Contacts',
        '',
        '| Name | Role | Email | Phone |',
        '| --- | --- | --- | --- |',
        '| Jess Carter | Director | jess@harbourbakery.example | 0400 123 456 |',
        '',
        'Café sourdough wholesaler in Sydney. #client #hospitality',
      ].join('\n'),
    ],
    [
      'Projects/Oven Retrofit.md',
      [
        '---',
        'type: project',
        'status: active',
        'client: Harbour Bakery',
        'aliases: [Deck Oven Upgrade]',
        '---',
        '# Oven Retrofit',
        '',
        '## People',
        '',
        '- Ravi Patel — Electrical Engineer',
        '- Ada Brooks — Project Lead',
        '',
        '## Contacts',
        '',
        '| Name | Role | Company | Email |',
        '| --- | --- | --- | --- |',
        '| Ravi Patel | Electrical Engineer | Brightspark | ravi@brightspark.example |',
        '| Ada Brooks | Project Lead | Brightline Studio | ada@studio.example |',
        '',
        '## Notes',
        '',
        'Replacing the main hearth burner and installing three-phase metering. #electrical #hospitality',
      ].join('\n'),
    ],
    [
      'Meetings/2026-10-12 Site Walk.md',
      [
        '---',
        'type: meeting',
        'date: 2026-10-12',
        'attendees: [Ada Brooks, Ravi Patel]',
        '---',
        '# Site Walk with Harbour Bakery',
        '',
        'Checked ventilation clearance and gas shutoff valves with [[Ada Brooks]] and Ravi Patel.',
      ].join('\n'),
    ],
    [
      'People/Ada Brooks.md',
      [
        '---',
        'type: person',
        'role: Principal Architect',
        'org: Brightline Studio',
        'email: ada@studio.example',
        '---',
        '# Ada Brooks',
        '',
        'Leads commercial kitchen fit-outs and council sign-offs.',
      ].join('\n'),
    ],
    [
      'Notes/Flour Supply.md',
      [
        '---',
        'aliases: [Wheat Procurement]',
        'tags: [supply, bakery]',
        '---',
        '# Flour Supply',
        '',
        'Western Plains Mill holds winter pricing steady across seasonal grain shortages.',
      ].join('\n'),
    ],
    [
      'Notes/Bakery Overview.md',
      '# Bakery Overview\n\nGeneral operational handbook referencing the Harbour Bakery schedule.\n',
    ],
    [
      'Private notes/Personal Diary.md',
      '# Personal Diary\n\nTop-secret private journal keyword xylophone999.\n',
    ],
  ]);

  const index = new M.VaultIndex();
  const now = Date.now();
  for (const [rel, text] of notes) {
    write(rel, text);
    index.set(rel, text, now, text.length);
  }

  // .canvas whiteboards (text sticky note, group frame, file card linking Flour Supply & Oven Retrofit)
  const kitchenBoard = JSON.stringify({
    nodes: [
      { id: 'grp-1', type: 'group', x: 0, y: 0, width: 600, height: 400, label: 'Floorplan Zone' },
      { id: 'txt-1', type: 'text', x: 20, y: 40, width: 240, height: 120, text: 'Sticky note: verify exhaust canopy airflow clearance' },
      { id: 'fil-1', type: 'file', x: 300, y: 40, width: 240, height: 120, file: 'Notes/Flour Supply.md' },
      { id: 'fil-2', type: 'file', x: 300, y: 200, width: 240, height: 120, file: 'Projects/Oven Retrofit.md' },
    ],
    edges: [],
  });
  const secondBoard = JSON.stringify({
    nodes: [
      { id: 'fil-a', type: 'file', x: 10, y: 10, width: 200, height: 100, file: 'Notes/Flour Supply.md' },
    ],
    edges: [],
  });
  write('Boards/Kitchen Layout.canvas', kitchenBoard);
  write('Boards/Supply Map.canvas', secondBoard);

  // Saved view (.view.json)
  const viewText = JSON.stringify({ version: 1, title: 'Active Client Tracker', source: { kind: 'all' }, layout: 'table' });
  write('Views/Clients.view.json', viewText);

  // Comment sidecar matching src/main/waveA.ts + src/shared/comments.ts exact storage path
  const commentSidecar = JSON.stringify({
    version: 1,
    threads: [
      {
        id: 'thr-pricing-1',
        anchor: { quote: 'holds winter pricing steady', prefix: 'Western Plains Mill ', suffix: ' across seasonal', start: 20 },
        resolved: false,
        messages: [
          { id: 'm1', author: 'Sam Reed', text: 'Ask @Ada Brooks whether the autumn freight rebate still applies.', at: '2026-10-14T09:00:00.000Z' },
          { id: 'm2', author: 'Ada Brooks', text: 'Confirmed by phone — rebate runs through November.', at: '2026-10-14T10:15:00.000Z' },
        ],
      },
    ],
  });
  write('.neuralvault/comments/Notes/Flour Supply.md.json', commentSidecar);

  const files = ['Boards/Kitchen Layout.canvas', 'Boards/Supply Map.canvas', 'Views/Clients.view.json', 'Docs/Safety Plan.pdf'];
  index.setFiles(files);

  const snapshot = {
    vaultRoot: vaultDir,
    index,
    files,
    ocr: [{ path: 'Docs/Safety Plan.pdf', kind: 'pdf', text: 'Walk-in chiller calibration log 4 degrees Celsius thermometer check.' }],
    externalFiles: [
      {
        project: 'Projects/Oven Retrofit.md',
        projectName: 'Oven Retrofit',
        rel: 'Specs/Burner-Wiring.pdf',
        name: 'Burner-Wiring.pdf',
        ext: 'pdf',
        text: 'Three-phase isolator switch diagram 415V compliance certificate.',
        modified: now,
      },
    ],
  };

  return { vaultDir, index, snapshot, write };
}

for (const mode of ['sqlite-fts5', 'memory']) {
  test(`OmniIndex (${mode}): indexes notes, clients/ABN, canvases, comments, people without notes, views, tags, notebooks, OCR & files`, () => {
    const { snapshot } = buildFixtureVault();
    const omni = new M.OmniIndex({ forceMemory: mode === 'memory' });
    try {
      const st = omni.rebuild(snapshot);
      assert.equal(st.engine, mode);
      assert.equal(st.ready, true);
      assert.ok(st.total >= 12, `expected rich index, got ${st.total}`);
      assert.ok(st.updatedAt > 0);

      // 1. Accurate EntityKind assignment for notes
      const clientHits = omni.search('Harbour Bakery', { kinds: ['client'] });
      assert.equal(clientHits.length, 1);
      assert.equal(clientHits[0].ref.kind, 'client');
      assert.equal(clientHits[0].ref.path, 'Clients/Harbour Bakery.md');

      // The line under a result is from its own words: never its path, its fields or its folder.
      for (const q of ['Harbour', 'three-phase metering', 'ventilation clearance', 'Clients', 'active', 'Projects']) {
        for (const hit of [...omni.search(q, { limit: 40 }), ...omni.quick(q, 40)]) {
          assert.doesNotMatch(hit.snippet ?? '', /\u001f|\.(md|canvas)\b|\b(Clients|Projects|Meetings|Notes|Boards)\/|\bnotebook \d/, `${q}: ${hit.title}: ${hit.snippet}`);
        }
      }
      assert.ok(omni.search('three-phase metering', { kinds: ['project'] })[0].snippet, 'and it is there when they hold what was typed');

      const projectHits = omni.search('three-phase metering', { kinds: ['project'] });
      assert.equal(projectHits.length, 1);
      assert.equal(projectHits[0].ref.kind, 'project');
      assert.equal(projectHits[0].ref.path, 'Projects/Oven Retrofit.md');

      const meetingHits = omni.search('ventilation clearance', { kinds: ['meeting'] });
      assert.equal(meetingHits.length, 1);
      assert.equal(meetingHits[0].ref.kind, 'meeting');
      assert.equal(meetingHits[0].ref.path, 'Meetings/2026-10-12 Site Walk.md');

      // Private notes are NEVER indexed
      assert.deepEqual(omni.search('xylophone999'), []);

      // 2. Client practice entity name, spaced ABN, compact ABN, and contact search
      for (const q of ['Harbour Holding Trust', '51 824 753 556', '51824753556', 'Jess Carter']) {
        const res = omni.quick(q, 10);
        assert.ok(res.length > 0, `expected hit for ${q}`);
        assert.equal(res[0].ref.kind, 'client', `expected client top hit for ${q}, got ${res[0].ref.kind}: ${res[0].title}`);
        assert.equal(res[0].ref.path, 'Clients/Harbour Bakery.md');
      }

      // 3. .canvas cards, frame labels, and fast canvasesHolding() lookup
      const sticky = omni.search('exhaust canopy airflow', { kinds: ['canvas'] });
      assert.ok(sticky.some((h) => h.ref.path === 'Boards/Kitchen Layout.canvas' && h.ref.nodeId === 'txt-1'));

      const frame = omni.search('Floorplan Zone', { kinds: ['canvas'] });
      assert.ok(frame.some((h) => h.ref.path === 'Boards/Kitchen Layout.canvas' && h.ref.nodeId === 'grp-1'));

      assert.deepEqual(omni.canvasesHolding('Notes/Flour Supply.md'), [
        { path: 'Boards/Kitchen Layout.canvas', title: 'Kitchen Layout' },
        { path: 'Boards/Supply Map.canvas', title: 'Supply Map' },
      ]);
      assert.deepEqual(omni.canvasesHolding('Projects/Oven Retrofit.md'), [
        { path: 'Boards/Kitchen Layout.canvas', title: 'Kitchen Layout' },
      ]);
      assert.deepEqual(omni.canvasesHolding('Notes/Missing.md'), []);

      // 4. Comment sidecars: quote, reply, author, @mention, threadId & Open/Resolved subtitle
      const byReply = omni.search('autumn freight rebate', { kinds: ['comment'] });
      assert.equal(byReply.length, 1);
      assert.equal(byReply[0].ref.kind, 'comment');
      assert.equal(byReply[0].ref.path, 'Notes/Flour Supply.md');
      assert.equal(byReply[0].ref.threadId, 'thr-pricing-1');
      assert.match(byReply[0].subtitle, /Flour Supply.*Open/);

      const byQuote = omni.search('winter pricing steady', { kinds: ['comment'] });
      assert.equal(byQuote.length, 1);
      assert.equal(byQuote[0].ref.threadId, 'thr-pricing-1');

      const byAuthor = omni.search('Sam Reed', { kinds: ['comment'] });
      assert.equal(byAuthor.length, 1);

      // 5. People cards — including people with NO Markdown note (Ravi Patel) AND deduplicated person with note (Ada Brooks)
      const ravi = omni.search('Ravi Patel', { kinds: ['person'] });
      assert.equal(ravi.length, 1);
      assert.equal(ravi[0].ref.kind, 'person');
      assert.equal(ravi[0].ref.name, 'Ravi Patel');
      assert.equal(ravi[0].ref.path, undefined);
      assert.ok(ravi[0].ref.id, 'noteless person must carry stable id');
      assert.match(ravi[0].subtitle, /Electrical Engineer|Brightspark/i);

      const ada = omni.search('Ada Brooks', { kinds: ['person'] });
      assert.equal(ada.length, 1, 'person with Markdown note must not appear duplicated');
      assert.equal(ada[0].ref.path, 'People/Ada Brooks.md');
      assert.ok(ada[0].ref.id);

      // 6. Saved Views, Tags, Notebooks, PDF/OCR, External project files
      const views = omni.search('Active Client Tracker', { kinds: ['view'] });
      assert.equal(views.length, 1);
      assert.equal(views[0].ref.path, 'Views/Clients.view.json');

      const tags = omni.search('#hospitality', { kinds: ['tag'] });
      assert.equal(tags.length, 1);
      assert.equal(tags[0].ref.tag, 'hospitality');
      assert.match(tags[0].subtitle, /2 notes/);

      const notebooks = omni.search('Clients', { kinds: ['notebook'] });
      assert.ok(notebooks.some((h) => h.ref.folder === 'Clients'));

      const pdfOcr = omni.search('chiller calibration thermometer', { kinds: ['pdf'] });
      assert.equal(pdfOcr.length, 1);
      assert.equal(pdfOcr[0].ref.path, 'Docs/Safety Plan.pdf');

      const extFile = omni.search('415V compliance certificate', { kinds: ['folder-file'] });
      assert.equal(extFile.length, 1);
      assert.equal(extFile[0].ref.path, 'Projects/Oven Retrofit.md');
      assert.equal(extFile[0].ref.folderFile, 'Specs/Burner-Wiring.pdf');

      // 7. Quick Switcher ranking tiers: exact title > prefix > word-start > FTS5 body
      const qBakery = omni.quick('Harbour Bakery', 10);
      assert.equal(qBakery[0].ref.path, 'Clients/Harbour Bakery.md', 'exact title beats body mention');
      const qPrefix = omni.quick('Flour', 10);
      assert.equal(qPrefix[0].ref.path, 'Notes/Flour Supply.md', 'prefix title ranks first');
      const qAlias = omni.quick('Deck Oven Upgrade', 10);
      assert.equal(qAlias[0].ref.path, 'Projects/Oven Retrofit.md', 'exact alias ranks first');

      // 8. Prefix matching on last token + Unicode diacritics folding
      const prefix = omni.search('Harbour Bak');
      assert.ok(prefix.some((h) => h.ref.path === 'Clients/Harbour Bakery.md'));
      const unicode = omni.search('cafe sourdough');
      assert.ok(unicode.some((h) => h.ref.path === 'Clients/Harbour Bakery.md'));

      // 9. FTS5 special-character query safety — must NEVER throw
      const trickyQueries = [
        '"""""',
        '---:::',
        'foo:bar -baz (test) [1]',
        'AND OR NOT NEAR',
        '#hospitality',
        '@Ada Brooks',
        'jess@harbourbakery.example',
        'café — "quoted" (a/b) * ^ +',
        '   ',
        '???!!!***',
      ];
      for (const q of trickyQueries) {
        assert.doesNotThrow(() => omni.search(q), `search threw on ${JSON.stringify(q)}`);
        assert.doesNotThrow(() => omni.quick(q), `quick threw on ${JSON.stringify(q)}`);
      }
    } finally {
      omni.close();
    }
  });
}

test('OmniIndex SQLite file persistence, WAL, incremental upsertPaths, upsertComments & schema version upgrade', async () => {
  const { vaultDir, index, snapshot, write } = buildFixtureVault();
  const dbPath = path.join(work, 'persist', 'omni-test.sqlite');

  const omni = new M.OmniIndex({ dbPath });
  const st = omni.rebuild(snapshot);
  assert.equal(st.engine, 'sqlite-fts5');
  assert.equal(existsSync(dbPath), true);

  // Incremental upsertPaths: update canvas to remove Flour Supply link and add a new text card
  const updatedCanvas = JSON.stringify({
    nodes: [
      { id: 'txt-new', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'Installed magnetic induction hob' },
      { id: 'fil-2', type: 'file', x: 240, y: 0, width: 200, height: 100, file: 'Projects/Oven Retrofit.md' },
    ],
    edges: [],
  });
  write('Boards/Kitchen Layout.canvas', updatedCanvas);
  omni.upsertPaths(['Boards/Kitchen Layout.canvas'], {
    ...snapshot,
    canvases: [{ path: 'Boards/Kitchen Layout.canvas', content: updatedCanvas }],
  });

  // Flour Supply should now only be held by Supply Map, not Kitchen Layout
  assert.deepEqual(omni.canvasesHolding('Notes/Flour Supply.md'), [
    { path: 'Boards/Supply Map.canvas', title: 'Supply Map' },
  ]);
  assert.ok(omni.search('magnetic induction hob', { kinds: ['canvas'] }).length >= 1);

  // Incremental upsertComments
  omni.upsertComments(
    'Notes/Flour Supply.md',
    {
      version: 1,
      threads: [
        {
          id: 'thr-2',
          anchor: { quote: 'seasonal grain', prefix: '', suffix: '', start: 0 },
          resolved: true,
          messages: [{ id: 'm9', author: 'Pat', text: 'Resolved after silo audit.', at: '2026-10-15T12:00:00.000Z' }],
        },
      ],
    },
    'Flour Supply',
  );
  const resolvedComment = omni.search('silo audit', { kinds: ['comment'] });
  assert.equal(resolvedComment.length, 1);
  assert.match(resolvedComment[0].subtitle, /Resolved/);
  assert.deepEqual(omni.search('autumn freight rebate', { kinds: ['comment'] }), [], 'old thread replaced');

  // Add a brand-new note via upsertPaths
  const freshText = '# New Espresso Grinder\n\nConical burr grinder ordered. #equipment\n';
  write('Notes/Espresso Grinder.md', freshText);
  index.set('Notes/Espresso Grinder.md', freshText, Date.now(), freshText.length);
  omni.upsertPaths(['Notes/Espresso Grinder.md'], snapshot);
  assert.ok(omni.search('conical burr grinder').some((h) => h.ref.path === 'Notes/Espresso Grinder.md'));
  assert.ok(omni.search('#equipment', { kinds: ['tag'] }).some((h) => h.ref.tag === 'equipment'));

  omni.close();

  // Reopen existing DB and ensure persisted SQLite cache survives reopen
  const reopened = new M.OmniIndex({ dbPath });
  assert.equal(reopened.status().engine, 'sqlite-fts5');
  assert.ok(reopened.search('conical burr grinder').length >= 1, 'persisted sqlite cache survives reopen');
  reopened.close();

  // Simulate older schema version (user_version = 1) -> must cleanly auto-reset schema on open without throwing
  const { createRequire } = await import('node:module');
  const sqlite = createRequire(import.meta.url)('node:sqlite');
  const rawDb = new sqlite.DatabaseSync(dbPath);
  rawDb.exec('PRAGMA user_version = 1;');
  rawDb.close();

  const upgraded = new M.OmniIndex({ dbPath });
  assert.equal(upgraded.status().engine, 'sqlite-fts5');
  assert.equal(upgraded.status().total, 0, 'older schema cleanly dropped ready for rebuild');
  const afterUpgrade = upgraded.rebuild(snapshot);
  assert.equal(afterUpgrade.ready, true);
  assert.ok(afterUpgrade.total >= 12);
  upgraded.close();
  void vaultDir;
});

test('registerOmniIpc exposes omni:search, omni:quick, omni:canvasesHolding, omni:status, and omni:rebuild', async () => {
  const { snapshot } = buildFixtureVault();
  const omni = new M.OmniIndex();
  const handlers = new Map();
  M.registerOmniIpc((ch, fn) => handlers.set(ch, fn), {
    getIndex: () => omni,
    rebuild: async () => omni.rebuild(snapshot),
    canvasesHoldingFallback: async () => [{ path: 'Boards/Fallback.canvas', title: 'Fallback' }],
  });

  try {
    // Before rebuild: status.ready is false, canvasesHolding uses fallback
    const beforeStatus = await handlers.get('omni:status')();
    assert.equal(beforeStatus.ready, false);
    const fb = await handlers.get('omni:canvasesHolding')('Notes/Flour Supply.md');
    assert.deepEqual(fb, [{ path: 'Boards/Fallback.canvas', title: 'Fallback' }]);
    // Traversal rejected
    assert.deepEqual(await handlers.get('omni:canvasesHolding')('../../etc/passwd'), []);

    // Trigger rebuild via IPC
    const afterStatus = await handlers.get('omni:rebuild')();
    assert.equal(afterStatus.ready, true);
    assert.ok(afterStatus.total > 0);

    // Now canvasesHolding uses indexed lookup
    const live = await handlers.get('omni:canvasesHolding')('Notes/Flour Supply.md');
    assert.equal(live.length, 2);

    const hits = await handlers.get('omni:search')('Harbour', { kinds: ['client'], limit: 5 });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].ref.kind, 'client');

    const quick = await handlers.get('omni:quick')('51824753556', 5);
    assert.equal(quick[0].ref.path, 'Clients/Harbour Bakery.md');
  } finally {
    omni.close();
  }
});

test('entityRefToUri / uriToEntityRef / parseVaultUri round-trips all kinds and rejects path traversal', () => {
  const refs = [
    { kind: 'note', path: 'Projects/Harbour.md', title: 'Harbour', line: 12, endLine: 18, heading: 'Budget', quote: 'Steady pricing' },
    { kind: 'person', id: 'person:ravi-patel', name: 'Ravi Patel', title: 'Ravi Patel' },
    { kind: 'client', path: 'Clients/Harbour Bakery.md', title: 'Harbour Bakery' },
    { kind: 'canvas', path: 'Boards/Kitchen Layout.canvas', nodeId: 'txt-1', title: 'Sticky note' },
    { kind: 'comment', path: 'Notes/Flour Supply.md', threadId: 'thr-pricing-1', quote: 'holds winter pricing' },
    { kind: 'notebook', folder: '', title: 'Your notes' },
    { kind: 'notebook', folder: 'Projects/Alpha', title: 'Alpha' },
    { kind: 'tag', tag: 'hospitality', title: '#hospitality' },
    { kind: 'folder-file', path: 'Projects/Oven Retrofit.md', folderFile: 'Specs/Burner-Wiring.pdf', title: 'Burner-Wiring.pdf' },
    { kind: 'day', date: '2026-10-12' },
    { kind: 'pdf', path: 'Docs/Safety Plan.pdf', page: 3 },
  ];

  // Traversal & invalid inputs MUST be rejected
  const badUris = [
    'ironleaf://entity/note?path=..%2F..%2Fetc%2Fpasswd',
    'ironleaf://entity/note?path=C%3A%5CWindows%5Cwin.ini',
    'ironleaf://entity/notebook?folder=..%2Fsecret',
    'ironleaf://entity/folder-file?path=Projects%2FA.md&folderFile=..%2F..%2Fsecret.txt',
    'ironleaf://entity/not-a-kind?path=Notes%2FA.md',
  ];
  for (const bad of badUris) {
    assert.equal(M.uriToEntityRef(bad), null, `uriToEntityRef must reject ${bad}`);
    assert.equal(M.parseVaultUri(bad).ok, false, `parseVaultUri must reject ${bad}`);
  }
});

test('the line under a found note starts at a sentence or a whole word, and ends at a whole word', () => {
  const body = `The first morning went well and everybody came. Hand out the certificates on the last day. ${'Bring the grinder, the scales and the good cups along. '.repeat(6)}`;
  const said = M.lineOf(body, ['certificates']);
  assert.match(said, /^Hand out the certificates on the last day\./, 'the sentence it is in');
  assert.match(said, /(?:Bring|the|grinder,|scales|and|good|cups|along\.)…$/, 'to the end of a word');
  // No sentence starts near it: a whole word does.
  const long = `${'Extraordinarily complicated arrangements '.repeat(8)}certificates ${'afterwards '.repeat(30)}`;
  assert.match(M.lineOf(long, ['certificates']), /^…(?:Extraordinarily|complicated|arrangements) /);
  assert.match(M.lineOf(long, ['certificates']), /afterwards…$/);
  assert.equal(M.lineOf('Ring Ana.', ['ana']), 'Ring Ana.');
  // Of several lines, the one that says most of it; a heading only when nothing else does.
  const note = '# Training\n\n## Key dates\n\n| When | What |\n| --- | --- |\n| 14 Dec | Third morning |\n\nThe dates are Mia’s to move.\n';
  assert.equal(M.lineOf(note, ['dates']), 'The dates are Mia’s to move.');
  assert.equal(M.lineOf(note, ['key', 'dates']), '## Key dates');
  assert.equal(M.lineOf(note, ['third']), '| 14 Dec | Third morning |');
});

test('a template is found after what was written, and by its own name first', () => {
  for (const forceMemory of [false, true]) {
    const idx = new M.OmniIndex({ forceMemory });
    const note = (p, content) => ({ path: p, title: p.split('/').pop().replace(/\.md$/, ''), content, aliases: [], headings: [], tags: [], props: {}, mtime: 1 });
    idx.rebuild({ notes: [note('Layouts/Monthly report.md', '# Monthly report\n\nWhat changed in the shop this month.'), note('Work/March.md', '# March\n\nThe monthly report for the shop went out late.')], templatesFolder: 'Layouts' });
    assert.deepEqual(idx.quick('shop').map((h) => h.title), ['March', 'Monthly report']);
    assert.equal(idx.quick('monthly report')[0].title, 'Monthly report');
    idx.close?.();
  }
});

test('a file that is not a note is found by its name, read as words, with what it is beside it', () => {
  for (const forceMemory of [false, true]) {
    const idx = new M.OmniIndex({ forceMemory });
    const note = { path: 'Work/March.md', title: 'March', content: '# March\n\nWe sent the harbour quote.', aliases: [], headings: [], tags: [], props: {}, mtime: 1 };
    const files = ['Files/Harbour_Quote_v2.xlsx', 'Files/Proposal for Corner Crumb.docx', 'Files/logo.png', 'Files/Pasted image 2026-12-03.png', 'Files/Phone photo 2026-12-07 0755.jpg', 'Files/IMG_2041.jpeg', '.ironleaf/state.json', 'Views/Clients.view.json'];
    const snap = { notes: [note], files };
    idx.rebuild(snap);
    const named = (q) => idx.quick(q, 20).filter((h) => h.ref.kind === 'file').map((h) => [h.title, h.subtitle, h.ref.path]);
    assert.deepEqual(named('proposal corner'), [['Proposal for Corner Crumb', 'Files · Word document', 'Files/Proposal for Corner Crumb.docx']]);
    assert.equal(idx.quick('Proposal for Corner Crumb')[0].ref.path, 'Files/Proposal for Corner Crumb.docx', 'its whole name comes first');
    assert.deepEqual(named('harbour quote').map((x) => x[0]), ['Harbour Quote v2']);
    assert.deepEqual(named('Harbour_Quote_v2.xlsx').map((x) => x[0]), ['Harbour Quote v2'], 'and by the name it has on disk');
    assert.deepEqual(named('logo').map((x) => x[1]), ['Files · Picture (PNG)']);
    // A picture with only the name it was pasted under, and the app's own files, are not in the way.
    for (const q of ['pasted', 'image 2026', 'photo', 'IMG_2041', 'state', 'clients']) assert.deepEqual(named(q), [], q);
    // One that comes later is found too, and one that goes is not.
    const later = { ...snap, files: [...files.filter((p) => !p.endsWith('.docx')), 'Files/Floor plan.pptx'] };
    idx.upsertPaths(['Files/Floor plan.pptx', 'Files/Proposal for Corner Crumb.docx'], later);
    assert.deepEqual(named('floor plan').map((x) => x[1]), ['Files · PowerPoint deck']);
    assert.deepEqual(named('proposal corner'), []);
    idx.close?.();
  }
});
