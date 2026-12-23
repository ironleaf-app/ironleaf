// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/stage1b-wiring-fixes.test.mjs
// Stage 1B End-to-End Verification:
//   1. Team Channels strict ironleaf-cloud wire contract (nonce, ciphertext, keyEpoch, lastReadId, PATCH/DELETE/reactions/pin)
//   2. Resilient live WebSocket TeamEventsClient (POST /ws-ticket, bearer fallback, exponential backoff reconnect, live dispatch)
//   3. Notebook real cloud Audio Overview synthesis (createAudioOverviewJob, getAiJob, downloadAiJobAudio) & audio transcription
//   4. All 6 Automations triggers + postChannelRecap/undoChannelRecap wiring + RulesSettings summary card + abilities dedup
//   5. Layout headers/scrollers (RulesPage, StickiesBoard, BinderView), valid CSS tokens, and Map aspect ratio + toggle

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-stage1b-'));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const stub = path.join(work, 'electron-stub.mjs');
  writeFileSync(stub, 'export const dialog = {};\nexport const shell = { trashItem: async () => {} };\nexport const app = {};\n');
  const src = (p) => JSON.stringify(path.join(root, p));
  writeFileSync(
    entry,
    [
      `export * from ${src('src/shared/team-channels.ts')};`,
      `export { TeamChannelsService, httpChannelCloudApi, sealChannelPayload, openChannelPayload } from ${src('src/main/teams/channels.ts')};`,
      `export { TeamEventsClient, buildTeamEventsWsUrl } from ${src('src/main/teams/events-client.ts')};`,
      `export { registerTeamChannelsIpc } from ${src('src/main/ipc/team-channels.ts')};`,
      `export { newTeamVault, rotateRing } from ${src('src/main/sync/team-keys.ts')};`,
      `export { IronleafAiClient, audioOverviewWireBody } from ${src('src/main/ironleaf-ai/client.ts')};`,
      `export { IronleafAiService } from ${src('src/main/ironleaf-ai/service.ts')};`,
      `export { registerNotebook } from ${src('src/main/notebook.ts')};`,
      `export { VaultIndex } from ${src('src/main/indexer.ts')};`,
      `export { Vault } from ${src('src/main/vault.ts')};`,
      `export { RulesService } from ${src('src/main/rules.ts')};`,
      `export { ABILITIES, NON_FEATURE_COMMANDS } from ${src('src/shared/abilities.ts')};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: ['yaml', /^node:/],
    plugins: [{ name: 'electron-stub', resolveId: (id) => (id === 'electron' ? stub : null) }],
    output: { file: path.join(work, 'stage1b.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'stage1b.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Team Channels Strict Wire Contract ────────────────────────────────────────────────────────────────────────────

test('Seam 1A: httpChannelCloudApi & TeamChannelsService strictly match ironleaf-cloud z.strictObject contracts', async () => {
  const vaultDir = mkdtempSync(path.join(work, 'ch-wire-'));
  const teamId = '11111111-1111-4111-8111-111111111111';
  const channelId = '22222222-2222-4222-8222-222222222222';
  const deviceId = '33333333-3333-4333-8333-333333333333';
  const vaultId = '44444444-4444-4444-8444-444444444444';
  const { ring } = M.newTeamVault(vaultId, 'Alpha');

  const requests = [];
  const stored = [];
  let seq = 50;

  const STRICT_POST = new Set(['nonce', 'ciphertext', 'keyEpoch', 'parentId', 'senderDeviceId', 'hasMentions']);
  const STRICT_PATCH = new Set(['nonce', 'ciphertext', 'keyEpoch', 'hasMentions']);
  const STRICT_READ = new Set(['lastReadId']);

  const fakeFetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    requests.push({ method, url, body });

    if (method === 'GET' && url.endsWith(`/teams/${teamId}/channels`)) {
      return new Response(
        JSON.stringify({
          channels: [
            {
              id: channelId,
              teamId,
              vaultId,
              slug: 'general',
              name: 'general',
              topic: 'Main room',
              kind: 'channel',
              keyEpoch: 1,
              unreadCount: 2,
              lastReadId: 48,
              lastMessageId: 50,
              createdAt: '2026-12-23T00:00:00.000Z',
            },
          ],
        }),
        { status: 200 },
      );
    }

    if (method === 'POST' && url.endsWith(`/teams/${teamId}/channels/${channelId}/messages`)) {
      for (const k of Object.keys(body)) {
        if (!STRICT_POST.has(k)) return new Response(JSON.stringify({ error: `forbidden_key_${k}` }), { status: 400 });
      }
      assert.match(body.nonce, /^[A-Za-z0-9+/_=-]{8,128}$/);
      assert.equal(body.keyEpoch, 1);
      assert.equal(body.senderDeviceId, deviceId);
      const row = {
        id: ++seq,
        channelId,
        teamId,
        senderAccountId: 'acc-1',
        senderDeviceId: body.senderDeviceId ?? null,
        sender: { accountId: 'acc-1', name: 'Samira', email: 'samira@example.test' },
        parentId: body.parentId ?? null,
        keyEpoch: body.keyEpoch ?? 1,
        nonce: body.nonce,
        ciphertext: body.ciphertext,
        hasMentions: Boolean(body.hasMentions),
        replyCount: 0,
        editedAt: null,
        deletedAt: null,
        createdAt: '2026-12-23T01:00:00.000Z',
      };
      stored.push(row);
      return new Response(JSON.stringify(row), { status: 201 });
    }

    if (method === 'PATCH' && /\/messages\/(\d+)$/.test(url)) {
      for (const k of Object.keys(body)) {
        if (!STRICT_PATCH.has(k)) return new Response(JSON.stringify({ error: `forbidden_key_${k}` }), { status: 400 });
      }
      const id = Number(url.match(/\/messages\/(\d+)$/)[1]);
      const row = stored.find((m) => m.id === id);
      row.nonce = body.nonce;
      row.ciphertext = body.ciphertext;
      row.keyEpoch = body.keyEpoch ?? row.keyEpoch;
      row.hasMentions = body.hasMentions ?? row.hasMentions;
      row.editedAt = '2026-12-23T01:05:00.000Z';
      return new Response(JSON.stringify(row), { status: 200 });
    }

    if (method === 'DELETE' && /\/messages\/(\d+)$/.test(url)) {
      const id = Number(url.match(/\/messages\/(\d+)$/)[1]);
      const row = stored.find((m) => m.id === id);
      if (row) row.deletedAt = '2026-12-23T01:10:00.000Z';
      return new Response(null, { status: 204 });
    }

    if (method === 'POST' && url.endsWith(`/teams/${teamId}/channels/${channelId}/read`)) {
      for (const k of Object.keys(body)) {
        if (!STRICT_READ.has(k)) return new Response(JSON.stringify({ error: `forbidden_key_${k}` }), { status: 400 });
      }
      assert.equal(typeof body.lastReadId, 'number');
      assert.ok(Number.isInteger(body.lastReadId) && body.lastReadId >= 0 && body.lastReadId < 1_000_000, 'must be integer message ID, never epoch ms');
      return new Response(JSON.stringify({ channelId, lastReadId: body.lastReadId, updatedAt: '2026-12-23T01:06:00.000Z' }), { status: 200 });
    }

    if (method === 'GET' && url.includes(`/teams/${teamId}/channels/${channelId}/messages`)) {
      return new Response(JSON.stringify({ messages: stored, hasMore: false, nextBefore: null }), { status: 200 });
    }

    // Reactions & pin endpoints return 404 on older cloud — desktop must fall back gracefully!
    if (method === 'POST' && (url.endsWith('/reactions') || url.endsWith('/pin'))) {
      return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
    }

    return new Response(JSON.stringify({ error: 'unexpected' }), { status: 500 });
  };

  const emitted = [];
  const svc = new M.TeamChannelsService({
    vaultRoot: () => vaultDir,
    currentTeamId: () => teamId,
    me: () => ({ id: 'acc-1', name: 'Samira' }),
    deviceId: () => deviceId,
    teamCrypto: async () => ({ vaultId, ring }),
    apiBase: () => 'https://cloud.example.test/api/v1',
    token: async () => 'jwt-token',
    fetchFn: fakeFetch,
    readNote: async () => null,
    writeNote: async () => {},
    onEvent: (ev) => emitted.push(ev),
  });

  const list = await svc.listChannels(teamId);
  assert.equal(list[0].unread, 2);
  assert.equal(list[0].lastMessageId, 50);

  // Send message with @mention -> sends exact strict fields only
  const msg = await svc.sendMessage({ teamId, channelId, body: 'Ping @Liam on [[Q4 Plan]]' });
  assert.equal(msg.id, '51');
  const postReq = requests.find((r) => r.method === 'POST' && r.url.endsWith('/messages'));
  assert.deepEqual(Object.keys(postReq.body).sort(), ['ciphertext', 'hasMentions', 'keyEpoch', 'nonce', 'senderDeviceId']);
  assert.equal(postReq.body.hasMentions, true);

  // Mark read sends integer lastReadId: 51 (not a ms timestamp!)
  const readRes = await svc.markRead(channelId, teamId);
  assert.equal(readRes.lastReadId, 51);
  const readReq = requests.find((r) => r.method === 'POST' && r.url.endsWith('/read'));
  assert.deepEqual(readReq.body, { lastReadId: 51 });

  // Edit via PATCH
  const edited = await svc.editMessage({ teamId, channelId, messageId: '51', body: 'Updated note without mention' });
  assert.equal(edited.body, 'Updated note without mention');
  assert.ok(edited.editedAt);
  const patchReq = requests.find((r) => r.method === 'PATCH');
  assert.deepEqual(Object.keys(patchReq.body).sort(), ['ciphertext', 'hasMentions', 'keyEpoch', 'nonce']);
  assert.equal(patchReq.body.hasMentions, false);

  // Graceful reactions & pin fallback even when cloud returns 404
  const reactRes = await svc.toggleReaction({ teamId, channelId, messageId: '51', emoji: '👍' });
  assert.deepEqual(reactRes.reactions, { '👍': ['acc-1'] });
  const pinRes = await svc.togglePin({ teamId, channelId, messageId: '51' });
  assert.equal(pinRes.pinned, true);

  // List messages decodes cloud sender/nonce/ciphertext/keyEpoch and preserves local reactions/pinned
  const msgs = await svc.listMessages(channelId, { teamId });
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].authorName, 'Samira');
  assert.equal(msgs[0].body, 'Updated note without mention');
  assert.deepEqual(msgs[0].reactions, { '👍': ['acc-1'] });
  assert.equal(msgs[0].pinned, true);

  // Delete via DELETE
  const deleted = await svc.deleteMessage({ teamId, channelId, messageId: '51' });
  assert.equal(deleted, true);
  assert.equal((await svc.listMessages(channelId, { teamId })).length, 0);
  assert.ok(emitted.some((e) => e.kind === 'message' && e.action === 'deleted' && e.messageId === '51'));
});

// ── 2. Resilient TeamEventsClient WebSocket ──────────────────────────────────────────────────────────────────────────

test('Seam 1B: TeamEventsClient uses POST /ws-ticket, falls back to bearer, auto-reconnects with backoff, and dispatches live messages & presence', async () => {
  const teamId = '11111111-1111-4111-8111-111111111111';
  const channelId = '22222222-2222-4222-8222-222222222222';
  const vaultId = '44444444-4444-4444-8444-444444444444';
  const { ring } = M.newTeamVault(vaultId, 'LiveTeam');

  // Verify URL builder rejects insecure non-local http
  assert.equal(
    M.buildTeamEventsWsUrl('https://cloud.example.test/api/v1', teamId, 'tok123'),
    `wss://cloud.example.test/api/v1/teams/${teamId}/events?ticket=tok123`,
  );
  assert.throws(() => M.buildTeamEventsWsUrl('http://evil.example/api/v1', teamId), /secure HTTPS/i);

  let ticketAttempt = 0;
  const ticketBodies = [];
  const sockets = [];
  const fakeFetch = async (url, init = {}) => {
    ticketAttempt++;
    assert.ok(url.endsWith('/ws-ticket'));
    const body = JSON.parse(init.body);
    ticketBodies.push(body);
    assert.equal(body.scope, 'team-events');
    assert.equal(body.teamId, teamId);
    assert.equal('vaultId' in body, false, 'vaultId must never be sent for team-events scope');
    if (ticketAttempt === 1) {
      return new Response(JSON.stringify({ ticket: 'short_lived_ticket_1234567890', expiresIn: 60, scope: 'team-events', teamId }), { status: 201 });
    }
    // Second reconnect simulates unavailable /ws-ticket -> must fall back cleanly to Bearer header
    return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
  };

  const makeSocket = (url, opts) => {
    const s = {
      url,
      opts,
      readyState: 0,
      sent: [],
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
      send(data) {
        this.sent.push(JSON.parse(data));
      },
      close() {
        this.readyState = 3;
      },
      emitOpen() {
        this.readyState = 1;
        this.onopen?.({});
      },
      emitFrame(obj) {
        this.onmessage?.({ data: JSON.stringify(obj) });
      },
      emitDrop() {
        this.readyState = 3;
        this.onclose?.({ code: 1006 });
      },
    };
    sockets.push(s);
    return s;
  };

  const receivedMessages = [];
  const receivedNotifications = [];
  const presenceSnapshots = [];

  const vaultDir = mkdtempSync(path.join(work, 'ch-live-'));
  const liveEvents = [];
  const chSvc = new M.TeamChannelsService({
    vaultRoot: () => vaultDir,
    currentTeamId: () => teamId,
    teamCrypto: async () => ({ vaultId, ring }),
    readNote: async () => null,
    writeNote: async () => {},
    onEvent: (ev) => liveEvents.push(ev),
  });

  const client = new M.TeamEventsClient({
    apiBase: () => 'https://cloud.example.test/api/v1',
    token: async () => 'jwt-live-token',
    deviceId: () => 'device-abc-12345',
    fetchFn: fakeFetch,
    createSocket: makeSocket,
    initialBackoffMs: 25,
    maxBackoffMs: 100,
    pingIntervalMs: 60_000,
    onMessage: async (ev) => {
      receivedMessages.push(ev);
      await chSvc.ingestLiveMessageEvent(ev);
    },
    onNotification: (ev) => receivedNotifications.push(ev),
    onPresence: (_tid, members) => presenceSnapshots.push(members),
  });

  try {
    client.setTeam(teamId);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(sockets.length, 1);
    assert.match(sockets[0].url, /\?ticket=short_lived_ticket_1234567890$/);
    assert.equal(sockets[0].opts, undefined, 'no extra headers needed when ticket present');

    sockets[0].emitOpen();
    assert.equal(client.isConnected(), true);
    assert.equal(sockets[0].sent[0].type, 'presence');

    // Update presence to In a meeting
    client.setPresence({ status: 'active', activeRoom: 'meeting' });
    assert.deepEqual(sockets[0].sent.at(-1), { type: 'presence', status: 'active', activeRoom: 'meeting' });

    // Receive presence snapshot + update (Online / Away / In a meeting) + offline
    sockets[0].emitFrame({
      type: 'presence',
      action: 'snapshot',
      teamId,
      you: 'acc-1',
      members: [
        { accountId: 'acc-1', name: 'Samira', role: 'owner', status: 'active', activeRoom: 'meeting', connections: 1, updatedAt: '2026-12-23T01:00:00Z' },
        { accountId: 'acc-2', name: 'Liam', role: 'member', status: 'away', activeRoom: null, connections: 1, updatedAt: '2026-12-23T01:00:00Z' },
      ],
    });
    const snap = client.presenceFor(teamId);
    assert.equal(snap.length, 2);
    assert.equal(snap.find((m) => m.accountId === 'acc-1')?.inMeeting, true);
    assert.equal(snap.find((m) => m.accountId === 'acc-2')?.status, 'away');

    // Receive encrypted live message -> decrypted via ingestLiveMessageEvent and emitted!
    const sealed = M.sealChannelPayload({ vaultId, ring }, teamId, channelId, { body: 'Live hello from Liam!' });
    sockets[0].emitFrame({
      type: 'message',
      action: 'created',
      teamId,
      channelId,
      message: {
        id: 77,
        channelId,
        teamId,
        senderAccountId: 'acc-2',
        senderDeviceId: null,
        sender: { accountId: 'acc-2', name: 'Liam', email: 'liam@example.test' },
        parentId: null,
        keyEpoch: sealed.keyEpoch,
        nonce: sealed.nonce,
        ciphertext: sealed.ciphertext,
        hasMentions: false,
        replyCount: 0,
        editedAt: null,
        deletedAt: null,
        createdAt: '2026-12-23T01:02:00Z',
      },
    });
    sockets[0].emitFrame({
      type: 'notification',
      teamId,
      notification: { id: 'n-1', title: 'Mentioned in #general' },
    });

    await new Promise((r) => setTimeout(r, 30));
    assert.equal(receivedMessages.length, 1);
    assert.equal(liveEvents.length, 1);
    assert.equal(liveEvents[0].entry.body, 'Live hello from Liam!');
    assert.equal(receivedNotifications.length, 1);

    // Drop connection -> auto-reconnects with exponential backoff and falls back to Bearer auth when /ws-ticket 404s!
    sockets[0].emitDrop();
    await new Promise((r) => setTimeout(r, 90));
    assert.equal(sockets.length, 2);
    assert.ok(!sockets[1].url.includes('ticket='), 'fallback URL has no ticket param');
    assert.equal(sockets[1].opts?.headers?.authorization, 'Bearer jwt-live-token');
  } finally {
    client.close();
  }
});

// ── 3. Notebook Real Cloud Audio Overview & Transcription ────────────────────────────────────────────────────────────

test('Seam 2: IronleafAiClient & IronleafAiService wire POST /ai/jobs/audio-overview, polling, download & non-WAV transcribeAudioBuffer', async () => {
  const requests = [];
  let pollCount = 0;
  const fakeWav = Buffer.from('RIFF0000WAVEfmt audio-bytes');

  const fakeFetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    requests.push({ method, url, headers: init.headers, body: init.body });

    if (url.endsWith('/ai/usage')) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            plan: 'pro',
            tier: 'pro',
            period: { start: '2026-12-01T00:00:00Z', end: '2027-01-01T00:00:00Z' },
            allowance: 1000,
            used: 10,
            overdraft: 0,
            topup: 0,
            remaining: 990,
            state: 'ok',
            lane: 'normal',
            abilities: { chat: true, speak: true, dictation: true, transcription: true, live: true },
            limits: { inputTokens: 100000, outputTokens: 8000, deepOutputTokens: 16000, transcribeMaxSeconds: 3600, speakMaxChars: 50000 },
          }),
        arrayBuffer: async () => new ArrayBuffer(0),
        body: null,
      };
    }

    if (method === 'POST' && url.endsWith('/ai/jobs/audio-overview')) {
      const parsed = JSON.parse(init.body);
      const allowed = new Set(['title', 'turns', 'voiceA', 'voiceB', 'format']);
      for (const k of Object.keys(parsed)) assert.ok(allowed.has(k), `forbidden audio-overview key: ${k}`);
      for (const t of parsed.turns) {
        assert.deepEqual(Object.keys(t).sort(), ['speaker', 'text']);
        assert.ok(t.speaker === 'A' || t.speaker === 'B');
      }
      return {
        ok: true,
        status: 202,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            id: 'job-123',
            kind: 'audio_overview',
            status: 'queued',
            progress: 0,
            outputMime: null,
            outputBytes: null,
            creditsUsed: 0,
            errorCode: null,
            createdAt: '2026-12-23T01:00:00Z',
            expiresAt: '2026-12-24T01:00:00Z',
          }),
        arrayBuffer: async () => new ArrayBuffer(0),
        body: null,
      };
    }

    if (method === 'GET' && url.endsWith('/ai/jobs/job-123')) {
      pollCount++;
      const completed = pollCount >= 2;
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            id: 'job-123',
            kind: 'audio_overview',
            status: completed ? 'completed' : 'running',
            progress: completed ? 100 : 50,
            outputMime: completed ? 'audio/mpeg' : null,
            outputBytes: completed ? fakeWav.length : null,
            creditsUsed: completed ? 1.5 : 0,
            errorCode: null,
            createdAt: '2026-12-23T01:00:00Z',
            expiresAt: '2026-12-24T01:00:00Z',
          }),
        arrayBuffer: async () => new ArrayBuffer(0),
        body: null,
      };
    }

    if (method === 'GET' && url.endsWith('/ai/jobs/job-123/output')) {
      return {
        ok: true,
        status: 200,
        headers: { get: (n) => (n.toLowerCase() === 'content-type' ? 'audio/mpeg' : null) },
        text: async () => '',
        arrayBuffer: async () => fakeWav.buffer.slice(fakeWav.byteOffset, fakeWav.byteOffset + fakeWav.byteLength),
        body: null,
      };
    }

    if (method === 'POST' && url.endsWith('/ai/transcribe')) {
      assert.ok(init.body instanceof FormData, 'multipart FormData upload');
      assert.ok(Number(init.body.get('seconds')) >= 1, 'non-WAV audio automatically supplies positive seconds');
      assert.equal(init.body.get('purpose'), 'meeting');
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            text: 'Solar panels installed on roof.',
            segments: [{ start: 12, text: 'Solar panels installed on roof.' }],
            credits: 0.4,
            remaining: 989.6,
          }),
        arrayBuffer: async () => new ArrayBuffer(0),
        body: null,
      };
    }

    throw new Error(`Unexpected fetch ${method} ${url}`);
  };

  const dataDir = mkdtempSync(path.join(work, 'ai-svc-'));
  let hasAiPlan = true;
  const svc = new M.IronleafAiService({
    apiBase: () => 'https://cloud.example.test/api/v1',
    token: async () => 'jwt-ai',
    deviceId: () => '33333333-3333-4333-8333-333333333333',
    fetch: fakeFetch,
    account: { signedIn: () => true, hasAi: () => hasAiPlan },
    dataDir,
  });

  const progressSteps = [];
  const audioRes = await svc.synthesizeAudioOverview(
    {
      title: 'Weekly Brief',
      turns: [
        { speaker: 'A', text: 'Welcome back.' },
        { speaker: 'B', text: 'Here are the highlights.' },
      ],
      format: 'mp3',
    },
    { pollIntervalMs: 50, onProgress: (p) => progressSteps.push(p) },
  );
  assert.ok(audioRes);
  assert.equal(audioRes.ext, 'mp3');
  assert.equal(audioRes.mime, 'audio/mpeg');
  assert.deepEqual(audioRes.bytes, fakeWav);
  assert.deepEqual(progressSteps, [0, 50, 100]);

  // Transcribe non-WAV MP3 buffer cleanly supplies `seconds` and formats timestamped text
  const mp3Stub = new Uint8Array(32_000).fill(0x41);
  const transcript = await svc.transcribeAudioBuffer(mp3Stub, 'audio/mpeg');
  assert.equal(transcript, '[00:12] Solar panels installed on roof.');

  // Free local-only plan returns null cleanly without calling cloud
  hasAiPlan = false;
  const freeRes = await svc.synthesizeAudioOverview({ title: 'Free', turns: [{ speaker: 'A', text: 'Hi' }] });
  assert.equal(freeRes, null);

  // Verify NotebookService.indexAudioSource transcribes dropped audio files eagerly
  const vaultDir = mkdtempSync(path.join(work, 'nb-audio-'));
  mkdirSync(path.join(vaultDir, 'Research'), { recursive: true });
  writeFileSync(path.join(vaultDir, 'Research', 'Interview.mp3'), Buffer.from('ID3-audio'));
  const vault = await M.Vault.open(vaultDir);
  const index = new M.VaultIndex();
  const handlers = new Map();
  try {
    M.registerNotebook({
      handle: (ch, fn) => handlers.set(ch, fn),
      requireCreate: async () => {},
      vault: () => vault,
      index,
      ai: { currentModelName: () => 'Test', askText: async () => ({ text: 'ok' }), askJson: async () => ({ reply: null }) },
      readFile: async () => ({ state: 'none', text: '' }),
      writeNote: async () => {},
      freeName: async (_f, b, e) => `${b}${e}`,
      skip: () => false,
      today: () => '2026-12-23',
      transcribeAudio: async () => '[00:08] Client confirmed March delivery.',
    });
    const indexed = await handlers.get('notebook:indexAudio')('Research/Interview.mp3');
    assert.equal(indexed.transcribed, true);
    assert.ok(indexed.chunks >= 1);
  } finally {
    vault.close();
  }
});

// ── 4 & 5. Static Wiring, Automations, Layout & Visual Guards ────────────────────────────────────────────────────────

test('Seam 2, 3 & 4: static verification of Notebook audio synthesis, all 6 Rules triggers, RulesSettings summary, abilities dedup, ViewHeader/vscroll, CSS tokens, and Map aspect ratio & toggle', () => {
  // Notebook wiring in app.ts + renderer
  const appTs = read('src/main/app.ts');
  assert.ok(appTs.includes('synthesizeAudioOverview:'), 'registerNotebook wires synthesizeAudioOverview');
  assert.ok(appTs.includes('transcribeAudio:'), 'registerNotebook wires transcribeAudio');
  assert.ok(appTs.includes('new TeamEventsClient('), 'app.ts instantiates TeamEventsClient');
  assert.ok(appTs.includes("send('team-channels:event'"), 'app.ts broadcasts team-channels:event');
  assert.ok(appTs.includes("send('team-presence:changed'"), 'app.ts broadcasts team-presence:changed');

  // All missing Automations triggers & actions wired in app.ts
  assert.ok(appTs.includes('postChannelRecap:'), 'RulesService receives postChannelRecap');
  assert.ok(appTs.includes('undoChannelRecap:'), 'RulesService receives undoChannelRecap');
  assert.ok(appTs.includes('rules.onMeetingEnded('), 'app.ts wires rules.onMeetingEnded');
  assert.ok(appTs.includes('rules.onEmailFiled('), 'app.ts wires rules.onEmailFiled');
  assert.ok(appTs.includes('rules.onScanFiled('), 'app.ts wires rules.onScanFiled');

  // Notebook state & view: synthesis progress + plain fallback notice + audio drop indexing
  const nbState = read('src/renderer/src/state/notebook.ts');
  assert.ok(nbState.includes('Generating two-host audio briefing…'), 'clear cloud synthesis progress copy');
  assert.ok(nbState.includes('synthesize: shouldSynthesize'), 'passes { synthesize } flag');
  assert.ok(nbState.includes('local computer speech'), 'plain local computer speech notice');
  const nbView = read('src/renderer/src/views/NotebookView.tsx');
  assert.ok(nbView.includes('handleDropFiles') && nbView.includes('indexDroppedAudioSource'), 'dropping audio auto-transcribes & indexes');

  // RulesSettings summary card + 1-click Open Automations (no legacy duplicate 2-trigger form)
  const rulesSettings = read('src/renderer/src/components/RulesSettings.tsx');
  assert.ok(rulesSettings.includes('Open Automations') && rulesSettings.includes('A.openRules()'), '1-click Open Automations button');
  assert.ok(!rulesSettings.includes('Add a rule…'), 'legacy duplicate rules editor removed');

  // Abilities deduplication: exactly one canonical `rules-automations` entry, no duplicate `rules` ability
  const ruleAbilities = M.ABILITIES.filter((a) => a.id === 'rules' || a.id === 'rules-automations');
  assert.deepEqual(ruleAbilities.map((a) => a.id), ['rules-automations']);
  assert.ok(M.NON_FEATURE_COMMANDS.includes('rules'), 'legacy palette alias marked non-feature');
  const abilitiesJson = JSON.parse(read('docs/abilities.json'));
  const jsonRuleAbilities = abilitiesJson.abilities.filter((a) => a.id === 'rules' || a.id === 'rules-automations');
  assert.deepEqual(jsonRuleAbilities.map((a) => a.id), ['rules-automations']);

  // Layout headers & .vscroll containers on RulesPage, StickiesBoard, BinderView + Workspace tab prop
  const wsx = read('src/renderer/src/views/Workspace.tsx');
  assert.ok(wsx.includes('<BinderView key={tab.id} tab={tab} />'), 'Workspace passes tab to BinderView');
  assert.ok(wsx.includes('<StickiesBoard key={tab.id} tab={tab} />'), 'Workspace passes tab to StickiesBoard');
  assert.ok(wsx.includes('<RulesPage key={tab.id} tab={tab} />'), 'Workspace passes tab to RulesPage');

  for (const rel of [
    'src/renderer/src/views/RulesPage.tsx',
    'src/renderer/src/views/StickiesBoard.tsx',
    'src/renderer/src/views/BinderView.tsx',
  ]) {
    const src = read(rel);
    assert.ok(src.includes('<ViewHeader'), `${rel} renders <ViewHeader>`);
    assert.ok(src.includes('className="vscroll"'), `${rel} uses .vscroll scroll container`);
  }

  // CSS token fix: zero undefined var(--radius-xs) and zero 999px pill radius in phase5-ergonomics.css
  const ergoCss = read('src/renderer/src/styles/phase5-ergonomics.css');
  assert.equal(ergoCss.includes('--radius-xs'), false, 'undefined --radius-xs removed');
  assert.equal(/999px/.test(ergoCss), false, 'no 999px pill radius');

  // Map.tsx: valid aspect ratio + exclusive Map canvas | Places list toggle
  const mapSrc = read('src/renderer/src/views/saved/Map.tsx');
  assert.equal(mapSrc.includes('preserveAspectRatio="none"'), false, 'preserveAspectRatio="none" removed');
  assert.ok(mapSrc.includes('preserveAspectRatio="xMidYMid meet"'), 'uses xMidYMid meet');
  assert.ok(mapSrc.includes("{mode === 'list' && ("), 'Places list renders only in list mode, not stacked under Map canvas');
});
