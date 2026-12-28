// node --test tests/reading-sums.test.mjs — what the reading list counts (src/shared/reading-sums.ts) and what the main
// side keeps of it (src/shared/feeds.ts): the words of a page and no more, minutes only where the length is known, the
// furthest the reading got, and the months from the first that is known. Made-up pages only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const S = await load('src/shared/reading-sums.ts');
const F = await load('src/shared/feeds.ts');
const at = (y, m, d) => new Date(y, m - 1, d, 20, 0).getTime();
const page = (more = {}) => ({ id: 'r1', url: 'https://beanjournal.example/water', title: 'Water', site: 'The Bean Journal', summary: '', author: '', published: 0, added: at(2026, 12, 1), from: 'link', read: false, ...more });

test('the words of a page are the ones there are to read', () => {
  assert.equal(S.wordsIn('---\nsource: https://a.example/one-two\ntags: [reading]\n---\n\n## Start with a glass\n\nTaste [the water](https://a.example/a/long/address) first; it isn’t dear.'), 11);
  assert.equal(S.wordsIn('![A tall glass](https://a.example/glass.jpg)\n\n![[glass.jpg]]\n\n- <mark class="nv-green">Two words</mark>\n- ==80.5== parts'), 4);
  assert.equal(S.wordsIn(''), 0);
});

test('minutes are what is left, and nothing is said of a page no one has opened', () => {
  assert.equal(S.minutesOf(page({ words: 2300 })), 10);
  assert.equal(S.minutesOf(page({ words: 2300, far: 0.5 })), 5);
  assert.equal(S.minutesOf(page({ words: 2300, far: 0.5, read: true })), 10, 'once it is read, how long it was');
  assert.equal(S.minutesOf(page({ words: 40 })), 1);
  assert.equal(S.minutesOf(page()), undefined);
  assert.deepEqual([page({ words: 900 }), page({ words: 2300 }), page({ words: 9000 }), page()].map(S.lengthOf), ['short', 'mid', 'long', 'unknown']);
  assert.deepEqual(S.timeFor([page({ words: 2300 }), page({ words: 1150 })]), { minutes: 15, more: false });
  assert.deepEqual(S.timeFor([page({ words: 2300 }), page()]), { minutes: 10, more: true });
});

test('the furthest it got is kept, and the end of it is the day it was read', () => {
  const p = page();
  S.reach(p, 0.4, at(2026, 12, 8));
  S.reach(p, 0.2, at(2026, 12, 9));
  assert.deepEqual([p.far, p.read, S.standingOf(p)], [0.4, false, 'part'], 'scrolling back up loses nothing');
  S.reach(p, 1, at(2026, 12, 10));
  assert.deepEqual([p.read, p.done, S.standingOf(p)], [true, at(2026, 12, 10), 'read']);
  S.reach(p, 1, at(2026, 12, 20));
  assert.equal(p.done, at(2026, 12, 10), 'read again, it keeps its day');
});

test('marked unread, it goes on from where it was, or from the top once it was finished', () => {
  const p = page({ far: 0.4 });
  S.setRead(p, true, at(2026, 12, 8));
  assert.equal(p.done, at(2026, 12, 8));
  S.setRead(p, false, at(2026, 12, 9));
  assert.deepEqual([p.read, p.far, p.done], [false, 0.4, undefined]);
  S.reach(p, 1, at(2026, 12, 9));
  S.setRead(p, false, at(2026, 12, 9));
  assert.deepEqual([p.far, S.standingOf(p)], [undefined, 'new']);
});

test('the months start at the first that is known, and an empty one between is shown empty', () => {
  const now = new Date(2026, 11, 10);
  const read = (y, m, d) => page({ read: true, done: at(y, m, d) });
  const list = [read(2026, 9, 3), read(2026, 9, 30), read(2026, 11, 2), read(2026, 12, 1), page({ read: true }), page()];
  assert.deepEqual(S.readByMonth(list, now).map((m) => [m.id, m.n]), [['2026-09', 2], ['2026-10', 0], ['2026-11', 1], ['2026-12', 1]]);
  assert.deepEqual(S.readByMonth([page({ read: true })], now), [], 'marked read with all the others: no day, so no month');
  assert.deepEqual(S.readByMonth([read(2026, 2, 1)], new Date(2027, 0, 5), 3).map((m) => m.id), ['2026-11', '2026-12', '2027-01']);
});

test('what is kept on disk comes back, and nothing odd does', () => {
  const { items } = F.cleanReading({ items: [page({ words: 1200, far: 0.4, done: 5 }), page({ id: 'r2', words: -3, far: 7, done: 'today' })] });
  assert.deepEqual([items[0].words, items[0].far, items[0].done], [1200, 0.4, 5]);
  assert.deepEqual(['words', 'far', 'done'].filter((k) => k in items[1]), []);
});
