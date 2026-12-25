// What the Clients page counts and draws: a date ticked on its client's page is done everywhere, one that goes by without
// its tick is late only once ticking has begun, and the months they are drawn over hold nothing that isn't known.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const C = await load('src/shared/client-practice.ts');
const Y = await load('src/shared/client-year.ts');
const TODAY = '2026-12-22';

const table = (...rows) => `## Entities\n\n| Name | ABN | Type | GST | BAS | Return |\n| --- | --- | --- | --- | --- | --- |\n${rows.join('\n')}\n`;
const client = (name, content = '', props = {}) => C.readClient({ path: `Clients/${name}.md`, title: name, props: { lodges: 'Tax agent', ...props }, content });
const quarterly = (name) => table(`| ${name} | | Company | Registered | Quarterly | 15 May |`);
const todo = (...lines) => `\n## To do\n\n${lines.join('\n')}\n`;
const NOVEMBER = 'IAS for November 2026';

test('a date is done when its own task is ticked on the client’s page, and nothing else that names it counts', () => {
  const d = { what: NOVEMBER, entity: '' };
  for (const line of [NOVEMBER, `${NOVEMBER} ✅ 2026-12-18`, `${NOVEMBER} 📅 2026-12-21 ✅ 2026-12-18`, `${NOVEMBER} — Leo Marsh`, 'ias for november 2026.']) assert.ok(C.isDateTask(line, d), line);
  for (const line of [`Ask Jess about the ${NOVEMBER}`, `${NOVEMBER} and its payment`, 'IAS for November 20261', 'IAS for October 2026']) assert.ok(!C.isDateTask(line, d), line);
  const [trust, own] = ['Lee Trust', 'Sam Lee'].map((entity) => ({ what: 'Quarterly BAS for October to December 2026', entity }));
  assert.ok(C.isDateTask('Quarterly BAS for October to December 2026 (Lee Trust) ✅ 2027-02-20', trust));
  assert.ok(!C.isDateTask('Quarterly BAS for October to December 2026 (Lee Trust) ✅ 2027-02-20', own), 'one entity’s tick is not the other’s');
  assert.ok(C.isDateTask('Quarterly BAS for October to December 2026 ✅ 2027-02-20', trust), 'ticked while there was one entity');
});

test('a ticked date leaves what is next, what is due across clients and what the assistant is told', () => {
  const props = { ias: 'Monthly' };
  const open = client('Open Co', quarterly('Open Co'), props);
  const done = client('Done Co', quarterly('Done Co') + todo(`- [x] ${NOVEMBER} ✅ 2026-12-18`), props);
  assert.equal(C.nextDeadline(open, '2026-12-10').what, NOVEMBER);
  assert.equal(C.nextDeadline(done, '2026-12-10').what, 'IAS for December 2026');
  assert.deepEqual(C.deadlinesAcross([open, done], '2026-12-10', 14).map((d) => d.client), ['Open Co']);
  assert.doesNotMatch(C.clientFactsWords(done, '2026-12-10'), /November 2026/);
  assert.equal(C.clientDeadlines(done).find((d) => d.what === NOVEMBER).done, '2026-12-18', 'it is still there, with its day');
  const bare = client('Bare Co', quarterly('Bare Co') + todo(`- [x] ${NOVEMBER}`), props);
  assert.equal(C.clientDeadlines(bare).find((d) => d.what === NOVEMBER).done, 'Yes', 'a tick with no day');
});

test('one that went by is late only from the first tick on; before that nothing is said of it', () => {
  const props = { ias: 'Monthly' };
  const a = client('A Co', quarterly('A Co'), props);
  const b = client('B Co', quarterly('B Co') + todo(`- [x] ${NOVEMBER} ✅ 2026-12-18`), props);
  const stands = (clients, name, what) => Y.clientDates(clients, TODAY, Y.tickedSince(clients)).find((d) => d.client.name === name && d.what === what).is;
  assert.equal(Y.tickedSince([a]), null);
  assert.equal(stands([a], 'A Co', NOVEMBER), 'past', 'nobody here ticks dates yet');
  assert.equal(Y.tickedSince([a, b]), '2026-12-18');
  assert.equal(stands([a, b], 'A Co', NOVEMBER), 'late', 'due on the 21st, after the first tick, and not ticked');
  const c = client('C Co', quarterly('C Co') + todo(`- [x] ${NOVEMBER} 📅 2026-12-21`), props);
  assert.equal(Y.tickedSince([c]), '2026-12-21', 'a tick with no day counts from when it was due');
  assert.equal(stands([a, b], 'A Co', 'IAS for October 2026'), 'past', 'from before the first tick');
  assert.equal(stands([a, b], 'B Co', NOVEMBER), 'done');
  assert.equal(stands([a, b], 'B Co', 'IAS for December 2026'), 'ahead');
  assert.equal(Y.clientDates([a], '2027-01-10', null).find((d) => d.what === 'IAS for December 2026').is, 'soon');
});

test('the months drawn start at this one, or the first with something known, and end after the last date', () => {
  const a = client('A Co', quarterly('A Co'), { ias: 'Monthly' });
  const over = (clients) => Y.monthsOver(Y.clientDates(clients, TODAY, Y.tickedSince(clients)), TODAY);
  assert.deepEqual(over([a]), { from: '2026-12-01', to: '2027-09-01' });
  const b = client('B Co', quarterly('B Co') + todo('- [x] IAS for September 2026 ✅ 2026-10-19'), { ias: 'Monthly' });
  assert.equal(over([a, b]).from, '2026-10-01');
  const none = client('None Co', table('| None Co | | Partnership | | None | |'));
  assert.equal(over([none]), null, 'nothing to draw');
});

test('a client’s dates by kind: the next due first, each with a plain name', () => {
  const c = client('Family', table('| Lee Trust | | Trust | Registered | Quarterly | 31 January |', '| Sam Lee | | Individual | | None | 31 March |'), { payroll: 'Yes' });
  const kinds = Y.dateKinds(Y.clientDates([c], TODAY, null));
  assert.deepEqual(kinds.map((k) => [k.name, k.entity, k.next.date]), [
    ['Trust tax return', 'Lee Trust', '2027-02-01'],
    ['Quarterly BAS', 'Lee Trust', '2027-03-02'],
    ['Tax return', 'Sam Lee', '2027-03-31'],
    ['STP finalisation', 'Family', '2027-07-14'],
  ]);
  assert.deepEqual(['ias', 'bas-monthly', 'bas-quarterly', 'payg-notice', 'super', 'stp', 'fbt', 'tpar', 'return-company', 'return-individual'].map(Y.seldom), [1, 1, 2, 2, 2, 3, 3, 3, 3, 3]);
});

test('a date is kept as a plain task, and reads back as itself', () => {
  const c = client('A Co', quarterly('A Co'), { ias: 'Monthly' });
  const d = C.clientDeadlines(c).find((x) => x.what === NOVEMBER);
  assert.equal(Y.dateLine(d), `- [ ] ${NOVEMBER} 📅 2026-12-21`);
  assert.equal(Y.dateLine(d, '2026-12-18'), `- [x] ${NOVEMBER} ✅ 2026-12-18`);
  assert.ok(C.isDateTask(Y.dateLine(d).slice(6), d));
  const after = client('A Co', quarterly('A Co') + todo(Y.dateLine(d, '2026-12-18')), { ias: 'Monthly' });
  assert.equal(C.clientDeadlines(after).find((x) => x.what === NOVEMBER).done, '2026-12-18');
});

test('names as people say them, papers longest asked first, letters by how far they are', () => {
  assert.deepEqual(['Harbour Bakery Pty Ltd', 'Kestrel Freight Pty. Ltd.', 'Acme Limited', 'Northside Dental Trust', 'Ltd'].map(Y.saidName), ['Harbour Bakery', 'Kestrel Freight', 'Acme', 'Northside Dental Trust', 'Ltd']);
  const papers = '\n## Documents\n\n| Document | Asked | Received |\n| --- | --- | --- |\n| Loan | | |\n| Bank | 2026-12-04 | |\n| Wages | 2026-12-01 | |\n| Rent | 2026-11-01 | 2026-11-09 |\n';
  assert.deepEqual(Y.papersWaiting(client('A Co', papers)).map((r) => r.name), ['Wages', 'Bank', 'Loan']);
  const rows = ['Signed', '', 'To send', 'sent'].map((engagement, i) => C.clientRow(client(`${i}`, quarterly('x'), { engagement }), TODAY, 0));
  assert.deepEqual(rows.map((r) => r.letter), [2, null, 0, 1]);
  assert.deepEqual(C.sortClientRows(rows, 'letter').map((r) => r.name), ['2', '3', '0', '1'], 'to send first; one that isn’t said goes last');
});
