// Answers that came back, laid on the note as it is now: where each one goes, what is in already, what clashes, and
// what has lost its place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const { readNote, ticksIn } = await load('src/shared/send-note.ts');
const { lay, kept } = await load('src/shared/send-lay.ts');
const { readMark, writeMark, marksIn, blanksIn, answerWords } = await load('src/shared/send-gaps.ts');

const QUOTE = `---
status: Draft
---
# Kitchen quote

Hi Sam, this is what we talked about on **Tuesday**. See [[Suppliers/Tap House|the tap]]. %%he is slow%%

Your ABN: ____ and a number: [ your phone number ]
You could start [ day: when you could start ], paid by [ card / cash ].

| Job | Cost | Notes |
| --- | ---: | --- |
| Take out the old sink |  |  |
| Move the tap | | |
| New valve | $85 | |

- [ ] The water can be off
- [x] Alarm code sent

Anything else
____________
____________
`;
const answers = (o) => ({ id: 'a'.repeat(24), to: '', name: 'Sam', at: '', gaps: {}, ticks: {}, words: {}, remarks: {}, ...o });
const byLabel = (n, label) => n.gaps.find((g) => g.label === label)?.id ?? assert.fail(`${label} is not among ${n.gaps.map((g) => g.label).join(' | ')}`);
const states = (l) => Object.fromEntries(l.pencils.map((p) => [p.label, p.state]));

test('a mark says what kind of answer it wants, and is written back the same', () => {
  const kinds = { 'your phone number': 'words', 'anything else…': 'lines', 'number: how many': 'number', 'day: when': 'day', 'yes / no': 'yes', 'tea / coffee / neither': 'one', 'any: salad / bread': 'any' };
  for (const [inner, kind] of Object.entries(kinds)) {
    const m = readMark(inner);
    assert.equal(m.kind, kind, inner);
    assert.equal(writeMark(m), `[ ${inner} ]`);
  }
  assert.equal(marksIn('- [ ] a task, [x] a tick, [ a link ](there) and [ a real one ]').length, 1);
  assert.equal(blanksIn('___').length, 0, 'three alone are a line across the page');
  assert.equal(blanksIn('Name ___ and snake_case__name').length, 1);
  assert.equal(answerWords('day', '2026-12-17'), 'Thu 17 Dec 2026');
});

test('the ids of gaps, ticks and lines never change: files already sent hold them', () => {
  const n = readNote(QUOTE);
  assert.deepEqual(n.gaps.map((g) => `${g.id} ${g.unit} ${g.kind} ${g.label}`), [
    'g1 l7 words Your ABN', 'g2 l7 words A number', 'g3 l8 day You could start', 'g4 l8 one Paid by',
    'g5 l12c1 words Take out the old sink, Cost', 'g6 l12c2 words Take out the old sink, Notes', 'g7 l13c1 words Move the tap, Cost', 'g8 l13c2 words Move the tap, Notes', 'g9 l14c2 words New valve, Notes',
    'g10 l20 lines Anything else',
  ]);
  assert.deepEqual(ticksIn(n).map((t) => t.id), ['t16', 't17']);
});

test('every kind of answer goes in its place, and the rest of the note keeps every letter', () => {
  const n = readNote(QUOTE);
  const a = answers({
    gaps: { g1: '12 345', g2: '0400 000 111', g3: '2026-12-17', g4: 'cash', g5: '$240', g8: 'Half | a day', g10: 'Two things:\n- the dog\n\n# not a heading' },
    ticks: { t16: true, t17: false },
    words: { l5: 'Hi Sam, this is what we talked about on Wednesday. See the tap. ' },
  });
  const l = lay(n, a, QUOTE);
  assert.ok(l.pencils.every((p) => p.state === 'waiting'), JSON.stringify(states(l)));
  const after = kept(QUOTE, l.pencils);
  assert.equal(after, QUOTE
    .replace('____ and', '12 345 and').replace('[ your phone number ]', '0400 000 111').replace('[ day: when you could start ]', 'Thu 17 Dec 2026').replace('[ card / cash ]', 'cash')
    .replace('| Take out the old sink |  |', '| Take out the old sink | $240 |').replace('| Move the tap | | |', '| Move the tap | | Half \\| a day |')
    .replace('[ ] The', '[x] The').replace('[x] Alarm', '[ ] Alarm').replace('**Tuesday**', '**Wednesday**')
    .replace('____________\n____________', 'Two things:\n\\- the dog\n\n\\# not a heading'));
  assert.ok(lay(n, a, after).pencils.every((p) => p.state === 'in'), 'kept, they are all in');
  assert.ok(lay(n, a, QUOTE).pencils.every((p) => p.state === 'waiting'), 'and undone, they all wait again');
});

test('kept one at a time, the others still find their places', () => {
  const n = readNote(QUOTE);
  const a = answers({ gaps: { g1: '1', g2: '2', g3: '2026-12-17', g4: 'card', g5: 'x', g6: 'y', g10: 'a\nb\nc' }, words: { l7: 'My ABN: \ufffc and a number: \ufffc' } });
  let text = QUOTE;
  for (let i = 0; i < 20; i++) {
    const next = lay(n, a, text).pencils.find((p) => p.state !== 'in');
    if (!next) break;
    assert.equal(next.state, 'waiting', `${next.label} after ${i}`);
    text = kept(text, [next]);
  }
  assert.match(text, /My ABN: 1 and a number: 2\nYou could start Thu 17 Dec 2026, paid by card\./);
  assert.match(text, /\| Take out the old sink \| x \| y \|/);
  assert.ok(text.endsWith('Anything else\na\nb\nc\n'));
});

test('a note that changed since: lines moved, words added, rows sorted, and what is lost is said', () => {
  const n = readNote(QUOTE);
  const a = answers({ gaps: { g1: '12 345', g5: '$240', g7: '$90', g4: 'cash', g10: 'No' }, ticks: { t16: true }, remarks: { l5: 'Which one?', l12: 'Heavy' } });
  const now = QUOTE.replace('---\nstatus: Draft\n---\n', '')
    .replace('Your ABN: ____ and a number: [ your phone number ]', 'Please put your ABN: ____ and a number: [ your phone number ]')
    .replace('| Take out the old sink |  |  |\n| Move the tap | | |', '| Move the tap | about $80 | |\n| Take out the old sink   |  |  |\n| Something new | | |')
    .replace('You could start [ day: when you could start ], paid by [ card / cash ].\n', '')
    .replace('- [ ] The water can be off\n', '').concat('\nLater\n\n- [ ] The water can be off\n');
  const l = lay(n, a, now);
  assert.deepEqual(states(l), { 'Your ABN': 'waiting', 'Take out the old sink, Cost': 'waiting', 'Move the tap, Cost': 'clash', 'The water can be off': 'waiting', 'Anything else': 'waiting', 'Paid by': 'gone' });
  assert.equal(l.pencils.find((p) => p.state === 'clash').now, 'about $80');
  const after = kept(now, l.pencils.filter((p) => p.state === 'waiting'));
  assert.match(after, /put your ABN: 12 345 and/);
  assert.match(after, /\| Move the tap \| about \$80 \| \|\n\| Take out the old sink {3}\| \$240 \|/);
  assert.match(after, /Later\n\n- \[x\] The water can be off/);
  assert.equal(now.slice(l.remarks[0].at.from, l.remarks[0].at.to).slice(0, 6), 'Hi Sam');
  assert.match(now.slice(l.remarks[1].at.from, l.remarks[1].at.to), /^\| Take out the old sink/);
});

test('two people, one gap: the second is told what the note says now', () => {
  const n = readNote(QUOTE);
  const sam = answers({ gaps: { g1: '111', g5: '$1' } });
  const pri = answers({ name: 'Priya', gaps: { g1: '222', g5: '$1' } });
  const after = kept(QUOTE, lay(n, sam, QUOTE, [pri]).pencils);
  assert.deepEqual(states(lay(n, pri, after, [sam])), { 'Your ABN': 'clash', 'Take out the old sink, Cost': 'in' });
  assert.match(kept(after, lay(n, pri, after, [sam]).pencils), /Your ABN: 222 and/);
});

test('a sheet to sign: each person takes the next empty row, and rows are added when they run out', () => {
  const sheet = 'Who is bringing what\n\n| Name | Dish |\n| --- | --- |\n|  |  |\n|  |  |\n\nThanks!\n';
  const n = readNote(sheet);
  assert.equal(n.gaps.length, 4);
  let text = sheet;
  const all = ['Sam', 'Priya', 'Mereana Tūhoe'].map((name) => answers({ name, gaps: { [byLabel(n, 'Name 1')]: name, [byLabel(n, 'Dish 1')]: 'Pie' } }));
  for (const a of all) {
    const l = lay(n, a, text, all.filter((x) => x !== a));
    assert.deepEqual(l.pencils.map((p) => p.state), ['waiting']);
    text = kept(text, l.pencils);
  }
  assert.equal(text, 'Who is bringing what\n\n| Name | Dish |\n| --- | --- |\n| Sam | Pie |\n| Priya | Pie |\n| Mereana Tūhoe | Pie |\n\nThanks!\n');
  for (const a of all) assert.deepEqual(lay(n, a, text).pencils.map((p) => p.state), ['in']);
});

test('words changed across bold, a link and a hidden remark are laid without breaking any of them', () => {
  const text = 'We meet on **Tuesday morning** at [the hall](https://example.org/hall) %%not the old one%% by the river.\n';
  const n = readNote(text);
  const try_ = (theirs) => kept(text, lay(n, answers({ words: { l0: theirs } }), text).pencils);
  assert.equal(try_('We meet on Tuesday evening at the hall  by the river.'), text.replace('morning', 'evening'));
  assert.equal(try_('We meet on Tuesday morning at the big hall by the river.'), text.replace('the hall', 'the big hall'));
  const across = try_('We could meet Friday at the hall  by the river.');
  assert.match(across, /%%not the old one%%/);
  assert.doesNotMatch(across, /\*{4}/);
  assert.equal(lay(n, answers({ words: { l0: 'We meet on Tuesday morning at the hall  by the river.' } }), text).pencils.length, 0, 'the same words are no change');
  const end = 'It goes over the sink. %%he was dear%%';
  const [added] = lay(readNote(end), answers({ words: { l0: 'It goes over the sink.\u00a0 Bring the van.' } }), end).pencils;
  assert.deepEqual([added.from, added.to, added.insert, added.says], [23, 23, 'Bring the van. ', 'Bring the van.'], 'words added at the end take nothing out');
});

test('a note with Windows line endings reads the same', () => {
  const n = readNote(QUOTE.replace(/\n/g, '\r\n'));
  assert.equal(n.gaps.length, 10);
  assert.deepEqual(states(lay(n, answers({ gaps: { g1: '1' } }), QUOTE.replace(/\n/g, '\r\n'))), { 'Your ABN': 'waiting' });
});

test('a row that starts with a number is known by its name, and a value keeps off its colon', () => {
  const text = 'ABN:____________\n\n| # | Who | Fee |\n| --- | --- | --- |\n| 1 | Kererū Café |  |\n| 2 |  |  |\n';
  const n = readNote(text);
  assert.deepEqual(n.gaps.map((g) => g.label), ['ABN', 'Kererū Café, Fee', '2, Who', '2, Fee']);
  assert.match(kept(text, lay(n, answers({ gaps: { g1: '12 345' } }), text).pencils), /^ABN: 12 345\n/);
});
