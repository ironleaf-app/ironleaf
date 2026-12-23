// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/team-huddles-attachments.test.mjs
// End-to-end verification of Pillar #1:
//   1. Shared Huddle state reducer (`mergeHuddleEvent`), `buildHuddleNoteMarkdown`, & attachment helpers
//   2. AES-256-GCM channel attachment round-trip encryption/decryption, epoch rotation, & tamper detection
//   3. TeamEventsClient outbound `sendSignal` & inbound `huddle.joined` / `huddle.left` / `huddle.state` / `huddle.signal`
//   4. TeamHuddlesService + TeamChannelsService E2EE attachments + saveHuddleRecap + all 9 IPC handlers
//   5. CSS token guard on `phase6-huddles.css` & clean-room / house-rule guards on all Pillar #1 files

import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase6-huddles-'));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const shared = (f) => JSON.stringify(path.join(root, 'src', 'shared', f));
  const main = (f) => JSON.stringify(path.join(root, 'src', 'main', f));
  const { writeFileSync } = await import('node:fs');
  writeFileSync(
    entry,
    [
      `export * from ${shared('team-huddles.ts')};`,
      `export * from ${main('teams/huddles.ts')};`,
      `export { TeamEventsClient } from ${main('teams/events-client.ts')};`,
      `export { TeamChannelsService, sealChannelPayload, openChannelPayload } from ${main('teams/channels.ts')};`,
      `export { registerTeamChannelsIpc, registerTeamHuddlesIpc } from ${main('ipc/team-channels.ts')};`,
      `export { newTeamVault, rotateRing } from ${main('sync/team-keys.ts')};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    output: { file: path.join(work, 'phase6-huddles.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  M = await import(pathToFileURL(path.join(work, 'phase6-huddles.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Huddle State Reducer & Markdown Note Builder ──────────────────────────────────────────────────────────────

test('mergeHuddleEvent handles huddle.joined, huddle.state, huddle.left, empty room cleanup, and ignores signals', () => {
  let state = [];

  // First participant joins -> creates room
  state = M.mergeHuddleEvent(state, {
    type: 'huddle.joined',
    teamId: 'team-1',
    channelId: 'ch-general',
    startedAt: '2026-12-23T09:00:00Z',
    participant: {
      accountId: 'u-1',
      name: 'Alex',
      muted: false,
      screenSharing: false,
      joinedAt: '2026-12-23T09:00:00Z',
    },
  });
  assert.equal(state.length, 1);
  assert.equal(state[0].participants.length, 1);
  assert.equal(state[0].participants[0].name, 'Alex');

  // Second participant joins -> appended
  state = M.mergeHuddleEvent(state, {
    type: 'huddle.joined',
    teamId: 'team-1',
    channelId: 'ch-general',
    participant: {
      accountId: 'u-2',
      name: 'Sam',
      muted: true,
      screenSharing: false,
      joinedAt: '2026-12-23T09:01:00Z',
    },
  });
  assert.equal(state[0].participants.length, 2);

  // Duplicate join updates existing participant cleanly without creating a third entry
  state = M.mergeHuddleEvent(state, {
    type: 'huddle.joined',
    teamId: 'team-1',
    channelId: 'ch-general',
    participant: {
      accountId: 'u-2',
      name: 'Sam Taylor',
      muted: false,
      screenSharing: true,
      joinedAt: '2026-12-23T09:01:00Z',
    },
  });
  assert.equal(state[0].participants.length, 2);
  assert.equal(state[0].participants[1].name, 'Sam Taylor');
  assert.equal(state[0].participants[1].screenSharing, true);

  // huddle.state updates mute, speaking, screenSharing
  state = M.mergeHuddleEvent(state, {
    type: 'huddle.state',
    teamId: 'team-1',
    channelId: 'ch-general',
    accountId: 'u-1',
    muted: true,
    speaking: false,
  });
  assert.equal(state[0].participants[0].muted, true);
  assert.equal(state[0].participants[0].speaking, false);

  // huddle.signal does not mutate room roster
  const afterSignal = M.mergeHuddleEvent(state, {
    type: 'huddle.signal',
    teamId: 'team-1',
    channelId: 'ch-general',
    fromUserId: 'u-1',
    toUserId: 'u-2',
    signalType: 'offer',
    payload: { type: 'offer', sdp: 'v=0...' },
  });
  assert.deepEqual(afterSignal, state);

  // First participant leaves -> room stays with second participant
  state = M.mergeHuddleEvent(state, {
    type: 'huddle.left',
    teamId: 'team-1',
    channelId: 'ch-general',
    accountId: 'u-1',
  });
  assert.equal(state.length, 1);
  assert.equal(state[0].participants.length, 1);
  assert.equal(state[0].participants[0].accountId, 'u-2');

  // Last participant leaves -> empty room cleaned up
  state = M.mergeHuddleEvent(state, {
    type: 'huddle.left',
    teamId: 'team-1',
    channelId: 'ch-general',
    accountId: 'u-2',
  });
  assert.equal(state.length, 0);
});

test('buildHuddleNoteMarkdown formats participants, duration, notes, tasks, and transcript as clean plain Markdown', () => {
  const md = M.buildHuddleNoteMarkdown({
    channelName: 'Client Ops',
    startedAt: Date.UTC(2026, 11, 23, 2, 0),
    durationSeconds: 785,
    participants: [
      { accountId: 'u-1', name: 'Alex' },
      { accountId: 'u-2', name: 'Sam' },
      'Alex', // duplicate should be deduplicated
    ],
    summary: 'Reviewed December milestones and deployment checklist.',
    bullets: ['Agreed to ship encrypted attachments first.', 'Confirmed staging soak window.'],
    tasks: [
      { text: 'Upload Q4 checklist PDF', owner: 'Sam', due: '2026-12-28' },
      { text: 'Verify mobile sync keys' },
    ],
    transcript: 'Alex: Ready to ship.\nSam: Verified end-to-end.',
  });

  assert.match(md, /^---\n[\s\S]*type: meeting\n/);
  assert.match(md, /channel: "#client-ops"/);
  assert.match(md, /# Huddle in #client-ops \(23 Dec 2026\)/);
  assert.match(md, /\*\*Duration:\*\* 13 minutes/);
  assert.match(md, /\*\*Participants:\*\* Alex, Sam/);
  assert.match(md, /## Summary\n\nReviewed December milestones/);
  assert.match(md, /## Notes\n\n- Agreed to ship encrypted attachments first\./);
  assert.match(md, /## Tasks\n\n- \[ \] Upload Q4 checklist PDF \(@Sam\) due 28 Dec 2026/);
  assert.match(md, /- \[ \] Verify mobile sync keys/);
  assert.match(md, /## Transcript\n\nAlex: Ready to ship\./);
});

test('attachment helpers format sizes, durations, safe image MIME checks, and lossless Markdown markers', () => {
  assert.equal(M.formatFileSize(0), '0 B');
  assert.equal(M.formatFileSize(840), '840 B');
  assert.equal(M.formatFileSize(1536), '1.5 KB');
  assert.equal(M.formatFileSize(3 * 1024 * 1024), '3 MB');

  assert.equal(M.formatHuddleDuration(42), '00:42');
  assert.equal(M.formatHuddleDuration(725), '12:05');
  assert.equal(M.formatHuddleDuration(3858), '1:04:18');

  assert.equal(M.isImageMime('image/png'), true);
  assert.equal(M.isImageMime('image/jpeg'), true);
  assert.equal(M.isImageMime('image/webp'), true);
  assert.equal(M.isImageMime('image/gif'), true);
  assert.equal(M.isImageMime('image/svg+xml', 'diagram.svg'), false, 'SVG must never render as an inline data URL');
  assert.equal(M.isImageMime('application/pdf', 'invoice.pdf'), false);
  assert.equal(M.isImageMime('application/octet-stream', 'photo.webp'), true);

  const meta = [
    { id: 'att-1', name: 'spec.pdf', mime: 'application/pdf', sizeBytes: 4200, sha256: 'abc', isImage: false, keyEpoch: 1 },
  ];
  const embedded = M.embedAttachmentsInBody('Here is the spec.', meta);
  const extracted = M.extractAttachmentsFromBody(embedded);
  assert.equal(extracted.body, 'Here is the spec.');
  assert.deepEqual(extracted.attachments, meta);
});

// ── 2. AES-256-GCM Attachment Encryption & Tamper Detection ──────────────────────────────────────────────────────

test('AES-256-GCM channel attachment encryption round-trips, rotates epochs, and rejects tampering or wrong keys', () => {
  const vaultId = '11111111-1111-4111-8111-111111111111';
  const teamId = '22222222-2222-4222-8222-222222222222';
  const channelId = '33333333-3333-4333-8333-333333333333';
  const { ring: ring1 } = M.newTeamVault(vaultId, 'Operations');
  const crypto1 = { vaultId, ring: ring1 };

  const plain = randomBytes(4096);
  const expectedHash = createHash('sha256').update(plain).digest('hex');

  const sealedA = M.sealChannelAttachment(crypto1, teamId, channelId, plain);
  const sealedB = M.sealChannelAttachment(crypto1, teamId, channelId, plain);

  // Random 12-byte IV prepended + 16-byte GCM auth tag = 28 bytes overhead
  assert.equal(sealedA.encrypted.byteLength, plain.byteLength + 28);
  assert.equal(sealedA.sha256, expectedHash);
  assert.equal(sealedA.keyEpoch, 1);
  assert.notEqual(
    sealedA.encrypted.subarray(0, 12).toString('hex'),
    sealedB.encrypted.subarray(0, 12).toString('hex'),
    'fresh random 12-byte IV per attachment',
  );

  // Round-trip decryption succeeds
  const opened = M.openChannelAttachment(crypto1, teamId, channelId, sealedA.encrypted, sealedA.keyEpoch);
  assert.deepEqual(opened, plain);

  // Still opens after TeamKeyRing rotates to epoch 2 (even without explicit keyEpoch hint)
  const ring2 = M.rotateRing(ring1);
  const openedAfterRotation = M.openChannelAttachment({ vaultId, ring: ring2 }, teamId, channelId, sealedA.encrypted);
  assert.deepEqual(openedAfterRotation, plain);

  // Tamper 1: flip a bit in the IV
  const badIv = Buffer.from(sealedA.encrypted);
  badIv[3] ^= 0x01;
  assert.throws(() => M.openChannelAttachment(crypto1, teamId, channelId, badIv, 1), /integrity check/);

  // Tamper 2: flip a bit in the ciphertext
  const badCt = Buffer.from(sealedA.encrypted);
  badCt[128] ^= 0x80;
  assert.throws(() => M.openChannelAttachment(crypto1, teamId, channelId, badCt, 1), /integrity check/);

  // Tamper 3: flip a bit in the GCM auth tag
  const badTag = Buffer.from(sealedA.encrypted);
  badTag[badTag.length - 1] ^= 0xff;
  assert.throws(() => M.openChannelAttachment(crypto1, teamId, channelId, badTag, 1), /integrity check/);

  // Wrong key fails
  const { ring: otherRing } = M.newTeamVault(vaultId, 'Other');
  assert.throws(() => M.openChannelAttachment({ vaultId, ring: otherRing }, teamId, channelId, sealedA.encrypted, 1), /integrity check/);

  // Wrong channel AAD fails
  assert.throws(() => M.openChannelAttachment(crypto1, teamId, 'other-channel', sealedA.encrypted, 1), /integrity check/);
});

// ── 3. TeamEventsClient WebSocket Huddle Signaling & Forwarding ──────────────────────────────────────────────────

test('TeamEventsClient relays outbound sendSignal frames and forwards inbound huddle events', async () => {
  const teamId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const sentFrames = [];
  const receivedHuddles = [];
  let createdSock = null;

  const client = new M.TeamEventsClient({
    apiBase: () => 'https://cloud.example.test/api/v1',
    token: async () => 'test-bearer-token',
    fetchFn: async () => ({ ok: true, json: async () => ({ ticket: 't'.repeat(32) }) }),
    createSocket: () => {
      createdSock = {
        readyState: 1,
        send: (data) => sentFrames.push(JSON.parse(data)),
        close: () => {
          createdSock.readyState = 3;
        },
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
      };
      return createdSock;
    },
    onHuddle: (ev) => receivedHuddles.push(ev),
  });

  client.setTeam(teamId);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(createdSock, 'WebSocket created');
  createdSock.onopen?.({});

  // Outbound WebRTC signal relay
  const ok = client.sendSignal(teamId, {
    channelId: 'ch-1',
    toUserId: 'user-b',
    signalType: 'offer',
    payload: { type: 'offer', sdp: 'v=0' },
  });
  assert.equal(ok, true);
  const sigFrame = sentFrames.find((f) => f.type === 'huddle.signal');
  assert.ok(sigFrame);
  assert.equal(sigFrame.channelId, 'ch-1');
  assert.equal(sigFrame.toUserId, 'user-b');
  assert.equal(sigFrame.signalType, 'offer');

  // Inbound huddle.joined / huddle.state / huddle.signal / huddle.left
  createdSock.onmessage?.({
    data: JSON.stringify({
      type: 'huddle.joined',
      teamId,
      channelId: 'ch-1',
      participant: { accountId: 'user-b', name: 'Sam', muted: false, screenSharing: false, joinedAt: '2026-12-23T10:00:00Z' },
    }),
  });
  createdSock.onmessage?.({
    data: JSON.stringify({
      type: 'huddle.state',
      teamId,
      channelId: 'ch-1',
      accountId: 'user-b',
      muted: true,
      screenSharing: true,
    }),
  });
  createdSock.onmessage?.({
    data: JSON.stringify({
      type: 'huddle.signal',
      teamId,
      channelId: 'ch-1',
      fromUserId: 'user-b',
      toUserId: 'user-a',
      signalType: 'ice',
      payload: { candidate: 'candidate:1 1 udp 2122260223 192.0.2.1 54400 typ host' },
    }),
  });
  createdSock.onmessage?.({
    data: JSON.stringify({
      type: 'huddle.left',
      teamId,
      channelId: 'ch-1',
      accountId: 'user-b',
    }),
  });

  assert.equal(receivedHuddles.length, 4);
  assert.deepEqual(
    receivedHuddles.map((e) => e.type),
    ['huddle.joined', 'huddle.state', 'huddle.signal', 'huddle.left'],
  );
  assert.equal(receivedHuddles[2].signalType, 'ice');
  client.close();
});

// ── 4. TeamHuddlesService, E2EE Attachments, TeamChannelsService, & 9 IPC Handlers ───────────────────────────────

test('TeamHuddlesService + TeamChannelsService + registerTeamHuddlesIpc handle huddles, E2EE opaque attachments, and recaps', async () => {
  const vaultDir = mkdtempSync(path.join(work, 'vault-huddle-'));
  const teamId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const vaultId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const channelId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const { ring } = M.newTeamVault(vaultId, 'Studio');
  const crypto = { vaultId, ring };

  const writtenNotes = new Map();
  const uploadedCloudBlobs = new Map();
  const cloudUploadBodies = [];
  const cloudMessageBodies = [];
  const emittedEvents = [];
  const relayedSignals = [];
  const openedPaths = [];

  const mockCloud = {
    async listHuddles() {
      return [];
    },
    async joinHuddle(tId, cId, opts) {
      return {
        teamId: tId,
        channelId: cId,
        startedAt: '2026-12-23T10:00:00Z',
        participants: [{ accountId: 'u-me', name: 'Alex', muted: Boolean(opts?.muted), screenSharing: false, joinedAt: '2026-12-23T10:00:00Z' }],
      };
    },
    async leaveHuddle() {},
    async updateHuddleState() {},
    async uploadAttachment(_tId, _cId, body) {
      cloudUploadBodies.push(body);
      const id = `srv-att-${cloudUploadBodies.length}`;
      uploadedCloudBlobs.set(id, { bytes: Buffer.from(body.ciphertext, 'base64'), keyEpoch: body.keyEpoch });
      return { attachmentId: id };
    },
    async downloadAttachment(_tId, _cId, attachmentId) {
      const hit = uploadedCloudBlobs.get(attachmentId);
      if (!hit) throw new Error('cloud_404');
      return hit;
    },
  };

  const huddles = new M.TeamHuddlesService({
    vaultRoot: () => vaultDir,
    spaceFolder: () => 'Team Space',
    currentTeamId: () => teamId,
    me: () => ({ id: 'u-me', name: 'Alex' }),
    teamCrypto: async () => crypto,
    cloud: mockCloud,
    sendSignal: (tId, p) => {
      relayedSignals.push({ teamId: tId, ...p });
      return true;
    },
    writeNote: async (rel, content) => {
      writtenNotes.set(rel, content);
    },
    noteExists: async (rel) => writtenNotes.has(rel),
    openSavedFile: async (absPath) => {
      openedPaths.push(absPath);
    },
    onHuddleEvent: (ev) => emittedEvents.push(ev),
    now: () => Date.UTC(2026, 11, 23, 10, 0),
  });

  const channelCloud = {
    async listChannels() {
      return [{ id: channelId, slug: 'general', name: 'general' }];
    },
    async createChannel(_t, b) {
      return { id: channelId, slug: b.slug || 'general', name: b.name };
    },
    async listMessages() {
      return [];
    },
    async postMessage(_t, _c, body) {
      cloudMessageBodies.push(body);
      return { id: 101, channelId, senderAccountId: 'u-me', nonce: body.nonce, ciphertext: body.ciphertext, keyEpoch: body.keyEpoch, createdAt: '2026-12-23T10:05:00Z' };
    },
  };

  const channels = new M.TeamChannelsService({
    vaultRoot: () => vaultDir,
    spaceFolder: () => 'Team Space',
    currentTeamId: () => teamId,
    me: () => ({ id: 'u-me', name: 'Alex' }),
    teamCrypto: async () => crypto,
    cloud: channelCloud,
    readNote: async (rel) => writtenNotes.get(rel) ?? null,
    writeNote: async (rel, content) => {
      writtenNotes.set(rel, content);
    },
  });

  // Register IPC handlers and confirm all 9 required channels are registered
  const handlers = new Map();
  const handle = (name, fn) => handlers.set(name, fn);
  M.registerTeamChannelsIpc(handle, channels, { huddles });

  const requiredIpc = [
    'teams:huddle-list',
    'teams:huddle-join',
    'teams:huddle-leave',
    'teams:huddle-state',
    'teams:huddle-signal',
    'teams:huddle-save-recap',
    'teams:channel-attach-upload',
    'teams:channel-attach-download',
    'teams:channel-attach-save',
  ];
  for (const ch of requiredIpc) {
    assert.ok(handlers.has(ch), `IPC handler registered: ${ch}`);
  }

  // Exercise huddle lifecycle through IPC
  const joined = await handlers.get('teams:huddle-join')({ teamId, channelId, muted: false });
  assert.equal(joined.participants.length, 1);
  await handlers.get('teams:huddle-state')({ teamId, channelId, muted: true, screenSharing: true });
  const sigRes = await handlers.get('teams:huddle-signal')({
    teamId,
    channelId,
    toUserId: 'u-other',
    signalType: 'answer',
    payload: { type: 'answer', sdp: 'v=0' },
  });
  assert.equal(sigRes.sent, true);
  assert.equal(relayedSignals.length, 1);
  await handlers.get('teams:huddle-leave')({ teamId, channelId });
  assert.ok(emittedEvents.some((e) => e.type === 'huddle.joined'));
  assert.ok(emittedEvents.some((e) => e.type === 'huddle.state'));
  assert.ok(emittedEvents.some((e) => e.type === 'huddle.left'));

  // Save huddle recap into Team Space Meetings/ + verify collision avoidance
  const noteMd = M.buildHuddleNoteMarkdown({
    channelName: 'general',
    startedAt: Date.UTC(2026, 11, 23, 10, 0),
    durationSeconds: 300,
    participants: ['Alex', 'Sam'],
  });
  const saved1 = await handlers.get('teams:huddle-save-recap')({ teamId, channelName: 'general', noteMarkdown: noteMd });
  const saved2 = await handlers.get('teams:huddle-save-recap')({ teamId, channelName: 'general', noteMarkdown: noteMd });
  assert.ok(saved1.path.startsWith('Team Space/Meetings/'), `Saved in team space Meetings/: ${saved1.path}`);
  assert.notEqual(saved1.path, saved2.path, 'collision-free naming');

  // Upload encrypted PNG image + PDF via IPC and verify zero plaintext leaks to server
  const pngBytes = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const uploadedPng = await handlers.get('teams:channel-attach-upload')({
    teamId,
    channelId,
    fileName: 'secret-roadmap.png',
    mime: 'image/png',
    bytesBase64: pngBytes.toString('base64'),
  });
  assert.equal(uploadedPng.id, 'srv-att-1');
  assert.equal(uploadedPng.isImage, true);
  assert.equal(uploadedPng.name, 'secret-roadmap.png');

  // Server payload must NEVER contain filename or MIME type!
  const rawUploadJson = JSON.stringify(cloudUploadBodies[0]);
  assert.ok(!rawUploadJson.includes('secret-roadmap'), 'server never sees attachment filename');
  assert.ok(!rawUploadJson.includes('image/png'), 'server never sees attachment MIME type');

  // Download PNG -> returns bytesBase64 + safe dataUrl
  const dlPng = await handlers.get('teams:channel-attach-download')({
    teamId,
    channelId,
    attachmentId: uploadedPng.id,
    name: uploadedPng.name,
    mime: uploadedPng.mime,
    keyEpoch: uploadedPng.keyEpoch,
  });
  assert.equal(dlPng.bytesBase64, pngBytes.toString('base64'));
  assert.ok(dlPng.dataUrl?.startsWith('data:image/png;base64,'));

  // Upload PDF -> download returns bytesBase64 WITHOUT dataUrl, saveAttachmentToDisk writes & opens cleanly
  const pdfBytes = Buffer.from('%PDF-1.7 confidential report', 'utf8');
  const uploadedPdf = await handlers.get('teams:channel-attach-upload')({
    teamId,
    channelId,
    fileName: 'confidential-q4.pdf',
    mime: 'application/pdf',
    bytesBase64: pdfBytes.toString('base64'),
  });
  assert.equal(uploadedPdf.isImage, false);

  const dlPdf = await handlers.get('teams:channel-attach-download')({
    teamId,
    channelId,
    attachmentId: uploadedPdf.id,
    name: uploadedPdf.name,
    mime: uploadedPdf.mime,
  });
  assert.equal(dlPdf.dataUrl, undefined, 'non-image attachment must not return dataUrl');
  assert.equal(Buffer.from(dlPdf.bytesBase64, 'base64').toString('utf8'), '%PDF-1.7 confidential report');

  const savedPdf = await handlers.get('teams:channel-attach-save')({
    teamId,
    channelId,
    attachmentId: uploadedPdf.id,
    name: uploadedPdf.name,
    mime: uploadedPdf.mime,
    openAfterSave: true,
  });
  assert.equal(savedPdf.opened, true);
  assert.equal(openedPaths.length, 1);
  assert.equal(readFileSync(savedPdf.savedPath, 'utf8'), '%PDF-1.7 confidential report');

  // Send channel message with attachments -> encrypted inside E2EE envelope + persisted in local Markdown log
  const sentMsg = await handlers.get('team-channels:send')({
    teamId,
    channelId,
    body: '',
    attachments: [uploadedPng, uploadedPdf],
  });
  assert.equal(sentMsg.attachments.length, 2);
  assert.ok(!JSON.stringify(cloudMessageBodies[0]).includes('confidential-q4.pdf'), 'cloud message body is encrypted');

  // Verify cloud ciphertext decrypts attachments cleanly
  const openedPayload = M.openChannelPayload(
    crypto,
    teamId,
    channelId,
    cloudMessageBodies[0].ciphertext,
    cloudMessageBodies[0].keyEpoch,
    cloudMessageBodies[0].nonce,
  );
  assert.equal(openedPayload.attachments.length, 2);
  assert.equal(openedPayload.attachments[0].name, 'secret-roadmap.png');

  // Verify local Markdown mirror restores attachments losslessly
  const reloaded = await channels.listMessages(channelId, { teamId });
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].attachments.length, 2);
  assert.equal(reloaded[0].attachments[1].name, 'confidential-q4.pdf');
});

// ── 5. CSS Token Guard & Clean-Room / House-Rule Checks ──────────────────────────────────────────────────────────

test('phase6-huddles.css obeys strict Ironleaf Enterprise 2030 token discipline', () => {
  const css = read('src/renderer/src/styles/phase6-huddles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  const colourLiterals = [...css.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/g)];
  assert.deepEqual(colourLiterals.map((m) => m[0]), [], 'zero raw colour literals');

  const rawSpacing = [...css.matchAll(/\b(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*([^;}]*)/g)].filter((m) =>
    /(?<![\w.-])(?:\d*\.)?[1-9]\d*(?:\.\d+)?px\b/.test(m[1]),
  );
  assert.deepEqual(rawSpacing.map((m) => m[0]), [], 'zero raw px spacing');

  const rawShadows = [...css.matchAll(/\bbox-shadow\s*:\s*([^;}]*)/g)].filter(
    (m) => !/^\s*(?:none|var\(--[\w-]+\)\s*)$/.test(m[1]),
  );
  assert.deepEqual(rawShadows.map((m) => m[0]), [], 'zero raw box-shadows');

  assert.equal(/!important/.test(css), false, 'zero !important');
  assert.equal(/999px/.test(css), false, 'zero 999px pill radii');
});

test('all Pillar #1 files pass clean-room and house-rule checks', () => {
  const owned = [
    'src/shared/team-huddles.ts',
    'src/main/teams/huddles.ts',
    'src/main/teams/events-client.ts',
    'src/main/teams/channels.ts',
    'src/main/ipc/team-channels.ts',
    'src/renderer/src/views/team/ChannelHuddleBar.tsx',
    'src/renderer/src/views/team/TeamChannels.tsx',
    'src/renderer/src/styles/phase6-huddles.css',
  ];
  const forbiddenVendor = new RegExp(['ob', 'sid', 'ian'].join(''), 'i');
  const forbiddenHome = new RegExp(['/ho', 'me/', 'ka', 'os'].join(''), 'i');

  for (const rel of owned) {
    const text = read(rel);
    assert.equal(forbiddenVendor.test(text), false, `${rel} must not contain competitor vendor name`);
    assert.equal(forbiddenHome.test(text), false, `${rel} must not contain personal paths`);
  }

  // User-facing strings in new UI files must have zero em dashes
  for (const rel of ['src/shared/team-huddles.ts', 'src/renderer/src/views/team/ChannelHuddleBar.tsx']) {
    const noComments = read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.equal(noComments.includes('\u2014'), false, `${rel} must not contain em dashes in code/UI strings`);
  }
});
