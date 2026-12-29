// Seeing a project whole (src/shared/project-ways): a first plan from finished ones, one thread pulled, how sure a date is, a
// page to hand over, a plan cut down, its life played back, and the ways not taken. Read by the real index and task list.
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './desk-load.mjs';
import { iso, library } from './noticed-kit.mjs';

const like = await load('src/shared/project-ways/like.ts');
const ask = async (lib, what, ...about) => lib.call('noticed:ask', what, about.join('\n'));
const project = (name, { status = 'active', started, due, extra = '' } = {}, body = '') => ({ [`Projects/${name}/${name}.md`]: `---\ntype: project\nstatus: ${status}\n${started === undefined ? '' : `started: ${iso(started)}\n`}${due === undefined ? '' : `due: ${iso(due)}\n`}${extra}---\n# ${name}\n\n${body}` });
const at = (name) => `Projects/${name}/${name}.md`;
const done = (end, steps) => `## What's next\n${steps.map(([w, before]) => `- [x] ${w} ✅ ${iso(end - before)}`).join('\n')}\n`;

const person = (name, more = '') => ({ [`People/${name}.md`]: `---\ntype: person\n${more}---\n# ${name}\n` });

const PAINTS = {
  ...person('Mara Quill'),
  ...project('Repaint the reading room', { status: 'done', started: -200 }, done(-160, [['Measure the reading room', 40], ['First coat', 5], ['Book the scaffold — Mara Quill', 30], ['Order the paint', 20], ['Take the scaffold back — Mara Quill', 1], ['Feed the caretaker’s cat', 3]])),
  ...project('Repaint the long hall', { status: 'done', started: -90 }, done(-40, [['Measure the long hall [spent:: 3h]', 42], ['Book the scaffold — Mara Quill', 28], ['Order the paint', 22], ['First coat', 6], ['Take the scaffold back — Mara Quill', 0]])),
  ...project('Mend the jetty', { status: 'done', started: -90 }, done(-30, [['Order the planks', 20], ['Lift the old planks', 9], ['Bolt the new planks down', 0]])),
  ...project('Paint the ferry', { status: 'cancelled' }, done(-10, [['Hire the dry dock', 20], ['Scrape the hull', 9], ['Prime the hull', 0]])),
};

test('a new job finds the finished ones like it, and their steps in the order they were done', async () => {
  const lib = await library(PAINTS);
  const got = await ask(lib, 'like', 'Paint the library');
  assert.equal(got.past, 3, 'one that was given up is nothing to go by');
  assert.deepEqual(got.like.map((p) => p.name).sort(), ['Repaint the long hall', 'Repaint the reading room']);
  assert.deepEqual(got.steps.map((s) => s.words), ['Measure the long hall', 'Book the scaffold', 'Order the paint', 'First coat', 'Take the scaffold back'], 'by the day each was done, not by where it was written');
  assert.deepEqual(got.more.map((s) => s.words), ['Feed the caretaker’s cat'], 'what only one had is kept apart');
  const [measure, scaffold] = got.steps;
  assert.equal(measure.still, 'long hall', 'words still about the old job are pointed at');
  assert.equal(measure.min, 180);
  assert.equal(scaffold.who, 'Mara Quill');
  assert.equal(scaffold.always, true);
  assert.equal(scaffold.before, 28);
  assert.ok(scaffold.in.every((x) => x.at.endsWith('.md') && x.line > 0), 'each says where it stands');
  // One of them taken out: the other is gone by alone.
  const alone = await ask(lib, 'like', 'Paint the library', at('Repaint the long hall'));
  assert.deepEqual(alone.like.map((p) => p.name), ['Repaint the reading room']);
  assert.equal(alone.steps.length, 6);
  // Nothing like it: nothing said, only how many there are.
  assert.deepEqual(await ask(lib, 'like', 'Write the grant for the choir'), { past: 3, like: [], steps: [], more: [] });
  assert.equal((await ask(lib, 'like', '')).steps.length, 0);
  // A step put longer in one of them is still that step; two of one project never become one.
  lib.put('Projects/Repaint the long hall/Repaint the long hall.md', PAINTS[at('Repaint the long hall')].replace('Order the paint', 'Order the paint, two coats and a tin over').replace('First coat', 'First coat\n- [x] First coat on the ceiling'));
  const longer = await ask(lib, 'like', 'Paint the library');
  assert.ok(longer.steps.some((s) => s.words === 'Order the paint, two coats and a tin over' && s.in.length === 2));
  assert.equal([...longer.steps, ...longer.more].filter((s) => s.words.startsWith('First coat')).length, 2);
  lib.close();
});

test('the same plan whichever file was read first', async () => {
  const [a, b] = [await library(PAINTS), await library(Object.fromEntries(Object.entries(PAINTS).reverse()))];
  assert.deepEqual(await ask(a, 'like', 'Paint the library'), await ask(b, 'like', 'Paint the library'));
  a.close(); b.close();
});

test('days are worked back from the day it is due, never before today or on a day off, closer when there is less time', () => {
  const steps = [['a', 28], ['b', 14], ['c', undefined], ['d', 0]].map(([key, before]) => ({ key, before }));
  const roomy = like.daysBack(steps, '2027-03-12', '2027-01-04');
  assert.equal(roomy.tight, null);
  assert.deepEqual([...roomy.day], [['a', '2027-02-12'], ['b', '2027-02-26'], ['d', '2027-03-12']]);
  const tight = like.daysBack(steps, '2027-01-18', '2027-01-04');
  assert.deepEqual(tight.tight, { took: 28, has: 14 });
  assert.deepEqual([...tight.day.values()], ['2027-01-04', '2027-01-11', '2027-01-18']);
  assert.equal(like.daysBack(steps, '2027-01-01', '2027-01-04').day.size, 0);
});

test('an AI may fit the words to the job, and make nothing up', () => {
  const steps = ['Measure the long hall and count the windows', 'Book the scaffold', 'Order 12 tins for the long hall', 'Tell the dance class', 'Walk round with the caretaker'];
  const said = '[1] Measure the library and count the windows\n[2] Book the scaffold with Harbour Hire\n[3] Order 20 tins for the library\n4. Tell the reading group on Tuesday\n[5] Walk round with the caretaker\n[9] Buy a ladder';
  assert.deepEqual([...like.readFit(said, 'Paint the library', steps)], [[0, 'Measure the library and count the windows']], 'a name, an amount and a day nobody gave are dropped, each alone');
});

const SHED = {
  ...person('Mara Quill'), ...person('Tobias Penhallow'), ...person('Ines Varley'),
  ...project('Ferry shed', { started: -40, due: 40 }, `## What's next
- [ ] Hear back about the heritage permit — Ines Varley 🆔 permit 📅 ${iso(6)}
- [ ] Book the scaffold for the river side — Mara Quill 🆔 scaffold ⛔ permit 📅 ${iso(7)}
- [ ] Lay the new roof — Tobias Penhallow 🆔 roof ⛔ scaffold 📅 ${iso(30)}
  - [ ] Order the ridge caps 📅 ${iso(28)}
- [ ] Choose the cups and plates 📅 ${iso(33)}
- [ ] Hang the sign ⛔ roof

## Key dates
| Date | What |
| --- | --- |
| ${iso(32)} | Roof on and dry |
`),
  'Projects/Ferry shed/Costs.md': '# Costs\n\nThe scaffold is $420 a week.\nThe big oven is $1,300.\n',
  'Projects/Ferry shed/Old costs.md': `---\ndate: ${iso(-60)}\n---\n# Old costs\n\nThe scaffold is $390 a week.\n`,
  'Letters/Scaffold.md': `---\ntype: email\nfrom: "Mara Quill <mara@example.invalid>"\nsubject: Scaffold for the river side\ndate: ${iso(-3)}\nproject: "[[Ferry shed]]"\n---\n# Scaffold\n\nI can book the scaffold for the river side once the permit is in.\n`,
  [`Meetings/${iso(20)} Roof.md`]: `---\ntype: meeting\ndate: ${iso(20)}\nattendees: [Tobias Penhallow]\nproject: "[[Ferry shed]]"\n---\n# Roof\n\n- Lay the new roof from the river end\n`,
};

test('a thread pulled: everything that hangs from a step, each at its day and with where it is written', async () => {
  const lib = await library(SHED);
  const t = await ask(lib, 'thread', at('Ferry shed'));
  assert.equal(t.of[0].words, 'Hear back about the heritage permit', 'with none asked for, the one most hangs from');
  const on = Object.fromEntries(t.of.map((h) => [h.words, h]));
  const from = (w) => t.of.find((h) => h.key === on[w].from)?.words;
  assert.equal(from('Book the scaffold for the river side'), 'Hear back about the heritage permit');
  assert.equal(from('Lay the new roof'), 'Book the scaffold for the river side');
  assert.equal(from('Hang the sign'), 'Lay the new roof', 'though it has no day');
  assert.equal(on['Choose the cups and plates'], undefined, 'nothing that doesn’t wait on it');
  assert.equal(from('Roof on and dry'), 'Lay the new roof');
  assert.equal(on.Roof.is, 'meeting');
  // Slipped a week: only what has no room moves.
  assert.ok(on['Hear back about the heritage permit'].to > iso(12));
  assert.ok(on['Book the scaffold for the river side'].to > on['Hear back about the heritage permit'].to);
  assert.equal(on['Lay the new roof'].to, null, 'it has weeks of room');
  assert.equal(on['The day it is due'].to, null);
  // The latest price, once, on the step it is for; an amount for something else stays out.
  assert.deepEqual(on['Book the scaffold for the river side'].money.map((m) => m.said), ['$420 a week']);
  assert.ok(!JSON.stringify(t).includes('1,300'));
  assert.deepEqual(on['Book the scaffold for the river side'].letters.map((l) => l.title), ['Scaffold for the river side']);
  assert.deepEqual(t.people.map((p) => p.name), ['Ines Varley', 'Mara Quill', 'Tobias Penhallow']);
  // The part under a step: it is done when its parts are.
  const part = await ask(lib, 'thread', at('Ferry shed'), t.others.find((o) => o.words === 'Order the ridge caps').key);
  assert.deepEqual(part.of.slice(0, 2).map((h) => [h.words, h.why]), [['Order the ridge caps', 'waits'], ['Lay the new roof', 'part']]);
  assert.ok(part.of.find((h) => h.words === 'Roof on and dry').to, 'and the key date it would run past says so');
  // Gone since: nothing, and never another step in its place.
  assert.equal(await ask(lib, 'thread', at('Ferry shed'), 'no such step'), null);
  lib.close();
});

const S = await load('src/shared/project-ways/sure.ts');
const D = await load('src/shared/decides.ts');
test('how sure a date is goes by whose steps come before it, and is only said where there is a record', () => {
  const today = '2027-01-04';
  const went = (who, offs) => offs.map((n, i) => ({ who, due: `2026-10-${String(5 + i).padStart(2, '0')}`, done: new Date(Date.UTC(2026, 9, 5 + i + n)).toISOString().slice(0, 10) }));
  const record = [...went('Tobias', [6, 9, 4, 7, 5]), ...went('Mara', [0, -1, 0, 0])];
  const steps = [
    { key: 'roof', who: 'Tobias', due: '2027-01-27', after: ['up'] }, { key: 'up', who: 'Mara', due: '2027-01-08' },
    { key: 'oven', who: 'Oona', due: '2027-01-20' }, { key: 'sign', who: 'Mara', due: '2027-01-22' }, { key: 'later', who: 'Mara', due: '2027-03-01' },
  ];
  const words = new Map([['roof', 'Lay the new roof'], ['up', 'Put the scaffold up'], ['oven', 'Bring the oven'], ['sign', 'Hang the sign'], ['later', 'Paint the roof']]);
  const of = (words_, day, more = {}) => S.sureOf({ id: 'd', words: words_, day, ...more }, steps, words, record, today);
  assert.deepEqual(of('Roof on and dry', '2027-01-31'), { sure: 'doubtful', why: '“Lay the new roof” comes before it, for Wed 27 Jan. Tobias’s things are usually 6 days late.' });
  assert.equal(of('Roof on and dry', '2027-02-20').sure, 'sure', 'the same step with room for how they go');
  assert.match(of('Roof on and dry', '2027-02-20').why, /and there is room for that\.$/);
  assert.equal(of('The sign is up', '2027-01-22').sure, 'sure');
  assert.equal(of('The oven is in', '2027-01-25'), null, 'nobody knows how Oona’s days go');
  assert.equal(of('Tell the paper', '2027-01-25'), null, 'no step is about it');
  assert.equal(of('Roof on and dry', '2027-01-01'), null, 'a day gone by is not a guess');
  const moved = of('The sign is up', '2027-01-22', { first: '2027-01-12' });
  assert.equal(moved.sure, 'likely', 'put off once already, it is a word less sure');
  assert.match(moved.why, /It was for Tue 12 Jan at first\.$/);
  // Late already is said before anything about how somebody goes.
  const late = S.sureOf({ id: 'd', words: 'Roof on', day: '2027-01-10' }, [{ key: 'roof', who: 'Tobias', due: '2027-01-02' }], words, record, today);
  assert.match(late.why, /^“Lay the new roof” comes before it and is 2 days late already\.$/);
  // The last day of all is as sure as its page says already.
  const end = D.decides(steps, record, today, '2027-03-20');
  assert.deepEqual(S.sureEnd(end), { sure: 'sure', why: `It ends in time ${D.timesIn(end.onTime)}.` });
  assert.equal(S.sureEnd(D.decides(steps, [], today, '2027-03-20')), null);
});

test('a person’s record is read from the projects that are over too', async () => {
  const lib = await library({ ...person('Tobias Penhallow'), ...project('The landing', { status: 'done' }, `## What's next\n- [x] Set the posts — Tobias Penhallow 📅 ${iso(-90)} ✅ ${iso(-84)}\n- [-] Paint it — Tobias Penhallow 📅 ${iso(-80)}\n- [x] Sweep up ✅ ${iso(-80)}\n`) });
  assert.deepEqual(await ask(lib, 'went'), [{ who: 'Tobias Penhallow', due: iso(-90), done: iso(-84) }], 'not what was let go, nor what had no day');
  lib.close();
});

const over = await load('src/shared/project-ways/hand-over.ts');
const HANDED = {
  ...person('Mara Quill', 'role: Scaffolder\n'), ...person('Tobias Penhallow'),
  ...project('Ferry shed', { started: -60, due: 40, extra: 'done_when: "the café is open"\n' }, `The old shed, mended.

## What's next
- [ ] Book the scaffold — Mara Quill 🆔 sc 📅 ${iso(-2)}
- [ ] Lay the roof — Tobias Penhallow ⛔ sc 📅 ${iso(9)}
- [ ] Choose the cups
- [x] Measure the shed ✅ ${iso(-20)}
- [-] Slate the roof ❌ ${iso(-12)}

## Decisions
- **${iso(-12)}** — New iron for the roof. *Why:* the slates would cost $9,400
`),
  'Projects/Ferry shed/Things tried.md': `---\nproject: "[[Ferry shed]]"\n---\n# Things tried\n\nWe tried lime wash on the walls and it came off on coats. Has anybody tried a sealer? The paint is well tried.\n\nWe tried to call the mill twice.\n`,
  'Meetings/Walk-round.md': `---\ntype: meeting\ndate: ${iso(-8)}\npeople: ["[[Mara Quill]]"]\nproject: "[[Ferry shed]]"\n---\n# Walk-round\n\n## Decisions\n- Keep the winch by the door (5:08)\n`,
};

test('a project handed over: what is known of it, each line from a note, and what is touchy never guessed at', async () => {
  const lib = await library(HANDED);
  const h = await ask(lib, 'hand-over', at('Ferry shed'));
  const part = (id) => h.parts.find((p) => p.id === id)?.of ?? [];
  assert.deepEqual(h.parts.map((p) => p.id), ['stands', 'next', 'who', 'tried', 'decided', 'things']);
  assert.ok(part('stands').some((t) => t.words.startsWith('1 of 5 steps is done, and 1 is late.')), part('stands').map((t) => t.words).join(' / '));
  assert.ok(part('stands').some((t) => t.lead === 'Done when' && t.words === 'the café is open.'));
  assert.deepEqual(part('next').map((t) => t.words), ['Book the scaffold. Mara Quill has it.', 'Lay the roof. Tobias Penhallow has it. It waits for “Book the scaffold”.', 'Choose the cups.']);
  assert.match(part('next')[0].lead, /, late:$/);
  assert.equal(part('next')[2].lead, 'No day:');
  assert.match(part('who').find((t) => t.lead === 'Mara Quill:').words, /^Scaffolder\. Has “Book the scaffold”\. Was at “Walk-round” on /);
  assert.deepEqual(part('tried').map((t) => t.words), ['Slate the roof.', 'We tried lime wash on the walls and it came off on coats.'], 'a question, a well-tried thing and a call that was tried are not things tried and dropped');
  assert.deepEqual(part('decided').map((t) => t.words), ['Keep the winch by the door.', 'New iron for the roof. Because the slates would cost $9,400.']);
  assert.ok(!JSON.stringify(h).includes('touchy'), 'nothing about what is touchy comes from the rules');
  for (const t of h.parts.flatMap((p) => p.of)) assert.ok(t.from.path.endsWith('.md') && t.from.title, t.words);
  // The page: what was left out isn't in it, what was typed is, and nothing in it is a second list of steps.
  const out = new Set([part('next')[2].key]);
  const n = over.handOverNote(h, { to: 'Oona Birdsall', out, touchy: 'Mara likes a call first.', day: iso(0) });
  assert.equal(n.title, 'Handing over Ferry shed to Oona Birdsall');
  assert.ok(!n.text.includes('Choose the cups') && n.text.includes('## What is touchy\n\nMara likes a call first.') && !/^- \[.\]/m.test(n.text));
  assert.ok(n.text.indexOf('## What is touchy') < n.text.indexOf('## What was tried and dropped'));
  assert.ok(n.text.includes('([[Things tried]])') && n.text.includes('([[Walk-round]])'));
  const bare = over.handOverNote(h, { to: '', out, touchy: '  ', day: iso(0) });
  assert.ok(!bare.text.includes('touchy') && bare.title === 'Handing over Ferry shed');
  assert.equal(await ask(lib, 'hand-over', 'Projects/None/None.md'), null);
  lib.close();
});

const cut = await load('src/shared/project-ways/cut.ts');
const trial = await load('src/shared/trial.ts');
const projectFile = await load('src/shared/project-file.ts');
const timeline = await load('src/shared/timeline.ts');
const CUTTING = project('Ferry shed', { started: -30, due: 60, extra: 'done_when: "the café is open"\n' }, `## What's next
- [ ] Book the scaffold ⏱ 1h 🆔 sc 📅 ${iso(5)}
- [ ] Lay the roof ⏱ 8h ⛔ sc 📅 ${iso(12)}
- [ ] Take the scaffold back ⏱ 1h 📅 ${iso(20)}
- [ ] Hear about the permit ⏱ 1h 📅 ${iso(9)}
- [ ] Fit the café: benches, sinks, the old oven ⏱ 24h 📅 ${iso(40)}
- [ ] Paint a mural if there is time ⏱ 6h 📅 ${iso(30)}
- [ ] Choose the cups ⏱ 2h
- [ ] Print the menu ⏱ 2h 📅 ${iso(50)}
- [ ] Ask the choir to sing — Mara Quill ⏱ 1h 📅 ${iso(55)}
- [x] Measure it all ✅ ${iso(-3)}
`);

test('a plan cut down: what is needed stays with its reason, and only the rest is offered', async () => {
  const lib = await library({ ...person('Mara Quill'), ...CUTTING });
  const c = await ask(lib, 'cut', at('Ferry shed'));
  const how = Object.fromEntries(c.steps.map((s) => [s.words, s.how]));
  assert.deepEqual(how, {
    'Paint a mural if there is time': 'nobody', 'Choose the cups': 'drop', 'Print the menu': 'drop', 'Ask the choir to sing': 'drop',
    'Fit the café: benches, sinks, the old oven': 'smaller', 'Book the scaffold': 'stay', 'Lay the roof': 'drop', 'Take the scaffold back': 'stay', 'Hear about the permit': 'stay',
  });
  const why = (w) => c.steps.find((s) => s.words.startsWith(w)).why;
  assert.equal(why('Paint a mural'), 'It says “if there is time” itself.');
  assert.equal(why('Fit the café'), 'Several things in one: benches, sinks and the old oven.');
  assert.equal(why('Book the scaffold'), '“Lay the roof” waits for it.');
  assert.equal(why('Take the scaffold back'), 'It goes with “Book the scaffold”, which stays.');
  assert.equal(c.steps[1].words, 'Choose the cups', 'what has no day goes before what has one');
  assert.equal(c.steps.filter((s) => s.how === 'drop').at(-1).words, 'Ask the choir to sing', 'and what somebody else has goes last');
  // Hours, since the steps say theirs; a smaller one counts for half.
  assert.ok(cut.byHours(c.steps));
  const all = 46 * 60;
  assert.deepEqual(cut.comesTo(c.steps, new Set()), { all, less: 0, share: 0 });
  assert.equal(cut.comesTo(c.steps, new Set([c.steps.find((s) => s.how === 'smaller').key])).less, 12 * 60);
  const third = cut.enough(c.steps, 1 / 3);
  assert.ok(Math.abs(cut.comesTo(c.steps, third).share - 1 / 3) < 0.12 && [...third].every((k) => c.steps.find((s) => s.key === k).how !== 'stay'));
  assert.ok([...cut.enough(c.steps, 0.95)].length === 6, 'what stays is never ticked for anybody');
  lib.close();
});

test('days drawn in end by the new day, in the order they had, and nothing done or past is moved', () => {
  const today = timeline.todayDay();
  const plan = trial.readTrialPlan(projectFile.parseProject(Object.values(CUTTING)[0], 'Ferry shed'), today);
  const to = today + 40;
  const after = trial.pencilled(plan, cut.drawIn(plan, [], today + 60, to));
  const day = (w) => after.things.find((t) => t.what.startsWith(w)).day;
  assert.equal(after.things.find((t) => t.kind === 'due').day, to);
  assert.ok(after.things.every((t) => t.day === null || t.done || t.day <= to));
  assert.ok(day('Book') <= day('Hear') && day('Hear') <= day('Lay') && day('Lay') <= day('Take') && day('Fit') <= day('Print'));
  assert.ok(day('Book') > today);
  assert.deepEqual(cut.drawIn(plan, [], today + 60, today + 70), [], 'a later day draws nothing in');
});

test('an AI says what could go, and nothing that must stay goes by it', () => {
  const step = (words, how = 'drop', why = '') => ({ key: words, words, how, why, long: null, day: null, who: '' });
  const c = { path: 'a', name: 'Ferry shed', today: '', end: null, doneWhen: 'the café is open', others: 0, steps: [step('Book the scaffold', 'stay', 'Another waits for it.'), step('Paint a mural'), step('Fit the café', 'stay', 'Done when speaks of it.'), step('Hear about the permit', 'stay', 'It names a permit.'), step('Choose the cups')] };
  const got = cut.readCut('[1] drop: It can wait.\n[2] miss: The café opens the same without it!\n[3] smaller: Fit the counter — the rest can follow.\n[4] smaller: Ask by phone.\n[5] drop: Harbour Hire has cups for 40 people.\n[7] drop: Nothing here.', c);
  assert.deepEqual([...got], [['Paint a mural', { how: 'nobody', why: 'The café opens the same without it.' }], ['Fit the café', { how: 'smaller', why: 'Fit the counter, the rest can follow.' }]]);
});

const F = await load('src/shared/project-ways/film.ts');
const MILL = {
  ...person('Mara Quill'), ...person('Tobias Penhallow'),
  ...project('The mill', { status: 'done', started: -200 }, `Turn the wheel again.

## What's next
${Array.from({ length: 22 }, (_, i) => `- [x] Step number ${i + 1} of the wheel${i === 4 ? ' — Mara Quill' : ''} ✅ ${iso(-190 + i * 8)}`).join('\n')}
- [x] A step nobody dated

## Decisions
- **${iso(-150)}** — Oak for the paddles. *Why:* it lasts in salt water
`),
  'Projects/The mill/The pit.md': `---\nproject: "[[The mill]]"\ndate: ${iso(-120)}\n---\n# The pit\n\n![The pit, dug out](pit.png)\n`,
  'Private notes/What it cost us.md': `---\nproject: "[[The mill]]"\ndate: ${iso(-110)}\n---\n# What it cost us\n\n![Nobody sees this](secret.png)\n`,
  'Meetings/First look.md': `---\ntype: meeting\ndate: ${iso(-195)}\nattendees: [Tobias Penhallow]\nproject: "[[The mill]]"\n---\n# First look\n`,
};

test('a project played back: about a minute, in the order it happened, and only what has a day', async () => {
  const lib = await library(MILL);
  const f = await ask(lib, 'film', at('The mill'));
  assert.ok(f.secs >= 40 && f.secs <= 70, `${f.secs} seconds`);
  assert.deepEqual(f.scenes.map((s) => s.day), f.scenes.map((s) => s.day).toSorted());
  assert.equal(f.scenes[0].is, 'title');
  assert.equal(f.scenes.at(-1).is, 'end');
  assert.ok(f.scenes.every((s, i) => !i || Math.abs(s.at - f.scenes[i - 1].at - f.scenes[i - 1].secs) < 0.11), 'one after another, with no gap');
  assert.deepEqual(f.people.map((p) => p.name), ['Tobias Penhallow', 'Mara Quill'], 'in the order they came in');
  assert.equal(f.done.length, 22, 'a step with no day isn’t given one');
  assert.match(f.scenes.at(-1).words, /23 steps$/, 'though it is counted');
  assert.equal(f.scenes.find((s) => s.is === 'decided').say, 'Because it lasts in salt water.');
  assert.deepEqual(f.scenes.filter((s) => s.is === 'picture').map((s) => s.words), ['The pit, dug out']);
  assert.ok(!JSON.stringify(f).includes('secret') && !JSON.stringify(f).includes('Nobody sees'), 'a private note stays out of it');
  // The boxes along the bottom: every dated step once.
  const r = F.railOf(f);
  assert.equal(r.cols.reduce((n, c) => n + c.done.length, 0), 22);
  assert.ok(r.months.length > 3 && r.months.every((m) => m.at > 0 && m.at < 1));
  lib.close();
  const again = await library(Object.fromEntries(Object.entries(MILL).reverse()));
  assert.deepEqual(await ask(again, 'film', at('The mill')), f, 'the same whichever file was read first');
  again.close();
  // Hardly begun: there is nothing to play.
  const small = await library(project('A shelf', { started: -9 }, `## What's next\n- [x] Buy the wood ✅ ${iso(-3)}\n- [ ] Cut it\n`));
  assert.equal(await ask(small, 'film', at('A shelf')), null);
  small.close();
});

test('a long one is no longer than a short one', async () => {
  const lib = await library(project('The long one', { started: -900 }, `## What's next\n${Array.from({ length: 300 }, (_, i) => `- [x] Thing ${i} to be mended before the winter ✅ ${iso(-890 + i * 2)}`).join('\n')}\n- [ ] The last thing\n`));
  const f = await ask(lib, 'film', at('The long one'));
  assert.ok(f.secs >= 40 && f.secs <= 70, `${f.secs} seconds`);
  assert.equal(f.over, false);
  assert.ok(F.railOf(f).cols.length <= 61 && F.railOf(f).months.length <= 12);
  lib.close();
});

test('the page it is saved as plays by itself: what runs it leans on nothing outside', async () => {
  const { play } = await load('src/renderer/src/parts/ways/play.ts');
  const own = new Set(['document', 'window', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Math', 'Number', 'String', 'matchMedia', 'Array', 'Object', 'Set', 'Map', 'HTMLElement', 'Element']);
  const free = [...play.toString().matchAll(/(?<![.\w$'"`])([A-Z_a-z$][\w$]*)\s*\(/g)].map((m) => m[1]);
  const named = new Set([...play.toString().matchAll(/(?:const|let|function|,|\(|\[)\s*([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));
  const words = new Set(['if', 'for', 'while', 'switch', 'return', 'catch', 'function']);
  assert.deepEqual([...new Set(free)].filter((w) => !own.has(w) && !named.has(w) && !words.has(w)), []);
  assert.ok(!/import|require\(|__/.test(play.toString()));
});

const REASONS = (more = {}) => ({
  ...person('Oona Birdsall'),
  ...project('Ferry shed', { started: -60, due: 40 }, `## What's next
- [ ] Bring the oven over the slip 📅 ${iso(30)}
- [ ] Choose the cups

## Decisions
- **${iso(-34)}** — New iron for the roof, not slates. *Why:* the slates would cost $9,400
- **${iso(-33)}** — Open six days, not seven. *Why:* Oona Birdsall wants Mondays for baking
- **${iso(-32)}** — Paint the inside first. *Why:* the oven comes on ${iso(12)}
- **${iso(-31)}** — Keep the winch
`),
  ...more,
});
const slates = (line, day = -3) => ({ 'Projects/Ferry shed/Slater rang.md': `---\nproject: "[[Ferry shed]]"\ndate: ${iso(day)}\n---\n# Slater rang\n\n${line}\n` });

test('a decision whose reason has changed is said once, with what it stood on and what says otherwise', async () => {
  const quiet = await library(REASONS());
  assert.deepEqual(await quiet.found('reason'), [], 'nothing has changed');
  quiet.close();
  const lib = await library(REASONS(slates('The slates are $5,200 now, delivered.')));
  const [one, ...none] = await lib.found('reason');
  assert.equal(none.length, 0);
  assert.equal(one.words, 'The reason for “New iron for the roof, not slates” has changed');
  assert.match(one.say, /^It was because the slates would cost \$9,400\. “Slater rang” said \$5,200 on \d+ \p{L}+(?: \d{4})?\.$/u);
  assert.deepEqual(one.from.map((f) => f.path), [at('Ferry shed'), 'Projects/Ferry shed/Slater rang.md']);
  assert.equal(one.acts[0].line, 6);
  lib.close();
  for (const [line, day] of [['The slates are $9,400 still.'], ['We paid a deposit of $900 on the slates.'], ['The slates would be $5,200 if we wait.'], ['The iron is $5,200.'], ['The slates are $5,200 now.', -50], ['The slates are $40 each.']]) {
    const l = await library(REASONS(slates(line, day)));
    assert.deepEqual(await l.found('reason'), [], line);
    l.close();
  }
});

test('the day a decision stood on, and the person: only when the notes say plainly', async () => {
  const was = REASONS()[at('Ferry shed')].replace(iso(30), iso(12));
  const moved = await library(REASONS(), { plans: { [at('Ferry shed')]: [[iso(-20), was], [iso(-6), REASONS()[at('Ferry shed')]]] } });
  const [d, ...rest] = await moved.found('reason');
  assert.equal(rest.length, 0);
  assert.match(d.words, /Paint the inside first/);
  assert.match(d.say, /“Bring the oven over the slip” is now for /);
  moved.close();
  const left = await library(REASONS({ 'Notes/News.md': '# News\n\nOona Birdsall has left the company.\n' }));
  const [p, ...others] = await left.found('reason');
  assert.equal(others.length, 0);
  assert.match(p.say, /^It was because Oona Birdsall wants Mondays for baking\. Your notes say Oona Birdsall isn’t there any more\.$/);
  left.close();
});
