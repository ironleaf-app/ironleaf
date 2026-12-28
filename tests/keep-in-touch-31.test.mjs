// node --test tests/keep-in-touch-31.test.mjs — keep in touch and contacts in (3.1 wave C, 9 Dec 2026;
// src/shared/keep-in-touch.ts, src/shared/vcard.ts): cadences read as people write them, who is due a contact and the
// line Today says, a meeting coming up keeps someone off the list, birthdays and anniversaries in the next fortnight
// (29 February too), vCard files read (folded lines, quoted-printable, 2.1/3.0/4.0 days), the import matched against
// People by email then name with nothing doubled, a new page's words, and vCard out read back in. Made-up people only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-kit-'));
let K;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/keep-in-touch.ts'))};\nexport * from ${JSON.stringify(path.join(root, 'src/shared/vcard.ts'))};\nexport { longWords } from ${JSON.stringify(path.join(root, 'src/shared/contact-beat.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'kit.mjs'), format: 'esm' }, logLevel: 'silent' });
  K = await import(pathToFileURL(path.join(work, 'kit.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('cadences read as people write them', () => {
  assert.equal(K.cadenceDays('every 6 weeks'), 42);
  assert.equal(K.cadenceDays('2 months'), 61);
  assert.equal(K.cadenceDays('monthly'), 30);
  assert.equal(K.cadenceDays('quarterly'), 91);
  assert.equal(K.cadenceDays('every fortnight'), 14);
  assert.equal(K.cadenceDays('a year'), 365);
  assert.equal(K.cadenceDays(4), 28, 'a bare number is weeks');
  assert.equal(K.cadenceDays('off'), null);
  assert.equal(K.cadenceDays('whenever'), null);
  assert.equal(K.cadenceOf({ 'Keep in touch': 'every 2 weeks' }), 14);
  assert.equal(K.cadenceWords(42), 'every 6 weeks');
  assert.equal(K.cadenceWords(61), 'every 2 months');
  assert.equal(K.longWords(49), '7 weeks');
  assert.equal(K.longWords(5), '5 days');
  assert.equal(K.longWords(120), '4 months');
});

test('who is due a contact, and the line Today says', () => {
  const people = [
    { id: 'a', name: 'Ana Ruiz', path: 'People/Ana Ruiz.md', props: { 'keep in touch': 'every 6 weeks' }, lastContact: { date: '2026-10-21', what: 'Quarterly review', id: 'm1' } },
    { id: 'b', name: 'Ben Ode', path: 'People/Ben Ode.md', props: { 'keep in touch': 'every 6 weeks' }, lastContact: { date: '2026-11-30', what: 'Lunch' } },
    { id: 'c', name: 'Cal Wu', path: 'People/Cal Wu.md', props: { 'keep in touch': 'monthly' }, lastContact: { date: '2026-09-01', what: 'Call' }, nextMeeting: { date: '2026-12-12', title: 'Catch-up' } },
    { id: 'd', name: 'Dee Lo', path: 'People/Dee Lo.md', props: { 'keep in touch': 'monthly' }, notes: [{ title: '2026-10-01', path: 'Daily/2026-10-01.md', date: '2026-10-01' }] },
    { id: 'e', name: 'Eve Ng', path: 'People/Eve Ng.md', props: { 'keep in touch': 'every 2 weeks' } },
    { id: 'f', name: 'Fay Ito', path: 'People/Fay Ito.md', props: {}, lastContact: { date: '2020-01-01', what: 'Old' } },
    { id: 'g', name: 'Gus Ma', path: 'People/Gus Ma.md', props: { 'keep in touch': 'every 2 weeks', 'last contact': '2026-11-01' }, lastContact: { date: '2026-11-01', what: 'In touch' } },
  ];
  const due = K.dueToTouch(people, '2026-12-09');
  assert.deepEqual(due.map((d) => d.name), ['Dee Lo', 'Gus Ma', 'Eve Ng', 'Ana Ruiz'], 'longest overdue first; recent, no-cadence and meeting-soon people left out');
  assert.equal(due.find((d) => d.id === 'a').line, 'You haven’t met Ana Ruiz in 7 weeks.');
  assert.equal(due.find((d) => d.id === 'd').line, 'Dee Lo last came up 10 weeks ago.');
  assert.equal(due.find((d) => d.id === 'e').line, 'No contact with Eve Ng noted yet.');
  assert.equal(due.find((d) => d.id === 'g').line, 'You haven’t been in touch with Gus Ma in 5 weeks.');
  assert.equal(due.find((d) => d.id === 'a').everyWords, 'every 6 weeks');
});

test('birthdays and anniversaries in the next fortnight, ages and years when known', () => {
  const people = [
    { name: 'Ana Ruiz', path: 'a.md', props: { birthday: '1990-12-09' } },
    { name: 'Ben Ode', path: 'b.md', props: { born: '--12-20' } },
    { name: 'Cal Wu', path: 'c.md', props: { anniversary: '2016-12-11' } },
    { name: 'Dee Lo', path: 'd.md', props: { birthday: '1980-12-30' } },
    { name: 'Eve Ng', path: 'e.md', props: { birthday: new Date(Date.UTC(1985, 11, 10)) } },
  ];
  const out = K.datesAhead(people, '2026-12-09', 14);
  assert.deepEqual(out.map((d) => d.line), ['Ana Ruiz’s birthday today (36)', 'Eve Ng’s birthday tomorrow (41)', 'Cal Wu’s anniversary in 2 days (10 years)', 'Ben Ode’s birthday in 11 days']);
  const leap = K.datesAhead([{ name: 'Lea', props: { birthday: '2000-02-29' } }], '2027-02-20', 14);
  assert.equal(leap[0].day, '2027-02-28');
  const wrap = K.datesAhead([{ name: 'Nia', props: { birthday: '1999-01-03' } }], '2026-12-28', 14);
  assert.equal(wrap[0].day, '2027-01-03', 'a birthday early next year shows late this year');
});

const VCF = [
  'BEGIN:VCARD',
  'VERSION:3.0',
  'FN:Ana Ruiz',
  'N:Ruiz;Ana;;;',
  'EMAIL;TYPE=INTERNET:Ana@Example.org',
  'TEL;TYPE=CELL:+61 400 000 001',
  'ORG:Bright Fields;Design',
  'TITLE:Lead designer',
  'BDAY:1990-12-09',
  'NOTE:Met at the spring fair.\\nLikes long walks\\, and tea.',
  'END:VCARD',
  'BEGIN:VCARD',
  'VERSION:2.1',
  'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=C3=B6rg;;;',
  'EMAIL:jorg@example.net',
  'BDAY:19750412',
  'X-ANNIVERSARY:2001-06-02',
  'END:VCARD',
  'BEGIN:VCARD',
  'VERSION:4.0',
  'FN:Ben Ode',
  'EMAIL:ben@example.com',
  'BDAY:--0315',
  'ADR;TYPE=home:;;12 Long Road;Smalltown;;1234;',
  ' Nowhere',
  'END:VCARD',
  'BEGIN:VCARD',
  'VERSION:3.0',
  'FN:Ana Ruiz',
  'EMAIL:ana.home@example.org',
  'END:VCARD',
  'BEGIN:VCARD',
  'END:VCARD',
].join('\r\n');

test('vCard files read: names, emails, days, folded lines, quoted-printable and escapes', () => {
  const list = K.parseVcards(VCF);
  assert.equal(list.length, 4, 'an empty card is left out');
  assert.equal(list[0].name, 'Ana Ruiz');
  assert.deepEqual(list[0].emails, ['ana@example.org']);
  assert.equal(list[0].org, 'Bright Fields, Design');
  assert.equal(list[0].role, 'Lead designer');
  assert.equal(list[0].birthday, '1990-12-09');
  assert.equal(list[0].note, 'Met at the spring fair.\nLikes long walks, and tea.');
  assert.equal(list[1].name, 'Jörg Müller');
  assert.equal(list[1].birthday, '1975-04-12');
  assert.equal(list[1].anniversary, '2001-06-02');
  assert.equal(list[2].birthday, '--03-15');
  assert.ok(list[2].address.includes('Nowhere'), 'a folded line carries on');
  assert.equal(K.vcardDay('2026-13-01'), null);
});

test('the import: matched by email, then name; nothing doubled; only missing details added', () => {
  const known = [
    { path: 'People/Ben Ode.md', name: 'Ben Ode', emails: [], props: { phone: '0400 111 222' } },
    { path: 'People/Ana R.md', name: 'Ana R', emails: ['ana@example.org'], props: { email: 'ana@example.org', org: 'Somewhere', birthday: '1990-12-09' } },
  ];
  const plan = K.planImport(K.parseVcards(VCF), known);
  assert.deepEqual(plan.make.map((c) => c.name), ['Jörg Müller']);
  const ana = plan.update.find((u) => u.path === 'People/Ana R.md');
  assert.deepEqual(Object.keys(ana.add).sort(), ['phone', 'role'], 'org and birthday were there already; the email matched');
  const ben = plan.update.find((u) => u.path === 'People/Ben Ode.md');
  assert.deepEqual(Object.keys(ben.add).sort(), ['address', 'birthday', 'email']);
  assert.equal(K.planWords(plan), '1 new person, 2 get new details.');
  const fresh = K.planImport(K.parseVcards(VCF), []);
  assert.equal(fresh.make.length, 3, 'the two Ana Ruiz cards become one');
  assert.deepEqual(fresh.make[0].emails, ['ana@example.org', 'ana.home@example.org']);
});

test('a new People page from a contact, and vCard out read back in', () => {
  const [ana] = K.parseVcards(VCF);
  const text = K.contactNoteText(ana);
  assert.match(text, /^---\ntype: person\nemail: ana@example.org\nphone: "\+61 400 000 001"\norg: Bright Fields, Design\nrole: Lead designer\nbirthday: 1990-12-09\n---\n# Ana Ruiz\n/);
  assert.match(text, /## About\n\nMet at the spring fair\./);
  const back = K.parseVcards(K.toVcards(K.parseVcards(VCF)));
  assert.deepEqual(back.map((c) => c.name), ['Ana Ruiz', 'Jörg Müller', 'Ben Ode', 'Ana Ruiz']);
  assert.equal(back[0].note, 'Met at the spring fair.\nLikes long walks, and tea.');
  assert.equal(back[1].anniversary, '2001-06-02');
});
