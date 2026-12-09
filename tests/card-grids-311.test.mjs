// node --test tests/card-grids-311.test.mjs — card grids line up (3.1.1, 10 Dec 2026). A screenshot of
// Settings › Packs on 3.1.0: cards in a row at different heights, switches at different heights, a lone card trailing
// the last row, why-lines making a ragged wall. The rule for every card grid in the app: the cards in one row are the
// row's height, their switches sit at the same spot, and their names start at the same height. The walk opens a set
// of pages with card grids (Packs, Look, the projects gallery and board, rooms) at a laptop width (1375), 1920 and
// 3440, finds every grid (and wrapping flex row) whose children are cards (a border, a shadow or a fill), groups the
// cards by row and measures them. Packs is also checked for its own contract: the last row is filled (the "how packs
// work" tile takes the spare cells), each card's foot sits on its bottom edge, and no line is cut with dots.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Static ───────────────────────────────────────────────────────────────────

test('packs: one card shape, rows stretch, the last row is filled, the off-here packs are named', () => {
  const css = read('src/renderer/src/styles/premium-31-packs.css');
  assert.match(css, /\.ms-list \{[^}]*align-items: stretch;/, 'a row of pack cards stretches to its tallest card');
  assert.match(css, /\.packrow-foot \{[^}]*margin-top: auto;/, 'each foot sits on its card’s bottom edge');
  assert.match(css, /\.packrow-top \{[^}]*grid-template-columns: auto minmax\(0, 1fr\) auto;/, 'glyph, words, switch on one top line');
  assert.ok(!/text-overflow:\s*ellipsis|-webkit-line-clamp/.test(css), 'words wrap, never cut with dots');
  const tsx = read('src/renderer/src/components/ModulesSettings.tsx');
  assert.ok(tsx.includes('className="ms-fill"') && tsx.includes('gridColumn: `span ${fillSpan}`'), 'the spare cells of the last row are taken');
  // 3.1.1 (10 Dec 2026): packs follow the vault now, not each computer; the band says where they are kept.
  assert.ok(tsx.includes('Packs you turn on here are on for this vault on every computer'), 'the band says packs follow the vault');
  assert.ok(!tsx.includes('switched on for each computer'), 'never says packs are per computer');
  assert.ok(tsx.includes('Turn on all ${n}'), 'one button turns on every pack the notes use');
  const main = read('src/renderer/src/main.tsx');
  assert.ok(main.indexOf("premium-31-packs.css") > main.indexOf("premium-31-final.css") && main.indexOf("import './styles/kit.css'") > main.indexOf("premium-31-packs.css"), 'the packs sheet loads after the 3.1 sheets and before kit.css');
});

// ── Live ─────────────────────────────────────────────────────────────────────

// Every card grid on the page: rows whose cards differ in height, switches or names at different heights.
const DETECT = `(() => {
  const out = [];
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 120 && r.height > 36 && getComputedStyle(e).visibility !== 'hidden'; };
  const card = (e) => { const c = getComputedStyle(e); const sides = ['Top', 'Right', 'Bottom', 'Left'].filter((s) => parseFloat(c['border' + s + 'Width']) > 0 && c['border' + s + 'Style'] !== 'none').length; const fill = c.backgroundColor && !/rgba\\(0, 0, 0, 0\\)|transparent/.test(c.backgroundColor); return sides >= 3 || c.boxShadow !== 'none' || fill; };
  const headSel = 'h2,h3,h4,[class*=name],[class*=title],strong';
  const pickHead = (k) => { let best = null, size = 0; for (const h of k.querySelectorAll(headSel)) { if (!h.getBoundingClientRect().height) continue; const f = parseFloat(getComputedStyle(h).fontSize); if (f > size + 0.5) { best = h; size = f; } } return best; };
  for (const el of document.querySelectorAll('.app *')) {
    const cs = getComputedStyle(el);
    if (!/grid/.test(cs.display) && !(/flex/.test(cs.display) && cs.flexWrap === 'wrap' && cs.flexDirection.startsWith('row'))) continue;
    if (el.closest('.cm-editor, svg, canvas, table, .look-mini, .pj-board, .kb-board')) continue;
    const kids = [...el.children].filter((k) => vis(k) && card(k));
    if (kids.length < 2) continue;
    const rows = new Map();
    for (const k of kids) { const r = k.getBoundingClientRect(); const key = Math.round(r.top / 2) * 2; if (!rows.has(key)) rows.set(key, []); rows.get(key).push({ k, r }); }
    const name = String(el.className || el.tagName).slice(0, 60);
    for (const items of rows.values()) {
      if (items.length < 2) continue;
      const hs = items.map((i) => Math.round(i.r.height));
      if (Math.max(...hs) - Math.min(...hs) > 2) out.push(name + ': heights ' + hs.join('/'));
      const ctl = items.map((i) => { const c = i.k.querySelector('input.switch, [role=switch]'); return c ? Math.round(c.getBoundingClientRect().top - i.r.top) : null; }).filter((v) => v !== null);
      if (ctl.length > 1 && Math.max(...ctl) - Math.min(...ctl) > 2) out.push(name + ': switches at ' + ctl.join('/'));
      const heads = items.map((i) => { const h = pickHead(i.k); return h ? { sel: h.tagName + '.' + String(h.className).split(' ')[0], y: Math.round(h.getBoundingClientRect().top - i.r.top) } : null; });
      if (heads.every((h) => h && h.sel === heads[0].sel)) { const ys = heads.map((h) => h.y); if (Math.max(...ys) - Math.min(...ys) > 3) out.push(name + ': names at ' + ys.join('/')); }
    }
  }
  return out;
})()`;

let H = null;
async function harness() {
  if (!H) {
    const { startHarness } = await import('./vault-controls-harness.mjs');
    H = await startHarness({ realChecks: true });
    await H.services.rescanAll();
    // Some packs on and some off, so the Packs page mixes on cards, off cards and cards with a why-line.
    await H.services.invoke('settings:update', [{ prefs: { modules: { finance: { on: true }, meetings: { on: true }, family: { on: true }, goals: { on: true }, systems: { on: true } } } }]);
    await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
    await waitFor(H, `!!document.querySelector('.app')`);
    await sleep(2500);
  }
  return H;
}
after(async () => {
  if (H) await H.close().catch(() => undefined);
  H = null;
});

async function waitFor(h, js, ms = 25000) {
  const t0 = Date.now();
  for (;;) {
    try {
      if (await h.browser.ev(js)) return;
    } catch {}
    if (Date.now() - t0 > ms) throw new Error(`waited: ${js.slice(0, 140)}`);
    await sleep(300);
  }
}

const size = (h, width, height) => h.browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const clickIn = (h, scope, words) => h.browser.ev(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(scope)})].find((e) => e.textContent.trim().replace(/\\d+$/, '').trim() === ${JSON.stringify(words)}); el?.click(); return !!el; })()`);

async function settingsGroup(h, words) {
  if (!(await h.browser.ev(`!!document.querySelector('.settings-nav')`))) {
    await (await import('./vault-controls-harness.mjs')).openSettings(h);
    await waitFor(h, `!!document.querySelector('.settings-nav')`);
  }
  assert.ok(await clickIn(h, '.settings-nav button', words), `Settings › ${words}`);
  await sleep(1200);
}

async function room(h, words) {
  const ok = await clickIn(h, '.srow', words);
  await sleep(1500);
  return ok;
}

const WIDTHS = [[1375, 900], [1920, 1080], [3440, 1440]];

test('every card grid lines up: equal rows, switches in one spot, names at one height', { timeout: 300_000 }, async () => {
  const h = await harness();
  const found = [];
  for (const [w, hh] of WIDTHS) {
    await size(h, w, hh);
    await sleep(600);
    for (const group of ['Packs', 'Look', 'General', 'Home cards']) {
      await settingsGroup(h, group);
      for (const f of await h.browser.ev(DETECT)) found.push(`${w} Settings › ${group}: ${f}`);
    }
    for (const page of ['Projects', 'Money', 'Family', 'Goals', 'Systems', 'Meetings', 'People', 'Dashboards']) {
      if (!(await room(h, page))) continue;
      for (const f of await h.browser.ev(DETECT)) found.push(`${w} ${page}: ${f}`);
    }
  }
  assert.deepEqual(found, [], found.join('\n'));
});

test('packs: the last row is filled, feet sit on the bottom edge, nothing is cut with dots', { timeout: 120_000 }, async () => {
  const h = await harness();
  for (const [w, hh] of WIDTHS) {
    await size(h, w, hh);
    await sleep(600);
    await settingsGroup(h, 'Packs');
    const r = await h.browser.ev(`(() => {
      const list = document.querySelector('.ms-list');
      const fill = list?.querySelector('.ms-fill');
      if (!list || !fill) return { missing: true };
      const L = list.getBoundingClientRect(), F = fill.getBoundingClientRect();
      const feet = [...list.querySelectorAll('.packrow:not(.is-open)')].map((c) => { const f = c.querySelector('.packrow-foot'); if (!f) return 0; const cs = getComputedStyle(c); return Math.round(c.getBoundingClientRect().bottom - parseFloat(cs.paddingBottom) - parseFloat(cs.borderBottomWidth) - f.getBoundingClientRect().bottom); });
      const cut = [...list.querySelectorAll('*')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1).length;
      return { rightGap: Math.round(L.right - F.right), feet: Math.max(0, ...feet.map(Math.abs)), cut };
    })()`);
    assert.ok(!r.missing, `${w}: the packs list and its fill tile show`);
    assert.ok(Math.abs(r.rightGap) <= 2, `${w}: the last row reaches the list's right edge (gap ${r.rightGap}px)`);
    assert.ok(r.feet <= 2, `${w}: every foot sits on its card's bottom edge (off by ${r.feet}px)`);
    assert.equal(r.cut, 0, `${w}: no pack line is cut with dots`);
  }
});
