// node --test tests/noticed-meetings.test.mjs — what is noticed about meetings and long notes.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { iso, library } from './noticed-kit.mjs';
import { three } from './three-subjects.mjs';

const open = [];
const lib = async (...a) => { const l = await library(...a); open.push(l); return l; };
after(() => open.forEach((l) => l.close()));

const PEOPLE = { 'People/Mia Tran.md': '---\ntype: person\n---\n# Mia Tran\n', 'People/Tom Bell.md': '---\ntype: person\n---\n# Tom Bell\n', 'People/Ana Duarte.md': '---\ntype: person\n---\n# Ana Duarte\n' };
const HALL = 'Projects/Town hall/Town hall.md';
const hall = (jobs = '') => `---\ntype: project\nstatus: active\n---\n# Town hall\n\n## What's next\n${jobs}`;
const meet = (n, body) => `---\ntype: meeting\ndate: ${iso(n)}\nattendees: ["[[Mia Tran]]", "[[Tom Bell]]"]\nproject: "[[Town hall]]"\n---\n# Hall crew\n\n${body}`;
const AGENDA = '## Agenda\n\n- [ ] What the lamps may cost (10 min)\n- [ ] The colour of the back door\n- [ ] Who holds the key to the back gate\n- [ ] Any other business\n\n## Notes\n\n';
const TALKED = { [`Meetings/${iso(-7)} Hall crew.md`]: meet(-7, '## Decisions\n\n- The back door is painted dark green, the colour of the gate\n- Nobody parks in the lane\n') };
const NOTE = { [`Projects/Town hall/${iso(-3)} Walk round.md`]: `# Walk round\n\nWe agreed the lamps cost no more than $1,250 for all twelve.\nDecided: Tom Bell holds the key to the back gate.\n` };
const NEXT = `Meetings/${iso(2)} Hall crew.md`;
const all = (more = {}) => ({ ...PEOPLE, [HALL]: hall(), ...TALKED, ...NOTE, [NEXT]: meet(2, AGENDA), ...more });

test('a meeting with everything on its agenda settled says so, with what settled each and the note that replaces it', async () => {
  const l = await lib(all());
  const [n, ...more] = await l.found('needless');
  assert.equal(more.length, 0);
  assert.match(n.words, /“Hall crew” (?:on|in) .* may not need to happen/);
  assert.equal(n.say, 'Everything on its agenda but the usual is settled in the notes already.');
  assert.deepEqual(n.about, [NEXT]);
  const { settled, letter } = n.acts[0].with;
  assert.deepEqual(settled.map((s) => [s.item, s.by.words]), [
    ['What the lamps may cost', 'The lamps cost no more than $1,250 for all twelve'],
    ['The colour of the back door', 'The back door is painted dark green, the colour of the gate'],
    ['Who holds the key to the back gate', 'Tom Bell holds the key to the back gate'],
  ]);
  assert.deepEqual(letter.all, ['Mia Tran', 'Tom Bell']);
  assert.match(letter.words, /^Hi everyone,\n\nEverything we were going to talk about .* is settled, so I don’t think we need to meet:\n\n- The lamps cost no more than \$1,250 for all twelve\.\n/);
});

test('one thing still open, or only half said, and the meeting stands', async () => {
  for (const [why, more] of [
    ['one more thing', { [NEXT]: meet(2, AGENDA.replace('- [ ] Any', '- [ ] Booking the scissor lift for the gutters\n- [ ] Any')) }],
    ['talk nothing stands in for', { [NEXT]: meet(2, AGENDA.replace('- [ ] Any', '- [ ] How the garden is going\n- [ ] Any')) }],
    ['who, and nobody named', { [`Projects/Town hall/${iso(-3)} Walk round.md`]: NOTE[`Projects/Town hall/${iso(-3)} Walk round.md`].replace('Tom Bell holds', 'somebody holds') }],
    ['asked again since', { [`Projects/Town hall/${iso(-1)} Call.md`]: '# Call\n\n## Questions\n\n- ? What may the lamps cost if we take only six\n' }],
    ['another project', { [`Projects/Town hall/${iso(-3)} Walk round.md`]: '# Nothing\n', 'Projects/Boat/Boat.md': '---\ntype: project\n---\n# Boat\n', [`Projects/Boat/${iso(-3)} Walk.md`]: NOTE[`Projects/Town hall/${iso(-3)} Walk round.md`] }],
    ['more than a week off', { [NEXT]: '# Gone\n', [`Meetings/${iso(12)} Hall crew.md`]: meet(12, AGENDA) }],
    ['begun', { [NEXT]: meet(2, AGENDA.replace('[ ] What', '[x] What')) }],
    ['one thing on it', { [NEXT]: meet(2, '## Agenda\n\n- [ ] The colour of the back door\n') }],
    ['no agenda', { [NEXT]: meet(2, '## Agenda\n\n- [ ] \n\n## Notes\n') }],
  ]) assert.deepEqual((await (await lib(all(more))).found('needless')).map((n) => n.words), [], why);
});

test('a job done since settles a thing to do, but not a question, and nor does having asked', async () => {
  const jobs = `- [x] Book the scissor lift for the gutters — Tom Bell ✅ ${iso(-2)}\n- [x] Ask the shop what the lamps cost ✅ ${iso(-2)}\n`;
  const finished = [{ iso: iso(-2), path: HALL, project: HALL, words: 'Book the scissor lift for the gutters' }, { iso: iso(-2), path: HALL, project: HALL, words: 'Ask the shop what the lamps cost' }];
  const with_ = (agenda) => lib({ ...PEOPLE, [HALL]: hall(jobs), ...TALKED, [NEXT]: meet(2, `## Agenda\n\n${agenda}\n`) }, { finished });
  const [n] = await (await with_('- [ ] Book the scissor lift\n- [ ] Colour of the back door')).found('needless');
  assert.equal(n.say, 'Both things on its agenda are settled in the notes already.');
  assert.deepEqual([n.acts[0].with.settled[0].by.is, n.acts[0].with.settled[0].by.line], ['done', 7]);
  assert.match(n.acts[0].with.letter.words, /- Book the scissor lift: done\.\n/);
  assert.deepEqual(await (await with_('- [ ] What the lamps cost\n- [ ] Colour of the back door')).found('needless'), []);
});

test('a long note that has become three subjects says so on the note itself, never on Today, nor of a meeting or a project', async () => {
  const l = await lib({ ...all(), 'Projects/Town hall/Bits and pieces.md': three(), [`Meetings/${iso(-3)} Long one.md`]: meet(-3, three()), 'Projects/Yard/Yard.md': `---\ntype: project\n---\n${three()}` });
  const found = await l.found('subjects');
  assert.deepEqual(found.map((n) => [n.words, n.about, n.on]), [['This note has become three subjects: The hall painters, School garden and Ravi’s boat.', ['Projects/Town hall/Bits and pieces.md'], ['note']]]);
  assert.deepEqual(found[0].from.map((f) => three().split('\n')[f.line]), ['## The hall painters', '## School garden', '## Ravi’s boat']);
});
