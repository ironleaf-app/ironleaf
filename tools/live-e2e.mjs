import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { build } from 'rolldown';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export async function loadRelay(cloudDir) {
  if (!cloudDir) throw new Error('Pass the Ironleaf Cloud server folder as an argument (or set IRONLEAF_LIVE_CLOUD_DIR).');
  const resolved = path.resolve(cloudDir);
  const candidates = [
    path.join(resolved, 'src', 'sync', 'relay.mjs'),
    path.join(resolved, 'dist', 'src', 'sync', 'relay.mjs'),
  ];
  const file = candidates.find((candidate) => existsSync(candidate));
  if (!file) throw new Error(`Could not find src/sync/relay.mjs in server folder: ${resolved}`);
  return import(pathToFileURL(file).href);
}

export async function appCore() {
  const cache = path.join(root, '.smoke');
  await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(path.join(cache, 'live-'));
  const entry = path.join(dir, 'entry.ts');
  const sources = [
    'main/sync/biz-live-session', 'main/sync/biz-live-base', 'main/sync/biz-live-crypto',
    'main/sync/biz-live-document', 'main/sync/biz-live-activity', 'main/sync/biz-live-scope',
    'main/sync/biz-live-service', 'main/sync/crypto', 'main/sync/team-keys',
    'main/sync/engine', 'main/sync/local', 'main/sync/memory-api',
    'shared/biz-live-merge', 'shared/biz-live-edits', 'shared/biz-live-wire', 'shared/comments',
  ];
  await writeFile(entry, sources.map((name) => `export * from '../../src/${name}.ts';`).join('\n'));
  try {
    const output = path.join(dir, 'core.mjs');
    await build({ input: entry, platform: 'node', output: { file: output, format: 'esm' }, external: ['yjs'], logLevel: 'silent' });
    const core = await import(pathToFileURL(output).href);
    return { core, dir, close: () => rm(dir, { recursive: true, force: true }) };
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

export async function waitFor(condition, words = 'The relay did not converge') {
  const end = Date.now() + 4000;
  while (!condition()) {
    assert.ok(Date.now() < end, words);
    await delay(4);
  }
}

export async function localRelay(cloudDir, options = {}) {
  const { liveProtocols, liveRelay, maxFrame, protocol } = await loadRelay(cloudDir);
  const require = createRequire(path.join(path.resolve(cloudDir), 'package.json'));
  const fastify = require('fastify');
  const websocket = require('@fastify/websocket');
  const app = fastify();
  const vault = randomUUID();
  const leases = new Map();
  const relay = liveRelay({
    ...options,
    authenticate: async (req) => {
      const token = req.headers.authorization?.slice(7);
      if (!leases.has(token)) throw Object.assign(new Error('Sign in to continue.'), { statusCode: 401 });
      req.auth = token;
    },
    authorise: async (request, token) => {
      const member = leases.get(token);
      if (!member?.active || !member.entitled || member.device !== request.device || vault !== request.vault || member.epoch !== request.epoch || !member.seat) return null;
      return { account: member.account, team: member.team, expires: Date.now() + 60_000, write: member.role !== 'viewer' };
    },
  });
  await app.register(websocket, { options: { handleProtocols: liveProtocols, maxPayload: maxFrame, perMessageDeflate: false } });
  await app.register(relay.register, { prefix: '/api/v1/sync' });
  await app.ready();
  const enrol = (role = 'member', extra = {}) => {
    const token = randomBytes(24).toString('base64url');
    const member = { token, account: randomUUID(), team: 'shared-space', device: randomUUID(), role, active: true, entitled: true, seat: true, epoch: 1, ...extra };
    leases.set(token, member);
    return member;
  };
  async function connect(member, room, onMessage, filters = {}) {
    const query = new URLSearchParams({ epoch: String(member.epoch), device: member.device, room });
    const offered = protocol + ', bearer.' + Buffer.from(member.token).toString('base64url');
    return app.injectWS(`/api/v1/sync/${vault}/live?${query}`, { headers: { 'sec-websocket-protocol': offered } }, {
      onInit(socket) {
        socket.on('error', () => {});
        socket.on('message', (frame) => {
          const text = frame.toString();
          if (!filters.incoming || filters.incoming(text)) onMessage(text);
        });
      },
    });
  }
  return {
    vault, maxFrame, enrol, connect, relay,
    close: async () => {
      for (const socket of app.websocketServer.clients) socket.terminate();
      await app.close();
    },
  };
}

export function appClient(core, keys, text, overrides = {}) {
  const state = { rendered: text, updates: 0 };
  const session = new core.LiveSession({
    keys, epoch: 1, path: 'Workshop.md', base: text, text, name: 'Workshop editor', comments: core.EMPTY_COMMENTS,
    writable: () => true, ...overrides,
    changed() {
      state.rendered = session.text;
      state.updates++;
    },
  });
  return { session, state };
}

export async function attach(relay, member, client, filters) {
  const { session } = client;
  let socket;
  const queued = [];
  session.connect((frame) => {
    if (socket?.readyState === 1) socket.send(frame);
    else queued.push(frame);
  });
  socket = await relay.connect(member, session.room, (frame) => session.receive(frame), filters);
  for (const frame of queued) socket.send(frame);
  socket.on('close', () => session.disconnect());
  return socket;
}

export async function runLiveE2E(cloudDir) {
  const { core, close } = await appCore();
  try {
    const relay = await localRelay(cloudDir);
    try {
      const text = '# Workshop\n\nOne starting line.\n';
      const keys = new core.VaultKeys(randomBytes(32), relay.vault);
      const first = appClient(core, keys, text);
      const second = appClient(core, keys, text);
      await attach(relay, relay.enrol(), first);
      await attach(relay, relay.enrol(), second);
      await waitFor(() => first.session.cursors.length === 1 && second.session.cursors.length === 1);
      first.session.edit(text, text + 'Measure twice.\n');
      second.session.edit(text, 'Bring a pencil.\n' + text);
      await waitFor(() => first.state.rendered === second.state.rendered && first.state.rendered.includes('Measure twice.') && second.state.rendered.includes('Bring a pencil.'));
      assert.equal(first.state.rendered.match(/One starting line\./g).length, 1);
      const current = first.state.rendered;
      const at = current.indexOf('One starting');
      const thread = { id: 'thread-one', anchor: core.anchorFor(current, at, at + 3), resolved: false, messages: [{ id: 'message-one', author: 'Workshop editor', text: 'Keep the first line', at: new Date().toISOString() }] };
      first.session.editComments(core.EMPTY_COMMENTS, { version: 1, threads: [thread] });
      await waitFor(() => second.session.comments.threads[0]?.messages[0]?.text === 'Keep the first line');
      const received = second.session.comments;
      second.session.editComments(received, { version: 1, threads: [{ ...thread, messages: [...thread.messages, { id: 'message-two', author: 'Workshop editor', text: 'Kept it', at: new Date().toISOString() }] }] });
      await waitFor(() => first.session.comments.threads[0]?.messages.length === 2);
      return 'Two app cores converged through the local relay and exchanged a comment and a reply.';
    } finally {
      await relay.close();
    }
  } finally {
    await close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = process.argv[2] ?? process.env.IRONLEAF_LIVE_CLOUD_DIR;
  if (!dir) {
    console.error('usage: node tools/live-e2e.mjs <server-dir>');
    process.exit(2);
  }
  console.log(await runLiveE2E(dir));
}
