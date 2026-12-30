// Starts the built Ironleaf on a throwaway copy of `sample-vault` and uses it as a person would, with real keys over the
// DevTools protocol, checking the files on disk as it goes.
//
//   node tools/smoke.mjs . .smoke                        (Windows, or Linux under xvfb-run)
//   node tools/smoke.mjs . .smoke --app <Ironleaf.exe>   (an installed or unpacked copy instead of this folder's build)
//
// Pictures and a report land in <work>/shots. No account, no keys and no network are used. On Windows the work folder
// must not be under %TEMP%, where some PCs don't let programs write.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { freePort } from './free-port.mjs';

const args = process.argv.slice(2);
const given = args.indexOf('--app');
const packaged = given >= 0 ? path.resolve(args.splice(given, 2)[1]) : null;
const [project = '.', work = path.join(project, '.smoke')] = args;
const notes = path.resolve(work, 'notes');
const userData = path.resolve(work, 'userdata');
const shots = path.resolve(work, 'shots');
rmSync(work, { recursive: true, force: true });
for (const d of [userData, shots]) mkdirSync(d, { recursive: true });
cpSync(path.join(project, 'sample-vault'), notes, { recursive: true });
// A made-up receipt, photographed: its words are read by a part that is trimmed when the app is packed.
cpSync(path.join(project, 'tests', 'fixtures', 'scan-page-31.jpg'), path.join(notes, 'Garden receipt.jpg'));
writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ lastVault: notes, library: notes, recentVaults: [notes], prefs: { theme: 'light' } }));

const env = { ...process.env, NV_LICENSE_ORIGIN: 'http://127.0.0.1:9', NS_USER_DATA: path.resolve(work, 'none'), NV_TEST_EXPORT_DIR: path.resolve(work, 'exports') };
for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ELECTRON_RENDERER_URL']) delete env[k];
const port = await freePort(process.env.SMOKE_PORT);
const program = packaged ?? createRequire(path.resolve(project, 'package.json'))('electron');
const flags = [`--remote-debugging-port=${port}`, `--user-data-dir=${userData}`, '--window-size=1280,860', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
const child = spawn(program, [...(packaged ? [] : ['.']), ...flags], { cwd: packaged ? path.dirname(packaged) : project, env, stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '';
for (const out of [child.stdout, child.stderr]) out.on('data', (d) => (logs += d));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
};
const finish = (code) => {
  child.kill();
  writeFileSync(path.join(shots, 'report.json'), JSON.stringify({ platform: process.platform, packaged: !!packaged, results }, null, 2));
  process.exit(code);
};
setTimeout(() => (console.log(`FAIL  it took too long\n${logs.slice(-2000)}`), finish(1)), 400_000).unref();

// ── The window ──
let ws;
for (let i = 0; i < 120 && !ws; i++) {
  const page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((all) => all.find((p) => p.type === 'page' && !p.url.includes('capture'))).catch(() => null);
  if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  else await sleep(500);
}
if (!ws) {
  check('The window opens', false, logs.slice(-1500));
  finish(1);
}
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let last = 0;
const waiting = new Map();
const faults = [];
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) waiting.get(m.id)?.(m);
  else if (m.method === 'Runtime.exceptionThrown') faults.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') faults.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++last;
    const late = setTimeout(() => reject(new Error(`${method} had no answer`)), 20_000);
    waiting.set(id, (m) => (clearTimeout(late), waiting.delete(id), m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
const ask = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const until = async (test, ms = 12_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await Promise.resolve(typeof test === 'string' ? ask(test) : test()).catch(() => false)) return true;
  return false;
};
const KEYS = { Enter: 13, Escape: 27, k: 75, a: 65 };
const press = async (key, ctrl = false) => {
  const of = { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: KEYS[key], modifiers: ctrl ? 2 : 0 };
  await send('Input.dispatchKeyEvent', { type: ctrl ? 'rawKeyDown' : 'keyDown', ...of, ...(key === 'Enter' ? { text: '\r' } : {}) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...of });
};
const type = (text) => send('Input.insertText', { text });
const shot = async (name) => {
  await sleep(400);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(shots, `${name}.png`), Buffer.from(data, 'base64'));
};
/** What the line at the foot of the window does with these words. */
const line = async (words, { run = true } = {}) => {
  await press('k', true);
  await sleep(150);
  await press('a', true);
  await type(words);
  await sleep(900);
  if (run) await press('Enter');
};
const front = (sel) => `document.querySelector('.d-sheet[data-front] ${sel}')`;
const said = () => ask(`document.body.innerText`);
const onDisk = () => readdirSync(notes, { recursive: true }).filter((f) => f.endsWith('.md'));

await send('Runtime.enable');
await send('Page.enable');
try {
  check('The desk opens on Today', await until(`!!${front('h1')}`, 40_000), await ask(`${front('h1')}?.innerText ?? ''`));
  await shot('today');

  // With no notebook made yet, Notebooks opens on every note there is.
  const headed = { Notebooks: 'All notes' };
  for (const name of ['Inbox', 'Tasks', 'Notebooks', 'Projects', 'People', 'Meetings', 'Map']) {
    await ask(`[...document.querySelectorAll('.d-contents .d-toc-row')].find((r) => r.innerText.trim().startsWith(${JSON.stringify(name)}))?.click()`);
    check(`${name} opens from the contents`, await until(`${front('h1')}?.innerText.trim() === ${JSON.stringify(headed[name] ?? name)}`), await ask(`${front('h1')}?.innerText ?? 'nothing in front'`));
  }
  await sleep(1500);
  await shot('map');

  await line('Linking notes');
  check('A name typed in the line opens its note', await until(`${front('.cm-content')}?.innerText.length > 40`));
  await shot('note');

  const before = onDisk().length;
  await line('Smoke check', { run: false });
  await ask(`[...document.querySelectorAll('[role="option"]')].find((o) => /^Start a note called/.test(o.innerText.trim()))?.click()`);
  check('The line starts a new note', await until(() => onDisk().length === before + 1), onDisk().find((f) => /smoke/i.test(f)) ?? 'no file');
  await until(`document.activeElement?.closest('.cm-editor, h1, textarea')`, 4000);
  await ask(`${front('.cm-content')}?.focus()`);
  await type('Written by the smoke check, linked to [[Welcome]].');
  const file = () => onDisk().find((f) => /smoke/i.test(f));
  check('What is typed is on disk', await until(() => !!file() && readFileSync(path.join(notes, file()), 'utf8').includes('linked to [[Welcome]]')));

  await line('Welcome', { run: false });
  check('The line says what Enter will do', /open/i.test(await said()));
  await press('Escape');

  // Two parts are cut down when the app is packed, so a file they miss only shows in an installed copy.
  const kept = (folder, name) => (existsSync(path.join(userData, folder)) ? readdirSync(path.join(userData, folder), { recursive: true }) : []).map(String).filter((f) => f.endsWith(name)).map((f) => path.join(userData, folder, f));
  check('Notes are ready to be found by meaning', await until(() => kept('meaning', 'vecs.f32').some((f) => statSync(f).size > 1000), 60_000));
  check('The words in a picture are read', await until(() => kept('ocr', 'entries.json').some((f) => readFileSync(f, 'utf8').includes('Greenway')), 90_000), logs.split('\n').find((l) => /could not read the words/.test(l)) ?? '');
  await line('seedling trays', { run: false });
  check('A picture is found by its words', await until(async () => /Garden receipt/.test(await said()), 8000));
  await shot('found');
  await press('Escape');

  await line('Settings');
  check('Settings open', await until(`${front('h1')}?.innerText.trim() === 'Settings'`));
  await ask(`window.nv.settings.update({ prefs: { theme: 'dark' } }).then(() => true)`);
  await shot('settings');

  check('Nothing went wrong on the way', !faults.length, [...new Set(faults)].slice(0, 4).join(' | ').slice(0, 900));
} catch (err) {
  check('The run finished', false, String(err?.message ?? err));
  await shot('stopped').catch(() => {});
}
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed} of ${results.length} passed. Pictures in ${shots}`);
finish(failed ? 1 : 0);
