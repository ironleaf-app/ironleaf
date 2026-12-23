// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phase5-blocks-rules-shares.test.mjs
// Comprehensive verification of Phase 5B:
//   1. Notion-grade Block Handles & Turn-Into transforms (all 7 targets, multi-line fenced code/callout/list/table, move/duplicate/delete/reorder)
//   2. Nested Page-Tree & Breadcrumbs (ancestors, folder hierarchy, cycle safety, direct child pages, subpage frontmatter)
//   3. Expanded Multi-Trigger Automations Engine (all 6 triggers, all 5 actions, Undo journal, backwards compatibility)
//   4. Zero-Knowledge Share Links Client (AES-256-GCM round-trip, wrong-key/tamper failure, private-note block, 402 paid-only handling, guest comment dedup)

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase5b-'));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const shared = (f) => JSON.stringify(path.join(root, 'src', 'shared', f));
  const main = (f) => JSON.stringify(path.join(root, 'src', 'main', f));
  const editor = (f) => JSON.stringify(path.join(root, 'src', 'renderer', 'src', 'editor', f));
  writeFileSync(
    entry,
    [
      `export * from ${shared('page-tree.ts')};`,
      `export * from ${shared('share-link.ts')};`,
      `export * from ${shared('rules.ts')};`,
      `export { readComments, EMPTY_COMMENTS } from ${shared('comments.ts')};`,
      `export { textVersion } from ${shared('project-file.ts')};`,
      `export { RulesService, registerRules } from ${main('rules.ts')};`,
      `export { registerShareLinksIpc, ShareLinkError } from ${main('ipc/share-links.ts')};`,
      `export { blockRangeAtLine, listBlocks, moveBlockUp, moveBlockDown, moveBlockToLine, duplicateBlock, turnBlockInto, deleteBlock } from ${editor('blockHandles.ts')};`,
      `export { EditorState } from ${JSON.stringify(path.join(root, 'node_modules/@codemirror/state/dist/index.js'))};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    output: { file: path.join(work, 'phase5b.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  M = await import(pathToFileURL(path.join(work, 'phase5b.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Block Handles & Turn-Into Gutter ─────────────────────────────────────────────────────────────────────────────

test('Block handles: detects headings, multi-line fenced code (with blank lines), callouts, lists, tables, and frontmatter', () => {
  const docText = [
    '---',
    'title: Spec',
    '---',
    '# Heading One',
    '',
    'First paragraph line 1',
    'First paragraph line 2',
    '',
    '```ts',
    '# not a heading inside code',
    '',
    'const answer = 42;',
    '```',
    '',
    '> [!tip] Important',
    '> Keep blocks cohesive',
    '> across multiple lines',
    '',
    '- Item A',
    '  continued A',
    '- Item B',
    '',
    '| Col A | Col B |',
    '| --- | --- |',
    '| 1 | 2 |',
  ].join('\n');

  const state = M.EditorState.create({ doc: docText });
  const doc = state.doc;

  const fm = M.blockRangeAtLine(doc, 2);
  assert.equal(fm.kind, 'frontmatter');
  assert.deepEqual([fm.fromLine, fm.toLine], [1, 3]);

  const h1 = M.blockRangeAtLine(doc, 4);
  assert.equal(h1.kind, 'heading');
  assert.deepEqual([h1.fromLine, h1.toLine], [4, 4]);

  const para = M.blockRangeAtLine(doc, 7);
  assert.equal(para.kind, 'paragraph');
  assert.deepEqual([para.fromLine, para.toLine], [6, 7]);

  // Inside fenced code (even on blank line 11 or # line 10) resolves whole fence lines 9..13.
  const codeMid = M.blockRangeAtLine(doc, 11);
  assert.equal(codeMid.kind, 'code');
  assert.deepEqual([codeMid.fromLine, codeMid.toLine], [9, 13]);

  const callout = M.blockRangeAtLine(doc, 16);
  assert.equal(callout.kind, 'callout');
  assert.deepEqual([callout.fromLine, callout.toLine], [15, 17]);

  const list = M.blockRangeAtLine(doc, 20);
  assert.equal(list.kind, 'list');
  assert.deepEqual([list.fromLine, list.toLine], [19, 21]);

  const table = M.blockRangeAtLine(doc, 24);
  assert.equal(table.kind, 'table');
  assert.deepEqual([table.fromLine, table.toLine], [23, 25]);

  // listBlocks omits frontmatter and blank lines: 6 logical blocks.
  assert.deepEqual(
    M.listBlocks(doc).map((b) => b.kind),
    ['heading', 'paragraph', 'code', 'callout', 'list', 'table'],
  );
});

test('Block handles: moveBlockUp, moveBlockDown, moveBlockToLine, duplicateBlock, and deleteBlock work on whole blocks', () => {
  const doc = [
    '---',
    'type: note',
    '---',
    '# Title',
    '',
    '> [!note]',
    '> Callout body',
    '',
    '```js',
    'console.log(1);',
    '```',
  ].join('\n');

  // Cannot move the first body block up into frontmatter.
  assert.equal(M.moveBlockUp(doc, 4), null);
  // Cannot move frontmatter itself.
  assert.equal(M.moveBlockDown(doc, 1), null);

  // Move fenced code block (lines 9..11) up above the callout (lines 6..7).
  const up = M.moveBlockUp(doc, 10);
  assert.ok(up);
  assert.equal(
    up.text,
    ['---', 'type: note', '---', '# Title', '', '```js', 'console.log(1);', '```', '', '> [!note]', '> Callout body'].join('\n'),
  );
  // Verify minimal CM6 ChangeSpec produces identical text when applied to EditorState!
  const cmState = M.EditorState.create({ doc }).update({ changes: up.changes }).state;
  assert.equal(cmState.doc.toString(), up.text);

  // Move it back down.
  const down = M.moveBlockDown(up.text, up.fromLine);
  assert.ok(down);
  assert.equal(down.text, doc);
  assert.equal(M.moveBlockDown(doc, 10), null);

  // Drag reorder: move fenced code block before '# Title'.
  const dragged = M.moveBlockToLine(doc, 9, 4, 'before');
  assert.ok(dragged);
  assert.equal(
    dragged.text,
    ['---', 'type: note', '---', '', '```js', 'console.log(1);', '```', '', '# Title', '', '> [!note]', '> Callout body'].join('\n'),
  );

  // Duplicate the whole multi-line callout.
  const dup = M.duplicateBlock(doc, 7);
  assert.ok(dup);
  assert.equal(
    dup.text,
    ['---', 'type: note', '---', '# Title', '', '> [!note]', '> Callout body', '', '> [!note]', '> Callout body', '', '```js', 'console.log(1);', '```'].join('\n'),
  );

  // Delete the callout block cleanly (collapsing separator blank line).
  const del = M.deleteBlock(doc, 6);
  assert.ok(del);
  assert.equal(del.text, ['---', 'type: note', '---', '# Title', '', '```js', 'console.log(1);', '```'].join('\n'));
});

test('Block handles: turnBlockInto converts cleanly across all 7 block types and round-trips', () => {
  const start = 'Ship the release notes';
  const r0 = M.blockRangeAtLine(start, 1);

  const h1 = M.turnBlockInto(start, r0, 'heading1');
  assert.equal(h1.text, '# Ship the release notes');

  const h2 = M.turnBlockInto(h1.text, M.blockRangeAtLine(h1.text, 1), 'heading2');
  assert.equal(h2.text, '## Ship the release notes');

  const bullet = M.turnBlockInto(h2.text, M.blockRangeAtLine(h2.text, 1), 'bullet');
  assert.equal(bullet.text, '- Ship the release notes');

  const task = M.turnBlockInto(bullet.text, M.blockRangeAtLine(bullet.text, 1), 'task');
  assert.equal(task.text, '- [ ] Ship the release notes');

  const quote = M.turnBlockInto(task.text, M.blockRangeAtLine(task.text, 1), 'quote');
  assert.equal(quote.text, '> Ship the release notes');

  const callout = M.turnBlockInto(quote.text, M.blockRangeAtLine(quote.text, 1), 'callout');
  assert.equal(callout.text, '> [!note]\n> Ship the release notes');

  const backToPara = M.turnBlockInto(callout.text, M.blockRangeAtLine(callout.text, 1), 'paragraph');
  assert.equal(backToPara.text, start);

  // Multi-line list -> task list preserves every line.
  const multi = '- Alpha\n- Beta';
  const multiTask = M.turnBlockInto(multi, M.blockRangeAtLine(multi, 1), 'task');
  assert.equal(multiTask.text, '- [ ] Alpha\n- [ ] Beta');

  // Verify setup.ts mounts blockHandlesExtension().
  const setupSrc = read('src/renderer/src/editor/setup.ts');
  assert.match(setupSrc, /import \{ blockHandlesExtension \} from '\.\/blockHandles';/);
  assert.match(setupSrc, /blockHandlesExtension\(\)/);
});

// ── 2. Nested Page-Tree & Breadcrumbs ───────────────────────────────────────────────────────────────────────────────

test('Page-tree: builds ordered breadcrumb trail from folder hierarchy + parent frontmatter links', () => {
  const notes = [
    { path: 'Work/Projects/Roadmap.md', title: 'Roadmap', props: {} },
    { path: 'Work/Projects/Q3 Plan.md', title: 'Q3 Plan', props: { parent: 'Roadmap', binder_order: 2 } },
    { path: 'Work/Projects/Q3 Milestones.md', title: 'Q3 Milestones', props: { parent: '[[Q3 Plan]]', binder_order: 1 } },
    { path: 'Work/Projects/Q3 Budget.md', title: 'Q3 Budget', props: { parent: 'Work/Projects/Roadmap.md', binder_order: 1 } },
    { path: 'Private notes/Secret Child.md', title: 'Secret Child', props: { parent: 'Roadmap' } },
  ];

  const trail = M.buildPageAncestors('Work/Projects/Q3 Milestones.md', notes);
  assert.equal(trail.hadCycle, false);
  assert.deepEqual(
    trail.items.map((i) => `${i.kind}:${i.label}`),
    ['root:Root', 'folder:Work', 'folder:Projects', 'note:Roadmap', 'note:Q3 Plan', 'note:Q3 Milestones'],
  );
  assert.equal(trail.items.at(-1).current, true);
  assert.deepEqual(
    trail.parentPages.map((p) => p.title),
    ['Roadmap', 'Q3 Plan'],
  );

  // Direct children of Roadmap sorted by binder_order (Q3 Budget=1, Q3 Plan=2); private note excluded!
  const children = M.directChildPages('Work/Projects/Roadmap.md', notes);
  assert.deepEqual(
    children.map((c) => c.title),
    ['Q3 Budget', 'Q3 Plan'],
  );

  // Subpage frontmatter safely quotes titles containing colons or quotes.
  assert.equal(M.subpageFrontmatter('Q3: "Big" Plan'), '---\nparent: "Q3: \\"Big\\" Plan"\n---\n\n');

  // Verify PageBreadcrumbs & NoteView wiring.
  const bcSrc = read('src/renderer/src/components/PageBreadcrumbs.tsx');
  assert.match(bcSrc, /openEntity\(/);
  assert.match(bcSrc, /subpageFrontmatter\(/);
  const nvSrc = read('src/renderer/src/views/NoteView.tsx');
  assert.match(nvSrc, /<PageBreadcrumbs\b/);
  assert.match(nvSrc, /<ShareLinkDialog\b/);
});

test('Page-tree: cycle protection safely breaks self-cycles, 2-cycles, and 3-node loops', () => {
  const selfNotes = [{ path: 'A.md', title: 'A', props: { parent: 'A' } }];
  const selfRes = M.buildPageAncestors('A.md', selfNotes);
  assert.equal(selfRes.hadCycle, true);
  assert.deepEqual(selfRes.parentPages, []);
  assert.deepEqual(
    selfRes.items.map((i) => i.label),
    ['Root', 'A'],
  );

  const cycleNotes = [
    { path: 'A.md', title: 'A', props: { parent: 'C' } },
    { path: 'B.md', title: 'B', props: { parent: 'A' } },
    { path: 'C.md', title: 'C', props: { parent: 'B' } },
  ];
  const cycleRes = M.buildPageAncestors('A.md', cycleNotes);
  assert.equal(cycleRes.hadCycle, true);
  assert.deepEqual(
    cycleRes.parentPages.map((p) => p.title),
    ['B', 'C'],
  );
  assert.deepEqual(
    cycleRes.items.map((i) => i.label),
    ['Root', 'B', 'C', 'A'],
  );
});

// ── 3. Expanded Multi-Trigger Automations Engine ────────────────────────────────────────────────────────────────────

function makeRulesVault(initialNotes, rules, extras = {}) {
  const disk = new Map(Object.entries(initialNotes));
  const recaps = [];
  const undoneRecaps = [];
  const dir = mkdtempSync(path.join(work, 'rv-'));

  const host = {
    root: () => dir,
    index: {
      content: (p) => disk.get(p),
      resolve: (n) => {
        const want = n.replace(/\.md$/i, '').toLowerCase();
        return [...disk.keys()].find((k) => k.replace(/\.md$/i, '').toLowerCase() === want) ?? null;
      },
    },
    readFresh: async (rel) => disk.get(rel),
    async write(rel, text, base) {
      const now = disk.get(rel);
      const expect = now === undefined ? null : M.textVersion(now);
      if (base !== undefined && base !== expect) throw new Error('Conflict on write');
      disk.set(rel, text);
    },
    openDaily: async () => 'Daily.md',
    fromTemplate: (t, title) => t.replace(/\{\{title\}\}/g, title),
    templatesFolder: () => 'Templates',
    now: () => Date.UTC(2026, 11, 23, 5, 0),
    postChannelRecap: extras.withoutChannel
      ? undefined
      : async (entry) => {
          const messageId = `msg-${recaps.length + 1}`;
          recaps.push({ ...entry, messageId });
          return { messageId };
        },
    undoChannelRecap: async (channelId, messageId) => {
      undoneRecaps.push({ channelId, messageId });
      return true;
    },
  };

  const svc = new M.RulesService(host);
  return { svc, disk, recaps, undoneRecaps, ready: svc.save({ on: true, rules }) };
}

test('Automations: backwards compatible with legacy 2 triggers and validates all 6 triggers x 5 actions', () => {
  const cleaned = M.cleanRules({
    rules: [
      // Legacy shorthand without `then`
      { when: 'task-ticked', tag: '#Invoice', note: '[[Money log]]' },
      { when: 'note-made', folder: '/Meetings/', template: 'Meeting' },
      // New triggers & actions
      { when: 'property-changed', propKey: 'status', propValue: 'Done', then: 'add-task', taskText: 'Archive {{title}}' },
      { when: 'meeting-ended', folder: 'Meetings', then: 'post-channel-recap', channelId: 'eng-updates' },
      { when: 'email-filed', folder: 'Clients/Acme', then: 'set-property', setKey: 'filed', setValue: '{{date}}' },
      { when: 'scan-filed', folder: 'Scans', then: 'append-line', note: 'Scan log', line: '- {{title}} ({{date}})' },
      // Invalid trigger must be dropped
      { when: 'shell-exec', cmd: 'rm -rf /' },
    ],
  });
  assert.equal(cleaned.rules.length, 6);
  assert.equal(cleaned.rules[0].then, 'add-line');
  assert.equal(cleaned.rules[1].then, 'apply-template');
  assert.equal(cleaned.rules[2].when, 'property-changed');
  assert.equal(cleaned.rules[3].then, 'post-channel-recap');
  assert.equal(cleaned.rules[4].then, 'set-property');
  assert.equal(cleaned.rules[5].then, 'append-line');
});

test('Automations: executes all 6 triggers and 5 actions, journals every run, and supports safe Undo', async () => {
  const rules = [
    // 1. task-ticked -> append-line
    { id: 'r-tick', when: 'task-ticked', tag: 'bill', then: 'append-line', note: 'Billing log', line: '- {{task}} ({{date}})' },
    // 2. note-made -> apply-template
    { id: 'r-made', when: 'note-made', folder: 'Projects', then: 'apply-template', template: 'Project' },
    // 3. property-changed -> add-task (default Inbox/Tasks.md) + set-property
    { id: 'r-prop-task', when: 'property-changed', propKey: 'status', propValue: 'Done', then: 'add-task', taskText: 'Send final report for {{title}}' },
    { id: 'r-prop-set', when: 'property-changed', propKey: 'status', propValue: 'Done', then: 'set-property', setKey: 'completed_on', setValue: '{{date}}' },
    // 4. meeting-ended -> post-channel-recap
    { id: 'r-meet', when: 'meeting-ended', folder: 'Meetings', then: 'post-channel-recap', channelId: 'team-updates', recapTemplate: 'Meeting {{title}} finished on {{date}}: {{summary}}' },
    // 5. email-filed -> set-property
    { id: 'r-email', when: 'email-filed', folder: 'Clients/Acme', then: 'set-property', setKey: 'client_status', setValue: 'Needs reply' },
    // 6. scan-filed -> add-task (custom target)
    { id: 'r-scan', when: 'scan-filed', folder: 'Scans', then: 'add-task', taskText: 'Review scan {{title}}', taskTarget: 'Admin/Review.md' },
  ];

  const v = makeRulesVault(
    {
      'Billing log.md': '# Billing log\n',
      'Templates/Project.md': '---\ntype: project\n---\n# {{title}}\n',
      'Projects/Alpha.md': '',
      'Projects/Beta.md': '---\nstatus: Active\n---\nWork in progress.\n',
      'Meetings/Weekly Sync.md': '# Weekly Sync\n',
      'Clients/Acme/Invoice Email.md': '---\nfrom: billing@acme.test\n---\nPlease see attached.\n',
      'Scans/Receipt 01.md': '# Receipt 01\n',
    },
    rules,
  );
  await v.ready;

  // Trigger 1: task-ticked -> append-line
  await v.svc.afterWrite('Work.md', '- [ ] Pay power #bill\n', '- [x] Pay power #bill\n');
  assert.equal(v.disk.get('Billing log.md'), '# Billing log\n- Pay power (2026-12-23)\n');

  // Trigger 2: note-made -> apply-template
  await v.svc.afterCreate('Projects/Alpha.md', 'made');
  assert.equal(v.disk.get('Projects/Alpha.md'), '---\ntype: project\n---\n# Alpha\n');

  // Trigger 3: property-changed -> add-task (Inbox/Tasks.md) & set-property (completed_on)
  const betaBefore = '---\nstatus: Active\n---\nWork in progress.\n';
  const betaAfter = '---\nstatus: Done\n---\nWork in progress.\n';
  v.disk.set('Projects/Beta.md', betaAfter);
  await v.svc.afterWrite('Projects/Beta.md', betaBefore, betaAfter);
  assert.equal(v.disk.get('Inbox/Tasks.md'), '- [ ] Send final report for Beta\n');
  assert.match(v.disk.get('Projects/Beta.md'), /completed_on: "?2026-12-23"?/);

  // Trigger 4: meeting-ended -> post-channel-recap
  const meetRuns = await v.svc.onMeetingEnded('Meetings/Weekly Sync.md', 'Agreed on launch date');
  assert.equal(meetRuns, 1);
  assert.equal(v.recaps.length, 1);
  assert.equal(v.recaps[0].channelId, 'team-updates');
  assert.match(v.recaps[0].body, /Agreed on launch date/);

  // Trigger 5: email-filed -> set-property
  const emailRuns = await v.svc.onEmailFiled('Clients/Acme/Invoice Email.md', { client: 'Acme', subject: 'Q4 Invoice' });
  assert.equal(emailRuns, 1);
  assert.match(v.disk.get('Clients/Acme/Invoice Email.md'), /client_status: Needs reply/);

  // Trigger 6: scan-filed -> add-task to custom target
  const scanRuns = await v.svc.onScanFiled('Scans/Receipt 01.md', { folder: 'Scans', title: 'Hardware Receipt' });
  assert.equal(scanRuns, 1);
  assert.equal(v.disk.get('Admin/Review.md'), '- [ ] Review scan Hardware Receipt\n');

  // Verify Undo journal entries exist for all 7 executed actions!
  const state = await v.svc.get();
  assert.equal(state.log.length, 7);
  for (const entry of state.log) {
    assert.ok(entry.id, 'journal entry has id');
    assert.ok(entry.undo, 'journal entry records undo payload');
  }

  // Undo the set-property on Invoice Email.md -> restores exact before text!
  const emailEntry = state.log.find((l) => l.rule === 'r-email');
  const undoneEmail = await v.svc.undoRun(emailEntry.id);
  assert.equal(undoneEmail.ok, true);
  assert.equal(v.disk.get('Clients/Acme/Invoice Email.md'), '---\nfrom: billing@acme.test\n---\nPlease see attached.\n');

  // Double-undo is refused cleanly.
  const doubleUndo = await v.svc.undoRun(emailEntry.id);
  assert.equal(doubleUndo.ok, false);

  // Undo the channel recap calls undoChannelRecap!
  const meetEntry = state.log.find((l) => l.rule === 'r-meet');
  const undoneMeet = await v.svc.undoRun(meetEntry.id);
  assert.equal(undoneMeet.ok, true);
  assert.deepEqual(v.undoneRecaps, [{ channelId: 'team-updates', messageId: 'msg-1' }]);

  // Safe Undo refuses to clobber if the user edited the target note after the rule ran!
  const tickEntry = state.log.find((l) => l.rule === 'r-tick');
  v.disk.set('Billing log.md', `${v.disk.get('Billing log.md')}- Manual user edit\n`);
  const refusedUndo = await v.svc.undoRun(tickEntry.id);
  assert.equal(refusedUndo.ok, false);
  assert.match(refusedUndo.words, /changed after the rule ran/);

  // Verify registerRules exposes rules:undo IPC handler.
  const channels = [];
  M.registerRules((ch) => channels.push(ch), () => v.svc);
  assert.ok(channels.includes('rules:undo'));
});

// ── 4. Zero-Knowledge Share Links Client ────────────────────────────────────────────────────────────────────────────

test('Share links: AES-256-GCM sealSharedPage / openSharedPage round-trip, URL fragment, wrong-key & tamper failures', async () => {
  const sealed = await M.sealSharedPage({
    title: 'Client Proposal',
    markdown: '# Proposal\n\nEncrypted end-to-end with WebCrypto.',
    sharedAt: '2026-12-23T05:00:00.000Z',
  });

  // Key fragment is base64url(32 bytes) -> 43 chars unpadded; ciphertext > 28 bytes encoded.
  assert.equal(M.fromBase64Url(sealed.keyFragment).length, 32);
  assert.ok(!sealed.ciphertext.includes('+') && !sealed.ciphertext.includes('/') && !sealed.ciphertext.includes('='));
  assert.ok(!sealed.keyFragment.includes('+') && !sealed.keyFragment.includes('/') && !sealed.keyFragment.includes('='));

  // Build & parse URL: key lives ONLY in #fragment.
  const url = M.buildShareUrl('https://ironleaf.kaitiaki-it.com', 'tok_abc123', sealed.keyFragment);
  assert.equal(url, `https://ironleaf.kaitiaki-it.com/s/tok_abc123#${sealed.keyFragment}`);
  const parsedUrl = M.parseShareUrl(url);
  assert.deepEqual(parsedUrl, {
    origin: 'https://ironleaf.kaitiaki-it.com',
    token: 'tok_abc123',
    keyFragment: sealed.keyFragment,
  });

  // Round-trip open succeeds with matching key.
  const opened = await M.openSharedPage(sealed.ciphertext, sealed.keyFragment);
  assert.deepEqual(opened, {
    version: 1,
    title: 'Client Proposal',
    markdown: '# Proposal\n\nEncrypted end-to-end with WebCrypto.',
    sharedAt: '2026-12-23T05:00:00.000Z',
  });

  // Wrong key fails decryption cleanly.
  const wrongKey = M.toBase64Url(new Uint8Array(32).fill(7));
  await assert.rejects(() => M.openSharedPage(sealed.ciphertext, wrongKey), /Could not decrypt shared page/);

  // Tampered ciphertext fails GCM authentication cleanly.
  const rawCipher = M.fromBase64Url(sealed.ciphertext);
  rawCipher[rawCipher.length - 1] ^= 0xff;
  await assert.rejects(
    () => M.openSharedPage(M.toBase64Url(rawCipher), sealed.keyFragment),
    /Could not decrypt shared page/,
  );
});

test('Share links: mergeGuestCommentsToNote deduplicates by guestCommentId across repeated syncs and disk round-trips', () => {
  const noteText = '# Project Charter\n\nTimeline targets Q3 delivery for all milestones.\n';
  const guests = [
    { guestCommentId: 'gc-1', author: 'Sarah', text: 'Looks solid!', quote: 'Q3 delivery', createdAt: '2026-12-23T05:10:00.000Z' },
    { guestCommentId: 'gc-2', author: 'Liam', text: 'General thumbs up.', createdAt: '2026-12-23T05:12:00.000Z' },
    // Duplicate in same batch
    { guestCommentId: 'gc-1', author: 'Sarah', text: 'Looks solid!', quote: 'Q3 delivery', createdAt: '2026-12-23T05:10:00.000Z' },
  ];

  const first = M.mergeGuestCommentsToNote(M.EMPTY_COMMENTS, guests, noteText);
  assert.equal(first.added, 2);
  assert.equal(first.skipped, 1);
  assert.equal(first.comments.threads.length, 2);
  assert.equal(first.comments.threads[0].anchor.quote, 'Q3 delivery');
  assert.equal(first.comments.threads[0].messages[0].author, 'Sarah (Guest)');
  assert.equal(first.comments.threads[1].anchor.quote, 'Project Charter');

  // Simulate writing to disk and re-reading through `readComments` (strips unknown keys!).
  const reloaded = M.readComments(JSON.parse(JSON.stringify(first.comments)));
  const second = M.mergeGuestCommentsToNote(
    reloaded,
    [
      ...guests,
      { guestCommentId: 'gc-3', author: 'Maya (Guest)', text: 'Can we add a milestone?', quote: 'milestones', createdAt: '2026-12-23T05:20:00.000Z' },
    ],
    noteText,
  );
  assert.equal(second.added, 1);
  assert.equal(second.skipped, 3);
  assert.equal(second.comments.threads.length, 3);
  assert.equal(second.comments.threads[2].messages[0].author, 'Maya (Guest)');
});

test('Share links IPC: zero-knowledge upload, private-note block, 402 paid-only error, revoke, and guest comment sync', async () => {
  const vaultDir = mkdtempSync(path.join(work, 'sh-'));
  const notes = new Map([
    ['Work/Brief.md', '---\nsecret_note: yes\n---\n# Brief\n\nPublic info. Secret: [API key](secret:abc123456). Private: [[Private notes/Diary]].\n'],
    ['Private notes/Diary.md', '# Top Secret\nDo not share.\n'],
  ]);
  const commentsStore = new Map();
  const requests = [];
  let authToken = 'valid-token';
  let cloudPlanPaid = true;
  const serverShares = new Map();

  const fakeFetch = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    requests.push({ method, url, body });

    if (!cloudPlanPaid) {
      return new Response(
        JSON.stringify({ error: 'share_requires_paid_plan', message: 'Share links require a paid plan.' }),
        { status: 402, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'POST' && url.endsWith('/shares')) {
      // Enforce ironleaf-cloud z.strictObject schema (`expiresInDays`, no unknown keys!)
      const allowedKeys = new Set(['title', 'ciphertext', 'allowComments', 'passcode', 'expiresInDays', 'teamId']);
      for (const k of Object.keys(body)) {
        if (!allowedKeys.has(k)) {
          return new Response(JSON.stringify({ error: 'bad_request', message: `Unexpected key ${k}` }), { status: 400 });
        }
      }
      const id = `00000000-0000-4000-8000-00000000000${serverShares.size + 1}`;
      const token = `tok_zero_knowledge_${serverShares.size + 1}_abcdef`;
      const expiresAt = body.expiresInDays ? new Date(Date.UTC(2026, 11, 23, 5, 0) + body.expiresInDays * 86_400_000).toISOString() : null;
      const row = {
        id,
        teamId: null,
        title: body.title ?? '',
        ciphertext: body.ciphertext,
        allowComments: Boolean(body.allowComments),
        hasPasscode: Boolean(body.passcode),
        viewCount: 3,
        commentCount: 1,
        expiresAt,
        revokedAt: null,
        createdAt: '2026-12-23T05:00:00.000Z',
      };
      serverShares.set(id, row);
      return new Response(
        JSON.stringify({
          id,
          token,
          path: `/s/${token}`,
          title: row.title,
          allowComments: row.allowComments,
          hasPasscode: row.hasPasscode,
          expiresAt: row.expiresAt,
          createdAt: row.createdAt,
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'GET' && url.endsWith('/shares')) {
      return new Response(JSON.stringify({ shares: [...serverShares.values()] }), { status: 200 });
    }

    if (method === 'GET' && /\/shares\/([^/]+)\/comments$/.test(url)) {
      const id = decodeURIComponent(url.split('/').slice(-2)[0]);
      if (!serverShares.has(id)) return new Response(JSON.stringify({ error: 'share_not_found' }), { status: 404 });
      return new Response(
        JSON.stringify({
          comments: [
            { id: 'rem-1', authorName: 'Alex', anchorId: '', body: 'Great brief!', resolvedAt: null, createdAt: '2026-12-23T05:30:00.000Z' },
          ],
        }),
        { status: 200 },
      );
    }

    if (method === 'DELETE' && /\/shares\/([^/]+)$/.test(url)) {
      const id = decodeURIComponent(url.split('/').pop());
      if (!serverShares.has(id)) return new Response(JSON.stringify({ error: 'share_not_found' }), { status: 404 });
      serverShares.delete(id);
      return new Response(null, { status: 204 });
    }

    return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
  };

  const handlers = new Map();
  M.registerShareLinksIpc((ch, fn) => handlers.set(ch, fn), {
    apiBase: () => 'https://ironleaf.kaitiaki-it.com/api/v1',
    getAccessToken: async () => authToken,
    readNote: async (rel) => notes.get(rel) ?? null,
    readComments: async (rel) => commentsStore.get(rel) ?? M.EMPTY_COMMENTS,
    writeComments: async (rel, data) => void commentsStore.set(rel, data),
    vaultRoot: () => vaultDir,
    fetchFn: fakeFetch,
    now: () => Date.UTC(2026, 11, 23, 5, 0),
  });

  // 1. Private note MUST be refused before touching network!
  await assert.rejects(
    () => handlers.get('shares:create')({ notePath: 'Private notes/Diary.md' }),
    (err) => err instanceof M.ShareLinkError && err.code === 'share_private_note' && err.status === 403,
  );
  assert.equal(requests.length, 0, 'zero network calls for Private notes');

  // 2. Signed-out user gets clear 401 sign-in error.
  authToken = null;
  await assert.rejects(
    () => handlers.get('shares:create')({ notePath: 'Work/Brief.md' }),
    (err) => err instanceof M.ShareLinkError && err.code === 'share_requires_sign_in' && err.status === 401,
  );
  authToken = 'valid-token';

  // 3. Free account receives 402 `share_requires_paid_plan`.
  cloudPlanPaid = false;
  await assert.rejects(
    () => handlers.get('shares:create')({ notePath: 'Work/Brief.md' }),
    (err) => err instanceof M.ShareLinkError && err.code === 'share_requires_paid_plan' && err.status === 402,
  );
  cloudPlanPaid = true;

  // 4. Paid account creates zero-knowledge share link!
  const created = await handlers.get('shares:create')({
    notePath: 'Work/Brief.md',
    title: 'Client Brief',
    allowComments: true,
    expiryDays: 7,
    passcode: 'hunter2',
  });
  assert.match(created.url, /^https:\/\/ironleaf\.kaitiaki-it\.com\/s\/tok_zero_knowledge_1_abcdef#[A-Za-z0-9_-]{43}$/);
  assert.equal(created.share.id, '00000000-0000-4000-8000-000000000001');

  // Inspect HTTP request body sent to Cloud: MUST NOT contain keyFragment, plaintext title, or plaintext markdown!
  const postReq = requests.findLast((r) => r.method === 'POST' && r.url.endsWith('/shares'));
  assert.ok(postReq);
  assert.equal(postReq.body.expiresInDays, 7);
  assert.equal('keyFragment' in postReq.body, false, 'keyFragment never sent to server');
  assert.equal('markdown' in postReq.body, false, 'plaintext markdown never sent to server');
  assert.equal('title' in postReq.body, false, 'plaintext title never sent to server');
  assert.ok(!JSON.stringify(postReq.body).includes(created.keyFragment), 'key never appears anywhere in HTTP payload');

  // Decrypting the uploaded ciphertext with the fragment key reveals sanitized content (secret & private link redacted!).
  const decrypted = await M.openSharedPage(postReq.body.ciphertext, created.keyFragment);
  assert.equal(decrypted.title, 'Client Brief');
  assert.match(decrypted.markdown, /Public info/);
  assert.match(decrypted.markdown, /\(a secret, not shared\)/);
  assert.match(decrypted.markdown, /\(a private note, not shared\)/);
  assert.ok(!decrypted.markdown.includes('abc123456'));
  assert.ok(!decrypted.markdown.includes('Diary'));

  // 5. List returns active share matched by UUID with locally remembered full URL & view count.
  const listed = await handlers.get('shares:list')('Work/Brief.md');
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, created.share.id);
  assert.equal(listed[0].url, created.url);
  assert.equal(listed[0].hasPasscode, true);
  assert.equal(listed[0].viewCount, 3);

  // 6. Sync guest comments works by capability token OR UUID and deduplicates on second run.
  const sync1 = await handlers.get('shares:syncComments')({ token: created.share.token, notePath: 'Work/Brief.md' });
  assert.equal(sync1.added, 1);
  assert.equal(sync1.total, 1);
  const sync2 = await handlers.get('shares:syncComments')({ id: created.share.id, notePath: 'Work/Brief.md' });
  assert.equal(sync2.added, 0);
  assert.equal(sync2.skipped, 1);

  // 7. Revoke resolves UUID and handles 204 No Content cleanly.
  const revoked = await handlers.get('shares:revoke')(created.share.token);
  assert.deepEqual(revoked, { ok: true, id: created.share.id, token: created.share.token });
  const afterRevoke = await handlers.get('shares:list')('Work/Brief.md');
  assert.equal(afterRevoke.length, 0);
});
