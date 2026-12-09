// node --test tests/desktop-notify-bus-31.test.mjs — the notification service asked on a real stand-in session bus
// (3.1 QA, 10 Dec 2026). Linux only, with dbus-daemon and gdbus or dbus-send; skipped elsewhere. A service listed on
// the bus that never comes up held Electron's main process 25 s per show; the question here is answered "no" within
// its short wait, in another process, while this one keeps running.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const has = (tool) => spawnSync('sh', ['-c', `command -v ${tool}`]).status === 0;
const skip = process.platform !== 'linux' || !has('dbus-daemon') || !(has('gdbus') || has('dbus-send')) ? 'needs Linux with dbus-daemon and gdbus or dbus-send' : false;
const work = mkdtempSync(path.join(tmpdir(), 'nv-notify-bus-'));
const daemons = [];
let D;
before(async () => {
  if (skip) return;
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/main/desktop-notify.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'd.mjs'), format: 'esm' }, logLevel: 'silent' });
  D = await import(pathToFileURL(path.join(work, 'd.mjs')).href);
});
after(() => {
  for (const d of daemons) {
    d.kill();
    d.stdout.destroy(); // a service the bus started may still hold the daemon's output open
    d.unref();
  }
  rmSync(work, { recursive: true, force: true });
});

/** A private session bus whose only listed service is `exec` (none when null); resolves its address. */
function bus(name, exec) {
  const dir = path.join(work, name);
  const services = path.join(dir, 'services');
  mkdirSync(services, { recursive: true });
  if (exec) writeFileSync(path.join(services, 'org.freedesktop.Notifications.service'), `[D-BUS Service]\nName=org.freedesktop.Notifications\nExec=${exec}\n`);
  const conf = path.join(dir, 'bus.conf');
  writeFileSync(
    conf,
    `<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig><type>session</type><listen>unix:dir=${dir}</listen><auth>EXTERNAL</auth><servicedir>${services}</servicedir>
<policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy></busconfig>`,
  );
  const d = spawn('dbus-daemon', ['--config-file', conf, '--nofork', '--print-address=1'], { stdio: ['ignore', 'pipe', 'ignore'] });
  daemons.push(d);
  return new Promise((resolve, reject) => {
    let out = '';
    d.stdout.on('data', (b) => {
      out += b;
      if (out.includes('\n')) resolve(out.trim());
    });
    d.on('exit', () => reject(new Error('dbus-daemon did not start')));
  });
}

/** How long the slowest gap between this process's own ticks was while `job` ran (a held main thread shows here). */
async function longestGap(job) {
  let last = Date.now();
  let worst = 0;
  const tick = setInterval(() => {
    worst = Math.max(worst, Date.now() - last);
    last = Date.now();
  }, 20);
  try {
    return { result: await job(), worst };
  } finally {
    clearInterval(tick);
  }
}

test('a service listed but never coming up: "no" within the short wait, this process never held', { skip, timeout: 20_000 }, async () => {
  const address = await bus('hang', '/bin/sleep 60');
  const t = Date.now();
  const { result, worst } = await longestGap(() => D.askNotificationService(1500, { ...process.env, DBUS_SESSION_BUS_ADDRESS: address }));
  assert.equal(result, false);
  assert.ok(Date.now() - t < 6000, `answered in ${Date.now() - t} ms, not the bus's 25 s`);
  assert.ok(worst < 1000, `the event loop kept running (longest gap ${worst} ms)`);
});

test('no service at all: "no" at once', { skip, timeout: 20_000 }, async () => {
  const address = await bus('none', null);
  const t = Date.now();
  assert.equal(await D.askNotificationService(1500, { ...process.env, DBUS_SESSION_BUS_ADDRESS: address }), false);
  assert.ok(Date.now() - t < 3000);
});

test('no session bus: "no", not a wait', { skip, timeout: 20_000 }, async () => {
  const env = { ...process.env, DBUS_SESSION_BUS_ADDRESS: `unix:path=${path.join(work, 'no-such-bus')}` };
  assert.equal(await D.askNotificationService(1500, env), false);
});
