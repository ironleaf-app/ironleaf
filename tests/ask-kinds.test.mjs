// node --test tests/ask-kinds.test.mjs — every action the assistant has is put in one word (src/main/ai/kinds.ts), and
// that word decides whether it is done now or waits for a yes. A new action that isn't listed there fails here.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const M = await load('tests/ask-entry.ts');
const LOOKS = /^(?:notes_overview|search_notes|list_notes|recent_notes|read_note|note_links|connected_to|person_open_items|meeting_items|list_pc_folder|read_pc_file|list_project_folder|project_changes|search_project_files|read_project_file|read_spreadsheet|list_assets|asset_details|brand_kit|web_search|web_read)$/;

test('every built-in action that writes is known', () => {
  assert.deepEqual(M.TOOLS.map((t) => t.name).filter((n) => !LOOKS.test(n) && !M.KNOWN.has(n) && n !== 'move_to_bin'), []);
});

test('every action in the shared catalogue and in the packs that writes is known', () => {
  const writers = [...M.catalogueFor('side').filter((t) => !t.readOnly).map((t) => t.name), ...M.MODULE_TOOLS.filter((t) => !t.readOnly).map((t) => t.name)];
  assert.deepEqual(writers.filter((n) => !M.KNOWN.has(n)), []);
});

test('an action nobody has thought about is taken for a change, so it waits', () => {
  assert.equal(M.kindOf('something_new'), 'changes');
  assert.equal(M.kindOf('something_new', {}, true), 'reads');
});

test('what leaves this computer always waits; what is only added never does', () => {
  for (const asks of [true, false]) for (const wary of [true, false]) {
    assert.equal(M.mustWait('sends', asks, wary), true);
    assert.equal(M.mustWait('adds', asks, wary), false);
    assert.equal(M.mustWait('marks', asks, wary), false);
    assert.equal(M.mustWait('changes', asks, wary), asks || wary);
    assert.equal(M.mustWait('removes', asks, wary), asks || wary);
    assert.equal(M.mustWait('arranges', asks, wary), wary);
  }
});

test('the Bin: looking in it reads, putting back adds, putting in takes away', () => {
  assert.equal(M.kindOf('move_to_bin', { action: 'list' }), 'reads');
  assert.equal(M.kindOf('move_to_bin', { action: 'restore', item: 'x' }), 'adds');
  assert.equal(M.kindOf('move_to_bin', { action: 'move', items: ['x'] }), 'removes');
});

test('every action a job guide names is really there', () => {
  const all = new Set([...M.TOOLS.map((t) => t.name), ...M.catalogueFor('side').map((t) => t.name)]);
  assert.deepEqual(M.GUIDES.flatMap((g) => g.actions).filter((a) => !all.has(a)), []);
});

test('the rules hold no order for one provider, and stay short', () => {
  const long = M.rules('Some model', { web: true });
  assert.ok(long.length < 7_500, `${long.length} characters`);
  assert.ok(M.shortRules('Some model').length < 2_000, `${M.shortRules('Some model').length}`);
  for (const words of [long, M.shortRules(null), M.plainRules(null)]) assert.doesNotMatch(words, /\b(?:Claude|GPT|Gemini|Anthropic|OpenAI)\b/);
});

test('a chart is made one way, and the one it is shown is one Ironleaf can draw', async () => {
  const { load } = await import('./desk-load.mjs');
  const { readChartBlock } = await load('src/shared/chart-kit.ts');
  const guide = M.guidesMeant('chart my spending by category')[0];
  assert.equal(guide.id, 'charts');
  const shown = /```chart\n([\s\S]*?)\n```/.exec(guide.how)[1];
  assert.deepEqual(readChartBlock(shown), { chart: { title: 'Spending by category', type: 'pie', source: { folder: 'Money/Spending' }, table: 'Spending', by: 'Category', measure: 'Amount' }, problem: null });
  assert.equal(M.GUIDES.filter((g) => /mermaid|```chart/.test(g.how)).length, 1, 'and no other way');
  assert.deepEqual(M.guidesMeant('show me the graph of my notes').map((g) => g.id), []);
});
