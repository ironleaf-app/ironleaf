// node --test tests/again.test.mjs — The next one like it: notes that come in step, when the next is due, and what it begins with.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const A = await load('src/shared/again/index.ts');
const T = '2026-12-29';
const note = (title, day, folder = 'Meetings') => ({ path: `${folder}/${title}.md`, title, day });
const run = (notes, today = T) => A.runsOf(notes, today)[0];

test('three in step are enough, whatever way the day is written, and the next is on the same weekday', () => {
  const r = run([note('Crew meeting 8 Dec', '2026-12-08'), note('Crew meeting 15 Dec', '2026-12-15'), note('Crew meeting 23 Dec', '2026-12-23')]);
  assert.equal(r.name, 'Crew meeting');
  assert.equal(r.beat, 'week');
  assert.equal(r.next, '2026-12-29', 'one held a day late does not move the rest');
  assert.equal(A.nextTitle(r.notes.at(-1), r.next), 'Crew meeting 29 Dec');
});

test('weeks by number, months, first Tuesdays and numbered visits each go on their own way', () => {
  const weeks = run([['2026-W50', '2026-12-07'], ['2026-W51', '2026-12-14'], ['2026-W52', '2026-12-21']].map(([t, d]) => note(`${t} Review`, d, 'Weekly')));
  assert.equal(weeks.next, '2026-12-28');
  assert.equal(A.nextTitle(weeks.notes.at(-1), weeks.next), '2026-W53 Review');
  const month = run(['2026-09-30', '2026-10-31', '2026-11-30'].map((d) => note(`Stocktake ${d}`, d)));
  assert.equal(month.beat, 'month');
  assert.equal(month.next, '2026-12-31', 'the last day of the month stays the last');
  const first = run(['2026-09-01', '2026-10-06', '2026-11-03', '2026-12-01'].map((d) => note(`Board ${d}`, d)));
  assert.equal(first.next, '2027-01-05');
  const visit = run([['Site visit 3', '2026-12-01'], ['Site visit 4', '2026-12-11'], ['Site visit 5', '2026-12-21']].map(([t, d]) => note(t, d)));
  assert.equal(visit.beat, 'other');
  assert.equal(A.nextTitle(visit.notes.at(-1), visit.next), 'Site visit 6');
});

test('nothing is offered for what is out of step, long stopped, or only twice', () => {
  assert.equal(run([note('Lunch 2 Dec', '2026-12-02'), note('Lunch 3 Dec', '2026-12-03'), note('Lunch 20 Dec', '2026-12-20'), note('Lunch 21 Dec', '2026-12-21')]), undefined);
  assert.equal(run(['2026-08-04', '2026-08-11', '2026-08-18'].map((d) => note(`Crew ${d}`, d))), undefined);
  assert.equal(run([note('Crew 15 Dec', '2026-12-15'), note('Crew 22 Dec', '2026-12-22')]), undefined);
  const r = run([note('Crew 1 Dec', '2026-12-01'), note('Crew 15 Dec', '2026-12-15'), note('Crew 29 Dec', '2026-12-29')]);
  assert.equal(r.beat, 'fortnight');
  assert.equal(A.isNear(r, T), false, 'the next is two weeks off');
  assert.equal(A.isNear(r, '2027-01-10'), true);
});

const week = (d, said, hours, extra = '', open = '') => ({
  path: `Meetings/2026/12/Crew meeting ${d} Dec.md`, title: `Crew meeting ${d} Dec`, day: `2026-12-${String(d).padStart(2, '0')}`,
  text: `---\ntype: meeting\ndate: 2026-12-${String(d).padStart(2, '0')}\nattendees: [Tom, Priya]\nmood: ${said}\nrecording: a${d}.wav\n---\n# Crew meeting ${d} Dec\n\n**Weather:** ${said}\n\n## Safety\n\nHats on past the gate.\n\n- [x] Check the harness ✅ 2026-12-${String(d).padStart(2, '0')}\n- Said on the ${d}th: ${said}\n\n## Hours\n\n| Who | Hours |\n| --- | --- |\n| Tom | ${hours} |\n| Priya | ${hours + 1} |\n${extra}\n## Next\n\n- [ ] ${said} job\n${open}`,
});

test('it begins with what they all have, leaves open what changes, and brings on what is still open', () => {
  const written = [week(8, 'fine', 6), week(15, 'windy', 7), week(22, 'wet', 5, '\n## The flood\n\n- [ ] Ring the insurer 📅 2026-12-24\n', '- [x] Sent the plans\n')];
  const b = A.beginNext({ next: '2026-12-29' }, written);
  assert.equal(b.title, 'Crew meeting 29 Dec');
  assert.equal(b.folder, 'Meetings/2026/12');
  assert.equal(b.text, `---
type: meeting
date: 2026-12-29
attendees: [Tom, Priya]
mood:
---

# Crew meeting 29 Dec

## Still open from last time

- Ring the insurer
- wet job

From [[Crew meeting 22 Dec]].

**Weather:**

## Safety

Hats on past the gate.

- [ ] Check the harness

## Hours

| Who | Hours |
| --- | --- |
| Tom |  |
| Priya |  |

## Next
`);
  assert.deepEqual(A.beginNext({ next: '2027-01-05' }, written).folder, 'Meetings/2027/01');
});

test('one made like the last only, when there is just the one', () => {
  const b = A.beginNext({ next: '2027-02-01' }, [{ path: 'Site visit 1.md', title: 'Site visit 1', day: '2027-01-01', text: '# Site visit 1\n\n## Seen\n\nA crack.\n\n## To do\n\n- [ ] Photo the crack\n' }]);
  assert.equal(b.title, 'Site visit 2');
  assert.match(b.text, /^# Site visit 2\n\n## Still open from last time\n\n- Photo the crack\n\nFrom \[\[Site visit 1\]\]\.\n\n## Seen\n\n(?:A crack\.\n\n)?## To do\n$/);
});

test('what was decided that day is not carried into the next, even word for word', () => {
  const one = (d) => ({ path: `Board ${d}.md`, title: `Board ${d}`, day: d, text: `# Board ${d}\n\n## Agenda\n\n- Money\n- People\n\n## Decisions\n\n- Paint it blue\n\n## Actions\n\n- [ ] Buy the paint\n` });
  const b = A.beginNext({ next: '2027-01-05' }, ['2026-11-03', '2026-12-01'].map(one));
  assert.match(b.text, /## Agenda\n\n- Money\n- People\n\n## Decisions\n\n## Actions\n$/);
  assert.deepEqual(b.open, ['Buy the paint']);
});

test('ten thousand notes are looked through at once', () => {
  const many = Array.from({ length: 10_000 }, (_, i) => note(`Thing ${i % 700} ${A.nextTitle({ title: '2026-01-01', day: '2026-01-01' }, new Date(Date.UTC(2026, 0, 1 + (i % 360))).toISOString().slice(0, 10))}`, new Date(Date.UTC(2026, 0, 1 + (i % 360))).toISOString().slice(0, 10)));
  const at = performance.now();
  A.runsOf(many, T);
  assert.ok(performance.now() - at < 900, `${Math.round(performance.now() - at)} ms`);
});
