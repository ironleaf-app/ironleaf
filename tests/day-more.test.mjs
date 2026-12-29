// The day: what is left of today and what of it can wait, tomorrow walked through tonight, days like this one, somebody's good
// hours, the door of deep work, the week read aloud, what went well, what to take, and everyone's week. Read by the real index.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { iso, library } from './noticed-kit.mjs';

const open = [];
after(() => open.forEach((l) => l.close()));
/** Today at a time of day. */
const at = (hm) => () => { const [h, m] = hm.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); return d; };
const make = async (notes, o = {}) => { const { clock = '15:30', host = {}, ...rest } = o; const l = await library(notes, { ...rest, host: { now: at(clock), ...host } }); open.push(l); return l; };
/** Every day of the week worked, four hours of it, so what day the tests are run on changes nothing. */
const HOURS = { day: 240, works: [0, 1, 2, 3, 4, 5, 6] };
const say = async (l, id, hours = HOURS) => { const all = await l.call('noticed:all', hours); const wrong = l.log.filter((x) => !/ took \d+ ms$/.test(x)); if (wrong.length) throw new Error(wrong.join('\n')); return id ? all.filter((n) => n.by === id) : all; };
const slip = (n) => n.acts.find((a) => a.is === 'slip').with;

const PERSON = (name) => `---\ntype: person\n---\n# ${name}\n`;
const FULL = {
  'People/Ola Berg.md': PERSON('Ola Berg'),
  'Projects/Garden wall.md': `---\ntype: project\nstatus: active\n---\n# Garden wall\n\n## Next\n\n- [ ] Pay the deposit on the stone 📅 ${iso(0)}\n- [ ] Draft the planting plan ⏳ ${iso(0)}\n- [ ] Sort the seed drawer ⏳ ${iso(0)} ⏱ 90m\n- [ ] Send Ola the drawings ⏳ ${iso(0)}\n- [ ] Write up the plant list ⏳ ${iso(-1)} 📅 ${iso(9)}\n- [ ] Measure the back bed ⏳ ${iso(0)} 🆔 bed1\n- [ ] Order the edging ⛔ bed1\n`,
};

test('when today holds more than there is time for, only what harms nobody by waiting is let go', async () => {
  const l = await make(FULL);
  const [n] = await say(l, 'enough');
  assert.equal(n.words, 'Today has more on it than there is time for');
  assert.match(n.say, /^There is about .+ left for work, and .+ of it\. .+ can wait.*, and nobody is kept waiting\.$/);
  const { stays, waits } = slip(n);
  assert.deepEqual(waits.map((w) => w.words).sort(), ['Draft the planting plan', 'Sort the seed drawer', 'Write up the plant list']);
  const why = Object.fromEntries(stays.map((s) => [s.words, s.why]));
  assert.equal(why['Pay the deposit on the stone'], 'Due today');
  assert.equal(why['Send Ola the drawings'], 'Ola Berg is waiting for it');
  assert.equal(why['Measure the back bed'], 'Something else waits on it');
  // Each goes to a day with room, and one with a day of its own no later than that; the day it is due stays on it.
  for (const w of waits) assert.ok(w.to > iso(0) && w.next.includes(`⏳ ${w.to}`), w.next);
  assert.ok(waits.find((w) => w.words.startsWith('Write up')).next.includes(`📅 ${iso(9)}`));
  assert.ok(waits.find((w) => w.words.startsWith('Write up')).to <= iso(9));
});

test('one press moves them, as lines the guarded write can put back', async () => {
  const l = await make(FULL);
  const put = (await say(l, 'enough'))[0].acts.find((a) => a.is === 'put');
  const text = FULL['Projects/Garden wall.md'].split('\n');
  for (const c of put.changes) { assert.equal(text[c.line], c.text); assert.notEqual(c.next, c.text); }
  assert.match(put.did, /moved/);
});

test('from five, finishing the day asks where each goes and has the same days with room', async () => {
  const l = await make(FULL, { clock: '17:20' });
  assert.deepEqual(await say(l, 'enough'), []);
  const left = await l.call('noticed:ask', 'enough');
  assert.ok(left.waits.length > 0 && left.waits.every((w) => w.to > iso(0)));
});

test('a day with room for what is on it says nothing, and in the morning only a day plainly too full does', async () => {
  const light = { 'Inbox.md': `- [ ] Water the ferns ⏳ ${iso(0)}\n` };
  assert.deepEqual(await say(await make(light, { clock: '09:00' }), 'enough'), []);
  assert.deepEqual(await say(await make(light, { clock: '15:30' }), 'enough'), []);
  const many = { 'Inbox.md': Array.from({ length: 9 }, (_, i) => `- [ ] Repaint shutter ${i + 1} ⏳ ${iso(0)}`).join('\n') };
  assert.equal((await say(await make(many, { clock: '09:00' }), 'enough')).length, 1);
  assert.deepEqual(await say(await make(many, { clock: '07:00' }), 'enough'), []);
});

test('once nothing that had to be done today is left, that is enough for today', async () => {
  const notes = { 'Inbox.md': `- [x] Pay the deposit on the stone 📅 ${iso(0)}\n- [ ] Tidy the shed shelf ⏳ ${iso(0)}\n` };
  const finished = [{ iso: iso(0), path: 'Inbox.md', project: null, words: 'Pay the deposit on the stone' }];
  const [n] = await say(await make(notes, { finished }), 'enough');
  assert.equal(n.words, 'That is enough for today');
  assert.match(n.say, /^Nothing that had to be done today is left\. “Tidy the shed shelf” can wait until \p{L}[^.]*\.$/u);
  // Nothing was done today, or something is late: it isn't said.
  assert.notEqual((await say(await make(notes), 'enough'))[0]?.words, 'That is enough for today');
  const late = { 'Inbox.md': `${notes['Inbox.md']}- [ ] Ring the council 📅 ${iso(-2)}\n` };
  assert.notEqual((await say(await make(late, { finished }), 'enough'))[0]?.words, 'That is enough for today');
});

test('where nothing can wait, or somebody is away, nothing is said', async () => {
  const due = { 'Inbox.md': Array.from({ length: 9 }, (_, i) => `- [ ] Repaint shutter ${i + 1} 📅 ${iso(0)}`).join('\n') };
  assert.deepEqual(await say(await make(due), 'enough'), []);
  const l = await make(FULL);
  assert.deepEqual(await say(l, 'enough', { ...HOURS, away: [{ from: iso(0), to: iso(30) }] }), []);
});

// ── Tomorrow, tried tonight ──
const D = iso(1);
const MEET = (title, day, time, more = '', body = '') => ({ [`Meetings/${day} ${title}.md`]: `---\ntype: meeting\ndate: ${day}\ntime: "${time}"\n${more}---\n# ${title}\n\n${body}` });
const when = (day, hm) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, ...hm.split(':').map(Number)).toISOString(); };
const EVENT = (id, title, day, from, to, more = {}) => ({ id, calendar: 'Work', title, start: when(day, from), end: when(day, to), allDay: false, location: '', meetingLink: '', link: '', ...more });
const walk = (n) => slip(n);

test('tomorrow is walked in its order: a clash, two places, a thing not packed, a call with no time, a step nobody has', async () => {
  const notes = {
    'People/Ola Berg.md': PERSON('Ola Berg'), 'People/Dana Reyes.md': PERSON('Dana Reyes'), 'People/Tom Bell.md': PERSON('Tom Bell'),
    ...MEET('Tasting', D, '11:00', 'people:\n  - "[[Ola Berg]]"\nwhere: The boatshed\n', '- Bring: samples, tape measure\n- [ ] Print the menu\n- [x] Charge the camera\n'),
    ...MEET('Yard talk', D, '14:00', 'people:\n  - "[[Dana Reyes]]"\n  - "[[Tom Bell]]"\nwhere: The yard\n'),
    'Projects/Lane cafe.md': `---\ntype: project\nstatus: active\n---\n# Lane cafe\n\n## Next\n\n- [ ] Dig the beds — Tom Bell 📅 ${iso(6)}\n- [ ] Order plants — Dana Reyes 📅 ${iso(7)}\n- [ ] Hang the sign 📅 ${D}\n`,
    'Inbox.md': `- [ ] Call the council about the kerb 📅 ${D}\n- [ ] Water the ferns 📅 ${D}\n`,
  };
  const events = async () => [EVENT('e1', 'Council walk', D, '10:00', '11:30', { location: 'Town hall, room 2' }), EVENT('e2', 'Kerb check', D, '14:30', '15:00'), EVENT('e3', 'Delivery', D, '15:05', '15:30', { location: 'Dock 4' })];
  const l = await make(notes, { clock: '17:30', host: { events } });
  const [n] = await say(l, 'tomorrow');
  const w = walk(n);
  assert.equal(w.day, D);
  const by = Object.fromEntries(w.steps.map((s) => [s.name, s.hitches.map((h) => h.words)]));
  assert.deepEqual(Object.keys(by).slice(0, 5), ['Council walk', 'Tasting', 'Yard talk', 'Kerb check', 'Delivery']);
  assert.deepEqual(by.Tasting, ['“Council walk” is still on until 11:30 am', 'Bring: samples, tape measure', 'Print the menu']);
  assert.deepEqual(by['Council walk'], []);
  // Yard talk's end is only supposed, so what begins half an hour in is not called a clash.
  assert.deepEqual(by['Kerb check'], []);
  assert.deepEqual(by['Call the council about the kerb'], ['It has no time yet']);
  assert.deepEqual(by['Hang the sign'], ['Nobody has it, and it is due tomorrow']);
  assert.deepEqual(w.also, ['Water the ferns']);
  const of = w.steps.flatMap((s) => s.hitches);
  const ask = of[0].do;
  assert.equal(ask.label, 'Write to Ola');
  assert.match(ask.of.words, /^Hi Ola,\n\n“Tasting” tomorrow at 11 am is at the same time as something else I have to be at\. Could we make it 9 am instead\?/);
  const call = of.find((h) => h.key.startsWith('call')).do;
  assert.equal(call.label, 'Put it at 9 am');
  assert.match(call.changes[0].next, new RegExp(`${D} 09:00`));
  assert.equal(n.words, 'Tomorrow has loose ends');
  assert.equal(n.say, '“Tasting” starts before “Council walk” is over, and “Bring: samples, tape measure” is still to do. The rest are in the walk.');
  // The step nobody has is said by its own line, and only walked past here.
  assert.ok(!/sign/.test(n.say) && (await say(l, 'nobody')).some((x) => /Hang the sign/.test(x.words)));
});

test('a call with no time is nothing to say by itself, and two of one name are said once', async () => {
  const call = (n) => ({ [`Notes/${n}.md`]: `# ${n}\n\n- [ ] Ring the council 📅 ${D}\n` });
  const quiet = await make({ ...call('Kerb'), ...call('Bins') }, { clock: '17:30' });
  assert.deepEqual(await say(quiet, 'tomorrow'), []);
  const both = await make({ ...call('Kerb'), ...call('Bins'), ...MEET('Tasting', D, '11:00', '', '- [ ] Print the menu\n') }, { clock: '17:30' });
  const [n] = await say(both, 'tomorrow');
  assert.equal(n.say, '“Print the menu” is still to do, and “Ring the council” has no time.');
});

test('two places with no time between them, and rooms of one hall that are one place', async () => {
  const events = async () => [EVENT('a', 'Survey', D, '09:00', '10:00', { location: 'Town hall, room 2' }), EVENT('b', 'Kerb talk', D, '10:00', '10:30', { location: 'Town hall, room 4' }), EVENT('c', 'Hull check', D, '10:35', '11:30', { location: 'The boatshed', attendees: ['Ola Berg'] })];
  const [n] = await say(await make({ 'Inbox.md': '' }, { clock: '18:00', host: { events } }), 'tomorrow');
  const of = walk(n).steps.flatMap((s) => s.hitches);
  assert.equal(of.length, 1);
  assert.equal(of[0].words, 'Only 5 minutes to get here from Town hall, room 4, where “Kerb talk” ends at 10:30 am');
  assert.equal(of[0].do.label, 'Write to Ola');
});

test('nobody saying where, no note, and an early start are only said where they are not how it always is', async () => {
  const before = [-2, -3, -5, -6, -8, -9, -44].map((n) => iso(n));
  const usual = Object.assign({}, ...before.map((day) => MEET('Yard talk', day, '09:30', 'people:\n  - "[[Ola Berg]]"\nwhere: The yard\n')));
  const events = async () => [EVENT('x', 'Early pour', D, '07:00', '08:00', { attendees: ['Ola Berg'] })];
  const [n] = await say(await make({ 'People/Ola Berg.md': PERSON('Ola Berg'), ...usual }, { clock: '19:00', host: { events } }), 'tomorrow');
  assert.deepEqual(walk(n).steps[0].hitches.map((h) => h.words), ['Nobody has said where it is', 'Nothing is written for it yet', 'It is two and a half hours before your days usually begin']);
  assert.match(walk(n).steps[0].hitches[2].do.line, new RegExp(`⏰ ${D} 06:00`));
  // Nine days of it is not how somebody's days go; and what is always at seven is not early.
  const few = Object.fromEntries(Object.entries(usual).filter(([k]) => !k.includes(iso(-44))));
  assert.deepEqual(await say(await make({ 'People/Ola Berg.md': PERSON('Ola Berg'), ...few }, { clock: '19:00', host: { events } }), 'tomorrow'), []);
  const always = { ...MEET('Early pour', iso(-6), '07:00', 'where: The yard\n'), ...MEET('Early pour', iso(-13), '07:00', 'where: The yard\n') };
  const [m] = await say(await make({ 'People/Ola Berg.md': PERSON('Ola Berg'), ...usual, ...always }, { clock: '19:00', host: { events } }), 'tomorrow');
  assert.ok(walk(m).steps[0].hitches.every((h) => !/before your days/.test(h.words)));
  // Somebody who never writes either down isn't told so.
  assert.deepEqual(await say(await make({ 'People/Ola Berg.md': PERSON('Ola Berg') }, { clock: '19:00', host: { events } }), 'tomorrow'), []);
});

test('before five nothing is said about tomorrow, though it can be asked for', async () => {
  const events = async () => [EVENT('a', 'Survey', D, '09:00', '10:00'), EVENT('b', 'Hull check', D, '09:30', '11:00')];
  const l = await make({ 'Inbox.md': '' }, { clock: '16:40', host: { events } });
  assert.deepEqual(await say(l, 'tomorrow'), []);
  assert.equal((await l.call('noticed:ask', 'tomorrow')).hitches, 1);
});

test('what a line says to have along, and what only sounds like it', async () => {
  const { load } = await import('./desk-load.mjs');
  const { thingOf, thingsIn } = await load('src/shared/noticed/day/things.ts');
  assert.deepEqual(thingOf('Bring the samples and the tape measure').what, ['The samples', 'The tape measure']);
  assert.deepEqual(thingOf('Bring: samples, chalk and a torch').what, ['Samples', 'Chalk', 'A torch']);
  assert.deepEqual(thingOf('Take the salt and vinegar chips to the yard').what, ['The salt and vinegar chips']);
  assert.deepEqual(thingOf('Show Ola the drawings').what, ['The drawings']);
  for (const not of ['Take notes', 'Take the minutes', 'Bring up the budget', 'Return Tom’s call', 'Take the bins out', 'Show how it works', 'Take a photo of the wall', 'Bring forward the pour', 'Pack up']) assert.equal(thingOf(not), null, not);
  assert.deepEqual(thingsIn('# Walk\n\n## What to bring\n\n- Sun hat\n- [ ] Water\n- [x] Chalk\n\n## Notes\n\n- It was wet\n').map((t) => [t.what[0], t.box]), [['Sun hat', null], ['Water', 'open'], ['Chalk', 'done']]);
});

// ── Days like this one, and good hours ──
const { load } = await import('./desk-load.mjs');
const ahead = await load('src/shared/ahead/index.ts');
const back = (iso0, n) => { const [y, m, d] = iso0.split('-').map(Number); const x = new Date(y, m - 1, d + n, 12); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const TUE = '2026-12-29';

test('a day like this one is the same weekday with as much in meetings, and says how many were finished', () => {
  const finished = [[-7, 2], [-14, 1], [-21, 3], [-28, 2], [-35, 9], [-1, 7]].flatMap(([n, k]) => Array.from({ length: k }, () => ({ iso: back(TUE, n), min: 30 })));
  // Five weeks ago had nothing on; the others had two hours or near it.
  const meets = new Map([[-7, 120], [-14, 90], [-21, 150], [-28, 120]].map(([n, m]) => [back(TUE, n), m]));
  const past = { finished, meets, since: back(TUE, -80), today: TUE };
  const got = ahead.alike(TUE, 120, past);
  assert.deepEqual(got, { n: 2, min: 60, days: 4 });
  assert.equal(ahead.alikeSays(got), 'On days like this you finish about two.');
  assert.equal(ahead.alike(TUE, 0, past), null, 'one day with nothing on is not four');
  assert.equal(ahead.alike(TUE, 120, { ...past, since: back(TUE, -21) }), null, 'three weeks kept are not four days');
  // A coming Tuesday is read from the same Tuesdays.
  assert.deepEqual(ahead.alike(back(TUE, 7), 120, past), got);
  // One it met on and finished nothing counts; one it was away for doesn't.
  assert.equal(ahead.alike(TUE, 120, { ...past, meets: new Map([...meets, [back(TUE, -42), 120]]) }).days, 5);
});

test('the room a day has goes by days like it, unless somebody has said their own hours', () => {
  const ways = { day: 300, works: [0, 1, 2, 3, 4, 5, 6] };
  const like = (iso) => (iso === back(TUE, 1) ? 60 : null);
  const rooms = ahead.roomIn({ today: TUE, days: 3, ways, now: 8 * 60, like });
  assert.deepEqual(rooms.map((r) => r.min), [300, 60, 300]);
});

const ticks = (days, of) => Array.from({ length: days }, (_, i) => of(i)).flat();
const tick = (iso0, hm, words) => { const [y, m, d] = iso0.split('-').map(Number); return { at: new Date(y, m - 1, d, ...hm).getTime(), words }; };
test('the hours hard things get finished in are said only once there is enough to go by', () => {
  const now = tick(TUE, [9, 0], '').at;
  const day = (i) => [tick(back(TUE, -1 - 3 * i), [10, 15], `Draft part ${i}`), tick(back(TUE, -1 - 3 * i), [14, 10], `Water bed ${i}`), tick(back(TUE, -1 - 3 * i), [16, 40], `Tidy shelf ${i}`)];
  const got = ahead.goodHours(ticks(16, day), now);
  assert.equal(ahead.goodSays(got), 'You finish the hard ones before eleven.');
  assert.ok(ahead.inGoodHours(got, 8 * 60 + 30) && !ahead.inGoodHours(got, 13 * 60));
  assert.equal(ahead.goodHours(ticks(13, day), now), null, 'under six weeks');
  // Hard and easy finished at the same hours says nothing about either.
  assert.equal(ahead.goodHours(ticks(16, (i) => [tick(back(TUE, -1 - 3 * i), [10, 15], `Draft part ${i}`), tick(back(TUE, -1 - 3 * i), [10, 40], `Water bed ${i}`), tick(back(TUE, -1 - 3 * i), [10, 55], `Tidy shelf ${i}`)]), now), null);
  // Ticked all at once at five: when somebody sat down to tick.
  assert.equal(ahead.goodHours(ticks(16, (i) => Array.from({ length: 5 }, (_, k) => tick(back(TUE, -1 - 3 * i), [17, k], `Draft part ${i} ${k}`))), now), null);
});

test('in those hours a hard one of today’s comes first, and the day is laid out round them', () => {
  const w = (key, min, due) => ({ key, words: key, min, due });
  const work = [w('Post the keys', 15, TUE), w('Draft the plan', 60, back(TUE, 1))];
  const rooms = ahead.roomIn({ today: TUE, days: 5, ways: { day: 240, works: [0, 1, 2, 3, 4, 5, 6] }, now: 9 * 60 });
  const laid = ahead.layOut(work, rooms);
  const by = new Map(work.map((x) => [x.key, x]));
  assert.equal(ahead.whatNow({ laid, work: by, minute: 540, booked: [] }).one.key, 'Post the keys');
  const hard = (k) => k.startsWith('Draft');
  const good = ahead.whatNow({ laid, work: by, minute: 540, booked: [], hard }).one;
  assert.deepEqual([good.key, good.good], ['Draft the plan', true]);
  // With no time for it before the next thing, it isn't offered.
  assert.equal(ahead.whatNow({ laid, work: by, minute: 540, booked: [{ from: 570, to: 600 }], hard }).one.key, 'Post the keys');
  const g = { from: 660, to: 780, words: 'between eleven and one' };
  const order = ahead.inGoodOrder([{ k: 'plan', min: 60, hard: true }, { k: 'keys', min: 15, hard: false }, { k: 'shelf', min: 90, hard: false }], 540, g).map((x) => x.k);
  assert.deepEqual(order, ['keys', 'plan', 'shelf']);
});

// ── Deep work with a door ──
const { mkdtempSync, rmSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const pathOf = await import('node:path');
const theDoor = await load('src/shared/door.ts');
const went = await load('src/shared/noticed/day/went-well.ts');
const T0 = new Date(2026, 11, 29, 9, 0).getTime();
const MIN = 60_000;
const task = { path: 'Bits.md', line: 2, text: 'Draft the plan', words: 'Draft the plan' };
const running = (o = {}) => ({ ...theDoor.NO_DOOR, clock: { task, startedAt: T0, minutes: 45, pausedAt: null, pausedMs: 0 }, seen: T0, ...o });
const came = (id, at, title, body = '', category = 'reminder') => ({ id, category, urgency: 'updates', title, body, at: T0 + at * MIN, read: false });

test('while the door is shut what arrives knocks, and only who was named comes in', () => {
  const d = running({ let: ['Dana Reyes', 'Tasting'], soon: [{ key: 't', name: 'Tasting', at: T0 + 120 * MIN, ends: T0 + 180 * MIN, people: ['Ola Berg'] }] });
  const items = [came('a', 5, 'Garden', 'Kit: the hose is on', 'team-channel'), came('r', 6, 'Reminder: order the chalk'), came('b', 9, 'Garden', 'Dana: can you look at the beds?', 'team-channel'), came('c', 12, 'Garden', 'Ola Berg: which cups?', 'team-channel'), came('d', 20, 'Garden', 'Danae says hello', 'team-channel'), came('e', -30, 'Reminder: before it was shut'), came('f', 3, 'Water the ferns', 'Due today', 'due-today-task'), { ...came('h', 4, 'The rates are due in 6 days', '', 'host'), kind: 'finance' }, { ...came('i', 4, 'A recording'), undated: true }, { ...came('g', 6, 'Read already'), read: true }];
  const got = theDoor.atDoor(items, d, T0, Infinity);
  assert.deepEqual(got.knocked.map((x) => x.id), ['a', 'd'], 'a reminder was said at its own time, so it is not told again');
  // Dana by the first name, and Ola because the meeting they are both in may come.
  assert.deepEqual(got.let.map((x) => x.id), ['b', 'c']);
  assert.ok(theDoor.isShut(d, T0 + MIN));
  for (const [why, x, now] of [['opened', { open: true }, 1], ['time is up', {}, 46], ['no focus', { clock: null }, 1], ['paused', { clock: { ...d.clock, pausedAt: T0 + MIN } }, 5]]) assert.ok(!theDoor.isShut({ ...d, ...x }, T0 + now * MIN), why);
});

test('a meeting about to begin is never held', () => {
  const d = running({ soon: [{ key: 't', name: 'Tasting', at: T0 + 30 * MIN, ends: T0 + 60 * MIN, people: [] }, { key: 'l', name: 'Lane walk', at: T0 + 300 * MIN, ends: T0 + 330 * MIN, people: [] }] });
  assert.equal(theDoor.nearOf(d, T0 + 20 * MIN), null);
  assert.equal(theDoor.nearOf(d, T0 + 26 * MIN).name, 'Tasting');
  assert.equal(theDoor.nearOf(d, T0 + 36 * MIN), null, 'and not said again once it is well begun');
  assert.ok(theDoor.mayCome(d, 'Reminder: Tasting at 9:30', T0 + 5 * MIN));
  assert.ok(!theDoor.mayCome(d, 'Garden: Lane walk, find the boots', T0 + 5 * MIN));
});

test('the timer and its door are as they were after a restart, and time with Ironleaf shut is not counted as work', async () => {
  const { registerDoor } = await load('src/main/parts/door.ts');
  const dataDir = mkdtempSync(pathOf.join(tmpdir(), 'door-'));
  try {
    let now = T0;
    const start = () => { const on = new Map(); return { on, part: registerDoor((k, fn) => on.set(k, fn), { dataDir, libraryKey: () => 'notes', now: () => new Date(now), tell() {} }) }; };
    const one = start();
    assert.equal(one.part.holds({ title: 'Garden: chalk', body: '' }), false);
    await one.on.get('door:put')(running({ let: ['Dana Reyes'] }));
    now += MIN;
    assert.equal(one.part.holds({ title: 'Garden: chalk', body: '' }), true);
    assert.equal(one.part.holds({ title: 'Garden', body: 'Dana Reyes: the beds' }), false);
    const two = start();
    const back = await two.on.get('door:get')();
    assert.deepEqual([back.clock.task.words, back.let], ['Draft the plan', ['Dana Reyes']]);
    assert.equal(two.part.holds({ title: 'Garden: chalk', body: '' }), true);
    now += 60 * MIN;
    assert.equal(two.part.holds({ title: 'Garden: chalk', body: '' }), false, 'the time is up');
    // Three minutes away it goes on; two hours away it stands where it was left.
    assert.equal(theDoor.cameBack(back, T0 + 3 * MIN).clock.pausedAt, null);
    assert.equal(theDoor.cameBack({ ...back, seen: T0 + 10 * MIN }, T0 + 120 * MIN).clock.pausedAt, T0 + 10 * MIN);
    assert.deepEqual(theDoor.readDoor({ clock: { task: {} }, let: 'x', soon: [null] }), theDoor.NO_DOOR);
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

// ── The week read out, and what went well ──
const { aloud, dayAloud, numberAloud, placeAloud, timeAloud, yearAloud } = await load('src/shared/aloud.ts');

test('days, times, money and numbers are said as a person says them', () => {
  assert.deepEqual([0, 7, 21, 40, 112, 1250, 20_045].map(numberAloud), ['nought', 'seven', 'twenty-one', 'forty', 'one hundred and twelve', 'one thousand two hundred and fifty', 'twenty thousand and forty-five']);
  assert.deepEqual([1, 12, 20, 22, 31].map(placeAloud), ['first', 'twelfth', 'twentieth', 'twenty-second', 'thirty-first']);
  assert.deepEqual([1998, 2007, 2026, 1905, 1900].map(yearAloud), ['nineteen ninety-eight', 'two thousand and seven', 'twenty twenty-six', 'nineteen oh five', 'nineteen hundred']);
  assert.deepEqual([540, 555, 570, 585, 720, 870, 1100, 1290, 607].map(timeAloud), ['nine in the morning', 'a quarter past nine in the morning', 'half past nine in the morning', 'a quarter to ten in the morning', 'noon', 'half past two in the afternoon', 'twenty past six in the evening', 'half past nine at night', 'ten oh seven in the morning']);
  assert.deepEqual([0, 1, -1, 3, 9, 200].map((n) => dayAloud(back(TUE, n), TUE)), ['today', 'tomorrow', 'yesterday', 'on Friday', 'on Thursday the seventh of January', 'on the seventeenth of July twenty twenty-seven']);
  for (const [said, is] of [
    ['Pay the $1,250.50 bill by 2027-01-07', 'Pay the one thousand two hundred and fifty dollars fifty bill by the seventh of January'],
    ['Order 40 x 20kg bags (grey) & ring Tom @ 9:30am', 'Order forty x twenty kilos bags, grey, and ring Tom at half past nine in the morning'],
    ['**Hang** the [[Signs/Front|front sign]] on 24 Dec', 'Hang the front sign on the twenty-fourth of December'],
    ['See https://example.com/a?b=1 for the A4 plan, 6-8 weeks', 'See for the A4 plan, six to eight weeks'],
    ['Room 0412, 35% done', 'Room 0412, thirty-five per cent done'],
  ]) assert.equal(aloud(said, TUE), is);
});

const LETTER = (from, to, date, body) => `---\ntype: email\nfrom: ${from}\nto: ${to}\ndate: ${date}\n---\n${body}\n`;
test('the week is read out in the order it matters, in spoken words and no more than four minutes', async () => {
  const long = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`Bits ${i}.md`, `# Bits ${i}\n\n- [ ] Fix gate number ${i} by the long lane behind the old boatshed, with new hinges and a latch that somebody can open with one hand 📅 ${iso(-1 - (i % 6))}\n- [ ] Sweep path ${i} 📅 ${iso(1 + (i % 7))}\n`]));
  const l = await make({
    ...long,
    'People/Ola Berg.md': PERSON('Ola Berg'), 'People/Dana Reyes.md': PERSON('Dana Reyes'),
    ...MEET('Tasting', iso(1), '11:00', 'people:\n  - "[[Ola Berg]]"\n'),
    ...MEET('Yard talk', iso(-2), '09:30', 'people:\n  - "[[Ola Berg]]"\n', '## Decisions\n\n- The grey pavers go by the back gate, 40 of them at $12 each\n'),
    'Mail/Beds.md': LETTER('Dana Reyes <dana@example.com>', 'Mia Tran <mia@example.com>', iso(-3), 'Hi,\n\nCan you send me the plan for the beds?\n\nDana'),
    'Jobs.md': `# Jobs\n\n- [x] Order the plants 📅 ${iso(-20)} ✅ ${iso(-1)}\n`,
  }, { clock: '16:00' });
  const w = await l.call('noticed:ask', 'week');
  const words = w.lines.map((x) => x.words).join(' ');
  assert.ok(words.split(/\s+/).length <= 550, words.split(/\s+/).length);
  assert.deepEqual([...new Set(w.lines.map((x) => x.part))], ['open', 'late', 'waiting', 'coming', 'decided', 'finished', 'close']);
  assert.match(words, /Dana Reyes asked you something on \w+, and has had no answer yet\./);
  assert.match(words, /Tasting at eleven in the morning/);
  assert.match(words, /At Yard talk it was decided: the grey pavers go by the back gate, forty of them at twelve dollars each\./);
  assert.match(words, /You ordered the plants, which was due on the \w+ of \w+\./);
  assert.doesNotMatch(words, /\d|\*|\[|#|📅|undefined|null/);
});

test('what went well is a few plain sentences, each true, and never a count', async () => {
  const l = await make({
    'People/Dana Reyes.md': PERSON('Dana Reyes'), 'People/Tom Bell.md': PERSON('Tom Bell'),
    'Projects/Lane cafe.md': `---\ntype: project\nstatus: active\n---\n# Lane cafe\n\n## Ground works\n\n- [x] Dig the trench ✅ ${iso(-4)}\n- [x] Lay the pipe ✅ ${iso(-1)}\n\n## Planting\n\n- [x] Order the plants 🆔 plants ✅ ${iso(-1)}\n- [ ] Plant the beds ⛔ plants\n\n## Next\n\n- [x] Ring the shop ✅ ${iso(-1)}\n`,
    'Jobs.md': `# Jobs\n\n- [x] Fix the gate 📅 ${iso(-30)} ✅ ${iso(-2)}\n- [x] Write my speech ⏱ 3h ✅ ${iso(-1)}\n- [x] Sweep the path ✅ ${iso(-1)}\n- [x] Paint the fence 📅 ${iso(-60)} ✅ ${iso(-40)}\n`,
    'Mail/Beds.md': LETTER('Dana Reyes <dana@example.com>', 'Mia Tran <mia@example.com>', iso(-1), 'Hi,\n\nThank you for the quick work on the beds. They look right.\n\nThanks for your email,\nDana'),
    'Mail/Bill.md': LETTER('Tom Bell <tom@example.com>', 'Mia Tran <mia@example.com>', iso(-1), 'Thank you for your order. Thanks for your payment.\n\nThanks, Tom'),
  }, { clock: '16:00' });
  const well = await l.call('noticed:ask', 'well', iso(-6));
  const words = well.map((w) => w.words);
  assert.deepEqual(well.map((w) => w.why), ['part', 'thanks', 'wait', 'late', 'long']);
  assert.equal(words[0], '“Ground works” is finished, a whole part of Lane cafe.');
  assert.match(words[1], /^Dana Reyes wrote on \w+: “Thank you for the quick work on the beds”\.$/);
  assert.equal(words[2], 'You ordered the plants, so “Plant the beds” can begin.');
  assert.match(words[3], /^You fixed the gate, which was due on \d+ \w+(?: \d{4})?\.$/);
  assert.equal(words[4], 'You wrote your speech, about three hours of work.');
  // To somebody else it is said as the person would say it, and what is quoted is left alone.
  assert.deepEqual([words[4], 'Dana Reyes wrote on Friday: “You did well”.', 'You sent your list, so “Ring you back” can begin.'].map(went.asMine), ['I wrote my speech, about three hours of work.', 'Dana Reyes wrote on Friday: “You did well”.', 'I sent my list, so “Ring you back” can begin.']);
  for (const w of well) assert.ok(w.from.path, w.words);
  // The review's own note has it, each as a line.
  const { reviewNote } = await load('src/shared/weekly-review.ts');
  assert.match(reviewNote({ from: iso(-6), to: iso(0), title: 'Week', projects: [], well: words }, []), /\n## What went well\n\n- “Ground works” is finished/);
});

// ── Before you leave the house ──
const T = iso(0);
const OUTING = {
  ...MEET('Tasting', T, '11:00', 'people:\n  - "[[Ola Berg]]"\nlocation: The boatshed\n', '- Bring: samples, tape measure\n- [x] Print the menu\n- [ ] Charge the camera\n- Take minutes\n- Ola to bring the chairs\n\n[[Files/Stone quote.pdf]]\n'),
  ...MEET('Phone catch up', T, '09:30', 'location: Online\n', '- Bring: nothing much\n'),
  'Jobs.md': `# Jobs\n\n- [ ] Return the ladder to Tom 📅 ${T}\n- [ ] Take the long ladder down 📅 ${T}\n- [ ] Bring the cake 📅 ${iso(2)}\n`,
  'House.md': `# House\n\nI put the tape measure in the blue tin on ${iso(-9)}.\n`,
};
test('before the first thing somewhere else, what the notes say to bring is asked once, with where it was last seen', async () => {
  const l = await make(OUTING, { clock: '09:15' });
  const [n] = await say(l, 'leave');
  assert.equal(n.words, 'With you today: samples, tape measure, the menu and three more');
  assert.equal(n.say, 'Tasting is at 11 am, at the boatshed.');
  const of = await l.call('noticed:ask', 'leave');
  assert.deepEqual(of.take.map((t) => [t.words, t.does]), [['Samples', ''], ['Tape measure', ''], ['The menu', 'Printed'], ['The camera', 'To charge first'], ['Stone quote', 'A paper in its note'], ['The ladder', 'To give back']]);
  assert.match(of.take[1].seen, /^Last seen in the blue tin$/);
  // What is only a task of today's is on its list already.
  assert.deepEqual(await say(await make({ ...MEET('Council', T, '11:00', 'location: The town hall\n'), 'Jobs.md': OUTING['Jobs.md'] }, { clock: '09:15' }), 'leave'), []);
  // What is in hand is not asked for again, and once everything is there is nothing to say.
  for (const t of of.take) await l.call('noticed:not', t.key);
  assert.deepEqual(await say(l, 'leave'), []);
});

test('it is said between two hours and half an hour before, and not for a call, a day at home or a meeting that needs nothing', async () => {
  for (const [clock, n] of [['08:50', 0], ['09:00', 1], ['10:30', 1], ['10:45', 0], ['11:30', 0]]) assert.equal((await say(await make(OUTING, { clock }), 'leave')).length, n, clock);
  const long = await make(MEET('Tasting', T, '11:00', 'location: The boatshed\n', '- Bring: the long list of what everybody asked for last time, samples, menu\n'), { clock: '09:30' });
  assert.equal((await say(long, 'leave'))[0].words, 'With you today: samples, menu and one more');
  assert.equal(await (await make(OUTING, { clock: '20:30' })).call('noticed:ask', 'leave'), null, 'what has been and gone needs nothing taken to it');
  for (const more of [
    MEET('Call', T, '11:00', 'location: Online\n', '- Bring: samples\n'),
    MEET('Lunch', T, '11:00', 'location: Home\n', '- Bring: samples\n'),
    MEET('Council', T, '11:00', 'location: The town hall\n', 'Bring up the kerb. Take minutes.\n'),
    MEET('No place', T, '11:00', '', '- Bring: samples\n'),
  ]) assert.deepEqual(await say(await make(more, { clock: '09:30' }), 'leave'), []);
});

test('a trip’s booking and a passport that has run out are said at the door', async () => {
  const l = await make({
    'Me/Travel/Trips/Harbour city.md': `---\ntype: trip\nstarts: ${T}\nends: ${iso(3)}\nstatus: Booked\n---\n# Harbour city\n\n## Itinerary\n\n| Date | Time | Kind | What | Until | Where | Booking | Cost | Paid | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| ${T} | 10:30 | Ferry | Morning ferry | 12:00 | The south pier | HK42LM | 40 | yes | |\n\n## What to pack\n\n- Passport\n- Rain jacket\n`,
    'Me/Documents and ID/Passport.md': `---\nkind: Passport\nholder: Sam Rivers\nexpires: ${iso(-30)}\n---\n# Passport\n`,
  }, { clock: '09:00' });
  const of = await l.call('noticed:ask', 'leave');
  assert.deepEqual(of.stops.map((s) => [s.name, s.where, s.booking]), [['Morning ferry', 'The south pier', 'HK42LM']]);
  assert.deepEqual(of.take.map((t) => t.words), ['Passport', 'Rain jacket']);
  assert.match(of.take[0].seen, /^Ran out on \d+ \w+/);
  assert.equal((await say(l, 'leave')).length, 1);
});

// ── Everyone's week, one page ──
const duties = await load('src/shared/duties.ts');
const family = await load('src/shared/family.ts');
const FAMILY = ['Ana', 'Tom Okoro', 'Mia', 'Lea'].map((name, i) => ({ path: `Family/People/${name}.md`, name, colour: 'sky', ...(i === 1 && { relation: 'Dad' }) }));
const [WED, THU, FRI] = [back(TUE, 1), back(TUE, 2), back(TUE, 3)];
const readAll = (text, o = {}) => duties.readDuties(text, { path: 'Family/Family calendar.md', members: FAMILY, own: true, written: TUE, ...o });

test('who has the car, cooks and the rest are read from plain lines, and only from lines that say so', () => {
  const of = (words) => duties.dutiesOf(words, FAMILY, TUE).map((s) => [s.duty, s.who.join('+'), s.day ?? (s.days ?? []).join('') , s.time ?? '']);
  assert.deepEqual(of('Thu: Ana has the car'), [['car', 'Ana', '4', '']]);
  assert.deepEqual(of('Tom has the car on Thursday'), [['car', 'Tom Okoro', '4', '']]);
  assert.deepEqual(of('Thu 31 Dec: Ana has the car, Dad cooks'), [['car', 'Ana', THU, ''], ['cooking', 'Tom Okoro', THU, '']]);
  assert.deepEqual(of('cooking: Tom'), [['cooking', 'Tom Okoro', '', '']]);
  assert.deepEqual(of('Cooking: Tom Mon and Wed, Ana Thu'), [['cooking', 'Tom Okoro', '13', ''], ['cooking', 'Ana', '4', '']]);
  assert.deepEqual(of('Weekdays: Tom does pick-up at 3:15 pm'), [['pickup', 'Tom Okoro', '12345', '15:15']]);
  assert.deepEqual(of('Bins: Mia and Lea Sunday'), [['bins', 'Mia+Lea', '0', '']]);
  for (const not of ['Ana washed the car on Thursday', 'Thu: ask Tom about the car', 'Cooking: pasta', 'Thu: the car is at the garage', 'Does Tom have the car on Thu?', 'Car: service on Thursday', 'Mia has car sickness', 'Tom bins the old chairs', 'Thu: Rob has the car']) assert.deepEqual(of(not), [], not);
});

test('one day’s line comes before every week’s, the calendar’s before another note’s, and a note’s own week passes', () => {
  const own = readAll(`## Who does what\n\n- Weekdays: Tom does pick-up\n- Every Thu: Ana has the car\n- Thu 7 Jan 2027: Tom has the car\n`);
  const car = (day, lines = own) => duties.whoDoes(lines, 'car', day).who;
  assert.deepEqual([car(THU), car(back(THU, 7)), car(back(THU, 14)), car(FRI)], [['Ana'], ['Tom Okoro'], ['Ana'], []]);
  const week = readAll('# This week\n\n- Thu: Mia has the car\n', { path: 'Family/This week.md', own: false, title: 'This week' });
  assert.deepEqual([car(THU, [...own, ...week]), car(back(THU, 14), [...own, ...week])], [['Mia'], ['Ana']]);
  assert.deepEqual(car(back(THU, 28), readAll('- Thu: Mia has the car\n', { own: false, title: 'Family rota' })), ['Mia']);
});

test('what clashes is said in words, and what fits is not', () => {
  const cal = family.readCalendar(`## Events\n\n| Date | Time | Who | What | Where |\n| --- | --- | --- | --- | --- |\n| ${THU} | 16:00 | Mia | Swimming | The pool |\n| ${THU} | 16:15 | Mia | Piano | Hall Street |\n| ${WED} | 15:00 | Tom | Dentist | Lane clinic |\n| ${FRI} | 10:00 | Lea | Fair | The green |\n| ${FRI} | 10:00 | Everyone | Fair | The green |\n`, TUE);
  const days = Array.from({ length: 7 }, (_, i) => back(TUE, i));
  const lines = readAll('- Thu: Ana has the car\n- Thu: Tom has the car\n- Fri: Ana and Tom have the car\n- Mon, Tue, Wed, Thu: Tom does pick-up at 3 pm\n');
  assert.deepEqual(duties.clashes(cal, FAMILY, lines, days).map((c) => c.words), [
    'Wednesday: Tom has Dentist at 3 pm and pick-up at the same time.',
    'Thursday: Ana and Tom both have the car.',
    'Thursday: Mia has Swimming at 4 pm and Piano at 4:15 pm.',
    'Friday: nobody is down for pick-up.',
  ]);
  assert.deepEqual(duties.clashes({ activities: [], events: [], milestones: [] }, FAMILY, readAll('- Thu: Ana has the car\n'), days), []);
});

test('a press changes one plain line of the family calendar and nothing else, and goes back', () => {
  const text = `${family.calendarText()}\n## Who does what\n\nThe car is due at the garage in March.\n- Every Thu: Ana has the car, Tom cooks\n- Weekdays: Tom does pick-up at 3 pm\n`;
  const who = (t, duty, day) => duties.whoDoes(readAll(t), duty, day).who;
  const once = duties.setDuty(text, FAMILY, 'car', ['Tom Okoro'], { day: THU }, [], TUE);
  assert.match(once, /\n- Thu 31 Dec 2026: Tom Okoro has the car\n/);
  assert.deepEqual([who(once, 'car', THU), who(once, 'car', back(THU, 7)), who(once, 'cooking', THU)], [['Tom Okoro'], ['Ana'], ['Tom Okoro']]);
  assert.equal(duties.setDuty(once, FAMILY, 'car', ['Ana'], { day: THU }, [], TUE), text, 'back as every week needs no line of its own');
  const none = duties.setDuty(text, FAMILY, 'car', [], { day: THU }, [], TUE);
  assert.match(none, /- Thu 31 Dec 2026: nobody has the car/);
  const weekly = duties.setDuty(text, FAMILY, 'car', ['Mia'], { weekday: 4 }, [], TUE);
  assert.deepEqual([who(weekly, 'car', THU), who(weekly, 'cooking', THU)], [['Mia'], ['Tom Okoro']]);
  assert.match(weekly, /The car is due at the garage in March\./);
  // One day out of a run of them, with the time it is at.
  const wed = duties.setDuty(text, FAMILY, 'pickup', ['Ana'], { weekday: 3 }, [], TUE);
  assert.deepEqual([who(wed, 'pickup', WED), who(wed, 'pickup', THU)], [['Ana'], ['Tom Okoro']]);
  assert.match(wed, /- Every Wed: Ana does pick-up at 3 pm/);
  assert.equal(text.split('## Who does what')[0], weekly.split('## Who does what')[0]);
  // A calendar that has no such part yet gets one at its end.
  const fresh = duties.setDuty(family.calendarText(), FAMILY, 'bins', ['Lea'], { weekday: 0 }, [], TUE);
  assert.ok(fresh.startsWith(family.calendarText().trimEnd()) && fresh.endsWith('## Who does what\n\n- Every Sun: Lea does the bins\n'));
});
