// Whole sets for everyday life (9.0): a house, a job hunt, a party, study, training, a renovation, a book and a family's
// week. Each has its views, choices in colour, people and numbers to ring, and a template its new rows start from. Every
// name, address and number in them is made up.

import type { PropSaid } from '../prop-book';
import type { StarterFile, StarterTemplate } from '../starter-templates';
import { plusDays } from '../starter-templates';
import { defaultView, writeView, type ViewDef } from '../views';
import type { ChoiceColour } from '../prop-book';

type Front = Record<string, string | number | boolean | undefined>;
const quoted = (v: string) => (/^[\w][\w ,.'’&-]*$/.test(v) && !/^\d|^(?:true|false|yes|no|null|on|off)$/i.test(v) ? v : JSON.stringify(v));
const front = (f: Front) => Object.entries(f).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${typeof v === 'string' ? quoted(v) : v}`).join('\n');
const choice = (key: string, of: [string, ChoiceColour][]): PropSaid => ({ key, kind: 'choice', choices: of.map(([name, colour]) => ({ name, colour })) });

/** Files in one folder of a set, and views over it. */
function shelf(folder: string) {
  const files: StarterFile[] = [];
  const at = (rest: string) => `${folder}/${rest}`;
  return {
    files,
    page: (name: string, body: string) => files.push({ path: at(`${name}.md`), text: `---\ntags: [start]\n---\n# ${name === 'Start here' ? '' : name}${body}` }),
    note: (name: string, f: Front, body: string) => files.push({ path: at(`${name}.md`), text: `---\n${front(f)}\n---\n${body}\n` }),
    view: (name: string, sub: string, layout: ViewDef['layout'], more: Partial<ViewDef>) => files.push({ path: at(`Views/${name}.view.json`), text: writeView({ ...defaultView({ kind: 'folder', value: sub ? at(sub) : folder }, layout), ...more }) }),
  };
}

// ── A house ──
const home: StarterTemplate = {
  id: 'house', name: 'Home and house', words: 'Jobs to do, warranties, and who to ring when something breaks.', folder: 'Our house', open: 'Views/Jobs board.view.json', group: 'At home',
  props: [
    choice('stage', [['To do', 'grey'], ['Booked', 'blue'], ['Waiting', 'orange'], ['Done', 'green']]),
    choice('room', [['Kitchen', 'yellow'], ['Bathroom', 'blue'], ['Outside', 'green'], ['Whole house', 'grey']]),
    { key: 'ring', kind: 'phone' },
  ],
  templates: [{ name: 'House job', text: '---\ntemplate: note\ndescription: A job around the house, who does it and what it cost\nstage: To do\nroom:\ncost:\nbooked:\n---\n## What is wrong\n\n## Quotes\n\n## What was done\n' }],
  files(folder, today) {
    const s = shelf(folder);
    s.page('Start here', 'The house\n\nEvery job is a note. Move it along the board as it gets booked and done. Warranties have the day they run out, so you know before you pay for a repair.\n\n```button\nlabel: New job\ntemplate: House job\n```\n');
    s.note('Jobs/Kitchen sink drips', { stage: 'Booked', room: 'Kitchen', cost: 180, booked: plusDays(today, 3) }, 'Washer has gone. Marlow Plumbing will be here first thing.\n\n## To do\n\n- [ ] Clear out under the sink');
    s.note('Jobs/Clean the gutters', { stage: 'To do', room: 'Outside', cost: 0 }, 'Before the storms. The long ladder is next door.');
    s.note('Jobs/Smoke alarm batteries', { stage: 'Done', room: 'Whole house', cost: 24, booked: plusDays(today, -9) }, 'All four done. Next year, same week.');
    s.note('Jobs/Regrout the shower', { stage: 'Waiting', room: 'Bathroom', cost: 420 }, 'Two quotes in, waiting on the third.');
    s.note('Warranties/Dishwasher', { bought: plusDays(today, -400), until: plusDays(today, 330), shop: 'Harlow Appliances' }, 'Model on the inside of the door. Ring the shop first, not the maker. Drop a photo of the receipt in here.');
    s.note('Warranties/Hot water system', { bought: plusDays(today, -1500), until: plusDays(today, 2150), shop: 'Marlow Plumbing' }, 'Ten years on the tank, two on the parts.');
    s.note('Trades/Marlow Plumbing', { does: 'Plumbing', ring: '0491 570 156', email: 'hello@marlow.example' }, 'Came out on a Sunday once. Worth the extra.');
    s.note('Trades/Brightside Electrical', { does: 'Electrical', ring: '0491 570 157', email: 'jobs@brightside.example' }, 'Did the oven circuit.');
    s.view('Jobs board', 'Jobs', 'board', { groupBy: 'stage', groupOrder: ['To do', 'Waiting', 'Booked', 'Done'], cardProps: ['room', 'cost'], columns: ['stage', 'room', 'booked', 'cost'], template: 'Templates/Notes/House job.md' });
    s.view('What it has cost', 'Jobs', 'table', { columns: ['room', 'stage', 'booked', 'cost'], summaries: { cost: 'sum' }, template: 'Templates/Notes/House job.md' });
    s.view('Warranties', 'Warranties', 'table', { columns: ['until', 'bought', 'shop'], sort: { prop: 'until', dir: 'asc' } });
    s.view('Who to ring', 'Trades', 'table', { columns: ['does', 'ring', 'email'] });
    return s.files;
  },
};

// ── A job hunt ──
const jobs: StarterTemplate = {
  id: 'job-hunt', name: 'Job hunt', words: 'Every application on one board, from saved to an offer.', folder: 'Job hunt', open: 'Views/Applications board.view.json', group: 'Work',
  props: [choice('application', [['Saved', 'grey'], ['Applied', 'blue'], ['Interview', 'purple'], ['Offer', 'green'], ['No', 'pink']]), { key: 'advert', kind: 'url' }, { key: 'contact', kind: 'email' }],
  templates: [{ name: 'Job application', text: '---\ntemplate: note\ndescription: A role you are going for\napplication: Saved\ncompany:\npay:\ncloses:\nadvert:\n---\n## Why this one\n\n## What they ask for\n\n## Questions for them\n\n## How it went\n' }],
  files(folder, today) {
    const s = shelf(folder);
    s.page('Start here', 'The job hunt\n\nA note for each role. Paste the advert in, since they vanish once they close. Move it along the board as you hear back.\n\n```button\nlabel: New application\ntemplate: Job application\n```\n');
    s.note('Roles/Operations coordinator', { application: 'Interview', company: 'Tidewater Group', pay: 92000, closes: plusDays(today, -4), advert: 'https://example.com/tidewater', contact: 'people@tidewater.example' }, '## Why this one\n\nTwenty minutes from home, and the team is growing.\n\n## Questions for them\n\n- Who would I report to?\n- What does the first month look like?');
    s.note('Roles/Office manager', { application: 'Applied', company: 'Fernhill Clinic', pay: 85000, closes: plusDays(today, 5), advert: 'https://example.com/fernhill' }, 'Sent on Tuesday with the short letter.');
    s.note('Roles/Project officer', { application: 'Saved', company: 'Northbank Council', pay: 98000, closes: plusDays(today, 11), advert: 'https://example.com/northbank' }, 'Needs answers to three set questions.');
    s.note('Roles/Team assistant', { application: 'No', company: 'Larkfield', pay: 74000, closes: plusDays(today, -20) }, 'Kind letter. Said to try again in spring.');
    s.note('My answers', { tags: 'answers' }, '# My answers\n\nThe ones everybody asks. Keep each to a minute.\n\n## Tell us about yourself\n\n## A time something went wrong\n\n## Why here');
    s.view('Applications board', 'Roles', 'board', { groupBy: 'application', groupOrder: ['Saved', 'Applied', 'Interview', 'Offer', 'No'], cardProps: ['company', 'closes'], columns: ['company', 'application', 'pay', 'closes', 'advert'], template: 'Templates/Notes/Job application.md' });
    s.view('Closing next', 'Roles', 'table', { columns: ['company', 'application', 'closes', 'pay', 'advert'], sort: { prop: 'closes', dir: 'asc' }, template: 'Templates/Notes/Job application.md' });
    return s.files;
  },
};

// ── A party ──
const party: StarterTemplate = {
  id: 'event', name: 'Party or wedding', words: 'Guests, who is coming, suppliers and what it all costs.', folder: 'The big day', open: 'Views/Guests.view.json', group: 'At home',
  props: [choice('coming', [['Asked', 'grey'], ['Yes', 'green'], ['Maybe', 'yellow'], ['No', 'pink']]), choice('meal', [['Anything', 'grey'], ['Vegetarian', 'green'], ['Vegan', 'blue'], ['No gluten', 'orange'], ['Child', 'purple']]), choice('booking', [['Asking', 'grey'], ['Quoted', 'yellow'], ['Booked', 'blue'], ['Paid', 'green']]), { key: 'ring', kind: 'phone' }],
  files(folder, today) {
    const s = shelf(folder);
    s.page('Start here', `The big day\n\nWhat has to happen, and by when.\n\n## To do\n\n- [ ] Book the hall 📅 ${plusDays(today, 7)}\n- [ ] Send the invitations 📅 ${plusDays(today, 21)}\n- [ ] Give the kitchen the numbers 📅 ${plusDays(today, 70)}\n- [ ] Write the speech 📅 ${plusDays(today, 80)}\n`);
    for (const [name, coming, meal, seats] of [['Ava Reed', 'Yes', 'Anything', 2], ['Tom Bradley', 'Yes', 'Vegetarian', 1], ['The Okafors', 'Maybe', 'Child', 4], ['Priya Nair', 'Asked', 'Vegan', 2], ['Uncle Frank', 'No', 'Anything', 0]] as const) s.note(`Guests/${name}`, { coming, seats, meal }, '');
    s.note('Suppliers/The Rowing Shed', { booking: 'Booked', cost: 3200, ring: '02 5550 0110', day: plusDays(today, 90) }, 'Holds ninety. Doors from four, music off at eleven.');
    s.note('Suppliers/Saltbush Catering', { booking: 'Quoted', cost: 5400, ring: '02 5550 0122' }, 'Quote is for eighty. Tasting on a Thursday.');
    s.note('Suppliers/Three-piece band', { booking: 'Asking', cost: 1800, ring: '0491 570 158' }, 'Saw them at the markets.');
    s.view('Guests', 'Guests', 'table', { columns: ['coming', 'seats', 'meal'], summaries: { seats: 'sum' }, sort: { prop: 'coming', dir: 'desc' } });
    s.view('Who is coming', 'Guests', 'board', { groupBy: 'coming', groupOrder: ['Asked', 'Maybe', 'Yes', 'No'], cardProps: ['meal', 'seats'] });
    s.view('Suppliers', 'Suppliers', 'table', { columns: ['booking', 'cost', 'ring', 'day'], summaries: { cost: 'sum' } });
    return s.files;
  },
};

// ── Study ──
const study: StarterTemplate = {
  id: 'study', name: 'Study', words: 'Subjects, what is due, and notes from each class.', folder: 'Study', open: 'Views/What is due.view.json', group: 'Learning and writing',
  props: [choice('work', [['Not started', 'grey'], ['Started', 'yellow'], ['Handed in', 'blue'], ['Marked', 'green']]), { key: 'subject', kind: 'relation' }],
  templates: [
    { name: 'Class notes', text: '---\ntemplate: note\ndescription: One class, with the questions it leaves\nsubject:\nclass: "{{date}}"\n---\n## The main points\n\n## What I did not follow\n\n## To look up\n\n- [ ] \n' },
    { name: 'Assignment', text: '---\ntemplate: note\ndescription: Something to hand in\nwork: Not started\nsubject:\ndue:\nworth:\n---\n## What it asks for\n\n## My plan\n\n## Sources\n' },
  ],
  files(folder, today) {
    const s = shelf(folder);
    s.page('Start here', 'Study\n\nA note for each subject, each class and each thing to hand in. What is due shows it in order, with what it is worth.\n\n```button\nlabel: Notes for a class\ntemplate: Class notes\n```\n\n```button\nlabel: New assignment\ntemplate: Assignment\n```\n');
    s.note('Subjects/Soil and water', { teacher: 'Dr Lena Hart', when: 'Tuesday 10 am' }, 'Room 4.12. Bring boots from week five.');
    s.note('Subjects/Statistics one', { teacher: 'Sam Okafor', when: 'Thursday 2 pm' }, 'Every second week is in the computer lab.');
    s.note('To hand in/Field report', { work: 'Started', subject: '[[Soil and water]]', due: plusDays(today, 12), worth: 30 }, '## What it asks for\n\nTwo thousand words on one site, with three samples.\n\n## Next steps\n\n- [x] Pick the site\n- [ ] Take the samples\n- [ ] First draft');
    s.note('To hand in/Problem set three', { work: 'Not started', subject: '[[Statistics one]]', due: plusDays(today, 5), worth: 10 }, 'Questions 4 and 7 are the hard ones.');
    s.note('To hand in/Problem set two', { work: 'Marked', subject: '[[Statistics one]]', due: plusDays(today, -9), worth: 10, mark: 84 }, 'Lost marks for not showing the working.');
    s.note('Classes/Reading a soil profile', { subject: '[[Soil and water]]', class: plusDays(today, -3) }, '## The main points\n\n- Colour first, then texture\n- ==Mottles mean water has sat there==\n\n## What I did not follow\n\nWhy the pale layer is above the dark one.');
    s.view('What is due', 'To hand in', 'table', { columns: ['due', 'subject', 'work', 'worth', 'mark'], sort: { prop: 'due', dir: 'asc' }, template: 'Templates/Notes/Assignment.md' });
    s.view('Hand in by', 'To hand in', 'calendar', { dateProp: 'due', cardProps: ['subject', 'work'], template: 'Templates/Notes/Assignment.md' });
    s.view('Classes', 'Classes', 'list', { columns: ['subject', 'class'], sort: { prop: 'class', dir: 'desc' }, template: 'Templates/Notes/Class notes.md' });
    return s.files;
  },
};

// ── Training ──
const training: StarterTemplate = {
  id: 'training', name: 'Training log', words: 'Each session on a month, with your minutes added up.', folder: 'Training', open: 'Views/This month.view.json', group: 'At home',
  props: [choice('session', [['Run', 'blue'], ['Weights', 'purple'], ['Swim', 'green'], ['Walk', 'yellow'], ['Rest', 'grey']]), choice('felt', [['Easy', 'green'], ['Good', 'blue'], ['Hard', 'orange']])],
  templates: [{ name: 'Training session', text: '---\ntemplate: note\ndescription: One session\nsession: Run\nday: "{{date}}"\nminutes: 30\nfelt: Good\n---\n## What I did\n\n## Next time\n' }],
  files(folder, today) {
    const s = shelf(folder);
    s.page('Start here', 'Training\n\nOne note a session. Two lines is plenty. The month shows the gaps, the chart shows where the time goes.\n\n```button\nlabel: Log a session\ntemplate: Training session\n```\n');
    for (const [name, session, back, minutes, felt, words] of [['Along the river', 'Run', -1, 34, 'Good', 'Six kilometres. Knee was fine.'], ['Legs and back', 'Weights', -3, 50, 'Hard', 'Up to 60 kg on the last set.'], ['Slow laps', 'Swim', -5, 40, 'Easy', 'A kilometre and a half.'], ['Up the hill and home', 'Walk', -6, 45, 'Easy', 'With the dog.'], ['Hill repeats', 'Run', -8, 28, 'Hard', 'Eight of them. Never again until next week.'], ['Arms', 'Weights', -10, 35, 'Good', 'Short one.']] as const) s.note(`Sessions/${name}`, { session, day: plusDays(today, back), minutes, felt }, words);
    s.view('This month', 'Sessions', 'calendar', { dateProp: 'day', cardProps: ['session', 'minutes'], template: 'Templates/Notes/Training session.md' });
    s.view('Where the time goes', 'Sessions', 'chart', { columns: ['session', 'minutes'], chart: { type: 'bar', by: 'session', measure: 'minutes', agg: 'sum' } as ViewDef['chart'] });
    s.view('Every session', 'Sessions', 'table', { columns: ['day', 'session', 'minutes', 'felt'], sort: { prop: 'day', dir: 'desc' }, summaries: { minutes: 'sum' }, template: 'Templates/Notes/Training session.md' });
    return s.files;
  },
};

// ── A renovation ──
const reno: StarterTemplate = {
  id: 'renovation', name: 'Renovation', words: 'What goes in each room, what was quoted and what it cost.', folder: 'Renovation', open: 'Views/Room by room.view.json', group: 'At home',
  props: [choice('order', [['Choosing', 'grey'], ['Quoted', 'yellow'], ['Ordered', 'blue'], ['Fitted', 'green']]), choice('room', [['Kitchen', 'yellow'], ['Bathroom', 'blue'], ['Outside', 'green'], ['Whole house', 'grey']]), { key: 'link', kind: 'url' }],
  files(folder, today) {
    const s = shelf(folder);
    s.page('Start here', 'The renovation\n\nEverything that goes in is a note, under its room. Quoted and paid add up at the foot of the table.\n\n## Next steps\n\n- [x] Plans agreed\n- [ ] Strip out\n- [ ] Plumbing and wiring\n- [ ] Tiles\n- [ ] Fit out\n- [ ] Paint\n');
    for (const [name, room, order, quote, paid, link, arrives] of [['Stone benchtop', 'Kitchen', 'Ordered', 3400, 1700, 'https://example.com/stone', 24], ['Oven', 'Kitchen', 'Quoted', 1950, 0, 'https://example.com/oven', 0], ['Cupboard doors', 'Kitchen', 'Choosing', 2800, 0, '', 0], ['Wall tiles', 'Bathroom', 'Fitted', 620, 620, 'https://example.com/tiles', -6], ['Shower screen', 'Bathroom', 'Ordered', 880, 440, 'https://example.com/screen', 15]] as const) s.note(`Items/${name}`, { room, order, quote, paid, arrives: arrives ? plusDays(today, arrives) : undefined, link: link || undefined }, '');
    s.note('Decisions', { tags: 'decisions' }, '# Decisions\n\nWhat was agreed, so nobody has to remember.\n\n| Day | What | With |\n| --- | --- | --- |\n| ' + plusDays(today, -14) + ' | Sink stays under the window | Marlow Plumbing |\n| ' + plusDays(today, -6) + ' | Matt white tiles, dark grout | Us |');
    s.view('Room by room', 'Items', 'table', { columns: ['order', 'quote', 'paid', 'arrives'], groupBy: 'room', summaries: { quote: 'sum', paid: 'sum' } });
    s.view('Orders board', 'Items', 'board', { groupBy: 'order', groupOrder: ['Choosing', 'Quoted', 'Ordered', 'Fitted'], cardProps: ['room', 'quote'] });
    return s.files;
  },
};

// ── A book ──
const book: StarterTemplate = {
  id: 'book', name: 'Writing a book', words: 'Chapters on a board, the people in it and the places.', folder: 'The book', open: 'Views/Chapters board.view.json', group: 'Learning and writing',
  props: [choice('draft', [['Idea', 'grey'], ['First draft', 'yellow'], ['Second draft', 'blue'], ['Finished', 'green']])],
  templates: [{ name: 'Chapter', text: '---\ntemplate: note\ndescription: A chapter, with what has to happen in it\ndraft: Idea\nnumber:\ntold by:\n---\n> [!toggle]- What has to happen\n> \n\n' }],
  files(folder) {
    const s = shelf(folder);
    s.page('Start here', 'The book\n\nIn one line: a lighthouse keeper finds letters meant for someone else.\n\nEach chapter is a note. Fold away what has to happen in it, and write underneath.\n\n```button\nlabel: New chapter\ntemplate: Chapter\n```\n');
    for (const [number, name, draft, by, words] of [[1, 'The first letter', 'Second draft', 'Edie', 'The tin was not hidden. That was the part she kept coming back to.'], [2, 'What the tide left', 'First draft', 'Edie', 'By morning the path had gone, and with it any reason to hurry.'], [3, 'Marlowe answers', 'First draft', 'Marlowe', 'He read it standing up, the way you read a bill.'], [4, 'The supply boat', 'Idea', 'Edie', ''], [5, 'Both lamps', 'Idea', 'Marlowe', '']] as const) s.note(`Chapters/${name}`, { draft, number, 'told by': by }, words);
    s.note('People/Edie', { wants: 'To be left alone, until she is', age: 41 }, 'Keeps the light. Counts things when she is worried.');
    s.note('People/Marlowe', { wants: 'An answer', age: 67 }, 'Wrote the letters. Has not been back in thirty years.');
    s.note('Places/The light', { where: 'The far point' }, 'Ninety-one steps. The fourteenth is loose.');
    s.view('Chapters board', 'Chapters', 'board', { groupBy: 'draft', groupOrder: ['Idea', 'First draft', 'Second draft', 'Finished'], cardProps: ['told by'], sort: { prop: 'number', dir: 'asc' }, template: 'Templates/Notes/Chapter.md' });
    s.view('In order', 'Chapters', 'table', { columns: ['number', 'draft', 'told by'], sort: { prop: 'number', dir: 'asc' }, template: 'Templates/Notes/Chapter.md' });
    s.view('People', 'People', 'cards', { columns: ['wants', 'age'] });
    return s.files;
  },
};

// ── A family's week ──
const family: StarterTemplate = {
  id: 'family', name: 'Family week', words: 'Who has to be where, on one month everybody can read.', folder: 'Family', open: 'Views/The month.view.json', group: 'At home',
  props: [choice('for', [['Everyone', 'grey'], ['Mia', 'purple'], ['Jack', 'blue'], ['Mum', 'orange'], ['Dad', 'green']]), { key: 'ring', kind: 'phone' }],
  templates: [{ name: 'Family date', text: '---\ntemplate: note\ndescription: Something somebody has to be at\nfor: Everyone\nday: "{{date}}"\nat:\nring:\n---\n## What to bring\n\n- [ ] \n' }],
  files(folder, today) {
    const s = shelf(folder);
    s.page('Start here', 'The family\n\nAnything somebody has to be at is a note with its day. Change the names under the colours to your own.\n\n```button\nlabel: Add a date\ntemplate: Family date\n```\n\n## Every week\n\n- Bins out on Sunday night\n- Library books back on Wednesday\n');
    for (const [name, who, on, at, ring, words] of [['Swimming carnival', 'Mia', 4, '9 am', '', 'Bring:\n\n- Towel\n- Sunscreen\n- House shirt'], ['Dentist', 'Jack', 2, '3.40 pm', '02 5550 0144', 'Leave school at three.'], ['Car service', 'Dad', 6, '8 am', '02 5550 0171', 'They have a loan car.'], ['Dinner at Nan’s', 'Everyone', 8, '5 pm', '', 'We are bringing the salad.'], ['Parent and teacher night', 'Mum', 11, '6.15 pm', '', 'Room 12, then the library.']] as const) s.note(`Dates/${name}`, { for: who, day: plusDays(today, on), at, ring: ring || undefined }, words);
    s.note('People/Mia', { shoes: 'Size 4', doctor: 'Fernhill Clinic', ring: '02 5550 0133' }, 'Allergic to cashews. Reading group on Mondays.');
    s.note('People/Jack', { shoes: 'Size 12, child', doctor: 'Fernhill Clinic', ring: '02 5550 0133' }, 'Will eat anything except peas.');
    s.view('The month', 'Dates', 'calendar', { dateProp: 'day', cardProps: ['for', 'at'], template: 'Templates/Notes/Family date.md' });
    s.view('Coming up', 'Dates', 'table', { columns: ['day', 'at', 'for', 'ring'], sort: { prop: 'day', dir: 'asc' }, template: 'Templates/Notes/Family date.md' });
    s.view('Everyone’s details', 'People', 'cards', { columns: ['shoes', 'doctor', 'ring'] });
    return s.files;
  },
};

export const EVERYDAY_SETS: StarterTemplate[] = [home, family, party, reno, training, study, book, jobs];
