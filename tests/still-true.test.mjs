// node --test tests/still-true.test.mjs — what was so a year ago: which notes are asked about, how often, and what is left alone.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';
import { iso, library } from './noticed-kit.mjs';

const open = [];
const lib = async (...a) => { const l = await library(...a); open.push(l); return l; };
after(() => open.forEach((l) => l.close()));

test('a price, a number, hours and a rule nobody has touched for a year are asked about above their note, and not a record, a finished project or one checked', async () => {
  const hall = '# Town hall\n\nHire is $45 an hour. The stage is extra.\n\n- Phone: 02 5550 0144\n- Open Monday to Friday, 9 am to 4 pm\n- Fires need a permit over 1 m\n- [ ] Ring about 12 chairs, $4 each\n\nIt was $30 an hour before.\n';
  const l = await lib({
    'Places/Town hall.md': [hall, iso(-420)],
    'Places/Boat ramp.md': ['# Boat ramp\n\n| Who | Number |\n| --- | --- |\n| Harbour office | 02 5550 0188 |\n', iso(-400)],
    'Places/Checked.md': ['---\nchecked: 2025-01-02\n---\nHire is $45 an hour.\n', iso(-420)],
    'Places/New.md': ['Hire is $45 an hour.\n', iso(-300)],
    'Places/Craft.md': ['The shops that last are the ones that notice. The gate password is 4417 9920.\nOffer made on 14 Harbour Street.\n', iso(-420)],
    [`Journal/${iso(-430)}.md`]: ['Hire is $45 an hour.\n', iso(-430)],
    'Projects/Fair/Fair.md': ['---\ntype: project\nstatus: done\n---\n# Fair\n', iso(-420)],
    'Projects/Fair/Stalls.md': ['A stall is $45 a day.\n', iso(-420)],
  });
  const got = (await l.found('still')).filter((n) => n.on[0] === 'note').toSorted((a, b) => a.about[0].localeCompare(b.about[0]));
  assert.deepEqual(got.map((n) => n.about[0]), ['Places/Boat ramp.md', 'Places/Town hall.md']);
  assert.match(got[1].say, /^It says “Hire is \$45 an hour\. The stage is extra”, “Phone: 02 5550 0144” and “Open Monday to Friday, 9 am to 4 pm”\. Still true\?$/);
  assert.match(got[1].words, /^Nothing here has changed since \p{Lu}\p{L}+ \d{4}$/u);
  assert.ok(got.every((n) => n.rank === 0.2));
  assert.deepEqual(got[0].acts.map((a) => [a.is, a.label]), [['checked', 'Still true'], ['slip', 'Change it']]);
  const [f] = got[0].acts[1].with.of[0].facts;
  assert.equal(f.raw.slice(f.from, f.to), '02 5550 0188', 'in a table only its cell is changed');
  assert.equal(got[1].acts[1].with.of[0].more, 1);
  // Marked as checked it is not asked about again.
  l.put('Places/Boat ramp.md', '---\nchecked: 2026-01-01\n---\n# Boat ramp\n\n| Who | Number |\n| --- | --- |\n| Harbour office | 02 5550 0188 |\n', iso(-400));
  assert.deepEqual((await l.found('still')).filter((n) => n.on[0] === 'note').map((n) => n.about[0]), ['Places/Town hall.md']);
});

test('Today asks once a week, on a Friday, about five at the most, and what was put away stays away', async () => {
  const { still } = await load('src/shared/noticed/finders/still.ts');
  const notes = Array.from({ length: 7 }, (_, i) => ({ path: `Places/P${i}.md`, title: `P${i}`, text: `Hire is $${40 + i} an hour.\n`, props: {}, is: 'note', day: '2025-01-01', changed: `2025-0${i + 1}-02`, people: [], project: null }));
  const all = (today, gone = [], of = notes) => ({ today, notes: of, project: () => undefined, left: (k) => gone.includes(k), kept: (n, read) => read(n) });
  const onToday = (a) => still.find(a).filter((n) => n.on.includes('today'));
  assert.deepEqual(onToday(all('2026-12-24')), []);
  const [n, ...more] = onToday(all('2026-12-25'));
  assert.equal(more.length, 0);
  assert.equal(n.words, '5 notes nobody has touched for a year. Still true?');
  assert.deepEqual(n.about, ['Places/P6.md', 'Places/P5.md', 'Places/P4.md', 'Places/P3.md', 'Places/P2.md'], 'the latest written first');
  assert.deepEqual(onToday(all('2026-12-25', [], notes.toReversed()))[0].about, n.about, 'whichever was read first');
  assert.deepEqual(onToday(all('2027-01-01', n.also.map((k) => `still\n${k}`)))[0].about, ['Places/P1.md', 'Places/P0.md']);
});
