// node --test tests/t7-linked-list.test.mjs — what is joined to a note is one list: each note once, saying how, however
// many ways it is joined (src/shared/linked-list.ts). A line that only names it can still be made a link.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const LL = await load('src/shared/linked-list.ts');

const backlink = (source, line, context = `see [[Harbour Launch]] here ${line}`) => ({ source, sourceTitle: source.split('/').pop().replace(/\.md$/, ''), line, context });
const mention = (source, line, context = 'the Harbour Launch work continues') => ({ source, sourceTitle: source.split('/').pop().replace(/\.md$/, ''), line, context });
const rel = (p, score = 0.5, reasons = ['Both tagged #harbourline'], kinds = ['tags']) => ({ path: p, title: p.split('/').pop().replace(/\.md$/, ''), score, reasons, kinds, parts: { links: 0, tags: score, words: 0 } });

test('a note in two sources is one row, saying both', () => {
  const rows = LL.mergeLinked([backlink('Notes/A.md', 3)], [], [rel('Notes/A.md')]);
  assert.equal(rows.length, 1, 'one row');
  assert.equal(rows[0].path, 'Notes/A.md');
  assert.deepEqual(rows[0].reasons, ['links', 'related'], 'how it is linked, strongest first');
  assert.equal(rows[0].linkedLines.length, 1, 'its lines stay with it');
  assert.ok(rows[0].related, 'its related answer stays with it');
});

test('mentions stay linkable on the merged row, links stay plain', () => {
  const rows = LL.mergeLinked([], [mention('Notes/B.md', 5), mention('Notes/B.md', 9)], []);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].reasons, ['mentions']);
  assert.equal(rows[0].mentionLines.length, 2, 'both lines, to link either');
  assert.equal(rows[0].linkedLines.length, 0);
});

test('three sources at once: linked first, then mentions, then related-only', () => {
  const rows = LL.mergeLinked(
    [backlink('Notes/A.md', 1)],
    [mention('Notes/B.md', 2)],
    [rel('Notes/A.md', 0.9), rel('Notes/C.md', 0.1)],
  );
  assert.deepEqual(rows.map((r) => r.path), ['Notes/A.md', 'Notes/B.md', 'Notes/C.md']);
  assert.deepEqual(rows[0].reasons, ['links', 'related']);
  assert.deepEqual(rows[2].reasons, ['related']);
});

test('nothing in, nothing out; the open note never lists itself', () => {
  assert.deepEqual(LL.mergeLinked([], [], []), [], 'empty in, empty out');
  const rows = LL.mergeLinked([backlink('Notes/Me.md', 1)], [], [rel('Notes/Me.md')]);
  assert.equal(rows.length, 1, 'the caller filters itself (the foot keeps x.path !== path)');
});

test('what two notes share is said once, in plain words, the strongest thing first', () => {
  const said = (...reasons) => LL.likeWords({ reasons });
  assert.equal(said('This note links to it', 'Both link to Tom Bradley', 'Similar meaning'), 'Linked from here');
  assert.equal(said('Links to this note'), 'Links here');
  assert.equal(said('You link to each other', 'Shares words: tile, wall'), 'Each links to the other');
  assert.equal(said('Both link to Tom Bradley and Sam Okafor'), 'Both link to Tom Bradley and Sam Okafor');
  assert.equal(said('Shares words: tile, wall, install'), 'Shares the words tile, wall and install');
  assert.equal(said('Shares words: tile'), 'Shares the word tile');
  assert.equal(said('Similar meaning'), 'On the same subject');
  assert.equal(said(), 'On the same subject');
});
