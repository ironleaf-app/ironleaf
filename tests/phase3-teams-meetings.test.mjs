// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phase3-teams-meetings.test.mjs
// End-to-end verification of Phase 3B:
//   1. E2EE Team Channels & threaded chat (domain tokens/converters, offline Markdown store, AES-256-GCM cloud sync, IPC & UI)
//   2. Unified Notification Center (tasks, ATO/super deadlines, comment @mentions, phone write-ups, team channels/cloud, persistence)
//   3. Universal Live Co-editing (CanvasLiveDoc & ViewLiveDoc Yjs CRDTs, LiveDocument & LiveCipher integration, header presence badges)
//   4. End-to-End Meeting Hub (safe HTTPS join URL extraction, drafts, Join & Record, LiveCaptionStrip, Outlook Draft-only fallback)

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase3b-'));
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
      `export * from ${shared('team-channels.ts')};`,
      `export * from ${shared('notifications.ts')};`,
      `export * from ${shared('biz-live-structured.ts')};`,
      `export * from ${shared('meeting-join.ts')};`,
      `export { readClient } from ${shared('client-practice.ts')};`,
      `export { TeamChannelsService, sealChannelPayload, openChannelPayload } from ${main('teams/channels.ts')};`,
      `export { registerTeamChannelsIpc } from ${main('ipc/team-channels.ts')};`,
      `export { NotificationCenter } from ${main('notifications.ts')};`,
      `export { registerNotificationsIpc } from ${main('ipc/notifications.ts')};`,
      `export { newTeamVault, rotateRing, TeamKeyRing } from ${main('sync/team-keys.ts')};`,
      `export { VaultKeys } from ${main('sync/crypto.ts')};`,
      `export { LiveDocument } from ${main('sync/biz-live-document.ts')};`,
      `export { LiveCipher } from ${main('sync/biz-live-crypto.ts')};`,
      `export { LiveEditing } from ${main('sync/biz-live-service.ts')};`,
      `export { graphCreateDraft } from ${main('connect/apis.ts')};`,
      `export { ConnectService, ConnectError } from ${main('connect/service.ts')};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    output: { file: path.join(work, 'phase3b.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  M = await import(pathToFileURL(path.join(work, 'phase3b.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

// ── Pillar 1: E2EE Team Channels & Threaded Chat ─────────────────────────────────────────────────────────────────────

test('Pillar 1: channel token parser extracts [[Note]], #tag, and @Person into clickable EntityRefs', () => {
  const tokens = M.parseChannelTokens('Review [[Clients/Harbour|Harbour Trust]] and [[BAS Checklist#Q2]] with @"Jess Carter" and @Ben on #bas/q2.');
  const notes = tokens.filter((t) => t.kind === 'note');
  const mentions = tokens.filter((t) => t.kind === 'mention');
  const tags = tokens.filter((t) => t.kind === 'tag');

  assert.equal(notes.length, 2);
  assert.equal(notes[0].label, 'Harbour Trust');
  assert.equal(notes[0].ref.kind, 'note');
  assert.equal(notes[0].ref.path, 'Clients/Harbour.md');
  assert.equal(notes[1].ref.heading, 'Q2');

  assert.equal(mentions.length, 2);
  assert.equal(mentions[0].name, 'Jess Carter');
  assert.equal(mentions[0].ref.kind, 'person');
  assert.equal(mentions[1].name, 'Ben');

  assert.equal(tags.length, 1);
  assert.equal(tags[0].tag, 'bas/q2');
  assert.equal(tags[0].ref.kind, 'tag');

  const refs = M.extractChannelRefs('Check [[Notes/Plan]] and [[Notes/Plan]] #ops');
  assert.equal(refs.length, 2);
});

test('Pillar 1: pure converters format task lines, decision bullets, meeting recap cards, and local Markdown logs', () => {
  const msg = {
    id: 'm-1',
    channelId: 'general',
    authorId: 'u-1',
    authorName: 'Ana',
    body: 'Chase bank statements from Harbour Trust',
    createdAt: Date.UTC(2026, 9, 24, 9, 0),
  };
  const taskLine = M.messageToTaskLine(msg, { channelName: 'Client Ops', assignee: 'Ben', due: '2026-10-30' });
  assert.equal(taskLine, '- [ ] Chase bank statements from Harbour Trust (@Ben) 📅 2026-10-30 (from #client-ops)');

  const decisionLine = M.messageToDecisionLine(msg, { channelName: 'general', date: '2026-10-24' });
  assert.equal(decisionLine, '- **24 Oct 2026**: Chase bank statements from Harbour Trust (by Ana, #general)');

  const recap = M.formatMeetingRecapCard({
    title: 'Harbour Q2 Review',
    path: 'Meetings/Harbour Q2 Review.md',
    date: '2026-10-24',
    summary: 'Agreed to lodge BAS early next week.',
    decisions: ['Switch to monthly IAS reporting.'],
    actions: [
      { text: 'Upload payroll summary', owner: 'Jess', due: '2026-10-27', done: false },
      { text: 'Already finished item', owner: 'Ana', done: true },
    ],
  });
  assert.match(recap, /\*\*Meeting recap:\*\* \[\[Meetings\/Harbour Q2 Review\|Harbour Q2 Review\]\] \(24 Oct 2026\)/);
  assert.match(recap, /Switch to monthly IAS reporting\./);
  assert.match(recap, /Upload payroll summary \(@Jess, due 27 Oct 2026\)/);
  assert.ok(!recap.includes('Already finished item'), 'completed actions are omitted from open actions');

  const md = M.serializeChannelMarkdown(
    { id: 'ops', slug: 'ops', name: 'Ops', topic: 'Daily operations' },
    [
      msg,
      { id: 'm-2', channelId: 'ops', parentId: 'm-1', authorId: 'u-2', authorName: 'Ben', body: 'On it!', createdAt: msg.createdAt + 60_000 },
    ],
  );
  const parsed = M.parseChannelMarkdown(md, { id: 'ops', slug: 'ops' });
  assert.equal(parsed.channel.slug, 'ops');
  assert.equal(parsed.channel.topic, 'Daily operations');
  assert.equal(parsed.messages.length, 2);
  assert.equal(parsed.messages[1].parentId, 'm-1');
  const grouped = M.groupChannelThreads(parsed.messages);
  assert.equal(grouped.roots.length, 1);
  assert.equal(grouped.roots[0].replyCount, 1);
  assert.equal(grouped.repliesByRoot['m-1'].length, 1);
});

test('Pillar 1: TeamChannelsService supports offline Markdown logs, E2EE Cloud sealing/rotation, task/decision conversion, and meeting recaps', async () => {
  const vaultDir = mkdtempSync(path.join(work, 'vault-ch-'));
  const notes = new Map();
  notes.set(
    'Meetings/Weekly Sync.md',
    [
      '---',
      'type: meeting',
      'date: 2026-10-24',
      '---',
      '# Weekly Sync',
      '',
      '## Decisions',
      '- Adopt fortnightly billing review.',
      '',
      '## Actions',
      '- [ ] Send updated fee schedule — @Ben',
      '',
    ].join('\n'),
  );

  // Set up team ring & rotated ring + fake Cloud API enforcing strict ironleaf-cloud wire contract
  const { ring: ring1 } = M.newTeamVault('vault-team-1', 'Practice');
  const ring2 = M.rotateRing(ring1);
  const cloudChannels = [{ id: 'ch-general', slug: 'general', name: 'general', topic: 'Practice team chat', unreadCount: 0, lastReadId: 0, lastMessageId: 0 }];
  const cloudMessages = new Map([['ch-general', []]]);
  let nextCloudMsgId = 100;
  let lastReadCursor = null;
  let activeRing = ring1;
  const ALLOWED_POST_KEYS = new Set(['nonce', 'ciphertext', 'keyEpoch', 'parentId', 'senderDeviceId', 'hasMentions']);

  const fakeCloud = {
    listChannels: async () => cloudChannels,
    createChannel: async (_teamId, body) => {
      const ch = { id: `ch-${body.slug}`, slug: body.slug, name: body.name, topic: body.topic, unreadCount: 0, lastReadId: 0, lastMessageId: 0 };
      cloudChannels.push(ch);
      cloudMessages.set(ch.id, []);
      return ch;
    },
    listMessages: async (_teamId, channelId) => cloudMessages.get(channelId) ?? [],
    postMessage: async (teamId, channelId, body) => {
      // Strictly verify zero forbidden keys per ironleaf-cloud PostMessageBody = z.strictObject
      for (const key of Object.keys(body)) {
        assert.ok(ALLOWED_POST_KEYS.has(key), `unexpected cloud postMessage key: ${key}`);
      }
      assert.ok(typeof body.nonce === 'string' && body.nonce.length >= 8, 'nonce present');
      assert.ok(typeof body.ciphertext === 'string' && body.ciphertext.length > 0, 'ciphertext present');
      const id = ++nextCloudMsgId;
      const row = {
        id,
        channelId,
        teamId,
        parentId: body.parentId ?? null,
        senderAccountId: 'acc-ana',
        senderDeviceId: body.senderDeviceId ?? null,
        sender: { accountId: 'acc-ana', name: 'Ana', email: 'ana@practice.example' },
        keyEpoch: body.keyEpoch ?? 1,
        nonce: body.nonce,
        ciphertext: body.ciphertext,
        hasMentions: Boolean(body.hasMentions),
        replyCount: 0,
        editedAt: null,
        deletedAt: null,
        createdAt: new Date(1_760_000_000_000 + id * 1000).toISOString(),
      };
      const list = cloudMessages.get(channelId) ?? [];
      list.push(row);
      cloudMessages.set(channelId, list);
      return row;
    },
    markRead: async (_teamId, _channelId, lastReadId) => {
      assert.ok(Number.isSafeInteger(lastReadId) && lastReadId >= 0, 'lastReadId must be a non-negative integer');
      lastReadCursor = lastReadId;
    },
  };

  const service = new M.TeamChannelsService({
    vaultRoot: () => vaultDir,
    currentTeamId: () => 'team-acme',
    me: () => ({ id: 'acc-ana', name: 'Ana' }),
    teamCrypto: async () => ({ vaultId: 'vault-team-1', ring: activeRing }),
    cloud: fakeCloud,
    readNote: async (rel) => notes.get(rel) ?? null,
    writeNote: async (rel, content) => void notes.set(rel, content),
    now: () => 1_760_000_050_000,
  });

  const channels = await service.listChannels('team-acme');
  assert.ok(channels.some((c) => c.slug === 'general' && c.encrypted === true));

  const sent = await service.sendMessage({
    teamId: 'team-acme',
    channelId: 'ch-general',
    body: 'Review [[Clients/Harbour]] before Friday #bas @Ben',
  });
  assert.equal(sent.encrypted, true);
  assert.equal(sent.id, '101');

  // Verify the Cloud server NEVER saw plaintext and received exact strict schema fields!
  const storedOnCloud = cloudMessages.get('ch-general')[0];
  assert.equal('body' in storedOnCloud, false);
  assert.ok(storedOnCloud.nonce && storedOnCloud.ciphertext && !storedOnCloud.ciphertext.includes('Harbour'));
  assert.equal(storedOnCloud.keyEpoch, 1);
  assert.equal(storedOnCloud.hasMentions, true);

  // Rotate to epoch 2 and verify old epoch-1 messages still decrypt cleanly!
  activeRing = ring2;
  const reply = await service.sendMessage({
    teamId: 'team-acme',
    channelId: 'ch-general',
    parentId: sent.id,
    body: 'Confirmed, ready to lodge.',
  });
  assert.equal(cloudMessages.get('ch-general')[1].keyEpoch, 2);
  assert.equal(cloudMessages.get('ch-general')[1].parentId, 101);
  assert.equal(cloudMessages.get('ch-general')[1].hasMentions, false);

  await service.markRead('ch-general', 'team-acme');
  assert.equal(lastReadCursor, 102);

  const fetched = await service.listMessages('ch-general', { teamId: 'team-acme' });
  assert.equal(fetched.length, 2);
  assert.equal(fetched[0].body, 'Review [[Clients/Harbour]] before Friday #bas @Ben');
  assert.equal(fetched[1].parentId, sent.id);

  // Convert message to task & decision (with Undo previousContent)
  const taskRes = await service.convertToTask({
    teamId: 'team-acme',
    channelId: 'ch-general',
    messageId: sent.id,
    assignee: 'Ben',
  });
  assert.equal(taskRes.path, 'Inbox/Tasks.md');
  assert.equal(taskRes.previousContent, null);
  assert.match(notes.get('Inbox/Tasks.md'), /- \[ \] Review \[\[Clients\/Harbour\]\] before Friday #bas @Ben \(from #general\)/);

  const decRes = await service.convertToDecision({
    teamId: 'team-acme',
    channelId: 'ch-general',
    messageId: reply.id,
    targetPath: 'Projects/Harbour.md',
  });
  assert.equal(decRes.path, 'Projects/Harbour.md');
  assert.match(notes.get('Projects/Harbour.md'), /## Decisions[\s\S]*Confirmed, ready to lodge\./);

  // Post meeting recap to channel
  const recapMsg = await service.postMeetingRecap({
    teamId: 'team-acme',
    channelId: 'ch-general',
    meetingPath: 'Meetings/Weekly Sync.md',
  });
  assert.equal(recapMsg.kind, 'recap');
  assert.match(recapMsg.body, /Weekly Sync/);
  assert.match(recapMsg.body, /Adopt fortnightly billing review\./);

  // Verify IPC wiring registers all 8 handlers
  const handlers = new Map();
  M.registerTeamChannelsIpc((ch, fn) => handlers.set(ch, fn), service);
  for (const ch of ['team-channels:list', 'team-channels:create', 'team-channels:messages', 'team-channels:send', 'team-channels:read', 'team-channels:to-task', 'team-channels:to-decision', 'team-channels:post-recap']) {
    assert.ok(handlers.has(ch), `IPC channel ${ch} registered`);
  }
});

// ── Pillar 2: Unified Notification Center ────────────────────────────────────────────────────────────────────────────

test('Pillar 2: NotificationCenter aggregates tasks, ATO deadlines, comment @mentions, phone write-ups, channels, cloud notices & persists read/clear', async () => {
  const vaultDir = mkdtempSync(path.join(work, 'vault-notif-'));
  const dataDir = mkdtempSync(path.join(work, 'data-notif-'));

  // Create a comment sidecar with an open @mention for Ana and a resolved thread (must be skipped)
  const sidecarPath = path.join(vaultDir, '.neuralvault', 'comments', 'Projects', 'Harbour.md.json');
  mkdirSync(path.dirname(sidecarPath), { recursive: true });
  writeFileSync(
    sidecarPath,
    JSON.stringify({
      version: 1,
      threads: [
        {
          id: 'th-open',
          resolved: false,
          anchor: { quote: 'BAS lodgment' },
          messages: [{ id: 'cm-1', author: 'Ben', at: '2026-10-24T08:30:00Z', text: 'Hey @Ana please double check the figures.' }],
        },
        {
          id: 'th-done',
          resolved: true,
          anchor: { quote: 'Old note' },
          messages: [{ id: 'cm-2', author: 'Ben', at: '2026-10-20T08:30:00Z', text: '@Ana all sorted' }],
        },
      ],
    }),
  );

  // Today: 2026-10-24 (4 days before Q1 BAS 2026-10-28!)
  const fixedNow = new Date(2026, 9, 24, 10, 0, 0).getTime();

  const clientNote = [
    '---',
    'type: client',
    'lodges: Self',
    'payroll: Yes',
    '---',
    '# Harbour Pty Ltd',
    '',
    '## Entities',
    '| Name | ABN | Type | GST | BAS | Return |',
    '| --- | --- | --- | --- | --- | --- |',
    '| Harbour Pty Ltd | 12 345 678 901 | Company | Registered | Quarterly | 15 May |',
  ].join('\n');

  const phoneNote = [
    '---',
    'type: meeting',
    'recorded-on: phone',
    'write-up: waiting',
    'recording: Recordings/site-walk.m4a',
    '---',
    '# Site walk with Jess',
  ].join('\n');

  const fakeFetch = async () =>
    new Response(
      JSON.stringify({
        notifications: [{ id: 'cn-1', title: 'Team policy updated', body: 'Review new backup retention settings.', at: fixedNow - 120_000 }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

  const makeCenter = () =>
    new M.NotificationCenter({
      vaultRoot: () => vaultDir,
      dataDir,
      meName: () => 'Ana',
      getTasks: () => [
        { key: 't-late', path: 'Inbox/Tasks.md', title: 'Tasks', line: 3, text: 'Submit invoice 📅 2026-10-22', words: 'Submit invoice', due: '2026-10-22', done: false },
        { key: 't-today', path: 'Inbox/Tasks.md', title: 'Tasks', line: 4, text: 'Call client 📅 2026-10-24', words: 'Call client', due: '2026-10-24', done: false },
        { key: 't-done', path: 'Inbox/Tasks.md', title: 'Tasks', line: 5, text: 'Done task 📅 2026-10-22', words: 'Done task', due: '2026-10-22', done: true },
        { key: 't-future', path: 'Inbox/Tasks.md', title: 'Tasks', line: 6, text: 'Next month 📅 2026-11-20', words: 'Next month', due: '2026-11-20', done: false },
      ],
      getNotes: () => [
        { meta: { path: 'Clients/Harbour.md', title: 'Harbour Pty Ltd', label: 'Harbour Pty Ltd', props: { type: 'client', lodges: 'Self', payroll: 'Yes' }, mtime: fixedNow }, content: clientNote },
        { meta: { path: 'Meetings/Site walk.md', title: 'Site walk with Jess', label: 'Site walk with Jess', props: { type: 'meeting' }, mtime: fixedNow }, content: phoneNote },
      ],
      getUnreadChannels: async () => [{ id: 'general', slug: 'general', name: 'general', unread: 2, lastMessageAt: fixedNow - 30_000 }],
      cloudApiBase: () => 'https://cloud.example.test/api/v1',
      cloudToken: async () => 'test-token',
      fetchFn: fakeFetch,
      now: () => fixedNow,
    });

  const center = makeCenter();
  const initial = await center.list();
  const cats = new Set(initial.items.map((i) => i.category));
  assert.ok(cats.has('overdue-task'), 'includes overdue task');
  assert.ok(cats.has('due-today-task'), 'includes due-today task');
  assert.ok(cats.has('client-deadline'), 'includes upcoming ATO/super deadline within 7 days');
  assert.ok(cats.has('comment-mention'), 'includes open @mention in comments');
  assert.ok(cats.has('phone-writeup'), 'includes pending phone meeting write-up');
  assert.ok(cats.has('team-channel'), 'includes unread Team channel');
  assert.ok(cats.has('team-cloud'), 'includes Ironleaf Cloud notification');
  assert.ok(!initial.items.some((i) => i.title.includes('Done task') || i.title.includes('Next month')));
  assert.equal(initial.items.filter((i) => i.category === 'comment-mention').length, 1, 'resolved mention thread excluded');
  assert.equal(initial.unread, initial.items.length);
  assert.ok(initial.groups.length >= 3, 'grouped by urgency');

  // Mark one item read and verify persistence across a fresh NotificationCenter instance
  const firstId = initial.items[0].id;
  const afterOne = await center.markRead(firstId);
  assert.equal(afterOne.unread, initial.unread - 1);

  const reloaded = makeCenter();
  const afterReload = await reloaded.list();
  assert.equal(afterReload.unread, initial.unread - 1);
  assert.equal(afterReload.items.find((i) => i.id === firstId)?.read, true);

  // Clear all and verify cleared items stay dismissed across reload
  const cleared = await reloaded.clear();
  assert.equal(cleared.items.length, 0);
  assert.equal(cleared.unread, 0);
  assert.equal((await makeCenter().list()).items.length, 0);

  // IPC registration
  const ipc = new Map();
  M.registerNotificationsIpc((ch, fn) => ipc.set(ch, fn), reloaded);
  assert.ok(ipc.has('notifications:list') && ipc.has('notifications:read') && ipc.has('notifications:clear'));
});

// ── Pillar 3: Universal Yjs Live Co-Editing for .canvas Whiteboards & .view.json Boards ──────────────────────────────

test('Pillar 3: CanvasLiveDoc merges concurrent sticky notes, card moves, text edits, and ink strokes cleanly', () => {
  const baseBoard = {
    nvBoard: { grid: true },
    nodes: [
      { id: 'n1', type: 'text', x: 0, y: 0, width: 240, height: 120, text: 'Initial idea' },
      { id: 'n2', type: 'text', x: 300, y: 0, width: 240, height: 120, text: 'Second card' },
    ],
    edges: [{ id: 'e1', fromNode: 'n1', toNode: 'n2' }],
  };
  const baseJson = JSON.stringify(baseBoard);

  const peerA = new M.CanvasLiveDoc({ clientId: 101 });
  const peerB = new M.CanvasLiveDoc({ clientId: 202 });
  peerA.seed(baseJson);
  peerB.seed(baseJson);

  // Peer A moves n1, adds sticky sA, and draws an ink stroke
  const svA = peerA.encodeStateVector();
  const svB = peerB.encodeStateVector();
  peerA.applyJsonDiff({
    ...baseBoard,
    nodes: [
      { id: 'n1', type: 'text', x: 180, y: 90, width: 240, height: 120, text: 'Initial idea' },
      baseBoard.nodes[1],
      { id: 'sA', type: 'text', x: 500, y: 200, width: 180, height: 180, text: 'Peer A sticky', nvKind: 'sticky' },
      { id: 'ink1', type: 'text', x: 10, y: 10, width: 100, height: 50, text: '', nvInk: { points: [[0, 0], [50, 25]] } },
    ],
  });

  // Concurrently, Peer B edits n1's text, moves n2, and adds sticky sB + edge e2
  peerB.applyJsonDiff({
    ...baseBoard,
    nodes: [
      { id: 'n1', type: 'text', x: 0, y: 0, width: 240, height: 120, text: 'Updated by Peer B' },
      { id: 'n2', type: 'text', x: 360, y: 40, width: 240, height: 120, text: 'Second card' },
      { id: 'sB', type: 'text', x: -120, y: 200, width: 180, height: 180, text: 'Peer B sticky', nvKind: 'sticky' },
    ],
    edges: [...baseBoard.edges, { id: 'e2', fromNode: 'n2', toNode: 'sB' }],
  });

  // Exchange binary updates (including duplicate delivery)
  const updA = peerA.encodeState(svA);
  const updB = peerB.encodeState(svB);
  peerA.applyUpdate(updB);
  peerA.applyUpdate(updB);
  peerB.applyUpdate(updA);

  assert.equal(peerA.toJson(), peerB.toJson(), 'peers converge to byte-identical canvas JSON');
  const merged = peerA.toBoard();
  assert.equal(merged.nodes.length, 5);
  const n1 = merged.nodes.find((n) => n.id === 'n1');
  assert.equal(n1.x, 180, 'keeps Peer A move of n1');
  assert.equal(n1.y, 90);
  assert.equal(n1.text, 'Updated by Peer B', 'keeps Peer B text edit on n1');
  assert.equal(merged.nodes.find((n) => n.id === 'n2').x, 360, 'keeps Peer B move of n2');
  assert.ok(merged.nodes.some((n) => n.id === 'sA'), 'keeps Peer A sticky');
  assert.ok(merged.nodes.some((n) => n.id === 'sB'), 'keeps Peer B sticky');
  assert.ok(merged.nodes.some((n) => n.id === 'ink1' && n.nvInk), 'keeps Peer A ink stroke');
  assert.equal(merged.edges.length, 2, 'keeps both edges');

  // Checkpoint encoding/decoding round-trip (Cloud sync_live_snapshots compatibility)
  const checkpoint = M.encodeSnapshotCheckpoint(peerA);
  const restored = new M.CanvasLiveDoc({ clientId: 303 });
  restored.applyUpdate(M.decodeSnapshotCheckpoint(checkpoint));
  assert.equal(restored.toJson(), peerA.toJson());

  peerA.dispose();
  peerB.dispose();
  restored.dispose();
});

test('Pillar 3: ViewLiveDoc merges concurrent .view.json board columns, filters, and card metadata + integrates with LiveDocument & LiveCipher', () => {
  const baseView = {
    layout: 'board',
    source: { folder: 'Clients' },
    groupBy: 'stage',
    columns: [
      { id: 'col-todo', key: 'To do', order: 0, wip: 5 },
      { id: 'col-doing', key: 'In progress', order: 1, wip: 3 },
    ],
    filters: [{ id: 'f-active', prop: 'status', op: 'is', value: 'active' }],
    cards: { 'Clients/Harbour.md': { pinned: false } },
  };
  const baseJson = JSON.stringify(baseView);

  const vA = new M.ViewLiveDoc({ clientId: 11 });
  const vB = new M.ViewLiveDoc({ clientId: 22 });
  vA.seed(baseJson);
  vB.seed(baseJson);

  const svA = vA.encodeStateVector();
  const svB = vB.encodeStateVector();

  // Peer A adds Done column and pins Harbour card
  vA.applyJsonDiff({
    ...baseView,
    columns: [...baseView.columns, { id: 'col-done', key: 'Done', order: 2 }],
    cards: { 'Clients/Harbour.md': { pinned: true } },
  });

  // Peer B updates In progress column WIP limit and adds a second filter & card meta
  vB.applyJsonDiff({
    ...baseView,
    columns: [
      baseView.columns[0],
      { id: 'col-doing', key: 'In progress', order: 1, wip: 6 },
    ],
    filters: [...baseView.filters, { id: 'f-bas', prop: 'bas', op: 'is', value: 'Quarterly' }],
    cards: {
      'Clients/Harbour.md': { pinned: false },
      'Clients/Lighthouse.md': { highlight: 'urgent' },
    },
  });

  vA.applyUpdate(vB.encodeState(svB));
  vB.applyUpdate(vA.encodeState(svA));
  assert.equal(vA.toJson(), vB.toJson());

  const merged = vA.toObject();
  assert.equal(merged.columns.length, 3);
  assert.equal(merged.columns.find((c) => c.id === 'col-doing').wip, 6);
  assert.equal(merged.filters.length, 2);
  assert.equal(merged.cards['Clients/Lighthouse.md'].highlight, 'urgent');

  // Verify LiveDocument + LiveCipher E2EE wire compatibility for .canvas
  const doc1 = new M.LiveDocument(() => {}, 'canvas');
  const doc2 = new M.LiveDocument(() => {}, 'canvas');
  const canvasInit = JSON.stringify({ nodes: [{ id: 'a', type: 'text', x: 0, y: 0, width: 100, height: 100, text: 'Hello' }], edges: [] });
  doc1.seed(canvasInit);
  doc2.seed(canvasInit);
  const vk = new M.VaultKeys(randomBytes(32), 'v-live');
  const room = 'a'.repeat(64);
  const idA = '1'.repeat(32);
  const idB = '2'.repeat(32);
  const cipherA = new M.LiveCipher(vk, room, 1, idA);
  const cipherB = new M.LiveCipher(vk, room, 1, idB);

  const sv1 = doc1.vector();
  doc1.edit(canvasInit, JSON.stringify({ nodes: [{ id: 'a', type: 'text', x: 42, y: 0, width: 100, height: 100, text: 'Hello' }], edges: [] }));
  const packet = cipherA.encode('write', { update: Buffer.from(doc1.update(sv1)).toString('base64url') });
  const decoded = cipherB.decode(packet, new Map([[idA, true]]));
  assert.ok(decoded);
  doc2.apply(Buffer.from(decoded.message.update, 'base64url'));
  assert.equal(JSON.parse(doc2.text).nodes[0].x, 42);

  // Verify LiveEditing.eligible accepts .md, .canvas, and .view.json (and rejects private/dotfiles)
  const fakeLive = new M.LiveEditing({
    root: work,
    keys: vk,
    epoch: 1,
    device: 'dev-1',
    keyDevice: () => 'dev-1',
    name: () => 'Ana',
    apiBase: () => 'https://example.invalid',
    token: async () => null,
    mayWrite: async () => true,
    excluded: () => [],
    paused: () => false,
    base: async () => null,
    kick: () => {},
    update: () => {},
  });
  assert.equal(fakeLive.eligible('Notes/Plan.md'), true);
  assert.equal(fakeLive.eligible('Boards/Workshop.canvas'), true);
  assert.equal(fakeLive.eligible('Views/Pipeline.view.json'), true);
  assert.equal(fakeLive.eligible('.neuralvault/secret.view.json'), false);
  assert.equal(fakeLive.eligible('Private notes/Secret.canvas'), false);
  fakeLive.stop();

  vA.dispose();
  vB.dispose();
  doc1.dispose();
  doc2.dispose();
});

// ── Pillar 4: End-to-End Meeting Hub ─────────────────────────────────────────────────────────────────────────────────

test('Pillar 4: parseMeetingJoinUrl extracts major HTTPS video links and rejects unsafe or malformed URLs', () => {
  const teams = M.parseMeetingJoinUrl({
    onlineMeetingUrl: 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc/0?context=%7b%7d',
  });
  assert.equal(teams?.platform, 'teams');
  assert.equal(teams?.label, 'Microsoft Teams');

  const teamsLive = M.parseMeetingJoinUrl({ location: 'Join here: https://teams.live.com/meet/9341234567890.' });
  assert.equal(teamsLive?.platform, 'teams');
  assert.ok(!teamsLive.url.endsWith('.'));

  const meet = M.parseMeetingJoinUrl({ description: 'Video call: https://meet.google.com/abc-defg-hij (pin 1234)' });
  assert.equal(meet?.platform, 'meet');
  assert.equal(meet?.url, 'https://meet.google.com/abc-defg-hij');

  const zoom = M.parseMeetingJoinUrl({ location: 'https://us02web.zoom.us/j/89123456789?pwd=xyz' });
  assert.equal(zoom?.platform, 'zoom');

  const webex = M.parseMeetingJoinUrl({ where: 'https://acme.webex.com/meet/jcarter' });
  assert.equal(webex?.platform, 'webex');

  // Strict rejections: non-HTTPS, javascript:, credentialed, arbitrary host, malformed
  assert.equal(M.parseMeetingJoinUrl({ onlineMeetingUrl: 'http://zoom.us/j/123456789' }), null);
  assert.equal(M.parseMeetingJoinUrl({ meetingLink: 'javascript:alert(1)' }), null);
  assert.equal(M.parseMeetingJoinUrl({ location: 'https://user:pass@meet.google.com/abc-defg-hij' }), null);
  assert.equal(M.parseMeetingJoinUrl({ description: 'https://evil.example/phish?next=zoom.us/j/123' }), null);
  assert.equal(M.parseMeetingJoinUrl({ location: 'Conference Room 3B' }), null);
});

test('Pillar 4: buildFollowUpDraft, buildDocumentChaseDraft, and safe Outlook Draft-only creation with Mail.Read fallback', async () => {
  const followUp = M.buildFollowUpDraft({
    title: 'Harbour Q2 Planning',
    date: '2026-10-24',
    attendees: ['Jess Carter'],
    attendeeEmails: ['jess@harbour.example'],
    summary: 'Confirmed payroll super schedule.',
    decisions: ['Lodge BAS by 27 October.'],
    actions: [
      { text: 'Send bank feed CSV', owner: 'Jess', due: '2026-10-26', done: false },
      { text: 'Completed task', done: true },
    ],
    from: 'Ana',
  });
  assert.deepEqual(followUp.to, ['jess@harbour.example']);
  assert.match(followUp.subject, /Follow-up: Harbour Q2 Planning/);
  assert.match(followUp.body, /Lodge BAS by 27 October\./);
  assert.match(followUp.body, /Send bank feed CSV/);
  assert.ok(!followUp.body.includes('Completed task'));

  const chase = M.buildDocumentChaseDraft(
    { name: 'Harbour Pty Ltd', contact: 'Jess Carter', email: 'jess@harbour.example', contacts: [] },
    [
      { name: 'Q1 Bank statements', asked: '2026-10-20', done: false },
      { name: 'Signed engagement letter', asked: '2026-10-15', done: true },
    ],
    { today: '2026-10-24', from: 'Ana' },
  );
  assert.deepEqual(chase.to, ['jess@harbour.example']);
  assert.match(chase.subject, /1 document still to come/);
  assert.match(chase.body, /Q1 Bank statements/);
  assert.match(chase.body, /Please do not send tax file numbers by email\./);
  assert.ok(!chase.body.includes('Signed engagement letter'));

  // graphCreateDraft calls POST /me/messages ONLY (never /sendMail)
  const calls = [];
  const draftResult = await M.graphCreateDraft(
    async (method, route, opts) => {
      calls.push({ method, route, body: opts?.body });
      return { id: 'draft-42', webLink: 'https://outlook.office.com/mail/drafts/draft-42' };
    },
    chase,
  );
  assert.equal(draftResult.id, 'draft-42');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].route, '/me/messages');
  assert.ok(!calls[0].route.includes('sendMail'), 'never sends email automatically');

  // ConnectService.createMailDraft falls back cleanly to copy when disconnected
  const connectDir = mkdtempSync(path.join(work, 'connect-'));
  const svc = new M.ConnectService({
    dataDir: connectDir,
    protect: { available: () => false, seal: (s) => Buffer.from(s), open: (b) => b.toString() },
    fetch: async () => new Response('{}', { status: 200 }),
    openBrowser: async () => {},
  });
  const disconnected = await svc.createMailDraft(chase);
  assert.equal(disconnected.ok, false);
  assert.equal(disconnected.fallback, 'copy');
  assert.match(disconnected.words, /Copy/);

  // ConnectService.createMailDraft falls back cleanly when Microsoft Graph denies write (Mail.Read only -> 403)
  await svc.store.save({
    provider: 'microsoft',
    tokens: { access: 'tok', refresh: 'ref', expiresAt: Date.now() + 3_600_000 },
    account: { name: 'Ana', email: 'ana@example.test' },
    clientId: 'client-12345678',
    at: Date.now(),
  });
  const svc403 = new M.ConnectService({
    dataDir: connectDir,
    protect: { available: () => false, seal: (s) => Buffer.from(s), open: (b) => b.toString() },
    fetch: async () => new Response(JSON.stringify({ error: { code: 'ErrorAccessDenied', message: 'Access is denied.' } }), { status: 403 }),
    openBrowser: async () => {},
  });
  await svc403.store.save({
    provider: 'microsoft',
    tokens: { access: 'tok', refresh: 'ref', expiresAt: Date.now() + 3_600_000 },
    account: { name: 'Ana', email: 'ana@example.test' },
    clientId: 'client-12345678',
    at: Date.now(),
  });
  const readOnlyRes = await svc403.createMailDraft(chase);
  assert.equal(readOnlyRes.ok, false);
  assert.equal(readOnlyRes.fallback, 'copy');
  assert.match(readOnlyRes.words, /Mail\.Read|Copy/);
});

// ── Static Wiring Verification across Renderer, Preload & Main ───────────────────────────────────────────────────────

test('Static wiring: all 4 pillars are cleanly wired in TeamPage, NoticeBell, CanvasView, SavedView, Meeting views, ClientPanel, app.ts, and preload', () => {
  const teamPage = read('src/renderer/src/views/TeamPage.tsx');
  assert.ok(teamPage.includes("import { TeamChannels } from './team/TeamChannels'"));
  assert.ok(teamPage.includes("'channels', 'Channels'"));

  const noticeBell = read('src/renderer/src/panels/NoticeBell.tsx');
  assert.ok(noticeBell.includes('useNotifications') && noticeBell.includes('openEntity(item.ref, { event })'));

  const canvasView = read('src/renderer/src/views/CanvasView.tsx');
  const savedView = read('src/renderer/src/views/SavedView.tsx');
  assert.ok(canvasView.includes('<LivePresenceBadges path={path} />'));
  assert.ok(savedView.includes('<LivePresenceBadges path={path} />'));

  const recPill = read('src/renderer/src/components/RecordingPill.tsx');
  const recView = read('src/renderer/src/views/MeetingRecorder.tsx');
  assert.ok(recPill.includes('<LiveCaptionStrip'));
  assert.ok(recView.includes('<LiveCaptionStrip'));

  const calDay = read('src/renderer/src/views/today/CalendarDayEvents.tsx');
  const weekCal = read('src/renderer/src/views/meetings/WeekCalendar.tsx');
  const meetingsPage = read('src/renderer/src/views/modules/work/MeetingsPage.tsx');
  assert.ok(calDay.includes('Join and record') && calDay.includes('joinAndRecordEvent'));
  assert.ok(weekCal.includes('Join and record') && weekCal.includes('joinAndRecordEvent'));
  assert.ok(meetingsPage.includes('Join and record') && meetingsPage.includes('joinAndRecordMeetingNote'));

  const followUp = read('src/renderer/src/views/meeting/MeetingFollowUp.tsx');
  const meetingTop = read('src/renderer/src/views/meeting/MeetingTop.tsx');
  assert.ok(followUp.includes('Post recap to channel'));
  assert.ok(meetingTop.includes('Post recap to channel'));

  const clientPanel = read('src/renderer/src/views/client/ClientPanel.tsx');
  assert.ok(clientPanel.includes('Save Outlook draft') && clientPanel.includes('window.nv.connect'));

  const appTs = read('src/main/app.ts');
  assert.ok(appTs.includes('registerTeamChannelsIpc(handle, channelService'));
  assert.ok(appTs.includes('registerNotificationsIpc(handle, notificationCenter'));
  assert.ok(appTs.includes("handle('connect:mail-draft'"));

  const preload = read('src/preload/index.ts');
  assert.ok(preload.includes('teamChannels:') && preload.includes('notifications:') && preload.includes('mailDraft:'));
});
