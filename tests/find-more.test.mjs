// node --test tests/find-more.test.mjs — finding and catching: a paste taken apart, what an email asks of you, what was done
// last time, one thing under two names, subjects with no page, short forms,
// pictures, thinking aloud, and forms. Made-up people and places only.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const at = new Date(2027, 0, 4, 9, 0); // a Monday
const { heapOf } = await load('src/shared/heap/what.ts');
const { asksIn } = await load('src/shared/heap/asks.ts');
const { takeApart, holds } = await load('src/shared/heap/apart.ts');
const M = await load('src/shared/heap/mail.ts');
const { isHeap } = await load('src/shared/heap/size.ts');
const ctx = (more = {}) => ({ today: at, projects: [{ path: 'Projects/Hall fete/Hall fete.md', name: 'Hall fete', people: [], tags: [] }], people: [{ name: 'Mia Tran', path: 'People/Mia Tran.md', names: ['Mia'] }, { name: 'Tom Bell', path: 'People/Tom Bell.md', names: ['Tom'] }], resolve: () => null, me: 'Sam Rivers', kept: true, ...more });
const asks = (text, more = {}) => { const h = heapOf(text, at); return asksIn(h.said, { me: 'Sam Rivers', known: ['Mia Tran', 'Tom Bell', 'Dana Reed'], today: '2027-01-04', many: h.is === 'chat' && new Set(h.said.map((s) => s.who)).size > 2, ...more }); };

const EMAIL = `From: Mia Tran <mia@corellahall.example>
Sent: Monday, 4 January 2027 8:12 AM
To: Sam Rivers <sam@rivers.example>
Cc: Tom Bell <tom@bell.example>
Subject: RE: Hall fete, the stalls and the marquee

Hi Sam,

Hope you had a good break. We have the hall from Saturday 6 February at 7am, and the marquee people want a
deposit of $450 before they will hold it. The generator is another $180 a day.

Could you send me the floor plan with the stalls marked on it by Friday? Please also ring the council about the
road closure when you get a chance. Tom, can you find the extension leads?

How many trestle tables do you think we need?

Please let me know if you have any questions.

Kind regards,
Mia
0400 555 014

On Sun, 3 Jan 2027 at 18:20, Sam Rivers <sam@rivers.example> wrote:
> Hi Mia, could you check whether the kitchen is ours for the night?
> Please send the insurance papers by Tuesday.
`;

test('an email gives only what it asks of you, each with its day and the sentence it came from', () => {
  const got = asks(EMAIL);
  assert.deepEqual(got.map((a) => a.words), ['Send Mia the floor plan with the stalls marked on it', 'Ring the council about the road closure', 'Answer Mia: how many trestle tables do you think we need?']);
  assert.equal(got[0].due, '2027-01-08');
  assert.match(got[0].said, /^Could you send me the floor plan/);
  assert.equal(got[1].due, undefined);
});

test('an email passed on is read as the one inside it, and one to somebody else asks nothing of you', () => {
  const on = `From: Sam Rivers <sam@rivers.example>\nTo: notes@rivers.example\nSubject: Fwd: Keys\n\nFYI\n\n---------- Forwarded message ---------\nFrom: Dana Reed <dana@reed.example>\nDate: Mon, 4 Jan 2027 at 07:50\nSubject: Keys\nTo: Sam Rivers <sam@rivers.example>\n\nHi Sam,\n\nCan you drop the spare keys at the cafe before 10am tomorrow?\n\nThanks\nDana\n`;
  const got = asks(on);
  assert.deepEqual(got.map((a) => [a.words, a.who, a.due]), [['Drop the spare keys at the cafe', 'Dana Reed', '2027-01-05']]);
  assert.deepEqual(asks(EMAIL.replace('Hi Sam,', 'Hi Tom,')), []);
  assert.deepEqual(asks('From: Star Charts <news@charts.example>\nSubject: New maps\n\nHi Sam,\n\nCheck out our new maps. Click here to see them.\n\nUnsubscribe from this list.\n').map((a) => a.words), []);
});

test('what is only polite, or only if something happens, is not asked', () => {
  const mail = (body) => `From: Mia Tran <mia@h.example>\nTo: Sam\nDate: 4 January 2027\nSubject: x\n\nHi Sam,\n\n${body}\n`;
  for (const s of ['Please find attached the plan.', 'Please don’t hesitate to call.', 'Let me know if you need anything else.', 'If you are late, park in the lane.', 'You don’t need to bring anything.', 'How are you going?', 'Please note the hall is closed on Mondays.', 'I will send the list tomorrow.', 'Tom, can you bring the ladder?', 'Thanks for sending the photos.']) assert.deepEqual(asks(mail(s)).map((a) => a.words), [], s);
  const one = (s) => { const [a] = asks(mail(s)); return a && [a.words, a.due].filter(Boolean).join(' | '); };
  assert.equal(one('Would you mind sending us the photos from the open day?'), 'Send Mia the photos from the open day');
  assert.equal(one('I need you to sign the hire form before Wednesday.'), 'Sign the hire form | 2027-01-06');
  assert.equal(one('Let me know whether Saturday suits you.'), 'Let Mia know whether Saturday suits you');
  assert.equal(one('It would be great if you could bring our banner on 20 January.'), 'Bring Mia’s banner | 2027-01-20');
  assert.equal(one('Send me the bank details please.'), 'Send Mia the bank details');
  assert.equal(one('Are you able to check the list I sent?'), 'Check the list Mia sent');
  assert.equal(one('We still need the signed form from you by Thursday.'), 'Send Mia the signed form | 2027-01-07');
  assert.deepEqual(asks(mail('Could you please:\n- confirm the numbers\n- book the van for Thursday\n- send me the menu')).map((a) => a.words), ['Confirm the numbers', 'Book the van', 'Send Mia the menu']);
});

test('a chat copied out is read by who said what, and only what is asked of you is yours', () => {
  const chat = `[4/1/2027, 9:02:11 am] Mia Tran: Morning all
[4/1/2027, 9:03:40 am] Mia Tran: Sam can you pick up the bunting on Thursday
[4/1/2027, 9:04:02 am] Tom Bell: I can bring the urn
[4/1/2027, 9:05:19 am] Mia Tran: Tom could you also bring the leads?
[4/1/2027, 9:06:00 am] Sam Rivers: No worries. I'll print the raffle tickets by Wednesday
[4/1/2027, 9:07:30 am] Tom Bell: The band wants $600 for the night
[4/1/2027, 9:08:00 am] Mia Tran: Set up is Friday 5 February from 4pm in the hall`;
  const a = takeApart(chat, ctx());
  assert.equal(a.is, 'chat');
  assert.deepEqual(a.pieces.map((p) => [p.is, p.item.words, p.item.due].filter(Boolean)), [
    ['ask', 'Pick up the bunting', '2027-01-07'],
    ['ask', 'Print the raffle tickets', '2027-01-06'],
    ['day', 'Set up is Friday 5 February from 4pm in the hall', '2027-02-05'],
    ['amount', 'The band wants $600 for the night'],
  ]);
  assert.equal(holds(a), 'This chat holds two asks, a day and an amount.');
  const slack = `Mia Tran  9:14 AM\nCan you send me the roster?\nTom Bell  9:16 AM\nDone here\nMia Tran  9:20 AM\nPlease lock the gate tonight`;
  assert.equal(heapOf(slack, at).is, 'chat');
  // Three of us in it, so what names nobody is nobody's in particular; two of us, and it is yours.
  assert.deepEqual(asks(slack.replaceAll('Tom Bell', 'Sam Rivers')).map((x) => x.words), ['Send Mia the roster', 'Lock the gate']);
});

test('a table gives its rows: jobs with whose they are and when, or amounts', () => {
  const jobs = takeApart('Task\tOwner\tDue\nOrder the chairs\tTom Bell\t15 January\nBook the band\tSam Rivers\t20 January\nPrint the signs\t\t', ctx());
  assert.deepEqual(jobs.pieces.map((p) => [p.item.words, p.item.owner ?? '', p.item.due ?? '']), [['Order the chairs', 'Tom Bell', '2027-01-15'], ['Book the band', '', '2027-01-20'], ['Print the signs', '', '']]);
  assert.equal(holds(jobs), 'This table holds three jobs.');
  const costs = takeApart('| Item | Qty | Cost |\n| --- | --- | --- |\n| Marquee | 1 | $450 |\n| Chairs | 120 | 360 |\n| Total | | $810 |', ctx());
  assert.deepEqual(costs.pieces.map((p) => p.item.words), ['Marquee: $450', 'Chairs: $360']);
});

test('an email taken apart holds its days, asks, amounts and who sent it, and says so', () => {
  const a = takeApart(EMAIL, ctx({ has: new Map([['People/Mia Tran.md', '']]) }));
  assert.equal(holds(a), 'This email holds three asks, a day and an amount.');
  const by = (is) => a.pieces.filter((p) => p.is === is);
  assert.equal(by('day')[0].item.due, '2027-02-06');
  assert.match(by('amount')[0].item.words, /generator is another \$180 a day/);
  assert.deepEqual(by('who').map((p) => [p.item.person?.name, p.item.words]), [['Mia Tran', '0400 555 014, mia@corellahall.example']]);
  assert.ok(a.pieces.every((p) => p.is === 'who' || p.item.project?.name === 'Hall fete'), 'its subject names the project');
  // In a note already: only what is to be done or is coming is put away unless somebody says.
  assert.deepEqual(a.pieces.filter((p) => p.on).map((p) => p.is), ['ask', 'ask', 'ask', 'day']);
});

test('a sentence with two days or two amounts gives each, and nobody else’s errand is taken for yours when nothing says who you are', () => {
  const a = takeApart('Hi Sam,\n\nThe set up is Friday 22 January from 7am and the street lunch itself is Saturday 23 January at noon. The band wants $600 for the night and $80 for the van. Tom, can you find the leads? Mia could you bring the urn? Sam can you pick up the bunting on Thursday from the shop?', ctx({ me: null }));
  assert.deepEqual(a.pieces.map((p) => [p.item.words, p.item.due, p.item.time].filter(Boolean)), [
    ['Pick up the bunting on Thursday from the shop', '2027-01-07'],
    ['The set up is Friday 22 January from 7am', '2027-01-22', '07:00'],
    ['The street lunch itself is Saturday 23 January at noon', '2027-01-23', '12:00'],
    ['The band wants $600 for the night'], ['$80 for the van'],
  ]);
  assert.deepEqual(asks('From: Mia Tran <m@h.example>\nTo: Sam\nSubject: x\n\nPlease send the notes from Monday to the band.\nRing them about the party on Saturday.').map((x) => x.due), [undefined, undefined]);
});

test('a message with nothing over it is from whoever signed it', () => {
  assert.deepEqual(asks('Hi Sam,\n\nCould you send me the plan by Friday?\n\nThanks,\nMia').map((x) => [x.words, x.who]), [['Send Mia the plan', 'Mia']]);
  assert.deepEqual(asks('Could you water the beds?\n\nThanks\n\nthe gate is open').map((x) => x.words), ['Water the beds']);
});

test('a few words, and words with nothing in them, are left alone', () => {
  assert.equal(isHeap('Milk, eggs and bread'), false);
  const prose = 'The light over the harbour was grey and the boats lay still. '.repeat(12);
  assert.equal(isHeap(prose), true);
  assert.equal(holds(takeApart(prose, ctx())), '');
});

// ---- What an email asks of you, noticed on its note -------------------------------------------------------------------
const { library, iso } = await import('./noticed-kit.mjs');
const { emailNoteText, fieldsOf } = await load('src/shared/email-note.ts');
const { readEmailFile } = await load('src/shared/email-file.ts');
const { withLines, groupHead } = await load('src/shared/head/place.ts');
const letter = (raw) => emailNoteText({ ...fieldsOf(readEmailFile('a.eml', new TextEncoder().encode(raw))), files: [] });
const sentOn = (n) => new Date(`${iso(n)}T09:00:00`).toUTCString();
const MAIL = (n = -1) => `From: Mia Tran <mia@corellahall.example>\nTo: Sam Rivers <sam@rivers.example>\nDate: ${sentOn(n)}\nSubject: The stalls\n\nHi Sam,\n\nThe rain has gone at last. Could you send me the floor plan tomorrow? Please ring the council about the road closure.\n\nThanks,\nMia\n\nOn Sunday, Sam Rivers <sam@rivers.example> wrote:\n> Could you bring the urn?\n`;

test('an email’s asks are noticed on it, made tasks with the sentence under each, and not asked again once they are', async () => {
  const lib = await library({ 'Inbox/The stalls.md': letter(MAIL()), 'People/Mia Tran.md': '---\ntype: person\n---\n# Mia Tran\n' });
  const [n] = await lib.found('asked');
  assert.equal(n.words, 'Mia asks two things of you');
  assert.equal(n.say, 'Send Mia the floor plan by today and ring the council about the road closure.');
  assert.deepEqual([...n.on], ['today', 'note']);
  const { items } = n.acts[0];
  const [g] = groupHead(items, { day: 'Inbox.md', dayIs: 'inbox', ideas: '', questions: '', shopping: '' });
  const now = { date: new Date(), iso: iso(0), time: '9:00' };
  const wrote = withLines(null, g, { day: 'Inbox.md', dayIs: 'inbox', ideas: '', questions: '', shopping: '' }, now);
  assert.match(wrote, /- \[ \] Send Mia the floor plan.*\n {2}“Could you send me the floor plan tomorrow\?” in \[\[The stalls\]\]/);
  lib.put('Inbox.md', wrote);
  assert.deepEqual(await lib.found('asked'), []);
  lib.close();
});

test('nothing is noticed on a letter you wrote, one that asks nothing, an old one, or a page about an email', async () => {
  const lib = await library({
    'Inbox/Mine.md': letter(MAIL().replace(/From: .*/, 'From: Sam Rivers <sam@rivers.example>').replace(/To: .*/, 'To: Mia Tran <mia@corellahall.example>').replace('Hi Sam', 'Hi Mia')),
    'Inbox/Old.md': letter(MAIL(-90)),
    'Inbox/Thanks.md': letter(MAIL().replace(/The rain has gone[\s\S]*?\n\n/, 'Thank you for the photos. They are lovely.\n\n')),
    'Notes/About it.md': '# About it\n\nCould you send me the floor plan by Friday is what Mia said.\n',
  });
  assert.deepEqual((await lib.found('asked')).map((n) => n.words), []);
  lib.close();
});

test('what is kept of an email is an email, and a project’s step keeps the sentence under it', () => {
  const { keptText } = M;
  const kept = keptText(MAIL(), { is: 'email', from: 'Mia Tran', subject: 'The stalls' });
  assert.match(kept, /^---\ntype: email\nsubject: The stalls\nemail_from: /);
  const p = '---\ntype: project\n---\n# Hall fete\n\n## Next steps\n\n- [ ] Book the band\n';
  const homes = { day: 'Inbox.md', dayIs: 'inbox', ideas: '', questions: '', shopping: '' };
  const [g] = groupHead([{ line: 0, text: '', sure: true, kind: 'task', words: 'Send Mia the plan', owner: 'Tom Bell', due: '2027-01-08', project: { path: 'P.md', name: 'Hall fete' }, from: { title: 'The stalls', quote: 'Could you send me the plan by Friday?' } }], homes);
  const out = withLines(p, g, homes, { date: at, iso: '2027-01-04', time: '9:00' });
  assert.match(out, /- \[ \] Send Mia the plan — Tom Bell.*\n {2}“Could you send me the plan by Friday\?” in \[\[The stalls\]\]/);
});

// ---- The last time ----------------------------------------------------------------------------------------------------
const { lastTime, askedOf } = await load('src/shared/noticed/find/last-time.ts');
const steps = (t) => t && t.steps.map((s) => `${s.words}${s.worked ? ' *' : ''}`);
const DAYS = (n, text) => ({ [`Journal/${iso(n)}.md`]: `# ${iso(n)}\n\n${text}\n` });
const PUMP = {
  ...DAYS(-400, '- The bore pump stopped. Flushed the line and it ran again.'),
  ...DAYS(-90, 'Swept the hall and put the chairs out.\n\n- The bore pump failed again before lunch\n  - Reset the breaker, no good\n  - Rang Tom Bell, who thinks it is the float\n- Bought bread and milk'),
  ...DAYS(-88, 'Tom came by. He swapped the float switch on the bore pump. It has been running again since noon.\n\n- Paid the baker'),
  ...DAYS(-60, 'Painted the pump house door.'),
  ...DAYS(-20, 'The bore pump is loud but fine.'),
  'Projects/Garden beds/Garden beds.md': '---\ntype: project\nstatus: active\n---\n# Garden beds\n\n- [ ] Order a spare float for the bore pump\n- [ ] Order the mulch\n',
};
const lib0 = async (notes, more) => { const lib = await library(notes, more); return { lib, ask: async (what, about) => lib.call('noticed:ask', what, about) }; };

test('what was done the last time is told in order, to what put it right, and nothing else of those days', async () => {
  const { lib, ask } = await lib0(PUMP);
  const t = await ask('last', 'What did we do last time the bore pump failed?');
  assert.deepEqual(steps(t), ['The bore pump failed again before lunch', 'Reset the breaker, no good', 'Rang Tom Bell, who thinks it is the float', 'He swapped the float switch on the bore pump.', 'It has been running again since noon. *']);
  assert.equal(t.day, iso(-90));
  assert.deepEqual(t.earlier.map((e) => e.day), [iso(-400)]);
  // It failed again this morning: the time before is what is wanted.
  lib.put(`Journal/${iso(0)}.md`, `# ${iso(0)}\n\nThe bore pump stopped again.\n`, iso(0));
  assert.equal((await ask('last', 'what did we do when the bore pump stopped')).day, iso(-90));
  lib.close();
});

test('asked of what the notes don’t say, or not asked at all, there is no answer', async () => {
  const { lib, ask } = await lib0({ ...PUMP, ...DAYS(-5, '- The gate jammed') });
  for (const q of ['what did we do last time the oven failed', 'what did we do last time the gate jammed', 'bore pump', 'last time', 'what did we do', 'the last time I saw Tom', 'how did we go', 'what is the bore pump']) assert.equal(await ask('last', q), null, q);
  lib.close();
});

test('a job of steps done before comes back as those steps', async () => {
  const { lib, ask } = await lib0({
    [`Meetings/${iso(-200)} Street lunch.md`]: `---\ntype: meeting\ndate: ${iso(-200)}\n---\n# Street lunch\n\nCorella Lane is closed for lunch.\n`,
    'Projects/Lunch last year/Lunch last year.md': `---\ntype: project\nstatus: done\n---\n# Lunch last year\n\n- [x] Fill in the road closure form ✅ ${iso(-230)}\n- [x] Pay the road closure fee at the council ✅ ${iso(-222)}\n- [x] Hang the bunting ✅ ${iso(-201)}\n`,
  });
  assert.deepEqual(steps(await ask('last', 'how did we get the road closure last time?')), ['Fill in the road closure form', 'Pay the road closure fee at the council']);
  lib.close();
});

test('the ways people ask it', () => {
  for (const [q, about] of [['What did we do last time the pump failed?', 'the pump failed'], ['how did we fix the pump', 'fix the pump'], ['what worked when the oven tripped', 'the oven tripped'], ['last time the boiler leaked', 'the boiler leaked'], ['what happened last time the boiler leaked', 'the boiler leaked'], ['how did I unblock the sink before', 'unblock the sink']]) assert.equal(askedOf(q), about, q);
  for (const q of ['how do I fix the pump', 'pump', 'what did Tom say about the pump', 'when is the last day']) assert.equal(askedOf(q), '', q);
});

// ---- One thing, two names -----------------------------------------------------------------------------------------------
const { samePairs, alsoAs } = await load('src/shared/noticed/find/same.ts');
// The first name is looked for; the second must be offered. Each pair stands in notes of its own, in one of the ways people
// say it.
const PAIRS = [
  ['wobbly bench', 'defective workstation 4', ['Checked the defective workstation 4 (the wobbly bench) today.', 'Defective workstation 4 needs two bolts.', 'The wobbly bench tipped over.']],
  ['noisy urn', 'kettle station', ['The noisy urn, also called the kettle station, is on again.', 'Moved the kettle station to the hall.']],
  ['back shed', 'tool library', ['What we call the back shed is really the tool library.', 'The tool library opens on Saturday.']],
  ['blue door', 'north entrance', ['The blue door is the same as the north entrance.', 'The north entrance needs a new lock.']],
  ['big barrow', 'garden cart 2', ['Big barrow = garden cart 2', 'Garden cart 2 has a flat tyre.']],
  ['old piano', 'upright', ['The old piano and the upright are the same.', 'Tuned the upright.']],
  ['ferry shed', 'waiting room', ['Renamed the ferry shed to the waiting room.', 'The waiting room wants a heater.']],
  ['long hose', 'fire reel', ['The long hose (also known as the fire reel) leaks.', 'Tested the fire reel.']],
  ['tea room', 'lower kitchen', ['Everybody calls the lower kitchen the tea room.', 'Painted the lower kitchen.']],
  ['squeaky trolley', 'stock cart', ['The squeaky trolley, which we call the stock cart, went to the hall.', 'Oiled the stock cart.']],
  ['leaning fence', 'east boundary', ['The leaning fence (aka the east boundary) is down again.', 'Quote for the east boundary: $900.']],
  ['ice box', 'bar fridge', ['Ice box (our bar fridge) is warm.', 'The bar fridge was serviced.']],
  ['green dinghy', 'spare tender', ['The green dinghy is now called the spare tender.', 'The spare tender needs oars.']],
  ['rattling fan', 'kitchen extractor', ['The rattling fan (EX-07) again.', 'Kitchen extractor (EX-07) was cleaned in May.']],
  ['stubborn mower', 'ride-on', ['The stubborn mower, serial 88213, would not go.', 'Ride-on, serial 88213: new belt fitted.']],
  ['dripping tap', 'garden valve', ['The dripping tap by the back steps.', 'Replaced the washer on the garden valve by the back steps.']],
  ['shaky ladder', 'loft steps', ['Do not use the shaky ladder behind the stage.', 'The loft steps behind the stage want new feet.']],
  ['flickering lamp', 'stair light', ['The flickering lamp near the side gate.', 'Ordered a globe for the stair light next to the side gate.']],
  ['paint store', 'room 12', ['Paint store', 'Room 12 is locked.', 'aliases']],
  ['grumpy printer', 'front copier', ['The grumpy printer ate a page.', 'The front copier is due for a service.']],
];
/** Things that are alike, and are two. */
const TWO = [
  ['tall ladder', 'short ladder', ['The tall ladder is in the shed.', 'The short ladder is in the hall.']],
  ['red van', 'white ute', ['The red van by the pump house.', 'The white ute by the boat ramp.']],
  ['bench 1', 'bench 2', ['Bench 1 by the front window.', 'Bench 2 by the front window.']],
  ['upper gate', 'lower gate', ['The upper gate is not the same as the lower gate.', 'The lower gate sticks.']],
  ['marquee', 'big tent', ['Order the marquee (by Friday).', 'The big tent is dry.']],
  ['paint', 'dark blue', ['Buy the paint (dark blue).', 'The door is dark blue.']],
];
test('twenty pairs of names: at least sixteen are found, and no more than one wrong', async () => {
  const notes = { 'People/Tom Bell.md': '---\ntype: person\n---\n# Tom Bell\n' };
  for (const [i, [a, , lines]] of [...PAIRS, ...TWO].entries()) {
    if (lines[2] === 'aliases') notes['Places/Room 12.md'] = '---\naliases:\n  - Paint store\n---\n# Room 12\n\nRoom 12 is locked.\n';
    else lines.forEach((l, k) => { notes[`Notes/${i}-${k}.md`] = `# Note ${i} ${k}\n\n${l}\n`; });
    assert.ok(a);
  }
  const lib = await library(notes);
  const all = async (q) => lib.call('noticed:ask', 'answer', q).then((r) => (r?.is === 'same' ? r.of : null));
  const found = [];
  const missed = [];
  for (const [a, b] of PAIRS) { const got = await all(a); (got && got.b.toLowerCase() === b.toLowerCase() ? found : missed).push(got ? `${a} > ${got.b}` : a); }
  const wrong = [];
  for (const [a, b] of TWO) for (const q of [a, b]) { const got = await all(q); if (got) wrong.push(`${q} > ${got.b} (${got.why})`); }
  for (const m of missed) if (m.includes(' > ')) wrong.push(m);
  if (process.env.SHOW) console.log({ found: found.length, missed, wrong });
  assert.ok(found.length >= 16, `found ${found.length}, missed ${missed.join(', ')}`);
  assert.ok(wrong.length <= 1, `wrong: ${wrong.join(', ')}`);
  // The other way round as well, and only where a line says it is it told as so.
  assert.equal((await all('defective workstation 4')).b, 'wobbly bench');
  assert.equal((await all('wobbly bench')).sure, true);
  const asked = await all('rattling fan');
  assert.deepEqual([asked.sure, asked.why], [false, 'both have EX-07 on them']);
  // "Not the same" is for good; "the same" stops the asking.
  await lib.call('noticed:not', asked.key);
  assert.equal(await all('rattling fan'), null);
  await lib.call('noticed:not', `yes\n${(await all('dripping tap')).key}`);
  assert.equal((await all('dripping tap')).sure, true);
  lib.close();
});

// ---- Short forms --------------------------------------------------------------------------------------------------------
test('short forms, codes and terms are known by what the notes say of them, and by nothing else', async () => {
  const lib = await library({
    'Notes/Safety.md': '# Safety\n\nEach crew signs the SWMS (safe work method statement) first. Then a job hazard analysis (JHA) if it rains.\n\nNB: the ladder. TODO: ring Tom. MT: can you bring the urn?\n\nSee the plan (HB) on Monday (AM).\n',
    'Notes/Names.md': '# Names\n\n## Short forms\n\n- HB: Harbour building\n- Dock plate: the steel ramp by the loading bay\n\n## Later\n\n- Mia: rang\n',
    'Notes/Codes.md': '# Codes\n\n| Code | Meaning |\n| --- | --- |\n| CL7 | Corella Lane, lot 7 |\n',
    'Places/Old boat shed.md': '---\naliases: [OBS]\n---\n# Old boat shed\n',
    'People/Mia Tran.md': '---\ntype: person\naliases: [MT]\n---\n# Mia Tran\n',
  });
  const s = await lib.call('noticed:ask', 'short', '');
  assert.deepEqual(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.map((m) => m.means).join(' | ')]).sort()), {
    CL7: 'Corella Lane, lot 7', HB: 'Harbour building', JHA: 'job hazard analysis', OBS: 'Old boat shed', SWMS: 'safe work method statement', 'dock plate': 'the steel ramp by the loading bay',
  });
  assert.equal(s.HB[0].from.title, 'Names');
  lib.close();
});

// ---- Subjects with no page ----------------------------------------------------------------------------------------------
const { gapsIn, pageOf, weeksGap } = await load('src/shared/noticed/find/gaps.ts');
const SPOKEN = [
  ['The Corella Lane stalls want a plan', 'Rang about the tide gauge, no answer'], ['Walked to Corella Lane with Mia', 'The tide gauge is by the steps'], ['Corella Lane is closed on Sundays', 'New battery for the tide gauge'],
  ['Asked the council for Corella Lane signs', 'Tide gauge reads high after rain'], ['- [ ] Sweep Corella Lane before the fete', 'Two readings off the tide gauge'], ['Ring Tom about the Corella Lane lights', 'Moved the tide gauge up the wall'],
];
const spoken = (more = {}) => ({ ...Object.fromEntries(SPOKEN.map(([a, b], i) => [`Daily/${iso(-5 * i - 1)}.md`, [`# ${iso(-5 * i - 1)}\n\n${a}\n\n${b}\n\nChecked the big ladder order today\n`, iso(-5 * i - 1)]])), 'People/Mia Tran.md': '---\ntype: person\n---\n# Mia Tran\n', ...more });
test('a subject written of in six notes over three weeks with no page is found, with its page out of their own lines', async () => {
  let lib = await library(spoken());
  const gaps = await lib.call('noticed:ask', 'gaps', '');
  assert.deepEqual(gaps.map((g) => [g.name, g.notes]), [['Corella Lane', 6], ['Tide gauge', 6]]);
  const page = pageOf(gaps[0], gaps[0].lines, iso(0));
  assert.match(page, /^# Corella Lane\n\n## What it is\n\n- Corella Lane is closed on Sundays \(\[\[[\d-]+\]\], \d+ \p{L}+(?: \d{4})?\)\n\n## Day by day\n\n- /u);
  assert.match(page, /## Still to do, where it stands\n\n- Sweep Corella Lane before the fete \(\[\[[\d-]+\]\]\)\n$/);
  assert.ok(!/\[ \]/.test(page), 'a step stays one step, where it stands');
  // One at most, low, and none in the week its one was said no to.
  const [n, ...rest] = await lib.found('no-page');
  assert.equal(rest.length, 0);
  assert.equal(n.rank, 0.2);
  await lib.call('noticed:not', n.key);
  assert.deepEqual(await lib.found('no-page'), []);
  lib.close();
  // A page, another name on a page, or five notes: nothing.
  lib = await library(spoken({ 'Places/Corella Lane.md': '# Corella Lane\n', 'Notes/Gauge.md': '---\naliases: [tide gauge]\n---\n# Gauge\n' }));
  assert.deepEqual(await lib.call('noticed:ask', 'gaps', ''), []);
  lib.close();
  lib = await library(Object.fromEntries(Object.entries(spoken()).slice(1)));
  assert.deepEqual(await lib.call('noticed:ask', 'gaps', ''), []);
  lib.close();
});

// ── The picture that files itself ──
const P = await load('src/shared/photo/what.ts');
const lines = (s) => s.trim().split('\n');
const DOCKET = lines(`
TAX INVOICE
CORELLA HARDWARE
ABN 11 222 333 444
12 Ferry Road
02/01/2027 10:14
2 x Hinge 75mm 18.40
Marine ply 12mm 58.15
SUBTOTAL 76.55
TOTAL (inc GST) $84.20
EFTPOS 84.20
Thank you for shopping with us`);

test('a receipt is told by what a receipt prints, and a quote or a bill to be paid is never one', () => {
  const r = P.whatPicture(DOCKET, at);
  assert.deepEqual([r.is, r.who, r.total, r.day], ['receipt', 'Corella Hardware', 84.2, '2027-01-02']);
  assert.equal(P.whatPicture(DOCKET.filter((l) => !/2027/.test(l)), at).day, null, 'no day printed, none made up');
  for (const s of ['QUOTE 118\nCorella Hardware\nMarquee hire 450.00\nGST 45.00\nTotal 495.00', 'Tax invoice\nLamp & Tide\nSub total 90.00\nTotal 99.00\nAmount due by 14 January', 'Menu\nFlat white 4.50\nToast 6.00\nEggs 14.00', 'Our total for the day was 84.20 metres']) assert.notEqual(P.whatPicture(lines(s), at).is, 'receipt', s);
});

test('a label gives the names it prints with their values, and words in a sentence are not a label', () => {
  const r = P.whatPicture(lines('TIDEWAY PUMPS\nMODEL: TP-220   SERIAL NO. 44871\nVoltage 240V\nMax Pressure\n600 kPa\nMade in Newcastle'), at);
  assert.equal(r.is, 'label');
  assert.deepEqual(r.facts.map((f) => [f.name, f.value]), [['Model', 'TP-220'], ['Serial number', '44871'], ['Voltage', '240V'], ['Pressure', '600 kPa']]);
  for (const s of ['The new model railway opens in 2027\nWe lost power at 7\nThe serial begins on Monday', 'Please mind the capacity of the hall, 120 people\nThe weight of the door is 40 kg']) assert.notEqual(P.whatPicture(lines(s), at).is, 'label', s);
});

test('a board of things to do is told from a page of print, and comes without the stray marks of the reading', () => {
  const board = lines('BEFORE OPENING\n• Ring the hall about the key\no Paint the side gate\n[ ] Order bunting by Friday\n- Tom: fix the urn');
  assert.equal(P.whatPicture(board, at).is, 'list');
  assert.deepEqual(P.boardLines(board), ['BEFORE OPENING', 'Ring the hall about the key', 'Paint the side gate', 'Order bunting by Friday', 'Tom: fix the urn']);
  for (const s of ['Corella Bay\nPopulation 1,204', 'It was a grey morning when the ferry came in and nobody was waiting on the wharf for it that day\nThe second boat was later still and carried only the mail and a crate of hens for the farm', 'File  Edit  View\nUntitled']) assert.equal(P.whatPicture(lines(s), at).is, null, s);
});

test('what a label says goes under its own picture, or at the end with it, and what an AI saw is held to a shape', () => {
  const f = [{ name: 'Model', value: 'TP-220' }];
  assert.equal(P.withFacts('# Pump\n\n![[Pictures/plate.png]]\nIt hums.\n', 'Pictures/plate.png', f), '# Pump\n\n![[Pictures/plate.png]]\n\n- Model: TP-220\n\nIt hums.\n');
  assert.equal(P.withFacts('# Pump\n', 'Pictures/plate.png', f), '# Pump\n\n![[Pictures/plate.png]]\n\n- Model: TP-220\n');
  assert.deepEqual((({ is, who, total, day }) => [is, who, total, day])(P.readLook('kind: receipt\nwho: Corella Hardware\ntotal: $84.20\nday: 2027-01-02', at)), ['receipt', 'Corella Hardware', 84.2, '2027-01-02']);
  assert.equal(P.readLook('kind: receipt\nwho: Corella Hardware\nday: 2031-01-02', at), null);
  assert.equal(P.readLook('I can see a lovely receipt.', at), null);
});

// ── Forms that fill themselves ──
const F = await load('src/shared/form-fill/fields.ts');
const { HIRE } = await import('./form-pdf.mjs');
/** The made-up form as PDF.js would hand it over. */
const widgets = HIRE.boxes.map((b, i) => ({ id: `${i}R`, fieldName: b.name, fieldType: { tick: 'Btn', sign: 'Sig', choice: 'Ch' }[b.type] ?? 'Tx', fieldValue: '', rect: [b.x, b.y, b.x + (b.w ?? 200), b.y + (b.h ?? 18)], ...(b.long && { multiLine: true }), ...(b.most && { maxLen: b.most }), ...(b.opts && { options: b.opts.map((o) => ({ exportValue: o, displayValue: o })) }) }));
const runs = HIRE.words.map(([str, x, y, h = 10]) => ({ str, x, y, w: str.length * h * 0.44, h }));

test('each box of a form is known by the words beside it, and what only the person can give is left alone', () => {
  const boxes = F.boxesOf(1, widgets, runs);
  const at = (key) => boxes.find((b) => b.key === key);
  assert.deepEqual(['txtFullName', 'mob', 'pc', 'policy', 'ename'].map((k) => [at(k).label, at(k).under]), [['Full name', 'Who is hiring'], ['Mobile number', 'Who is hiring'], ['Postcode', 'Who is hiring'], ['Public liability policy number', 'The booking'], ['Name', 'Emergency contact']]);
  assert.deepEqual(Object.fromEntries(boxes.filter((b) => b.left).map((b) => [b.key, b.left])), { cardname: 'secret', cardno: 'secret', agree: 'tick', sig: 'sign', sigdate: 'sign' });
  assert.equal(F.leftWords(boxes, String, (l) => l.join(', ')), 'the signature, a box to tick, anything of a card, a bank or a password');
  assert.deepEqual(F.asksOnPage(['Name of event: ____________   Date: ______', 'Please print clearly.', 'Number of chairs:', 'It was a long day: we went home.']), ['Name of event', 'Date', 'Number of chairs']);
});

test('a form is answered from your own page and from what a note gives by the same name, each with where it is written', async () => {
  const { lib, ask } = await lib0({
    'People/Sam Rivers.md': '---\ntype: person\nemail: sam@rivers.example\norganisation: Corella Bay Gardeners\n---\n# Sam Rivers\n\n- Mobile: 0400 111 222\n- Address: 12 Ferry Road, Corella Bay NSW 2480\n',
    'People/Mia Tran.md': '---\ntype: person\nemail: mia@tran.example\n---\n# Mia Tran\n\n- Mobile: 0400 999 888\n',
    'Notes/Insurance.md': '# Insurance\n\nPublic liability policy number: HX-2231\n\nCard number: 4111 1111 1111 1111\n',
    'Notes/Gardeners.md': '# Gardeners\n\n| ABN | 11 222 333 444 |\n| --- | --- |\n',
    'Notes/Fete.md': '# Fete\n\nExpected numbers: 120\n',
    'Notes/Old fete.md': '# Old fete\n\nExpected numbers: 80\nAnything we should know: ?\n',
  }, { me: 'Sam Rivers' });
  const asked = F.boxesOf(1, widgets, runs).filter((b) => !b.left);
  const got = await ask('form', JSON.stringify({ asked, about: 'Corella Hall hire form' }));
  const v = Object.fromEntries(Object.entries(got).map(([k, a]) => [k, a.value]));
  assert.deepEqual(v, { txtFullName: 'Sam Rivers', email: 'sam@rivers.example', mob: '0400111222', addr: '12 Ferry Road', sub: 'Corella Bay', state: 'NSW', pc: '2480', org: 'Corella Bay Gardeners', abn: '11 222 333 444', num: '', policy: 'HX-2231' });
  assert.deepEqual([got.policy.from.path, got.policy.from.line], ['Notes/Insurance.md', 2]);
  // Two notes say different things: neither is chosen for them. The other person's boxes are never filled with yours.
  assert.deepEqual(got.num.or.map((o) => o.value), ['120', '80']);
  assert.equal(got.ename, undefined);
  assert.equal(JSON.stringify(got).includes('4111'), false);
  lib.close();
});

// ── Talk while you walk ──
const [Said, Points, Order, Page] = await Promise.all(['said', 'points', 'ask', 'page'].map((f) => load(`src/shared/spoken/${f}.ts`)));
const TALK = `Okay, um, so I'm just walking down to the boat ramp and I want to get the fete straight in my head. First thing is the marquee. The marquee people want to know by Friday whether we're having the big one. I need to ring Neil Carter about the marquee by Friday. The big one is forty dollars more but it covers the the urns as well. Um, next thing, the band. The band can only play until four. I haven't decided whether we have them at two or at three. We need we need to give them somewhere to park the van. What else. Oh, the road. The council said the road closes at eight, so everybody has to be set up by half past seven. I should email the council about the signs. And, uh, the marquee has to go up the night before, I forgot that. Another thing is the raffle, you know, nobody has put their hand up for the raffle. Should we even have a raffle? Mia might do it if we ask her nicely. Back to the band, they need a power lead as well, about 20 metres. I need to ring Neil Carter about the marquee by Friday. I think that's it. Yeah. That's everything.`;
const known = { projects: [], people: [], areas: [], today: new Date(2026, 11, 29, 12) };
const laid = (text, audio) => Points.layOut(Said.spokenIn(text, audio), known);
const shape = (l) => l.subjects.map((s) => [s.name, s.points.map((p) => `${{ point: '-', task: '*', open: '?', left: 'x' }[p.is]} ${p.is === 'task' ? p.item.words : p.words}`)]);

test('thinking aloud is laid out by its own turns, in the words it was said in, with what is to do and what was left open', () => {
  assert.equal(Said.isSpoken(`# Walk\n\n${TALK}`), true);
  assert.deepEqual(shape(laid(TALK)).slice(1), [
    ['The marquee', ["- The marquee people want to know by Friday whether we're having the big one", '* Ring Neil Carter about the marquee', '- The big one is forty dollars more but it covers the urns as well', '- The marquee has to go up the night before, I forgot that']],
    ['The band', ['- The band can only play until four', "? I haven't decided whether we have them at two or at three", '* Give them somewhere to park the van', 'x What else', '- The band, they need a power lead as well, about 20 metres', 'x I need to ring Neil Carter about the marquee by Friday', "x I think that's it", 'x Yeah', "x That's everything"]],
    ['The road', ['- The council said the road closes at eight, so everybody has to be set up by half past seven', '* Email the council about the signs']],
    ['The raffle', ['- The raffle, nobody has put their hand up for the raffle', '? Should we even have a raffle?', '- Mia might do it if we ask her nicely']],
  ]);
  const page = Page.pageOf(laid(TALK), { title: 'Walk' });
  assert.match(page, /## The marquee\n\n- The marquee people[^\n]*\n- \[ \] Ring Neil Carter about the marquee 📅 2027-01-01\n/);
  assert.match(page, /## What I left open\n\n- I haven't decided[^\n]*\n- Should we even have a raffle\?\n$/);
  // Not a word in it that wasn't said, but for the two lines that say what it is.
  const said = new Set(TALK.toLowerCase().match(/[\p{L}\p{N}']+/gu));
  const own = page.replace(/^Said in.*$/m, '').replace('## What I left open', '').replace(/📅 \S+/gu, '');
  assert.deepEqual((own.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => !said.has(w)), []);
});

test('ums and stumbles go, and nothing that means something does', () => {
  for (const [a, b] of [
    ['Um, the bolts are 10 mm, uh, long.', 'the bolts are 10 mm, long.'], ['We went to Wagga Wagga on the the train', 'We went to Wagga Wagga on the train'],
    ['Ring 0400 111 111 about the ER gate', 'Ring 0400 111 111 about the ER gate'], ['It was very very wet, you know.', 'It was very very wet.'], ['I I think we need to we need to go', 'I think we need to go'], ['She said that that was hers', 'She said that that was hers'],
  ]) assert.equal(Said.withoutUms(a), b);
  // A day, a number or a "not" of its own is another thing said, not the same thing twice.
  const twice = laid('The gate opens at 8 on Monday. The gate opens at 9 on Monday. The gate opens at 8 on Tuesday. The gate never opens at 8 on Monday. The gate opens at 8 on Monday.');
  assert.deepEqual(Points.pointsIn(twice).map((p) => p.is), ['point', 'point', 'point', 'point', 'left']);
  // Answered straight away is not left open; somebody else's job is not theirs.
  assert.deepEqual(Points.pointsIn(laid('What colour should the gate be? I reckon green. Tom needs to order the paint. I needed to ring him last week. Paint is dear at the moment. Next week we open the hall.')).map((p) => p.is), ['point', 'point', 'point', 'point', 'point', 'point']);
});

test('a voice note keeps the moment each thing was said, with no stops in it at all', () => {
  const at = 'Attachments/Voice note 8 Dec 2026 7.10am.weba';
  const text = [['00:04', 'so the pump at the yard went again last night and um it\'s the third time since winter'], ['00:15', 'i reckon it\'s the float switch because it only happens when it rains'], ['00:24', 'i need to order a new float switch and get tom to fit it on thursday'], ['00:55', 'the other thing is the shed roof there\'s water coming in over the bench'], ['01:06', 'not sure whether to patch it or do the whole sheet'], ['01:52', 'remember to ask grace what size she is'], ['02:05', 'oh and the pump needs a tag on it so nobody turns it off'], ['02:20', 'anyway that\'s it']].map(([t, w]) => `[[${at}#${t}|${t}]] ${w}`).join('\n');
  const l = laid(text, at);
  assert.deepEqual(l.subjects.map((s) => [s.name, s.points.filter((p) => p.is !== 'left').map((p) => p.at)]), [['The pump', [4, 15, 24, 125]], ['The shed roof', [55, 66, 112]]]);
  assert.match(Page.pageOf(l, { title: 'Yard', audio: at }), /- \[ \] Order a new float switch and get tom to fit it \[\[Attachments\/Voice note 8 Dec 2026 7\.10am\.weba#00:24\|00:24\]\] 📅 2026-12-31/);
});

test('an AI only chooses and orders: what it loses is put back, what it makes up is dropped', () => {
  const had = laid(TALK);
  const all = Points.pointsIn(had);
  const n = (re) => all.find((p) => re.test(p.words) && p.is !== 'left').n;
  const marquee = [n(/marquee people/), n(/ring Neil/), n(/forty dollars/), n(/night before/)], band = [n(/until four/), n(/two or at three/), n(/park the van/), n(/power lead/)];
  const rest = all.map((p) => p.n).filter((x) => ![...marquee, ...band].includes(x));
  const lost = n(/road closes/);
  const got = Order.readOrder(`about the marquee: ${marquee.join(', ')}\nabout music and entertainment: ${band.join(', ')}\nabout the raffle: ${rest.filter((x) => x !== lost).join(', ')}, 99\ntodo: ${n(/road closes/)}, ${n(/until four/)}\nopen: ${n(/even have a raffle/)}, ${n(/forty dollars/)}\nout: ${n(/night before/)}`, had, known);
  assert.deepEqual(got.subjects.map((s) => s.name), ['The marquee', 'The band', 'The raffle']);
  const after = Points.pointsIn(got);
  assert.deepEqual(after.map((p) => p.n).toSorted((a, b) => a - b), all.map((p) => p.n).toSorted((a, b) => a - b));
  const is = (re) => after.find((p) => re.test(p.words)).is;
  assert.deepEqual([is(/night before/), is(/forty dollars/), is(/even have a raffle/), is(/until four/)], ['point', 'point', 'open', 'point']);
  // One line for all of it, and the same numbers again on lines of their own: each goes where less is said besides.
  const twice = Order.readOrder(`about the fete: ${all.map((p) => p.n).join(', ')}\nabout the band: ${band.join(', ')}`, had, known);
  assert.deepEqual(twice.subjects.map((s) => [s.name, s.points.length]), [['The fete', all.length - 4], ['The band', 4]]);
  assert.equal(Order.readOrder('I would be glad to help with that.', had, known), null);
});

test('a note that was written and not said is left alone', () => {
  assert.equal(Said.isSpoken(`# Plan\n\n${'- Ring the hall about the key\n- Paint the side gate\n'.repeat(20)}`), false);
  assert.equal(Said.isSpoken(`# Report\n\n${'The hall was painted in spring, and the side gate was hung again in May. Next we look at the roof. '.repeat(12)}`), false);
  assert.equal(Said.isSpoken(`Sam: um, so the gate\nMia: yeah, you know, the next thing is the roof\n`.repeat(20)), false);
});

test('a talk heard with no stops at all is still taken a thing at a time', () => {
  const run = "right so i want to think about the garden before spring um the beds along the fence are too dry and i reckon the pipe is blocked somewhere near the tap and then the path is all mud when it rains anyway the other thing is the compost it's full and it stinks i should ring the tip about taking the old one hang on what was i saying oh yeah the pipe so i need to get a snake from the hire shop before the 14th of january and then there's the gate it squeaks but it can wait oh don't forget to ask tom if we can borrow the trailer for the path";
  assert.deepEqual(shape(laid(run)), [
    ['', ['- I want to think about the garden before spring', '- The beds along the fence are too dry', '- I reckon the pipe is blocked somewhere near the tap']],
    ['The path', ['- The path is all mud when it rains']],
    ['The compost', ["- It's full and it stinks", '* Ring the tip about taking the old one', 'x Hang on what was I saying']],
    ['The pipe', ['* Get a snake from the hire shop']],
    ['The gate', ['- The gate it squeaks but it can wait', '* Ask tom if we can borrow the trailer for the path']],
  ]);
});
