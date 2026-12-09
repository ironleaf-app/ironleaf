// node --test tests/dialog-reach-311.test.mjs — every dialog's buttons in reach (3.1.1, 10 Dec 2026). A report, on a
// Windows laptop, opened Tidy on a project with dozens of dates to confirm and could not get to the Tidy button: the
// window itself ran under the taskbar (its kept size was never fitted to the screen's work area), and the Tidy
// dialog's own `100vh - 80px` won over the kit's height in the built window and ran 12vh past the window's foot.
// Unit: src/shared/window-bounds.ts fits a window inside its screen's work area. Live: the real renderer on a made-up
// vault with 64 things to settle, at a laptop with its taskbar (1366x728), 1920x1040 and an ultrawide (3440x1400):
// Tidy for every project, Tidy for one project, New project, Find and replace in all notes and Export this project open
// with their primary button inside the window and the top element at its centre (so a click lands on it). Made-up
// names throughout.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness } from './vault-controls-harness.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Unit: the window inside the work area ───────────────────────────────────────
const work = mkdtempSync(path.join(tmpdir(), 'nv-dlgreach-'));
let B;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/window-bounds.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'wb.mjs'), format: 'esm' }, logLevel: 'silent' });
  B = await import(pathToFileURL(path.join(work, 'wb.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

// A 1366x768 laptop with a 40px taskbar at the foot, and a 3440x1440 ultrawide to its right with a 48px one.
const LAPTOP = { x: 0, y: 0, width: 1366, height: 728 };
const WIDE = { x: 1366, y: 0, width: 3440, height: 1392 };
const inside = (b, a) => b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height;

test('the first window (1400x900) on a laptop: no taller or wider than the work area, centred in it', () => {
  const f = B.fitToWorkArea({ width: 1400, height: 900 }, [LAPTOP]);
  assert.deepEqual({ x: f.x, y: f.y, width: f.width, height: f.height }, { x: 0, y: 0, width: 1366, height: 728 });
  assert.equal(f.placed, false);
  const small = B.fitToWorkArea({ width: 1000, height: 600 }, [LAPTOP]);
  assert.deepEqual([small.x, small.y], [183, 64], 'a window smaller than the screen is centred');
});

test('a size kept from the ultrawide comes back inside the laptop once the ultrawide is unplugged', () => {
  const f = B.fitToWorkArea({ x: 40, y: 20, width: 3000, height: 1380 }, [LAPTOP]);
  assert.ok(inside(f, LAPTOP), JSON.stringify(f));
  assert.equal(f.height, 728);
});

test('a window hanging under the taskbar moves up, keeping its size where it fits', () => {
  const f = B.fitToWorkArea({ x: 100, y: 300, width: 1200, height: 600 }, [LAPTOP, WIDE]);
  assert.deepEqual({ x: f.x, y: f.y, width: f.width, height: f.height }, { x: 100, y: 128, width: 1200, height: 600 });
});

test('a window stays on the screen it mostly sits on, and one off every screen goes to the nearest', () => {
  const onWide = B.fitToWorkArea({ x: 2000, y: 100, width: 2000, height: 1500 }, [LAPTOP, WIDE]);
  assert.ok(inside(onWide, WIDE), JSON.stringify(onWide));
  assert.equal(onWide.height, 1392);
  const lost = B.fitToWorkArea({ x: 9000, y: 50, width: 1400, height: 900 }, [LAPTOP, WIDE]);
  assert.ok(inside(lost, WIDE), `the nearest screen: ${JSON.stringify(lost)}`);
  const fine = { x: 10, y: 10, width: 1000, height: 700 };
  assert.ok(B.sameRect(fine, B.fitToWorkArea(fine, [LAPTOP])), 'a window already inside is left exactly where it is');
  assert.deepEqual(B.fitToWorkArea({ x: 5, y: 6, width: 7000, height: 8000 }, []), { x: 5, y: 6, width: 7000, height: 8000, placed: true }, 'no screens known: unchanged');
});

test('the main window and pop-outs are fitted on open, on restore and when the screens change', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(path.join(root, 'src/main/app.ts'), 'utf8');
  assert.match(app, /fitWindowBounds\(\{ \.\.\.\(onScreen/, 'the kept place is fitted before the window opens');
  assert.match(app, /'restore', 'unmaximize'\][^\n]*keepOnScreen/, 'fitted again when it comes back from maximised');
  assert.match(app, /screen\.on\('display-metrics-changed'/, 'and when a screen changes size, scale or taskbar');
  assert.match(app, /screen\.on\('display-removed'/, 'and when a screen goes');
  const pop = readFileSync(path.join(root, 'src/main/popout.ts'), 'utf8');
  assert.match(pop, /fitToWorkArea\(asked/, 'a pop-out opens inside the screen too');
});

// ── Live: the dialogs on a vault with 64 things to settle ───────────────────────
const PROJECTS = ['Harbour Steps Repair', 'Community Garden Beds', 'Choir Winter Tour', 'Bike Club Website'];
function projectText(name, n) {
  const dates = [];
  for (let i = 0; i < 16; i++) dates.push(`- 2025-${String((i % 12) + 1).padStart(2, '0')}-${String(10 + (i % 15)).padStart(2, '0')}: ${name} checkpoint ${i + 1}, the one about the ${['ramp', 'fence', 'quote', 'banner'][i % 4]} that waited on the council`);
  dates.push(`- 2025-02-03: ${name} kick-off held (done)`);
  dates.push(`- 2025-03-04: ${name} first review (done)`);
  return `---\ntype: project\nstatus: active\nhealth: on track\nowner: Sam Carter\n---\n# ${name}\n\n## Summary\n\nProject ${n} of the made-up club.\n\n## What's next\n\n- [ ] Book the hall — Sam Carter — due 2026-12-20\n\n## Key dates\n\n${dates.join('\n')}\n`;
}

let H = null;
async function harness() {
  if (H) return H;
  H = await startHarness();
  PROJECTS.forEach((name, i) => {
    const dir = path.join(H.vaultDir, 'Projects', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `${name}.md`), projectText(name, i + 1));
  });
  await H.services.rescanAll();
  await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
  for (let i = 0; i < 90; i++) {
    await sleep(500);
    try {
      if (await H.browser.ev(`!!document.querySelector('.app')`)) break;
    } catch {}
  }
  await sleep(2000);
  return H;
}
after(async () => {
  await H?.close().catch(() => {});
  H = null;
});

async function waitFor(js, ms = 12000) {
  const t0 = Date.now();
  for (;;) {
    try {
      if (await H.browser.ev(js)) return true;
    } catch {}
    if (Date.now() - t0 > ms) return false;
    await sleep(250);
  }
}
async function size(w, h) {
  await H.browser.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await sleep(500);
}
async function key(k, code, vk, modifiers = 0) {
  await H.browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, modifiers, windowsVirtualKeyCode: vk });
  await H.browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, modifiers, windowsVirtualKeyCode: vk });
}
async function closeDialogs() {
  for (let i = 0; i < 4 && (await H.browser.ev(`!!document.querySelector('.overlay')`)); i++) {
    await key('Escape', 'Escape', 27);
    await sleep(300);
  }
  await H.browser.ev(`document.querySelectorAll('.overlay').forEach((o) => o.remove())`);
}
/** A command from Ctrl+K by its name. */
async function command(name) {
  await key('k', 'KeyK', 75, 2);
  assert.ok(await waitFor(`!!document.querySelector('.picker input')`, 8000), 'the palette opens');
  await H.browser.send('Input.insertText', { text: name });
  // The row whose own label starts with the name (never "Search inside notes for …", listed first while loading).
  const row = `[...document.querySelectorAll('.picker-row')].find((r) => (r.querySelector('.picker-label')?.innerText || '').trim().startsWith(${JSON.stringify(name)}))`;
  assert.ok(await waitFor(`!!${row}`, 10000), `the palette lists ${name}`);
  await sleep(300);
  await H.browser.ev(`${row}.click()`);
  await sleep(700);
}
async function clickText(words, scope = 'body') {
  return H.browser.ev(`(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    const els = [...document.querySelectorAll(${JSON.stringify(scope)})].flatMap((s) => [...s.querySelectorAll('button, [role="menuitem"], a')]).filter(vis);
    const el = els.find((e) => (e.innerText || e.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(words)}));
    if (!el) return 'NOTFOUND';
    el.click();
    return 'CLICKED';
  })()`);
}

/** A row of a project page's ⋯ menu (under its Project group). */
async function projectMenu(words) {
  await command(PROJECTS[0]);
  assert.ok(await waitFor(`!!document.querySelector('.pj-page')`, 15000), 'the project page opens');
  await sleep(600);
  const menu = await H.browser.ev(`(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    const b = [...document.querySelectorAll('.topbar button[aria-label="More"]')].filter(vis).pop();
    if (!b) return 'NOMENU';
    b.click();
    return 'CLICKED';
  })()`);
  assert.equal(menu, 'CLICKED', 'the project page has its ⋯ menu');
  await sleep(400);
  if ((await clickText(words, '.menu, [role="menu"]')) !== 'CLICKED') {
    await clickText('Project', '.menu, [role="menu"]');
    await sleep(400);
    assert.equal(await clickText(words, '.menu, [role="menu"]'), 'CLICKED', `the menu has ${words}`);
  }
}

/** The dialog's primary button: inside the window, and the element at its centre is the button (nothing over it). */
async function primaryInReach(label, words) {
  return H.browser.ev(`(() => {
    const d = [...document.querySelectorAll('.overlay :is(.dialog, .dlg, [role="dialog"])')].pop();
    if (!d) return { ok: false, why: 'no dialog' };
    const buttons = [...d.querySelectorAll('button')];
    const b = buttons.find((x) => (x.innerText || '').replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(words)}));
    if (!b) return { ok: false, why: 'no button "' + ${JSON.stringify(words)} + '" in ' + buttons.map((x) => x.innerText.trim()).join(' | ') };
    const r = b.getBoundingClientRect();
    const dr = d.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    const inView = r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
    return { ok: inView && !!top && (top === b || b.contains(top)), why: ${JSON.stringify(label)} + ': button ' + Math.round(r.top) + '-' + Math.round(r.bottom) + ' in ' + innerWidth + 'x' + innerHeight + ', dialog ends ' + Math.round(dr.bottom) + ', at its centre: ' + (top ? top.className || top.tagName : 'nothing'), dialogBottom: dr.bottom, scrolls: d.scrollHeight > d.clientHeight };
  })()`);
}

const SIZES = [
  [1366, 728],
  [1920, 1040],
  [3440, 1400],
];

const DIALOGS = [
  {
    label: 'Tidy for every project (the weekly review)',
    primary: 'Tidy all',
    open: async () => {
      await command('Start the weekly review');
      const offered = await waitFor(`/projects? ready to tidy/.test(document.querySelector('.wr-tidy')?.innerText || '')`, 30000);
      assert.ok(offered, `the weekly review offers Tidy for the projects: ${await H.browser.ev(`(document.querySelector('main') || document.body).innerText.slice(0, 400)`)}`);
      await H.browser.ev(`document.querySelector('.wr-tidy').click()`);
      assert.ok(await waitFor(`!!document.querySelector('.tidy-dialog .tidy-said')`, 15000), 'Tidy all lists what only the person can settle');
    },
  },
  {
    label: 'Tidy this project',
    primary: 'Tidy',
    open: async () => {
      await projectMenu('Tidy this project');
      assert.ok(await waitFor(`!!document.querySelector('.tidy-dialog .tidy-said')`, 15000), 'Tidy lists the dates to confirm');
    },
  },
  {
    label: 'New project',
    primary: 'Make the project',
    open: async () => {
      await command('New project…');
      assert.ok(await waitFor(`!!document.querySelector('.np-dialog')`, 8000), 'New project opens');
    },
  },
  {
    label: 'Find and replace in all notes',
    primary: 'Replace',
    open: async () => {
      await command('Find and replace in all notes');
      assert.ok(await waitFor(`!!document.querySelector('.overlay [role="dialog"]')`, 8000), 'Find and replace opens');
    },
  },
  {
    label: 'Export this project',
    primary: 'Choose where to save it',
    open: async () => {
      await projectMenu('Export this project');
      assert.ok(await waitFor(`!!document.querySelector('.overlay [aria-label^="Export"] .dialog-actions .primary')`, 15000), 'Export offers to save');
    },
  },
];

for (const [w, h] of SIZES) {
  test(`at ${w}x${h}: each dialog's primary button sits inside the window, clickable`, async () => {
    await harness();
    await size(w, h);
    const misses = [];
    for (const d of DIALOGS) {
      await closeDialogs();
      await d.open();
      await sleep(500);
      const r = await primaryInReach(d.label, d.primary);
      if (!r.ok) misses.push(r.why);
      if (process.env.NV_DIALOG_SHOTS) {
        const shot = await H.browser.send('Page.captureScreenshot', { format: 'png' });
        mkdirSync(process.env.NV_DIALOG_SHOTS, { recursive: true });
        writeFileSync(path.join(process.env.NV_DIALOG_SHOTS, `${d.label.replace(/\W+/g, '-').toLowerCase()}-${w}x${h}.png`), Buffer.from(shot.result.data, 'base64'));
      }
      if (d.label.startsWith('Tidy') && w === 1366) {
        // The long list is grouped and folded: the dialog is not a wall, and Show all opens the rest.
        const said = await H.browser.ev(`(() => { const s = document.querySelector('.tidy-said'); return { groups: s.querySelectorAll('.tidy-said-group').length, rows: s.querySelectorAll('li').length, more: s.querySelector('.tidy-said-more')?.innerText || '' }; })()`);
        assert.ok(said.rows <= 6, `${d.label}: the first few rows only (${said.rows})`);
        assert.match(said.more, /^Show all \d+$/, `${d.label}: Show all names how many`);
        await H.browser.ev(`document.querySelector('.tidy-said-more').click()`);
        await sleep(300);
        const all = await H.browser.ev(`document.querySelectorAll('.tidy-said li').length`);
        assert.ok(all >= 16, `${d.label}: Show all opens every row (${all})`);
        const again = await primaryInReach(d.label + ' (all shown)', d.primary);
        if (!again.ok) misses.push(again.why);
        assert.ok(again.scrolls, `${d.label}: the long list scrolls within the dialog`);
        // Escape still closes it.
        await key('Escape', 'Escape', 27);
        assert.ok(await waitFor(`!document.querySelector('.tidy-dialog')`, 4000), `${d.label}: Escape closes it`);
      }
    }
    await closeDialogs();
    assert.deepEqual(misses, [], misses.join('\n'));
  });
}
