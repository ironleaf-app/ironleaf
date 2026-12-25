// node --test tests/t156-first-run.test.mjs — Vault's first run, walked as three new people (t156, 9 Nov 2026).
// t131 walked the former host app's first run but could not reach Vault's own first steps. Here, in Vault's
// headless renderer tests (the real bundle in Chromium, real clicks, the real main-side data layer), as:
//  1. someone with no notes at all: the first sheet, the first note, what Today offers, the first project;
//  2. someone with an existing folder of 500 Markdown notes: opening it, nothing changed on disk without their say;
//  3. someone importing a made-up zip export of another app (folders and attachments).
// Plus the vault choosing window (no vault open) and the Kit: the Templates page from Settings, and the brand kit.
// Pictures for each step go to $NV_FIRST_RUN_SHOTS (PNG, 1219x709, 1920x1117, 3456x1408); without it the walk
// still asserts everything, screenshots skipped. Test vaults only, cleaned after.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { person, wait } from './window-kit.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOTS = process.env.NV_FIRST_RUN_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// ── The live walks: the real bundle, real clicks ──────────────────────────────

let Harness = null;
let X = null; // the extra real main code this walk needs: welcome, built-ins, import, project shape
const boots = [];
after(async () => {
  for (const b of boots.splice(0)) await b.close().catch(() => undefined);
});

before(async () => {
  Harness = await import('./vault-controls-harness.mjs');
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const dir = mkdtempSync(path.join(tmpdir(), 'nv-t156-core-'));
  boots.push({ close: async () => rmSync(dir, { recursive: true, force: true }) });
  const entry = path.join(dir, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export { WELCOME_NOTE } from ${JSON.stringify(path.join(root, 'src/main/welcome.ts'))};`,
      `export { BUILT_INS, builtInPath } from ${JSON.stringify(path.join(root, 'src/main/templates.ts'))};`,
      `export { readImport, importInto, undoHomeImport } from ${JSON.stringify(path.join(root, 'src/main/vault-home.ts'))};`,
      `export { writeZip } from ${JSON.stringify(path.join(root, 'src/main/zip.ts'))};`,
      `export { projectFromTemplate } from ${JSON.stringify(path.join(root, 'src/shared/templates.ts'))};`,
      `export { projectsFolder, projectPath } from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};`,
    ].join('\n'),
  );
  const electron = { name: 'electron-stand-in', resolveId: (id) => (id === 'electron' ? '\0electron' : null), load: (id) => (id === '\0electron' ? 'export const shell = { trashItem: async () => {} }; export const app = { getPath: () => "", isPackaged: false };' : null) };
  await build({ input: entry, platform: 'node', plugins: [electron], output: { file: path.join(dir, 'x.mjs'), format: 'esm' }, logLevel: 'silent' });
  X = await import(pathToFileURL(path.join(dir, 'x.mjs')).href);
});

const put = (vaultDir, rel, data) => {
  const p = path.join(vaultDir, ...rel.split('/'));
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, data);
};
/** Every file under a folder with its SHA-256 (person 2: nothing changes without their say). */
function hashes(dir, skip = () => false) {
  const out = {};
  const walk = (rel) => {
    for (const e of readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (skip(r)) continue;
      if (e.isDirectory()) walk(r);
      else out[r] = createHash('sha256').update(readFileSync(path.join(dir, r))).digest('hex');
    }
  };
  walk('');
  return out;
}
/** A new vault as the app's first start makes it: the welcome note, the ready-made templates. */
function writeFreshVault(vaultDir) {
  put(vaultDir, 'Welcome to Ironleaf.md', X.WELCOME_NOTE);
  for (const b of X.BUILT_INS) put(vaultDir, X.builtInPath('Templates', b), b.text);
}

async function clickWords(h, words, scope = '') {
  return h.browser.ev(`(async () => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    const root = ${scope ? `document.querySelector(${JSON.stringify(scope)})` : 'document'};
    if (!root) return 'NOROOT';
    const els = [...root.querySelectorAll('button, a[href], [role="button"], [role="tab"], .picker-row, input, textarea, [tabindex]')].filter(vis);
    // The shortest match wins (a page div with a tabindex holds every button's words; the button itself is the click).
    const matches = els
      .map((e) => ({ e, t: (e.innerText || e.getAttribute('aria-label') || e.title || e.getAttribute('placeholder') || '').replace(/\\s+/g, ' ') }))
      .filter(({ t }) => t.includes(${JSON.stringify(words)}))
      .sort((a, b) => a.t.length - b.t.length);
    if (!matches.length) return 'NOTFOUND';
    const el = matches[0].e;
    el.scrollIntoView({ block: 'nearest' });
    el.click();
    await new Promise((r) => setTimeout(r, 500));
    return 'CLICKED';
  })()`);
}
/** A real mouse click at a selector's middle (the editor needs the keys, not a .click()). */
async function clickSel(h, sel, n = 0) {
  const pt = await h.browser.ev(`(() => { const els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; }); const el = els[${n}]; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!pt) return 'NOTFOUND';
  const x = Math.round(pt.x), y = Math.round(pt.y);
  await h.browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await h.browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await h.browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(400);
  return 'CLICKED';
}
const mainText = (h) => h.browser.ev(`document.querySelector('main')?.innerText ?? ''`);
const bodyText = (h) => h.browser.ev(`document.body.innerText ?? ''`);
const waitFor = async (h, js, ms = 12000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await h.browser.ev(js)) return true;
    } catch {}
    await sleep(400);
  }
  return false;
};
const dismiss = (h) => h.browser.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
/** A page by its words, through the Ctrl+K list, as a person would. */
async function viaPalette(h, words, detail) {
  await h.browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
  await h.browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
  if (!(await waitFor(h, `!!document.querySelector('.picker input')`, 6000))) return 'NOPALETTE';
  await h.browser.send('Input.insertText', { text: words });
  await sleep(900);
  const picked = await h.browser.ev(`(() => {
    const rows = [...document.querySelectorAll('.picker-row')];
    const text = (r, sel) => r.querySelector(sel)?.innerText.trim() ?? '';
    const row = rows.find((r) => text(r, '.picker-label') === ${JSON.stringify(words)}${detail ? ` && text(r, '.picker-detail') === ${JSON.stringify(detail)}` : ''}) ?? rows.find((r) => (text(r, '.picker-label') || '').includes(${JSON.stringify(words)}));
    if (!row) return 'NOTFOUND:' + rows.map((r) => text(r, '.picker-label')).slice(0, 8).join('|');
    row.click();
    return 'CLICKED';
  })()`);
  await sleep(900);
  return picked;
}
const SIZES = [[1219, 709], [1920, 1117], [3456, 1408]];
async function shot(h, name) {
  if (!SHOTS) return;
  for (const [w, hh] of SIZES) {
    await h.browser.send('Emulation.setDeviceMetricsOverride', { width: w, height: hh, deviceScaleFactor: 2, mobile: false });
    await sleep(900);
    const d = await h.browser.send('Page.captureScreenshot', { format: 'png' });
    if (d.result?.data) writeFileSync(path.join(SHOTS, `${name}-${w}x${hh}.png`), Buffer.from(d.result.data, 'base64'));
  }
  await h.browser.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await sleep(600);
}

/**
 * One booted Vault: the real services over a test vault, with the walk's extras. `wrap` sees each RPC and may
 * answer it (the OS folder windows, which cannot open headless, and the project/workspace file, kept in memory).
 * `startNull` boots with no vault open, for the choosing window.
 */
async function boot(write, { wrap = null, startNull = false, recentVaults = null } = {}) {
  const work = mkdtempSync(path.join(tmpdir(), 'nv-t156-'));
  const vaultDir = path.join(work, 'vault');
  mkdirSync(vaultDir, { recursive: true });
  await write(vaultDir, work);
  const core = await Harness.loadCore(work);
  const distDir = await Harness.buildRenderer(work);
  const box = { current: await Harness.openServices(vaultDir, path.join(work, 'data'), core, { realChecks: true }) };
  const info = { path: vaultDir, name: path.basename(vaultDir), library: true };
  let picked = !startNull;
  const mem = new Map(); // project workspace texts (the app keeps them in its own data folder)
  let pendingImport = null;
  const services = {
    get vault() { return box.current.vault; },
    get index() { return box.current.index; },
    log: (...a) => box.current.log(...a),
    invoke: async (channel, args) => {
      const a = Array.isArray(args) ? args : [];
      if (channel === 'vault:current') return picked ? info : null;
      if (channel === 'vault:pick' || channel === 'vault:open') {
        if (channel === 'vault:open' && typeof a[0] === 'string' && a[0] !== vaultDir && !existsSync(a[0])) throw new Error('That folder isn’t there any more.');
        picked = true;
        return info;
      }
      if (channel === 'settings:get' && recentVaults) return { ...(await box.current.invoke(channel, a)), recentVaults };
      // A project made by hand (the app's own steps, src/main/app.ts createProject): its folder by the same rule,
      // its file shaped by the chosen template, never over one already there.
      if (channel === 'project:create') {
        const title = typeof a[0] === 'string' ? a[0].trim().slice(0, 120) : '';
        if (!title) throw new Error('Give the project a name.');
        const top = (await box.current.vault.listAll()).folders.filter((f) => !f.includes('/'));
        const area = typeof a[3] === 'string' && a[3].trim() ? `${a[3].trim().replace(/\\/g, '/')}/Projects` : X.projectsFolder(top);
        const file = X.projectPath(area, title);
        if (await box.current.vault.any(file)) throw new Error('A project with that name is already there.');
        const shape = typeof a[2] === 'string' && a[2] ? await box.current.vault.read(a[2]) : '';
        const made = X.projectFromTemplate(shape, { name: title, title, today: new Date().toISOString().slice(0, 10) });
        const dir = file.slice(0, file.lastIndexOf('/'));
        if (dir && !(await box.current.vault.any(dir))) await box.current.vault.makeFolder(dir);
        await box.current.vault.create(file, made.text);
        await box.current.rescan(file);
        return file;
      }
      if (channel === 'workspace:save') return void mem.set(String(a[0]), String(a[1] ?? ''));
      if (channel === 'workspace:load') return mem.get(String(a[0])) ?? '';
      // Browsing a foreign folder (person 2): adopting is offered, and the button's whole path runs — the channel,
      // the switch and the toast. The switch itself is the app's (this vault already is the library here); its
      // no-silent-writes and ask-once rules are proven main-side by u3-movein.test.mjs.
      if (wrap?.adoptable && channel === 'place:status') return { ...(await box.current.invoke(channel, a)), adoptable: true };
      if (wrap?.adoptable && channel === 'place:adopt-open') return info;
      // Import (the real read, plan, merge and take-back, src/main/vault-home.ts): only the OS file window is
      // doubled — the walk stages its zip, as if the person had picked it.
      if (channel === 'home:import-pick' && wrap?.importSource) {
        if (pendingImport) await pendingImport.done().catch(() => undefined);
        pendingImport = await X.readImport(wrap.importSource, vaultDir, { tempDir: path.join(work, 'import-temp') });
        return pendingImport.plan;
      }
      if (channel === 'home:import' && pendingImport) {
        const summary = await X.importInto(vaultDir, pendingImport, { targetIsNew: false });
        await pendingImport.done().catch(() => undefined);
        pendingImport = null;
        await box.current.rescanAll();
        return summary;
      }
      if (channel === 'home:import-cancel' && pendingImport) {
        await pendingImport.done().catch(() => undefined);
        pendingImport = null;
        return undefined;
      }
      if (channel === 'home:import-undo') {
        const back = await X.undoHomeImport(vaultDir, String(a[0]), { trash: async (rel) => box.current.invoke('path:trash', [rel]) });
        await box.current.rescanAll();
        return back;
      }
      if (wrap?.onChannel) {
        const answered = await wrap.onChannel(channel, a, { box, info, work, vaultDir });
        if (answered !== undefined) return answered;
      }
      return box.current.invoke(channel, a);
    },
  };
  const server = await Harness.startServer(distDir, () => services);
  const browser = await Harness.startBrowser(server.origin);
  const h = { work, vaultDir, browser, server, services, close: async () => { browser.close(); server.close(); rmSync(work, { recursive: true, force: true }); } };
  boots.push(h);
  for (let i = 0; i < 90; i++) {
    await sleep(500);
    try {
      if (await browser.ev(`!!document.querySelector('.d-sheet, .tm-first')`)) break;
    } catch {}
  }
  await sleep(2500);
  return h;
}

// ── The first sheet (no notes open) ───────────────────────────────────────────

const front = `document.querySelector('.tm-first')`;
/** Presses one of the first sheet's lines by its first words. */
const way = (h, words) => h.browser.ev(`(() => { const b = [...document.querySelectorAll('.tm-first .d-row-main, .tm-first .d-link')].find((x) => (x.innerText || '').trim().startsWith(${JSON.stringify(words)})); if (!b) return 'NOTFOUND'; b.click(); return 'CLICKED'; })()`);

test('no notes open: what this is, the ways to start, and a folder that has gone said honestly', async () => {
  const h = await boot((v) => writeFreshVault(v), { startNull: true, recentVaults: [path.join(tmpdir(), 'nv-t156-gone-no-such-folder')] });
  assert.ok(await waitFor(h, `!!${front}`), 'the first sheet shows');
  const words = await bodyText(h);
  assert.match(words, /can’t be reached/, 'the folder opened before is not there, and that is said first');
  for (const w of ['Open another folder of notes', 'Bring notes from another app', 'Start fresh']) assert.ok(words.includes(w), `${w} is offered`);
  await shot(h, 't156-welcome');
  assert.equal(await way(h, 'nv-t156-gone-no-such-folder'), 'CLICKED', 'the folder that has gone is pressed');
  assert.ok(await waitFor(h, `(${front}?.innerText ?? '').includes('isn’t there any more')`), 'said on the sheet');
  assert.equal(await way(h, 'Open another folder of notes'), 'CLICKED', 'choosing another');
  assert.ok(await waitFor(h, `!!document.querySelector('.d-sheet') && !${front}?.innerText.includes('can’t be reached')`, 20000), 'the notes open');
});

// ── Person 1: no notes at all ─────────────────────────────────────────────────

test('person 1 starts fresh: one press, and the next letters are their note on disk', async () => {
  const h = await boot((v) => writeFreshVault(v));
  assert.ok(await waitFor(h, `!!${front}`), 'the first sheet stands over an empty desk');
  await shot(h, 't156-p1-first');
  assert.equal(await way(h, 'Start fresh'), 'CLICKED');
  assert.ok(await waitFor(h, `!${front} && !!document.activeElement?.closest('input, textarea, [contenteditable="true"]')`, 15000), 'a page is open and the keys are in it');
  await h.browser.send('Input.insertText', { text: 'Kitchen refit' });
  const mine = () => readdirSync(h.vaultDir, { recursive: true }).map(String).filter((f) => f.endsWith('Kitchen refit.md'));
  for (let i = 0; i < 20 && !mine().length; i++) {
    await sleep(500);
    if (i === 3) await h.browser.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  }
  assert.equal(mine().length, 1, 'the note is a file in their folder (' + readdirSync(h.vaultDir).join(', ') + ')');
});

test('person 1 puts the sheet away: Today has one short list, and a tried thing ticks itself', async () => {
  const h = await boot((v) => writeFreshVault(v));
  assert.ok(await waitFor(h, `!!${front}`));
  await dismiss(h);
  assert.ok(await waitFor(h, `!${front} && !!document.querySelector('.tm-tries')`), 'the list is on Today');
  assert.equal(await h.browser.ev(`document.querySelectorAll('.tm-tries .d-row').length`), 6, 'six things, no more');
  assert.equal(await h.browser.ev(`document.querySelectorAll('.tm-tries [aria-checked="true"]').length`), 0, 'none done yet');
  assert.equal(await h.browser.ev(`(() => { const b = [...document.querySelectorAll('.tm-tries .d-row-main')].find((x) => x.innerText.startsWith('Start from a template')); b?.click(); return !!b; })()`), true);
  assert.ok(await waitFor(h, `document.querySelectorAll('.tm-tries [aria-checked="true"]').length === 1`), 'it ticked itself');
});

/** Past the first sheet, on a clean start. */
const begun = async (h) => {
  const w = await person(h);
  await w.press('.tm-first button', /Start fresh/);
  await w.until(`!document.querySelector('.tm-first')`, 'the first sheet is put away');
  await wait(900);
  return w;
};

test('person 1’s first project: named, made, shown where it lives', async () => {
  const w = await begun(await boot((v) => writeFreshVault(v)));
  await w.go('Projects', 700);
  await w.press('.d-sheet[data-front] .d-btn[data-kind=main]', /New project/);
  await w.until(`document.activeElement?.closest('.d-slip input') != null`, 'it asks what to call it');
  await w.type('Kitchen Refit');
  await w.key('Enter');
  await w.saved('Projects/Kitchen Refit/Kitchen Refit.md', /type: project/, 'the project is a file where projects live', 15000);
  await w.until(`document.querySelector('.d-slip') == null && document.querySelector('.d-sheet[data-front] h1')?.innerText === 'Kitchen Refit'`, 'its page is in front');
  assert.deepEqual((await w.lint()), []);
  assert.deepEqual(await w.errors(), []);
});

// ── Person 2: an existing folder of 500 Markdown notes ────────────────────────

/** Plain Markdown as another notes app leaves it: folders, front matter, [[links]], attachments. */
function writeLivedIn(vaultDir) {
  const topics = ['Sourdough', 'Balcony garden', 'Inverter batteries', 'Camping list', 'Book notes', 'Meeting minutes'];
  for (let i = 1; i <= 500; i++) {
    const topic = topics[i % topics.length];
    const folder = i % 5 === 0 ? 'Journal' : i % 7 === 0 ? 'Work' : 'Notes';
    const next = (i % 500) + 1;
    const task = i % 40 === 0 ? `\n- [ ] Chase the quote for note ${i} — due 2026-11-05\n` : i % 33 === 0 ? `\n- [x] File the receipt for note ${i}\n` : '';
    put(vaultDir, `${folder}/Note ${i} about ${topic}.md`, `---\ntags: [${topic.toLowerCase().replace(/ /g, '-')}, kept]\ncreated: 2025-${String((i % 12) + 1).padStart(2, '0')}-10\n---\n# Note ${i} about ${topic}\n\nKept from the old app. It links to [[Note ${next} about ${topics[next % topics.length]}]] and back.${task}\n`);
  }
  put(vaultDir, 'Notes/Seed sketch.md', '# Seed sketch\n\n![rows](Attachments/rows.png)\n');
  put(vaultDir, 'Attachments/rows.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]));
}

test('person 2 opens a folder as it is: what was found is said, and browsing changes nothing on disk', async () => {
  const before = {};
  const h = await boot(
    async (v) => {
      writeLivedIn(v);
      Object.assign(before, hashes(v));
    },
    { wrap: { adoptable: true } },
  );
  assert.ok(await waitFor(h, `document.body.innerText.includes('Your notes are here')`, 30000), 'the words show (got: ' + (await bodyText(h)).slice(0, 250) + ')');
  const words = await bodyText(h);
  assert.ok(!(await h.browser.ev(`!!${front}`)), 'no first sheet over a full folder');
  assert.match(words, /501 notes/, 'it counts the notes honestly');
  assert.match(words, /nothing was renamed, moved or rewritten/, 'it promises restraint');
  await shot(h, 't156-p2-today');
  assert.equal(await clickWords(h, 'Keep using this folder'), 'CLICKED');
  assert.ok(await waitFor(h, `document.body.innerText.includes('from now on')`, 10000), 'keeping it is said');
  assert.equal(await clickWords(h, 'Look through them'), 'CLICKED');
  assert.ok(await waitFor(h, `/Note \\d+ about/.test(document.body.innerText)`, 15000), 'their notes list');
  assert.deepEqual(hashes(h.vaultDir), before, 'browsing changed nothing on disk');
});

// ── Person 3: a zip export of another app ─────────────────────────────────────

test('person 3 brings a zip export in: plan first, originals kept, take-back offered', async () => {
  let staged = '';
  const h = await boot(
    async (v, work) => {
      writeFreshVault(v);
      // A made-up export of another app: folders, Markdown, a web page, a spreadsheet, attachments.
      const exp = path.join(work, 'export-src', 'Keep export');
      mkdirSync(path.join(exp, 'Trip plan_files'), { recursive: true });
      writeFileSync(path.join(exp, 'Trip plan.html'), '<!doctype html><html><head><title>Trip plan</title></head><body><h2>Flights</h2><p>Qantas <b>QF1</b> on Friday.</p><ul><li>Passport</li></ul><p><img src="Trip plan_files/map.png" alt="Map"></p></body></html>');
      writeFileSync(path.join(exp, 'Trip plan_files', 'map.png'), Buffer.from([1, 2, 3, 4]));
      writeFileSync(path.join(exp, 'Contacts.csv'), 'Name,Phone\nAna,0400 000 000\nTom,0411 111 111\n');
      writeFileSync(path.join(exp, 'Shopping.md'), '# Shopping\n\n- Milk\n- Bread\n');
      mkdirSync(path.join(exp, 'Journal'), { recursive: true });
      writeFileSync(path.join(exp, 'Journal', 'First day.md'), '# First day\n\nWe landed at noon.\n');
      staged = path.join(work, 'keep-export.zip');
      const { zipFolder } = await import('./zip-folder.mjs');
      zipFolder(staged, exp);
    },
    { wrap: { get importSource() { return staged; } } },
  );
  const w = await begun(h);
  await w.go('Import', 700);
  await w.press('.d-sheet[data-front] .d-row-main', /another PC/);
  await w.press('.d-slip .d-btn', /zip/i);
  await w.until(`/Nothing has been written yet/.test(document.querySelector('.d-slip')?.innerText ?? '')`, 'what will happen is said first', 30000);
  assert.match(await w.ev(`document.querySelector('.d-slip').innerText`), /Shopping|Trip plan|First day/, 'with some of what comes');
  assert.ok(!readdirSync(h.vaultDir).some((d) => /keep/i.test(d)), 'and nothing is written yet');
  assert.deepEqual((await w.lint()), []);
  await w.press('.d-slip .d-btn[data-kind=main]', /Bring them in/);
  await w.until(`/They are in/.test(document.querySelector('.d-slip h2')?.innerText ?? '')`, 'they come in', 60000);
  assert.deepEqual((await w.lint()), []);
  const into = readdirSync(h.vaultDir).find((d) => /keep/i.test(d) && statSync(path.join(h.vaultDir, d)).isDirectory());
  assert.ok(into, `its own folder holds them (${readdirSync(h.vaultDir)})`);
  for (const [f, what] of [['Trip plan.md', 'the page became a note'], ['Trip plan.html', 'the original kept beside it'], ['Shopping.md', 'Markdown kept as a note']]) assert.ok(existsSync(path.join(h.vaultDir, into, f)), what);
  // Taken back from where it is said: the notes leave for Recently deleted.
  await w.press('.d-slip .d-btn', /Undo/);
  await w.until(`/Taken out again/.test(document.querySelector('.d-slip h2')?.innerText ?? '')`, 'and out again', 30000);
  assert.ok(!existsSync(path.join(h.vaultDir, into, 'Shopping.md')), 'the notes left');
  assert.deepEqual(await w.errors(), []);
});

// ── The Kit: templates and the brand kit, from Settings ───────────────────────

test('the Kit: a ready-made template is read first, then a note is made from it', async () => {
  const w = await begun(await boot((v) => writeFreshVault(v)));
  await w.go('Templates', 900);
  await w.press('.d-sheet[data-front] .lb-open, .d-sheet[data-front] .d-row-main', /Meeting notes/);
  await w.press('.d-sheet[data-front] .d-btn, .d-slip .d-btn', /Use|Make a note|Start a note/);
  // It asks what to call it, with a name ready.
  await w.press('.d-slip .d-btn[data-kind=main]', /Make the note/);
  await w.until(`document.querySelector('.d-sheet[data-front] .n-page') != null`, 'the note is in front', 15000);
  await w.until(`/Agenda|Notes|Actions/.test(document.querySelector('.d-sheet[data-front] .n-page').innerText)`, 'shaped by the template');
  assert.deepEqual(await w.errors(), []);
});

test('the Kit: the brand kit opens and keeps a name and colours', async () => {
  const w = await begun(await boot((v) => writeFreshVault(v)));
  await w.go('Open your brand kit', 900);
  const brand = () => w.ev(`window.nv.assets.list().then((l) => ({ name: l.brand?.name ?? null, colours: (l.brand?.colours ?? []).map((c) => c.hex) }))`);
  await w.press('.d-sheet[data-front] textarea, .d-sheet[data-front] input, .d-sheet[data-front] [contenteditable]', /Business name/);
  await w.key('Control+a');
  await w.type('Harbour Pine');
  await w.key('Enter');
  await wait(900);
  assert.equal((await brand()).name, 'Harbour Pine', 'the name is kept');
  assert.deepEqual((await w.lint()), []);
  assert.deepEqual(await w.errors(), []);
});
