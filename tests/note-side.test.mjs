// node --test tests/note-side.test.mjs — what a note holds, beside it, and how far down it the page has gone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { partsOf, downPage, latestFirst, namedAs, oneEach, isHistoryNote, onlyLinks, toldApart } = await load('src/shared/note-side.ts');
const link = (target, resolved = null) => ({ target, resolved, title: target, line: 1, embed: false });

test('people and meetings are told apart, and each is said once', () => {
  const props = { 'People/Mia.md': { type: 'person' }, 'Meetings/Tasting.md': { type: 'meeting' }, 'Notes/Water.md': {} };
  const held = partsOf([link('Mia', 'People/Mia.md'), link('Mia', 'People/Mia.md'), link('Tasting', 'Meetings/Tasting.md'), link('Water', 'Notes/Water.md')], (p) => props[p]);
  assert.deepEqual(held, { people: ['People/Mia.md'], meetings: ['Meetings/Tasting.md'], unwritten: [] });
});

test('a link to nothing is a note to write, but a file, a secret or a web address is not', () => {
  const held = partsOf([link('Summer blend'), link('summer blend#Lots'), link('Notes/Tide times.md'), link('label.pdf'), link('secret:till'), link('https://example.com/a')], () => undefined);
  assert.deepEqual(held.unwritten, ['Summer blend', 'Notes/Tide times']);
});

test('a note named among another’s facts is told so in plain words', () => {
  assert.deepEqual(['also', 'absent'].map((k) => namedAs(k)), ['Named in it', 'Wasn’t there'], 'what a written-up meeting says of somebody');
  assert.deepEqual(['project', 'people', 'Suppliers', 'payg_summary', 'made_from', 'address'].map((k) => namedAs(k)), ['Its project', 'In its people', 'In its suppliers', 'Its PAYG summary', 'Made from this', 'Its address']);
  // A day's note is told what happened on it, not the name of a field.
  assert.deepEqual(['as_of', 'last_done', 'date', 'bas_due'].map((k) => namedAs(k, '2026-12-09')), ['As of this day', 'Last done this day', 'On this day', 'BAS due this day']);
});

test('what names a note is the latest first, and a meeting that comes round is said once', () => {
  const at = (day) => Date.parse(`${day}T09:00`);
  const card = (title, day, changed = day) => ({ title, say: '', day, at: at(changed) });
  const roast = (day) => card('Monday roast check', day);
  const once = (cards) => oneEach(cards, '2026-12-10', (d) => d.slice(5));
  const said = (cards) => latestFirst(once(cards)).map((c) => [c.title, c.day ?? '', c.say]);
  assert.deepEqual(said([roast('2026-06-22'), roast('2026-07-06'), card('Business card', undefined, '2026-11-30'), roast('2026-12-07'), card('Tasting', '2026-12-09')]), [
    ['Tasting', '2026-12-09', ''],
    ['Monday roast check', '2026-12-07', '12-07, and 2 before it'],
    ['Business card', '', ''],
  ]);
  assert.deepEqual(said([roast('2026-12-07'), roast('2026-12-17'), roast('2026-11-30'), roast('2026-12-28')]), [['Monday roast check', '2026-12-07', '12-07, next 12-17, 4 in all']]);
  assert.deepEqual(said([roast('2026-12-17'), roast('2026-12-28'), roast('2027-01-04')]), [['Monday roast check', '2026-12-17', 'Next 12-17, 3 in all']]);
  assert.deepEqual(once([roast('2026-06-22'), card('Alike'), roast('2026-07-06'), roast('2026-12-07')]).map((c) => c.title), ['Monday roast check', 'Alike'], 'what is most alike stays first');
  assert.equal(said([roast('2026-12-07'), roast('2026-12-17')]).length, 2, 'two are two cards, each with its day');
  assert.equal(said([card('Floor plan', undefined, '2026-12-01'), card('Floor plan', undefined, '2026-12-02'), card('Floor plan', undefined, '2026-12-03')]).length, 3, 'only days make a series');
});

test('how far down is nought at the top, one at the end, and not said when it all fits', () => {
  assert.equal(downPage(-40, 3000, 1000), 0);
  assert.equal(downPage(1000, 3000, 1000), 0.5);
  assert.equal(downPage(2600, 3000, 1000), 1);
  assert.equal(downPage(0, 900, 1000), null);
});

test('a line that is only links says nothing about any of them', () => {
  assert.equal(onlyLinks('**See also:** [[Bakery]] · [[Roastery]] · [[Stall]]'), true);
  assert.equal(onlyLinks('[[Bakery]] waits on [[Dana]] for the oven, then [[Roastery]] can order its beans from the new supplier'), false);
  assert.equal(onlyLinks('See [[Bakery]] and [[Roastery]]'), false, 'two in a sentence are named');
});

test('cards of one name say where each is kept, and a project’s history says whose', () => {
  const place = (p) => ({ 'Projects/Bakery/': 'Bakery partnership', 'Projects/Stall/': 'Stall' })[p.slice(0, p.lastIndexOf('/') + 1)] ?? '';
  const card = (title, path, day) => ({ title, path, ...(day ? { day } : {}) });
  const said = (cards) => toldApart(cards, place).map((c) => c.title);
  assert.deepEqual(said([card('Notes', 'Projects/Bakery/Notes.md'), card('Notes', 'Projects/Stall/Notes.md'), card('Budget', 'Projects/Stall/Budget.md')]), ['Notes, Bakery partnership', 'Notes, Stall', 'Budget']);
  assert.deepEqual(said([card('History', 'Projects/Bakery/History.md')]), ['History, Bakery partnership'], 'one History alone still says whose it is');
  assert.deepEqual(said([card('Tasting', 'Projects/Bakery/a.md', '2026-12-01'), card('Tasting', 'Projects/Stall/b.md', '2026-12-08')]), ['Tasting', 'Tasting'], 'their days tell them apart');
  assert.deepEqual([isHistoryNote('Projects/Bakery/History.md'), isHistoryNote('Notes/Service history.md')], [true, false]);
});
