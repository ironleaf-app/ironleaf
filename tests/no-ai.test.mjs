// The one switch for all of the AI (Settings › AI, "Use AI"): off, nothing is sent to one whatever asks, other AI apps
// are let in no further, and no list on screen offers it. On again, everything is as it was.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'no-ai-'));
let M;
before(async () => {
  const entry = path.join(work, 'entry.ts');
  const from = (f) => JSON.stringify(path.join(root, f));
  writeFileSync(entry, `export { ProviderService } from ${from('src/main/providers/index.ts')};\nexport { ConnectionStore } from ${from('src/main/providers/connections.ts')};\nexport { localMcpUnderPolicy } from ${from('src/main/policy.ts')};\nexport { AI_OFF, setAiOff } from ${from('src/main/no-ai.ts')};\nexport { ironleafAi } from ${from('src/main/ironleaf-ai/index.ts')};\nexport { ABILITIES, abilitiesHere, searchAbilities } from ${from('src/shared/abilities.ts')};\nexport { mergePrefs, DEFAULT_PREFS } from ${from('src/shared/prefs.ts')};\nexport { PREF_HOME } from ${from('src/shared/vault-settings.ts')};\n`);
  await build({ input: entry, platform: 'node', external: ['electron'], output: { file: path.join(work, 'm.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('switched off, no connection is listed, asked or listened to, and nothing leaves the PC', async () => {
  let asked = 0;
  const server = http.createServer((_req, res) => (asked++, res.writeHead(500), res.end())).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  const baseURL = `http://127.0.0.1:${server.address().port}/v1`;
  writeFileSync(path.join(work, 'connections.json'), JSON.stringify({ version: 1, connections: [{ id: 'mine', name: 'Mine', kind: 'custom', api: 'openai-completions', baseURL, noAuth: true, models: [{ id: 'm1' }] }], transcription: { connection: 'mine', model: 'whisper-1' } }));
  const keys = { has: () => true, get: () => 'made-up-key', set: async () => undefined, remove: async () => undefined };
  const s = new M.ProviderService(keys, new M.ConnectionStore(work));
  await s.start();
  let told = 0;
  s.onChange(() => told++);
  const choice = { provider: 'mine', model: 'm1' };
  try {
    assert.deepEqual(s.effectiveChoice(choice), choice);
    assert.equal(s.transcribeStatus().ready, true);
    M.setAiOff(true);
    assert.equal(told, 1, 'every page is told at once');
    assert.equal(s.effectiveChoice(choice), null);
    assert.equal(s.effectiveChoice(null), null);
    assert.equal(s.problem(choice).words, M.AI_OFF);
    assert.deepEqual(s.view().connections, []);
    assert.equal(s.transcribeStatus().ready, false);
    const answer = await s.stream(choice, 'You are kind.', [{ role: 'user', text: 'My private words' }], { signal: AbortSignal.timeout(5000) });
    assert.equal(answer.error, M.AI_OFF);
    assert.ok((await s.transcribe(new Uint8Array(4000), 'audio/webm')).error);
    assert.equal((await s.test('mine', 'm1')).ok, false);
    await assert.rejects(s.listRemote('mine'));
    assert.equal(M.ironleafAi(), null);
    assert.equal(asked, 0, 'nothing was sent');
    // Nothing was forgotten.
    M.setAiOff(false);
    assert.deepEqual(s.effectiveChoice(choice), choice);
    assert.equal(s.transcribeStatus().ready, true);
  } finally {
    M.setAiOff(false);
    s.stop();
    server.close();
  }
});

test('switched off, other AI apps on this PC may not connect, whatever was allowed', () => {
  const allowed = { on: true, level: 'edit', http: true };
  assert.deepEqual(M.localMcpUnderPolicy(allowed, {}), allowed);
  M.setAiOff(true);
  try {
    assert.equal(M.localMcpUnderPolicy(allowed, {}).on, false);
  } finally {
    M.setAiOff(false);
  }
});

test('it is on until someone says otherwise, and is said for the PC', () => {
  assert.equal(M.DEFAULT_PREFS.useAi, true);
  assert.equal(M.PREF_HOME.useAi, 'pc');
  assert.equal(M.mergePrefs(M.DEFAULT_PREFS, { useAi: false }).useAi, false);
});

test('the Index and the commands leave out what the AI does', () => {
  const here = M.abilitiesHere(false);
  const words = here.filter((a) => /\bAI\b|assistant|chat with|\bagents?\b/i.test(`${a.title} ${a.words}`)).map((a) => a.id);
  assert.deepEqual(words, []);
  assert.ok(here.length > M.ABILITIES.length - 15, 'and nothing else goes with it');
  assert.ok(!M.searchAbilities('ask the assistant', false).length);
  // Each part keeps its own commands.
  const parts = path.join(root, 'src/renderer/src/parts');
  const files = [path.join(root, 'src/renderer/src/state/commands.ts'), ...readdirSync(parts).map((d) => path.join(parts, d, 'commands.ts')).filter((f) => existsSync(f))];
  const commands = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => /^ {2}\{ id: '/.test(l)));
  const said = commands.filter((l) => /name: '[^']*(?:\bAI\b|assistant)/.test(l) && !/ ai: true,/.test(l));
  assert.deepEqual(said, [], 'a command that names the AI is marked as its');
  // Whatever an Index entry left out here runs is marked too, so the line doesn't offer it either.
  const kept = new Set(here.map((a) => a.id));
  const gone = M.ABILITIES.filter((a) => !kept.has(a.id) && a.target.kind === 'command' && !['privacy-levels', 'stands-on'].includes(a.id)).map((a) => a.target.command);
  for (const id of gone) assert.match(commands.find((l) => l.includes(`{ id: '${id}',`)) ?? '', / ai: true,/, id);
});
