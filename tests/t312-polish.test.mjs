// node --test tests/t312-polish.test.mjs — the 3.1.2 polish, measured live (10 Dec 2026). Feedback on 3.1.1: "just
// different sizes everywhere.. things pushed out.. clutter.. highlighted areas with no padding". Round 2 fixed what it
// saw in pictures; this walk measures it on the built renderer, at the sizes the window draws at on the 90% base with
// "Grow with the window" (1375, 1920 and 3440 screen pixels are 1495, 1855 and 2940 page pixels), on a made-up vault:
// - a project: its tab strip keeps one row, the stuck head is never drawn over, the Overview's columns end within
//   120 px of each other, a highlighted row keeps 8 px between its words and its edges, a card uses at most four
//   type sizes, and the Overview's panes never repeat a card;
// - a person: the same card rules;
// - All meetings as a list: each field in one column down the rows, no cell past the list's right edge;
// - the Projects list: every count ends on one edge, inside its row;
// - Notes: the kinds of note on one row, every folder's count on one edge.
// Fails without each fix: the list rows packed their own values (fields at different places), the count column grew
// with its words, the pencil's room ended dated counts short, and the folders' More button held the counts back.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { clickWords, openRoom, sleep, waitFor } from './t152-lib.mjs';
import { startHarness } from './vault-controls-harness.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const CSS = 'src/renderer/src/styles/premium-31-polish312.css';
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const D = (off) => iso(new Date(Date.now() + off * 864e5));

// The three window widths in page pixels: the screen width over the zoom the window gets (shared/interface-size.ts,
// 0.9 base times the width factor: 0.92 at 1375, 1.035 at 1920, 1.17 at 3440).
const SIZES = [
  { name: '1375', w: 1495, h: 1000 },
  { name: '1920', w: 1855, h: 1040 },
  { name: '3440', w: 2940, h: 1230 },
];

// ── Static ─────────────────────────────────────────────────────────────────────────────────────────────────────────

test('the 3.1.2 sheet loads before kit.css, scoped under .app, on tokens', () => {
  const main = read('src/renderer/src/main.tsx');
  const at = main.indexOf("import './styles/premium-31-polish312.css';");
  assert.ok(at > main.indexOf("import './styles/premium-31-premium2.css';") && at < main.indexOf("import './styles/kit.css';"), 'after round 2, before kit.css');
  const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css), 'no colour literals');
  for (const m of css.matchAll(/font-size:\s*([^;]+);/g)) assert.match(m[1], /^var\(--fs-[a-z]+\)$/, `font sizes from the scale (${m[1]})`);
  for (const m of css.matchAll(/box-shadow:\s*([^;]+);/g)) assert.match(m[1], /^(none|var\(--[a-z0-9-]+\))$/, `shadows are tokens (${m[1]})`);
  for (const m of css.matchAll(/(?:padding|margin|gap)[a-z-]*:\s*([^;]+);/g)) assert.ok(!/\d+px/.test(m[1]), `spacing on the scale (${m[1]})`);
  for (const sel of css.matchAll(/(^|\})\s*([^{}@]+)\{/g)) {
    const s = sel[2].trim();
    if (!s || /^(from|to|\d)/.test(s)) continue;
    const flat = s.replace(/\([^()]*(\([^()]*\))?[^()]*\)/g, '()');
    for (const one of flat.split(',')) assert.ok(one.trim().startsWith('.app'), `scoped under .app (${one.trim()})`);
  }
});

test('the mechanisms: one grid for a record list, the kinds strip, no repeated pane', () => {
  const lay = read('src/renderer/src/views/workspace/RecordLayouts.tsx');
  assert.ok(lay.includes("'--ws-meta-n': metaN"), 'the list knows its number of field columns');
  const css = read(CSS);
  assert.match(css, /\.ws-list\[data-cols\] \{\s*display: grid;\s*grid-template-columns: auto minmax\(12rem, 1fr\) repeat\(var\(--ws-meta-n\)/, 'one grid for the list');
  assert.match(css, /grid-template-columns: subgrid;/, 'groups, lists and rows take its columns');
  assert.match(css, /\.ws-row-meta \{ display: contents; \}/, 'each value is a cell of the grid');
  assert.ok(read('src/renderer/src/views/workspace/recordParts.tsx').includes('names.slice(0, compact ? 2 : 3)'), 'a list row folds names after two');
  assert.ok(read('src/renderer/src/views/NotesPage.tsx').includes('<span className="nt-kinds" role="presentation">'), 'the kinds in their own strip');
  const tabs = read('src/renderer/src/views/project/ProjectTabs87.tsx');
  const more = tabs.slice(tabs.indexOf("className={`pj-ov-more"), tabs.indexOf("className={`pj-ov-more") + 600);
  assert.ok(!more.includes('<WaitingSection'), 'the Overview panes do not repeat the Waiting on others card');
});

// ── Live ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const BIG = 'Projects/Harbour Festival Build/Harbour Festival Build.md';
const PEOPLE = ['Alex Chen', 'Bettina Maddox', 'Darcy Lin', 'Priya Nair', 'June Park', 'Tom Bradley', 'Lucy Hammond', 'Mia Kaur'];
let H = null;
async function harness() {
  if (H) return H;
  H = await startHarness();
  await H.services.invoke('settings:update', [{ prefs: { modules: { meetings: { on: true } } } }]);
  const w = (rel, text) => {
    const p = path.join(H.vaultDir, ...rel.split('/'));
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, text);
  };
  const steps = [];
  for (let i = 0; i < 12; i++) steps.push(`- [ ] Festival job number ${i + 1} across the north wharf — Alex Chen — due ${D([-3, -1, 0, 2, 5][i % 5])}`);
  steps.push('- [ ] Clarify the north wording — Bettina Maddox', '- [ ] Align on cover — Darcy Lin', '- [ ] Chase the lighting quote — Priya Nair', '- [ ] Confirm the lane closure — June Park');
  const dates = [`| ${D(-1)} | Lighting check with the crew | Planned |`, `| ${D(2)} | Rooms confirmed |  |`, `| ${D(9)} | Power and water walk |  |`, `| ${D(21)} | Opening night |  |`];
  w(BIG, `---\ntype: project\nstatus: active\nhealth: at risk\nowner: Alex Chen\ndue: ${D(14)}\n---\n# Harbour Festival Build\n\n## Summary\n\nThe summer festival build across the north wharf.\n\n## What's next\n\n${steps.join('\n')}\n\n## Key dates\n\n| Date | Milestone | Status |\n|---|---|---|\n${dates.join('\n')}\n\n## People\n\n${PEOPLE.map((n) => `- ${n}`).join('\n')}\n\n## Decisions\n\n${Array.from({ length: 7 }, (_, i) => `- ${D(-30 + i * 3)}: Festival decision number ${i + 1} on the north wharf plan, with the reasons the crew gave at length so the line runs on`).join('\n')}\n\n## Risks\n\n- The card reader fails again on a busy Saturday (owner: Alex Chen, level: high)\n- Rain on opening night (level: medium)\n- Power trips on the main stage (level: medium)\n\n## Updates\n\n${Array.from({ length: 5 }, (_, i) => `- ${D(-6 + i)}: Festival update number ${i + 1}: the build moves along`).join('\n')}\n`);
  for (let n = 0; n < 4; n++) {
    const who = PEOPLE.slice(n, n + 2 + (n % 3));
    w(`Projects/Harbour Festival Build/Meetings/Festival meeting ${n + 1}.md`, `---\ntype: meeting\nproject: ${BIG}\ndate: ${D(-14 + n * 4)}\npeople: [${who.map((x) => JSON.stringify(x)).join(', ')}]\n---\n# Festival meeting ${n + 1}\n\n- [ ] Follow up on meeting ${n + 1} — Bettina Maddox\n\nDiscussed the stalls.\n`);
  }
  w('Meetings/Quick standup.md', `---\ntype: meeting\ndate: ${D(-2)}\n---\n# Quick standup\n\nShort.\n`);
  for (const [name, due] of [['Depot Refit', D(-20)], ['Garden Path Upgrade', null], ['Stall Map Review With A Long Name For The Column', D(30)]]) {
    w(`Projects/${name}/${name}.md`, `---\ntype: project\nstatus: active\n${due ? `due: ${due}\n` : ''}---\n# ${name}\n\n## What's next\n\n- [ ] First step for ${name}\n- [ ] Second step for ${name}\n`);
  }
  await H.services.rescanAll();
  await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
  assert.ok(await waitFor(H, `!!document.querySelector('.app')`, 45000), 'the app boots');
  await sleep(2500);
  return H;
}
before(async () => { await harness(); }, { timeout: 600000 });
after(async () => { await H?.close().catch(() => {}); H = null; });

async function size(h, s) {
  await h.browser.send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: 1, mobile: false });
  await sleep(1200);
}

// The card rules, measured inside `scope`: type sizes per card, and a highlighted row's room round its words.
const CARD_JS = (cards) => `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden'; };
  const out = { sizes: [], tight: [] };
  for (const card of [...document.querySelectorAll(${JSON.stringify(cards)})].filter(vis)) {
    const set = new Set();
    for (const el of card.querySelectorAll('*')) {
      if (!vis(el) || el.closest('svg')) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      set.add(getComputedStyle(el).fontSize);
    }
    out.sizes.push({ card: (card.getAttribute('aria-label') || card.querySelector('h2,h3')?.textContent || card.className).slice(0, 40), n: set.size, all: [...set].join(' ') });
  }
  const hi = '.on, .is-on, .is-active, .active, [aria-selected="true"], [aria-current="page"], [aria-current="true"]';
  for (const el of document.querySelectorAll('main :is(' + hi + ')')) {
    if (!vis(el) || el.matches('[role="tab"], .chip, button.pill, .nv-nav *, .sidebar *')) continue;
    const bg = getComputedStyle(el).backgroundColor;
    if (!bg || bg === 'transparent' || /rgba\\([^)]*, 0\\)$/.test(bg)) continue;
    const range = document.createRange(); range.selectNodeContents(el);
    const t = range.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (t.width < 2) continue;
    const l = t.left - b.left, r = b.right - t.right;
    if (Math.min(l, r) < 8) out.tight.push((el.className || el.tagName) + ' ' + Math.round(l) + '/' + Math.round(r));
  }
  return out;
})()`;

function cardRules(m, where) {
  for (const c of m.sizes) assert.ok(c.n <= 4, `${where}: the card "${c.card}" uses ${c.n} type sizes (${c.all}), at most 4`);
  assert.deepEqual(m.tight, [], `${where}: every highlighted row keeps 8 px round its words`);
}

test('a project: one row of tabs, a head never drawn over, columns that end together, calm cards', { timeout: 300000 }, async () => {
  const h = await harness();
  await size(h, SIZES[1]);
  await openRoom(h, 'Projects');
  assert.equal(await clickWords(h, 'Harbour Festival Build', 'main'), 'CLICKED', 'the project row');
  if (!(await waitFor(h, `!!document.querySelector('.pj-page')`, 6000))) await clickWords(h, 'Open', 'main');
  assert.ok(await waitFor(h, `!!document.querySelector('.pj-page')`, 15000), 'the project page lands');
  await sleep(2000);
  for (const s of SIZES) {
    await size(h, s);
    const tabs = await h.browser.ev(`(() => {
      const ts = [...document.querySelectorAll('.pj-page [role="tablist"] > [role="tab"]')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 2);
      return { n: ts.length, tops: [...new Set(ts.map((e) => Math.round(e.getBoundingClientRect().top)))] };
    })()`);
    assert.ok(tabs.n >= 4, `${s.name}: the tabs show`);
    assert.equal(tabs.tops.length, 1, `${s.name}: the tabs keep one row (${tabs.tops.join(', ')})`);
    // Overview's columns, where there are columns.
    const cols = await h.browser.ev(`(() => {
      const bs = [...document.querySelectorAll('.pj-ov > .pj-ov-block')].filter((e) => e.getBoundingClientRect().height > 2);
      const ends = new Map();
      for (const b of bs) { const r = b.getBoundingClientRect(); const x = Math.round(r.left); ends.set(x, Math.max(ends.get(x) ?? 0, r.bottom)); }
      const more = [...document.querySelectorAll('.pj-ov-more > .pj-ov-pane h2')].map((e) => e.textContent.trim());
      return { ends: [...ends.values()].map(Math.round), more };
    })()`);
    if (cols.ends.length > 1) assert.ok(Math.max(...cols.ends) - Math.min(...cols.ends) <= 120, `${s.name}: the Overview's columns end within 120 px (${cols.ends.join(', ')})`);
    assert.ok(!cols.more.includes('Waiting on others'), `${s.name}: no pane repeats the Waiting on others card`);
    cardRules(await h.browser.ev(CARD_JS('.pj-ov > .pj-ov-block, .pj-ov-more > .pj-ov-pane')), `project ${s.name}`);
    // Scrolled, the stuck head is on top: the open tab is what stands under its own middle.
    const stuck = await h.browser.ev(`(async () => {
      const head = document.querySelector('.pj-stickhead');
      let sc = head?.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      if (!sc) return 'no scroller';
      sc.scrollTop = Math.min(900, sc.scrollHeight);
      await new Promise((r) => setTimeout(r, 700));
      const tab = document.querySelector('.pj-page [role="tab"][aria-selected="true"]');
      const r = tab.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const ok = !!at && (at === tab || tab.contains(at));
      sc.scrollTop = 0;
      return ok ? 'ok' : 'covered by ' + (at?.className || at?.tagName);
    })()`);
    assert.ok(stuck === 'ok' || stuck === 'no scroller', `${s.name}: the stuck head is never drawn over (${stuck})`);
  }
});

test('a person: calm cards and padded highlights', { timeout: 300000 }, async () => {
  const h = await harness();
  await size(h, SIZES[1]);
  await openRoom(h, 'People');
  await sleep(800);
  assert.equal(await clickWords(h, 'Alex Chen', 'main'), 'CLICKED', 'the person');
  if (!(await waitFor(h, `!!document.querySelector('.w2b-person')`, 6000))) await clickWords(h, 'Open', 'main');
  assert.ok(await waitFor(h, `!!document.querySelector('.w2b-person')`, 15000), 'the person page lands');
  await sleep(1500);
  for (const s of SIZES) {
    await size(h, s);
    cardRules(await h.browser.ev(CARD_JS('.w2b-person .pp-ov > *')), `person ${s.name}`);
  }
});

test('All meetings as a list: each field in one column, nothing past the edge', { timeout: 300000 }, async () => {
  const h = await harness();
  await size(h, SIZES[1]);
  assert.notEqual(await openRoom(h, 'All meetings'), 'NOTFOUND', 'All meetings opens');
  await sleep(1500);
  await h.browser.ev(`(() => { const b = [...document.querySelectorAll('.ws-view button')].find((e) => e.textContent.trim() === 'List'); b?.click(); })()`);
  const shown = await waitFor(h, `document.querySelectorAll('.ws-list .ws-row').length >= 4`, 10000);
  assert.ok(shown, 'the list shows the meetings: ' + (await h.browser.ev(`document.title + ' | ' + [...document.querySelectorAll('main button')].map((b) => b.textContent.trim()).filter(Boolean).slice(0, 40).join(' / ') + ' | rows ' + document.querySelectorAll('.ws-row').length`)));
  for (const s of SIZES) {
    await size(h, s);
    const m = await h.browser.ev(`(() => {
      const list = document.querySelector('.ws-list'); const edge = list.getBoundingClientRect().right;
      const lefts = {}; const over = [];
      for (const row of list.querySelectorAll('.ws-row')) {
        for (const c of row.querySelectorAll('.ws-row-meta > .ws-cell')) {
          const r = c.getBoundingClientRect(); const f = c.dataset.field;
          (lefts[f] ??= new Set()).add(Math.round(r.left));
          for (const k of c.querySelectorAll('*')) if (k.getBoundingClientRect().right > edge + 1) over.push(f + ' ' + (k.textContent || '').slice(0, 20));
        }
      }
      return { lefts: Object.fromEntries(Object.entries(lefts).map(([k, v]) => [k, [...v]])), over };
    })()`);
    for (const [f, xs] of Object.entries(m.lefts)) assert.equal(xs.length, 1, `${s.name}: ${f} sits in one column down the list (${xs.join(', ')})`);
    assert.deepEqual(m.over, [], `${s.name}: nothing runs past the list's right edge`);
  }
});

test('the Projects list: every count on one edge, inside its row', { timeout: 300000 }, async () => {
  const h = await harness();
  await size(h, SIZES[1]);
  await openRoom(h, 'Projects');
  assert.ok(await waitFor(h, `document.querySelectorAll('.trow.pj-row31').length >= 3`, 10000), 'the rows show');
  for (const s of SIZES) {
    await size(h, s);
    const m = await h.browser.ev(`(() => {
      const rows = [...document.querySelectorAll('.trow.pj-row31')].filter((e) => e.getBoundingClientRect().height > 2);
      const ends = new Set(); const widths = new Set(); const out = [];
      for (const row of rows) {
        const meta = row.querySelector(':scope > .meta'); if (!meta) continue;
        const range = document.createRange(); range.selectNodeContents(meta);
        const words = [...range.getClientRects()].filter((r) => r.width > 0);
        const end = Math.max(...words.map((r) => r.right));
        ends.add(Math.round(end));
        // In its own column (a row on one line); beside the detail the count takes the line under the words instead.
        if (getComputedStyle(row).flexWrap === 'nowrap') widths.add(Math.round(meta.getBoundingClientRect().width));
        if (meta.getBoundingClientRect().right > row.getBoundingClientRect().right + 1) out.push(row.textContent.slice(0, 30));
      }
      return { ends: [...ends], widths: [...widths], out };
    })()`);
    assert.ok(Math.max(...m.ends) - Math.min(...m.ends) <= 2, `${s.name}: every count ends on one edge (${m.ends.join(', ')})`);
    assert.ok(m.widths.length <= 1, `${s.name}: the count column is one width (${m.widths.join(', ')})`);
    assert.deepEqual(m.out, [], `${s.name}: no count runs past its row`);
  }
});

test('Notes: the kinds on one row, every folder count on one edge', { timeout: 300000 }, async () => {
  const h = await harness();
  await size(h, SIZES[0]);
  await openRoom(h, 'Notes');
  assert.ok(await waitFor(h, `!!document.querySelector('.w2b-main > .chips .chip')`, 10000), 'the kinds show');
  for (const s of [{ ...SIZES[0], w: 1100 }, ...SIZES]) {
    await size(h, s);
    const m = await h.browser.ev(`(() => {
      const chips = [...document.querySelectorAll('.w2b-main > .chips .chip')].filter((e) => e.getBoundingClientRect().width > 0);
      const tops = new Set(chips.map((e) => Math.round(e.getBoundingClientRect().top)));
      const ends = new Set([...document.querySelectorAll('.w2b-folders .frow .n')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => Math.round(e.getBoundingClientRect().right)));
      return { tops: [...tops], ends: [...ends] };
    })()`);
    assert.equal(m.tops.length, 1, `${s.w}: the kinds keep one row (${m.tops.join(', ')})`);
    if (m.ends.length) assert.ok(Math.max(...m.ends) - Math.min(...m.ends) <= 2, `${s.w}: every folder count ends on one edge (${m.ends.join(', ')})`);
  }
});

// 3.1.3: a project's Overview after the window narrows (a side panel opening). The columns were counted from the grid
// as drawn, which still held the column the last placement made, so a block stayed in a third column the narrower
// grid no longer had: that implicit column took the whole width and the two real ones fell to 0 px, a letter a line.
test('a project Overview keeps real columns when the window narrows', { timeout: 300000 }, async () => {
  const h = await harness();
  await size(h, SIZES[1]);
  await openRoom(h, 'Projects');
  assert.equal(await clickWords(h, 'Harbour Festival Build', 'main'), 'CLICKED', 'the project row');
  if (!(await waitFor(h, `!!document.querySelector('.pj-page')`, 6000))) await clickWords(h, 'Open', 'main');
  assert.ok(await waitFor(h, `!!document.querySelector('.pj-ov')`, 15000), 'the Overview lands');
  await sleep(1500);
  for (const w of [2940, 1600, 1300, 1100, 900, 1855, 1300]) {
    await size(h, { w, h: 1000 });
    await sleep(400);
    const m = await h.browser.ev(`(() => {
      const ov = document.querySelector('.pj-ov');
      const tracks = getComputedStyle(ov).gridTemplateColumns.split(/\\s+/).map(parseFloat);
      const bs = [...ov.children].filter((b) => b.classList.contains('pj-ov-block') && b.getBoundingClientRect().height > 2);
      return { width: ov.offsetWidth, tracks, narrow: bs.filter((b) => b.offsetWidth < 160).map((b) => (b.dataset.ov || 'people') + ' ' + b.offsetWidth) };
    })()`);
    assert.deepEqual(m.narrow, [], `${w}: no Overview block squeezed narrow (Overview ${m.width} px, columns ${m.tracks.join(' ')})`);
    const widest = Math.max(...m.tracks), thinnest = Math.min(...m.tracks);
    assert.ok(thinnest > widest * 0.8, `${w}: the Overview's columns share the width (${m.tracks.join(' ')})`);
  }
});
