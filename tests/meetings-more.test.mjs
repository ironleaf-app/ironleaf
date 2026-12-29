// Meetings and long notes, the parts that can be worked out without a window: where the last one stopped, a line that goes
// against what was decided, the clock on an agenda, who spoke for it, a summary gone out of date, what changed your mind,
// two notes side by side, and a note that wants to come apart.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { whereItStopped, notReached, lastOfRun, firstOnAgenda } = await load('src/shared/meets/stopped.ts');
const { readMeeting, addToSection } = await load('src/shared/work-meetings.ts');
const { AGENDA_HEADING } = await load('src/shared/meetings.ts');

const meet = (path, content, props = {}) => readMeeting({ path, title: path.split('/').pop().replace(/\.md$/, ''), props: { type: 'meeting', ...props }, content });
const stops = (text) => whereItStopped(meet('Meetings/2026-12-08 Crew meeting.md', text), text);

test('where a meeting stopped: the item not got to, and the last line written', () => {
  const text = '## Agenda\n\n- [x] The lamps\n- [ ] ~~Paint~~\n- [x] Gravel delivery\n- [ ] Who holds the key to the back gate while the fence is down\n- [ ] Lift booking\n\n## Notes\n\n- **04:10** Gravel comes on Thursday, before eight.\n- **31:02** Ana will ring the hire place about the lift, they only answer before nine.\n\n## Decisions\n\n- Gravel on Thursday\n\n## Transcript\n\n> **0:01** *Ana:* Morning all, shall we.\n';
  const at = stops(text);
  assert.equal(at.words, 'Who holds the key to the back gate while the fence is down', 'the first one after the last that was got to');
  assert.equal(at.after, 'Ana will ring the hire place about the lift, they only answer before nine.');
  assert.equal(text.split('\n')[at.line].includes('hire place'), true, 'it opens at the last line written, not in the decisions or the transcript');
});

test('where a meeting stopped: nothing ticked, so what the notes speak of was got to', () => {
  const text = '## Agenda\n\n- Budget for the lamps\n- The lift booking\n- Bins\n\n## Notes\n\nThe budget for the lamps stays at 1,250.\nWe never got a price for the lift, so its booking waits.\n';
  assert.deepEqual(notReached(meet('Meetings/2026-12-08 Crew meeting.md', text), text).map((a) => a.text), ['Bins']);
  assert.equal(stops(text).words, 'Bins');
  // With no agenda it is the last line written.
  assert.equal(stops('Talked about the lamps.\n\nTom wants to look at the drains before anybody pours the slab\n').words, 'Tom wants to look at the drains before anybody pours the slab');
});

test('where a meeting stopped: one that ended says nothing', () => {
  assert.equal(stops('## Agenda\n\n- [x] Lamps\n- [x] Gravel\n\n## Notes\n\nLamps agreed. Gravel on Thursday.\n'), null, 'all of it was got to');
  assert.equal(stops('Talked about the lamps.\n\nNext meeting Tuesday 15 December at nine.\n'), null);
  assert.equal(stops('Talked about the lamps.\n\nMeeting closed at 4 pm.\n'), null);
  assert.equal(stops('---\ntype: meeting\n---\n## Agenda\n\n- \n\n## Notes\n\n'), null);
});

test('the one before it in its run, by its series or by its name without the day', () => {
  const m = (path, extra = {}) => ({ path, title: path.split('/').pop().replace(/\.md$/, ''), date: /\d{4}-\d\d-\d\d/.exec(path)?.[0] ?? extra.date, dated: true, series: '', ...extra });
  const [a, b, c] = [m('Meetings/Crew meeting 1 Dec.md', { date: '2026-12-01' }), m('Meetings/Crew meeting 8 Dec.md', { date: '2026-12-08' }), m('Meetings/Crew meeting 15 Dec.md', { date: '2026-12-15' })];
  const other = m('Meetings/2026-12-09 Hall trustees.md');
  assert.equal(lastOfRun(c, [other, c, a, b]), b);
  assert.equal(lastOfRun(c, [b, a, c, other]), b, 'in any order');
  assert.equal(lastOfRun(a, [a, b, c, other]), null);
  const s = (path) => m(path, { series: 'Hall trustees' });
  const [x, y] = [s('Meetings/2026-12-02 Hall trustees.md'), s('Meetings/2026-12-16 Trustees, the short one.md')];
  assert.equal(lastOfRun(y, [other, x, y]), x, 'a series is told by its name, whatever the note is called');
});

test('start there: first on the agenda, moved up when it is on it already', () => {
  const add = (t, line) => addToSection(t, AGENDA_HEADING, 'Agenda', line, [/^notes?$/i]);
  const start = (text) => firstOnAgenda(text, 'Lift booking', add);
  assert.equal(start('# Crew\n\n## Agenda\n\n- [ ] Safety\n- [ ] Carried over: Lift booking\n  - ask Ana\n- [ ] Bins\n\n## Notes\n\n'), '# Crew\n\n## Agenda\n\n- [ ] Carried over: Lift booking\n  - ask Ana\n- [ ] Safety\n- [ ] Bins\n\n## Notes\n\n');
  assert.equal(start('## Agenda\n\n- [ ] Safety\n'), '## Agenda\n\n- [ ] Lift booking\n- [ ] Safety\n');
  assert.equal(start('## Agenda\n\n- [ ] \n\n## Notes\n'), '## Agenda\n\n- [ ] Lift booking\n\n## Notes\n');
  assert.equal(start('# Crew\n\n## Notes\n\n'), '# Crew\n\n## Agenda\n\n- [ ] Lift booking\n\n## Notes\n\n');
  const there = '## Agenda\n\n- [ ] Lift booking\n';
  assert.equal(start(there), there);
});

const { againstIn, changedOurMinds, readAgainst } = await load('src/shared/meets/against.ts');
const { decisionsIn } = await load('src/shared/decided.ts');
const { insteadOf } = await load('src/shared/meets/instead.ts');
const PEOPLE = ['Mia Tran', 'Tom Bell', 'Ana Duarte'];
const DONE = decisionsIn({
  path: 'Meetings/2026-12-01 Crew.md', title: '2026-12-01 Crew', day: '2026-12-01', with: ['Mia Tran', 'Tom Bell'],
  text: '## Decisions\n\n- The lamps cost no more than $1,250 for all twelve\n- The back door is painted dark green\n- We open the kitchen on Friday 26 February\n- Ana Duarte rings the hire place about the scissor lift\n- 60 guests at the street lunch\n- The paths are not lit after ten\n- We hire the marquee from the scouts\n- The bins go out on Mondays by the lane gate\n',
});
const says = (line, more = {}) => againstIn(line, DONE, { path: 'Meetings/2026-12-15 Crew.md', day: '2026-12-15', ours: () => true, rare: () => true, gone: new Set(), people: PEOPLE, ...more });
const sure = (line, more) => says(line, more).sure.map((a) => `${a.kind} ${a.now}`.trim());

test('a line that goes against what was settled is told: an amount, a day, a name, a colour, a number, yes for no', () => {
  assert.deepEqual(sure('- Mia says the lamps come to $1,480'), ['money $1,480']);
  assert.deepEqual(sure('- Back door painted blue'), ['choice blue']);
  assert.deepEqual(sure('- The kitchen opens on Sunday 7 March\n'), ['day Sunday 7 March']);
  assert.deepEqual(sure('- [ ] Tom Bell rings the hire place about the scissor lift'), ['who Tom Bell']);
  assert.deepEqual(sure('The street lunch is for 80 guests.'), ['count 80 guests']);
  assert.deepEqual(sure('The paths are lit after ten.'), ['no']);
  assert.deepEqual(sure('We buy the marquee from the scouts.'), ['choice buy']);
  assert.deepEqual(sure('The bins go out on Thursdays by the lane gate.'), ['day Thursdays']);
  const [a] = says('Talk.\n\n- Mia says the lamps come to $1,480').sure;
  assert.equal(a.line, 2);
  assert.equal(a.decision.words, 'The lamps cost no more than $1,250 for all twelve');
});

test('what agrees, wonders, or is about something else says nothing', () => {
  for (const line of ['The lamps come to $1,190.', 'Could the lamps go up to $1,480?', 'Maybe the back door is painted blue.', 'The back door is painted dark green already.', 'The kitchen opens on 26 February.', 'Postage for the lamps from the shop by the station is $30.', 'Sam painted the shed blue.', 'The lamps can’t cost $1,480.', 'The bins go out on Mondays.', 'Ana Duarte rings the hire place about the scissor lift on Friday.', 'The paths are not lit after ten.', 'The kitchen was cleaned on Sunday.', '## Agenda\n\n- Back door painted blue'])
    assert.deepEqual(sure(line), [], line);
});

test('the last decision about a thing is the one that stands', () => {
  const later = decisionsIn({ path: 'Meetings/2026-12-08 Crew.md', title: 'Crew', day: '2026-12-08', with: [], text: `## Decisions\n\n- The back door is painted blue${insteadOf('The back door is painted dark green', 'on 1 December', '2026-12-01 Crew')}\n- The lamps cost no more than $1,500 for all twelve\n` });
  assert.equal(later[0].words, 'The back door is painted blue', 'the tail is not words of the decision');
  assert.equal(later[0].instead, 'The back door is painted dark green');
  const at = { path: 'x.md', day: '2026-12-15', ours: () => true, rare: () => true, gone: new Set(), people: PEOPLE };
  const got = (line) => againstIn(line, [...DONE, ...later], at).sure.map((a) => a.decision.words);
  assert.deepEqual(got('Back door painted blue.'), []);
  assert.deepEqual(got('Back door painted dark green.'), ['The back door is painted blue']);
  assert.deepEqual(got('The lamps come to $1,480.'), [], 'settled higher since');
});

test('only this project’s, never what was put away, and never a week that has gone', () => {
  assert.deepEqual(sure('Back door painted blue.', { ours: () => false }), []);
  const [a] = says('Back door painted blue.').sure;
  assert.deepEqual(sure('So the back door is painted blue then.', { gone: new Set([a.key]) }), [], 'the same thing put another way');
  const gravel = decisionsIn({ path: 'a.md', title: 'a', day: '2026-11-20', with: [], text: 'Agreed: the gravel truck comes on Thursday.\n' });
  const at = (day) => againstIn('The gravel truck comes on Friday.', gravel, { path: 'x.md', day, ours: () => true, rare: () => true, gone: new Set(), people: [] }).sure.length;
  assert.equal(at('2026-11-23'), 1);
  assert.equal(at('2026-12-15'), 0, 'that was that week’s truck');
});

test('what is only near is left to the AI, and a no is a no', () => {
  const { sure: s, maybe } = says('Mia rang the shop by the station and the twelve lamps with their brass shades come to $1,480 now.');
  assert.equal(s.length, 0);
  assert.equal(maybe.length, 1);
  assert.deepEqual(readAgainst('1: yes', maybe), maybe);
  assert.deepEqual(readAgainst('1: no', maybe), []);
  assert.deepEqual(readAgainst('Sorry, I can’t say.', maybe), []);
});

test('we changed our mind: written as a decision that takes the place of the older one', () => {
  const add = (t, line) => addToSection(t, /^decisions/i, 'Decisions', line, [/^actions/i]);
  const tail = insteadOf('The back door is painted dark green', 'on 1 December', '2026-12-01 Crew');
  const text = '## Notes\n\n- so the back door is painted blue.\n\n## Actions\n\n- [ ] Buy the paint\n';
  assert.equal(changedOurMinds(text, { line: 2, words: 'so the back door is painted blue.' }, tail, () => false, add), '## Notes\n\n- so the back door is painted blue.\n\n## Decisions\n\n- The back door is painted blue (instead of “The back door is painted dark green”, settled on 1 December in [[2026-12-01 Crew]])\n\n## Actions\n\n- [ ] Buy the paint\n');
  const own = '## Decisions\n\n- Back door painted blue ^d1\n';
  assert.equal(changedOurMinds(own, { line: 2, words: 'Back door painted blue' }, tail, () => true, add), `## Decisions\n\n- Back door painted blue${tail} ^d1\n`);
});

test('changed in this very note, the older one is no longer held against it', () => {
  assert.deepEqual(sure('- Back door painted blue\n\n## Decisions\n\n- Back door painted blue (instead of “The back door is painted dark green”, settled on 1 December in [[2026-12-01 Crew]])\n'), []);
});

const { beside, thisOne, putIn, lineAt } = await load('src/shared/meets/beside.ts');
const two = (a, b) => beside({ path: 'a.md', text: a, day: '2026-12-01' }, { path: 'b.md', text: b, day: '2026-12-01' });
const PLAN = '---\nstatus: active\n---\n# Lunch\n\n## Food\n\n- Guests: 60\n- Soup and bread, from the cafe on the corner\n- [ ] Ask Ana for the long tables\n\n## Yard\n\nThe marquee goes by the north wall, away from the bins.\nThe gate stays open until ten.\n';
const LATER = '# Lunch, second go\n\n## Yard\n\nThe marquee goes by the south wall, away from the bins.\nThe gate stays open until ten.\n\n## Food\n\n* Guests: 65\n* Soup and bread, from the cafe on the corner\n* Cake after\n- [x] Ask Ana for the long tables ^t1\n';

test('two notes side by side: what both say folds away, whatever order it is said in', () => {
  const r = two(PLAN, LATER);
  assert.equal(r.alike, true);
  assert.deepEqual([r.same, r.other, r.onlyA, r.onlyB], [5, 2, 0, 1]);
  const others = r.rows.filter((x) => x.kind === 'other');
  assert.deepEqual(others.map((x) => [x.a.words, x.b.words]), [['Guests: 60', 'Guests: 65'], ['The marquee goes by the north wall, away from the bins.', 'The marquee goes by the south wall, away from the bins.']]);
  assert.deepEqual(others[1].saysA.filter((b) => b.off).map((b) => b.words.trim()), ['north']);
  assert.deepEqual(others[1].saysB.filter((b) => b.off).map((b) => b.words.trim()), ['south']);
});

test('“This one” puts it in the other and leaves everything else there alone', () => {
  const [guests, wall] = two(PLAN, LATER).rows.filter((x) => x.kind === 'other');
  assert.equal(thisOne(guests, 'a', LATER), LATER.replace('* Guests: 65', '* Guests: 60'));
  assert.equal(thisOne(guests, 'b', PLAN), PLAN.replace('- Guests: 60', '- Guests: 65'));
  assert.equal(thisOne(wall, 'b', PLAN), PLAN.replace('north', 'south'));
  // Written in since: found where it stands now, and not at all once it says something else.
  assert.equal(thisOne(wall, 'b', `New first line\n${PLAN}`), `New first line\n${PLAN.replace('north', 'south')}`);
  assert.equal(thisOne(wall, 'b', PLAN.replace('north', 'east')), null);
  const cake = two(PLAN, LATER).rows.find((x) => x.kind === 'only');
  assert.equal(putIn(cake, PLAN, lineAt(PLAN, cake.after)), PLAN.replace('on the corner\n', 'on the corner\n* Cake after\n'));
  assert.equal(putIn({ ...cake, after: -1 }, '# T\n\nWords.\n', null), '# T\n\n* Cake after\n\nWords.\n');
});

test('two notes that were never one: only the fact they disagree on is changed, and its own words stay', () => {
  const plan = '# Street lunch\n\nThe hall holds the tables.\nThere are 60 guests coming.\nParking is in the lane.\n';
  const call = '# Food call\n\nSpoke to the cafe about bread and soup for the 65 guests, they want a deposit first.\nThey close on Mondays.\n';
  const r = two(plan, call);
  assert.equal(r.alike, false);
  assert.deepEqual([r.same, r.other, r.onlyA, r.onlyB], [0, 1, 2, 1]);
  const [row] = r.rows.filter((x) => x.kind === 'other');
  assert.deepEqual([row.value.a.said, row.value.b.said], ['60', '65']);
  assert.equal(thisOne(row, 'a', call), call.replace('65 guests', '60 guests'));
});

test('two notes the same say so, and an empty one is no trouble', () => {
  const r = two(PLAN, PLAN.replaceAll('\n', '\r\n'));
  assert.deepEqual([r.other, r.onlyA, r.onlyB], [0, 0, 0]);
  assert.deepEqual(two('', '').rows, []);
  assert.equal(two(PLAN, '').onlyA, 7);
});

const K = await load('src/shared/meets/agenda-clock.ts');
const MIN = 60_000;
const AG = '---\ntype: meeting\n---\n# Crew\n\n## Agenda\n\n- [ ] Safety on the ladder (10 min)\n- [ ] **Paint** for the back door\n- [ ] What is left to buy ^b1\n\n## Notes\n\nTom rang.\n';
const tick = (t, words) => t.split('\n').map((l) => (l.includes(words) ? l.replace('[ ]', '[x]') : l)).join('\n');
const clock = (text, ran, min, more = {}) => K.clockOf(K.slotsOf(text), ran, { now: min * MIN, start: 0, total: 40, running: true, ahead: false, today: true, last: new Map(), ...more }).map((m) => m.words);

test('minutes written after an item are read, however they are put', () => {
  for (const [said, words, minutes] of [['Paint (10 min)', 'Paint', 10], ['Paint, 5 mins', 'Paint', 5], ['Paint - 15m', 'Paint', 15], ['Budget (1 hour)', 'Budget', 60], ['Budget (an hour and a half)', 'Budget', 90], ['Walk round, half an hour', 'Walk round', 30], ['Run of 10 m fencing', 'Run of 10 m fencing', null], ['20 min', '20 min', null]])
    assert.deepEqual(K.minutesIn(said), { words, minutes }, said);
});

test('the clock on the agenda: the rest share what is left, and it says when one eats the next', () => {
  let ran = K.follow(null, K.slotsOf(AG), MIN, 0);
  assert.equal(ran.began, 0);
  assert.deepEqual(clock(AG, ran, 1), ['9 minutes left', 'about 15 minutes', 'about 15 minutes']);
  assert.deepEqual(clock(AG, ran, 9.5)[0], 'less than a minute left');
  assert.deepEqual(clock(AG, ran, 10.2)[0], 'its time is up');
  assert.deepEqual(clock(AG, ran, 14)[0], '4 minutes into the next one');
  assert.deepEqual(clock(AG, ran, 26)[0], '16 minutes over');
  const two = tick(AG, 'ladder');
  ran = K.follow(ran, K.slotsOf(two), 14 * MIN, 0);
  // 26 minutes left for the two of them.
  assert.deepEqual(clock(two, ran, 14), ['took 14 minutes, 4 over', '13 minutes left', 'about 13 minutes']);
  assert.equal(K.follow(ran, K.slotsOf(two), 15 * MIN, 0), ran);
  const all = tick(tick(two, 'Paint'), 'buy');
  ran = K.follow(ran, K.slotsOf(all), 30 * MIN, 0);
  assert.deepEqual(clock(all, ran, 99, { running: false }), ['took 14 minutes, 4 over', 'took 16 minutes'], 'two ticked at once: only the first is known');
});

test('the clock says nothing it can’t know, and gives the next time what this one took', () => {
  const late = K.follow(null, K.slotsOf(AG), 20 * MIN, 0);
  assert.equal(late.since, 20 * MIN, 'opened well into it: counted from now');
  assert.deepEqual(clock(AG.replace(' (10 min)', ''), late, 25, { total: null }), ['5 minutes on this']);
  assert.deepEqual(clock(AG, null, 0, { running: false, ahead: true, today: false }), []);
  const last = new Map([[K.slotKey('Safety on the ladder'), 14], [K.slotKey('Carried over: Paint for the back door'), 17]]);
  const marks = K.clockOf(K.slotsOf(AG), null, { now: 0, start: 9e9, total: 40, running: false, ahead: true, today: false, last });
  assert.deepEqual(marks.map((m) => [m.words, m.give]), [['took 17 minutes last time', 20]], 'ten written against fourteen is near enough');
  assert.equal(K.giveMinutes('- [ ] What is left to buy ^b1', 20), '- [ ] What is left to buy (20 min) ^b1');
  assert.equal(K.giveMinutes('- [ ] Safety on the ladder (10 min)', 15), '- [ ] Safety on the ladder (15 min)');
  assert.equal(K.coveredLine('- Paint'), '- [x] Paint');
  assert.equal(K.coveredLine('  1. [/] Paint'), '  1. [x] Paint');
  assert.deepEqual(clock(AG.replace('(10 min)', '(50 min)'), K.follow(null, K.slotsOf(AG), 0, 0), 1), ['49 minutes left', 'no time left for this', 'no time left for this']);
});

const T = await load('src/shared/meets/turned.ts');
const note = (day, text, title = day) => ({ path: `Notes/${day} ${title}.md`, title, day, text });
const turned = (subject, notes) => { const told = T.aboutIt(subject, '2026-12-20', notes, PEOPLE, () => true); return T.stagesOf(subject, '2026-12-20', told, PEOPLE).map((s) => [s.first.day, s.is, s.was, s.again.length]); };
const THROUGH = [
  note('2026-03-04', 'Walked the yard.\n\nI think the lamps will be $1,480 for all twelve.\nThe lamps for the lane are $90 each.\n'),
  note('2026-04-02', '- Lamps still $1,480 for all twelve, says Tom.\n- Would the lamps cost less in winter?\n'),
  note('2026-06-10', 'Rang the shop. The lamps are $1,250 for all twelve if we fetch them ourselves.\n'),
  note('2026-09-01', 'The lamps: $1,250 for all twelve, agreed.\n\nThe hedge wants cutting.\n'),
];

test('one subject through time: what was thought, what is thought now, and the note where it turned', () => {
  assert.deepEqual(turned('what the lamps cost for all twelve', THROUGH), [['2026-03-04', '$1,480', undefined, 1], ['2026-06-10', '$1,250', '$1,480', 1]]);
  assert.deepEqual(turned('The lamps cost no more than $1,250 for all twelve', THROUGH.slice(2)), [['2026-06-10', '$1,250', undefined, 1]], 'always the same');
  assert.deepEqual(turned('the hedge along the wall', THROUGH), []);
  assert.deepEqual(turned('Back door paint', [note('2026-02-01', 'Paint the back door blue, I think.'), note('2026-05-01', 'Going with green for the back door paint.'), note('2026-05-03', 'Back door paint is not blue any more.')]), [['2026-02-01', 'blue', undefined, 0], ['2026-05-01', 'green', 'blue', 0]]);
});

test('what an AI says of the turn is held to the lines it was given', () => {
  const lines = THROUGH.map((n, i) => ({ path: n.path, title: n.title, day: n.day, line: i, words: `line ${i}` }));
  assert.deepEqual(T.readTurned('1\n2\n3*\n9*\n', lines).map((s) => [s.first.line, s.again.length]), [[0, 1], [2, 0]]);
  assert.deepEqual(T.readTurned('1\n2\n', lines), []);
  assert.deepEqual(T.readTurned('0', lines), []);
  assert.match(T.turnedAsk('the lamps', lines), /^Subject: the lamps\n\n1\. 2026-03-04: line 0\n/);
});

const S = await load('src/shared/meets/summary.ts');
const LONG = 'The hall kitchen was last painted when the bell was hung and nobody can find the tin. '.repeat(12);
const page = (short, body) => `---\nstatus: active\n---\n# Kitchen\n\n${short}\n\n## Paint\n\n${body}\n\n## The rest\n\n${LONG}\n`;
const SHORT = '> [!summary] In short, 10 December\n> The **lamps** cost $1,250 for all twelve. The back door is painted blue.\n> - Tom fetches the gravel on Friday, for 60 guests\n> - The paths are not lit after ten';
const BODY = '- The lamps are $1,250 for all twelve, fetched by us\n- [ ] Paint the back door blue\n\nTom Bell will fetch the gravel on Friday.\nWe expect 60 guests at the lunch.\nThe paths are not lit after ten.';
const stale = (now, then = page(SHORT, BODY)) => S.staleIn(now, () => then, PEOPLE);

test('a summary is known by its heading, its box or its first words, in a long note only', () => {
  assert.deepEqual(S.shortOf(page(SHORT, BODY)).says.map((s) => s.words), ['The lamps cost $1,250 for all twelve.', 'The back door is painted blue.', 'Tom fetches the gravel on Friday, for 60 guests', 'The paths are not lit after ten']);
  assert.deepEqual(S.shortOf(page('## Summary\n\nThe lamps are in. All is well there.\n', BODY)).says.length, 2);
  assert.deepEqual(S.shortOf(page('**In short:** the lamps are in.', BODY)).says.map((s) => s.words), ['the lamps are in.']);
  assert.equal(S.shortOf('# Kitchen\n\n## Summary\n\nThe lamps are in the shed.\n\nFew words.\n'), null);
  assert.equal(S.shortOf(page('Summaries of the week are kept elsewhere.', BODY)), null);
});

test('a line changed since the summary was written is named with the sentence that stands on it, and the word put right', () => {
  assert.deepEqual(stale(page(SHORT, BODY)), []);
  const lamps = stale(page(SHORT, BODY.replace('$1,250', '$1,480')));
  assert.deepEqual(lamps.map((s) => [s.says.words, s.was, s.now.words, s.fix]), [['The lamps cost $1,250 for all twelve.', 'The lamps are $1,250 for all twelve, fetched by us', 'The lamps are $1,480 for all twelve, fetched by us', 'The lamps cost $1,480 for all twelve.']]);
  assert.deepEqual(stale(page(SHORT, BODY.replace('door blue', 'door dark green'))).map((s) => s.fix), ['The back door is painted green.']);
  assert.deepEqual(stale(page(SHORT, BODY.replace('60 guests', '72 guests'))).map((s) => s.fix), ['Tom fetches the gravel on Friday, for 72 guests']);
  assert.deepEqual(stale(page(SHORT, BODY.replace('Tom Bell', 'Mia Tran'))).map((s) => s.fix), ['Mia fetches the gravel on Friday, for 60 guests']);
  assert.deepEqual(stale(page(SHORT, BODY.replace('on Friday', 'on Tuesday'))).map((s) => s.fix), ['Tom fetches the gravel on Tuesday, for 60 guests']);
  assert.deepEqual(stale(page(SHORT, BODY.replace('are not lit', 'are lit'))).map((s) => [s.says.words, s.fix]), [['The paths are not lit after ten', null]]);
  assert.deepEqual(stale(page(SHORT, `${BODY}\n\nThe lamps cost $1,480 for all twelve now.`)).map((s) => [s.was, s.fix]), [[null, 'The lamps cost $1,480 for all twelve.']]);
});

test('a line put another way, moved, or about something else leaves the summary alone', () => {
  for (const [why, body] of [
    ['reworded', BODY.replace('The lamps are $1,250 for all twelve, fetched by us', 'All twelve lamps come to $1,250 if we fetch them')],
    ['moved', BODY.split('\n').reverse().join('\n')],
    ['another sum', `${BODY}\n- The deposit is $350`],
    ['ticked', BODY.replace('[ ]', '[x]')],
    ['said elsewhere as well', `${BODY.replace('$1,250 for all twelve, fetched by us', '$1,250 or $1,480 for all twelve')}`],
  ]) assert.deepEqual(stale(page(SHORT, body)).map((s) => s.says.words), [], why);
});

test('the sentence is put right where it stands, with its marks', () => {
  const now = page(SHORT, BODY.replace('$1,250', '$1,480'));
  const [s] = stale(now);
  assert.equal(S.putRight(now, s.says, s.fix), now.replace('cost $1,250', 'cost $1,480'));
  assert.equal(S.putRight(now.replace('The **lamps**', 'These lamps'), s.says, s.fix), null);
  assert.equal(S.readFix('The paths are lit after ten', { says: { words: 'The paths are not lit after ten' }, now: { words: 'The paths are lit after ten.' } }), 'The paths are lit after ten');
  for (const bad of ['', 'The paths are lit after 11', 'One.\nTwo.', 'The council wants every garden bed watered by the school children']) assert.equal(S.readFix(bad, { says: { words: 'The paths are not lit after ten' }, now: { words: 'The paths are lit after ten.' } }), null);
});

const J = await load('src/shared/meets/subjects.ts');
const { BOAT, GARDEN, PAINT, three } = await import('./three-subjects.mjs');
const M = await load('src/shared/mould/index.ts');
const ON = { today: '2026-12-29', taken: () => false, projects: 'Projects' };
const split = (text, path = 'Work/Bits and pieces.md') => J.subjectsOf(path, text, ON);
const done = (text, path = 'Work/Bits and pieces.md') => split(text, path).steps.reduce((d, s) => M.take(d, s, ON), M.startDraft(path, text));

test('a long note in three stretches that share no words comes apart, and one that is about one thing does not', () => {
  const s = split(three());
  assert.deepEqual(s.subjects.map((x) => [x.title, x.stays]), [['The hall painters', false], ['School garden', false], ['Ravi’s boat', false]]);
  assert.equal(three().split('\n')[s.subjects[1].line], '## School garden');
  const d = done(three());
  assert.deepEqual(Object.keys(d.others), ['Work/The hall painters.md', 'Work/School garden.md', 'Work/Ravi’s boat.md']);
  assert.deepEqual(M.lostFrom(d), []);
  // What the note is named after stays in it.
  assert.deepEqual(split(three(), 'Work/The boat.md').subjects.map((x) => x.stays), [false, false, true]);
  assert.deepEqual(Object.keys(done(three(), 'Work/The boat.md').others).length, 2);
  for (const [why, text] of [
    ['short', three().slice(0, 4000)],
    ['two', `# Bits\n\n## Hall painters\n\n${PAINT}\n\n## Garden\n\n${GARDEN}\n\n## Garden beds\n\n${GARDEN}`],
    ['a diary', three(['Monday 4 January', 'Tuesday 5 January', 'Friday 8 January'])],
    ['steps', three(['Step 1: paint', 'Step 2: plant', 'Step 3: float her'])],
    ['one thread', three().replaceAll('\n\n', '\n\nFestival weekend. ')],
    ['only the usual parts', three(['Notes', 'Actions', 'Background'])],
  ]) assert.equal(split(text), null, why);
});

test('a subject spread through the note goes as one, headings in bold count, and with none the words show the turns', () => {
  const [a, b] = [BOAT.slice(0, BOAT.indexOf('Antifoul goes')), BOAT.slice(BOAT.indexOf('Antifoul goes'))];
  const spread = `# Bits\n\n## Engine\n\n${a}\n\n## Hall painters\n\n${PAINT}\n\n## Garden\n\n${GARDEN}\n\n## Hull and mooring\n\n${b}\n`;
  assert.deepEqual(split(spread).subjects.map((x) => x.parts), [['Engine', 'Hull and mooring'], ['Hall painters'], ['Garden']]);
  const d = done(spread);
  assert.match(d.others['Work/Engine.md'].text, /## Hull and mooring\n/);
  assert.deepEqual(M.lostFrom(d), []);
  const bold = `Started as one list.\n\n**Hall painters**\n${PAINT.replace('### Left over from last time\n\n', '')}\n\n**Garden**\n${GARDEN}\n\n**The boat**\n${BOAT}\n`;
  assert.deepEqual(split(bold)?.subjects.map((x) => x.title), ['Hall painters', 'Garden', 'The boat']);
  const bare = [PAINT.replace('### Left over from last time\n\n', ''), GARDEN, BOAT].join('\n\n');
  const runs = split(bare);
  assert.deepEqual(runs?.subjects.map((x) => x.title), ['Paint and frames', 'Beans and basil', 'Pump and Ravi']);
  assert.deepEqual(M.lostFrom(done(bare)), []);
  assert.deepEqual(runs.subjects.map((x) => [PAINT, GARDEN, BOAT].findIndex((t) => t.startsWith(bare.split('\n')[x.line].slice(0, 20)))), [0, 1, 2]);
  // Given a better name before it is kept, the note it became has it too.
  const better = M.take(done(bare), { op: 'rename', id: done(bare).page.parts[2].id, title: 'Ravi’s boat' }, ON);
  assert.deepEqual(Object.keys(better.others), ['Work/Paint and frames.md', 'Work/Beans and basil.md', 'Work/Ravi’s boat.md']);
  assert.match(better.others['Work/Ravi’s boat.md'].text, /^# Ravi’s boat\n/);
  assert.match(M.draftText(better), /## Ravi’s boat\n\nNow a note of its own: \[\[Ravi’s boat\]\]/);
});

test('every link into what moved goes with it, in the note, in the new ones and everywhere else', () => {
  const text = three().replace('Started this', 'See [[#Left over from last time|the tins]], [[#School garden]] and [[Ferry times]]. Started this').replace('Snails in', 'As with [[#The hall painters]], and [[#Bits and pieces]]. Snails in');
  const d = done(text);
  const files = Object.fromEntries(M.jobOf(d).files.map((f) => [f.path, f.text]));
  assert.match(files['Work/Bits and pieces.md'], /See \[\[The hall painters#Left over from last time\|the tins\]\], \[\[School garden\]\] and \[\[Ferry times\]\]/);
  assert.match(files['Work/School garden.md'], /As with \[\[The hall painters\]\], and \[\[Bits and pieces#Bits and pieces\]\]/);
  const [other, ...none] = M.linksOf(d, [
    { path: 'Diary/Mon.md', text: 'Tins: [[Bits and pieces#Left over from last time]], ![[Work/Bits and pieces#The hall painters]], [[Bits and pieces#The hall painters#Left over from last time|there]], [[Bits and pieces#^gloss]], [[Bits and pieces]], [[Other#School garden]], [[#School garden]].\r\n' },
    { path: 'Diary/Tue.md', text: 'Only [[Bits and pieces]] and [[School garden]].' },
    { path: 'Work/School garden.md', text: 'never read' },
  ]);
  assert.equal(other.text, 'Tins: [[The hall painters#Left over from last time]], ![[The hall painters]], [[The hall painters#Left over from last time|there]], [[The hall painters#^gloss]], [[Bits and pieces]], [[Other#School garden]], [[#School garden]].\r\n');
  assert.deepEqual(none, []);
});

const W = await load('src/shared/meets/stood.ts');
test('who spoke for a decision is written after it in plain words and read back', () => {
  const line = '- The back door is dark green ^d1';
  const stood = { for: ['Mia Tran', 'Tom Bell'], against: [{ who: 'Ana Duarte', why: 'too dear' }] };
  const next = W.withStood(line, stood);
  assert.equal(next, '- The back door is dark green — for Mia Tran and Tom Bell; against Ana Duarte (too dear) ^d1');
  assert.deepEqual(W.splitStood(next.replace(/ \^d1$/, '')), { words: '- The back door is dark green', stood });
  assert.equal(W.withStood(next, { for: ['Mia Tran'], against: [] }), '- The back door is dark green — wanted by Mia Tran ^d1');
  assert.deepEqual(W.splitStood('The door is green — wanted by Mia Tran and Tom Bell').stood.for, ['Mia Tran', 'Tom Bell']);
  assert.deepEqual(W.splitStood('The door is green — for Mia', (n) => n === 'Mia').stood.for, ['Mia']);
  assert.equal(W.withStood(next, null), line);
  assert.equal(W.stoodSaid(stood), 'Mia Tran and Tom Bell wanted it. Ana Duarte was against it: too dear.');
  assert.deepEqual(W.splitStood('The door is green — against Ana: too dear.').stood, { for: [], against: [{ who: 'Ana', why: 'too dear' }] });
  // Words of the decision's own.
  for (const own of ['We meet at seven — for Friday', 'Two coats — for the hall', 'Order the lamps — for Harbour House', 'Paint it - not against the wall', 'The keys go back — wanted by Friday']) assert.equal(W.splitStood(own).stood, null, own);
});

test('who wanted it and who didn’t is found in the minutes and in what was said, and only about that decision', () => {
  const who = (text, of = 'The back door is dark green') => W.whoStood(of, text, PEOPLE)?.stood ?? null;
  assert.deepEqual(who('Mia and Tom wanted the green, but Ana wasn’t keen because it’s too dear.'), { for: ['Mia Tran', 'Tom Bell'], against: [{ who: 'Ana Duarte', why: 'too dear' }] });
  assert.deepEqual(who('## Decisions\n\n- The back door is dark green\n  - Ana was against it: it shows the dirt\n'), { for: [], against: [{ who: 'Ana Duarte', why: 'it shows the dirt' }] });
  assert.deepEqual(who('> **0:41** *Tom Bell:* Dark green for the back door then.\n> **0:52** *Ana Duarte:* I’m not keen, it’s too dear.\n> **1:02** *Mia Tran:* I like the green.'), { for: ['Mia Tran'], against: [{ who: 'Ana Duarte', why: 'too dear' }] });
  // Another Ana in the notes is not the one who was there.
  const said = 'Ana wasn’t keen on the green.';
  assert.equal(W.whoStood('The back door is dark green', said, [], null, [...PEOPLE, 'Ana Wells']), null);
  assert.deepEqual(W.whoStood('The back door is dark green', said, ['Ana Duarte'], null, [...PEOPLE, 'Ana Wells']).stood.against, [{ who: 'Ana Duarte' }]);
  for (const other of [
    'Ana wasn’t keen on the ferry times.', 'Tom liked the chairs at the school.', 'Mia wanted more time for lunch.',
    'The back door is dark green.\n\nThe lunch is at noon.\n\nThe chairs come on Friday.\n\nAna wasn’t happy about it.', 'Ana opens the back door at seven.',
  ]) assert.equal(who(other), null, other);
});

const { takenBack } = await load('src/shared/meets/undone.ts');
test('Undo takes back what the press wrote and leaves what was typed since', () => {
  const was = '# Crew\n\nThe lamps come to $1,250.\n\n## Notes\n\n- lamps come to $1,480\n';
  const wrote = `${was}\n## Decisions\n\n- Lamps come to $1,480 (instead of $1,250)\n`;
  assert.equal(takenBack(wrote, was, wrote), was, 'nothing typed since');
  const typed = wrote.replace('- lamps come to $1,480\n', '- lamps come to $1,480\n- Tom will ring the shop\n');
  assert.equal(takenBack(typed, was, wrote), was.replace('- lamps come to $1,480\n', '- lamps come to $1,480\n- Tom will ring the shop\n'));
  // One word of a sentence, with a line written over it.
  const right = was.replace('$1,250', '$1,480');
  assert.equal(takenBack(`Bring the ladder.\n${right}`, was, right), `Bring the ladder.\n${was}`);
  // What was written has itself been changed, or stands there twice: nothing is guessed.
  assert.equal(takenBack(wrote.replace('(instead of $1,250)', '(instead of the old price)'), was, wrote), null);
  assert.equal(takenBack(`${right}\nThe lamps come to $1,480.\n`, was, right), null);
  // Taken out rather than put in.
  assert.equal(takenBack('One\n\nThree\nFour\n', 'One\nTwo\n\nThree\n', 'One\n\nThree\n'), null);
});

const { insteadLetter } = await load('src/shared/meets/needless.ts');
test('the note that replaces a meeting names each thing once', () => {
  const settled = [
    { item: 'The gravel for the paths', by: { is: 'decision', words: 'The gravel for the paths comes from the quarry' } },
    { item: 'Skip hire?', by: { is: 'decision', words: 'Greta brings the trailer on Friday.' } },
    { item: 'Order the lamps', by: { is: 'done', words: 'Order the lamps' } },
  ];
  const { words, subject } = insteadLetter({ name: 'Painters and paths', on: 'on Thu 31 Dec', people: ['Mia Tran'], settled });
  assert.match(words, /\n- The gravel for the paths comes from the quarry\.\n- Skip hire: Greta brings the trailer on Friday\.\n- Order the lamps: done\.\n/);
  assert.equal(subject, 'No need to meet on Thu 31 Dec: Painters and paths');
});
