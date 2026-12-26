// node --test tests/vault-lock.test.mjs — the former host app and standalone Ironleaf open the same vault
// folder, and only one writes at a time (the Neural Launcher contract). The writer is named in the vault; the
// other app says so in plain words and reads only. A crash never leaves a stale lock: the heartbeat stops with
// the app, and a lock whose app is gone is taken over. Nothing is lost or doubled when both are started. One that
// only looks left over is watched for a few beats before anybody is told their notes are open elsewhere.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, promises, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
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

// ── A lock that only looks left over ─────────────────────────────────────────────────────────────────────────────
const FILE = (dir) => path.join(dir, '.neuralvault', 'writer.json');
const left = (dir, ago, pid = 1111) => {
  const at = new Date(Date.now() - ago).toISOString();
  mkdirSync(path.dirname(FILE(dir)), { recursive: true });
  writeFileSync(FILE(dir), JSON.stringify({ app: 'neuralvault', pid, token: 'theirs', host: hostname(), startedAt: at, heartbeat: at }));
};
/** Looks every three seconds, on a clock that only moves when told to. */
const watcher = (dir, alive) => {
  const said = [];
  const o = { wall: Date.now() };
  const mine = lock(dir, 'neuralvault', { pid: 2222, alive: () => alive, now: () => o.wall, changed: () => said.push(mine.state.held) });
  const look = async (ms = 3000) => {
    o.wall += ms;
    return mine.acquire();
  };
  return { mine, look, said };
};

test('starting again just after quitting says nothing about another window, and soon writes', async () => {
  const dir = vaultDir();
  left(dir, 2000);
  const { mine, look, said } = watcher(dir, false);
  assert.deepEqual([(await look(0)).unsure, (await look()).unsure, (await look()).unsure], [true, true, true], 'watched, and not yet called anybody’s');
  assert.equal((await look()).held, false, 'its beat never moved, so it is taken');
  assert.deepEqual(said, [], 'nobody was told anything');
  await mine.release();
  rmSync(dir, { recursive: true, force: true });
});

test('a process number another program has now never keeps the notes', async () => {
  const dir = vaultDir();
  left(dir, 8 * 3600_000);
  const { mine, look, said } = watcher(dir, true);
  for (let i = 0; i < 3; i++) assert.equal((await look()).unsure, true);
  assert.equal((await look()).held, false);
  assert.deepEqual(said, []);
  await mine.release();
  rmSync(dir, { recursive: true, force: true });
});

test('one that beats keeps them, even where its process can’t be seen, and the notice goes when it lets go', async () => {
  const dir = vaultDir();
  left(dir, 1000);
  const { mine, look, said } = watcher(dir, false);
  assert.equal((await look(0)).unsure, true);
  for (let i = 1; i <= 6; i++) {
    left(dir, -3000 * i);
    const s = await look();
    assert.ok(s.held && !s.unsure, 'somebody is there');
  }
  rmSync(FILE(dir));
  assert.equal((await look()).held, false);
  assert.deepEqual(said, [true, false]);
  await mine.release();
  rmSync(dir, { recursive: true, force: true });
});

test('a PC that slept starts the count again', async () => {
  const dir = vaultDir();
  left(dir, 60_000);
  const { mine, look } = watcher(dir, true);
  await look(0);
  await look();
  await look();
  assert.equal((await look(8 * 3600_000)).held, true, 'the other one has not had time to beat yet');
  assert.equal((await look()).held, true);
  await mine.release();
  rmSync(dir, { recursive: true, force: true });
});

test('quitting lets go at once, and a beat on its way doesn’t bring it back', async () => {
  const dir = vaultDir();
  const mine = lock(dir, 'neuralvault', { heartbeatMs: 5 });
  await mine.acquire();
  await new Promise((r) => setTimeout(r, 40));
  mine.releaseNow();
  assert.ok(!existsSync(FILE(dir)));
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(!existsSync(FILE(dir)));
  assert.match(readFileSync(path.join(root, 'src/main/app.ts'), 'utf8'), /vaultLock\?\.releaseNow\(\)/, 'and Ironleaf does when it quits');
  left(dir, 0);
  mine.releaseNow();
  assert.ok(existsSync(FILE(dir)), 'somebody else’s is left alone');
  rmSync(dir, { recursive: true, force: true });
});

test('a beat already on its way to a slow disk doesn’t bring it back either', async () => {
  // GitHub's check caught this one by chance (26 Dec 2026): the beat was being put in place as the app let go.
  const real = promises.rename;
  try {
    for (const how of ['releaseNow', 'release']) {
      const dir = vaultDir();
      const mine = lock(dir, 'neuralvault', { heartbeatMs: 5 });
      await mine.acquire();
      let onItsWay = false;
      promises.rename = async (from, to) => ((onItsWay = true), await new Promise((r) => setTimeout(r, 40)), real(from, to));
      for (let i = 0; i < 200 && !onItsWay; i++) await new Promise((r) => setTimeout(r, 2));
      assert.ok(onItsWay);
      await mine[how]();
      await new Promise((r) => setTimeout(r, 80));
      assert.deepEqual(readdirSync(path.dirname(FILE(dir))), [], `after ${how}`);
      // The same while the notes are only being taken.
      const quick = lock(dir, 'neuralvault', { token: 'quick' });
      const taking = quick.acquire();
      await new Promise((r) => setTimeout(r, 20));
      await quick[how]();
      await taking;
      await new Promise((r) => setTimeout(r, 60));
      assert.deepEqual(readdirSync(path.dirname(FILE(dir))), [], `after ${how}, still being taken`);
      promises.rename = real;
      rmSync(dir, { recursive: true, force: true });
    }
  } finally {
    promises.rename = real;
  }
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
