// node --test tests/t311-premium.test.mjs — the premium polish (3.1.1, 10 Dec 2026). Feedback with five screenshots:
// "just different sizes everywhere.. things pushed out.. clutter.. and highlighted areas with no
// padding". The faults were classes, not single places, so this walk measures the classes on the project page, Today
// and a meeting at 1375 (a laptop width), 1920 and 3440, on the made-up t200 vault plus one made-up project shaped like
// a busy one (many workstreams with long names and long next steps, gone-by key dates, date ranges in its updates):
// - type steps: every card on the page uses at most four font sizes (heading, body, small, caption), and the
//   Overview's row words are all the body size;
// - a highlighted row (the pointer over it) keeps at least 8px between its wash's edge and its words;
// - nothing a person reads sits outside its card;
// - no scrollbar shows inside a page at rest (a pane that must scroll shows its bar only under the pointer);
// - each workstream card's status sits on the title's first line, at the card's right, and cards in a row share
//   one height; Today's greeting holds one line, the areas one row, and the day's numbers stay inside the banner.
// Each check fails on the tree before the polish (the screenshots are each one of these).
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { startHarness } from './vault-controls-harness.mjs';
import { writeT200Vault } from './t200-vault.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CSS = 'src/renderer/src/styles/premium-31-premium.css';

// ── Static: one anatomy, in the source ────────────────────────────────────────────────────────────────────────

test('the polish sheet loads before kit.css and keeps to tokens', () => {
  const main = read('src/renderer/src/main.tsx');
  const at = main.indexOf("import './styles/premium-31-premium.css';");
  assert.ok(at > 0 && at < main.indexOf("import './styles/kit.css';"), 'loaded, before kit.css');
  const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/line-clamp|text-overflow:\s*ellipsis/.test(css), 'nothing cut with dots');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css), 'no colour literals');
  for (const m of css.matchAll(/font-size:\s*([^;]+);/g)) assert.match(m[1], /^var\(--fs-[a-z]+\)$|^clamp\(/, `font sizes from the scale (${m[1]})`);
});

test('workstream cards: one anatomy, the next step in one form, balanced rows', () => {
  const src = read('src/renderer/src/views/project/LayoutDashboard.tsx');
  assert.ok(!src.includes("'Read next step'"), 'no next step folded behind Read next step on some cards only');
  assert.ok(!src.includes("' is-long'"), 'no second shape for a long title: the chip stays top-right');
  assert.ok(src.includes('export function streamColumns'), 'the row count is chosen so no card trails alone');
  const { streamColumns } = { streamColumns: (w, n, least, gap) => {
    const fit = Math.max(1, Math.floor((w + gap) / (least + gap)));
    if (n <= fit) return Math.max(1, n);
    const empty = (c) => (c - (n % c)) % c;
    let best = fit;
    for (const c of [fit - 1, fit - 2]) if (c >= 2 && empty(c) < empty(best) && Math.ceil(n / c) <= Math.ceil(n / fit) + 1) best = c;
    return best;
  } };
  assert.ok(src.includes('for (const c of [fit - 1, fit - 2]) if (c >= 2 && empty(c) < empty(best) && Math.ceil(n / c) <= Math.ceil(n / fit) + 1) best = c;'), 'the rule this test mirrors');
  assert.equal(streamColumns(1600, 9, 352, 12), 3, 'nine that fit four read 3 + 3 + 3');
  assert.equal(streamColumns(2000, 10, 352, 12), 5, 'ten that fit five read 5 + 5');
  const css = read(CSS);
  assert.match(css, /\.ly-stream-top \{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\) auto;/, 'title | chip, at any length');
});

test('the Overview: dated rows in one anatomy, cards that grow, a quiet bar for what must scroll', () => {
  const t = read('src/renderer/src/views/project/ProjectTabs87.tsx');
  assert.ok(t.includes('function OvDated(') && t.includes('className="trow compact pj-ov-dated"'), 'one dated row');
  const ov = t.slice(t.indexOf('export function OverviewSection'));
  assert.ok((ov.match(/<OvDated /g) ?? []).length >= 3, 'updates and both kinds of decision read as dated rows');
  // 3.1.1 round 2 (10 Dec 2026): a block's rows are its cap plus what its column takes to end level (ovMasonry.ts).
  assert.ok(ov.includes("risks.slice(0, cap + plus('risks'))"), 'risks stop at the block’s rows too');
  const css = read(CSS);
  assert.match(css, /\.pj-ov\.is-roomy > \.pj-ov-block:not\(\.pj-ov-people\) \{\s*max-height: none;\s*overflow: visible;/, 'no block scrolls inside itself');
  assert.match(css, /grid-template-columns: 5\.5rem minmax\(0, 1fr\);/, 'the day in a fixed column');
  assert.match(css, /:not\(\.vscroll, \.nv-page-scroll\):not\(:hover\) \{ scrollbar-color: transparent transparent; \}/, 'inner bars quiet at rest');
  assert.match(css, /\.trow \{\s*padding-inline: var\(--space-2\);\s*margin-inline: calc\(-1 \* var\(--space-2\)\);/, 'rows carry their own inner padding');
});

// ── Live ──────────────────────────────────────────────────────────────────────────────────────────────────────

const PROJECT = 'Lantern Street Gallery Fit-out';
const MEETING = 'Lantern Street walkthrough with the builder and the lighting team';
function writeFixture(dir) {
  const w = (rel, text) => {
    const p = path.join(dir, ...rel.split('/'));
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, text);
  };
  const long = 'Builder to price the second mezzanine stair, the lift shaft lining and the fire door hardware against the October drawings; the lighting team to confirm the track layout so the electrician can quote the dimmers, the emergency fittings and the exit signs in one visit';
  const streams = [
    ['Front gallery lighting', 'Mia Torres', 'in progress', 'Track layout to the electrician by Friday'],
    ['Mezzanine stair and lift', 'Ben Okafor', 'at risk', long],
    ['Reception desk', 'Mia Torres', 'ready', 'Sign off the joinery drawing'],
    ['2027 fixes: the back store, the loading bay and the staff room', 'Ben Okafor', 'planned', 'Quote in March for the loading bay roller door'],
    ['Signage', 'Ana Silva', 'open', 'Proof the window decal'],
    ['Working rooms for 2028 and 2029', 'Ana Silva', 'planned', 'The workshop moves with the 2028 lease; the store and the office refresh at end of life, 2029'],
    ['Security and alarms', 'Ben Okafor', 'late', 'Alarm panel quote'],
    ['Opening night', 'Mia Torres', 'open', 'Guest list to the caterer'],
    ['Accessibility audit', 'Ana Silva', 'in progress', 'Ramp gradient check with the certifier on site'],
  ];
  const day = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  w(`Projects/${PROJECT}/${PROJECT}.md`, [
    '---', 'type: project', 'layout: programme', 'status: active', 'health: at risk', 'owner: Mia Torres', `due: ${day(30)}`, '---', `# ${PROJECT}`, '',
    '## Summary', '', 'The gallery fit-out on Lantern Street: lighting, the stair and lift, signage and the opening night.', '',
    '## Workstreams', '', '| Workstream | Owner | Status | Next step |', '|---|---|---|---|', ...streams.map((s) => `| ${s.join(' | ')} |`), '',
    "## What's next", '', `- [ ] Send the track layout to the electrician — Mia Torres — due ${day(-3)}`, `- [ ] Ask the certifier for a site date — Mia Torres — due ${day(2)}`, `- [ ] Chase the joinery drawing — Ben Okafor — due ${day(-5)}`, '',
    '## Key dates', '', '| Date | Milestone | Status |', '| --- | --- | --- |',
    `| ${day(-20)} | The builder's eight questions answered | |`, `| ${day(-9)} | Front gallery rooms confirmed; the stair questions cleared before the lift quote | |`, `| ${day(-2)} | Close-out | |`, `| ${day(6)} | Lighting install starts | |`, `| ${day(40)} | Opening night | |`, '',
    '## Decisions', '', `- ${day(-12)}: Track lighting throughout, no downlights in the front gallery (decided by Mia Torres)`, `- ${day(-6)}: The stair goes ahead in steel; the lift waits for the 2027 budget unless the landlord pays half (decided by Ben Okafor)`, '',
    '## Risks', '', '- The lift quote lapses before the landlord answers; the 2027 budget has no room for it high', '- The signage proof is late medium', '',
    '## Updates', '', `- **${day(-30)} to ${day(-28)}** — Review meeting, alignment summary and the builder's eight questions; the lighting team escalates the delays and shares the schedule and the stair drawings.`, `- **${day(-25)}** — Survey results: four rooms, one store.`, `- **${day(-14)}** — The landlord's correction: the store total is higher than the quote, not lower.`, '',
  ].join('\n'));
  w(`Meetings/${MEETING}.md`, `---\ntype: meeting\ndate: ${day(-1)}\ntime: "10:00 AM"\nattendees: [Mia Torres, Ben Okafor, Ana Silva]\nproject: Projects/${PROJECT}/${PROJECT}.md\nwhere: On site\n---\n# ${MEETING}\n\n## Agenda\n\n- [ ] The stair and the lift\n- [ ] The lighting track\n\n## Summary\n\nMia Torres walked the builder and the lighting team through the front gallery. The stair goes ahead in steel; the lift waits.\n\n## Decisions\n\n- The stair goes ahead in steel.\n- The lift waits for the 2027 budget unless the landlord pays half.\n\n## Actions\n\n- [ ] Send the track layout to the electrician — Mia Torres\n- [ ] Price the fire door hardware — Ben Okafor\n\n## Discussion\n\n> [!quote]- The stair\n> The steel stair was priced against the October drawings.\n`);
  mkdirSync(path.join(dir, '.neuralvault'), { recursive: true });
  writeFileSync(path.join(dir, '.neuralvault', 'areas.json'), JSON.stringify({ version: 1, home: 'work', areas: [
    { id: 'work', name: 'Work', folder: 'Projects', icon: 'briefcase', color: 'teal', about: '' },
    { id: 'business', name: 'Business', folder: 'Docs', icon: 'chart', color: 'amber', about: '' },
    { id: 'home', name: 'Home', folder: 'Notes', icon: 'home', color: 'green', about: '' },
    { id: 'health', name: 'Health', folder: 'People', icon: 'heart', color: 'rose', about: '' },
    { id: 'me', name: 'Me', folder: 'Meetings', icon: 'person', color: 'sky', about: '' },
    { id: 'publications', name: 'Publications', folder: 'Daily', icon: 'book', color: 'plum', about: '' },
  ] }));
}

let H = null;
async function harness() {
  if (!H) {
    H = await startHarness();
    await H.services.invoke('settings:update', [{ prefs: { modules: { meetings: { on: true } } } }]);
    writeT200Vault(H.vaultDir);
    writeFixture(H.vaultDir);
    await H.services.rescanAll();
    await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
    for (let i = 0; i < 90; i++) {
      await sleep(500);
      try {
        if (await H.browser.ev(`!!document.querySelector('.app')`)) break;
      } catch {}
    }
    await sleep(2500);
  }
  return H;
}
after(async () => {
  await H?.close().catch(() => {});
  H = null;
});

async function size(h, w, hh = 1400) {
  await h.browser.send('Emulation.setDeviceMetricsOverride', { width: w, height: hh, deviceScaleFactor: 1, mobile: false });
  await sleep(900);
}
async function waitFor(h, js, ms = 12000) {
  const t0 = Date.now();
  for (;;) {
    try {
      if (await h.browser.ev(js)) return true;
    } catch {}
    if (Date.now() - t0 > ms) return false;
    await sleep(250);
  }
}
async function escape(h) {
  for (const type of ['keyDown', 'keyUp']) await h.browser.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(200);
}
async function palette(h, label) {
  if (await h.browser.ev(`!!document.querySelector('.picker input')`)) await escape(h);
  await h.browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
  await h.browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
  assert.ok(await waitFor(h, `!!document.querySelector('.picker input')`, 6000), 'the palette opens');
  await h.browser.send('Input.insertText', { text: label });
  assert.ok(await waitFor(h, `[...document.querySelectorAll('.picker-row')].some((r) => (r.querySelector('.picker-label')?.innerText.trim() ?? '') === ${JSON.stringify(label)})`, 8000), `${label} answers in the palette`);
  await h.browser.ev(`[...document.querySelectorAll('.picker-row')].find((r) => (r.querySelector('.picker-label')?.innerText.trim() ?? '') === ${JSON.stringify(label)}).click()`);
  await sleep(1500);
}
async function rest(h) {
  await h.browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
  await sleep(200);
}

// Every card on the page (a bordered or raised box with a radius, big enough to hold rows): its font sizes, any text
// outside it, and every scrolling area showing a bar at rest. Heroes are compositions with display numbers, judged by
// their own check; avatars, rings and inputs carry their own sizes.
const MEASURE = `(() => {
  const main = document.querySelector('main');
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' ? r : null; };
  const isCard = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return parseFloat(cs.borderTopLeftRadius) >= 8 && (parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none') && r.width > 200 && r.height > 60; };
  const cards = [...main.querySelectorAll('section, div, li, article')].filter((el) => vis(el) && isCard(el) && !el.closest('[role=dialog], .menu, .picker, .toast, .nv-hero, .td-head'));
  const leaf = cards.filter((c) => !cards.some((o) => o !== c && c.contains(o) && o.querySelectorAll('*').length > 6));
  const name = (el) => (el.getAttribute('aria-label') || String(el.className) || el.tagName).slice(0, 60);
  const out = { cards: leaf.length, steps: [], outside: [], bars: [] };
  for (const c of leaf) {
    const cr = c.getBoundingClientRect();
    const sizes = new Map();
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim()) continue;
      const p = n.parentElement;
      if (!p || !vis(p) || p.closest('svg, [class*=avatar], [class*=ava], .pj-ring, input, textarea, select, [contenteditable], .cm-editor')) continue;
      const fs = Math.round(parseFloat(getComputedStyle(p).fontSize) * 10) / 10;
      if (!sizes.has(fs)) sizes.set(fs, p.tagName.toLowerCase() + '.' + String(p.className).split(' ')[0] + ' "' + n.textContent.trim().slice(0, 16) + '"');
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width >= 1 && (r.right > cr.right + 1 || r.left < cr.left - 1)) { out.outside.push(name(c) + ': ' + n.textContent.trim().slice(0, 40)); break; }
    }
    if (sizes.size > 4) out.steps.push(name(c) + ': ' + [...sizes].sort((a, b) => a[0] - b[0]).map(([k, v]) => k + ' ' + v).join(', '));
  }
  for (const el of main.querySelectorAll('*')) {
    if (el.matches('.vscroll, .nv-page-scroll')) continue;
    const cs = getComputedStyle(el);
    if (!/(auto|scroll)/.test(cs.overflowY + cs.overflowX)) continue;
    if (el.scrollHeight <= el.clientHeight + 2 && el.scrollWidth <= el.clientWidth + 2) continue;
    if (!(el.offsetWidth - el.clientWidth > 0 || el.offsetHeight - el.clientHeight > 0)) continue;
    if (!(/^(transparent|rgba\\(0, 0, 0, 0\\))/.test(cs.scrollbarColor) || cs.scrollbarWidth === 'none')) out.bars.push(name(el));
  }
  return out;
})()`;
function judge(m, where) {
  assert.ok(m.cards > 0, `${where}: cards to judge`);
  assert.deepEqual(m.steps, [], `${where}: no card uses more than four type sizes`);
  assert.deepEqual(m.outside, [], `${where}: nothing sits outside its card`);
  assert.deepEqual(m.bars, [], `${where}: no scrollbar shows inside the page at rest`);
}
// The pointer over a row: its wash paints, and its words keep 8px from the wash's edges.
async function hoverPadding(h, sel) {
  const at = await h.browser.ev(`(() => { const r = [...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => [e, e.getBoundingClientRect()]).find(([, b]) => b.top > 80 && b.bottom < innerHeight - 10 && b.width > 100); if (!r) return null; r[0].setAttribute('data-t311', '1'); return { x: r[1].left + r[1].width - 4, y: r[1].top + r[1].height / 2 }; })()`);
  if (!at) return null;
  await h.browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await sleep(250);
  return h.browser.ev(`(() => {
    const row = document.querySelector('[data-t311]');
    row.removeAttribute('data-t311');
    const bg = getComputedStyle(row).backgroundColor.replace(/\\s+/g, '');
    const painted = bg !== 'transparent' && bg !== 'rgba(0,0,0,0)';
    const rr = row.getBoundingClientRect();
    let left = Infinity, right = -Infinity;
    const w = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width >= 1) { left = Math.min(left, r.left); right = Math.max(right, r.right); }
    }
    return { painted, left: Math.round(left - rr.left), right: Math.round(rr.right - right) };
  })()`);
}

for (const W of [1375, 1920, 3440]) {
  test(`the project page at ${W}: workstream cards, Overview rows, type steps, highlights, nothing pushed out`, { timeout: 240000 }, async () => {
    const h = await harness();
    await size(h, W);
    await palette(h, PROJECT);
    assert.ok(await waitFor(h, `!!document.querySelector('.pj-page .ly-streams') && !!document.querySelector('.pj-ov')`), 'the project page lands with its workstreams and Overview');
    await sleep(800);
    await rest(h);
    const cards = await h.browser.ev(`(() => [...document.querySelectorAll('.ly-stream')].map((c) => {
      const n = c.querySelector('.ly-stream-name').getBoundingClientRect(), a = c.querySelector('.ly-stream-acts').getBoundingClientRect(), r = c.getBoundingClientRect();
      return { top: Math.round(r.top), h: Math.round(r.height), chipTop: Math.round(a.top - n.top), beside: a.left >= n.right - 1, inCard: a.right <= r.right + 1 };
    }))()`);
    assert.equal(cards.length, 9, 'nine workstream cards');
    for (const c of cards) {
      assert.ok(c.beside && c.chipTop <= 6, `the status sits on the title's first line, at its right (${JSON.stringify(c)})`);
      assert.ok(c.inCard, 'the status stays inside its card');
    }
    const rows = new Map();
    for (const c of cards) rows.set(c.top, [...(rows.get(c.top) ?? []), c.h]);
    for (const [top, hs] of rows) assert.ok(Math.max(...hs) - Math.min(...hs) <= 1, `cards in a row share one height (row at ${top}: ${hs})`);
    // A short last row that can't be avoided (nine cards two across) stretches across the row: no card beside a hole.
    const wide = await h.browser.ev(`(() => { const ul = document.querySelector('.ly-streams').getBoundingClientRect(); const li = [...document.querySelectorAll('.ly-stream')]; const last = li.at(-1).getBoundingClientRect(); const row = li.filter((e) => Math.round(e.getBoundingClientRect().top) === Math.round(last.top)); return Math.round(row.reduce((n, e) => n + e.getBoundingClientRect().width, 0) + (row.length - 1) * 12 - ul.width); })()`);
    assert.ok(Math.abs(wide) <= 2, `the last row of cards fills its row (${wide}px short)`);
    const ovSizes = await h.browser.ev(`[...new Set([...document.querySelectorAll('.pj-ov .trow .t, .pj-ov .trow .pj-ov-open')].map((e) => getComputedStyle(e).fontSize))]`);
    assert.deepEqual(ovSizes, ['15px'], 'every Overview row reads at the body size');
    const days = await h.browser.ev(`[...new Set([...document.querySelectorAll('.pj-ov-dated')].map((r) => Math.round(r.querySelector('.pj-ov-body').getBoundingClientRect().left - r.getBoundingClientRect().left)))]`);
    assert.equal(days.length, 1, `every dated row's words start at one edge (${days})`);
    judge(await h.browser.ev(MEASURE), `project ${W}`);
    for (const sel of ['.pj-ov .pj-ov-dated', '.pj-ov .trow']) {
      const p = await hoverPadding(h, sel);
      if (!p || !p.painted) continue;
      assert.ok(p.left >= 8 && p.right >= 8, `a highlighted row keeps 8px inside its wash (${sel}: ${JSON.stringify(p)})`);
    }
    await rest(h);
  });

  test(`Today at ${W}: the banner fits, the cards keep their steps`, { timeout: 240000 }, async () => {
    const h = await harness();
    await size(h, W);
    await h.browser.ev(`[...document.querySelectorAll('.sidebar.left button, aside button, aside a')].find((e) => e.innerText.trim().startsWith('Today'))?.click()`);
    assert.ok(await waitFor(h, `!!document.querySelector('.td-head.nv-today-head .td-pulse')`), 'Today lands with its banner');
    await sleep(800);
    await rest(h);
    const b = await h.browser.ev(`(() => {
      const head = document.querySelector('.td-head.nv-today-head'), hr = head.getBoundingClientRect();
      const h1 = head.querySelector('h1'), lh = parseFloat(getComputedStyle(h1).fontSize) * 1.05;
      const tiles = [...head.querySelectorAll('.td-pulse-tile')].map((t) => t.getBoundingClientRect());
      const chips = [...head.querySelectorAll('.td-areas > button')].map((c) => Math.round(c.getBoundingClientRect().top));
      const rows = new Map();
      for (const t of tiles) rows.set(Math.round(t.top), (rows.get(Math.round(t.top)) ?? 0) + 1);
      return { lines: Math.round(h1.getBoundingClientRect().height / lh), out: tiles.filter((t) => t.right > hr.right + 1 || t.left < hr.left - 1).length, chips: chips.length, chipRows: new Set(chips).size, lone: rows.size > 1 && [...rows.values()].at(-1) === 1 };
    })()`);
    assert.equal(b.lines, 1, `the greeting holds one line (${JSON.stringify(b)})`);
    assert.equal(b.out, 0, 'the day’s numbers stay inside the banner');
    assert.equal(b.lone, false, 'no number tile wraps alone onto a row of its own');
    assert.ok(b.chips > 0 && b.chipRows === 1, `the areas keep one row (${JSON.stringify(b)})`);
    judge(await h.browser.ev(MEASURE), `Today ${W}`);
  });

  test(`a meeting at ${W}: type steps, nothing pushed out, no bars at rest`, { timeout: 240000 }, async () => {
    const h = await harness();
    await size(h, W);
    // Through the Meetings room (Past, then the meeting), as a person goes: the note itself opens as a note.
    const side = await h.browser.ev(`(() => { const b = [...document.querySelectorAll('.sidebar.left button, .sidebar.left a, aside button, aside a')].find((e) => e.innerText.trim().startsWith('Meetings')); if (!b) return false; b.click(); return true; })()`);
    if (!side) {
      await h.browser.ev(`[...document.querySelectorAll('.sidebar.left button, aside button')].find((e) => e.innerText.trim() === 'More')?.click()`);
      await sleep(500);
      await h.browser.ev(`[...document.querySelectorAll('[role=menuitem], .menu button')].find((e) => e.innerText.trim().startsWith('Meetings'))?.click()`);
    }
    assert.ok(await waitFor(h, `!!document.querySelector('.w2b-meetings, .w2b-meeting')`), 'Meetings answers');
    await h.browser.ev(`[...document.querySelectorAll('main button, main [role=tab]')].find((e) => e.innerText.trim().startsWith('Past'))?.click()`);
    await sleep(800);
    assert.ok(await waitFor(h, `[...document.querySelectorAll('main .trow')].some((e) => e.innerText.includes(${JSON.stringify(MEETING)}))`), 'the meeting lists under Past');
    await h.browser.ev(`[...document.querySelectorAll('main .trow')].find((e) => e.innerText.includes(${JSON.stringify(MEETING)})).click()`);
    await sleep(800);
    await h.browser.ev(`[...document.querySelectorAll('main button')].find((e) => e.innerText.trim() === 'Open')?.click()`);
    assert.ok(await waitFor(h, `!!document.querySelector('.w2b-meeting')`), 'the meeting page lands');
    await sleep(1200);
    await rest(h);
    judge(await h.browser.ev(MEASURE), `meeting ${W}`);
  });
}
