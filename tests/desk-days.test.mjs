// Days, names and lists as the meetings, people and Inbox pages say them, and a meeting's note as it is read
// (desk/sheets/meeting/say.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const S = await load('src/renderer/src/desk/sheets/meeting/say.ts');
const today = '2026-12-25';

test('a day is said the way a person says it, with its year only when that isn’t plain', () => {
  assert.deepEqual(['2026-12-25', '2026-12-26', '2026-12-24', '2026-12-22', '2027-01-05', '2025-03-04'].map((d) => S.dayWords(d, today)), ['Today', 'Tomorrow', 'Yesterday', 'Tuesday 22 December', 'Tuesday 5 January', 'Tuesday 4 March 2025']);
  assert.deepEqual(['2026-12-24', '2026-12-22', '2025-03-04'].map((d) => S.shortDay(d, today)), ['Yesterday', 'Tue 22 Dec', 'Tue 4 Mar 2025']);
});
test('in the middle of a sentence only today and its neighbours lose their capital', () => {
  assert.deepEqual(['Today', 'Tuesday 22 December'].map(S.midDay), ['today', 'Tuesday 22 December']);
});
test('days are counted by the calendar, over a change of clocks too', () => {
  assert.equal(S.daysOff('2026-10-05', '2026-10-03'), 2);
  assert.equal(S.daysOff('2026-04-04', '2026-04-06'), -2);
});
test('a list reads as one, and a dated note goes by its name', () => {
  assert.deepEqual([[], ['Mia'], ['Mia', 'Sam'], ['Mia', 'Sam', 'Tom']].map(S.listWords), ['', 'Mia', 'Mia and Sam', 'Mia, Sam and Tom']);
  assert.deepEqual(['2026-12-22 Cafe opening run-through', '2026-12-22', 'Bakery'].map(S.bare), ['Cafe opening run-through', 'Tuesday 22 December', 'Bakery']);
});
test('a meeting read back leaves out what was said and an empty agenda, and every other line keeps its number', () => {
  const said = ['', '', '## Agenda', '', '- ', '', '## Summary', 'It went well.', '', '', '## Actions', '- [ ] Ring Sam', '', '## Transcript', '> 0:03 Morning all.', '', '## Notes', 'Kept.'];
  const read = S.asRead(said.join('\n')).split('\n');
  assert.equal(read.length, said.length);
  assert.deepEqual(read.map((l, i) => [i, l]).filter(([, l]) => l), [[6, '## Summary'], [7, 'It went well.'], [10, '## Actions'], [11, '- [ ] Ring Sam'], [16, '## Notes'], [17, 'Kept.']]);
  assert.equal(S.asRead('## Agenda\n\n## Notes'), '## Agenda\n\n## Notes');
});
