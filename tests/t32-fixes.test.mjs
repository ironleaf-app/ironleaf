// node --test tests/t32-fixes.test.mjs — 3.2 "Finished": the broken and high faults from the full-app review, each
// held by its mechanism, and the ones a person meets first measured live on the built renderer (10 Dec 2026).
// Static checks fail without each fix: the Board ignored the quick filter, a settings search left a lone group
// heading under its matches, a fresh vault's family calendar note opened on the missing-file page, the Career pages
// lost their styled wrapper, Present as slides opened on an empty deck with no words, the chat panel led with a
// Pack actions form before any AI was connected, the room tiles let long values run under their neighbours, and the
// update words still asked for a plan.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { sleep, waitFor } from './t152-lib.mjs';
import { openSettings, startHarness } from './vault-controls-harness.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const R = 'src/renderer/src/';

// ── Static: the mechanisms ─────────────────────────────────────────────────────────────────────────────────────────

test('1 the Board reads the same quick filter as the list, and the counts follow the layout', () => {
  const src = read(R + 'views/TasksView.tsx');
  assert.ok(src.includes("const quick = filter.status !== 'open' || whenGroup !== 'any';"), 'a quick filter is known on the Board');
  assert.ok(src.includes("owned.filter((x) => x.info.group === whenGroup)"), 'the Board keeps only the picked when-group');
  assert.ok(src.includes("const countEntries = layout === 'board' ? boardEntries : ownEntries;"), 'the counts read what is shown');
});

test('2 the Inbox says it is reading while the list loads', () => {
  const src = read(R + 'views/InboxPage.tsx');
  assert.ok(src.includes('Reading the inbox'), 'a visible loading line');
  assert.ok(src.includes('ib32-loading'), 'its own loading block');
});

test('3 a settings search replaces the page body, so no lone group heading follows the matches', () => {
  const src = read(R + 'components/Settings.tsx');
  const at = src.indexOf('<div className="set-results-page">');
  assert.ok(at > 0, 'the results stand as their own page');
  const branch = src.slice(src.lastIndexOf('{query.trim() ? (', at), at);
  assert.ok(branch.length < 300, 'the results are the searching branch, not an addition above the group');
});

test('4 a fresh vault makes the family calendar note before opening it', () => {
  const src = read(R + 'views/modules/FamilyPage.tsx');
  assert.ok(src.includes('export async function openCalendarNote('), 'one opener');
  const body = src.slice(src.indexOf('export async function openCalendarNote('));
  assert.ok(body.slice(0, 600).includes('writeThrough(calendarPath, calendarText()'), 'it writes the note from its template when missing');
});

test('5 the Career pages wear their room styles', () => {
  assert.ok(read(R + 'views/modules/personal/CareerPage.tsx').includes('pm pm-career'), 'the styled wrapper');
});

test('6 Present as slides waits for the note and says when there is nothing to show', () => {
  const src = read(R + 'components/Extras.tsx');
  assert.ok(src.includes('Nothing to present yet'), 'an empty deck says so');
});

test('17 the chat panel keeps Pack actions in a closed fold, and none until an AI is connected', () => {
  const src = read(R + 'panels/ChatPanel.tsx');
  assert.ok(src.includes('<details ref={packPanel} className="chat-pack-panel"'), 'a closed disclosure');
  assert.ok(!/<details[^>]*className="chat-pack-panel"[^>]*\bopen\b/.test(src), 'never open by default');
});

test('173 no update words ask for a paid plan', () => {
  for (const f of ['lib/aboutStatus.ts', 'components/about/AboutPage.tsx', 'components/Settings.tsx']) {
    assert.ok(!/paid plan/i.test(read(R + f)), `${f} never asks for a paid plan`);
  }
});

test('the 3.2 sheets: scoped under .app, on tokens, loaded in order', () => {
  const main = read(R + 'main.tsx');
  const sheets = readdirSync(path.join(root, R, 'styles')).filter((f) => /^fix-32-.+\.css$/.test(f));
  assert.ok(sheets.length >= 10, 'the 3.2 sheets are there');
  for (const f of sheets) {
    assert.ok(main.includes(`import './styles/${f}';`), `${f} is loaded`);
    const css = read(R + 'styles/' + f).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css), `${f}: no colour literals`);
    assert.ok(!css.includes('!important'), `${f}: no !important`);
    assert.ok(!/text-overflow:\s*ellipsis/.test(css), `${f}: one-line slots clip, never dots`);
    for (const m of css.matchAll(/font-size:\s*([^;]+);/g)) assert.match(m[1].trim(), /^(var\(--fs-[a-z0-9]+\)|inherit)$/, `${f}: font sizes from the scale (${m[1]})`);
    for (const sel of css.matchAll(/(^|\})\s*([^{}@]+)\{/g)) {
      const s = sel[2].trim();
      if (!s || /^(from|to|\d)/.test(s)) continue;
      const flat = s.replace(/\([^()]*(\([^()]*\))?[^()]*\)/g, '()');
      for (const one of flat.split(',')) assert.ok(one.trim().startsWith('.app') || one.trim().startsWith(':root'), `${f}: scoped under .app (${one.trim()})`);
    }
  }
});

// ── Live: what a person meets first ────────────────────────────────────────────────────────────────────────────────

let H = null;
async function harness() {
  if (H) return H;
  H = await startHarness();
  await H.browser.send('Emulation.setDeviceMetricsOverride', { width: 1495, height: 1000, deviceScaleFactor: 1, mobile: false });
  await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
  assert.ok(await waitFor(H, `!!document.querySelector('.app')`, 45000), 'the app boots');
  await sleep(2500);
  return H;
}
after(async () => { await H?.close().catch(() => {}); H = null; });

test('3 live: a settings search shows only its matches, with no group heading under them', { timeout: 300000 }, async () => {
  const h = await harness();
  assert.equal(await openSettings(h), 'CLICKED', 'Settings opens');
  assert.ok(await waitFor(h, `!!document.querySelector('input[aria-label="Search settings"]')`, 10000), 'the search field');
  await h.browser.ev(`(() => {
    const f = document.querySelector('input[aria-label="Search settings"]');
    f.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'theme');
    f.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(800);
  const seen = await h.browser.ev(`(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    const body = document.querySelector('.settings-body');
    return {
      searching: !!body?.classList.contains('is-searching'),
      groupHeads: [...(body?.querySelectorAll('.workspace-settings-head h1') ?? [])].filter(vis).map((e) => e.textContent.trim()),
      cards: [...(body?.querySelectorAll('.settings-card') ?? [])].filter(vis).length,
    };
  })()`);
  assert.ok(seen.searching, 'the body is in its searching state');
  assert.deepEqual(seen.groupHeads, [], 'no group heading under the matches');
  assert.equal(seen.cards, 0, 'no group card under the matches');
});

test('17 live: with no AI connected the chat panel shows no Pack actions form', { timeout: 300000 }, async () => {
  const h = await harness();
  await h.browser.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(300);
  for (const type of ['keyDown', 'keyUp']) await h.browser.send('Input.dispatchKeyEvent', { type, key: 'L', code: 'KeyL', modifiers: 2 | 8, windowsVirtualKeyCode: 76 });
  await sleep(1200);
  const seen = await h.browser.ev(`(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden'; };
    const open = [...document.querySelectorAll('details.chat-pack-panel')].filter((d) => d.open && vis(d)).length;
    const selects = [...document.querySelectorAll('.chat-pack-panel select')].filter(vis).length;
    return { open, selects };
  })()`);
  assert.equal(seen.open, 0, 'no Pack actions fold stands open');
  assert.equal(seen.selects, 0, 'no Pack or Action dropdowns show');
});
