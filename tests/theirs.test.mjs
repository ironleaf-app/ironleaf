// node --test tests/theirs.test.mjs — somebody about to be written to: when they are away, the days they work, the time
// where they are and how they like things, each only when a line plainly says it; and a message kept until then.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';
import { iso, library } from './noticed-kit.mjs';

const A = await load('src/shared/theirs/away.ts');
const Z = await load('src/shared/theirs/zones.ts');
const L = await load('src/shared/theirs/likes.ts');
const R = await load('src/shared/theirs/reader.ts');
const M = await load('src/shared/theirs/message.ts');
const { registerTheirs } = await load('src/main/parts/theirs.ts');
const { VaultIndex } = await load('src/main/indexer.ts');
const dir = mkdtempSync(path.join(tmpdir(), 'nv-theirs-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const known = ['Mia Tran', 'Tom Reid', 'Dana Reyes', 'Will Hart'];
const away = (line, o = {}) => A.awayIn(line, { known, me: 'Sam Field', day: '2026-12-29', ...o }).map((x) => `${x.who} ${x.away.from} ${x.away.to}${x.away.back ? ` back ${x.away.back}` : ''}`).join('; ');

test('away: a plain line about somebody, with a plain day', () => {
  for (const [line, says] of [
    ['Tom is on leave until 12 January', 'Tom Reid 2026-12-29 2027-01-11 back 2027-01-12'],
    ['Tom is away 4 to 9 Jan, ask Dana', 'Tom Reid 2027-01-04 2027-01-09'],
    ['- Mia on holidays from 28 Dec to 9 Jan', 'Mia Tran 2026-12-28 2027-01-09'],
    ['Tom: annual leave 4 Jan - 15 Jan', 'Tom Reid 2027-01-04 2027-01-15'],
    ['Dana will be back in the office on 11 January', 'Dana Reyes 2026-12-29 2027-01-10 back 2027-01-11'],
    ['Mia not in until Thursday', 'Mia Tran 2026-12-29 2026-12-30 back 2026-12-31'],
    ['Mia said Tom is overseas until the 12th', 'Tom Reid 2026-12-29 2027-01-11 back 2027-01-12'],
  ]) assert.equal(away(line), says, line);
  assert.equal(away('On leave until 12 January', { page: 'Tom Reid' }), 'Tom Reid 2026-12-29 2027-01-11 back 2027-01-12');
  assert.equal(away("Hi Sam, I'm on leave until 12 January.", { by: 'Mia Tran' }), 'Mia Tran 2026-12-29 2027-01-11 back 2027-01-12');
});
test('not away: maybe, over, somebody else, you, or something sent back', () => {
  for (const line of ['If Tom is away 4 to 9 Jan we start later', 'Tom might be away 4 to 9 Jan', 'Tom was away until 12 January', 'Tom called back on Monday', 'Tom sent the drawings back on Monday', 'The oven is off until Monday', 'We are away 4 to 9 Jan', 'Send it back by Monday, Tom', 'Take away for Mia on 4 Jan', 'Tom is off from Monday']) assert.equal(away(line), '', line);
  assert.equal(away('I am away 4 to 9 Jan', { page: 'Tom Reid' }), '', '“I” on their page is you');
  assert.equal(away('Are you away 4 to 9 Jan?', { by: 'Mia Tran' }), '');
});
test('the days they work, and a calendar’s own words for a day off', () => {
  const week = (line, o = {}) => A.worksIn(line, { known, me: 'Sam Field', day: '2026-12-29', ...o });
  assert.deepEqual(week('Tom works Tuesdays to Thursdays'), { who: 'Tom Reid', days: [2, 3, 4] });
  assert.deepEqual(week("Dana doesn't work Fridays"), { who: 'Dana Reyes', days: [1, 2, 3, 4] });
  assert.deepEqual(week('Part-time: Mon–Wed', { page: 'Mia Tran' }), { who: 'Mia Tran', days: [1, 2, 3] });
  assert.equal(week('Tom is in on Tuesday'), null, 'one day is not a week');
  assert.equal(week('Tom works on the flue Tuesday to Thursday'), null);
  assert.equal(R.daysSaid([2, 3, 4]), 'Tuesdays to Thursdays');
  assert.equal(R.daysSaid([1, 5]), 'Mondays and Fridays');
  const event = (t) => A.awayEvent(t, { known, me: 'Sam Field' });
  assert.deepEqual(['Tom on leave', 'Annual leave (Tom)', 'Public holiday', 'Kick-off with Tom', 'Leave plan with Tom', 'Tom and Mia away'].map(event), ['Tom Reid', 'Tom Reid', null, null, null, null]);
});
test('the time where they are: a zone, a town or a country that has one time, and nothing for anything else', () => {
  assert.equal(Z.zoneOf({ timezone: 'Europe/Lisbon' }), 'Europe/Lisbon');
  assert.equal(Z.zoneOf({ address: '12 Quay St, Auckland 1010, New Zealand' }), 'Pacific/Auckland');
  assert.equal(Z.zoneOf({ address: '9 London Rd, Ballarat VIC 3350' }), 'Australia/Melbourne', 'a road is not a town');
  assert.equal(Z.zoneOf({ address: '4 Harbour St, Newcastle NSW 2300' }), 'Australia/Sydney');
  assert.equal(Z.zoneOf({ location: '[[Lisbon]]' }), 'Europe/Lisbon');
  for (const props of [{ city: 'Atlantis' }, { country: 'Australia' }, { timezone: 'soon' }, {}, undefined]) assert.equal(Z.zoneOf(props), null);
  // Every zone in the list is one this computer knows.
  assert.equal(Z.momentThere('America/New_York', '2027-03-14', 540).toISOString(), '2027-03-14T13:00:00.000Z', 'the day the clocks change');
});

const note = (rel, text, o = {}) => ({ path: rel, title: rel.replace(/^.*\//, '').replace('.md', ''), text, props: {}, is: 'note', day: '2026-12-20', changed: '2026-12-20', people: [], ...o });
const mia = (text, o = {}) => note('People/Mia Tran.md', text, { is: 'person', ...o });
const SYD = 'Australia/Sydney';
const told = (notes, at = '2026-12-29T14:00:00', o = {}) => R.theirsOf(notes, 'Mia Tran', { today: at.slice(0, 10), me: 'Sam Field', known, ...o });
const said = (notes, at = '2026-12-29T14:00:00', o = {}) => R.whenOf(told(notes, at, o), new Date(`${at}+11:00`).getTime(), SYD).map((w) => `${w.words}${w.then ? ` [${w.then.label}]` : ''}`);

test('what is said before writing to them, and when it offers to wait until', () => {
  assert.deepEqual(said([mia('On leave until 12 January')]), ['Mia is away until Tuesday 12 January. [Remind me then]']);
  assert.deepEqual(said([mia('', { props: { city: 'Lisbon' } })]), ['It is 3 in the morning where Mia is. [Remind me at 8 pm]']);
  assert.deepEqual(said([mia('', { props: { timezone: 'America/New_York' } })], '2026-12-30T01:00:00'), ['It is 9 in the morning on Tuesday where Mia is.'], 'a fair hour there needs no waiting');
  assert.deepEqual(said([mia('Works Tuesdays to Thursdays')], '2027-01-01T10:00:00'), ['Mia works Tuesdays to Thursdays, so is next in on Tuesday 5 January. [Remind me then]']);
  assert.deepEqual(said([mia('Works Tuesdays to Thursdays')]), [], 'nothing on a day they work');
  assert.deepEqual(said([note('a.md', 'Mia is away 4 to 9 Jan')]), ['Mia is away from Monday 4 January to Saturday 9 January.']);
  assert.deepEqual(said([note('a.md', 'Mia is away 4 to 9 Jan')], '2027-01-05T10:00:00'), ['Mia is away to Saturday 9 January. [Remind me on Monday 11 January at 9 am]']);
  assert.deepEqual(said([note('a.md', 'Mia is away until March')]), ['Mia is away until March. [Remind me then]']);
  assert.deepEqual(said([mia('')], undefined, { calendar: [{ title: 'Mia on leave', from: '2026-12-28', to: '2027-01-03' }] }), ['Mia is away to Sunday 3 January. [Remind me on Monday 4 January at 9 am]']);
  assert.deepEqual(said([mia('Just a note')]), []);
});
test('an old line on a page changed today is not taken for a new one', () => {
  const old = mia('Away until 12 January', { day: '2025-12-20', changed: '2026-12-28' });
  assert.deepEqual(said([old]), []);
  assert.deepEqual(said([old], undefined, { since: () => '2026-12-27' }), ['Mia is away until Tuesday 12 January. [Remind me then]']);
  assert.deepEqual(said([old], undefined, { since: () => '2025-12-21' }), []);
});
test('the last thing said counts, and “back” ends it', () => {
  const leave = note('a.md', 'Mia is away until 12 January');
  assert.deepEqual(said([leave, note('b.md', 'Mia is away until 14 January', { day: '2026-12-28', changed: '2026-12-28' })]), ['Mia is away until Thursday 14 January. [Remind me then]']);
  assert.deepEqual(said([leave, note('b.md', "Mia's back, rang me today", { day: '2026-12-28', changed: '2026-12-28' })]), []);
});

const like = (line, o = {}) => { const l = L.likesIn(line, { known, me: 'Sam Field', ...o }); return l && `${l.who}: ${L.asLike(l.words, l.who).slice(2)}`; };
test('how they like it: a line about them that says it as a habit, in their notes’ own words', () => {
  assert.equal(like('Mia prefers the total first.'), 'Mia Tran: Prefers the total first');
  assert.equal(like('- Mia hates phone calls before nine'), 'Mia Tran: Hates phone calls before nine');
  assert.equal(like('Mia, who runs the café, can’t stand long emails.'), 'Mia Tran: Can’t stand long emails');
  assert.equal(like('Coffee with Tom: he always wants the numbers in writing'), 'Tom Reid: Always wants the numbers in writing');
  assert.equal(like('Mia likes it short'), 'Mia Tran: Likes it short');
  assert.equal(like('Never call before nine', { page: 'Mia Tran' }), 'Mia Tran: Never call before nine');
  for (const no of ['Mia would like the oven moved', 'Mia likes this idea', 'I prefer the grey tiles', 'Mia asked if Tom likes coffee', '- [ ] Mia likes it short', 'Mia needs the van on Friday', 'Tell Mia: prefers blue', 'Does Mia prefer blue?', '> Mia hates blue',
    // One thing, one time, or a word inside another.
    'Mia is out in the shed today, gloves on', 'Mia runs the morning, with gloves supplied', 'Mia wants it lighter after the second try', 'Mia expects the tiles soon', 'Mia prefers Monday for the van', 'Mia loves it!', 'Mia loves the new sign']) assert.equal(like(no), null, no);
});
test('what is on their page comes first, and the same thing is said once', () => {
  const t = told([mia('## How she likes it\n\n- The total first\n- Never before nine\n\n## Else\n\nShelves'), note('Talk.md', 'Mia hates long emails\nMia likes the total first')]);
  assert.deepEqual(t.likes.map((l) => [l.words, !!l.kept]), [['The total first', true], ['Never before nine', true], ['Mia hates long emails', false]]);
});
test('put on their page under its heading, which is made when there is none', () => {
  assert.equal(L.putLike('# Mia\n\n## How she likes it\n\n- Short\n\n## Else\n\nx\n', '- The total first'), '# Mia\n\n## How she likes it\n\n- Short\n- The total first\n\n## Else\n\nx\n');
  assert.equal(L.putLike('# Mia\n', '- The total first'), '# Mia\n\n## How they like it\n\n- The total first\n');
});

test('a message kept for later is a plain note that reads back as it was', () => {
  const at = new Date(2027, 0, 12, 9).getTime();
  const l = { who: 'Mia Tran', subject: 'The kitchen: price & "floor"', words: 'Hi Mia,\n\nIt comes to $4,850.\n\nSam' };
  const made = M.keptMessage(l, at);
  assert.equal(made.name, 'Message to Mia Tran');
  assert.doesNotMatch(made.name, /[:"\\/]/);
  assert.match(made.text, /^- \[ \] Send this to Mia ⏰ 2027-01-12 09:00$/m);
  assert.deepEqual(M.messageOf(made.text), { ...l, due: at, done: false });
  const later = M.keptAgain(made.text, { ...l, words: 'Hi Mia,\n\nShorter.' }, at + 864e5);
  assert.deepEqual(M.messageOf(later), { ...l, words: 'Hi Mia,\n\nShorter.', due: at + 864e5, done: false });
  assert.equal(M.messageOf(M.messageSent(later)).done, true);
  assert.equal(M.messageSent(M.messageSent(later)), null);
  assert.equal(M.messageOf('# A note\n\nmessage_to: Mia\n'), null);
});

test('in the app: private notes and templates are never read for it, a message is kept and taken back, a line of theirs is kept once', async () => {
  const index = new VaultIndex();
  const put = (rel, text, day = iso(-1)) => index.set(rel, text, new Date(`${day}T10:00:00`).getTime(), text.length);
  put('People/Mia Tran.md', '---\ntype: person\ncity: Lisbon\n---\n# Mia Tran\n');
  put('Private notes/Diary.md', 'Mia hates my cooking');
  put('Templates/Letter.md', 'Mia hates templates');
  put('Notes/Talk.md', `Mia prefers the total first\n`);
  const on = {};
  registerTheirs((name, fn) => (on[name] = fn), {
    root: () => dir, dataDir: dir, index, me: () => 'Sam Field', isTemplate: (p) => p.startsWith('Templates/'), mayWrite: async () => {}, tasks: () => ({ tasks: [], known: [] }),
    recovery: { versions: async () => [], madeWith: async () => undefined, last: () => undefined }, freePath: async (f, n) => `${f ? `${f}/` : ''}${n}.md`,
    write: async (rel, text) => put(rel, text, iso()), remove: async (rel) => index.delete(rel),
  });
  const t = await on['theirs:of']('Mia Tran', []);
  assert.deepEqual([t.page, t.zone, t.likes.map((l) => l.words)], ['People/Mia Tran.md', 'Europe/Lisbon', ['Mia prefers the total first']]);
  const kept = await on['theirs:like']('Mia Tran', 'Mia prefers the total first');
  assert.match(index.content(kept.path), /## How they like it\n\n- Prefers the total first\n$/);
  assert.equal(await on['theirs:like']('Mia Tran', 'Mia prefers the total first'), null);
  assert.deepEqual((await on['theirs:of']('Mia Tran', [])).likes.map((l) => !!l.kept), [true]);
  assert.equal(await on['theirs:unkeep'](kept.path, kept.line), true);
  assert.doesNotMatch(index.content(kept.path), /total first/);
  const m = await on['theirs:keep']({ who: 'Mia Tran', subject: 'Kitchen', words: 'Hi Mia' }, Date.now() + 9e5, 'Notes');
  assert.equal(index.content(m.path), m.text);
  put(m.path, `${m.text}More\n`);
  assert.equal(await on['theirs:unkeep'](m.path, m.text), false, 'changed since, so it stays');
  put(m.path, m.text);
  assert.equal(await on['theirs:unkeep'](m.path, m.text), true);
  assert.equal(index.content(m.path), undefined);
});

test('noticed on their page: found once, not when their page has it, and again for somebody new', async () => {
  const lib = await library({ 'People/Mia Tran.md': '---\ntype: person\n---\n# Mia Tran\n\n## How they like it\n\n- Never before nine\n', 'Notes/Talk.md': ['Mia prefers the total first\nMia never picks up before nine\nMia prefers the total first', iso(-3)], 'Notes/Tom.md': 'Tom Reid hates grey tiles' });
  try {
    const got = await lib.found('likes');
    assert.deepEqual(got.map((n) => [n.words, n.on, n.acts[0].label]), [['Mia prefers the total first', ['person'], 'Keep it on their page']]);
    lib.put('People/Tom Reid.md', '---\ntype: person\n---\n# Tom Reid\n');
    assert.ok((await lib.found('likes')).some((n) => n.words === 'Tom Reid hates grey tiles'));
  } finally { lib.close(); }
});
