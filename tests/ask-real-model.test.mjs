// node --test tests/ask-real-model.test.mjs : what putting everyday jobs to a real model showed (26 Dec 2026), each held
// here with a scripted one: a follow-up that points at the last answer, a canvas called by name, a list that is cut
// between its lines, an answer written before a tool, and a project's status set without a question.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chat, library, M } from './ask-kit.mjs';
import { load } from './desk-load.mjs';

const W = await load('src/main/ai/words.ts');
const N = await load('src/shared/notebook.ts');
const T = await load('src/main/ai/tools.ts');
const lastSaid = (c) => c.sent.at(-1).messages.at(-1).text;

test('a message that points at the answer before it is known for one', () => {
  for (const s of ['add those as tasks', 'do the first two', 'yes fix that', 'save that as a note in the Wholesale prices project', 'go', 'Put them on the canvas', 'the second one', 'make it shorter', 'send it to June']) assert.equal(W.leansBack(s), true, s);
  for (const s of ['Add a task to chase Tom by Tuesday', 'What did we decide about the tiles?', 'Is there a canvas for Harbour Street?', 'Find the note that has the wifi code', 'Put the Bakery partnership on hold', 'Move the Cold brew method note into the Reading folder']) assert.equal(W.leansBack(s), false, s);
  for (const s of ['yes fix that', 'yes, do that', 'ok add them']) assert.equal(W.saysGo(s), true, s);
  for (const s of ['add those as tasks', 'save that as a note', 'fix the lease']) assert.equal(W.saysGo(s), false, s);
});

test('“add those as tasks” is looked up by what it is about, and told where “those” are', async () => {
  const c = chat(library({ notes: { 'Lists/Films to watch.md': '# Films to watch\n\nAdd those as tasks for the weekend: Past Lives, Jiro.\n' } }), ['1. Book the electrician\n2. Order the beans', 'Added.']);
  await c.ask('Suggest next steps for the Second shop');
  await c.ask('add those as tasks');
  const said = c.sent[1].messages.at(-1).text;
  assert.match(said, /Second shop/, 'the project it is about goes along');
  assert.match(said, /points at your last answer/);
  assert.equal(c.sent[1].messages.length, 3, 'and so does the answer itself');
});

test('a canvas is found by its name, and opened by it', async () => {
  const lib = library();
  const board = JSON.stringify({ nodes: [{ id: 'a', type: 'text', text: 'Tiles: warm white', x: 0, y: 0, width: 200, height: 80 }], edges: [] });
  lib.files.set('Harbour Street plan.canvas', board);
  const asked = [];
  const catalogue = { specs: () => [{ name: 'canvas_get', title: 'Read a canvas', readOnly: true, description: 'Read a canvas.', parameters: { type: 'object', properties: { canvas: { type: 'string' } }, required: ['canvas'] } }], call: async (name, args) => (asked.push([name, args]), { text: board, isError: false, changed: [] }) };
  const c = chat(lib, [{ calls: [['read', { what: 'Harbour Street plan' }]] }, 'Yes: Harbour Street plan.'], { catalogue });
  await c.ask('Is there a canvas for Harbour Street?');
  assert.match(c.sent[0].messages.at(-1).text, /canvases and dashboards that fit[\s\S]*Harbour Street plan\.canvas/);
  const none = chat(library(), ['No.'], { catalogue });
  await none.ask('How long does the lease run?');
  assert.doesNotMatch(none.sent[0].messages.at(-1).text, /canvases and dashboards/);
});

test('a long list is cut between its lines, and each piece knows its own', () => {
  const items = Array.from({ length: 40 }, (_, i) => `- [ ] Job number ${i + 1} for [[Tom Bradley]] at the shop — due 2026-12-${String((i % 28) + 1).padStart(2, '0')}`);
  const note = `---\ntype: project\n---\n# Shop\n\n## What's next\n\n${items.join('\n')}\n`;
  const lines = note.split('\n');
  const pieces = N.chunkNote('Shop.md', 'Shop', note);
  assert.ok(pieces.length > 1);
  assert.deepEqual(pieces.flatMap((p) => p.text.split('\n')), items, 'every item whole, once, in order');
  for (const p of pieces) assert.equal(lines.slice(p.line, p.endLine + 1).join('\n'), p.text);
});

test('a note asked about by its name goes whole, whatever else fits', async () => {
  const meeting = `---\ntype: meeting\ndate: 2026-12-09\n---\n# Harbour Street planning\n\n## Agenda\n\n- Tile delivery\n- Counter position\n\n## Discussion\n\n${'We went through the drawings with everyone, room by room, and marked what still has to be priced. '.repeat(14)}\n\n## Decisions\n\n- Warm white over grey (decided by Priya Shah)\n`;
  const c = chat(library({ notes: { 'Meetings/2026-12-09 Harbour Street planning.md': meeting } }), ['Warm white.']);
  await c.ask('What did we decide in the Harbour Street planning meeting?');
  assert.match(lastSaid(c), /Warm white over grey/);
});

test('what it told them before using a tool isn’t lost: it is told to say it again', async () => {
  const summary = 'The lease runs for three years from 1 March 2026, at $2,400 a month, and is reviewed each March. There are two sets of keys: Priya has one and the other is in the safe. Beans come every second Tuesday and milk comes daily, before six in the morning.';
  const c = chat(library(), [{ text: summary, calls: [['add_to', { text: 'Ask about the review.' , note: 'Opening list' }]] }, 'Added.']);
  await c.ask('Sum up the lease and add a line to the opening list to ask about the review');
  assert.match(JSON.stringify(c.sent[1].messages.at(-1)), /can’t see what you wrote before using a tool/);
  const quick = chat(library(), [{ text: 'I’ll have a look.', calls: [['find', { words: 'grinder' }]] }, 'Left of the machine.']);
  await quick.ask('Where does the grinder go?');
  assert.doesNotMatch(JSON.stringify(quick.sent[1].messages), /can’t see what you wrote/);
});

test('the person to chase isn’t the one who does it', () => {
  assert.equal(T.isAbout('Chase Tom for the tile delivery date', 'Tom Bradley'), true);
  assert.equal(T.isAbout('Follow up with June about the prices', 'June Park'), true);
  assert.equal(T.isAbout('Send the floor plan to Sam', 'Tom Bradley'), false);
  assert.equal(T.isAbout('Price the power points', 'Tom Bradley'), false);
});

test('a task that leaves out who to chase goes back once, then is added with them in its words', async () => {
  const lib = library();
  const kept = [];
  lib.host.capture = async (text) => (kept.push(text), { path: 'Inbox.md', words: text });
  const hands = [{ calls: [['add_task', { tasks: [{ what: 'Chase the Huila price', who: 'Leo Marsh', day: '14 Dec' }] }]] }, { calls: [['add_task', { tasks: [{ what: 'Chase Leo for the Huila price', day: '14 Dec' }] }]] }, 'Added.'];
  const c = chat(lib, hands);
  await c.ask('add chase Leo for the Huila price before 14 Dec to my tasks');
  assert.match(c.sent[1].messages.at(-1).text, /leaves out Leo/);
  assert.doesNotMatch(c.sent[2].messages.at(-1).text, /leaves out Leo/);
});

test('asked to write and save something, an offer to save it is sent back; a question isn’t', async () => {
  const c = chat(library(), ['Here is what I’d write. Shall I save it?', { calls: [['add_to', { note: 'Opening list', text: 'Week 50: on track.' }]] }, 'Saved.']);
  await c.ask('Write a weekly update for the shop and save it in the opening list');
  assert.match(JSON.stringify(c.sent[1].messages.at(-1)), /asked you to do it, not to offer it/);
  const q = chat(library(), ['It runs for three years. Want me to add a reminder?']);
  await q.ask('How long does the lease run?');
  assert.equal(q.sent.length, 1);
});

test('a yes for a tidy fix says which one it is', async () => {
  const tidy = JSON.stringify({ tidy: [{ id: 'broken-link-1', title: 'A link in Opening list points nowhere', apply: 'Point Lease at Harbour Street lease. Every link in the note that says the same is fixed together.' }] });
  const spec = (name, readOnly, properties) => ({ name, title: 'Apply a tidy fix', readOnly, description: name, parameters: { type: 'object', properties } });
  const catalogue = { specs: () => [spec('tidy_list', true, {}), spec('tidy_apply', false, { id: { type: 'string' } })], call: async (name) => ({ text: name === 'tidy_list' ? tidy : 'Fixed.', isError: false, changed: [] }) };
  const c = chat(library({ asks: true }), [{ calls: [['do', { action: 'tidy_apply', with: { id: 'broken-link-1' } }]] }, 'Ready for you.'], { catalogue });
  const r = await c.ask('Tidy the first broken link');
  assert.equal(r.waiting.length, 1);
  assert.equal(r.waiting[0].words, 'A link in Opening list points nowhere: point Lease at Harbour Street lease');
  assert.match(c.sent[1].messages.at(-1).text, /A link in Opening list points nowhere/, 'and the model is told how much it covers');
  assert.doesNotMatch(JSON.stringify(r.waiting[0].facts), /broken-link-1/);
});

test('what happened on a day: that day’s own page and meetings go whole', async () => {
  const notes = {
    'Daily/2026-12-09.md': '# 9 December 2026\n\nTiles chosen, counter faces the door.\n',
    'Meetings/2026-12-09 Fit-out.md': `---\ntype: meeting\ndate: 2026-12-09\n---\n# Fit-out\n\n## Discussion\n\n${'A long talk about the drawings and who does what on the day. '.repeat(30)}\n\n## Decisions\n\n- Two more power points\n`,
    ...Object.fromEntries([45, 46, 47, 48, 49].map((w) => [`Work/Updates/2026-W${w}.md`, `# Week ${w} at work\n\nWhat happened at work this week, and the work still to do at work.\n`])),
  };
  const c = chat(library({ notes }), ['Tiles.']);
  await c.ask('What happened at work yesterday?');
  assert.match(lastSaid(c), /counter faces the door/);
  assert.match(lastSaid(c), /Two more power points/);
});

test('an answer that offers to look is told to look; one that offers something else isn’t', async () => {
  const c = chat(library(), ['I can’t see it here. If you want, I can look for it and read it in full.', { calls: [['find', { words: 'grinder' }]] }, 'Left of the machine.']);
  const r = await c.ask('Where does the grinder go?');
  assert.match(JSON.stringify(c.sent[1].messages.at(-1)), /look now, with your tools/);
  assert.equal(r.text, 'Left of the machine.');
  for (const s of ['Want me to add a reminder?', 'You could check with Tom.', 'I can move it if you like.']) assert.equal(W.offersToLook(s), false, s);
});

test('a mark with words in it is still a mark, and brackets of their own are left alone', async () => {
  const c = chat(library(), [({ messages }) => `Three years [${/id="(n\d+)"/.exec(messages.at(-1).text)[1]} the lease]. Bring [n95 masks].`]);
  const r = await c.ask('How long does the Harbour Street lease run?');
  assert.equal(r.text, 'Three years[^1]. Bring [n95 masks].');
  assert.ok(c.shown.every((t) => !/\[n\d+ the/.test(t)), c.shown.join('|'));
});

test('a mark in two brackets a side is a mark; a link to a note is still a link, whole or as it streams', async () => {
  const id = (messages) => /id="(n\d+)"/.exec(messages.at(-1).text)[1];
  const c = chat(library(), [({ messages }) => `Three years [[${id(messages)}]]. See [[Lease]] and [[n99 form]].`]);
  const r = await c.ask('How long does the Harbour Street lease run?');
  assert.equal(r.text, 'Three years[^1]. See [[Lease]] and [[n99 form]].');
  assert.ok(c.shown.every((t) => !/\[\[\^|\[\[n\d+\]/.test(t)), c.shown.join('|'));
});

test('a link tacked on after its own name becomes the name', async () => {
  const { linkedOnce } = await load('src/main/ai/cite.ts');
  assert.equal(linkedOnce('The Bakery partnership is on hold [[Bakery partnership]].'), 'The [[Bakery partnership]] is on hold.');
  assert.equal(linkedOnce('Updated the Harbour Street plan canvas [[Harbour Street plan.canvas]].'), 'Updated the [[Harbour Street plan.canvas|Harbour Street plan]] canvas.');
  for (const s of ['Saved in [[Lease]].', 'See [[Lease]] and [[Lease]].', 'The coffee order [[Leo Marsh]], which waits.', 'No links here.', '| Lease | [[Lease]] |']) assert.equal(linkedOnce(s), s);
});

test('"save it in its folder" is the project’s own folder, wherever others like it are', async () => {
  const notes = { 'Projects/Cafe build/Cafe build.md': '---\ntype: project\nstatus: active\n---\n\n## Summary\n\nFit-out.\n', 'Work/Weekly/2026-W50.md': '# W50\n\nLast week.\n' };
  const lib = library({ notes });
  const c = chat(lib, [{ calls: [['new_note', { title: 'Cafe build W51', folder: 'Work/Weekly', text: 'On track.' }]] }, 'Saved.']);
  await c.ask('Write a weekly update for the Cafe build project and save it in its folder');
  assert.ok([...lib.files.keys()].includes('Projects/Cafe build/Cafe build W51.md'), [...lib.files.keys()].join(', '));
  assert.match(JSON.stringify(c.sent.at(-1).messages), /the project's own folder, as they asked/, 'the model is told where it really went');
  const d = chat(lib, [{ calls: [['new_note', { title: 'Email to June', text: 'Hi June' }]] }, 'Saved.', { calls: [['new_note', { title: 'Odd thought', text: 'Hm' }]] }, 'Saved.']);
  await d.ask('Save that email as a note in the Cafe build project');
  assert.ok(lib.files.has('Projects/Cafe build/Email to June.md'), [...lib.files.keys()].join(', '));
  await d.ask('Make a note about the Cafe build');
  assert.ok(lib.files.has('Odd thought.md'), 'only when they say where');
});

test('“the Reading folder” is the one that is there, not a new one beside the note', async () => {
  const lib = () => library({ notes: { 'Notes/Cold brew.md': '# Cold brew\n\nSteep it.\n', 'Reading/Coffee book.md': '# Coffee book\n\nChapter one.\n' } });
  const sent = { calls: [['move', { from: 'Notes/Cold brew.md', to: 'Notes/Reading/Cold brew.md' }]] };
  const [one, two] = [lib(), lib()];
  await chat(one, [sent, 'Ready.']).ask('Move the Cold brew note into the Reading folder');
  assert.ok(one.files.has('Reading/Cold brew.md'), [...one.files.keys()].join(', '));
  await chat(two, [sent, 'Ready.']).ask('Move Cold brew to Notes/Reading');
  assert.ok(two.files.has('Notes/Reading/Cold brew.md'), 'a path they typed is kept');
});

test('a project called by most of its name goes whole, so nothing on its page is said to be missing', async () => {
  const page = `---\ntype: project\nstatus: active\ndue: 2026-12-16\n---\n\n## Summary\n\n${'The yearly service of the big roaster and the spares it needs. '.repeat(30)}\n\n## What's next\n\n- [ ] Book the technician for the service — Mia Tran — due 2026-12-10\n\n## Key dates\n\n| When | What |\n|---|---|\n| 16 Dec 2026 | Service done, spares shelved |\n`;
  const lib = library({ notes: { 'Projects/Roaster service and spares/Roaster service and spares.md': page, ...Object.fromEntries([1, 2, 3, 4].map((i) => [`Work/Roaster ${i}.md`, `# Roaster ${i}\n\nThe roaster service was talked about.\n`])) } });
  const c = chat(lib, ['Nothing is.']);
  await c.ask("Is anything missing from the Roaster service project's page?");
  assert.match(lastSaid(c), /Service done, spares shelved/);
  assert.match(lastSaid(c), /due: 2026-12-16/);
});

test('a job already on a project’s list isn’t added again, once it has been said; another like it is', () => {
  assert.equal(T.sameJob('Book the technician', 'Book the technician for the service — Mia Tran — due 2026-12-10'), true);
  assert.equal(T.sameJob('Chase Tom for the tile delivery date', 'Confirm the tile delivery date with the supplier — Tom Bradley'), false);
  assert.equal(T.sameJob('Order the 64 mm flat steel grinder burrs', 'Order spare burrs and gaskets'), false);
});

test('a dashboard of my projects has every one that is going, the worst first, and not the ones at rest', async () => {
  const p = (name, status, health) => [`Projects/${name}/${name}.md`, `---\ntype: project\nstatus: ${status}\nhealth: ${health}\n---\n\n## Summary\n\n${name}.\n`];
  const lib = library({ notes: Object.fromEntries([p('Bakery', 'active', 'on track'), p('Cafe', 'active', 'on track'), p('Prices', 'active', 'off track'), p('Training', 'active', 'on track'), p('Van', 'on hold', ''), p('Hampers', 'done', '')]) });
  const asked = [];
  const catalogue = {
    specs: () => [{ name: 'dashboard_create', title: 'Build a dashboard', readOnly: false, description: 'Make one.', parameters: { type: 'object', properties: { name: { type: 'string' }, sources: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string' }, value: { type: 'string' } } } } }, required: ['name', 'sources'] } }],
    call: async (name, args) => (asked.push(args), { text: 'Made it.', isError: false, changed: [] }),
  };
  const made = async (question, names) => {
    asked.length = 0;
    const c = chat(lib, [{ calls: [['do', { action: 'dashboard_create', with: { name: 'Mine', sources: names.map((value) => ({ kind: 'project', value })) } }]] }, 'Made.'], { catalogue });
    await c.ask(question);
    return asked[0].sources.map((x) => x.value.split('/').at(-1).replace('.md', ''));
  };
  assert.deepEqual(await made('Make me a dashboard of my projects with their health and due dates', ['Bakery', 'Cafe']), ['Prices', 'Second shop', 'Training', 'Bakery', 'Cafe']);
  assert.deepEqual(await made('Make a dashboard for all of my active projects', ['Bakery', 'Prices']), ['Cafe', 'Second shop', 'Training', 'Bakery', 'Prices']);
  assert.deepEqual(await made('Make a dashboard of my projects at risk', ['Bakery', 'Cafe']), ['Bakery', 'Cafe']);
  assert.deepEqual(await made('Make a dashboard comparing Bakery and Cafe', ['Bakery', 'Cafe']), ['Bakery', 'Cafe']);
});

test('a day nobody said isn’t put on a task; one from the chat or their own words is', async () => {
  const before = '1. Book the trial pours weekend with Ana for 15 January.\n2. Get the agreement signed by 12 Feb 2027.';
  for (const [day, asked, yes] of [['2026-12-18', 'add those as tasks', false], ['18 December', 'add those as tasks', false], ['2027-01-15', 'add those as tasks', true], ['12 February', 'add those as tasks', true], ['2026-12-15', 'add a task to ring Tom by Tuesday', true], ['2026-12-15', 'add those, all due the 15th', true], ['next week', 'add those as tasks', true]]) assert.equal(T.dayWasSaid(day, asked, before), yes, `${day}: ${asked}`);
  const lib = library();
  const steps = [];
  const field = { type: 'string' };
  const catalogue = {
    specs: () => [{ name: 'project_add_next_step', title: 'Add a next step', readOnly: false, description: 'Add one.', parameters: { type: 'object', properties: { project: field, what: field, who: field, when: field }, required: ['project', 'what'] } }],
    call: async (name, args) => (steps.push(args), { text: 'Added.', isError: false, changed: ['Projects/Second shop.md'] }),
  };
  const add = (day) => ({ calls: [['add_task', { tasks: [{ what: 'Check the van timetable', project: 'Second shop', ...(day ? { day } : {}) }] }]] });
  const c = chat(lib, ['1. Check the van timetable\n2. Sign by 12 February', add('2026-12-18'), add(''), add('2027-02-12'), 'Added.'], { catalogue });
  await c.ask('Suggest next steps for the Second shop');
  await c.ask('add those as tasks');
  assert.deepEqual(steps.map((s) => s.when ?? ''), ['', '2027-02-12'], 'the made-up day never arrives');
});

test('a day still to come that an answer calls late is caught, and only that', async () => {
  const on = new Date(2026, 11, 10, 9);
  const soon = (s) => W.calledLateTooSoon(s, on);
  assert.equal(soon('That item carries a due date of 13 Dec, which is already past, so it’s late.'), '13 Dec');
  assert.equal(soon('It was due **13 December 2026** [n4] and is late.'), '13 December 2026');
  assert.equal(soon('Order the lamp (due 2026-12-16, now late).'), '2026-12-16');
  assert.equal(soon('Pay the deposit, due 5 Jan (late).'), '5 Jan');
  for (const s of ['Due 8 Dec, which is already past.', 'The label is late, and the launch is 18 December.', 'Wholesale prices is due 7 December (late), then the site on 22 January.', 'It was due 30 Nov and is late.', 'The council books out past 18 December past the holidays.', 'Opening stays 12 February even if the signs run late.', 'The roast on 18 December is late in the day.', 'If it slips past 18 December, late fees apply.'])
    assert.equal(soon(s), '', s);
  const day = new Date();
  day.setDate(day.getDate() + 3);
  const said = `${day.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][day.getMonth()]}`;
  const c = chat(library(), [`The drawings are due ${said}, which is already past.`, `The drawings are due ${said}.`]);
  const r = await c.ask('What is holding up the lease?');
  assert.equal(r.text, `The drawings are due ${said}.`);
  assert.match(c.sent.at(-1).messages.at(-1).text, /is still to come/);
});

test('the same words copied from meeting to meeting are handed over once, by the newest, and leave room for the rest', async () => {
  const F = await load('src/main/ai/find.ts');
  const copied = (day) => `---\ntype: meeting\ndate: ${day}\n---\n\n${'The people, the lunch and who came. '.repeat(30)}\n\n## Lamp room\n\nThe lamp room is still rented, the lamp was quoted for a bigger room, and nobody has said when the lease will be signed.\n\n${'More about the car park and the gate. '.repeat(30)}\n`;
  const notes = Object.fromEntries(Array.from({ length: 9 }, (_, i) => `2026-0${i + 1}-14`).map((d) => [`Meetings/${d} Fortnightly review.md`, copied(d)]));
  notes['Projects/Refit.md'] = `---\ntype: project\n---\n\n${'What it is for and who asked. '.repeat(40)}\n\n## Risks\n\n- The lamp quoted is 3600 mm and the room is 2400 mm wide.\n\n${'What came before it all. '.repeat(40)}\n`;
  const { index } = library({ notes }).host;
  const { passages } = await F.findPassages({ index, question: 'Will the lamp we were quoted fit the lamp room?', now: new Date(2026, 11, 10), passages: 8 });
  const rooms = passages.filter((p) => /nobody has said when the lease/.test(p.text));
  assert.deepEqual(rooms.map((p) => p.path), ['Meetings/2026-09-14 Fortnightly review.md']);
  const last = await F.findPassages({ index, question: 'What was said at the fortnightly review?', now: new Date(2026, 7, 20), passages: 8 });
  assert.equal(last.named[0], 'Meetings/2026-08-14 Fortnightly review.md', 'the last one held, not the next one');
  assert.ok(passages.some((p) => /3600 mm/.test(p.text)), passages.map((p) => p.path).join(', '));
});

test('asked where a project is up to, its status, updates and risks go along', async () => {
  const F = await load('src/main/ai/find.ts');
  const long = 'The refit of the lighthouse and the lighthouse people, and the refit again. '.repeat(20);
  const lib = library({ notes: { 'Projects/Island and Coastal Lighthouse Refit Programme.md': `---\ntype: project\n---\n\n## Background\n\n${long}\n\n## Scope\n\n${long}\n\n## People\n\n${long}\n\n## Suppliers\n\n${long}\n\n## Updates\n\n- 2026-12-09: Finance cleared the first payment. No invoice has come.\n\n## Risks\n\n- The landlord wants drawings first.\n` } });
  for (const question of ['Where is the lighthouse refit up to?', "What's holding up the lighthouse refit?", 'How is the lighthouse refit going?']) {
    const said = (await F.findPassages({ index: lib.host.index, question, now: new Date(2026, 11, 10), passages: 8 })).passages.map((p) => p.text).join('\n');
    assert.match(said, /No invoice has come/, question);
    assert.match(said, /wants drawings first/, question);
  }
  const risks = (await F.findPassages({ index: lib.host.index, question: 'What are the risks on the lighthouse refit programme?', now: new Date(2026, 11, 10), passages: 8 })).passages.map((p) => p.text).join('\n');
  assert.match(risks, /wants drawings first/, 'a part of the page asked for by its name');
});

test('a scrap with one of the asked words doesn’t push out a short note with the answer in it', async () => {
  const F = await load('src/main/ai/find.ts');
  const long = 'About the shop and the street and the weather that week. '.repeat(40);
  const notes = { 'Meetings/2026-11-18 Tasting.md': '# Tasting\n\n## Actions\n\n- [ ] Send the lot scores to Mia — Leo Marsh — due 2026-12-11\n', 'People/Leo Marsh.md': '# Leo Marsh\n\nSells us beans.\n' };
  for (let i = 1; i <= 9; i++) notes[`Projects/Job ${i}.md`] = `---\ntype: project\n---\n\n## Background\n\n${long}\n\n## People ${i}\n\nLeo Marsh, job ${i}\n\n## More\n\n${long}\n`;
  const { passages } = await F.findPassages({ index: library({ notes }).host.index, question: 'What am I waiting on Leo for?', now: new Date(2026, 11, 10), passages: 8 });
  assert.ok(passages.some((p) => /lot scores/.test(p.text)), passages.map((p) => `${p.path} ${p.heading ?? ''}`).join(', '));
});

test('asked what they are waiting on somebody for, every open task with that name on it goes along', async () => {
  const C = await load('src/main/ai/chat.ts');
  const people = ['Leo Marsh', 'Sam Okafor', 'Sam Reed', 'June Park'].map((t) => ({ path: `People/${t}.md`, title: t, props: { type: 'person' } }));
  for (const [q, who] of [['What am I waiting on Leo for?', 'Leo Marsh'], ["What's on Sam's plate?", null], ["What's on Sam Reed's plate?", 'Sam Reed'], ['What does June owe me?', 'June Park'], ['What is still open in June?', null], ['What are the bean prices?', null]]) assert.equal(C.personMeant(q, people), who, q);
  const lib = library({ notes: { 'People/Leo Marsh.md': '---\ntype: person\n---\n\n# Leo Marsh\n\nSells us beans.\n', 'Meetings/2026-11-18 Tasting.md': '---\ntype: meeting\ndate: 2026-11-18\n---\n\n# Tasting\n\n## Actions\n\n- [ ] Send the lot scores to Mia — Leo Marsh — due 2026-12-11\n' } });
  const c = chat(lib, ['The lot scores.']);
  await c.ask('What am I waiting on Leo for?');
  const said = lastSaid(c);
  assert.match(said, /Every open task and wait with Leo Marsh's name on it[\s\S]*lot scores/);
  const d = chat(lib, ['Beans.']);
  await d.ask('Who sells us beans?');
  assert.doesNotMatch(lastSaid(d), /Every open task and wait/);
});

test('the marks of an answer are never written into a note or onto a card', async () => {
  assert.deepEqual(T.unmarked({ canvas: 'Plan.canvas', cards: [{ text: 'Tiles chosen [n1].\nPaint today [[n12]]', x: 4 }], keep: ['[note]', '[[Leo Marsh]]', '[1]'] }), { canvas: 'Plan.canvas', cards: [{ text: 'Tiles chosen.\nPaint today', x: 4 }], keep: ['[note]', '[[Leo Marsh]]', '[1]'] });
  const lib = library();
  await chat(lib, [{ calls: [['new_note', { title: 'Lease facts', text: 'It runs three years [n1]. Rent is reviewed in March [n2].' }]] }, 'Made it.']).ask('Make a note of the lease facts');
  const made = [...lib.files].find(([k]) => /Lease facts\.md$/.test(k))[1];
  assert.match(made, /It runs three years\. Rent is reviewed in March\./);
});

test('projects are handed over sorted by how they are going, each line with its count', () => {
  const p = (name, status, health) => ({ name, status, health });
  assert.equal(W.projectsByHealth([p('A', 'active', 'on track'), p('B', 'active', 'at risk'), p('C', 'on hold', 'on track'), p('D', 'active', 'off track'), p('E', 'active', 'at risk'), p('F', 'active', '')]), 'Projects not finished yet (6):\nOff track (1): D\nAt risk (2): B; E\nOn track (1): A\nOn hold (1): C\nNo health set (1): F');
});

test('which projects are at risk: the notes of those that are go along, not the others', async () => {
  const project = (health) => `---\ntype: project\nstatus: active\nhealth: ${health}\n---\n\n## Summary\n\nWhy it stands where it does: ${health} words.\n`;
  const notes = { 'Projects/Prices.md': project('off track'), 'Projects/Roaster.md': project('at risk'), ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`Work/Projects at risk ${i}.md`, `# Projects at risk ${i}\n\nWhich of my projects are at risk, asked in week ${i}.\n`])) };
  const c = chat(library({ notes }), ['Two.']);
  await c.ask('Which of my projects are at risk?');
  assert.match(lastSaid(c), /off track words/);
  assert.match(lastSaid(c), /at risk words/);
});

test('a yes to an answer that listed what is missing is a yes to putting it right', async () => {
  const notes = { 'Projects/Roaster.md': '---\ntype: project\n---\n\n## Risks\n\n- High: the technician books out\n' };
  const c = chat(library({ notes }), ['The risk has no fallback.', 'The fallback is a second technician.']);
  await c.ask('Is anything missing from the Roaster page?');
  await c.ask('yes fix that');
  assert.match(lastSaid(c), /yes to your last answer/);
  assert.match(lastSaid(c), /listed things missing or wrong/);
});

test('this week is said in days, to its Sunday', async () => {
  const c = chat(library(), ['Nothing.']);
  await c.ask('What is due this week?');
  assert.match(lastSaid(c), /This week is 2026-W50, Monday 7 December to Sunday 13 December, next week Monday 14 December to Sunday 20 December/);
});

test('a project’s status is set at once, even when changes to notes are asked about first', async () => {
  const lib = library({ asks: true });
  const ran = [];
  const catalogue = { specs: () => [{ name: 'project_set_field', title: 'Change a project’s fact', readOnly: false, description: 'Change one fact.', parameters: { type: 'object', properties: { project: { type: 'string' }, field: { type: 'string' }, value: { type: ['string', 'number', 'null'] } }, required: ['project', 'field', 'value'] } }], call: async (name, args) => (ran.push([name, args]), { text: 'Set.', isError: false, changed: [] }) };
  const c = chat(lib, [{ calls: [['do', { action: 'set_properties', with: { note: 'Second shop', set: { status: 'on hold' } } }]] }, 'On hold.'], { catalogue });
  const r = await c.ask('Put the Second shop on hold');
  assert.equal(ran.length, 1);
  assert.equal(ran[0][0], 'project_set_field');
  assert.equal(ran[0][1].value, 'on hold');
  assert.equal(r.waiting, undefined);
});

test('a folder looked through on the way isn’t shown under the answer; one asked for is', () => {
  for (const s of ['what files are in the shop folder?', 'show me the drawings', 'bring the shop up to date', 'what’s new in the project?']) assert.equal(W.asksForFiles(s), true, s);
  for (const s of ['update the harbour st canvas', 'Is there a canvas for Harbour Street?', 'Write a weekly update for the cafe']) assert.equal(W.asksForFiles(s), false, s);
});
