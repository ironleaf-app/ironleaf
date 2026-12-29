// What a rule reads out of a note is kept until the note changes, under the rule's own name or the one it is shared by. Two
// readings of one note kept under one name would each be given the other's.
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './desk-load.mjs';
import { iso, library } from './noticed-kit.mjs';

const { FINDERS } = await load('src/shared/noticed/index.ts');
const { ASKS } = await load('src/shared/noticed/asks.ts');
const { askNotes } = await load('src/main/parts/noticed.ts');

// A little of everything the rules read, so each has something to keep.
const NOTES = {
  'Projects/Boat shed.md': `---\ntype: project\nstatus: active\ndue: ${iso(30)}\npeople:\n  - "[[Mia Tran]]"\n---\n# Boat shed\n\n## Next\n\n- [ ] Order the slates — Mia Tran 📅 ${iso(4)}\n- [ ] Ring the slater 📅 ${iso(1)}\n- [x] Clear the floor ✅ ${iso(-3)}\n\n## Decisions\n\n- Slates, not iron, because the slates cost $900 (${iso(-20)})\n\n## Risks\n\n- The slates may come late\n`,
  'Meetings/Walk round.md': `---\ntype: meeting\ndate: ${iso(-6)}\npeople:\n  - "[[Mia Tran]]"\nproject: "[[Boat shed]]"\n---\n# Walk round\n\n## Decisions\n\n- Paint it green\n\n## Actions\n\n- [ ] Send the paint list — Mia Tran 📅 ${iso(-1)}\n`,
  'Meetings/Next walk.md': `---\ntype: meeting\ndate: ${iso(1)}\ntime: "09:00"\nwhere: The yard\npeople:\n  - "[[Mia Tran]]"\nproject: "[[Boat shed]]"\n---\n# Next walk\n\n- Bring: tape measure, the green sample\n- [ ] Print the plan\n`,
  'People/Mia Tran.md': '---\ntype: person\n---\n# Mia Tran\n\nLikes strong tea. Allergic to nuts.\n',
  'Bills/Yard rent.md': `---\ntype: bill\namount: 220\ncycle: monthly\n---\n# Yard rent\n\n## Price history\n\n| Day | Amount |\n| --- | --- |\n| ${iso(-200)} | $200 |\n| ${iso(-20)} | $220 |\n`,
  'Notes/Pump.md': `# Pump\n\n${iso(-9)}: the pump failed again. Swapped the fuse, and it ran.\n\nThe water bill rose from $80 to $95 in March. The spare key is in the blue tin.\n`,
  'Notes/Lessons.md': `# Lessons\n\nNext time, order the slates six weeks ahead. The tide table (TT) hangs by the door.\n`,
};

test('no rule and no ask is ever given what another read out of a note', async () => {
  const lib = await library(NOTES);
  await lib.call('noticed:all');
  const all = await askNotes.all();
  const by = new Map();
  const mixed = new Set();
  let now = '';
  const kept = all.kept;
  const watched = { ...all, kept: (n, read, shared) => {
    const under = `${shared ? `shared ${shared}` : now}\n${n.path}`;
    const how = String(read);
    if (by.has(under) && by.get(under) !== how) mixed.add(`${under.replace('\n', ', ')}: ${by.get(under).slice(0, 90)} | ${how.slice(0, 90)}`);
    by.set(under, how);
    return read(n);
  } };
  assert.equal(typeof kept, 'function');
  for (const f of FINDERS) { now = f.id; await f.find(watched); }
  for (const [id, ask] of Object.entries(ASKS)) { now = `ask ${id}`; try { await ask(watched, id === 'before' || id === 'well' ? iso(-7) : 'Projects/Boat shed.md'); } catch { /* asked about nothing it knows: what it read still counts */ } }
  assert.ok(by.size > 60, `only ${by.size} readings were seen`);
  assert.deepEqual([...mixed], []);
  lib.close();
});

test('what is worked out from all the notes is worked out once, however many letters are typed', async () => {
  const lib = await library(NOTES);
  const { samePairs } = await load('src/shared/noticed/find/same.ts');
  const { gapsIn } = await load('src/shared/noticed/find/gaps.ts');
  // Everybody who asks is handed the same notes in a wrapper of their own.
  const [one, two] = [await askNotes.all(), await askNotes.all()];
  assert.notEqual(one, two);
  assert.equal(one.notes, two.notes, 'nothing changed: nothing gathered again');
  assert.equal(samePairs(one), samePairs(two));
  assert.equal(gapsIn(one), gapsIn(two));
  // A second word asks nothing of the notes that the first one did.
  let reads = 0;
  const counted = async () => { const all = await askNotes.all(); return { ...all, kept: (n, read, shared) => { reads++; return all.kept(n, read, shared); } }; };
  await ASKS.answer(await counted(), 'where is the spare key');
  reads = 0;
  await ASKS.answer(await counted(), 'where is the spare key tin');
  assert.equal(reads, 0, `${reads} notes were gone through again for one more word`);
  // Another note, and it is all looked at afresh.
  await lib.put('Notes/Ladder.md', '# Ladder\n\nThe ladder is with Mia Tran.\n');
  assert.notEqual((await askNotes.all()).notes, one.notes);
  lib.close();
});
