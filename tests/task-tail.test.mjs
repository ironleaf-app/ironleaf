// What stands after the dash of a task: who has it, by when, or simply the rest of its words.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { taskTail } = await load('src/shared/task-tail.ts');
const { taskChips } = await load('src/shared/note-task.ts');
const { splitLineIdentity } = await load('src/shared/one-task.ts');
const { itemParts, withItemParts } = await load('src/shared/layouts.ts');
const { splitTaskRest } = await load('src/shared/tasks.ts');
const { isOwnText } = await load('src/shared/today-count.ts');

const WHO = [
  'Sam', 'sam', 'sam okafor', 'Sam Okafor · by 13 Nov', 'me', 'June', 'van Dyke', 'Ana de la Cruz', 'ana and june', 'Jo, Priya · by Thu 5 Mar, 2 pm', 'Zoë Müller · by 19 Jun 2026', 'ليلى حسن · by 18 Jun 2026',
  'the electrician', 'Head of Retail', 'Sam from accounts', 'Sam (if back)', 'Harbor Team · by 29 Oct 2026', 'not assigned · by 6 Nov 2026', '[[People/Priya Nair|Priya]] 📅 2026-10-30', 'Priya Nair #fete 🔼', 'Alex Chen → [[Harbourline Cart Fix]]',
  'due 2026-11-05', '📅 2026-11-04', 'Fri 23 Oct, 11:00 AM', '14:05', 'by fri · Sam', 'from [[a note]] — Jesse', 'Sam · before opening', 'Tom 🔁 every week · by 10 Dec', '🆔 a1b',
];
const WORDS = [
  'send the pallet back before **9 Feb 2027** if nobody writes.', 'the yard keeps the ladder and both of its ropes.', 'ring Mia (`0400 000 000`) and find the other drawing (never by post).', 'keep the old one warm', 'it closes at 5',
  'not an action of the project', 'waiting on Tom', 'the old one goes back to the shop on Friday', 'Waiting on the supplier to send the new proof', 'is this still needed?', 'see `notes.md`', 'so we know by then', '$180 mends',
];

test('a name, somebody said another way, or a day after the dash is the tail', () => {
  for (const t of WHO) assert.equal(taskTail(`Order the tins — ${t}`)?.[1], t);
});

test('how the sentence goes on after a dash stays with its words, everywhere', () => {
  for (const t of WORDS) {
    const line = `Order the tins — ${t}`;
    assert.equal(taskTail(line), null, t);
    assert.equal(taskChips(`- [ ] ${line}`)?.owner ?? null, null, t);
    assert.deepEqual([splitLineIdentity(line).owner, itemParts(line).who, splitTaskRest(line).tail], ['', '', ''], t);
    assert.equal(itemParts(line).what, line);
    assert.equal(isOwnText(line, 'Mia Chen'), true, t);
  }
});

test('a sentence with a dash of its own can still end in who has it', () => {
  const line = 'Deadline 12 Jan — send the pallet back — Sam · by Friday';
  assert.equal(taskTail(line)[1], 'Sam · by Friday');
  assert.deepEqual([itemParts(line).what, itemParts(line).who, itemParts(line).when], ['Deadline 12 Jan — send the pallet back', 'Sam', 'Friday']);
  assert.equal(withItemParts(line, { who: 'Priya' }), 'Deadline 12 Jan — send the pallet back — Priya · by Friday');
  assert.equal(withItemParts('Keep it — keep the old one warm', { who: 'Priya' }), 'Keep it — keep the old one warm — Priya');
  assert.equal(withItemParts(line, { what: 'Ring them' }), 'Ring them — Sam · by Friday');
});
test('the day a line opens with is not its work', () => {
  for (const day of ['2027-01-12', '12 Jan', 'Tue 12 Jan 2027', '3 March']) {
    assert.equal(taskTail(`${day} — Pay the roofer`), null, day);
    assert.equal(taskTail(`${day} — Pay the roofer — Sam`)?.[1], 'Sam', day);
  }
});
