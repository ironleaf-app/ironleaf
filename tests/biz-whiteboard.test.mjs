// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/biz-whiteboard.test.mjs — unit & regression tests for the whiteboard:
// 12 shapes + rotated anchors, JSON Canvas compatibility & unknown-field preservation,
// single applyChange(board, op), tables, frames & present ordering, all 14 templates + previews,
// workshop dot voting / sorting / tidying / pinned comments, paste-list-to-stickies,
// SVG & PDF export (whole board, frame, selection), 1,500-item viewport culling, and UI rules.

import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'il-biz-whiteboard-'));

let M; // model.ts
let S; // shapes.ts
let O; // ops.ts
let T; // templates.ts
let V; // viewport.ts
let E; // export.ts
let PC; // project-canvas.ts
let INK; // ink.ts
let SM; // smartOps.ts
let G; // geometry.ts

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const one = async (rel, out) => {
    await build({
      input: path.join(root, rel),
      platform: 'node',
      output: { file: path.join(work, out), format: 'esm' },
      logLevel: 'silent',
    });
    return import(pathToFileURL(path.join(work, out)).href);
  };
  M = await one('src/renderer/src/views/canvas/whiteboard/model.ts', 'model.mjs');
  S = await one('src/renderer/src/views/canvas/whiteboard/shapes.ts', 'shapes.mjs');
  O = await one('src/renderer/src/views/canvas/whiteboard/ops.ts', 'ops.mjs');
  T = await one('src/renderer/src/views/canvas/whiteboard/templates.ts', 'templates.mjs');
  V = await one('src/renderer/src/views/canvas/whiteboard/viewport.ts', 'viewport.mjs');
  E = await one('src/renderer/src/views/canvas/whiteboard/export.ts', 'export.mjs');
  PC = await one('src/shared/project-canvas.ts', 'pc.mjs');
  INK = await one('src/renderer/src/views/canvas/ink.ts', 'ink.mjs');
  SM = await one('src/renderer/src/views/canvas/whiteboard/smartOps.ts', 'smartOps.mjs');
  G = await one('src/renderer/src/views/canvas/geometry.ts', 'geometry.mjs');
});

after(() => rmSync(work, { recursive: true, force: true }));

test('all 12 shapes build valid SVG paths, text insets, and rotated side anchors', () => {
  const expected = [
    'rectangle',
    'rounded',
    'circle',
    'diamond',
    'triangle',
    'pill',
    'hexagon',
    'parallelogram',
    'cylinder',
    'speech-bubble',
    'star',
    'arrow',
  ];
  assert.deepEqual(
    S.SHAPE_LIST.map((s) => s.kind),
    expected,
  );
  for (const kind of expected) {
    const geom = S.shapeGeometry(kind, 220, 140);
    assert.ok(geom.body.startsWith('M '), `${kind} path starts with M`);
    assert.ok(geom.body.endsWith('Z'), `${kind} path closes`);
    assert.ok(geom.inset.left >= 0 && geom.inset.left < 0.4);
    assert.ok(geom.inset.top >= 0 && geom.inset.top < 0.4);
  }
  assert.ok(S.shapeGeometry('cylinder', 160, 180).detail, 'cylinder draws top ellipse rim');

  // 90-degree clockwise rotation maps top anchor to right anchor.
  const box = { x: 100, y: 100, width: 100, height: 100 };
  const rotTop = S.shapeAnchor(box, 'top', 90, 'rectangle');
  assert.ok(Math.abs(rotTop.x - 200) < 0.01 && Math.abs(rotTop.y - 150) < 0.01);
});

test('JSON Canvas round-trip preserves standard kinds, ironleaf metadata, and unknown third-party fields', () => {
  const shape = M.createShapeNode('sh1', 'diamond', { x: 40, y: 60, width: 180, height: 140 }, { text: 'Approved?', fill: '3', stroke: '2', textSize: 'l', textAlign: 'centre', rotation: 15 });
  const extraShape = { ...shape, customPluginFlag: 'keep-me', ironleaf: { ...shape.ironleaf, customExtra: 42 } };
  const frame = M.createFrameNode('fr1', 'Section A', { x: 0, y: 0, width: 500, height: 400 }, { order: 1, color: '5' });
  const edge = {
    id: 'e1',
    fromNode: 'sh1',
    toNode: 'fr1',
    fromSide: 'right',
    toSide: 'left',
    toEnd: 'none',
    ironleaf: { line: 'elbow', dashed: true, fromEnd: 'dot', toEnd: 'arrow' },
    foreignEdgeKey: 'survives',
  };
  const board = {
    nodes: [frame, extraShape],
    edges: [edge],
    foreignBoardKey: { nested: true },
  };

  const saved = JSON.stringify(board, null, '\t');
  const read = PC.readBoardText(saved);
  assert.equal(read.damaged, false);
  assert.deepEqual(read.board.foreignBoardKey, { nested: true });
  assert.equal(read.board.nodes[1].type, 'text', 'shape stays a valid JSON Canvas text node');
  assert.equal(read.board.nodes[1].customPluginFlag, 'keep-me');
  assert.equal(read.board.edges[0].foreignEdgeKey, 'survives');

  // Updating through applyChange preserves unknown fields too.
  const updated = O.applyChange(read.board, {
    type: 'update-nodes',
    patches: [{ id: 'sh1', ironleaf: { fill: '4' } }],
  });
  assert.deepEqual(updated.foreignBoardKey, { nested: true });
  assert.equal(updated.nodes[1].customPluginFlag, 'keep-me');
  assert.equal(updated.nodes[1].ironleaf.customExtra, 42);
  assert.equal(updated.nodes[1].ironleaf.fill, '4');
  assert.equal(M.edgeEndOf(updated.edges[0], 'from'), 'dot');
  assert.equal(M.edgeEndOf(updated.edges[0], 'to'), 'arrow');
  assert.equal(M.edgeLineStyle(updated.edges[0]), 'elbow');
  assert.equal(M.edgeIsDashed(updated.edges[0]), true);
});

test('tables add/remove rows and columns, edit cells, and keep Markdown text in sync', () => {
  const tbl = M.createTableNode('t1', { x: 20, y: 20 }, [
    ['Topic', 'Owner'],
    ['Budget', 'Alex'],
  ]);
  assert.equal(tbl.type, 'text');
  assert.ok(tbl.text.includes('| Topic | Owner |'));

  let board = { nodes: [tbl], edges: [] };
  board = O.applyChange(board, { type: 'table-edit', id: 't1', action: 'add-row' });
  board = O.applyChange(board, { type: 'table-edit', id: 't1', action: 'set-cell', row: 2, col: 0, value: 'Timeline' });
  board = O.applyChange(board, { type: 'table-edit', id: 't1', action: 'add-col' });
  board = O.applyChange(board, { type: 'table-edit', id: 't1', action: 'set-cell', row: 0, col: 2, value: 'Status' });

  const after = board.nodes[0];
  assert.equal(after.ironleaf.table.rows.length, 3);
  assert.equal(after.ironleaf.table.rows[0].length, 3);
  assert.equal(after.ironleaf.table.rows[2][0], 'Timeline');
  assert.ok(after.text.includes('| Topic | Owner | Status |'));
  assert.ok(after.text.includes('| Timeline |'));

  // Remove down to minimum 1x1 never crashes.
  for (let i = 0; i < 5; i++) {
    board = O.applyChange(board, { type: 'table-edit', id: 't1', action: 'remove-row' });
    board = O.applyChange(board, { type: 'table-edit', id: 't1', action: 'remove-col' });
  }
  assert.equal(board.nodes[0].ironleaf.table.rows.length, 1);
  assert.equal(board.nodes[0].ironleaf.table.rows[0].length, 1);
});

test('frames carry nodes and spot comments inside them, and order cleanly for Present mode', () => {
  const f2 = M.createFrameNode('f2', 'Second', { x: 600, y: 0, width: 400, height: 300 }, { order: 2 });
  const f1 = M.createFrameNode('f1', 'First', { x: 0, y: 0, width: 400, height: 300 }, { order: 1 });
  const inside = M.createShapeNode('n1', 'rounded', { x: 50, y: 50, width: 120, height: 80 }, { text: 'Inside' });
  const outside = M.createShapeNode('n2', 'rounded', { x: 700, y: 50, width: 120, height: 80 }, { text: 'Outside' });
  const spotIn = { id: 'c1', x: 100, y: 120, author: 'Sam', createdAt: '2026-12-11T00:00:00Z', text: 'Check this', replies: [] };
  const spotOut = { id: 'c2', x: 800, y: 120, author: 'Sam', createdAt: '2026-12-11T00:00:00Z', text: 'Over here', replies: [] };

  let board = { nodes: [f2, f1, inside, outside], edges: [], ironleaf: { comments: [spotIn, spotOut] } };
  assert.deepEqual(
    M.framesInOrder(board).map((f) => f.id),
    ['f1', 'f2'],
  );

  const contained = M.nodesInsideFrame(board.nodes, f1);
  assert.deepEqual(
    contained.map((n) => n.id),
    ['n1'],
  );
  const cIn = M.commentsInsideFrame(board.ironleaf.comments, f1);
  assert.deepEqual(
    cIn.map((c) => c.id),
    ['c1'],
  );

  board = O.applyChange(board, {
    type: 'move-nodes',
    shifts: [
      { id: 'f1', dx: 100, dy: 40 },
      { id: 'n1', dx: 100, dy: 40 },
    ],
    commentShifts: [{ id: 'c1', dx: 100, dy: 40 }],
  });
  assert.equal(board.nodes.find((n) => n.id === 'n1').x, 150);
  assert.equal(board.ironleaf.comments.find((c) => c.id === 'c1').x, 200);
  assert.equal(board.ironleaf.comments.find((c) => c.id === 'c2').x, 800);
});

test('all 14 required templates build valid boards, previews, and apply cleanly', () => {
  const required = [
    'Brainstorm',
    'Retrospective',
    'Flowchart',
    'Process with lanes',
    'Org chart',
    'Mind map',
    'Customer journey',
    'SWOT',
    'Kanban',
    'Project timeline',
    'Meeting agenda',
    'Decision matrix',
    'Floor plan',
    'Weekly plan',
  ];
  assert.equal(T.WHITEBOARD_TEMPLATES.length, 14);
  assert.deepEqual(
    T.WHITEBOARD_TEMPLATES.map((t) => t.name),
    required,
  );

  let seq = 0;
  const makeId = () => `id-${++seq}`;
  for (const tpl of T.WHITEBOARD_TEMPLATES) {
    const built = tpl.build(makeId);
    assert.ok(built.nodes.length >= 4, `${tpl.name} has meaningful content`);
    const ids = new Set(built.nodes.map((n) => n.id));
    assert.equal(ids.size, built.nodes.length, `${tpl.name} has unique node IDs`);
    for (const e of built.edges) {
      assert.ok(ids.has(e.fromNode) && ids.has(e.toNode), `${tpl.name} edges reference existing nodes`);
    }
    const pv = T.templatePreview(tpl);
    assert.ok(pv.viewBox.split(' ').length === 4);
    assert.ok(pv.items.length === built.nodes.length);
  }

  // Insert template beside existing content without replacing it.
  const start = { nodes: [M.createShapeNode('existing', 'rectangle', { x: 0, y: 0, width: 200, height: 100 })], edges: [] };
  const built = T.templateById('swot').build(makeId);
  const appended = O.applyChange(start, { type: 'apply-template', nodes: built.nodes, edges: built.edges, replace: false, templateId: 'swot' });
  assert.equal(appended.nodes.length, 1 + built.nodes.length);
  const minIncomingX = Math.min(...appended.nodes.slice(1).map((n) => n.x));
  assert.ok(minIncomingX >= 300, 'template placed cleanly to the right of existing content');
});

test('workshop tools: dot voting (hide/reveal/limit), sorting stickies, tidying, and pinned comments with @mentions', () => {
  const s1 = { id: 's1', type: 'text', text: 'Idea A', x: 300, y: 20, width: 200, height: 140, color: '5', nvSticky: true };
  const s2 = { id: 's2', type: 'text', text: 'Idea B', x: 10, y: 40, width: 200, height: 140, color: '1', nvSticky: true };
  const s3 = { id: 's3', type: 'text', text: 'Idea C', x: 160, y: 10, width: 200, height: 140, color: '5', nvSticky: true };
  let board = { nodes: [s1, s2, s3], edges: [] };

  // Start hidden voting with 2 votes per person.
  board = O.applyChange(board, { type: 'voting', action: 'start', limit: 2, hidden: true });
  board = O.applyChange(board, { type: 'voting', action: 'vote', nodeId: 's3', voter: 'Alex' });
  board = O.applyChange(board, { type: 'voting', action: 'vote', nodeId: 's3', voter: 'Alex' });
  // 3rd vote exceeds limit and is ignored.
  board = O.applyChange(board, { type: 'voting', action: 'vote', nodeId: 's1', voter: 'Alex' });
  assert.equal(M.votesUsedBy(board.ironleaf.voting, 'Alex'), 2);
  assert.equal(M.votesForNode(board.ironleaf.voting, 's3'), 2);
  assert.equal(M.votesForNode(board.ironleaf.voting, 's1'), 0);
  assert.equal(board.ironleaf.voting.hidden, true);

  // Another voter votes on s1, then reveal.
  board = O.applyChange(board, { type: 'voting', action: 'vote', nodeId: 's1', voter: 'Sam' });
  board = O.applyChange(board, { type: 'voting', action: 'reveal' });
  assert.equal(board.ironleaf.voting.hidden, false);

  // Sort by votes puts s3 (2 votes) first (top-left), s1 (1 vote) second (top-right), s2 (0 votes) on the next row.
  const byVotes = O.applyChange(board, O.sortStickiesByVotesOp(board, new Set()));
  const posOf = (id) => byVotes.nodes.find((n) => n.id === id);
  assert.ok(posOf('s3').x < posOf('s1').x && posOf('s3').y === posOf('s1').y);
  assert.ok(posOf('s2').y > posOf('s1').y);

  // Sort by colour groups colour '1' before colour '5'.
  const byCol = O.applyChange(board, O.sortStickiesByColourOp(board, new Set()));
  assert.ok(byCol.nodes.find((n) => n.id === 's2').x < byCol.nodes.find((n) => n.id === 's1').x);
  assert.equal(byCol.nodes.find((n) => n.id === 's1').x, byCol.nodes.find((n) => n.id === 's3').x);

  // Tidy into grid aligns items onto clean grid rows and columns.
  const tidied = O.applyChange(board, O.tidyIntoGridOp(board, new Set(['s1', 's2', 's3'])));
  assert.equal(tidied.nodes.find((n) => n.id === 's3').y, tidied.nodes.find((n) => n.id === 's1').y);
  assert.equal(tidied.nodes.find((n) => n.id === 's2').x, tidied.nodes.find((n) => n.id === 's3').x);

  // Pinned comments: add, reply, @mentions, resolve, reopen, delete node cleans pinned comment.
  board = O.applyChange(board, {
    type: 'comment',
    action: 'add',
    comment: { id: 'c1', nodeId: 's1', x: 500, y: 20, author: 'Alex', createdAt: '2026-12-11T01:00:00Z', text: 'Ping @Sam on this', replies: [] },
  });
  board = O.applyChange(board, {
    type: 'comment',
    action: 'reply',
    id: 'c1',
    reply: { id: 'r1', author: 'Sam', createdAt: '2026-12-11T01:05:00Z', text: 'Sounds good @Alex' },
  });
  assert.deepEqual(M.extractMentions(board.ironleaf.comments[0].text), ['Sam']);
  assert.equal(board.ironleaf.comments[0].replies.length, 1);

  board = O.applyChange(board, { type: 'comment', action: 'resolve', id: 'c1', now: '2026-12-11T02:00:00Z' });
  assert.equal(board.ironleaf.comments[0].resolved, true);
  board = O.applyChange(board, { type: 'comment', action: 'reopen', id: 'c1' });
  assert.equal(board.ironleaf.comments[0].resolved, false);

  // Deleting node s1 removes its pinned comment & vote entries cleanly.
  board = O.applyChange(board, { type: 'remove-nodes', ids: ['s1'] });
  assert.equal(board.ironleaf.comments.length, 0);
  assert.equal(board.ironleaf.voting.votes.s1, undefined);
});

test('pasting a list turns each line into a sticky note; prose/tables/URLs stay single cards', () => {
  assert.deepEqual(M.parsePastedList('- First idea\n- Second idea\n- [ ] Third idea'), ['First idea', 'Second idea', 'Third idea']);
  assert.deepEqual(M.parsePastedList('1. Plan\n2. Build\n3. Ship'), ['Plan', 'Build', 'Ship']);
  assert.equal(M.parsePastedList('Just one line'), null);
  assert.equal(M.parsePastedList('```js\nconst a = 1;\nconst b = 2;\n```'), null);
  assert.equal(M.parsePastedList('| A | B |\n| --- | --- |\n| 1 | 2 |'), null);

  let i = 0;
  const stickies = M.pastedStickies(['One', 'Two', 'Three', 'Four'], { x: 400, y: 300 }, () => `p${++i}`, '3');
  assert.equal(stickies.length, 4);
  assert.ok(stickies.every((s) => s.nvSticky === true && s.color === '3'));
});

test('export generates standalone SVG and print-ready PDF HTML for whole board, frame, and selection', () => {
  let seq = 0;
  const built = T.templateById('flowchart').build(() => `ex-${++seq}`);
  const stroke = INK.strokeNode('ink-1', 'pen', 4, [[40, 40], [90, 70], [140, 50]], '1');
  const board = { nodes: [...built.nodes, stroke], edges: built.edges };
  const frame = board.nodes.find(M.isFrame);

  const whole = E.boardToSvg(board, { scope: 'all', palette: E.LIGHT_FALLBACK_PALETTE, background: 'theme' });
  assert.ok(whole.svg.includes('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(whole.svg.includes('Quote') && whole.svg.includes('request'));
  assert.ok(whole.svg.includes('Over') && whole.svg.includes('$5,000?'));
  assert.ok(whole.svg.includes('id="il-arrow"'));
  assert.ok(whole.svg.includes('id="il-dot"'));

  const byFrame = E.boardToSvg(board, { scope: 'frame', frameId: frame.id, palette: E.LIGHT_FALLBACK_PALETTE, background: 'white' });
  assert.ok(byFrame.svg.includes('Quote approval flow'));

  // White background (including PDF export) must always use dark ink even when the app is in Dark mode.
  const darkPalette = { ...E.LIGHT_FALLBACK_PALETTE, bg: '#151922', surface: '#1d222e', text: '#edf0f5' };
  const pdfSlice = E.boardToSvg(board, { scope: 'frame', frameId: frame.id, palette: darkPalette, background: 'white' });
  assert.ok(pdfSlice.svg.includes(E.LIGHT_FALLBACK_PALETTE.text), 'white export uses dark ink text');
  assert.equal(pdfSlice.svg.includes('#edf0f5'), false, 'dark-mode light text never lands on white paper');

  const pickedId = board.nodes[2].id;
  const bySelection = E.boardToSvg(board, { scope: 'selection', selectedIds: new Set([pickedId]), palette: E.LIGHT_FALLBACK_PALETTE, background: 'transparent' });
  assert.ok(bySelection.width < whole.width);

  const html = E.exportPdfHtml('Flowchart', [{ label: 'Frame 1', ...byFrame }]);
  assert.ok(html.includes('<!DOCTYPE html>') && html.includes('@page') && html.includes('Frame 1'));
});

test('viewport culling handles 1,600+ items smoothly and renders only what is on screen', () => {
  const nodes = [];
  const edges = [];
  for (let i = 0; i < 1600; i++) {
    const col = i % 40;
    const row = Math.floor(i / 40);
    nodes.push({
      id: `n${i}`,
      type: 'text',
      text: `Item ${i}`,
      x: col * 300,
      y: row * 220,
      width: 220,
      height: 140,
      color: String((i % 6) + 1),
      nvSticky: true,
    });
    if (i > 0 && i % 4 === 0) {
      edges.push({ id: `e${i}`, fromNode: `n${i - 1}`, toNode: `n${i}` });
    }
  }
  const board = { nodes, edges };
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const seen = { x: 0, y: 0, width: 1200, height: 800 };

  const t0 = performance.now();
  const vis = V.visibleBoard(board, byId, seen, new Set());
  const elapsed = performance.now() - t0;

  assert.ok(vis.cards.length > 0 && vis.cards.length < 40, `culled 1,600 nodes down to ${vis.cards.length}`);
  assert.ok(vis.edges.length < 25, `culled 400 edges down to ${vis.edges.length}`);
  assert.ok(elapsed < 40, `viewport cull completed in ${elapsed.toFixed(2)} ms`);
});

test('findability, CSS tokens, and house rules hold across all new whiteboard files', () => {
  const commands = readFileSync(path.join(root, 'src/renderer/src/state/commands.ts'), 'utf8');
  assert.ok(commands.includes("id: 'new-whiteboard'"), 'New whiteboard command registered');
  for (const word of ['whiteboard', 'canvas', 'board', 'draw', 'brainstorm', 'diagram', 'flowchart', 'sticky']) {
    assert.ok(commands.includes(word), `Ctrl+K keywords include "${word}"`);
  }
  const noteTypes = readFileSync(path.join(root, 'src/renderer/src/state/noteTypes.ts'), 'utf8');
  assert.ok(noteTypes.includes("label: 'New whiteboard…'") && noteTypes.includes("label: 'New canvas'"));

  const css = readFileSync(path.join(root, 'src/renderer/src/styles/biz-white.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal([...css.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/g)].length, 0, 'no colour literals in biz-white.css');
  assert.equal([...css.matchAll(/!important/g)].length, 0, 'no !important in biz-white.css');
  const rawSpacing = [...css.matchAll(/\b(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*([^;}]*)/g)].filter((m) =>
    /(?<![\w.-])(?:\d*\.)?[1-9]\d*(?:\.\d+)?px\b/.test(m[1]),
  );
  assert.equal(rawSpacing.length, 0, 'no raw px spacing in biz-white.css');
  const rawShadows = [...css.matchAll(/\bbox-shadow\s*:\s*([^;}]*)/g)].filter((m) => !/^\s*(?:none|var\(--[\w-]+\)\s*)$/.test(m[1]));
  assert.equal(rawShadows.length, 0, 'no raw box-shadow in biz-white.css');
  assert.ok(css.includes('prefers-reduced-motion: reduce'), 'prefers-reduced-motion honoured');
  assert.ok(css.includes('.wb-empty-card') && css.includes('padding: var(--space-5)'), 'empty-canvas hint card padded');

  // Check new TSX files for clickable div/span/li without role and display .toUpperCase().
  const wbDir = path.join(root, 'src/renderer/src/views/canvas/whiteboard');
  for (const file of readdirSync(wbDir).filter((f) => f.endsWith('.tsx'))) {
    const src = readFileSync(path.join(wbDir, file), 'utf8');
    assert.equal(src.includes('.toUpperCase('), false, `${file} never uses toUpperCase() for display`);
    const badClicks = [...src.matchAll(/<(?:div|span|li)\b((?:[^>"'{}]|"[^"]*"|'[^']*'|\{[^{}]*\})*?)\bonClick=/g)].filter((m) => !/\brole=/.test(m[1]));
    assert.equal(badClicks.length, 0, `${file} has no clickable div/span/li without role`);
  }
});

test('second-pass polish: template picker, calm previews, non-software copy, tight tables, dashboard gating, and mouse/keyboard rules', () => {
  // 1. Template picker: dedicated scroll container, natural row height, no category badge on cards, name box focused on open.
  const tplDlg = readFileSync(path.join(root, 'src/renderer/src/views/canvas/whiteboard/TemplateDialog.tsx'), 'utf8');
  assert.ok(tplDlg.includes('wb-tpl-scroll'), 'template picker uses dedicated scroll wrapper');
  assert.equal(tplDlg.includes('"wb-tpl-cat"') || tplDlg.includes('{tpl.category}'), false, 'category word dropped from template cards');
  assert.ok(tplDlg.includes('nameInputRef.current') && tplDlg.includes('focusTarget?.focus()'), 'name box receives focus after showModal');

  // 2. Colourful true previews drawn from the real templates (frames, shapes, stickies carry template colours).
  let colouredShapes = 0;
  let colouredFrames = 0;
  for (const tpl of T.WHITEBOARD_TEMPLATES) {
    const pv = T.templatePreview(tpl);
    assert.ok(pv.items.length >= 4, `${tpl.name} preview renders real items`);
    for (const item of pv.items) {
      if (item.kind === 'shape' && item.color) colouredShapes++;
      if (item.kind === 'frame' && item.color) colouredFrames++;
    }
  }
  assert.ok(colouredShapes >= 10, 'shape previews keep their real template colours');
  assert.ok(colouredFrames >= 10, 'frame previews keep their real template colours');

  // 3. Universal non-software copy across all 14 templates and tight row-fitted table heights.
  const bannedJargon = [
    /acceptance checks?/i,
    /sprint scope/i,
    /seed script/i,
    /test environment/i,
    /stand-?ups?/i,
    /\bbacklog\b/i,
    /viewport culling/i,
    /release notes/i,
    /IT delays/i,
    /tool fatigue/i,
    /playbook/i,
    /stakeholders/i,
  ];
  let seq = 0;
  for (const tpl of T.WHITEBOARD_TEMPLATES) {
    const built = tpl.build(() => `chk-${++seq}`);
    const allWords = [tpl.summary, ...built.nodes.map((n) => `${n.label ?? ''} ${n.text ?? ''}`)].join('\n');
    for (const re of bannedJargon) {
      assert.equal(re.test(allWords), false, `${tpl.name} avoids software jargon matching ${re}`);
    }
    for (const n of built.nodes.filter(M.isTable)) {
      const rows = n.ironleaf.table.rows;
      const expected = M.estimateTableHeight(rows, n.width);
      assert.equal(n.height, expected, `${tpl.name} table height hugs its ${rows.length} rows (${n.height} === ${expected})`);
      assert.ok(n.height <= rows.length * 52 + 16, `${tpl.name} table has no empty bottom band`);
    }
  }

  // 4. Dashboard gating: View dashboard only for real dashboards, never plain whiteboards.
  assert.equal(M.isDashboardBoard('Whiteboard.canvas', { nodes: [], edges: [] }), false);
  assert.equal(M.isDashboardBoard('Notes/Weekly plan.canvas', { nodes: [M.createShapeNode('a', 'rounded', { x: 0, y: 0, width: 120, height: 80 })], edges: [] }), false);
  assert.equal(M.isDashboardBoard('Dashboards/Overview.canvas', { nodes: [], edges: [] }), true);
  assert.equal(M.isDashboardBoard('Team.canvas', { dashboardLayout: 'briefing', nodes: [], edges: [] }), true);
  assert.equal(M.isDashboardBoard('Team.canvas', { nodes: [{ id: 'd1', type: 'text', text: '', x: 0, y: 0, width: 300, height: 200, dashboardSource: { kind: 'folder', value: 'Projects' } }], edges: [] }), true);

  // 5. Frame child expansion for copy/duplicate/drag.
  const fr = M.createFrameNode('fr', 'Section', { x: 0, y: 0, width: 400, height: 300 });
  const child = M.createShapeNode('ch', 'rounded', { x: 40, y: 40, width: 120, height: 80 });
  const lockedChild = { ...M.createShapeNode('lk', 'rounded', { x: 180, y: 40, width: 120, height: 80 }), nvLocked: true };
  const outside = M.createShapeNode('out', 'rounded', { x: 500, y: 40, width: 120, height: 80 });
  const expanded = M.expandWithFrameChildren([fr, child, lockedChild, outside], ['fr'], false);
  assert.deepEqual([...expanded].sort(), ['ch', 'fr']);

  // 6. CanvasView, TableCard, ShapeCard, StickyFit, KeyboardHelp, and CSS rules.
  const cv = readFileSync(path.join(root, 'src/renderer/src/views/CanvasView.tsx'), 'utf8');
  const css = readFileSync(path.join(root, 'src/renderer/src/styles/biz-white.css'), 'utf8');
  const tableSrc = readFileSync(path.join(root, 'src/renderer/src/views/canvas/whiteboard/TableCard.tsx'), 'utf8');
  const shapeSrc = readFileSync(path.join(root, 'src/renderer/src/views/canvas/whiteboard/ShapeCard.tsx'), 'utf8');
  const keysSrc = readFileSync(path.join(root, 'src/renderer/src/views/canvas/whiteboard/KeyboardHelpDialog.tsx'), 'utf8');

  assert.ok(cv.includes('wb-head-bar') && cv.includes('commitBoardRename'), 'slim 48px board bar with click-to-rename');
  assert.ok(cv.includes('<PageHead') && css.includes('.nv-page-head.nv-page-head.wb-head-bar') && css.includes('min-height: 48px'), 'slim 48px board bar uses PageHead with wb-head-bar class');
  assert.ok(cv.includes('isDashboardBoard(path, board)') && cv.includes("label: 'Dashboard view'"), 'Dashboard view gated to dashboards only');
  assert.ok(cv.includes('nv.wb.navHintSeen') && !cv.includes('w4b-cv-hint'), 'nav hint shown once ever without permanent overlay');
  assert.ok(cv.includes('KeyboardHelpDialog') && cv.includes("label: 'Keyboard help'"), 'Keyboard help in More menu and dialog');
  assert.ok(cv.includes('wb-zoom-panel') && cv.includes('wb-minimap-slot'), 'single clean foldable minimap panel');
  assert.ok(cv.includes('window.nv.waveB.addTask') && !cv.includes('window.nv.capture.save'), 'stickies-to-tasks uses main-window waveB.addTask');
  assert.ok(cv.includes('structuredClone(n)'), 'cloneCards deep-clones ironleaf data');
  assert.ok(cv.includes('flushPendingEdit'), 'inline text edits flush cleanly before tool switches');
  assert.ok(tableSrc.includes('<textarea') && tableSrc.includes('wb-table-grip'), 'table cells wrap in textareas and have a drag grip');
  assert.ok(shapeSrc.includes('MIN_FIT_PX') && css.includes('.wb-sticky-fit'), 'shape and sticky text wrap then shrink');
  assert.ok(keysSrc.includes('Space + drag') && keysSrc.includes('Ctrl + D'), 'keyboard help lists navigation and editing shortcuts');
  assert.ok(css.includes('field-sizing: content'), 'frame labels, board title rename, and table cells use field-sizing: content');
  assert.ok(css.includes('grid-auto-rows: max-content'), 'template grid rows keep natural height');
  assert.ok(css.includes('vector-effect: non-scaling-stroke'), 'preview strokes stay crisp and thin');
  assert.ok(css.includes('top: -54px'), 'rotate handle clears top connector port');
  assert.ok(css.includes('@container canvas (max-width: 1040px)'), 'compact responsive toolbar at 1000 px');
  assert.ok(css.includes('@container wb-view (max-width: 1040px)'), 'responsive icon-only dock at 1000 px');
  assert.ok(!cv.includes('history.current.undo.length > 200'), 'undo stack is unlimited');
  assert.ok(cv.includes('<LayersPanel') && cv.includes('saveBoardAsTemplate') && cv.includes('groupStickiesByTheme'), 'layers, saved templates and on-demand AI grouping wired');
  assert.ok(tplDlg.includes("'My templates'") && tplDlg.includes('boardPreview('), 'saved user boards appear under My templates with live SVG previews');
});

test('whiteboard power workflows: copy/paste style, Tab sticky, Alt+Arrow flowchart, mind-map branching, step layers, clean L-elbows, and AI theme clustering', () => {
  let seq = 0;
  const id = () => `s-${++seq}`;

  // 1. Copy style and paste style across shapes & stickies.
  const srcShape = M.createShapeNode('sh-src', 'rounded', { x: 0, y: 0, width: 180, height: 80 }, { fill: '4', fillMode: 'solid', stroke: '4', textSize: 'l', textAlign: 'left' });
  const dstShape = M.createShapeNode('sh-dst', 'diamond', { x: 240, y: 0, width: 160, height: 120 }, { fill: '1', fillMode: 'soft', stroke: '1' });
  const style = SM.extractNodeStyle(srcShape);
  let board = { nodes: [srcShape, dstShape], edges: [] };
  board = O.applyChange(board, SM.pasteNodeStyleOp([dstShape], style));
  const styled = board.nodes.find((n) => n.id === 'sh-dst');
  assert.equal(styled.ironleaf.fill, '4');
  assert.equal(styled.ironleaf.fillMode, 'solid');
  assert.equal(styled.ironleaf.textSize, 'l');

  // 2. Tab makes the next sticky beside the current one without overlapping.
  const st1 = { id: 'st1', type: 'text', text: 'First', x: 0, y: 0, width: 220, height: 150, color: '3', nvSticky: true };
  const st2 = SM.nextStickyNode(st1, [st1], id, 'right');
  assert.equal(st2.nvSticky, true);
  assert.equal(st2.color, '3');
  assert.ok(st2.x >= st1.x + st1.width);

  // 3. Alt+Arrow creates the next connected flowchart box in the chosen direction.
  const flow = SM.nextFlowShapeOp(srcShape, [srcShape], 'right', id);
  assert.ok(flow.node.x > srcShape.x + srcShape.width);
  assert.equal(flow.edge.fromNode, srcShape.id);
  assert.equal(flow.edge.toNode, flow.node.id);
  assert.equal(flow.edge.fromSide, 'right');
  assert.equal(flow.edge.toSide, 'left');

  // 4. Mind-map Tab child & Shift+Enter sibling branching.
  const rootNode = M.createShapeNode('mm-root', 'pill', { x: 400, y: 300, width: 180, height: 70 }, { text: 'Core idea', fill: '6', stroke: '6' });
  let mmBoard = { nodes: [rootNode], edges: [], ironleaf: { template: 'mind-map' } };
  const child1 = SM.mindMapChildOp(rootNode, mmBoard, id);
  mmBoard = O.applyChange(mmBoard, child1.op);
  assert.equal(mmBoard.nodes.length, 2);
  assert.equal(mmBoard.edges.length, 1);
  const sib = SM.mindMapSiblingOp(child1.node, mmBoard, id);
  mmBoard = O.applyChange(mmBoard, sib.op);
  assert.equal(mmBoard.nodes.length, 3);
  assert.equal(sib.edge.fromNode, rootNode.id, 'sibling connects to the same parent');
  assert.ok(sib.node.y > child1.node.y, 'sibling stacks cleanly below first child');

  // 5. Step z-order layers (forward / backward).
  let zBoard = { nodes: [srcShape, dstShape, st1], edges: [] };
  zBoard = O.applyChange(zBoard, { type: 'reorder-nodes', ids: ['sh-src'], to: 'forward' });
  assert.deepEqual(zBoard.nodes.map((n) => n.id), ['sh-dst', 'sh-src', 'st1']);
  zBoard = O.applyChange(zBoard, { type: 'reorder-nodes', ids: ['sh-src'], to: 'backward' });
  assert.deepEqual(zBoard.nodes.map((n) => n.id), ['sh-src', 'sh-dst', 'st1']);

  // 6. Clean single-corner L-elbow on perpendicular flowchart ports (top -> left).
  const elbow = G.edgePath({ x: 590, y: 170 }, 'top', { x: 750, y: 96 }, 'left', 'elbow');
  assert.equal(elbow.d, 'M 590 170 L 590 96 L 750 96', 'perpendicular ports route a single clean 90-degree corner');

  // 7. AI theme clustering parser & one-op frame layout (runs strictly when invoked).
  const stickies = [
    { id: 'k1', type: 'text', text: 'Faster quotes', x: 0, y: 0, width: 200, height: 120, color: '3', nvSticky: true },
    { id: 'k2', type: 'text', text: 'Send quote templates', x: 240, y: 0, width: 200, height: 120, color: '3', nvSticky: true },
    { id: 'k3', type: 'text', text: 'SMS booking reminders', x: 0, y: 160, width: 200, height: 120, color: '3', nvSticky: true },
    { id: 'k4', type: 'text', text: 'Unlisted note', x: 240, y: 160, width: 200, height: 120, color: '3', nvSticky: true },
  ];
  const promptText = SM.buildThemePrompt(stickies);
  assert.ok(promptText.includes('k1') && promptText.includes('Faster quotes'));
  const clusters = SM.parseThemeClusters('```json\n[{"theme":"Quoting","ids":["k1","k2"]},{"theme":"Bookings","ids":["k3"]}]\n```', ['k1', 'k2', 'k3', 'k4']);
  assert.equal(clusters.length, 3, 'unmentioned sticky placed cleanly in fallback cluster');
  assert.deepEqual(clusters[0], { theme: 'Quoting', ids: ['k1', 'k2'] });
  const clusterOp = SM.clusterStickiesOp({ nodes: stickies, edges: [] }, clusters, id);
  const clustered = O.applyChange({ nodes: stickies, edges: [] }, clusterOp);
  assert.equal(clustered.nodes.filter(M.isFrame).length, 3, 'creates one colour-coded frame per theme');

  // 8. DashboardV2 boards are recognised by isDashboardBoard.
  assert.equal(M.isDashboardBoard('Accounts/Views/Practice dashboard.canvas', { nodes: [], edges: [], dashboardV2: { version: 1, widgets: [] } }), true);
});
