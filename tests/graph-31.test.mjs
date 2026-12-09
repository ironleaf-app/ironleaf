// node --test tests/graph-31.test.mjs - the 3.1 graph and notes leftovers (9 Dec 2026). The note's own graph
// reaches one to three steps out; the canvas reads its colours from the palette tokens; unlinked notes rest hidden
// unless asked for; a filter lights its notes; one title is named once; list previews never show a callout's
// marker; the repeated title line stays hidden under a lone caret; tab names fade, never cut.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const dir = mkdirSync(path.join(tmpdir(), `nv-graph-31-${process.pid}`), { recursive: true }) ?? path.join(tmpdir(), `nv-graph-31-${process.pid}`);
let B;
let NL;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/shared/brain-graph.ts'), platform: 'node', output: { file: path.join(dir, 'b.mjs'), format: 'esm' }, logLevel: 'silent' });
  B = await import(pathToFileURL(path.join(dir, 'b.mjs')).href);
  await build({ input: path.join(root, 'src/shared/notes-list.ts'), platform: 'node', output: { file: path.join(dir, 'n.mjs'), format: 'esm' }, logLevel: 'silent' });
  NL = await import(pathToFileURL(path.join(dir, 'n.mjs')).href);
});

const N = (id) => ({ id, title: id.split('/').pop().replace(/\.md$/, ''), mtime: Date.now() - 86400000 });
const L = (source, target) => ({ source, target });

test('the note’s own graph reaches one, two or three steps out', () => {
  // A chain: C - a - b - c - d
  const nodes = ['W/C.md', 'W/a.md', 'W/b.md', 'W/c.md', 'W/d.md'].map(N);
  const links = [L('W/C.md', 'W/a.md'), L('W/a.md', 'W/b.md'), L('W/b.md', 'W/c.md'), L('W/c.md', 'W/d.md')];
  const ids = (depth) => B.brainLocalLayout('W/C.md', nodes, links, Date.now(), undefined, depth).nodes.map((n) => n.id).sort();
  assert.deepEqual(ids(1), ['W/C.md', 'W/a.md']);
  assert.deepEqual(ids(2), ['W/C.md', 'W/a.md', 'W/b.md']);
  assert.deepEqual(ids(3), ['W/C.md', 'W/a.md', 'W/b.md', 'W/c.md']);
  assert.deepEqual(ids(undefined), ids(2), 'two steps by default');
  const three = B.brainLocalLayout('W/C.md', nodes, links, Date.now(), undefined, 3);
  const at = (id) => three.nodes.find((n) => n.id === id);
  assert.equal(at('W/c.md').hop, 2, 'the third step draws faint, as the second');
  assert.ok(Math.hypot(at('W/c.md').x, at('W/c.md').y) > Math.hypot(at('W/b.md').x, at('W/b.md').y), 'on a ring further out');
});

test('list previews never show a callout’s marker', () => {
  assert.equal(NL.plainSnippet('> [!note] The plan for May\n> more'), 'The plan for May');
  assert.equal(NL.plainSnippet('> [!tip]-\n> Keep it short.'), 'Keep it short.');
  assert.equal(NL.snippetForDisplay('[!note] Weekly wrap'), 'Weekly wrap');
  assert.equal(NL.snippetForDisplay('Plain words [!x] stay apart'), 'Plain words stay apart');
});

test('wiring: the canvas follows the theme, hides unlinked notes and names each title once', () => {
  const engine = read('src/renderer/src/lib/brain-engine.ts');
  assert.ok(engine.includes('readTone') && engine.includes("'--g31-canvas'") && engine.includes('MutationObserver'), 'colours come from the tokens, re-read on a theme change');
  assert.ok(engine.includes('setShowLoose') && engine.includes('setFilter'), 'unlinked notes and the filter switch from the legend');
  assert.ok(engine.includes('seenTitles'), 'one name once');
  assert.ok(engine.includes('frameNeighbourhood') && engine.includes('tapAgain'), 'a click frames the neighbourhood; a double-click still opens its note');
  const palettes = read('src/renderer/src/styles/palettes.css');
  assert.ok(palettes.includes('/* 3.1 graph tones') && palettes.includes('--g31-area-9'), 'the graph tones live in palettes.css');
  const view = read('src/renderer/src/components/BrainGraphView.tsx');
  assert.ok(view.includes('Show unlinked notes') && view.includes('Only notes with this tag') && view.includes('CHANGED_WINDOWS'), 'the legend filters');
  const panel = read('src/renderer/src/panels/NotePanels.tsx');
  assert.ok(panel.includes('Steps out') && panel.includes('depth={depth}'), 'the note’s own graph has its slider');
});

test('wiring: the hidden title stays hidden under the caret and tab names fade', () => {
  const live = read('src/renderer/src/editor/live-preview.ts');
  assert.ok(live.includes('repeatTitleCaret(ctx)') && live.includes('transactionFilter'), 'a lone caret is moved past the hidden title');
  const css = read('src/renderer/src/styles/premium-31-notes.css');
  assert.ok(css.includes('animation-timeline: scroll(self inline)') && css.includes('nv31-tab-fade'), 'a tab name fades only while it overflows');
});
