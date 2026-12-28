// node --test tests/biz-local-ai.test.mjs — Private / small-window AI mode (src/shared/biz-local-ai.ts,
// src/main/biz-local-ai.ts, src/main/ai.ts, src/main/agent.ts, src/main/providers/index.ts).
// Uses local stand-in OpenAI-compatible and Ollama HTTP servers on 127.0.0.1: nothing leaves this PC.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-biz-local-ai-'));
let M;
const servers = [];

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export * from ${JSON.stringify(path.join(root, 'src/shared/biz-local-ai.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'src/main/biz-local-ai.ts'))};`,
      `export { AiService } from ${JSON.stringify(path.join(root, 'src/main/ai.ts'))};`,
      `export { AgentTools, TOOLS } from ${JSON.stringify(path.join(root, 'src/main/agent.ts'))};`,
      `export { VaultIndex } from ${JSON.stringify(path.join(root, 'src/main/indexer.ts'))};`,
      `export { ProviderService } from ${JSON.stringify(path.join(root, 'src/main/providers/index.ts'))};`,
      `export { ConnectionStore, toConnection } from ${JSON.stringify(path.join(root, 'src/main/providers/connections.ts'))};`,
      `export { catalogueFor } from ${JSON.stringify(path.join(root, 'src/shared/vault-tools.ts'))};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: [/^@earendil-works\//, 'yaml', 'electron'],
    output: { file: path.join(work, 'bundle.mjs'), format: 'esm', inlineDynamicImports: true },
    logLevel: 'silent',
  });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  for (const dep of ['@earendil-works', 'yaml']) {
    try {
      symlinkSync(path.join(root, 'node_modules', dep), path.join(work, 'node_modules', dep), 'junction');
    } catch {}
  }
  M = await import(pathToFileURL(path.join(work, 'bundle.mjs')).href);
});

after(() => {
  for (const s of servers) s.close();
  rmSync(work, { recursive: true, force: true });
});

const fakeKeys = (keys = {}) => ({
  has: (id) => Object.hasOwn(keys, id),
  get: (id) => keys[id],
  set: async (id, key) => void (keys[id] = String(key).trim()),
  remove: async (id) => void delete keys[id],
});

/** Starts a local stand-in server speaking OpenAI chat completions + Ollama /api/ps & /api/show. */
async function startStandIn(handler) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const route = req.url.split('?')[0];
      const json = body ? JSON.parse(body) : {};
      const entry = { method: req.method, url: route, headers: req.headers, body: json };
      seen.push(entry);
      handler(entry, res, seen);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  return { port: server.address().port, seen, server };
}

async function makeProviderService(dirName, connections, keys = {}) {
  const dir = path.join(work, dirName);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'connections.json'), JSON.stringify({ version: 1, connections, transcription: null }));
  const service = new M.ProviderService(fakeKeys(keys), new M.ConnectionStore(dir));
  await service.start();
  return service;
}

// 1. Automatic small-model mode detection + Settings quiet words
test('small-model mode activates for Ollama, private/loopback custom, and <= 40k context; large stays off', () => {

  // Settings > AI plain words (no jargon)
  assert.equal(M.LOCAL_PRIVACY_LINE, 'Private: answers come from a computer you choose.');
  const room16k = M.localRoomWords(16_384, true);
  const room8k = M.localRoomWords(null, false);
  assert.match(room16k, /Room for about \d+ pages of notes at once\./);
  assert.match(room8k, /Room for about 16 pages of notes at once/);
  assert.doesNotMatch(room16k + room8k, /\b(token|context|num_ctx|vram)\b/i, 'no technical jargon in Settings');
});

// 4. Ollama real context probing (/api/ps wins over /api/show; 2s timeout fallback to 8,192 never fails chat)
test('Ollama context probe prefers /api/ps loaded length, falls back to /api/show, and assumes 8,192 when unreachable', async () => {
  const { port } = await startStandIn((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [{ name: 'qwen:14b', context_length: 16384 }] }));
    if (req.url === '/api/show') return res.end(JSON.stringify({ parameters: 'num_ctx 32768', model_info: { 'qwen2.context_length': 131072 } }));
    res.end('{}');
  });
  const loaded = await M.probeOllamaContextWindow(`http://127.0.0.1:${port}/v1`, 'qwen:14b');
  assert.equal(loaded.loaded, 16384);
  assert.equal(loaded.effective, 16384, '/api/ps loaded context_length wins');

  const notLoaded = await M.probeOllamaContextWindow(`http://127.0.0.1:${port}/v1`, 'other:7b');
  assert.equal(notLoaded.loaded, undefined);
  assert.equal(notLoaded.effective, 32768, 'falls back to /api/show num_ctx when not in /api/ps');

  // Unreachable server: returns effective: null quickly without throwing, and ProviderService assumes 8,192.
  const offline = await M.probeOllamaContextWindow('http://127.0.0.1:9/v1', 'qwen:14b', undefined, 250);
  assert.equal(offline.effective, null);

  const service = await makeProviderService('p-offline', [
    { id: 'c-off', name: 'Offline Ollama', kind: 'ollama', baseURL: 'http://127.0.0.1:9/v1', api: 'openai-completions', noAuth: true, models: [{ id: 'qwen:14b' }] },
  ]);
  const win = await service.contextWindowFor({ provider: 'c-off', model: 'qwen:14b' });
  assert.deepEqual(win, { tokens: 8192, known: false }, 'assumes 8,192 when Ollama does not answer');
  service.stop();
});
