// node --test tests/desktop-notify-31.test.mjs — system notifications never hold the app (3.1 QA, 10 Dec 2026).
// On Linux with a notification service only listed on the bus (never coming up), each Electron notification held the
// main process for 25 s or more, and a few in a row left the app not responding. The service is now asked once, off
// the main thread, and the answer kept; a slow show turns them off for a while; the bell keeps what was not shown.
// (tests/desktop-notify-bus-31.test.mjs asks a real stand-in bus.)
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-desktop-notify-'));
const read = (f) => readFileSync(path.join(root, f), 'utf8');
let D;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/main/desktop-notify.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'd.mjs'), format: 'esm' }, logLevel: 'silent' });
  D = await import(pathToFileURL(path.join(work, 'd.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

/** A stand-in for Electron's Notification that counts what was shown and can take a while to show. */
function fakeNotification(showMs = 0, clock) {
  const shown = [];
  class N {
    static isSupported() {
      return true;
    }
    constructor(o) {
      this.o = o;
    }
    on() {}
    show() {
      clock.t += showMs;
      shown.push(this.o.title);
    }
  }
  return { N, shown };
}

test('Linux: the service is asked once, however many notifications wait on it, and a yes is kept', async () => {
  let asks = 0;
  const clock = { t: 0 };
  const check = D.notifyCheck({ platform: 'linux', supported: () => true, ask: async () => (asks++, true), now: () => clock.t });
  const { N, shown } = fakeNotification(0, clock);
  const r = await Promise.all([1, 2, 3].map((i) => D.showWith(check, N, { title: `r${i}`, body: '' }, () => clock.t)));
  assert.deepEqual(r, [true, true, true]);
  assert.deepEqual(shown, ['r1', 'r2', 'r3']);
  assert.equal(asks, 1);
});

test('Linux: nothing answering (or no tool to ask with) shows none, and asks again only after a while', async () => {
  for (const answer of [false, null]) {
    let asks = 0;
    const clock = { t: 0 };
    const logs = [];
    const check = D.notifyCheck({ platform: 'linux', supported: () => true, ask: async () => (asks++, answer), now: () => clock.t, log: (m) => logs.push(m) });
    const { N, shown } = fakeNotification(0, clock);
    assert.equal(await D.showWith(check, N, { title: 'a', body: '' }), false);
    assert.equal(await D.showWith(check, N, { title: 'b', body: '' }), false);
    assert.equal(asks, 1, 'a no is kept');
    assert.deepEqual(shown, []);
    assert.equal(logs.length, 1);
    clock.t += D.ASK_AGAIN_MS;
    assert.equal(await check.works(), false);
    assert.equal(asks, 2, 'asked again after a while (a desktop may have come up)');
  }
});

test('Linux: a question that fails is a no, not a crash', async () => {
  const check = D.notifyCheck({ platform: 'linux', supported: () => true, ask: () => Promise.reject(new Error('bus gone')) });
  assert.equal(await check.works(), false);
});

test('Linux: a show that held the app turns notifications off for a while', async () => {
  const clock = { t: 0 };
  const check = D.notifyCheck({ platform: 'linux', supported: () => true, ask: async () => true, now: () => clock.t });
  const slow = fakeNotification(25_000, clock);
  assert.equal(await D.showWith(check, slow.N, { title: 'first', body: '' }, () => clock.t), true);
  assert.equal(await D.showWith(check, slow.N, { title: 'second', body: '' }, () => clock.t), false, 'the next waits in the bell instead');
  assert.deepEqual(slow.shown, ['first']);
});

test('Windows and macOS: no bus question, Electron says', async () => {
  let asks = 0;
  for (const platform of ['win32', 'darwin']) {
    const yes = D.notifyCheck({ platform, supported: () => true, ask: async () => (asks++, false) });
    assert.equal(await yes.works(), true);
    const no = D.notifyCheck({ platform, supported: () => false, ask: async () => (asks++, true) });
    assert.equal(await no.works(), false);
  }
  assert.equal(asks, 0);
});

test('every system notification in the app goes through the check, and what was not shown stays in the bell', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (/\.(ts|tsx)$/.test(e.name) && rel !== path.join('src', 'main', 'desktop-notify.ts') && /new Notification\(|Notification\.isSupported\(\)/.test(read(rel))) offenders.push(rel);
    }
  };
  walk('src');
  assert.deepEqual(offenders, [], 'shown only by src/main/desktop-notify.ts');
  const app = read('src/main/app.ts');
  assert.ok((app.match(/showDesktopNotification\(Notification, /g) ?? []).length >= 2, 'reminders and appointments');
  assert.match(app, /if \(!shown\) reminders\.keep\(\{ kind: 'appointment'/);
  assert.match(read('src/main/tray.ts'), /showDesktopNotification\(Notification, /);
  // The question runs in its own process with a short wait; only a missing tool moves on to the next one.
  const src = read('src/main/desktop-notify.ts');
  assert.match(src, /GetServerInformation/);
  assert.match(src, /timeout: timeoutMs \+ 1000/);
  assert.match(src, /code === 'ENOENT'\) return resolve\(ask\(i \+ 1\)\)/);
});
