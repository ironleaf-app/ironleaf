// node --test tests/before-it-goes.test.mjs — before a page goes to somebody: the hard part said first, what they will ask.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const R = await load('src/shared/before/read.ts');
const H = await load('src/shared/before/hard.ts');
const A = await load('src/shared/before/asks.ts');
const { changed } = await load('src/shared/before/change.ts');
const TODAY = '2026-12-29';
const know = (more) => ({ today: TODAY, me: null, reader: null, people: [], jobs: [], letter: true, ...more });
const FILL = 'The new shelves went up along the back wall on the weekend and they hold the jars, the tins and the big flour tubs with room to spare. The painter finished the ceiling, so the smell has nearly gone, and the old lights came down without any trouble at all. We swept the yard, stacked the timber by the fence and moved the bikes under the lean-to where they stay dry.';
const letter = `Hi Mia,\n\n${FILL}\n\nThe sign writer dropped the drawings off too. Could you choose the floor colour by Friday? The tiler is booked for the week after.\n\nThanks\n`;
const hard = (t) => H.hardest(R.readPage(t), TODAY);
const first = (t, keep) => { const p = R.readPage(t); return H.putFirst(p, H.hardest(p, TODAY), keep); };

test('an ask far down a letter is found, and put under the greeting', () => {
  const h = hard(letter);
  assert.equal(h.is, 'ask');
  assert.equal(h.says[0].words, 'Could you choose the floor colour by Friday?');
  assert.ok(h.says[0].after > 60);
  const next = first(letter);
  assert.ok(next.startsWith('Hi Mia,\n\nCould you choose the floor colour by Friday?\n\nThe new shelves'), next.slice(0, 120));
  assert.ok(next.includes('dropped the drawings off too. The tiler is booked'), next);
  assert.equal(next.split('Could you choose').length, 2);
  // Copied up, it stays where it was.
  assert.equal(first(letter, true).split('Could you choose').length, 3);
  assert.equal(first(letter, true).replace('Could you choose the floor colour by Friday?\n\n', ''), letter);
});

test('nothing is said when it is near the top already, or said there', () => {
  assert.equal(hard('Hi Mia,\n\nCould you choose the floor colour by Friday?\n\nThanks\n'), null);
  assert.equal(hard(letter.replace('Hi Mia,\n\n', 'Hi Mia,\n\nCould you choose a floor colour by Friday?\n\n')), null);
  assert.equal(hard(letter.replace('Hi Mia,\n\n', 'Hi Mia,\n\nWe can’t open on the 9th.\n\n')), null);
  assert.equal(hard(`Hi Mia,\n\n${FILL}\n\nAll is well here.\n`), null);
});

test('a no, a delay and a price are found, and an ask comes before a price', () => {
  assert.equal(hard(`# Yard\n\n${FILL}\n\nUnfortunately we can’t have the van on Saturday.\n\nMore soon.\n`).is, 'no');
  assert.equal(hard(`# Yard\n\n${FILL}\n\nThe counter won’t be ready until 14 January.\n\nMore soon.\n`).is, 'late');
  assert.equal(hard(`# Yard\n\n${FILL}\n\nThe whole job comes to $4,200 in total.\n\nMore soon.\n`).is, 'price');
  assert.equal(hard(`# Yard\n\n${FILL}\n\nThe whole job comes to $4,200 in total.\n\nPlease pay half of it by 8 January.\n\nMore soon.\n`).is, 'ask');
});

test('what only sounds like one is left alone', () => {
  for (const s of ['Please let me know if you have any questions.', 'Please find the drawings attached.', 'I can’t wait to show you.', 'We can’t thank you enough for the help.', 'We need to order more tiles by Friday.', 'Jo asked if we could move the bench by Friday.', 'If we can’t get the van we will walk.', 'I hope you can make it.', '“Could you hold the ladder?” is what the sign says.', 'Look forward to seeing you there on Friday.', 'We could do it on Tuesday or we could wait.'])
    assert.equal(hard(`Hi Mia,\n\n${FILL}\n\n${s}\n\nThanks\n`), null, s);
  // Not words said to them: a job, a table, a quote, code, a line kept out of sight.
  for (const s of ['- [ ] Could you choose the floor by Friday?', '> Could you choose the floor by Friday?', '| Could you choose | the floor by Friday? |\n| --- | --- |\n| a | b |', '```\nCould you choose the floor by Friday?\n```', '%% Could you choose the floor by Friday? %%', '## Back of the page\n\nCould you choose the floor by Friday?'])
    assert.equal(hard(`Hi Mia,\n\n${FILL}\n\n${s}\n\nThanks\n`), null, s);
});

test('a line that leans on the one before it goes with it, or isn’t moved', () => {
  const two = `Hi Mia,\n\n${FILL}\n\nThe tiler has two floors left. Could you pick one of them by Friday? He starts on Monday.\n`;
  const next = first(two);
  assert.ok(next.startsWith('Hi Mia,\n\nThe tiler has two floors left. Could you pick one of them by Friday?\n\nThe new'), next.slice(0, 160));
  assert.ok(next.trimEnd().endsWith('He starts on Monday.'));
  assert.equal(hard(`Hi Mia,\n\n${FILL}\n\nCould you send it back by Friday? Then we start.\n`).stands, false);
});

test('joining words are dropped, marks and bullets go with the line, and nothing else moves', () => {
  assert.ok(first(`Hi Mia,\n\n${FILL}\n\nThe tiler rang. So, could you choose the floor by Friday?\n`).startsWith('Hi Mia,\n\nCould you choose the floor by Friday?\n\n'));
  const list = `---\nto: Mia\n---\n# Yard\n\n${FILL}\n\n- The tiler rang.\n- **Could you choose the floor by Friday?**\n- The sign is up.\n`;
  assert.equal(first(list), `---\nto: Mia\n---\n# Yard\n\n**Could you choose the floor by Friday?**\n\n${FILL}\n\n- The tiler rang.\n- The sign is up.\n`);
  // Something hangs under it, or it is all there is under its heading: it is copied.
  const under = `# Yard\n\n${FILL}\n\n- Could you choose the floor by Friday?\n  - Oak or grey\n- The sign is up.\n`;
  assert.equal(hard(under).moves, false);
  assert.equal(first(under).split('Could you').length, 3);
  assert.equal(hard(`# Yard\n\n${FILL}\n\n## The floor\n\nCould you choose the floor by Friday?\n\n## The sign\n\nIt is up.\n`).moves, false);
  // Windows line ends stay as they were.
  const win = letter.replace(/\n/g, '\r\n');
  assert.equal(first(win), first(letter).replace(/\n/g, '\r\n'));
});

const asks = (t, more) => A.asksOf(R.readPage(t), know(more));
const is = (t, more) => asks(t, more).map((a) => a.is);
const put = (t, more, n = 0) => { const p = R.readPage(t); return changed(p.text, A.asksOf(p, know(more))[n].put); };

test('three amounts and no total: the sum is offered when they are parts of one whole', () => {
  const list = 'Hi Mia,\n\nFor the day:\n\n- Hall $200\n- Food $150.50\n- Band $90\n\nThanks\n';
  const [a] = asks(list);
  assert.equal(a.is, 'total');
  assert.match(a.why, /Three amounts, and no total\. They come to \$440\.50\./);
  assert.equal(put(list), 'Hi Mia,\n\nFor the day:\n\n- Hall $200\n- Food $150.50\n- Band $90\n\nThat is $440.50 altogether.\n\nThanks\n');
  assert.equal(put('Hi Mia,\n\nIt is $200 for the hall, $150 for the food and $90 for the band. See you.\n'), 'Hi Mia,\n\nIt is $200 for the hall, $150 for the food and $90 for the band. That is $440 altogether. See you.\n');
  const table = '# Day\n\n| What | Cost |\n| --- | --- |\n| Hall | $200 |\n| Food | $150 |\n| Band | $90 |';
  assert.equal(put(table, { letter: false }), `${table}\n\nThat is $440 altogether.`);
});
test('sums that are not parts of one whole are never added up', () => {
  assert.deepEqual(is('Hi,\n\nYou can have the hall for $200, or the shed for $150, or the yard for $90.\n'), []);
  assert.deepEqual(is('Hi,\n\nThree quotes:\n\n- Hall $200\n- Shed $150\n- Yard $90\n'), []);
  assert.deepEqual(is('Hi,\n\n- Hall $200\n- Food $150\n- Total $350\n- Band $90\n'), []);
  const [a] = asks('Hi,\n\n- Hall $200\n- Deposit $100\n- Band $90\n');
  assert.equal(a.is, 'total');
  assert.equal(a.put, undefined);
});
test('a weekday and a date that don’t agree', () => {
  // 9 January 2027 is a Saturday.
  const t = 'Hi Mia,\n\nWe open on Friday 9 January 2027 at 10 am.\n';
  const [a] = asks(t);
  assert.equal(a.is, 'clash');
  assert.equal(a.asks, 'Is that the Friday, or the 9?');
  assert.equal(put(t), 'Hi Mia,\n\nWe open on Saturday 9 January 2027 at 10 am.\n');
  assert.deepEqual(is('Hi Mia,\n\nWe open on Saturday 9 January 2027 at 10 am.\n'), []);
  // Said with no year, it is only wrong when no year near makes it right.
  assert.deepEqual(is('Hi Mia,\n\nWe open on Friday 9 January at 10 am.\n'), []);
});
test('a promise with no day, held to the task that is for it', () => {
  const t = 'Hi Mia,\n\nWe will send you the floor plan as soon as we can. All good otherwise.\n';
  const [a] = asks(t, { jobs: [{ words: 'Send Mia the floor plan', due: '2027-01-08' }] });
  assert.equal(a.is, 'promise');
  assert.equal(a.asks, 'When will you send us the floor plan?');
  assert.equal(put(t, { jobs: [{ words: 'Send Mia the floor plan', due: '2027-01-08' }] }), 'Hi Mia,\n\nWe will send you the floor plan by Friday 8 January 2027. All good otherwise.\n');
  assert.equal(asks(t)[0].put, undefined);
  for (const s of ['We will send the floor plan on Friday.', 'We will send it once the tiler rings.', 'If it rains we will send the van.', 'I’ll look forward to it.', 'We will not send the van.'])
    assert.deepEqual(is(`Hi Mia,\n\n${s}\n`), [], s);
});
test('a day with no time, asked once', () => {
  assert.deepEqual(asks('Hi Mia,\n\nLet’s meet at the yard on Friday. We can meet again on Friday if it rains.\n').map((a) => a.asks), ['What time on Friday?']);
  assert.deepEqual(is('Hi Mia,\n\nLet’s meet at the yard on Friday at 10 am.\n'), []);
  assert.deepEqual(is('Hi Mia,\n\nLet’s meet at the yard on Friday. Ten to 4:30 suits me on Friday.\n'), []);
  assert.deepEqual(is('Hi Mia,\n\nPlease choose the floor by Friday.\n'), []);
});
test('a day that means another day by the time a page is read; a letter is read the day it comes', () => {
  const t = '# Yard\n\nThe tiler comes tomorrow at 9 am. From Mia.\n';
  assert.deepEqual(is(t, { letter: false }), ['day']);
  assert.equal(put(t, { letter: false }), '# Yard\n\nThe tiler comes tomorrow (Wednesday 30 December) at 9 am. From Mia.\n');
  assert.deepEqual(is(put(t, { letter: false }), { letter: false }), []);
  assert.deepEqual(is(t), []);
});
test('somebody named and not explained is said from the notes', () => {
  const people = [{ name: 'Tom Bell', is: 'the electrician' }, { name: 'Mia Chen', is: 'the owner' }, { name: 'Jo Park' }];
  const t = 'Hi Mia,\n\nTom will be in on Friday at 9 am. Jo has the key.\n';
  const [a, ...more] = asks(t, { people, reader: 'Mia Chen' });
  assert.equal(a.asks, 'Who is Tom?');
  assert.equal(more.length, 0);
  assert.equal(put(t, { people, reader: 'Mia Chen' }), 'Hi Mia,\n\nTom, the electrician, will be in on Friday at 9 am. Jo has the key.\n');
  assert.deepEqual(is('Hi Mia,\n\nTom, our electrician, will be in on Friday at 9 am.\n', { people, reader: 'Mia Chen' }), []);
  // Two Toms: which one is not known.
  assert.deepEqual(is(t, { people: [...people, { name: 'Tom Hale', is: 'the baker' }], reader: 'Mia Chen' }), []);
});
test('"we", and nobody it could be', () => {
  const t = '# Garden day\n\nWe plant the beds on Friday at 9 am.\n';
  const [a] = asks(t, { letter: false, me: 'Kai Moana' });
  assert.equal(a.is, 'we');
  assert.equal(put(t, { letter: false, me: 'Kai Moana' }), '# Garden day\n\nWe plant the beds on Friday at 9 am.\n\nKai Moana\n');
  assert.deepEqual(is(`${t}\nKai\n`, { letter: false, me: 'Kai Moana' }), []);
  assert.deepEqual(is(t), []);
});

// ── What an AI says of it ──
const C = await load('src/shared/before/closer.ts');
const S = await load('src/shared/before/shorter.ts');
const LONG = `# Garden day

Hi Mia,

The beds went in on Saturday and the soil came to $180. It rained for most of the morning, which nobody minded much.

## The fence

- Tom fixed the gate on 9 January.
- The hinge is new.
- The old hinge was rusty and had been rusty for years.

## Parking

There is no parking on the lane. Please leave cars at the hall.

Could you bring the 12 seed trays by Friday? We need the trays before the seeds can go in.
`;
test('the page is numbered, and its answer is held to it', () => {
  const p = R.readPage(LONG);
  const n = C.numbered(p);
  assert.equal(n.of[0].words, 'Hi Mia,');
  const at = (w) => n.of.findIndex((s) => s.words.startsWith(w)) + 1;
  const long = R.readPage(LONG.replace('Hi Mia,\n', `Hi Mia,\n\n${FILL}\n`));
  const m = C.numbered(long).of.findIndex((s) => s.words.startsWith('Could you bring')) + 1;
  const got = C.readCloser(`They need: to bring trays.\nFirst: ${m}\nAfter ${m}: What size trays do you want? The page only says how many.\nAfter 3: none?\nAfter 2: What size trays would you want?\nQ 3: Will Lena be there on Monday?\nQ 2: Is there room for 40 people?\nQ 900: Where should I leave them?`, long);
  assert.equal(got.first, 'Could you bring the 12 seed trays by Friday?');
  // Asked twice, somebody or something the page doesn't name: dropped.
  assert.deepEqual(got.asks.map((a) => a.q), ['What size trays do you want?', 'Where should I leave them?']);
  assert.ok(at('Could you') > 0);
  assert.deepEqual(C.readCloser('After 0: none\nFirst: 0', p), { first: null, asks: [] });
});
test('a line out of the notes goes in where it is asked for', () => {
  const p = R.readPage(LONG);
  const s = (w) => p.says.find((x) => x.words.startsWith(w));
  assert.ok(changed(p.text, C.putAfter(p, s('Could you'), C.asLine('and the trays are the 40 cm ones'))).includes('by Friday? The trays are the 40 cm ones. We need'));
  assert.ok(changed(p.text, C.putAfter(p, s('Tom fixed'), 'It shuts now.')).includes('for years.\n\nIt shuts now.\n\n## Parking'));
});
const cut = (said) => { const p = R.readPage(LONG); return S.goesWith(p, S.readShorter(said, p)); };
const N = (w) => S.linesToCut(R.readPage(LONG)).findIndex((s) => s.words.startsWith(w)) + 1;
test('what a shorter page loses is worked out line by line, and any of it can be put back', () => {
  const said = [`${N('It rained')}| drop`, `${N('Tom fixed')}| drop`, `${N('The hinge')}| drop`, `${N('The old')}| drop`, `${N('Could you')}+${N('We need')}| Could you bring the 12 seed trays by Friday?`].join('\n');
  const got = cut(said);
  assert.equal(got.shorter, `# Garden day

Hi Mia,

The beds went in on Saturday and the soil came to $180.

## Parking

There is no parking on the lane. Please leave cars at the hall.

Could you bring the 12 seed trays by Friday?
`);
  assert.deepEqual(got.gone.map((g) => g.lost), [[], ['9 January'], [], [], []]);
  const p = R.readPage(LONG);
  const cuts = S.readShorter(said, p);
  assert.ok(S.shorten(p, cuts.filter((c) => !c.of[0].startsWith('Tom'))).includes('## The fence\n\n- Tom fixed the gate on 9 January.\n\n## Parking'));
  assert.equal(S.shorten(p, []), LONG);
});
test('a line it changed the meaning of stays as it was', () => {
  const p = R.readPage(LONG);
  const n = N('There is no');
  for (const bad of ['There is parking on the lane.', 'No parking near Lena.', 'No parking for 3.', 'There is no parking on the lane at all for anyone.', 'No loading or unloading today.'])
    assert.deepEqual(S.readShorter(`${n}| ${bad}`, p), [], bad);
  assert.equal(S.readShorter(`${n}| No parking on the lane.`, p).length, 1);
  assert.deepEqual(S.readShorter(`${N('Could you')}| Bring the 12 seed trays by Friday.`, p), []);
  assert.deepEqual(S.readShorter('99| drop\nsomething else', p), []);
  // "We" stays "we", and a word less is not worth changing a line for.
  assert.deepEqual(S.readShorter(`${N('We need')}| I need the trays.`, p), []);
  assert.deepEqual(S.readShorter(`${N('We need')}| We need the trays before seeds can go in.`, p), []);
  assert.equal(S.readShorter(`${N('The hinge')}| (drop)`, p)[0].now, null);
  // Never across two paragraphs or two lines of a list.
  assert.deepEqual(S.readShorter(`${N('The hinge')}+${N('The old')}| The hinge is new.`, p), []);
});
test('a greeting is not a line to cut, and what is asked or promised is never dropped', () => {
  const p = R.readPage('# Yard\n\nHi Mia,\n\nCould you pick the floor by Friday? We will send you the plan. The sign is up.\n\nThanks\n\nSam\n');
  assert.deepEqual(S.linesToCut(p).map((s) => s.words), ['Could you pick the floor by Friday?', 'We will send you the plan.', 'The sign is up.']);
  assert.deepEqual(S.readShorter('1| drop\n2| drop\n3| drop', p).map((c) => c.of[0]), ['The sign is up.']);
});
test('the facts of a sentence', () => {
  assert.deepEqual(S.factsOf('Tom Bell quoted $1,250, not $86, for the gate on Friday 9 January at 3 pm, and Lena said twelve days.'), ['Tom Bell', '$1,250', '$86', 'Friday 9 January', '3 pm', 'Lena', 'twelve']);
  assert.deepEqual(S.factsOf('The hinge is new.'), []);
});
