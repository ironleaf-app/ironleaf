// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phase4-onenote-ink.test.mjs
// Comprehensive verification of Phase 4B:
//   1. Tactile Notebook Binder model, frontmatter helpers, cycle safety, and BinderView wiring
//   2. Direct PDF Vector Ink annotations (normalized coords, RDP simplification, hit-test eraser, SVG path, sidecar safety)
//   3. Unified Synced Audio-to-Notes parser, karaoke lookup, timestamp formatting, and NoteView mount
//   4. Floating Sticky Notes portable Markdown serialization/parsing & StickiesBoard wiring
//   5. Modular Main IPC Registrar (ink:read/save, stickies CRUD, ocr:copyImageText, path traversal & private guards)

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase4b-'));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const shared = (f) => JSON.stringify(path.join(root, 'src', 'shared', f));
  const main = (f) => JSON.stringify(path.join(root, 'src', 'main', f));
  writeFileSync(
    entry,
    [
      `export * from ${shared('binder.ts')};`,
      `export * from ${shared('ink-annotations.ts')};`,
      `export * from ${shared('synced-audio.ts')};`,
      `export * from ${shared('stickies.ts')};`,
      `export { registerInkStickiesIpc } from ${main('ipc/ink-stickies.ts')};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    output: { file: path.join(work, 'phase4b.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  M = await import(pathToFileURL(path.join(work, 'phase4b.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Tactile Notebook Binder ──────────────────────────────────────────────────────────────────────────────────────

test('Binder: builds 4-level hierarchy with coloured section tabs, ordering, and nested subpages', () => {
  const notes = [
    { path: 'Work/Projects/Roadmap.md', title: 'Roadmap', props: { section_color: 'indigo', binder_order: 1 } },
    { path: 'Work/Projects/Q3 Plan.md', title: 'Q3 Plan', props: { parent: 'Roadmap', binder_order: 2 } },
    { path: 'Work/Projects/Q3 Milestones.md', title: 'Q3 Milestones', props: { parent: '[[Q3 Plan]]', binder_order: 1 } },
    { path: 'Work/Projects/Backlog.md', title: 'Backlog', props: { binder_order: 5 } },
    { path: 'Work/Overview.md', title: 'Overview', props: { section_color: 'amber' } },
    { path: 'Personal/Travel/Japan.md', title: 'Japan', props: { section_color: 'rose' } },
    { path: 'Scratchpad.md', title: 'Scratchpad', props: {} },
    { path: 'Private notes/Secret.md', title: 'Secret', props: {} },
    { path: '.hidden/Internal.md', title: 'Internal', props: {} },
  ];
  const folders = ['Work', 'Work/Projects', 'Work/Empty Section', 'Personal', 'Personal/Travel', 'Private notes', '.hidden'];

  const tree = M.buildBinderTree(notes, folders);

  // Private & dotfolders excluded; 7 visible notes across Personal, Work, and root Vault.
  assert.equal(tree.totalPages, 7);
  assert.deepEqual(
    tree.notebooks.map((n) => n.name),
    ['Personal', 'Work', 'Vault'],
  );

  const workNb = tree.notebooks.find((n) => n.name === 'Work');
  assert.ok(workNb);
  assert.equal(workNb.pageCount, 5);
  assert.deepEqual(
    workNb.sections.map((s) => s.name),
    ['General', 'Empty Section', 'Projects'],
  );

  const generalSec = workNb.sections.find((s) => s.name === 'General');
  assert.equal(generalSec.color, 'amber');
  assert.equal(generalSec.pages.length, 1);

  const projSec = workNb.sections.find((s) => s.name === 'Projects');
  assert.equal(projSec.color, 'indigo');
  assert.equal(projSec.pages.length, 2); // Roadmap + Backlog at top level
  assert.equal(projSec.pages[0].title, 'Roadmap');
  assert.equal(projSec.pages[0].depth, 0);
  assert.equal(projSec.pages[0].children.length, 1);
  assert.equal(projSec.pages[0].children[0].title, 'Q3 Plan');
  assert.equal(projSec.pages[0].children[0].depth, 1);
  assert.equal(projSec.pages[0].children[0].children.length, 1);
  assert.equal(projSec.pages[0].children[0].children[0].title, 'Q3 Milestones');
  assert.equal(projSec.pages[0].children[0].children[0].depth, 2);
  assert.equal(projSec.pages[1].title, 'Backlog');

  const flat = M.flattenBinderPages(projSec.pages);
  assert.deepEqual(
    flat.map((p) => `${p.depth}:${p.title}`),
    ['0:Roadmap', '1:Q3 Plan', '2:Q3 Milestones', '0:Backlog'],
  );
});

test('Binder: cycle safety handles self-parent, 2-cycle, 3-cycle, and missing parents without dropping notes', () => {
  const notes = [
    { path: 'Lab/Notes/Self.md', title: 'Self', props: { parent: 'Self' } },
    { path: 'Lab/Notes/Alpha.md', title: 'Alpha', props: { parent: 'Beta' } },
    { path: 'Lab/Notes/Beta.md', title: 'Beta', props: { parent: 'Alpha' } },
    { path: 'Lab/Notes/One.md', title: 'One', props: { parent: 'Three' } },
    { path: 'Lab/Notes/Two.md', title: 'Two', props: { parent: 'One' } },
    { path: 'Lab/Notes/Three.md', title: 'Three', props: { parent: 'Two' } },
    { path: 'Lab/Notes/Orphan.md', title: 'Orphan', props: { parent: 'Does Not Exist' } },
  ];

  const tree = M.buildBinderTree(notes, ['Lab', 'Lab/Notes']);
  const sec = tree.notebooks[0].sections[0];
  const flat = M.flattenBinderPages(sec.pages);

  // Every note appears exactly once; no infinite recursion, no dropped pages.
  assert.equal(flat.length, 7);
  assert.equal(new Set(flat.map((p) => p.title)).size, 7);
  // Self and Orphan remain roots (depth 0).
  assert.equal(flat.find((p) => p.title === 'Self').depth, 0);
  assert.equal(flat.find((p) => p.title === 'Orphan').depth, 0);
});

test('Binder: setPageParentFrontmatter, setSectionColorMeta, and setBinderOrderMeta round-trip cleanly', () => {
  const start = '# Spec\n\nBody text stays intact.\n';
  const withParent = M.setPageParentFrontmatter(start, 'Architecture');
  assert.match(withParent, /^---\n[\s\S]*parent:\s*Architecture[\s\S]*---\n/);
  assert.ok(withParent.includes('Body text stays intact.'));

  const withColor = M.setSectionColorMeta(withParent, 'teal');
  assert.match(withColor, /section_color:\s*teal/);
  assert.match(withColor, /parent:\s*Architecture/);

  const withOrder = M.setBinderOrderMeta(withColor, 3);
  assert.match(withOrder, /binder_order:\s*3/);

  const cleared = M.setPageParentFrontmatter(withOrder, null);
  assert.ok(!/parent:/i.test(cleared));
  assert.match(cleared, /section_color:\s*teal/);
  assert.ok(cleared.includes('Body text stays intact.'));
});

// ── 2. Direct Vector Ink Annotations ────────────────────────────────────────────────────────────────────────────────

test('Ink: normalized coordinates, RDP simplification, eraser hit-testing, and SVG paths', () => {
  const pt = M.normalizeInkPoint(250, 500, 1000, 1000, 0.72);
  assert.deepEqual(pt, [0.25, 0.5, 0.72]);

  const clamped = M.normalizeInkPoint(-50, 2000, 500, 500, 2.5);
  assert.deepEqual(clamped, [0, 1, 1]);

  // Dense collinear points along a straight horizontal segment + sharp corner
  const dense = [
    [0.1, 0.2, 0.5],
    [0.2, 0.2001, 0.6],
    [0.3, 0.1999, 0.6],
    [0.4, 0.2, 0.7],
    [0.5, 0.2, 0.8], // sharp corner
    [0.5, 0.4, 0.7],
    [0.5, 0.6, 0.7],
    [0.5, 0.8, 0.9],
  ];
  const simplified = M.simplifyInkPoints(dense, 0.002);
  assert.ok(simplified.length < dense.length, 'collinear points collapsed');
  assert.equal(simplified.length, 3, 'keeps start, corner, and end');
  assert.deepEqual(simplified[0], [0.1, 0.2, 0.5]);
  assert.deepEqual(simplified[1], [0.5, 0.2, 0.8]);
  assert.deepEqual(simplified[2], [0.5, 0.8, 0.9]);

  // Hit-test eraser
  const strokeA = {
    id: 's1',
    tool: 'pen',
    colorToken: 'ink',
    width: 3.5,
    points: [
      [0.1, 0.1, 0.5],
      [0.9, 0.1, 0.5],
    ],
  };
  const strokeB = {
    id: 's2',
    tool: 'highlighter',
    colorToken: 'amber',
    width: 18,
    points: [
      [0.1, 0.8, 0.5],
      [0.9, 0.8, 0.5],
    ],
  };
  const strokeDot = {
    id: 's3',
    tool: 'pen',
    colorToken: 'rose',
    width: 4,
    points: [[0.5, 0.5, 0.8]],
  };

  // Erase near middle of strokeA segment
  const afterEraseA = M.eraseStrokesNear([strokeA, strokeB, strokeDot], 0.5, 0.105, 0.02);
  assert.deepEqual(
    afterEraseA.map((s) => s.id),
    ['s2', 's3'],
  );

  // Erase single-point dot stroke
  const afterEraseDot = M.eraseStrokesNear(afterEraseA, 0.505, 0.505, 0.02);
  assert.deepEqual(
    afterEraseDot.map((s) => s.id),
    ['s2'],
  );

  // SVG path scaling
  const path2 = M.strokeToSvgPath(strokeA, 800, 1000);
  assert.equal(path2, 'M 80 100 L 720 100');

  const pathCurve = M.strokeToSvgPath({ ...strokeA, points: simplified }, 1000, 1000);
  assert.ok(pathCurve.startsWith('M 100 200 Q 500 200 '), `smooth quadratic path: ${pathCurve}`);
  assert.ok(pathCurve.endsWith(' L 500 800'));

  const pathDot = M.strokeToSvgPath(strokeDot, 600, 800);
  assert.match(pathDot, /^M 300 400 L 300\.01 400$/);
});

test('Ink: sidecar path helper formats <pdfPath> (ink).json and rejects unsafe paths', () => {
  assert.equal(M.inkSidecarPathFor('Papers/Climate.pdf'), 'Papers/Climate.pdf (ink).json');
  assert.equal(M.inkSidecarPathFor('Report.pdf'), 'Report.pdf (ink).json');

  assert.throws(() => M.inkSidecarPathFor('../outside.pdf'));
  assert.throws(() => M.inkSidecarPathFor('Docs/../../etc/passwd'));
  assert.throws(() => M.inkSidecarPathFor('/abs/path.pdf'));
  assert.throws(() => M.inkSidecarPathFor('C:/Windows/file.pdf'));
  assert.throws(() => M.inkSidecarPathFor('Private notes/Secret.pdf'));
  assert.throws(() => M.inkSidecarPathFor(''));
});

// ── 3. Unified Synced Audio-to-Notes ────────────────────────────────────────────────────────────────────────────────

test('Synced Audio: parses [MM:SS] & [H:MM:SS] marks, audio embeds, recording frontmatter, and karaoke lookup', () => {
  const md = [
    '---',
    'title: Q3 Architecture Review',
    'recording: Recordings/q3-review.m4a',
    '---',
    '',
    '# Q3 Architecture Review',
    '',
    '- [ ] Regular unchecked task is NOT a timestamp',
    '- [x] Completed task is NOT a timestamp',
    '- [00:15] Introductions and goals',
    '- [02:30] Storage layer benchmarks',
    '',
    '```txt',
    '[05:00] Inside code fence should be ignored',
    '```',
    '',
    '**[1:02:05]** Final sign-off and next steps',
  ].join('\n');

  const parsed = M.parseSyncedAudioMarks(md);
  assert.equal(parsed.audioRef, 'Recordings/q3-review.m4a');
  assert.equal(parsed.marks.length, 3);
  assert.deepEqual(
    parsed.marks.map((m) => ({ seconds: m.seconds, label: m.label, text: m.text, line: m.line })),
    [
      { seconds: 15, label: '00:15', text: 'Introductions and goals', line: 9 },
      { seconds: 150, label: '02:30', text: 'Storage layer benchmarks', line: 10 },
      { seconds: 3725, label: '1:02:05', text: 'Final sign-off and next steps', line: 16 },
    ],
  );

  // Karaoke active line lookup
  assert.equal(M.activeLineAtTime(parsed.marks, 0), -1);
  assert.equal(M.activeLineAtTime(parsed.marks, 14.9), -1);
  assert.equal(M.activeLineAtTime(parsed.marks, 15), 9);
  assert.equal(M.activeLineAtTime(parsed.marks, 149.9), 9);
  assert.equal(M.activeLineAtTime(parsed.marks, 150), 10);
  assert.equal(M.activeLineAtTime(parsed.marks, 3725), 16);
  assert.equal(M.activeLineAtTime(parsed.marks, 5000), 16);

  // Embed extraction fallback when no recording: frontmatter
  const embedMd = 'Lecture notes\n\n![[Lectures/week-4.mp3]]\n\n[01:05] Opening theorem\n';
  const embedParsed = M.parseSyncedAudioMarks(embedMd);
  assert.equal(embedParsed.audioRef, 'Lectures/week-4.mp3');
  assert.equal(embedParsed.marks.length, 1);
  assert.equal(embedParsed.marks[0].seconds, 65);

  // Format timestamp
  assert.equal(M.formatTimestamp(0), '00:00');
  assert.equal(M.formatTimestamp(84), '01:24');
  assert.equal(M.formatTimestamp(3725), '1:02:05');
});

// ── 4. Floating Sticky Notes ────────────────────────────────────────────────────────────────────────────────────────

test('Stickies: portable Markdown serialization/parsing round-trip and converters', () => {
  const ts = Date.parse('2026-12-23T04:41:28.000Z');
  const md = M.serializeStickyMarkdown({
    text: 'Call Sam about Q4 quote\nRemember GST breakdown',
    color: 'leaf',
    pinned: true,
    updated: ts,
  });

  assert.match(md, /^---\ntype: sticky\nsticky_color: leaf\npinned: true\nupdated: /);
  assert.ok(md.includes('Call Sam about Q4 quote\nRemember GST breakdown'));

  const parsed = M.parseStickyMarkdown('Inbox/Stickies/call-sam.md', md);
  assert.equal(parsed.path, 'Inbox/Stickies/call-sam.md');
  assert.equal(parsed.slug, 'call-sam');
  assert.equal(parsed.color, 'leaf');
  assert.equal(parsed.pinned, true);
  assert.equal(parsed.updated, ts);
  assert.equal(parsed.text, 'Call Sam about Q4 quote\nRemember GST breakdown');

  // Unpinned round-trip
  const unpinnedMd = M.serializeStickyMarkdown({ text: 'Quick idea', color: 'rose', pinned: false, updated: ts });
  const unpinned = M.parseStickyMarkdown('Inbox/Stickies/quick-idea.md', unpinnedMd);
  assert.equal(unpinned.pinned, false);
  assert.equal(unpinned.color, 'rose');

  // Path validation
  assert.equal(M.isStickyPath('Inbox/Stickies/call-sam.md'), true);
  assert.equal(M.isStickyPath('Inbox/Stickies/../escape.md'), false);
  assert.equal(M.isStickyPath('Work/Other.md'), false);
  assert.equal(M.isStickyPath('Inbox/Stickies/not-markdown.txt'), false);

  // Promotion converters
  const full = M.stickyToNoteContent(parsed);
  assert.equal(full.title, 'Call Sam about Q4 quote');
  assert.ok(full.markdown.startsWith('# Call Sam about Q4 quote\n'));
  assert.equal(M.stickyToTaskLine(parsed), '- [ ] Call Sam about Q4 quote');
});

// ── 5. Modular Main IPC Registrar ───────────────────────────────────────────────────────────────────────────────────

test('IPC: registerInkStickiesIpc handles ink read/save, traversal rejection, stickies CRUD, and ocr:copyImageText', async () => {
  const vaultDir = mkdtempSync(path.join(tmpdir(), 'nv-phase4b-vault-'));
  try {
    mkdirSync(path.join(vaultDir, 'Docs'), { recursive: true });
    writeFileSync(path.join(vaultDir, 'Docs', 'Spec.pdf'), '%PDF-1.4\n', 'utf8');
    writeFileSync(path.join(vaultDir, 'Docs', 'Diagram.png'), Buffer.from([137, 80, 78, 71]));
    writeFileSync(path.join(vaultDir, 'Docs', 'Note.md'), '# Plain note\n', 'utf8');

    const handlers = new Map();
    const ocrCalls = [];
    const changed = [];

    const fakeOcrEngine = {
      async available() {
        return { ok: true };
      },
      async languages() {
        return [{ tag: 'en-AU', name: 'English (Australia)' }];
      },
      async readImage(abs, lang) {
        ocrCalls.push({ abs, lang });
        return {
          width: 800,
          height: 600,
          lang: 'en-AU',
          lines: [
            { text: 'Invoice #4021', box: [10, 10, 200, 30], words: [] },
            { text: 'Total due: $1,250.00', box: [10, 50, 240, 30], words: [] },
          ],
        };
      },
      async readPdfPage() {
        return { width: 0, height: 0, lines: [] };
      },
    };

    M.registerInkStickiesIpc(
      (channel, fn) => handlers.set(channel, fn),
      {
        vaultRoot: () => vaultDir,
        ocrEngine: fakeOcrEngine,
        ocrLang: () => 'en-AU',
        onVaultChanged: (rel) => changed.push(rel),
      },
    );

    // 5a. Ink read (empty before save) -> save -> read back
    const emptyDoc = await handlers.get('ink:read')('Docs/Spec.pdf');
    assert.equal(emptyDoc.version, 1);
    assert.equal(emptyDoc.source, 'Docs/Spec.pdf');
    assert.deepEqual(emptyDoc.pages, {});

    const sampleDoc = {
      version: 1,
      source: 'Docs/Spec.pdf',
      pages: {
        1: [
          {
            id: 'stroke1',
            tool: 'pen',
            colorToken: 'leaf',
            width: 4,
            points: [
              [0.1, 0.2, 0.6],
              [0.4, 0.5, 0.7],
            ],
          },
        ],
      },
    };
    const savedDoc = await handlers.get('ink:save')('Docs/Spec.pdf', sampleDoc);
    assert.equal(savedDoc.pages[1].length, 1);
    assert.ok(existsSync(path.join(vaultDir, 'Docs', 'Spec.pdf (ink).json')), 'atomic ink sidecar created');

    const reloadedDoc = await handlers.get('ink:read')('Docs/Spec.pdf');
    assert.equal(reloadedDoc.pages[1][0].colorToken, 'leaf');
    assert.deepEqual(reloadedDoc.pages[1][0].points, [
      [0.1, 0.2, 0.6],
      [0.4, 0.5, 0.7],
    ]);

    // 5b. Ink traversal & private-path rejection
    await assert.rejects(() => handlers.get('ink:read')('../outside.pdf'));
    await assert.rejects(() => handlers.get('ink:save')('../outside.pdf', sampleDoc));
    await assert.rejects(() => handlers.get('ink:save')('Private notes/Secret.pdf', sampleDoc));
    await assert.rejects(() => handlers.get('ink:read')('/etc/passwd'));

    // 5c. Stickies CRUD
    assert.deepEqual(await handlers.get('stickies:list')(), []);

    const created = await handlers.get('stickies:create')({
      text: 'Buy whiteboard markers',
      color: 'amber',
    });
    assert.equal(created.path, 'Inbox/Stickies/buy-whiteboard-markers.md');
    assert.equal(created.color, 'amber');
    assert.equal(created.pinned, true);
    assert.ok(existsSync(path.join(vaultDir, created.path)));

    // Duplicate title creates unique slug (-2)
    const created2 = await handlers.get('stickies:create')({
      text: 'Buy whiteboard markers',
      color: 'blue',
    });
    assert.equal(created2.path, 'Inbox/Stickies/buy-whiteboard-markers-2.md');

    const listed = await handlers.get('stickies:list')();
    assert.equal(listed.length, 2);

    const updated = await handlers.get('stickies:save')(created.path, {
      text: 'Buy whiteboard markers and eraser',
      color: 'rose',
      pinned: false,
    });
    assert.equal(updated.color, 'rose');
    assert.equal(updated.pinned, false);
    assert.equal(updated.text, 'Buy whiteboard markers and eraser');

    // Reject saving/deleting outside Inbox/Stickies
    await assert.rejects(() => handlers.get('stickies:save')('Docs/Note.md', { text: 'hijack' }));
    await assert.rejects(() => handlers.get('stickies:delete')('../escape.md'));

    const del = await handlers.get('stickies:delete')(created.path);
    assert.equal(del.ok, true);
    assert.equal(del.deleted, true);
    assert.ok(!existsSync(path.join(vaultDir, created.path)));
    assert.equal((await handlers.get('stickies:list')()).length, 1);
    assert.ok(changed.includes(created.path));

    // 5d. Cross-platform ocr:copyImageText
    const ocrRes = await handlers.get('ocr:copyImageText')('Docs/Diagram.png');
    assert.equal(ocrRes.path, 'Docs/Diagram.png');
    assert.equal(ocrRes.text, 'Invoice #4021\nTotal due: $1,250.00');
    assert.deepEqual(ocrRes.lines, ['Invoice #4021', 'Total due: $1,250.00']);
    assert.equal(ocrCalls.length, 1);
    assert.equal(ocrCalls[0].abs, path.join(vaultDir, 'Docs', 'Diagram.png'));
    assert.equal(ocrCalls[0].lang, 'en-AU');

    // Reject non-image, private, and traversal paths
    await assert.rejects(() => handlers.get('ocr:copyImageText')('Docs/Note.md'));
    await assert.rejects(() => handlers.get('ocr:copyImageText')('../outside.png'));
    await assert.rejects(() => handlers.get('ocr:copyImageText')('Private notes/secret.png'));
  } finally {
    rmSync(vaultDir, { recursive: true, force: true });
  }
});

// ── 6. Renderer & CSS Wiring Checks ─────────────────────────────────────────────────────────────────────────────────

test('Wiring: renderer components and CSS sheet are cleanly mounted', () => {
  const binder = read('src/renderer/src/views/BinderView.tsx');
  assert.ok(binder.includes('buildBinderTree') && binder.includes('openEntity') && binder.includes('whereOf'));

  const pdfView = read('src/renderer/src/views/pdf/PdfView.tsx');
  assert.ok(pdfView.includes('PdfInkOverlay') && pdfView.includes('PdfInkToolbar') && pdfView.includes('usePdfInk'));

  const noteView = read('src/renderer/src/views/NoteView.tsx');
  assert.ok(noteView.includes('SyncedAudioBar') && noteView.includes('parseSyncedAudioMarks'));

  const stickies = read('src/renderer/src/views/StickiesBoard.tsx');
  assert.ok(stickies.includes('window.nv?.popout?.open') && stickies.includes('stickyToNoteContent') && stickies.includes('stickyToTaskLine'));

  const mainTsx = read('src/renderer/src/main.tsx');
  assert.ok(mainTsx.includes("./styles/phase4-onenote.css"));
});
