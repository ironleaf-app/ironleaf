// node tools/measure.mjs [--app <the program>] [--notes 200,2000,10000] [--runs 5] [--settled 200] [--json <file>]: how long Ironleaf
// takes to open and how much memory it holds, on this computer, with made-up notes. Linux only (it reads /proc).
//
// "Open" is from starting the program to Today being drawn, "again" the same with its lists already made. Memory is
// every process of the app added up after ten quiet seconds, each shared page counted once between those that share it
// (PSS), so it can be set beside another program's. --settled looks again after that many seconds left alone. Without --app it runs the last build of this folder.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, or) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : or);
const app = arg('--app', '');
const sizes = String(arg('--notes', '200,2000,10000')).split(',').map(Number);
const runs = Number(arg('--runs', 5));
const rest = (ms) => new Promise((k) => setTimeout(k, ms));
const middle = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)];

const WORDS = 'the kitchen order for next week needs a second look before Tom signs it and the roaster runs warm on the small batch so we leave it ten minutes longer than the card says then taste again'.split(' ');
/** Notes like people keep: some long, most short, linked to each other, a few with work left in them. */
function makeNotes(dir, count) {
  for (let i = 0; i < count; i++) {
    const at = path.join(dir, ['Notes', 'Work', 'Reading', 'House'][i % 4], `Shelf ${Math.floor(i / 160)}`);
    mkdirSync(at, { recursive: true });
    const paras = Array.from({ length: 2 + (i % 9) }, (_, p) => Array.from({ length: 28 + ((i + p) % 40) }, (_w, w) => WORDS[(i * 7 + p * 13 + w * 5) % WORDS.length]).join(' ') + '.');
    const day = `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`;
    writeFileSync(path.join(at, `Page ${i}.md`), `---\ntags: [${['cafe', 'garden', 'letters'][i % 3]}]\n---\n# Page ${i}\n\n${paras.join('\n\n')}\n\nSee [[Page ${(i * 31) % count}]] and [[Page ${(i * 17 + 3) % count}]].\n${i % 5 ? '' : `\n- [ ] Look at page ${i} again by ${day}\n`}`);
  }
}

const tree = (pid) => {
  const parents = new Map();
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      parents.set(Number(d), Number(readFileSync(`/proc/${d}/stat`, 'utf8').replace(/^.*\) /, '').split(' ')[1]));
    } catch {}
  }
  const all = [pid];
  for (const one of all) for (const [p, parent] of parents) if (parent === one) all.push(p);
  return all;
};
const settled = Number(arg('--settled', 0));
const parts = process.argv.includes('--parts');
const memory = (pid) =>
  tree(pid).reduce((sum, p) => {
    try {
      if (parts) console.log('  ', readFileSync(`/proc/${p}/cmdline`, 'utf8').split('\0').filter((a) => /--type|--utility-sub|electron$|ironleaf$/i.test(a)).join(' ').slice(-90), Math.round(Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'))[1]) / 1024), 'MB, of it files', Math.round(Number(/^Pss_File:\s+(\d+)/m.exec(readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'))[1]) / 1024));
      return sum + Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'))[1]) / 1024;
    } catch {
      return sum;
    }
  }, 0);

async function once(notes, home, { hold = false } = {}) {
  const port = 9500 + Math.floor(Math.random() * 400);
  const flags = ['--no-sandbox', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${home}`, '--window-size=1600,1000'];
  const from = performance.now();
  const child = app ? spawn(app, flags, { stdio: 'ignore' }) : spawn(createRequire(path.join(root, 'package.json'))('electron'), ['.', ...flags], { cwd: root, stdio: 'ignore' });
  try {
    let ws = null;
    for (let i = 0; i < 1500 && !ws; i++) {
      const page = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page' && !/devtools/.test(t.url)), () => null);
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((k, no) => ((ws.onopen = k), (ws.onerror = no)));
      } else await rest(10);
    }
    let id = 0;
    const ask = (expression) =>
      new Promise((k) => {
        const mine = ++id;
        ws.onmessage = (m) => {
          const got = JSON.parse(m.data);
          if (got.id === mine) k(got.result?.result?.value);
        };
        ws.send(JSON.stringify({ id: mine, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
      });
    // Drawn: Today's own heading is on the page and a frame has gone by since.
    for (;;) {
      if (performance.now() - from > 60_000) throw new Error('It did not open in a minute.');
      if (await ask(`/\\b(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\\b/.test(document.querySelector('h1')?.innerText ?? '')`)) break;
      await rest(8);
    }
    const open = performance.now() - from;
    if (!hold) return { open };
    await rest(10_000);
    const mb = memory(child.pid);
    if (!settled) return { open, mb };
    await rest(settled * 1000 - 10_000);
    return { open, mb, later: memory(child.pid) };
  } finally {
    child.kill('SIGTERM');
    await Promise.race([new Promise((k) => child.once('exit', k)), rest(4000)]);
    child.kill('SIGKILL');
  }
}

const out = [];
for (const count of sizes) {
  const work = mkdtempSync(path.join(os.tmpdir(), 'ironleaf-measure-'));
  const notes = path.join(work, 'notes');
  const home = path.join(work, 'home');
  try {
    mkdirSync(home, { recursive: true });
    makeNotes(notes, count);
    writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ lastVault: notes, library: notes, recentVaults: [notes] }));
    const first = await once(notes, home, { hold: !settled });
    const again = [];
    for (let i = 0; i < runs; i++) again.push(await once(notes, home, { hold: i === runs - 1 }));
    const row = { notes: count, first: Math.round(first.open), again: Math.round(middle(again.map((r) => r.open))), mb: Math.round(again.at(-1).mb), ...(settled ? { later: Math.round(again.at(-1).later) } : {}) };
    out.push(row);
    console.log(`${count.toLocaleString('en-AU')} notes: first time ${(row.first / 1000).toFixed(1)} s, after that ${(row.again / 1000).toFixed(1)} s, ${row.mb} MB${settled ? `, ${row.later} MB once left alone` : ''}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
console.log(`${os.cpus()[0].model.trim()}, ${os.cpus().length} threads, ${Math.round(os.totalmem() / 2 ** 30)} GB`);
if (arg('--json', '')) writeFileSync(arg('--json', ''), JSON.stringify(out, null, 2));
