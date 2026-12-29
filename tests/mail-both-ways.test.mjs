// An email is one thing however its note was made: the fields the app brings one in with (email_from), or from, to and date as a
// person writes them. Every part that reads letters must say the same of both.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';
import { iso, library } from './noticed-kit.mjs';

const { emailNoteText, mailOf, namesIn } = await load('src/shared/email-note.ts');
const { mailEnds } = await load('src/shared/heap/mail.ts');

const words = (n) => { const d = new Date(`${iso(n)}T12:00:00`); return `${d.getDate()} ${d.toLocaleDateString('en-AU', { month: 'long' })} ${d.getFullYear()}`; };
/** [from, to, days from today, subject, words] */
const MAIL = [
  ['Dana Pike <dana@example.com>', 'Sam Rivers <sam@example.com>', -420, 'Boat insurance', 'Your premium is now $1,000 a year.'],
  ['Dana Pike <dana@example.com>', 'Sam Rivers <sam@example.com>', -215, 'Boat insurance', 'Your premium is now $1,080 a year.'],
  ['Dana Pike <dana@example.com>', 'Sam Rivers <sam@example.com>', -10, 'Boat insurance', 'Your premium is now $1,200 a year.'],
  ['Tideline Maps <hello@example.com>', 'Sam Rivers <sam@example.com>', -9, 'Welcome', `Your free trial ends on ${words(5)}. After that your card is charged $14 a month.`],
  ['Mia Tran <mia@example.com>', 'Sam Rivers <sam@example.com>', -2, 'The beds', 'Hi Sam,\n\nCan you send me the plan for the beds?\n\nMia'],
  ['Ola Berg <ola@example.com>', 'Sam Rivers <sam@example.com>', -1, 'Thank you', 'Hi Sam,\n\nThank you so much for the shed, I love how it came out.\n\nOla'],
  ['Sam Rivers <sam@example.com>', 'Tom Bell <tom@example.com>', -3, 'Paint', 'Hi Tom,\n\nI will send you the paint colours on Friday.\n\nSam'],
];
const byHand = ([from, to, day, subject, body]) => `---\ntype: email\nfrom: "${from}"\nto: "${to}"\ndate: ${iso(day)}\nsubject: ${subject}\n---\n# ${subject}\n\n${body}\n`;
const broughtIn = ([from, to, day, subject, body], i) => emailNoteText({ from, to, cc: '', date: new Date(`${iso(day)}T11:20:00`).toString().replace(/ \(.*/, ''), id: `<${i}@example.com>`, subject, words: body, files: [] });
const PEOPLE = Object.fromEntries(['Dana Pike', 'Mia Tran', 'Ola Berg', 'Tom Bell'].map((n) => [`People/${n}.md`, `---\ntype: person\nemail: ${n.split(' ')[0].toLowerCase()}@example.com\n---\n# ${n}\n`]));

test('every part says the same of an email brought in and of one written down', async () => {
  const said = [];
  for (const make of [byHand, broughtIn]) {
    const l = await library({ ...PEOPLE, ...Object.fromEntries(MAIL.map((m, i) => [`Mail/${i}.md`, make(m, i)])) });
    try {
      const of = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'line' || k === 'text' || k === 'props' ? undefined : x)));
      said.push(of({ all: await l.found(), week: await l.call('noticed:ask', 'week', ''), well: await l.call('noticed:ask', 'well', '') }));
    } finally { l.close(); }
  }
  assert.ok(said[0].all.length >= 2, 'the letters have something to say');
  assert.match(JSON.stringify(said[0].week), /Mia/);
  assert.match(JSON.stringify(said[0].well), /Ola/);
  assert.deepEqual(said[1], said[0]);
});

test('who, to whom and the day are read from either, and a card names an address', () => {
  const day = iso(-2);
  assert.deepEqual(mailOf({ from: 'Mia Tran <mia@example.com>', to: 'Sam', date: day }), { from: 'Mia Tran <mia@example.com>', to: 'Sam', day });
  assert.deepEqual(mailOf({ email_from: 'Mia Tran <mia@example.com>', email_to: 'Sam', email_date: `${day}T09:00:00` }), { from: 'Mia Tran <mia@example.com>', to: 'Sam', day });
  assert.deepEqual(namesIn(mailOf({ email_from: 'mia@example.com', sender: '[[People/Mia Tran]]' }).from), ['Mia Tran']);
  assert.deepEqual(namesIn(mailOf({ email_from: 'mia@example.com' }).from), []);
  assert.deepEqual(mailOf({ email_date: 'whenever' }), { from: '', to: '', day: null });
  assert.deepEqual(mailOf(undefined), { from: '', to: '', day: null });
  assert.equal(mailEnds({ email_from: 'Mia', email_date: day }).day, day);
});

test('a name with a mark in it ends where it ends', () => {
  assert.deepEqual(namesIn("Pat O'Brien <pat@example.com>, Jo Lee <jo@example.com>"), ["Pat O'Brien", 'Jo Lee']);
  assert.deepEqual(namesIn('"Park, June" <june@example.com>; Jo'), ['Park, June', 'Jo']);
});
