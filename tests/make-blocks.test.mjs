// node --test tests/make-blocks.test.mjs — blocks of your own as they are kept: the lines in a note, the note that draws
// one, what a sealed frame may say, and what a copy given to somebody shows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';
import { ROOM } from './room.mjs';

const N = await load('src/shared/block-note.ts');
const F = await load('src/shared/block-frame.ts');
const R = await load('src/shared/blocks-ready/index.ts');
const names = await load('src/shared/blocks-ready/names.ts');
const { makeGiven } = await load('src/shared/make-given.ts');

const LONG = 'a'.repeat(48000);
const quick = (what, run) => {
  const t = performance.now();
  run();
  const ms = performance.now() - t;
  assert.ok(ms < 400 * ROOM, `${what} took ${Math.round(ms)} ms`);
};

test('a block changes its own lines and no others', () => {
  const was = 'What: Trip\n  a line of somebody’s own\nDay: 2026-12-24\nLink: https://example.org/a:b';
  assert.deepEqual(N.blockLines(was), [['What', 'Trip'], ['Day', '2026-12-24'], ['Link', 'https://example.org/a:b']]);
  assert.equal(N.changeLines(was, []), was, 'nothing changed is the same words');
  assert.equal(N.changeLines(was, [['day', '2026-12-25']]), was.replace('24', '25'), 'its place and its own spelling stay');
  assert.equal(N.changeLines(was, [['Note', 'one more']]), `${was}\nNote: one more`);
  assert.equal(N.changeLines(was, [['What', null]]), was.split('\n').slice(1).join('\n'));
  assert.equal(N.changeLines(was, [['What', 'Trip', 'Name']]), was.replace('What:', 'Name:'), 'a new name in the same place');
  assert.equal(N.changeLines('', [['Count', 1]]), 'Count: 1');
  assert.equal(N.changeLines('A: 1\r\nB: 2\r\n', [['A', '3']]), 'A: 3\r\nB: 2\r\n', 'a file from Windows keeps its line ends');
});

test('nothing a block writes can end it, or be anything but words', () => {
  const bad = ['```\n# Mine now', '~~~', 'a\u2028b\r\nc: d', '<script>x</script>', '[[Private]]'];
  for (const v of bad) {
    const next = N.changeLines('What: x', [['What', v]]);
    assert.equal(next.split('\n').length, 1, JSON.stringify(v));
    const note = `\`\`\`block Mine\n${next}\n\`\`\`\nAfter`;
    const [b] = N.blocksIn(note);
    assert.equal(b.end, 2, 'the block still ends where it did');
  }
  for (const n of ['```', '---', '# head', '- [ ] task', '', '   ', ':', '|', '%%'])
    assert.equal(N.changeLines('What: x', [[n, '1']]), 'What: x', `no line called ${JSON.stringify(n)}`);
});

test('what a frame says is held to the few things it may', () => {
  const read = F.readFromBlock;
  for (const m of [null, 1, 'set', [], {}, { nv: 'open', url: 'x' }, { nv: 'set' }, { nv: 'set', changes: 'x' }, { nv: 'set', changes: Array(5000).fill(['a', 'b']) }]) assert.equal(read(m), null, JSON.stringify(m)?.slice(0, 40));
  assert.deepEqual(read({ nv: 'size', height: 1e9 }), { nv: 'size', height: F.BLOCK_LIMITS.height });
  assert.deepEqual(read({ nv: 'size', height: 'tall' }), { nv: 'size', height: 0 });
  assert.equal(read({ nv: 'set', changes: [['A', LONG]] }).changes[0][1].length, F.BLOCK_LIMITS.value);
  assert.equal(read({ nv: 'wrong', words: LONG, line: -4 }).words.length, 300);
  assert.equal(read({ nv: 'still', html: 'x'.repeat(F.BLOCK_LIMITS.still + 1) }), null);
  const policy = F.BLOCK_POLICY;
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /form-action 'none'/);
  assert.doesNotMatch(policy, /https?:|\*|connect-src|unsafe-eval/, 'no way out is named in it');
});

test('a block’s note reads back as it was written', () => {
  for (const b of R.READY_BLOCKS) {
    const text = N.writeBlockNote(b.name, b);
    const back = N.readBlockNote(text);
    for (const k of ['about', 'starts', 'html', 'css', 'js']) assert.equal(back[k].trim(), b[k].trim(), `${b.name}: ${k}`);
    assert.ok(N.blockLines(names.startsNow(b.starts, new Date(2026, 11, 10))).length, `${b.name} starts with lines`);
  }
  assert.equal(R.READY_BLOCKS.length, 10);
  assert.equal(N.readBlockNote('# Only words\n\nNo code here.'), null);
  const ticks = { about: 'Has ticks in it.', starts: 'A: 1', html: '<p>```</p>', css: '', js: 'const t = `\n```\n`;' };
  assert.equal(N.readBlockNote(N.writeBlockNote('Ticks', ticks)).js, ticks.js, 'marks inside the code don’t end it');
});

test('the days a new one starts with are this week’s', () => {
  const at = new Date(2026, 11, 13);
  assert.equal(names.startsNow('Day: {today+14}\n{day-1}: 4\nWeek of {week}: x', at), 'Day: 2026-12-27\nSat 12 Dec 2026: 4\nWeek of 7 Dec 2026: x');
});

test('a line of 48,000 letters takes no time', () => {
  for (const line of [LONG, `\`\`\`block ${LONG}`, `${' '.repeat(48000)}x`, `${LONG}: ${LONG}`, `block ${'`'.repeat(48000)}`, `${'a:'.repeat(24000)}`]) {
    quick('blocksIn', () => N.blocksIn(`${line}\n${line}`));
    quick('blockLines', () => N.blockLines(line));
    quick('changeLines', () => N.changeLines(line, [['What', 'x']]));
    quick('readBlockNote', () => N.readBlockNote(line));
    quick('makeGiven', () => makeGiven(`<!-- tabs -->\n${line}\n\`\`\`block X\n${line}\n\`\`\``));
    quick('readFromBlock', () => F.readFromBlock({ nv: 'set', changes: [[line, line]] }));
  }
});

test('a copy given to somebody has a block’s words and every tab, and no code', () => {
  const note = 'Before\n\n<!-- tabs -->\n\n<!-- tab -->\n**Monday**\n\n```block Countdown\nWhat: Trip\nDay: 2026-12-24\n```\n\n<!-- tab: Tuesday -->\nWords\n\n<!-- /tabs -->\n\n```js\nblock\n```';
  const given = makeGiven(note);
  assert.equal(given, 'Before\n\n**Monday**\n\n**Countdown**\n\n- What: Trip\n- Day: 2026-12-24\n\n**Tuesday**\n\nWords\n\n```js\nblock\n```');
  const escaped = makeGiven('```block X\nWhat: <img src=x onerror=1> [[Secret]] **b**\n```');
  assert.doesNotMatch(escaped, /[^\\]<img|[^\\]\[\[/, 'a value is words in the copy too');
  assert.equal(makeGiven('Plain\r\nwords'), 'Plain\r\nwords');
});

test('a website, a page to share and Word get the words', async () => {
  const site = await load('src/shared/site-publish.ts');
  const share = await load('src/shared/share.ts');
  const note = '<!-- tabs -->\n\n<!-- tab -->\n**Monday**\n\n```block Score\nNadia: 12\n```\n\n<!-- /tabs -->\n';
  for (const html of [site.renderSiteBody(note), share.shareBody(note)]) {
    assert.match(html, /Monday/);
    assert.match(html, /Nadia: 12/);
    assert.doesNotMatch(html, /<script|<iframe|<!--|```/);
  }
});
