// node --test tests/noticed-money.test.mjs — money, facts and the home: what is found in the notes, and what must not be.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';
import { iso, library } from './noticed-kit.mjs';

const open = [];
const lib = async (...a) => { const l = await library(...a); open.push(l); return l; };
after(() => open.forEach((l) => l.close()));
const table = (head, rows) => `${[head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n')}\n`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August'];
const byMonth = (of) => of.map((v, i) => [MONTHS[i], v]);

// ── That number looks wrong ──

test('a nought too many in a column by month is asked about, and one press puts the likely figure in its place only', async () => {
  const text = `# Power at the hall\n\nRead from the board by the back door.\n\n${table(['Month', 'Power', 'Water'], byMonth(['118 kWh', '122 kWh', '1,200 kWh', '119 kWh', '121 kWh', '120 kWh']).map((r, i) => [...r, 40 + i]))}`;
  const l = await lib({ 'Notes/Power at the hall.md': [text, iso(-40)] });
  const [n, ...more] = await l.found('odd-number');
  assert.equal(more.length, 0);
  assert.equal(n.words, '1,200 kWh in March, where every other month is about 120 kWh');
  assert.match(n.say, /^Power in “Power at the hall”\. The others say 118 kWh, 122 kWh, 119 kWh, 121 kWh and 120 kWh\.$/);
  assert.deepEqual(n.on, ['note'], 'written long ago: only on its own note');
  assert.equal(n.acts[0].label, 'Make it 120');
  assert.deepEqual(n.acts[0].changes.map((c) => [c.text, c.next]), [['| March | 1,200 kWh | 42 |', '| March | 120 kWh | 42 |']]);
  assert.deepEqual(n.acts[1], { is: 'not', label: 'It is right' });
  await l.call('noticed:not', n.key);
  assert.deepEqual(await l.found('odd-number'), [], 'and once it is right it stays right');
  l.put('Notes/Power at the hall.md', text, iso(0));
  await l.call('noticed:not', n.key, true);
  assert.deepEqual((await l.found('odd-number'))[0].on, ['today', 'note'], 'changed today: it is on today too');
});

test('two figures the wrong way round, a lost point, and a list by date are found; the number keeps its own clothes', async () => {
  const l = await lib({
    'Rent.md': `# Rent\n\n- January: $540\n- February: $540\n- March: $540\n- April: $450\n- May: $540\n- June: $540\n`,
    'Fuel.md': `# Fuel for the boat\n\n${table(['Date', 'Litres', 'Cost', 'Station'], [[iso(-60), '41.2', '$82.40', 'The jetty'], [iso(-50), '39.8', '$79.60', 'Harbour'], [iso(-40), '405', '$81.00', 'The jetty'], [iso(-30), '42.0', '$84.00', 'Harbour'], [iso(-20), '40.1', '$80.20', 'The jetty']])}`,
    'Till.md': `# Till\n\nTakings\n\n1. Monday: 1210\n2. Tuesday: 1180\n3. Wednesday: 118\n4. Thursday: 1240\n5. Friday: 1300\n`,
  });
  const of = Object.fromEntries((await l.found('odd-number')).map((n) => [n.about[0], n]));
  assert.equal(of['Rent.md'].words, '$450 in April, where every other month is $540');
  assert.equal(of['Rent.md'].acts[0].label, 'Make it $540');
  assert.match(of['Fuel.md'].words, /^405 on \S+ \d+ \S+( \d{4})?, where every other time is about 41$/);
  assert.equal(of['Fuel.md'].acts[0].label, 'Make it 40.5');
  assert.equal(of['Till.md'].words, '118 on Wednesday, where every other day is about 1200');
  assert.equal(of['Till.md'].acts[0].label, 'Make it 1180');
});

test('what is only different is left alone: different things, a big month, a total, a number worked out, a rising count', async () => {
  const l = await lib({
    // Things that are not one thing over time.
    'Parts.md': `# Parts\n\n${table(['Part', 'Price'], [['Hinge', '$12'], ['Latch', '$11'], ['Door', '$120'], ['Knob', '$13'], ['Screws', '$12'], ['Plate', '$11']])}`,
    'Spending.md': `# Spending\n\n${table(['Date', 'What', 'Amount'], [[iso(-9), 'Bread', '$12'], [iso(-8), 'Milk', '$11'], [iso(-7), 'Tiles', '$120'], [iso(-6), 'Eggs', '$13'], [iso(-5), 'Tea', '$12'], [iso(-4), 'Rice', '$11']])}`,
    'Season.md': `# Visitors\n\n${table(['Month', 'Visitors'], byMonth(['210', '180', '150', '160', '400', '620']))}`,
    'Total.md': `# Power\n\n${table(['Month', 'Power'], [...byMonth(['$100', '$110', '$105', '$98', '$102']), ['Total', '$515']])}`,
    'Summed.md': `# Power\n\n${table(['Month', 'Power'], byMonth(['$100', '$110', '$1,050<!--= 10*105 -->', '$98', '$102', '$101']))}`,
    'Four.md': `# Power\n\n${table(['Month', 'Power'], byMonth(['$100', '$110', '$1,050', '$98']))}`,
    'Phones.md': `# Phones\n\n${table(['Date', 'Phone', 'Room'], [[iso(-9), '5550101', '12'], [iso(-8), '5550102', '11'], [iso(-7), '555010', '120'], [iso(-6), '5550104', '13'], [iso(-5), '5550105', '12']])}`,
    'Km.md': `# Van\n\n${table(['Date', 'Odometer'], [[iso(-9), '9800'], [iso(-8), '9950'], [iso(-7), '10120'], [iso(-6), '10300'], [iso(-5), '10480']])}`,
  });
  assert.deepEqual((await l.found('odd-number')).map((n) => n.words), []);
});

// ── What finished ones cost ──

const fitout = (name, { start, due, end, cost, budget, status = 'done', spent = '' }) => ({
  [`Projects/${name}/${name}.md`]: `---\ntype: project\nstatus: ${status}\nstarted: ${iso(start)}\ndue: ${iso(due)}\n${budget ? `budget: ${budget}\n` : ''}---\n# ${name}\n\n## What's next\n- [x] Measure the kitchen ✅ ${iso(start + 2)}\n- [x] Order the benches ✅ ${iso(start + 9)}\n- [x] Plaster the back wall ${spent} ✅ ${iso(end - 6)}\n- [x] Fit the lamps ✅ ${iso(end)}\n`,
  ...(cost ? { [`Projects/${name}/Costs.md`]: `# Costs of ${name}\n\n${table(['Item', 'Cost'], cost)}` } : {}),
});
const BEFORE = {
  ...fitout('Kitchen fit-out for the boat shed', { start: -400, due: -358, end: -344, budget: '$11,000', spent: '⏱ 4h [spent:: 9h]', cost: [['Benches', '$8,000'], ['Lamps', '$4,400'], ['Total', '$12,400']] }),
  ...fitout('Kitchen fit-out at the town hall', { start: -200, due: -165, end: -165 }),
};
const NEW = (status) => ({ 'Projects/New kitchen fit-out/New kitchen fit-out.md': `---\ntype: project\nstatus: ${status}\n---\n# New kitchen fit-out\n\n## What's next\n- [ ] Ask what they want\n` });

test('a project still being planned is told what the last ones like it really took, from their own notes', async () => {
  const l = await lib({ ...BEFORE, ...NEW('idea'), ...fitout('Garden path', { start: -90, due: -60, end: -50 }) });
  const [n, ...more] = await l.found('took');
  assert.equal(more.length, 0);
  assert.equal(n.words, 'The last two like it took 5 to 8 weeks');
  assert.equal(n.say, 'One of them cost $12,400. One of them ended past its day. “Kitchen fit-out for the boat shed” went over its budget.');
  assert.deepEqual(n.on, ['project']);
  const [hall, shed] = n.acts[0].with.of;
  assert.equal(hall.name, 'Kitchen fit-out at the town hall', 'the last to finish first');
  assert.deepEqual([hall.days, hall.planned, hall.late, hall.money, hall.spent], [35, 35, 0, null, null], 'what nobody wrote down stays empty');
  assert.deepEqual([shed.days, shed.planned, shed.late, shed.spent, shed.money.v, shed.budget.v], [56, 42, 14, 540, 12400, 11000]);
  assert.deepEqual([shed.over.words, shed.over.spent, shed.over.set], ['Plaster the back wall', 540, 240]);
  assert.equal(shed.money.from.path, 'Projects/Kitchen fit-out for the boat shed/Costs.md');
});

test('it is not said once the project is under way, nor from ones that were called off or are about something else; by hand it is told any time', async () => {
  const l = await lib({ ...BEFORE, ...NEW('active') });
  assert.deepEqual(await l.found('took'), []);
  const asked = await l.call('noticed:ask', 'took', 'Projects/New kitchen fit-out/New kitchen fit-out.md');
  assert.equal(asked.of.length, 2);
  const off = await lib({ ...fitout('Kitchen fit-out for the boat shed', { start: -400, due: -358, end: -344, status: 'cancelled' }), ...fitout('Garden path', { start: -90, due: -60, end: -50 }), ...NEW('idea') });
  assert.deepEqual(await off.found('took'), []);
  // A quote or a budget is what might be, not what it came to.
  const guess = await lib({ ...fitout('Kitchen fit-out for the boat shed', { start: -400, due: -358, end: -344 }), 'Projects/Kitchen fit-out for the boat shed/Quote.md': `# Quotes\n\n## Budget\n\n${table(['Item', 'Cost'], [['Benches', '$8,000'], ['Total', '$8,000']])}`, ...NEW('idea') });
  assert.equal((await guess.found('took'))[0].acts[0].with.of[0].money, null);
});

// ── The bill that crept up ──

const bill = (rows, more = 'supplier: "[[Dale Harbour]]"') => `---\ntype: bill\namount: ${rows.at(-1)[1]}\ncycle: Monthly\nstatus: Active\n${more}\n---\n# Mooring\n\n## Price history\n\n${table(['Date', 'Amount', 'Note'], rows.map(([d, a]) => [iso(d), a, '']))}`;

test('a bill that rose each time is told with what it comes to next year, and a letter asks for the last price', async () => {
  const l = await lib({ 'Money/Mooring.md': bill([[-760, 400], [-395, 440], [-30, 484]]) });
  const [n, ...more] = await l.found('crept');
  assert.equal(more.length, 0);
  assert.match(n.words, /^Mooring has gone up twice since /);
  assert.equal(n.say, '$400 to $484 a month. If it keeps on as it has, it is about $530 a month this time next year.');
  assert.deepEqual(n.on, ['today', 'note']);
  const [see, ask] = n.acts;
  assert.equal(see.with.rise.points[1].from.line, 14, 'each price opens at its own row');
  assert.equal(ask.of.who, 'Dale Harbour');
  assert.match(ask.of.words, /Could you put it back to \$440\?/);
  assert.doesNotMatch(ask.of.words, /\d{4}-\d{2}/);
});

test('one that went down, rose once, is measured by what was used, or was cancelled says nothing; an old rise stays on its own note', async () => {
  const l = await lib({
    'Money/A.md': bill([[-760, 440], [-395, 400], [-30, 484]]), 'Money/B.md': bill([[-395, 440], [-30, 484]]),
    'Money/Electricity shed.md': bill([[-120, 400], [-75, 440], [-30, 484]]), 'Money/C.md': bill([[-760, 400], [-395, 440], [-30, 484]], 'status: Cancelled').replace('status: Active\n', ''),
    // Bought in a different amount each time: not a price that rose.
    'Log.md': `# Shopping\n\n${table(['Date', 'Item', 'Amount'], [[iso(-95), 'Coffee beans', '$40'], [iso(-60), 'Coffee beans', '$44'], [iso(-25), 'Coffee beans', '$48']])}`,
  });
  assert.deepEqual(await l.found('crept'), []);
  const old = await lib({ 'Money/Mooring.md': bill([[-860, 400], [-495, 440], [-130, 484]]) });
  assert.deepEqual((await old.found('crept'))[0].on, ['note']);
});

test('prices said in letters and day notes make the same run, whichever order they are read in', async () => {
  const notes = [
    ['Letters/One.md', `---\ntype: email\nfrom: "Dana Pike <dana@example.com>"\nto: "Sam Rivers"\ndate: ${iso(-420)}\n---\n# Boat insurance\n\nYour premium is now $1,000 a year.\n`],
    ['Journal/' + iso(-200) + '.md', '# A day\n\nPaid the gardener. Skip hire: $300\n'],
    ['Letters/Two.md', `---\ntype: email\nfrom: "Dana Pike <dana@example.com>"\nto: "Sam Rivers"\ndate: ${iso(-215)}\n---\n# Boat insurance\n\nYour premium is now $1,080 a year.\n`],
    ['Letters/Three.md', `---\ntype: email\nfrom: "Dana Pike <dana@example.com>"\nto: "Sam Rivers"\ndate: ${iso(-10)}\n---\n# Boat insurance\n\nYour premium is now $1,200 a year.\n`],
  ];
  const said = [];
  for (const of of [notes, notes.toReversed()]) { const [n] = await (await lib(Object.fromEntries(of))).found('crept'); said.push([n.words, n.say, n.key, n.acts[1].of.who]); }
  assert.deepEqual(said[0], said[1]);
  assert.match(said[0][0], /^Dana Pike premium has gone up twice since /);
  assert.equal(said[0][3], 'Dana Pike');
});

// ── What you never cancelled ──

const mail = (from, day, words) => `---\ntype: email\nfrom: "${from} <hello@example.com>"\nto: "Sam Rivers"\ndate: ${iso(day)}\n---\n# Welcome\n\n${words}\n`;
const long = (n) => { const d = new Date(`${iso(n)}T12:00:00`); return `${d.getDate()} ${d.toLocaleDateString('en-AU', { month: 'long' })} ${d.getFullYear()}`; };

test('a free trial or a yearly subscription is told in its last week, with a job for the day before and a letter to stop it', async () => {
  const l = await lib({
    'Mail/Tideline.md': mail('Tideline Maps', -9, `Your free trial ends on ${long(5)}. After that your card is charged $14 a month.`),
    [`Journal/${iso(-20)}.md`]: `# A day\n\nPlanted the beans. Signed up for a free trial of Garden Diary, it runs until ${long(4)}, cancel at least 24 hours before.\n`,
    'Me/Rowing club.md': `# Rowing club\n\nThe Quay Rowing membership renews on ${long(3)} for another year, $180 a year.\n`,
    'Me/Later.md': `# Later\n\nFree trial of Star Charts until ${long(30)}.\n`,
  });
  const of = await l.found('uncancelled');
  const by = (w) => of.find((n) => n.words.includes(w));
  assert.deepEqual(of.map((n) => n.words).length, 4, of.map((n) => n.words).join('; '));
  assert.match(by('Tideline Maps').words, /^The free trial of Tideline Maps ends on /);
  assert.equal(by('Tideline Maps').say, 'After that it is $14 a month.');
  assert.deepEqual([by('Tideline Maps').acts[0].words, by('Tideline Maps').acts[0].due], ['Stop the free trial of Tideline Maps', iso(4)]);
  assert.match(by('Garden Diary').say, /^The last day to stop it is /);
  assert.equal(by('Garden Diary').acts[0].due, iso(2));
  assert.match(by('Quay Rowing').words, /^Quay Rowing membership renews on /);
  assert.deepEqual(by('Star Charts').on, ['note'], 'a month away stays on its own note');
  assert.match(by('Tideline Maps').acts[1].of.words, /Please cancel my free trial of Tideline Maps before it ends on /);
});

test('one that was stopped, is wanted, has a job for it, or is only something being tried out says nothing', async () => {
  const until = `Free trial of Star Charts until ${long(4)}.`;
  for (const [why, more] of Object.entries({
    'stopped later': { [`Journal/${iso(-1)}.md`]: '# A day\n\nCancelled Star Charts this morning.\n' },
    'kept as a bill': { 'Money/Star Charts.md': '---\ntype: bill\namount: 14\ncycle: Monthly\nstatus: Active\n---\n# Star Charts\n' },
    'a job for it': { 'Me/Jobs.md': '# Jobs\n\n- [ ] Cancel Star Charts\n' },
  })) assert.deepEqual(await (await lib({ 'Me/Sky.md': [`# Sky\n\n${until}\n`, iso(-3)], ...more })).found('uncancelled'), [], why);
  const l = await lib({ 'A.md': `# Roasts\n\nThe winter blend is a trial and runs until ${long(4)}. Trial shift for the new barista ends ${long(3)}.\n\nIs the free trial of Star Charts until ${long(4)}?\n\nThe lease renews on ${long(4)}.\n` });
  assert.deepEqual(await l.found('uncancelled'), []);
});

// ── Last seen ──

const seen = async (l, q) => { const r = await l.call('noticed:ask', 'answer', q); return r?.is === 'seen' ? r.of : []; };
const where = async (l, q) => (await seen(l, q)).map((s) => `${s.thing}: ${s.back ? 'back' : s.where}${s.since ? ` ${s.day}` : ''}`);
const day = (n, words) => ({ [`Journal/${iso(n)}.md`]: `# A day\n\nRain until noon, then the ferry was late and nobody minded. ${words} Home by six.\n` });

test('where a thing is comes from the last line that says so, and it opens there', async () => {
  const l = await lib({ ...day(-80, 'Put the long ladder in the boat shed.'), ...day(-20, 'Lent the ladder to Tom Bell.'), 'Home/Spares.md': `# Spares\n\nThe spare key is with Dana Pike.\n\n| Thing | Lent to | Since |\n| --- | --- | --- |\n| Tile cutter | Leo Marsh | ${iso(-40)} |\n` });
  for (const q of ['ladder', 'where is the ladder?', 'Where’s the long ladder', 'who has the ladder']) assert.deepEqual(await where(l, q), [`ladder: with Tom Bell ${iso(-20)}`], q);
  assert.deepEqual(await where(l, 'spare key'), ['spare key: with Dana Pike'], 'an undated note says no day');
  assert.deepEqual(await where(l, 'tile cutter'), [`Tile cutter: with Leo Marsh ${iso(-40)}`]);
  const [s] = await seen(l, 'ladder');
  assert.deepEqual([s.from.path, s.from.line], [`Journal/${iso(-20)}.md`, 2]);
  l.put(`Journal/${iso(-5)}.md`, '# A day\n\nPut the short ladder in the loft.\n');
  assert.deepEqual(await where(l, 'where is the ladder'), [`short ladder: in the loft ${iso(-5)}`, `ladder: with Tom Bell ${iso(-20)}`], 'two ladders are two things');
  l.index.delete?.(`Journal/${iso(-5)}.md`);
  l.put(`Journal/${iso(-2)}.md`, '# A day\n\nTom brought the ladder back.\n');
  assert.deepEqual(await where(l, 'where is the ladder'), [`ladder: back ${iso(-2)}`]);
  l.close();
});

test('last seen: why a thing went is no doubt that it did, and an if is', async () => {
  const l = await lib({ ...day(-9, 'Lent the long ladder to Tom Bell so he can get at the gutters before the rain comes.'), ...day(-8, 'The trailer is with Dana Pike if she still needs it.'), ...day(-7, 'Should have lent the drill to Tom Bell.') });
  assert.deepEqual(await where(l, 'where is the ladder'), [`long ladder: with Tom Bell ${iso(-9)}`]);
  for (const q of ['where is the trailer', 'where is the drill']) assert.deepEqual(await where(l, q), [], q);
  l.close();
});

test('last seen: people who have gone back somewhere are not a thing that came back, and a down jacket is a thing', async () => {
  const l = await lib({ ...day(-6, 'We do not count the people who have given up and gone back to their cars. Dad has gone back to work.'), ...day(-4, 'Lent the down jacket to Tom Bell.') });
  for (const q of ['gone by', 'gone', 'up and gone', 'where is gone']) assert.deepEqual(await where(l, q), [], q);
  assert.deepEqual(await where(l, 'down jacket'), [`down jacket: with Tom Bell ${iso(-4)}`]);
  l.close();
});

test('a recipe, a meeting that moved, something still to do and an idea of it are not things put somewhere', async () => {
  const l = await lib({ 'Food/Beans.md': '# Beans\n\nPut the butter in the pan. Put the beans in a bowl.\n', ...day(-3, 'Moved the meeting to Friday. The council put the opening on its list. We should put the freezer in the garage. Gave the talk to the crew.'), 'Me/Jobs.md': '# Jobs\n\n- [ ] Put the oars in the shed\n' });
  for (const q of ['butter', 'beans', 'where is the butter', 'where is the meeting', 'opening', 'where is the freezer', 'where are the oars', 'talk']) assert.deepEqual(await where(l, q), [], q);
  // Said only as where it is: for a question, not for a bare word.
  const more = await lib(day(-3, 'The tent is under the stairs.'));
  assert.deepEqual(await where(more, 'tent'), []);
  assert.deepEqual(await where(more, 'where is the tent?'), [`tent: under the stairs ${iso(-3)}`]);
});

// ── What a delay costs ──

const site = (due, more = '') => `---\ntype: project\nstatus: active\ndue: ${iso(due)}\n---\n# Boat ramp\n\nThe scaffold is $420 a week. We pay $85 a day for the digger. Site shed: $260 a month. Crew are $40 an hour, 30 hours a week. The kiosk brings in $900 a week. Skip hire is about $90 a week. The surveyor is $180 an hour.${more}\n\n## What's next\n- [ ] Pour the ramp 📅 ${iso(6)}\n`;

test('a late project says what each week costs from the rates its notes give, and leaves out what it is told to', async () => {
  const l = await lib({ 'Projects/Boat ramp/Boat ramp.md': site(-21), 'Projects/Boat ramp/Log.md': `# Log\n\nThe fence was $70 a week until ${iso(-9)}.\n` });
  const [n, ...more] = await l.found('delay');
  assert.equal(more.length, 0);
  const { delay } = n.acts[0].with;
  assert.deepEqual(delay.of.map((r) => [r.name, r.said, Math.round(r.week)]), [['Crew', '$40 an hour, 30 hours a week', 1200], ['digger', '$85 a day, five days a week', 425], ['scaffold', '$420 a week', 420], ['Site shed', '$260 a month', 60]], 'a guess, money coming in, a rate with no hours and one that ended are not counted');
  assert.equal(n.words, 'Each week late costs about $2,105');
  assert.match(n.say, /^It is 3 weeks past its day, so that is about \$6,315 so far\./);
  assert.deepEqual(n.on, ['project']);
  await l.call('noticed:not', `delay left\nProjects/Boat ramp/Boat ramp.md\n${delay.of[0].key}`);
  assert.equal((await l.found('delay'))[0].words, 'Each week late costs about $905');
});

test('one on time says nothing; one whose last step is past its day is told what that comes to', async () => {
  assert.deepEqual(await (await lib({ 'Projects/Boat ramp/Boat ramp.md': site(20) })).found('delay'), []);
  const [n] = await (await lib({ 'Projects/Boat ramp/Boat ramp.md': site(2) })).found('delay');
  assert.match(n.say, /^As it is going it ends 4 days after its day, so that is about \$1,203\./);
  assert.deepEqual(await (await lib({ 'Projects/Boat ramp/Boat ramp.md': `---\ntype: project\nstatus: active\ndue: ${iso(-9)}\n---\n# Boat ramp\n\nThe skip was $90 once.\n` })).found('delay'), [], 'no rate, no guess');
});

// ── What was done to the house and the cars ──

const told = (list) => list.map((x) => [x.day, x.words, x.part, x.cost, x.car].join('|'));
test('the house keeps its own diary: from ticked tasks, a day’s note, a receipt and a log, with the part that was used', async () => {
  const l = await lib({
    [`Journal/${iso(-100)}.md`]: 'Changed the furnace filter.\n',
    [`Journal/${iso(-70)}.md`]: `- [x] Order the furnace filter ✅ ${iso(-70)}\n- [x] Change the furnace filter ✅ ${iso(-69)}\n- [x] Get the boiler serviced ✅ ${iso(-68)}\n`,
    [`Journal/${iso(-38)}.md`]: '# A day\n\nChanged the furnace filter today, 20x25x1 from the hardware shop, $32. The plumber fixed the kitchen tap ($180).\n\n- Gutters cleaned by the neighbour\n- Should clean the oven\n- Water filter changed at the café\n- Painted a picture of the deck\n- We haven’t swept the chimney\n',
    'Home/House log.md': `# House log\n\n| Date | What | Part | Cost |\n| --- | --- | --- | --- |\n| ${iso(-200)} | Fridge seal replaced (order SK-20419) | WR-1482 | $145 |\n\nOiled the back gate once.\n`,
    'Projects/Boat/Boat.md': `---\ntype: project\nstatus: active\n---\n# Boat\n\n- [x] Replace the toilet ✅ ${iso(-9)}\n`,
  });
  const got = await l.call('noticed:ask', 'diary', 'house');
  assert.deepEqual(told(got), [
    `${iso(-38)}|Changed the furnace filter|20x25x1|$32|`, `${iso(-38)}|Fixed the kitchen tap||$180|`, `${iso(-38)}|Cleaned the gutters|||`,
    `${iso(-68)}|Serviced the boiler|||`, `${iso(-69)}|Changed the furnace filter|||`, `${iso(-100)}|Changed the furnace filter|||`, `${iso(-200)}|Replaced the fridge seal|WR-1482|$145|`,
  ]);
  // Three times a month apart: it says when it comes round, on the last of them only.
  assert.deepEqual(got.filter((x) => x.next).map((x) => [x.words, x.every, x.last]), [['Changed the furnace filter', 'every month', true]]);
  assert.equal(got[0].again, 'Change the furnace filter');
  assert.ok(!got[0].listed);
  l.put('To do.md', '- [ ] Change the furnace filter, 20x25x1\n', iso(0));
  assert.ok((await l.call('noticed:ask', 'diary', 'house'))[0].listed, 'on the list already: not offered twice');
});

test('a car’s own record and a line about it are one diary, and a job written twice on a day is one', async () => {
  const l = await lib({
    'Home/Vehicles/The wagon.md': `---\ntype: vehicle\nmake: Corolla\nkind: Car\nrego: ABC12D\n---\n# The wagon\n\n## Service history\n\n${table(['Date', 'Odometer', 'What', 'Where', 'Cost'], [[iso(-200), 51200, 'Tyres rotated', 'Bay Motors', '$90']])}`,
    [`Journal/${iso(-20)}.md`]: 'Dad replaced the wiper blades on the wagon ABC12D, 24 inch.\n',
    [`Journal/${iso(-200)}.md`]: 'Rotated the tyres on the wagon.\n',
  });
  assert.deepEqual(told(await l.call('noticed:ask', 'diary', 'vehicles')), [`${iso(-20)}|Replaced the wiper blades on the wagon|24 inch||The wagon`, `${iso(-200)}|Rotated the tyres||$90|The wagon`]);
  assert.deepEqual(await l.call('noticed:ask', 'diary', 'house'), []);
});
