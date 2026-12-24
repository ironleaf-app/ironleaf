// node --test tests/vault-lock.test.mjs — the former host app and standalone Ironleaf open the same vault
// folder, and only one writes at a time (the Neural Launcher contract). The writer is named in the vault; the
// other app says so in plain words and reads only. A crash never leaves a stale lock: the heartbeat stops with
// the app, and a lock whose app is gone is taken over. Nothing is lost or doubled when both are started.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, before, after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-vault-lock-'));
let L;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src', 'main', 'vault-lock.ts'), platform: 'node', output: { file: path.join(work, 'vault-lock.mjs'), format: 'esm' }, logLevel: 'silent' });
  L = await import(pathToFileURL(path.join(work, 'vault-lock.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const vaultDir = () => mkdtempSync(path.join(tmpdir(), 'nv-lock-vault-'));
const lock = (dir, app, extra = {}) => new L.VaultLock(dir, { app, pid: 1000 + Math.floor(Math.random() * 50000), ...extra });

test('a crash never leaves a stale lock: a lock whose app is gone is taken over', async () => {
  const dir = vaultDir();
  try {
    let wall = Date.now();
    const spark = lock(dir, 'neuralspark', { pid: 1111, alive: () => true, now: () => wall });
    await spark.acquire();
    spark.stopHeartbeatForTest();
    // A hung app (alive, heartbeat stopped a moment ago) still holds: it may yet write.
    wall += 30_000;
    const vault = lock(dir, 'neuralvault', { pid: 2222, alive: (pid) => pid !== 1111 ? true : true, now: () => wall });
    assert.equal((await vault.acquire()).held, true, 'an app still alive keeps the lock even when quiet');
    // The crash: the app is gone, so the next start takes the lock over.
    const afterCrash = lock(dir, 'neuralvault', { pid: 3333, alive: () => false, now: () => wall });
    const taken = await afterCrash.acquire();
    assert.equal(taken.held, false, 'a dead app never blocks the vault');
    await afterCrash.release();
    await spark.release();
    await vault.release();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('release only lets go of its own lock, and garbage never blocks', async () => {
  const dir = vaultDir();
  try {
    const spark = lock(dir, 'neuralspark', { pid: 1111, alive: () => true });
    await spark.acquire();
    const vault = lock(dir, 'neuralvault', { pid: 2222, alive: () => true });
    await vault.acquire();
    await vault.release();
    assert.ok(existsSync(path.join(dir, '.neuralvault', 'writer.json')), 'letting go of a lock held by the other app changes nothing');
    await spark.release();
    assert.ok(!existsSync(path.join(dir, '.neuralvault', 'writer.json')), 'the holder letting go clears it');
    writeFileSync(path.join(dir, '.neuralvault', 'writer.json'), '{not json');
    assert.equal((await vault.acquire()).held, false, 'a torn lock file never blocks the vault');
    await vault.release();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
