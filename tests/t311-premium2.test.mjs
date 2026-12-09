// node --test tests/t311-premium2.test.mjs — the premium polish, round 2 (3.1.1, 10 Dec 2026). A screenshot of a
// project at 1375 px: the tabs wrapped onto a second row, the "Your next" card ended in a tall hole beside a longer
// card, and the standing line slid under the window's top bar when scrolled. Fixed at the root, once each, and kept so:
// - a page's tabs keep one row: the ones that do not fit fold into a last More tab, the open tab always on the row;
// - the project head sticks with the standing line whole below the top bar, its background over the gutters, the
//   hero's shadow dropped while stuck;
// - the Overview's blocks sit in balanced columns at their own heights (no grid row stretching a short card), and a
//   column's foot block adds or gives back rows so the columns end together; the pairing gate leaves that flow alone;
// - the same flow and the same pill tabs on a person's page;
// - list rows, board cards and the Tasks numbers keep one shape on every row (fixed columns, one anatomy).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const CSS = 'src/renderer/src/styles/premium-31-premium2.css';

test('the round 2 sheet loads before kit.css, scoped under .app, on tokens', () => {
  const main = read('src/renderer/src/main.tsx');
  const at = main.indexOf("import './styles/premium-31-premium2.css';");
  assert.ok(at > 0 && at < main.indexOf("import './styles/kit.css';"), 'loaded, before kit.css');
  const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css), 'no colour literals');
  for (const m of css.matchAll(/font-size:\s*([^;]+);/g)) assert.match(m[1], /^var\(--fs-[a-z]+\)$/, `font sizes from the scale (${m[1]})`);
  for (const m of css.matchAll(/box-shadow:\s*([^;]+);/g)) assert.match(m[1], /^(none|var\(--[a-z0-9-]+\))$/, `shadows are tokens (${m[1]})`);
  for (const sel of css.matchAll(/(^|\})\s*([^{}@]+)\{/g)) {
    const s = sel[2].trim();
    if (!s || /^(from|to|\d)/.test(s)) continue;
    const flat = s.replace(/\([^()]*(\([^()]*\))?[^()]*\)/g, '()');
    for (const one of flat.split(',')) assert.ok(one.trim().startsWith('.app'), `scoped under .app so it holds whatever the order (${one.trim()})`);
  }
});

test('a page’s tabs keep one row: the rest fold into More, the open tab always shows', () => {
  const src = read('src/renderer/src/components/PageTabs.tsx');
  assert.ok(src.includes("className={`pt-tab pt-more${folded ? '' : ' is-over'}`}"), 'a last More tab');
  assert.ok(src.includes('aria-haspopup="menu"') && src.includes('openMenu('), 'More opens a menu of the folded tabs');
  assert.ok(src.includes('const at = tabs.findIndex((t) => t.id === active);') && src.includes('const keep = new Set<number>(at >= 0 ? [at] : []);'), 'the open tab is kept on the row');
  const tabsCss = read('src/renderer/src/styles/page-tabs.css');
  assert.match(tabsCss, /\.pt-bar\[role="tablist"\] > \.pt-tab\.is-over \{ position: absolute;[^}]*visibility: hidden;/, 'a folded tab is measured, unseen and out of the flow');
  const proj = read('src/renderer/src/styles/premium-31-project.css');
  const bar = proj.match(/\.pj-stickhead \.pt-bar\[role='tablist'\] \{([^}]*)\}/)?.[1] ?? assert.fail('the project bar rule');
  assert.ok(bar.includes('flex-wrap: nowrap') && !bar.includes('flex-wrap: wrap'), 'the project tabs never wrap to a second row');
});

test('the project head: the standing line whole under the top bar, nothing showing beside it', () => {
  const page = read('src/renderer/src/views/ProjectPage.tsx');
  assert.ok(page.includes("head.style.setProperty('--pj-stick-y'"), 'the standing line’s own offset is measured');
  const css = read(CSS);
  assert.match(css, /\.pj-stickhead:has\(> \.nv-hero\[data-look='31'\]\) \{ top: calc\(var\(--space-2\) - var\(--pj-stick-y/, 'the head sticks a step below the top bar');
  assert.match(css, /\.app \.pj-stickhead::before \{[^}]*inset: 0 -100vw;[^}]*background: var\(--bg\);/, 'its background covers the gutters');
  assert.match(css, /@container scroll-state\(stuck: top\) \{[^}]*box-shadow: none;/, 'stuck, the hero drops its shadow');
});

test('the Overview: balanced columns at the blocks’ own heights, feet that fill, the pairing gate stands aside', () => {
  const m = read('src/renderer/src/views/project/ovMasonry.ts');
  assert.ok(m.includes('c = ends.indexOf(Math.min(...ends));'), 'each block drops into the shortest column');
  assert.ok(m.includes("b.style.gridRow = `${ends[c] + 1} / span ${n}`;"), 'placed at its own height');
  assert.ok(m.includes('const target = Math.max(0, ...cols.map(lowest));'), 'the columns aim at one end');
  assert.ok(m.includes('const budget = useRef(8);'), 'a bound on re-measuring, so it never flaps');
  const t = read('src/renderer/src/views/project/ProjectTabs87.tsx');
  assert.ok(t.includes('useOvMasonry(ovRef, shown, dataKey)'), 'the project Overview flows');
  for (const k of ['next', 'waiting', 'dates', 'updates', 'decisions', 'risks']) assert.ok(t.includes(`extra('${k}'`), `${k} can fill its column`);
  assert.ok(read('src/renderer/src/views/PersonPage.tsx').includes('useOvMasonry(ppOv'), 'a person’s Overview flows');
  const pairing = read('src/renderer/src/lib/pairing.ts');
  assert.ok(pairing.includes("if (c.dataset.masonry === '1') {"), 'the pairing gate never stacks a balanced flow');
  const css = read(CSS);
  assert.match(css, /\.pj-ov\.pj-ov\[data-masonry='1'\] \{\s*grid-auto-rows: var\(--space-1\);\s*row-gap: 0;\s*align-items: start;/, 'blocks keep their own heights');
});

test('one shape on every row: list columns, board card feet, the Tasks numbers', () => {
  const css = read(CSS);
  assert.match(css, /\.trow\.pj-row31 > \.meta \{ flex: none; min-width: 15rem; text-align: right; \}/, 'the count in its own column');
  assert.match(css, /\.trow\.pj-row31 > :is\(\.pj-ring, \.gtile\) \{ flex: none; width: 2\.125rem;/, 'ring and tile share one slot, so names share one edge');
  assert.match(css, /\.pj-row31-next \{ white-space: normal;/, 'a long next step wraps whole, never cut mid-word');
  assert.match(css, /\.bcard\.pj-b31 \.tags \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto;/, 'due day left, count right on every card');
  assert.match(css, /\.tk31-stat \{ flex-direction: column; flex-wrap: nowrap;/, 'the number over its words on every tile');
});
