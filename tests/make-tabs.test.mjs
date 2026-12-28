// node --test tests/make-tabs.test.mjs — tabs in a note: read, changed and undone, with every other line as it was.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';
import { ROOM } from './room.mjs';

const T = await load('src/shared/page-tabs.ts');
const NOTE = 'Before\n\n<!-- tabs -->\n\n<!-- tab -->\n**Monday**\n\nOne\n\nTwo\n\n<!-- tab -->\n**Tuesday**\n\n```js\n<!-- tab -->\n```\n\n<!-- /tabs -->\n\nAfter';
const lines = NOTE.split('\n');
const [set] = T.tabSets(lines);
const swap = (next, s = set, from = lines) => [...from.slice(0, s.start), ...next, ...from.slice(s.end + 1)].join('\n');

test('tabs are read, and one inside code is only code', () => {
  assert.deepEqual(set.tabs.map((t) => t.name), ['Monday', 'Tuesday']);
  assert.deepEqual(lines.slice(set.tabs[0].from, set.tabs[0].to + 1), ['One', '', 'Two', '']);
  assert.deepEqual(T.tabsIn('<!-- tabs -->\n<!-- tab: A day -->\nx\n<!-- tab -->\ny\n<!-- /tabs -->')[0].tabs.map((t) => t.name), ['A day', 'Tab 2']);
});

test('what isn’t finished, or holds words outside its tabs, is only words', () => {
  for (const bad of ['<!-- tabs -->\n<!-- tab -->\nx', '<!-- tabs -->\nwords\n<!-- tab -->\nx\n<!-- /tabs -->', '<!-- tabs -->\n<!-- /tabs -->', '<!-- tab -->\nx\n<!-- /tabs -->', '```\n<!-- tabs -->\n<!-- tab -->\n<!-- /tabs -->\n```']) assert.deepEqual(T.tabsIn(bad), [], bad);
});

test('added, named, moved and taken out: only that is different', () => {
  const again = (text) => T.tabsIn(text)[0];
  const more = swap(T.addTab(lines, set, 'Wednesday'));
  assert.deepEqual(again(more).tabs.map((t) => t.name), ['Monday', 'Tuesday', 'Wednesday']);
  assert.equal(more.replace('<!-- tab -->\n**Wednesday**\n\n\n\n', ''), NOTE);
  assert.equal(swap(T.renameTab(lines, set, 1, 'Two *stars* <b>')), NOTE.replace('Tuesday', 'Two stars b'));
  const moved = swap(T.moveTab(lines, set, 0, 1));
  assert.deepEqual(again(moved).tabs.map((t) => t.name), ['Tuesday', 'Monday']);
  const back = again(moved);
  assert.equal(swap(T.moveTab(moved.split('\n'), back, 0, 1), back, moved.split('\n')), NOTE, 'there and back is the same file');
  assert.deepEqual(again(swap(T.removeTab(lines, set, 0))).tabs.map((t) => t.name), ['Tuesday']);
  const one = T.tabsIn('<!-- tabs -->\n<!-- tab -->\nx\n<!-- /tabs -->')[0];
  assert.deepEqual(T.removeTab(['<!-- tabs -->', '<!-- tab -->', 'x', '<!-- /tabs -->'], one, 0), []);
  assert.equal(swap(T.plainTabs(lines, set)), 'Before\n\n**Monday**\n\nOne\n\nTwo\n\n**Tuesday**\n\n```js\n<!-- tab -->\n```\n\nAfter');
});

test('the change made is the least there is', () => {
  const now = T.renameTab(lines, set, 1, 'Friday');
  assert.deepEqual(T.lineChange(lines.slice(set.start, set.end + 1), now), { from: 10, to: 11, insert: ['**Friday**'] });
  assert.equal(T.lineChange(['a', 'b'], ['a', 'b']), null);
  for (const [a, b] of [[['a'], []], [[], ['a']], [['a', 'b', 'a'], ['a']], [['x'], ['y', 'x', 'x']]]) {
    const c = T.lineChange(a, b);
    assert.deepEqual([...a.slice(0, c.from), ...c.insert, ...a.slice(c.to)], b);
  }
});

test('new ones hold the words that were chosen', () => {
  const [made] = T.tabsIn(T.newTabs(['First', 'Second'], 'a\n\nb'));
  assert.deepEqual(made.tabs.map((t) => t.name), ['First', 'Second']);
});

test('a line of 48,000 letters takes no time', () => {
  for (const line of ['a'.repeat(48000), `<!-- tab ${' '.repeat(48000)}`, `<!--${' '.repeat(48000)}tabs`, `<!-- tab: ${'x'.repeat(48000)} -->`, `**${'*'.repeat(48000)}`, `<!-- tabs -->${' '.repeat(48000)}x`]) {
    const t = performance.now();
    T.tabsIn(`<!-- tabs -->\n<!-- tab -->\n${line}\n<!-- /tabs -->\n${line}`);
    T.isTabLine(line);
    T.tabName(line);
    assert.ok(performance.now() - t < 300 * ROOM, line.slice(0, 20));
  }
});
