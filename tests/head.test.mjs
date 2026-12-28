// node --test tests/head.test.mjs — Empty your head: what a line is, told from its own words and what the notes hold.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const S = await load('src/shared/head/sort.ts');
const project = (name) => ({ path: `Projects/${name}/${name}.md`, name, people: [], tags: [], modified: 1 });
const person = (name, ...names) => ({ name, path: `People/${name}.md`, names });
const ctx = {
  today: new Date(2026, 11, 29, 9), // a Tuesday
  projects: [project('Open the Harbour Street cafe'), project('Winter blend launch'), project('New website and online shop'), project('Roaster service and spares')],
  people: [person('Priya Nair', 'Priya'), person('Tom Becker', 'Tom'), person('Lena Ortiz', 'Lena'), person('Bill Hart', 'Bill')],
  resolve: () => null,
};
const one = (t) => S.sortHead(t, ctx).items[0];

// What each line is, and what matters of it: kind | line | day or time or person or project.
const LINES = `
task | call the bank about the card terminals
task | I need to renew the food safety certificate by Friday | 2027-01-01
task | don't forget to pay the water bill | 
task | remember to book the flights
task | book dentist
task | Email Tom the floor plan | Tom Becker
task | must order spare burrs before the 15th | 2027-01-15
task | need to fix the gate
task | update the price list for the Winter blend launch | Winter blend launch
task | put the bins out every Tuesday
task | write up the notes from Monday
task | chase the electrician for a start date
task | get the quote signed
task | pick up the kids at 3pm | 15:00
task | send Priya the invoice tomorrow | 2026-12-30
task | we have to finish the menu
task | sort out the insurance
task | cancel the gym
task | move the shelves to the back room
task | Look into a new phone plan
task | print 40 labels
task | Redo the front page of the New website and online shop | New website and online shop
task | tidy the shed
buy | milk, eggs and coffee filters
buy | buy bread
buy | we're out of dishwasher tablets
buy | need more printer paper
buy | bananas
buy | pick up nappies and wipes
buy | toilet paper
buy | running low on oat milk
ask | ask Priya about the fibre date | Priya Nair
ask | tell Tom the counter is late | Tom Becker
ask | check with Lena if she can do Saturdays | Lena Ortiz
ask | remind Tom to bring the ladder on Thursday | Tom Becker
ask | thank Bill for the loan of the trailer | Bill Hart
waiting | waiting on Tom for the drawings | Tom Becker
waiting | still waiting for the council to reply
waiting | haven't heard from the landlord
event | dentist Thursday 3pm | 15:00
event | lunch with Lena on Friday | 2027-01-01
event | school assembly 9:30am tomorrow | 09:30
event | flight to Hobart 14 Jan 6:45am | 06:45
event | meeting with the landlord Monday | 2027-01-04
event | Mum's birthday 9 February | 2027-02-09
event | team meeting 10am Wednesday | 10:00
question | how long does the roaster take to warm up?
question | is the lease three years or five?
question | what did we pay for the grinder last time?
question | who has the spare key?
idea | what if we did a tasting night once a month
idea | idea: sell the old menu boards
idea | maybe we should open later on Mondays
idea | could do a loyalty card
idea | we could put a bench out the front
idea | it would be nice to have a plant wall
about | Priya's daughter is called Ava | Priya Nair
about | Tom is allergic to nuts | Tom Becker
about | Lena likes the early shift | Lena Ortiz
note | the alarm code is on the back of the door
note | wifi at the hall is slow
task | the baker wants to start at 4 in the morning so the back lane light has to be fixed first
note | the blue paint was called Harbour Mist
note | plan B looks better than plan A
note | parking is free after six
note | felt good about today
`.trim().split('\n').map((l) => l.split('|').map((x) => x.trim()));

// A second pile, written after the rules were: told the same way, in other people's words.
const MORE = `
task | ring mum
task | invoice the wedding people
task | drop the keys at the agent on Monday | 2027-01-04
task | swap the light in the hallway
task | gotta wash the car
task | plan the kids' party for 20 Feb | 2027-02-20
task | figure out parking for the opening
task | follow up with the council about the footpath
task | send out the rosters every Friday
task | order the sign for the shop front by 20 January | 2027-01-20
task | find someone to paint the fence
task | need to talk with the accountant about GST
task | start packing
task | wrap the presents tonight | 2026-12-29
buy | dog food
buy | get some batteries, tape and glue
buy | rice, tinned tomatoes, onions
buy | eggs
ask | ask Lena for her bank details | Lena Ortiz
ask | let Priya know we start at 7 | Priya Nair
ask | speak to Bill about the lease next week | Bill Hart
waiting | waiting for the plumber to call back
waiting | no reply from the insurer
event | physio Friday 8:15 | 2027-01-01
event | dinner at Priya's Saturday 7pm | 19:00
event | parent teacher interview 4pm Thursday | 16:00
event | drinks with the team tomorrow at 5 | 2026-12-30
question | can you freeze risotto?
question | why is the back door sticking?
question | does Tom still have the drill?
idea | what about a second window on the street side
idea | maybe a kids menu
idea | thought: pair the winter blend with the plum cake | 
about | Bill's boat is called Marlin | Bill Hart
about | Priya prefers email | Priya Nair
note | the landlord was in a good mood
note | 14 people came to the tasting
note | reading: The Salt Path
note | the shop on the corner closed down last week
note | shelf is 1200 x 450
note | old number for the plumber was 0400 000 000
`.trim().split('\n').map((l) => l.split('|').map((x) => x.trim()));

test('each line is what a person would call it', () => {
  const wrong = [];
  for (const [kind, line, more] of [...LINES, ...MORE]) {
    const got = one(line);
    const says = [got.due, got.time, got.person?.name, got.project?.name];
    if (got.kind !== kind || (more && !says.includes(more))) wrong.push(`${line}: ${got.kind}, not ${kind}; ${JSON.stringify(says)}`);
  }
  assert.deepEqual(wrong, []);
});

const P = await load('src/shared/head/place.ts');
const homes = { day: 'Inbox.md', dayIs: 'inbox', ideas: 'Ideas.md', questions: 'Questions.md', shopping: 'Lists/Shopping.md' };
const now = { date: new Date(2026, 11, 29, 9), iso: '2026-12-29', time: '09:00' };
const put = (typed, notes = {}) => {
  const groups = P.groupHead(S.sortHead(typed, ctx).items, homes);
  return { words: P.putWords(groups), of: Object.fromEntries(groups.map((g) => [g.where.path, P.withLines(notes[g.where.path] ?? null, g, homes, now)])) };
};

test('a line with only a name and a colon sends everything under it there, until an empty line', () => {
  const { items, headings } = S.sortHead('winter blend:\nchoose the label paper\nwhat does the roaster say?\n\ncall the bank', ctx);
  assert.equal(headings[0].name, 'Winter blend launch');
  assert.deepEqual(items.map((i) => [i.kind, i.project?.name ?? null]), [['task', 'Winter blend launch'], ['question', 'Winter blend launch'], ['task', null]]);
});

test('what a person says a line is stands over what was told from it', () => {
  const said = new Map([[0, { kind: 'idea', project: null, due: null }]]);
  const [i] = S.sortHead('update the price list for the Winter blend launch by Friday', ctx, said).items;
  assert.equal(i.kind, 'idea');
  assert.equal(i.project, undefined);
  assert.equal(i.due, undefined);
});

test('each line lands in its note, in that note’s own shape', () => {
  const project = '---\ntype: project\n---\n# Winter blend launch\n\n## Next steps\n\n- [ ] Taste the samples\n\n## Notes\n\nMine.\n';
  const list = '---\ntype: list\nkind: Shopping\n---\n# Groceries\n\n| Title | Status | Quantity |\n| --- | --- | --- |\n| Milk | Got | 2 |\n| Tea | Need | |\n';
  const { of, words } = put('update the price list for the Winter blend launch by Friday\nmilk, eggs and tea\ndentist Thursday 3pm\nTom is allergic to nuts\ncall the bank tomorrow\nwhat if we opened late once a month', {
    'Projects/Winter blend launch/Winter blend launch.md': project, 'Lists/Shopping.md': list, 'People/Tom Becker.md': '---\ntype: person\n---\n# Tom Becker\n',
  });
  const step = of['Projects/Winter blend launch/Winter blend launch.md'];
  assert.match(step, /- \[ \] Taste the samples\n- \[ \] Update the price list for the Winter blend launch.*1 Jan 2027/);
  assert.match(step, /## Notes\n\nMine\./);
  assert.match(of['Lists/Shopping.md'], /\| Milk \| Need \| 2 \|\n\| Tea \| Need \| \|\n\| Eggs \| Need \| *\|/);
  assert.match(of['Reminders.md'], /Dentist.*2026-12-31 15:00/);
  assert.match(of['People/Tom Becker.md'], /## Notes\n\n- Tom is allergic to nuts/);
  assert.match(of['Inbox.md'], /## Tasks\n\n- \[ \] Call the bank 📅 2026-12-30/);
  assert.match(of['Ideas.md'], /- What if we opened late once a month/);
  assert.equal(words, '8 things, in 6 places');
  assert.equal(put('milk, eggs and tea\ncall the bank').words, '3 in Shopping and 1 in the Inbox');
});

test('nothing typed is ever dropped, whatever it is', () => {
  const typed = [...LINES, ...MORE].map((l) => l[1]);
  const { of } = put(typed.join('\n'), Object.fromEntries(ctx.projects.map((p) => [p.path, `---\ntype: project\n---\n# ${p.name}\n`])));
  const all = Object.values(of).join('\n').toLowerCase().replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1');
  const small = new Set('by before on at to the a an and we i i\'m need must have get got some buy still don\'t forget remember more out of for from running low pick up or in every each'.split(' '));
  for (const i of S.sortHead(typed.join('\n'), ctx).items) for (const w of (i.things ?? [i.words]).join(' ').toLowerCase().split(/\s+/)) if (!small.has(w)) assert.ok(all.includes(w), `${w} of “${i.text}”`);
});
