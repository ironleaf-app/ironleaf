// node --test tests/ask-day.test.mjs — what is on, as the assistant is told it: a line a thing, a day at a time, short
// enough that a few busy projects don't fill the room before Friday is reached (src/main/ai/day.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const D = await load('src/main/ai/day.ts');
const long = 'Replace the group head seals, after the second survey found `6 rooms` instead of four and **the landlord** asked for drawings, see https://files.example.com/a/very/long/address.pdf before anyone goes on site';
const today = JSON.stringify({
  date: '2026-12-10',
  overdue: [{ project: 'Roaster', what: long, when: '2026-12-05', kind: 'next step', n: 5 }, { project: 'Prices', what: 'Prices is due', when: '2026-12-07', kind: 'project due' }],
  dueToday: [{ project: 'Cafe', what: 'Paint the back wall', who: 'Sam Okafor', when: '2026-12-10', kind: 'next step' }],
  dueSoon: [{ project: 'Blend', what: 'First production roast', when: '15 Dec 2026', kind: 'key date' }],
  waitingOn: [{ project: 'Cafe', who: 'Tom Bradley', what: 'Book the council', when: '2026-12-16' }],
  atRisk: [{ project: 'Blend', health: 'at risk', progress: 40, due: '2026-12-18', risks: ['high: Label slips'] }],
  meetings: [{ title: 'Fit-out check-in', time: '11:00', with: ['[[Tom Bradley]]'] }],
});
const week = JSON.stringify({
  today: '2026-12-10',
  tasks: [
    { what: 'Paint the back wall — Sam Okafor', due: '2026-12-10', note: 'Projects/Cafe/Cafe.md', project: 'Cafe' },
    { what: 'Sign off the tile sample', due: '2026-12-11', note: 'Meetings/2026-12-09 Planning.md', project: 'Cafe' },
    { what: 'Ring Leo', note: 'Inbox.md' },
  ],
});

test('late first, then a day at a time, each thing once, with the weekday said', () => {
  const said = D.dayLines(today, [week]);
  assert.match(said, /^Late from before this week \(1\):\n- Saturday 5 December: Replace the group head seals/);
  assert.match(said, /Due earlier this week and now late \(1\):\n- Monday 7 December: the whole project is due \(Prices\)/);
  assert.match(said, /Today, Thursday 10 December \(1\):\n- Paint the back wall — Sam Okafor \(Cafe\)/);
  assert.match(said, /Friday 11 December \(1\):\n- Sign off the tile sample \(Cafe; in 2026-12-09 Planning\)/);
  assert.match(said, /Tuesday 15 December \(1\):\n- First production roast \(Blend; key date\)/);
  assert.match(said, /No day set \(1\):\n- Ring Leo \(in Inbox\)/);
  assert.match(said, /Meetings today:\n- 11:00 Fit-out check-in with Tom Bradley/);
  assert.match(said, /Waiting on others:\n- Tom Bradley: Book the council, by Wednesday 16 December \(Cafe\)/);
  assert.match(said, /- Blend: at risk, 40% done, due Friday 18 December\. Risk: high: Label slips/);
  assert.equal(said.match(/Paint the back wall/g).length, 1);
  assert.equal(D.dayCount(said), 6);
  assert.doesNotMatch(said, /[[\]]/, 'square brackets are for sources');
});

test('how many are late is the number Today shows, with what others have and whole projects told apart', () => {
  const list = JSON.stringify({ ...JSON.parse(week), late: { yours: 18, others: 3, old: 0 } });
  const said = D.dayLines(today, [list, week]);
  assert.match(said, /^How many are late: 18 of their own \(the number Today shows; .*\); 3 that somebody else has; 1 whole project past the day it was due\.\n\nLate from before this week/);
  assert.equal(D.dayCount(said), 6, 'that line is no thing to do');
  assert.match(D.nextFew(said, 2), /^- Saturday 5 December: Replace/);
});

test('a long task is cut at a word, with no marks or addresses in it', () => {
  const line = D.brief(long);
  assert.ok(line.length <= 120 && line.endsWith('…'));
  assert.doesNotMatch(line, /[`*]|https?:/);
});

test('a lot to do still fits: the words get shorter and what is far off goes, never this week', () => {
  const tasks = Array.from({ length: 90 }, (_, i) => ({ what: `Task ${i} ${long} — Tom Bradley`, due: new Date(Date.UTC(2026, 10, 20 + i)).toISOString().slice(0, 10), note: 'Projects/A/A.md', project: `A project with a long name ${i % 7}` }));
  const said = D.dayLines(null, [JSON.stringify({ today: '2026-12-10', tasks, more: 12 })], 6_000);
  assert.ok(said.length <= 6_000, String(said.length));
  for (const n of [20, 21, 22, 23]) assert.match(said, new RegExp(`- Task ${n} .*— Tom Bradley`), `Task ${n} is due by Sunday`);
  assert.match(said, /Late from before this week \(17\):/);
  assert.match(said, /And \d+ more after/);
  assert.match(said, /12 more are not in this list/);
});

test('a list that can’t be read as one is left as it came', () => {
  assert.equal(D.dayLines('No calendar', []), null);
  assert.equal(D.dayLines(null, ['{"tasks":[]}']), null);
});

test('“the next three” are picked by day here, a meeting’s jobs among them', () => {
  const said = D.dayLines(null, [week]);
  assert.equal(D.nextAsked('Add a card with the next three actions for the cafe'), 3);
  assert.equal(D.nextAsked('What are my next 5 tasks?'), 5);
  assert.equal(D.nextAsked('Suggest next steps'), 0);
  assert.equal(D.nextFew(said, 2), '- Today, Thursday 10 December: Paint the back wall — Sam Okafor (Cafe)\n- Friday 11 December: Sign off the tile sample (Cafe; in 2026-12-09 Planning)');
  assert.match(D.nextFew(D.dayLines(today, [week]), 1), /^- Saturday 5 December: Replace/);
});
