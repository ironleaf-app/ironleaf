// node --test tests/people-beat-72.test.mjs — how often you meet someone, what is open both ways, and everything that
// happened with them on one line (src/shared/contact-beat.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { asOfNow, contactDays, everything, isPart, owedTo, owing, rhythmOf, rhythmSays, usualGap, weeklyBeat, weeksKnown } = await load('src/shared/contact-beat.ts');
const today = '2026-12-10'; // a Thursday
const met = (...days) => ({ meetings: days.map((date, i) => ({ id: `m${i}`, title: 'Talk', path: `m${i}.md`, date })) });

test('the days you met: each once, in order, none still to come', () => {
  assert.deepEqual(contactDays({ ...met('2026-12-15', '2026-12-07', '2026-12-07', '2026-11-23'), lastContact: { date: '2026-12-09', what: 'In touch' } }, today), ['2026-11-23', '2026-12-07', '2026-12-09']);
  assert.deepEqual(contactDays({ meetings: [{ id: 'x', title: 'No day' }] }, today), []);
});

test('a meeting later today is the next one, not the last', () => {
  const at = { 'late.md': 600, 'early.md': 480 };
  const card = { meetings: [{ id: 'z', title: 'Tasting', path: 'z.md', date: '2026-12-15' }, { id: 'l', title: 'Shop', path: 'late.md', date: today }, { id: 'e', title: 'Roast', path: 'early.md', date: today }, { id: 'o', title: 'Old', path: 'o.md', date: '2026-12-01' }], nextMeeting: { id: 'e', title: 'Roast', date: today }, lastContact: { date: today, what: 'Shop', id: 'l' } };
  const now = asOfNow(card, today, 581, (m) => at[m.path]);
  assert.equal(now.nextMeeting.id, 'l');
  assert.equal(now.lastContact.id, 'e');
  assert.deepEqual(now.meetings.map((m) => m.id), ['e', 'o']);
  // With no time on them both are still to come.
  assert.equal(asOfNow(card, today, 581, () => undefined).lastContact.date, '2026-12-01');
  // What a page says itself stands, when it is later than any meeting.
  assert.equal(asOfNow({ ...card, lastContact: { date: '2026-12-09', what: 'In touch' } }, today, 0, (m) => at[m.path]).lastContact.what, 'In touch');
});

test('week by week, this week last', () => {
  assert.deepEqual(weeklyBeat(['2026-11-23', '2026-12-07', '2026-12-09'], today, 4), [0, 1, 0, 2]);
  assert.deepEqual(weeklyBeat(['2026-01-05'], today, 4), [0, 0, 0, 0]);
});

test('new notes tell of the weeks they have, half a year at most', () => {
  assert.equal(weeksKnown([[], ['2026-11-30'], ['2026-12-08']], today), 2);
  assert.equal(weeksKnown([[]], today), 1);
  assert.equal(weeksKnown([['2025-01-01']], today), 26);
});

test('the usual gap is the middle one, and two times are no habit', () => {
  assert.equal(usualGap(['2026-11-23', '2026-12-07']), null);
  assert.equal(usualGap(['2026-11-01', '2026-11-08', '2026-11-15', '2026-12-10']), 7);
  assert.equal(usualGap(['2026-11-01', '2026-11-11', '2026-12-01']), 15);
});

test('it is said plainly', () => {
  const says = (...days) => rhythmSays(rhythmOf(met(...days), today));
  assert.equal(says('2026-11-16', '2026-11-25', '2026-12-04'), 'You usually meet every 9 days, and it has been 6.');
  assert.equal(says('2026-11-26', '2026-12-03', '2026-12-10'), 'You usually meet every week, and you met today.');
  assert.equal(says('2026-11-22', '2026-11-29', '2026-12-06'), 'You usually meet every week, and it has been 4 days.');
  assert.equal(says('2026-07-09', '2026-08-06', '2026-09-03', '2026-09-24'), 'You usually meet every 4 weeks, and it has been 11.');
  assert.equal(says('2026-10-01', '2026-10-29', '2026-12-05'), 'You usually meet every 5 weeks, and it has been 5 days.');
  assert.equal(says('2026-12-09'), 'You met yesterday.');
  assert.equal(says('2026-11-30'), 'You last met 10 days ago.');
  assert.equal(says(), '');
  assert.equal(rhythmOf(met('2026-11-16', '2026-11-25', '2026-12-04'), today).expected, '2026-12-13');
});

test('what is late among what is owed', () => {
  assert.deepEqual(owing([{ date: '2026-12-09' }, { date: '2026-12-10' }, {}], today), { late: 1, open: 2 });
});

test('a number at the top counts exactly the people it shows', () => {
  const card = { type: 'person', path: 'People/Mia.md', youOwe: 1, owesYou: 0, nextMeeting: { id: 'm', title: 'Talk', date: '2026-12-16' } };
  assert.equal(isPart(card, 'people', today, false), true);
  assert.equal(isPart({ ...card, path: undefined }, 'people', today, false), false, 'a name only written in a project isn’t one of your people yet');
  assert.equal(isPart(card, 'owe', today, false), true);
  assert.equal(isPart(card, 'owed', today, false), false);
  assert.equal(isPart(card, 'meet', today, false), true);
  assert.equal(isPart({ ...card, nextMeeting: { id: 'm', title: 'Talk', date: '2026-12-17' } }, 'meet', today, false), false);
  assert.equal(isPart(card, 'quiet', today, true), true);
  assert.equal(isPart({ ...card, type: 'org' }, 'orgs', today, false), true);
});

test('everything with them on one line, newest first, what has no day last', () => {
  const card = {
    meetings: [{ id: 'm2', title: 'Kickoff', path: 'm2.md', date: '2026-11-24' }, { id: 'm3', title: 'A chat', path: 'm3.md' }],
    decisions: [{ id: 'd1', title: 'Plain label', path: 'p.md', date: '2026-12-01', item: 'decisions:0', project: 'p.md' }],
    notes: [{ id: 'n1', title: 'Menu ideas', path: 'menu.md' }],
    doneItems: [{ id: 't1', title: 'Send the sheet', path: 'p.md', line: 4, side: 'you owe' }, { id: 't2', title: 'Never dated', path: 'p.md', line: 5, side: 'they owe' }],
  };
  const all = everything(card, (p) => (p === 'menu.md' ? '2026-12-05' : undefined), (p) => (p.id === 't1' ? '2026-12-08' : undefined));
  assert.deepEqual(all.map((h) => [h.iso, h.kind, h.title]), [['2026-12-08', 'promise', 'Send the sheet'], ['2026-12-05', 'note', 'Menu ideas'], ['2026-12-01', 'decision', 'Plain label'], ['2026-11-24', 'meeting', 'Kickoff'], ['', 'meeting', 'A chat'], ['', 'promise', 'Never dated']]);
  assert.equal(all[0].side, 'you owe');
  const spoke = everything({ ...card, path: 'People/Ana.md', lastContact: { date: '2026-12-10', what: 'In touch' } }, () => undefined, () => undefined);
  assert.deepEqual([spoke[0].kind, spoke[0].iso, spoke[0].path], ['touch', '2026-12-10', 'People/Ana.md']);
  assert.equal(everything({ ...card, lastContact: { date: '2026-11-24', what: 'Kickoff', id: 'm2' } }, () => undefined, () => undefined).some((h) => h.kind === 'touch'), false);
  assert.equal(all[2].item, 'decisions:0');
});

test('a task owed to somebody names them, so it is found on their page', () => {
  const mia = { name: 'Mia Tran', first: 'Mia', note: true };
  assert.equal(owedTo('Send Mia the roster', mia), 'Send [[Mia Tran|Mia]] the roster');
  assert.equal(owedTo('Send Mia Tran the roster', mia), 'Send Mia Tran the roster');
  assert.equal(owedTo('Send the roster', mia), 'Send the roster (for [[Mia Tran]])');
  assert.equal(owedTo('Book the Miami room', mia), 'Book the Miami room (for [[Mia Tran]])');
  assert.equal(owedTo('Ring Marcus', { name: 'Marcus Bell', first: 'Marcus', note: false }), 'Ring Marcus Bell');
  assert.equal(owedTo('Pay the invoice', { name: 'Bell (and) Co', first: 'Bell (and) Co', note: false }), 'Pay the invoice (for Bell (and) Co)');
});

test('a step is still whose it was once it is ticked, whatever marks it carries', async () => {
  const { buildRecordModel, personOpenItems } = await load('src/shared/records.ts');
  const content = `---\ntype: project\nstatus: active\n---\n# Roaster service\n\n## People\n\n- **Mia Tran** — Head roaster\n\n## What's next\n\n- [x] Check the bearings — Mia Tran ✅ 2026-12-03\n- [x] Send Mia Tran the invoice ⏫ ✅ 2026-12-01\n- [ ] Book the technician — Mia Tran ⏫ 🆔 tech1\n`;
  const model = buildRecordModel({ notes: [{ path: 'Projects/Roaster service.md', title: 'Roaster service', content, props: { type: 'project', status: 'active' }, links: [], mtime: 0 }], files: [], today, me: 'Kim Doyle', resolve: () => null });
  const mia = personOpenItems(model, 'Mia Tran');
  assert.deepEqual(mia.doneTheirs.map((r) => r.title), ['Check the bearings']);
  assert.deepEqual(mia.doneAbout.map((r) => r.title), ['Send Mia Tran the invoice']);
  assert.deepEqual(mia.theirs.map((r) => r.title), ['Book the technician']);
});

test('an organisation’s email and phone are read back from its note, and name no other organisation', async () => {
  const { buildRecordModel } = await load('src/shared/records.ts');
  const { personCard } = await load('src/shared/people.ts');
  const props = { type: 'organisation', email: 'hello@bellandco.com.au', phone: '0491 570 156', role: 'not theirs' };
  const model = buildRecordModel({ notes: [{ path: 'Organisations/Bell and Co.md', title: 'Bell and Co', content: '# Bell and Co\n', props, links: [], mtime: 0 }], files: [], today, me: 'Kim Doyle', resolve: () => null });
  const [id] = [...model.records.values()].filter((r) => r.type === 'org').map((r) => r.id);
  const card = personCard(model, id, props);
  assert.deepEqual([card.email, card.phone, card.orgName, card.role], ['hello@bellandco.com.au', '0491 570 156', '', undefined]);
});
