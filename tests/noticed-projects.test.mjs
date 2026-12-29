// node --test tests/noticed-projects.test.mjs — what is noticed about projects and people. Each finder is tried first on
// what it must say nothing about, then on what it is for.
import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { load } from './desk-load.mjs';
import { iso, library } from './noticed-kit.mjs';

const open = [];
const lib = async (...a) => { const l = await library(...a); open.push(l); return l; };
after(() => open.forEach((l) => l.close()));
const says = async (id, notes, more) => (await lib(notes, more)).found(id);
const person = (name, props = '') => ({ [`People/${name}.md`]: `---\ntype: person\n${props}---\n# ${name}\n` });
const project = (name, steps, { status = 'active', props = '', more = '' } = {}) => ({ [`Projects/${name}/${name}.md`]: `---\ntype: project\nstatus: ${status}\n${props}---\n# ${name}\n\n## What's next\n${steps.join('\n')}\n${more}` });
const meeting = (title, n, body, who = [], props = '') => ({ [`Meetings/${iso(n)} ${title}.md`]: `---\ntype: meeting\ndate: ${iso(n)}\n${who.length ? `attendees: [${who.join(', ')}]\n` : ''}${props}---\n# ${title}\n\n${body}\n` });
const at = (name) => `Projects/${name}/${name}.md`;
const PEOPLE = { ...person('Mia Tran'), ...person('Tom Bell'), ...person('Noor Haddad') };
/** The next weekday from n days on, so a day that is asked for never lands on a weekend by chance. */
const work = (n) => { for (let i = n; ; i++) if (![0, 6].includes(new Date(`${iso(i)}T12:00`).getDay())) return i; };

describe('the last safe day to ask', () => {
  const did = (who, days) => days.map((d, i) => `- [x] ${['Order the gravel', 'Quote for the edging', 'Send the paint chart', 'Price the lamps'][i]} — ${who} ➕ ${iso(-30 - i * 7)} ✅ ${iso(-30 - i * 7 + d)}`);
  const DAY = work(8);
  const step = `- [ ] Order the tiles — Mia Tran 📅 ${iso(DAY)}`;

  test('silent with too little to go on, or nothing like a habit', async () => {
    assert.deepEqual(await says('last-day', { ...PEOPLE, ...project('Yard', [...did('Mia Tran', [9, 8]), step]) }), [], 'twice is not a habit');
    assert.deepEqual(await says('last-day', { ...PEOPLE, ...project('Yard', [...did('Mia Tran', [2, 60, 15, 35]), step]) }), [], 'any time at all');
    assert.deepEqual(await says('last-day', { ...PEOPLE, ...project('Yard', [...did('Mia Tran', [1, 1, 1, 1]), step]) }), [], 'always done the next day');
    assert.deepEqual(await says('last-day', { ...PEOPLE, ...project('Yard', [...did('Mia Tran', [0, 0, 0, 0]), step]) }), [], 'written down when it was done');
  });
  test('silent when it is theirs already, over, far off or late', async () => {
    const usual = did('Mia Tran', [9, 8, 9, 10]);
    const quiet = async (line, extra = {}, more) => assert.deepEqual(await says('last-day', { ...PEOPLE, ...project('Yard', [...usual, line], more), ...extra }), [], line);
    await quiet(step.replace('Order', 'Asked, order'));
    await quiet(step.replace('[ ]', '[/]'));
    await quiet(step.replace('— Mia Tran', '— waiting on Mia Tran'));
    await quiet(step.replace(iso(DAY), iso(60)));
    await quiet(step.replace(iso(DAY), iso(-2)));
    await quiet(step.replace(` 📅 ${iso(DAY)}`, ''));
    await quiet(`${step} 🔁 every week`);
    await quiet(step, {}, { status: 'done' });
    await quiet(step, {}, { status: 'on hold' });
    await quiet(step, meeting('Yard walk', -2, 'Mia will order the tiles for the yard.', ['Sam Rivers', 'Mia Tran'], 'project: "[[Yard]]"\n'));
    await quiet(step, { 'Letters/Tiles.md': `---\ntype: email\nfrom: Sam Rivers <sam@example.com>\nto: Mia Tran <mia@example.com>\ndate: ${iso(-1)}\nsubject: Tiles\n---\nCould you order the tiles?\n` });
  });
  test('says who, what, by when, and what it is read from', async () => {
    const [n, ...more] = await says('last-day', { ...PEOPLE, ...project('Yard', [...did('Mia Tran', [9, 8, 9, 10]), step]) });
    assert.equal(more.length, 0);
    assert.match(n.words, /^Ask Mia now for “Order the tiles”$|^Ask Mia today for “Order the tiles”$/);
    assert.match(n.say, /^Mia’s last four took about 9 days each, and it is needed on /);
    assert.deepEqual(n.about, [at('Yard'), 'People/Mia Tran.md']);
    assert.equal(n.acts[0].label, 'Write to Mia');
    assert.match(n.acts[0].of.words, /^Hi Mia,\n\nCould you order the tiles for Yard\? I need it by /);
    assert.doesNotMatch(n.acts[0].of.words, /\d{4}-\d{2}|—/);
  });
  test('what waits on it is wanted sooner than it is, and several for one person are one line', async () => {
    const usual = did('Mia Tran', [9, 8, 9, 10]);
    const [n] = await says('last-day', { ...PEOPLE, ...project('Yard', [...usual, `- [ ] Order the tiles — Mia Tran 🆔 tiles 📅 ${iso(40)}`, `- [ ] Lay the floor ⛔ tiles 📅 ${iso(DAY)}`]) });
    assert.match(n.words, /“Order the tiles”/);
    const [two, ...rest] = await says('last-day', { ...PEOPLE, ...project('Yard', [...usual, step, step.replace('tiles', 'grout')]) });
    assert.equal(rest.length, 0);
    assert.match(two.words, /“Order the (?:tiles|grout)” and one more thing$/);
    assert.match(two.acts[0].of.words, /- Order the tiles, by /);
  });
  test('what they did for a project that is over counts too', async () => {
    const [n] = await says('last-day', { ...PEOPLE, ...project('Shed', did('Mia Tran', [9, 8, 9, 10]), { status: 'done' }), ...project('Yard', [step]) });
    assert.match(n.words, /“Order the tiles”/);
  });
  test('somebody with nothing behind them goes by how long such things took', async () => {
    const like = (name, d, i) => `- [x] ${name} — ${['Tom Bell', 'Noor Haddad', 'Mia Tran'][i]} ➕ ${iso(-60 - i)} ✅ ${iso(-60 - i + d)}`;
    const [n] = await says('last-day', { ...PEOPLE, ...person('Ola Berg'), ...project('Yard', [like('Order the porch window glass', 14, 0), like('Window glass for the shed', 15, 1), like('Window glass for the kitchen', 13, 2), `- [ ] Window glass for the attic — Ola Berg 📅 ${iso(work(12))}`]) });
    assert.match(n.say, /^The last three like it took about 2 weeks each, and it is needed on /);
  });
});

describe('the lesson at the right moment', () => {
  const HALL = (words, more = '') => project('Bell Street hall', ['- [x] Paint the porch'], { status: 'done', more: `\n## Lessons\n\n${words}\n${more}` });
  const porch = (step, more) => project('Lane kiosk', [step, '- [ ] Sweep up'], more);

  test('silent about what is only near it, done already, over, or far off', async () => {
    const glass = '- Order the porch glass before the frames, it takes nine weeks';
    const quiet = async (notes, why) => assert.deepEqual(await says('lesson', notes), [], why);
    await quiet({ ...HALL(glass), ...porch('- [ ] Order the coffee cups') }, 'only the ordering is the same');
    await quiet({ ...HALL(glass), ...porch('- [ ] Paint the porch railing') }, 'one word in common, and not what it is about');
    await quiet({ ...HALL(glass), ...porch('- [x] Order the porch glass') }, 'past it');
    await quiet({ ...HALL(glass), ...porch('- [ ] Order the porch glass', { status: 'done' }) }, 'over');
    await quiet({ ...HALL(glass), ...project('Lane kiosk', ['- [ ] Sweep up', '- [ ] Set out', '- [ ] Pour the slab', `- [ ] Order the porch glass 📅 ${iso(70)}`]) }, 'ten weeks off');
    await quiet({ ...HALL(glass), ...porch('- [ ] Fit the porch glass', { more: '- [ ] Order the porch glass before the frames, nine weeks\n' }) }, 'the plan does it');
    await quiet({ ...HALL('- Did we order the porch glass too late?'), ...porch('- [ ] Order the porch glass') }, 'a question teaches nothing');
    await quiet({ ...HALL('TBC'), ...porch('- [ ] Order the porch glass') }, 'nothing written yet');
    await quiet({ ...porch('- [ ] Order the porch glass'), ...meeting('Bell and Co', -30, '## Next time\n\n- Ask about the porch glass\n\nNext time we meet, the porch glass.') }, 'what to bring up next time is not a lesson');
    await quiet(project('Lane kiosk', ['- [ ] Order the porch glass'], { more: `\n## Lessons\n\n${glass}\n` }), 'its own');
    const common = [1, 2, 3, 4, 5, 6].map((i) => project(`Hut ${i}`, ['- [x] Order the porch glass'], { status: 'done' }));
    await quiet(Object.assign({}, ...common, HALL(glass), porch('- [ ] Order the porch glass')), 'said of everything');
  });
  test('comes back in its own words, with where it came from', async () => {
    const [n, ...more] = await says('lesson', { ...HALL('- Order the porch glass before the frames, it takes nine weeks.'), ...porch(`- [ ] Order the porch glass 📅 ${iso(5)}`) });
    assert.equal(more.length, 0);
    assert.equal(n.words, 'You learned this on Bell Street hall: “Order the porch glass before the frames, it takes nine weeks”');
    assert.equal(n.say, 'Lane kiosk is coming to “Order the porch glass”.');
    assert.deepEqual(n.on, ['today', 'project', 'note']);
    assert.deepEqual(n.about, [at('Lane kiosk')]);
    assert.deepEqual(n.acts.map((a) => [a.label, a.project ?? a.path]), [['Add it as a step', at('Lane kiosk')], ['Open it', at('Bell Street hall')]]);
  });
  test('read from a line that says so, by the one thing it is about, and kept off today until it is near', async () => {
    const said = { 'Notes/Looking back.md': '# Looking back\n\nNext time, order the glass first.\nLesson: the plumber needs the drawings two weeks ahead\n' };
    const [n, ...more] = await says('lesson', { ...said, ...porch(`- [ ] Order the glass 📅 ${iso(16)}`) });
    assert.equal(more.length, 0);
    assert.equal(n.words, 'You learned this on Looking back: “Order the glass first”');
    assert.deepEqual(n.on, ['project', 'note']);
    const [p] = await says('lesson', { ...said, ...porch('- [ ] Book the plumber and send the drawings') });
    assert.match(p.words, /plumber needs the drawings/);
    assert.deepEqual(p.acts.map((a) => a.is), ['open'], 'nothing to do in it, so it is only opened');
  });
});

describe('the thing you keep moving', () => {
  const line = (n) => `- [ ] Paint the shed — Sam Rivers 📅 ${iso(n)}`;
  /** The project as each of these days left it: [the day it was, the day the step was then for]. */
  const kept = (moves, name = 'Yard') => ({ plans: { [at(name)]: moves.map(([on, due]) => [iso(on), project(name, [line(due)])[at(name)]]) } });
  const six = [[-60, -50], [-49, -40], [-39, -30], [-29, -20], [-19, -10], [-9, 4]];

  test('silent when it was brought forward, moved a few times and still ahead, done, or under way', async () => {
    const quiet = async (step, moves, why, more) => assert.deepEqual(await says('moving', project('Yard', [step], more), kept(moves)), [], why);
    await quiet(line(4), [[-30, 10], [-20, 8], [-15, 7], [-10, 6], [-8, 5], [-5, 4]], 'sooner each time');
    await quiet(line(4), six.slice(2), 'three times, and not late');
    await quiet(line(-1), [[-20, -12], [-11, -6], [-5, -1]], 'twice');
    await quiet(line(4).replace('[ ]', '[x]'), six, 'done');
    await quiet(line(4).replace('[ ]', '[/]'), six, 'begun');
    await quiet(line(4), six, 'resting', { status: 'on hold' });
    await quiet(`${line(4)} 🔁 every week`, six, 'it comes round');
    await quiet(line(4), [[-9, -8], [-9, 0], [-9, 1], [-9, 2], [-9, 4]], 'all in one afternoon');
  });
  test('says how often, from when, and gives the four ways out', async () => {
    const [n, ...more] = await says('moving', project('Yard', [line(4)]), kept(six));
    assert.equal(more.length, 0);
    assert.equal(n.words, '“Paint the shed” has been put off five times');
    assert.match(n.say, /^It was first for \w+ \d+ \w+( \d{4})?, and is now for /);
    assert.equal(n.acts[0].slip, 'moving');
    assert.equal(n.acts[0].with.raw, line(4));
    const [late] = await says('moving', project('Yard', [line(-1)]), kept([[-40, -30], [-29, -20], [-19, -10], [-9, -1]]));
    assert.match(late.words, /put off three times$/);
    assert.match(late.say, /and is now late\.$/);
    assert.ok(late.on.includes('today'));
  });
  test('followed through a change of words, and wherever it is written', async () => {
    const plans = { plans: { [at('Yard')]: six.map(([on, due], i) => [iso(on), project('Yard', [line(due).replace('Paint the shed', i < 3 ? 'Paint the garden shed' : 'Paint the garden shed green')])[at('Yard')]]) } };
    const [n] = await says('moving', project('Yard', [line(4).replace('Paint the shed', 'Paint the garden shed green')]), plans);
    assert.match(n.words, /five times/);
    const F = await load('src/shared/noticed/put-off.ts');
    let days = {};
    for (const [on, due] of six) ({ days } = F.followDays(days, [{ path: on < -30 ? 'Daily/Then.md' : 'Daily/Now.md', words: 'Paint the shed', day: iso(due) }], iso(on)));
    assert.deepEqual(Object.keys(days), ['Daily/Now.md']);
    assert.equal(days['Daily/Now.md']['paint the shed'].off.length, 5, 'carried from one day’s note to the next');
  });
  test('made smaller it is two lines, the first with its day, and one again', async () => {
    const { smaller } = await load('src/shared/noticed/finders/moving.ts');
    const { putChanges } = await load('src/shared/carry/index.ts');
    const raw = '  - [ ] Paint the shed 🆔 shed — Mia Tran 📅 2027-01-08';
    const next = smaller(raw, ['Buy the paint', ' ', 'Paint two walls'], '2027-01-08');
    assert.equal(next, '  - [ ] Buy the paint — Mia Tran 📅 2027-01-08\n  - [ ] Paint two walls — Mia Tran 🆔 shed');
    const text = `# Yard\r\n\r\n${raw}\r\n- [ ] Sweep\r\n`;
    const there = putChanges(text, [{ path: 'a.md', line: 2, text: raw, next }]);
    assert.equal(there.text, `# Yard\r\n\r\n${next.replace('\n', '\r\n')}\r\n- [ ] Sweep\r\n`);
    assert.equal(putChanges(there.text, there.did.map((c) => ({ ...c, text: c.next, next: c.text }))).text, text);
    assert.equal(putChanges(there.text.replace('two walls', 'three walls'), there.did.map((c) => ({ ...c, text: c.next, next: c.text }))).did.length, 0, 'changed since, it is left');
  });
});

describe('said three times', () => {
  const WHO = ['Sam Rivers', 'Mia Tran', 'Tom Bell'];
  /** Four crew meetings a week apart, the last of them five days ago. */
  const crew = (bodies, first = -26) => Object.assign({}, ...bodies.map((b, i) => meeting('Crew meeting', first + i * 7, b, WHO)));
  const Q = (w) => `## Questions\n\n- ? ${w}`;
  const door = [Q('Who is painting the floor?'), Q('Who fixes the lane door?'), '## Agenda\n\n- The lane door', '## Actions\n\n- [ ] Get a price for the lane door — Tom Bell'];

  test('silent on a habit, a gap, or something dealt with', async () => {
    const quiet = async (bodies, why, extra = {}, first) => assert.deepEqual(await says('three-times', { ...PEOPLE, ...crew(bodies, first), ...extra }), [], why);
    await quiet(Array(4).fill('## Agenda\n\n- Lane door sales\n- Roast log\n- Any other business'), 'on every agenda');
    await quiet([door[1], door[2], 'Nothing much.', door[3]], 'a meeting it did not come up in');
    await quiet([door[0], door[1], door[2], '## Actions\n\n- [ ] Paint the back door'], 'another door');
    await quiet([door[0], door[1], door[2], `${door[3]} · by ${iso(3)}`], 'somebody has it, with a day');
    await quiet([door[0], door[1], door[2], `${door[3]}\n\n## Decisions\n\n- Leave the lane door until spring`], 'decided');
    await quiet([door[0], door[1], `${door[2]}\n\n## Actions\n\n- [x] Ring about the lane door`, door[3]], 'something was done');
    await quiet(door, 'done in the project', project('Yard', [`- [x] Fix the lane door ✅ ${iso(-3)}`]));
    await quiet(door, 'decided somewhere else', { [`Daily/${iso(-2)}.md`]: `# ${iso(-2)}\n\nWe decided to close off the lane door for good.\n` });
    await quiet(door, 'long over', {}, -150);
    await quiet(['Quiet week.', Q('When does the yard crew meeting start?'), Q('Is the yard crew bigger?'), Q('Who tells the yard crew?')], 'only what the meetings are about', project('Yard crew', ['- [ ] Sweep up']));
    await quiet(['Quiet week.', Q('Who is on Friday?'), Q('Who is on Friday?'), Q('Who is on Friday?')], 'nothing it is about');
  });
  test('brought up once, with its days, and each meeting to open', async () => {
    const notes = { ...PEOPLE, ...crew(door) };
    const l = await lib(notes);
    const [n, ...more] = await l.found('three-times');
    assert.equal(more.length, 0);
    assert.equal(n.words, '“The lane door” has come up in three meetings running, with nothing done about it in your notes');
    assert.match(n.say, /^Crew meeting: \w+ \d+ \w+.*, .* and /);
    assert.equal(n.from.length, 3);
    assert.deepEqual(n.on, ['today', 'meeting', 'project']);
    assert.deepEqual([n.acts[0].is, n.acts[0].words, n.acts[0].due], ['task', 'Settle the lane door', iso(2)]);
    // The one to come is where it is wanted, when there is a note for it already.
    l.put(`Meetings/${iso(2)} Crew meeting.md`, meeting('Crew meeting', 2, '## Agenda\n', WHO)[`Meetings/${iso(2)} Crew meeting.md`]);
    assert.equal((await l.found('three-times'))[0].about[0], `Meetings/${iso(2)} Crew meeting.md`);
  });
  test('a thing with common words, in notes full of them', async () => {
    const doors = Object.assign({}, ...['Mill', 'Hill', 'Bell', 'Quay', 'Pier', 'Dock'].map((n) => project(n, ['- [ ] Hang the front door', '- [x] Paint the lane wall', '- [ ] Oil the shed door'])));
    const [n] = await says('three-times', { ...PEOPLE, ...doors, ...crew(door) });
    assert.match(n.words, /^“The lane door” has come up in three meetings running/);
  });
  test('an agenda that didn’t always have it, and meetings only the people have in common', async () => {
    const A = (...w) => `## Agenda\n\n- Roast log\n${w.map((x) => `- ${x}`).join('\n')}`;
    const [n] = await says('three-times', { ...PEOPLE, ...crew([A(), A('Lease on the kiosk'), A('The kiosk lease'), A('Kiosk lease again')]) });
    assert.match(n.words, /kiosk/i);
    const with_ = ['Tiles and light', 'Second walk through', 'Sorting the order'].map((t, i) => meeting(t, -30 + i * 9, Q('Which grout for the sauna floor?'), WHO, 'project: "[[Yard]]"\n'));
    const [p, ...more] = await says('three-times', Object.assign({ ...PEOPLE, ...project('Yard', ['- [ ] Sweep up']) }, ...with_));
    assert.equal(more.length, 0);
    assert.ok(p.about.includes(at('Yard')));
    assert.match(p.acts[0].words, /^Settle this: Which grout for the sauna floor\?$/);
  });
});

describe('the first bad sign', () => {
  const ticks = (days) => days.map((d, i) => `- [x] ${['Measure up', 'Order the timber', 'Lay the floor', 'Hang the door', 'Paint the walls', 'Clear the site'][i]} ✅ ${iso(d)}`);
  /** Finished, due on `due`, with steps ticked on those days. */
  const past = (name, due, days, more = {}) => project(name, ticks(days), { status: 'done', props: `due: ${iso(due)}\n`, ...more });
  const LATE = { ...past('Boat shed', -200, [-260, -255, -235, -230, -180]), ...past('Mill lane cafe', -100, [-150, -148, -130, -128, -80]) };
  const FINE = past('Bell Street hall', -60, [-90, -86, -82, -76, -70, -62]);
  const now = (days, more = {}) => project('Harbour kiosk', [...ticks(days), '- [ ] Fit the counter', '- [ ] Sign it off'], { props: `due: ${iso(40)}\nstarted: ${iso(-60)}\n`, ...more });

  test('silent without a history, or one that doesn’t tell them apart', async () => {
    const quiet = async (notes, why) => assert.deepEqual(await says('bad-sign', notes), [], why);
    await quiet({ ...now([-40, -30, -18]) }, 'nothing finished yet');
    await quiet({ ...past('Boat shed', -200, [-260, -255, -235, -230, -180]), ...FINE, ...now([-40, -30, -18]) }, 'only one ran late');
    await quiet({ ...LATE, ...now([-40, -30, -18]) }, 'none on time to set them against');
    await quiet({ ...LATE, ...past('Bell Street hall', -60, [-120, -116, -92, -76, -70, -62]), ...now([-40, -30, -18]) }, 'one on time went as quiet');
    await quiet({ ...LATE, ...FINE, ...now([-12, -6, -4]) }, 'it isn’t like that');
    await quiet({ ...LATE, ...FINE, ...now([-40, -30, -18], { status: 'on hold' }) }, 'resting');
    await quiet({ ...LATE, ...FINE, ...now([-40, -30, -18], { props: `due: ${iso(-3)}\n` }) }, 'its day has gone, which says it');
    await quiet({ ...LATE, ...FINE, ...now([-40, -30, -18], { props: `due: ${iso(40)}\nstarted: ${iso(-5)}\n` }) }, 'just begun');
  });
  test('names the ones that looked like it, and what they had in common', async () => {
    const [n, ...more] = await says('bad-sign', { ...LATE, ...FINE, ...now([-50, -40, -25]) });
    assert.equal(more.length, 0);
    assert.equal(n.words, 'Harbour kiosk looks like two of yours that ran late');
    assert.equal(n.say, 'Nothing has been ticked for 25 days. “Boat shed” and “Mill lane cafe” each went 28 days or more like that. No project done on time went past 8 days.');
    assert.equal(n.here.words, 'It looks like two of yours that ran late');
    assert.deepEqual(n.on, ['today', 'project']);
    assert.deepEqual(n.from.map((f) => f.title), ['Harbour kiosk', 'Boat shed', 'Mill lane cafe']);
  });
  test('its last day put off, read from the plans that were kept', async () => {
    const off = (name, dues, steps) => ({ [at(name)]: dues.map(([on, due]) => [iso(on), project(name, steps, { props: `due: ${iso(due)}\n` })[at(name)]]) });
    const steady = (due) => [due - 40, due - 34, due - 28, due - 22, due - 16, due + 8];
    const notes = { ...past('Boat shed', -190, steady(-200)), ...past('Mill lane cafe', -90, steady(-100)), ...past('Bell Street hall', -60, [-90, -86, -82, -76, -70, -62]), ...now([-20, -9, -2]) };
    const plans = { ...off('Boat shed', [[-240, -200], [-215, -190]], ticks(steady(-200))), ...off('Mill lane cafe', [[-140, -100], [-110, -90]], ticks(steady(-100))), ...off('Harbour kiosk', [[-30, 20], [-10, 40]], ticks([-20, -9, -2])) };
    const [n] = await says('bad-sign', notes, { plans });
    assert.equal(n.say, 'Its last day has been put off once. “Boat shed” and “Mill lane cafe” had theirs put off once at least. No project done on time had it put off at all.');
  });
});

describe('quiet for too long', () => {
  const met = (days, body = 'Good talk.') => Object.assign({}, ...days.map((d, i) => meeting(`Bell and Co ${'abcdef'[i]}`, d, i === days.length - 1 ? body : 'Good talk.', ['Sam Rivers', 'Tom Bell'])));

  test('silent about somebody met once, no quieter than usual, coming up, or spoken to since', async () => {
    const quiet = async (notes, why) => assert.deepEqual(await says('quiet', { ...person('Tom Bell'), ...notes }), [], why);
    await quiet(met([-60]), 'once');
    await quiet(met([-54, -40, -26]), 'as usual');
    await quiet(met([-90, -76, -62, 3]), 'one is booked');
    const l = await lib({ ...person('Tom Bell'), ...met([-90, -76, -62, -48]) });
    assert.equal((await l.found('quiet')).length, 1);
    const [[path_, text]] = Object.entries(meeting('Bell and Co again', -1, 'Hello.', ['Sam Rivers', 'Tom Bell']));
    l.put(path_, text);
    assert.deepEqual(await l.found('quiet'), [], 'met since, though the cards are some minutes old');
  });
  test('says how long, and picks up the last thing said', async () => {
    const [n] = await says('quiet', { ...person('Tom Bell'), ...met([-90, -76, -62, -48], '## Actions\n\n- [ ] Send the lamp prices — Tom Bell') });
    assert.equal(n.words, 'Nothing from Tom Bell for 7 weeks, where it is usually every 2 weeks');
    assert.equal(n.say, 'Tom was going to do this: “Send the lamp prices”.');
    assert.match(n.acts[0].of.words, /^Hi Tom,\n\nIt’s been 7 weeks since “Bell and Co d”, longer than I meant to leave it\.\n\nWhen we last spoke you were going to send the lamp prices\. How did that go\?\n$/);
    const [q] = await says('quiet', { ...person('Tom Bell'), ...met([-90, -76, -62, -48], '## Questions\n\n- ? Will the blue ones fade?') });
    assert.match(q.say, /^This was left open: “Will the blue ones fade\?”\.$/);
    const [none] = await says('quiet', { ...person('Tom Bell'), ...met([-90, -76, -62, -48]) });
    assert.match(none.say, /^The last was “Bell and Co d” on /);
  });
});

describe('quiet for too long, as news on Today', () => {
  const with_ = (who, days) => Object.assign({}, person(who), ...days.map((d) => meeting(`${who} ${-d}`, d, 'Good talk.', ['Sam Rivers', who])));
  const said = async (notes) => (await says('quiet', notes)).map((n) => [n.words.split(' for ')[0], n.on.includes('today')]);
  const others = with_('Mia Tran', [-80, -66, -52, -40, -30, -20, -8]);

  test('a few meetings close together are no habit', async () => assert.deepEqual(await said({ ...others, ...with_('Tom Bell', [-62, -58, -54, -50]) }), []));
  test('when nobody at all was met since, it is on their page and not on Today', async () => assert.deepEqual(await said(with_('Tom Bell', [-104, -90, -76, -62, -48])), [['Nothing from Tom Bell', false]]));
  test('when others were, it is news; and two at a time are enough', async () => {
    const [tom, ana, joe] = ['Tom Bell', 'Ana Duarte', 'Joe Field'].map((w) => with_(w, [-104, -90, -76, -62, -48]));
    assert.deepEqual(await said({ ...others, ...tom }), [['Nothing from Tom Bell', true]]);
    const all = await said({ ...others, ...tom, ...ana, ...joe });
    assert.deepEqual([all.length, all.filter(([, today]) => today).length], [3, 2]);
  });
});

describe('somebody who has died, or left', () => {
  const met = (body = 'Good talk.') => Object.assign({}, ...[-90, -76, -62, -48].map((d, i) => meeting(`Bell and Co ${'abcd'[i]}`, d, i === 3 ? body : 'Good talk.', ['Sam Rivers', 'Tom Bell'])));
  const tom = (props = '', body = '') => ({ 'People/Tom Bell.md': `---\ntype: person\n${props}---\n# Tom Bell\n\n${body}\n`, ...person('Mia Tran') });
  const note = (title, body) => ({ [`Notes/${title}.md`]: `# ${title}\n\n${body}\n` });

  test('is never one to write to, wherever the notes say so', async () => {
    for (const notes of [tom('died: 2026-03-02\n'), tom('status: Left\n'), tom('tags: [cafe, former]\n'), tom('', 'Passed away in March, after a long illness.'), tom('', 'Left the company in June.'), tom('', '- He no longer works here'),
      { ...tom(), ...note('Tom Bell’s funeral', 'White flowers.') }, { ...tom(), ...note('A hard week', 'Tom died on Tuesday.') }, { ...tom(), ...note('News', '- [[Tom Bell]] has left the team') }, { ...tom(), ...note('Friday', 'Leaving drinks for Tom Bell at six') }])
      assert.deepEqual(await says('quiet', { ...notes, ...met() }), [], JSON.stringify(notes));
  });
  test('is not read into ordinary words', async () => {
    for (const notes of [tom('left: false\n'), tom('', 'His dad died in May.'), tom('', 'Retired teacher, moved overseas last year.'), { ...tom(), ...note('A', 'Tom has left early today, so ring him on Friday') }, { ...tom(), ...note('B', 'Wake Tom at six') }, { ...tom(), ...note('C', 'Tom left the keys with Mia') },
      { ...tom(), ...note('D', 'Funeral for Tom Bell’s aunt') }, { ...tom(), ...note('E', 'Tom is no longer free on Friday') }, { ...tom(), ...note('F', 'Thomas died in the second act') }, { ...tom(), ...note('G', 'Tom Ashby died, says the paper') }])
      assert.equal((await says('quiet', { ...notes, ...met() })).length, 1, JSON.stringify(notes));
  });
  test('is not the one to ask, or the likeliest to do a step', async () => {
    const vik = (props) => person('Viktor Lane', `team: Finance\nrole: Accountant\n${props}`);
    const plan = project('Yard', [`- [ ] The finance team signs off the price list 📅 ${iso(5)}`, '- [ ] Sweep up']);
    assert.equal((await says('not-asked', { ...PEOPLE, ...vik(''), ...plan })).length, 1);
    assert.deepEqual(await says('not-asked', { ...PEOPLE, ...vik('left: 2026-02-01\n'), ...plan }), []);
    const shed = project('Shed', ['- [ ] Order the long glass', '- [x] Order the short glass — Tom Bell', '- [x] Order the glass doors — Tom Bell', '- [ ] Sweep — Mia Tran']);
    assert.match((await says('nobody', { ...tom(), ...shed }))[0].say, /^Tom Bell has done the most/);
    assert.doesNotMatch((await says('nobody', { ...tom('status: Left\n'), ...shed }))[0].say, /Tom/);
  });
  test('a step that begins with a day and somebody’s name is not nobody’s', async () => {
    const steps = ['- [x] Order the short glass — Tom Bell', '- [ ] Sweep — Mia Tran', '- [ ] 10 Dec 2026 15:00: Tom Bell (Kelson) gave lead times'];
    assert.deepEqual(await says('nobody', { ...tom(), ...project('Shed', steps) }), []);
    assert.equal((await says('nobody', { ...tom(), ...project('Shed', [...steps, '- [ ] Order the long glass']) })).length, 1);
  });
});

describe('who hasn’t been asked', () => {
  const VIK = person('Viktor Lane', 'team: Finance\nrole: Accountant\norg: Kelson Marine Ltd\n');
  const plan = (step, more) => project('Yard', [step, '- [ ] Sweep up'], more);

  test('silent when they are in it, about to be asked, or it only shares a word', async () => {
    const quiet = async (notes, why) => assert.deepEqual(await says('not-asked', { ...PEOPLE, ...VIK, ...notes }), [], why);
    await quiet(plan('- [ ] Work out the finance for the shed'), 'a word like any other');
    await quiet(plan('- [ ] Ask the finance team about the shed'), 'it is about to be asked');
    await quiet(plan('- [x] The finance team signs it off'), 'done');
    await quiet(plan('- [ ] The finance team signs it off — Viktor Lane'), 'he has it');
    await quiet(plan('- [ ] The finance team signs it off', { more: '\n## People\n\n- Viktor Lane\n' }), 'on the project');
    await quiet({ ...plan('- [ ] The finance team signs it off'), ...meeting('Yard money', -4, 'Talked it through.', ['Sam Rivers', 'Viktor Lane'], 'project: "[[Yard]]"\n') }, 'at a meeting of it');
    await quiet({ ...plan('- [ ] The finance team signs it off'), ...meeting('Catch up', -4, 'Viktor is happy with Yard.', ['Sam Rivers', 'Viktor Lane']) }, 'it came up elsewhere');
    await quiet(plan('- [ ] The finance team signs it off', { status: 'done' }), 'over');
    await quiet(plan('- [ ] Sweep', { more: '\n## Updates\n\n- The finance team signs it off next week\n' }), 'what happened is not the plan');
    await quiet({ ...plan('- [ ] Sort out the finance for it'), ...person('Vera Holm', 'role: Finance\n') }, 'the finance of it is not a person');
    await quiet({ ...plan('- [ ] Manager to open up'), ...person('Ola Berg', 'role: Manager\n') }, 'a manager could be anybody');
  });
  test('a team, a company and a role, each with somebody to write to', async () => {
    const [n] = await says('not-asked', { ...PEOPLE, ...VIK, ...plan(`- [ ] The finance team signs off the price list 📅 ${iso(5)}`) });
    assert.equal(n.words, 'Yard counts on the finance team, and nobody from there is in it yet');
    assert.match(n.say, /^The plan says “The finance team signs off the price list.*”\. Viktor Lane is who you know there\.$/);
    assert.deepEqual(n.on, ['today', 'project']);
    assert.match(n.acts[0].of.words, /one part of it needs the finance team/);
    assert.deepEqual([n.acts[1].label, n.acts[1].project], ['Add “Ask Viktor”', at('Yard')]);
    assert.equal(n.say.includes('📅'), false);
    // A role that is really a team is one team with the rest of it.
    const both = await says('not-asked', { ...PEOPLE, ...VIK, ...person('Vera Holm', 'role: Finance\n'), ...meeting('Prices', -8, 'Hello.', ['Vera Holm']), ...plan('- [ ] The finance team signs off the price list') });
    assert.deepEqual(both.map((x) => x.acts[0].label), ['Write to Vera']);
    const [org] = await says('not-asked', { ...PEOPLE, ...VIK, ...plan('- [ ] Kelson Marine lifts the hull out') });
    assert.match(org.words, /counts on Kelson Marine, and nobody/);
    const [role] = await says('not-asked', { ...PEOPLE, ...person('June Park', 'role: Bookkeeper\n'), ...plan('- [ ] The bookkeeper closes the accounts') });
    assert.equal(role.words, 'Yard counts on the bookkeeper, and June Park isn’t in it yet');
  });
});

describe('two of the same', () => {
  const two = (a, b, more) => ({ ...PEOPLE, ...project('Yard', [a, '- [ ] Sweep up — Sam Rivers']), ...project('Harbour kiosk', [b, '- [ ] Sort the keys — Sam Rivers'], more) });
  const A = '- [ ] Order the hardwood decking — Mia Tran';

  test('silent on chores, near things, one person, and what only looks alike', async () => {
    const quiet = async (notes, why) => assert.deepEqual(await says('two-of-one', notes), [], why);
    await quiet(two('- [ ] Send the invoice — Mia Tran', '- [ ] Send the invoice — Tom Bell'), 'one word');
    await quiet(two(A, '- [ ] Oil the hardwood decking — Tom Bell'), 'another job on it');
    await quiet(two(A, '- [ ] Order the hardwood door — Tom Bell'), 'another thing');
    await quiet(two(A, '- [ ] Order the hardwood decking screws and brackets — Tom Bell'), 'what goes with it');
    await quiet(two(A, A), 'one person');
    await quiet(two(A, '- [ ] Order the hardwood decking'), 'nobody has the other');
    await quiet(two(A, A.replace('Mia Tran', 'Tom Bell'), { status: 'on hold' }), 'resting');
    await quiet(two(A, `- [x] Order the hardwood decking — Tom Bell ✅ ${iso(-60)}`), 'done long ago');
    await quiet({ ...two(A, A.replace('Mia Tran', 'Tom Bell')), ...project('Mill', [A.replace('Mia Tran', 'Noor Haddad')]) }, 'three places have it: that is how it goes');
    await quiet({ ...PEOPLE, ...project('Yard', [A, A.replace('Mia Tran', 'Tom Bell')]) }, 'one project knows its own steps');
  });
  test('says who has each and where, side by side, and one letter to both', async () => {
    const [n, ...more] = await says('two-of-one', two(`${A} 📅 ${iso(4)}`, '- [ ] Buy hardwood decking boards — Tom Bell'));
    assert.equal(more.length, 0);
    assert.equal(n.words, 'Mia Tran and Tom Bell may both be doing one job: “Order the hardwood decking”');
    assert.equal(n.say, 'Mia has it to do for Yard, and Tom has it to do for Harbour kiosk.');
    assert.deepEqual(n.acts.map((a) => a.label), ['See both', 'Tell them both']);
    assert.deepEqual(n.acts[0].with.map((x) => [x.who, x.project]), [['Mia Tran', 'Yard'], ['Tom Bell', 'Harbour kiosk']]);
    const [you] = await says('two-of-one', two(A.replace('Mia Tran', 'Sam Rivers'), `- [x] Order the hardwood decking — Tom Bell ✅ ${iso(-2)}`));
    assert.match(you.words, /^You and Tom Bell may both/);
    assert.match(you.say, /^You have it to do for Yard, and Tom did it on \w+ .* for Harbour kiosk\.$/);
    assert.equal(you.acts[1].label, 'Tell Tom');
  });
});

describe('thank them', () => {
  const YARD = (step, more) => ({ ...PEOPLE, ...project('Yard', [step, '- [ ] Lay the floor ⛔ tiles', '- [ ] Sweep up'], more) });
  const DONE = `- [x] Order the tiles 🆔 tiles — Mia Tran ✅ ${iso(-1)}`;

  test('silent on your own, on old news, on what was let go, and on another’s project', async () => {
    const quiet = async (notes, why) => assert.deepEqual(await says('thanks', notes), [], why);
    await quiet(YARD(DONE.replace('Mia Tran', 'Sam Rivers')), 'yours');
    await quiet(YARD(DONE.replace(iso(-1), iso(-6))), 'last week');
    await quiet(YARD(DONE.replace('[x]', '[-]')), 'let go');
    await quiet(YARD(DONE.replace(` ✅ ${iso(-1)}`, '')), 'nobody says when');
    await quiet(YARD(DONE.replace('Mia Tran', 'The electrician')), 'nobody the notes know');
    await quiet({ ...PEOPLE, ...project('Yard', [DONE], { props: 'owner: Tom Bell\n' }) }, 'Tom’s to thank for');
  });
  test('one line a person, once a week, saying what it let happen', async () => {
    const [n, ...more] = await says('thanks', YARD(`${DONE}\n- [x] Price the grout — Mia Tran ✅ ${iso(-2)}`));
    assert.equal(more.length, 0);
    assert.equal(n.words, 'Mia Tran finished “Order the tiles” and one more thing in the last few days');
    assert.equal(n.say, '“Lay the floor” was waiting on it, for Yard.');
    assert.equal(n.rank, 0.25);
    assert.match(n.acts[0].of.words, /^Hi Mia,\n\nThank you for getting “Order the tiles” done, and “Price the grout” as well\. It means “Lay the floor” can go ahead now\.\n$/);
    const l = await lib(YARD(DONE));
    await l.call('noticed:not', (await l.found('thanks'))[0].key);
    l.put(at('Yard'), YARD(`${DONE}\n- [x] Price the grout — Mia Tran ✅ ${iso(0)}`)[at('Yard')]);
    assert.deepEqual(await l.found('thanks'), [], 'thanked once this week');
  });
});
