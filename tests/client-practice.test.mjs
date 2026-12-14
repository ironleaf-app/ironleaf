// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/client-practice.test.mjs: the 4.0 client practice kit (src/shared/ato-dates.ts,
// src/shared/client-practice.ts, src/shared/setups/starter-firm.ts). The 2026-27 ATO and super dates as checked on
// ato.gov.au, the weekend and whole-state public holiday rule, each client's deadlines from its settings, the document
// chase and its email, the Clients view's rows and sorting, the Client note type, and the starter firm. Fails without
// each change.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-client-practice-'));
let D; // src/shared/ato-dates.ts
let C; // src/shared/client-practice.ts
let T; // src/shared/note-types.ts
let B; // src/shared/biz-setups.ts
let F; // src/shared/frontmatter.ts
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['shared/ato-dates', 'shared/client-practice', 'shared/note-types', 'shared/biz-setups', 'shared/frontmatter'].map((m, i) => `export * as m${i} from ${JSON.stringify(path.join(root, 'src', `${m}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 't.mjs'), format: 'esm' }, logLevel: 'silent' });
  const all = await import(pathToFileURL(path.join(work, 't.mjs')).href);
  [D, C, T, B, F] = [all.m0, all.m1, all.m2, all.m3, all.m4];
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-12-14';
const byId = (id) => D.ATO_DATES_2026_27.find((d) => d.id === id);

test('the 2026-27 dates are the ones the ATO lists, each with its ato.gov.au page', () => {
  // Quarterly activity statements: original dates and the registered agent lodgment program dates.
  assert.equal(byId('bas-q-2025-26-q4-self').listed, '2026-07-28');
  assert.equal(byId('bas-q-2025-26-q4-agent').listed, '2026-08-25');
  assert.equal(byId('bas-q-2026-27-q1-self').listed, '2026-10-28');
  assert.equal(byId('bas-q-2026-27-q1-agent').listed, '2026-11-25');
  assert.equal(byId('bas-q-2026-27-q2-self').listed, '2027-02-28');
  assert.equal(byId('bas-q-2026-27-q2-agent').listed, '2027-02-28', 'quarter 2 has no agent concession');
  assert.equal(byId('bas-q-2026-27-q3-self').listed, '2027-04-28');
  assert.equal(byId('bas-q-2026-27-q3-agent').listed, '2027-05-26');
  assert.equal(byId('bas-q-2026-27-q4-self').listed, '2027-07-28');
  assert.equal(byId('bas-q-2026-27-q4-agent').listed, '2027-08-25');
  // Monthly: the 21st of the next month; December's agent-lodged monthly BAS is 21 February.
  assert.equal(byId('bas-m-2026-10-self').listed, '2026-11-21');
  assert.equal(byId('bas-m-2026-12-self').listed, '2027-01-21');
  assert.equal(byId('bas-m-2026-12-agent').listed, '2027-02-21');
  assert.equal(byId('ias-2026-12').listed, '2027-01-21', 'no December concession is claimed for an IAS');
  assert.equal(byId('ias-2026-06').listed, '2026-07-21');
  assert.equal(byId('ias-2027-07').listed, '2027-08-21');
  // PAYG instalment notices keep the original quarterly dates.
  assert.equal(byId('payg-2026-27-q1').listed, '2026-10-28');
  // Tax returns through the lodgment program, and without an agent.
  assert.equal(byId('ret-co-outstanding').listed, '2026-10-31');
  assert.equal(byId('ret-co-large-taxable').listed, '2027-01-31');
  assert.equal(byId('ret-co-large-non-taxable').listed, '2027-02-28');
  assert.equal(byId('ret-co-over-2m').listed, '2027-03-31');
  assert.equal(byId('ret-co-remaining').listed, '2027-05-15');
  assert.equal(byId('ret-ind-liability-20k').listed, '2027-03-31');
  assert.equal(byId('ret-ind-remaining').listed, '2027-05-15');
  assert.equal(byId('ret-ind-self').listed, '2026-10-31');
  // FBT, TPAR, STP finalisation and the last quarterly super guarantee.
  assert.equal(byId('fbt-2027-agent').listed, '2027-06-25');
  assert.equal(byId('fbt-2027-self').listed, '2027-05-21');
  assert.equal(byId('tpar-2026').listed, '2026-08-28');
  assert.equal(byId('tpar-2027').listed, '2027-08-28');
  assert.equal(byId('stp-2026').listed, '2026-07-14');
  assert.equal(byId('stp-2027').listed, '2027-07-14');
  assert.equal(byId('sg-2025-26-q4').listed, '2026-07-28');
  for (const d of D.ATO_DATES_2026_27) {
    assert.match(d.source, /^https:\/\/www\.ato\.gov\.au\//, `${d.id} names its ato.gov.au page`);
    assert.ok(d.listed >= '2026-07-01' && d.listed <= '2027-08-31', `${d.id} is in the year`);
  }
  assert.equal(new Set(D.ATO_DATES_2026_27.map((d) => d.id)).size, D.ATO_DATES_2026_27.length, 'each date is its own');
  // No penalty concession dressed as a due date.
  assert.ok(!D.ATO_DATES_2026_27.some((d) => d.listed === '2027-06-05'), 'the 5 June concession is not a due date');
  // Every source page is named once in a comment beside its group.
  const src = read('src/shared/ato-dates.ts');
  for (const url of new Set(D.ATO_DATES_2026_27.map((d) => d.source))) assert.ok(src.includes(url), `${url} is in the file`);
});

test('Payday Super from 1 July 2026: within 7 business days of payday, 20 for a new employee', () => {
  assert.equal(D.PAYDAY_SUPER.starts, '2026-07-01');
  assert.equal(D.PAYDAY_SUPER.businessDays, 7);
  assert.equal(D.PAYDAY_SUPER.newEmployeeBusinessDays, 20);
  assert.match(D.PAYDAY_SUPER.words, /7 business days/);
  assert.match(D.PAYDAY_SUPER.source, /payday-super/);
  // After 30 June 2026 there is no quarterly super date.
  assert.ok(!D.ATO_DATES_2026_27.some((d) => d.kind === 'super' && d.listed > '2026-07-28'), 'no quarterly super after the changeover');
});

test('a date on a weekend or a whole-state public holiday moves to the next business day', () => {
  assert.equal(D.dueDay('2026-10-28'), '2026-10-28', 'a Wednesday stays');
  assert.equal(D.dueDay('2026-11-21'), '2026-11-23', 'Saturday to Monday');
  assert.equal(D.dueDay('2026-10-31'), '2026-11-02', 'Tasmania’s part-state Recreation Day does not count');
  assert.equal(D.dueDay('2027-05-15'), '2027-05-17');
  // Sunday 28 February 2027: Monday 1 March is Labour Day across Western Australia, so everyone gets Tuesday.
  assert.equal(D.dueDay('2027-02-28'), '2027-03-02');
  assert.equal(D.dueDay('2027-08-28'), '2027-08-30');
  assert.equal(D.dueDay('2027-01-31'), '2027-02-01');
  assert.ok(D.isWeekend('2027-02-21') && !D.isWeekend('2027-02-22'));
});

const note = (name, props, body) => ({ path: `Accounts/Clients/${name}.md`, title: name, props, content: body });
const TABLE = (rows) => `## Entities\n\n| Name | ABN | Type | GST | BAS | Return |\n| --- | --- | --- | --- | --- | --- |\n${rows.join('\n')}\n`;

test('each client’s deadlines come from its settings', () => {
  // A quarterly BAS lodged through an agent gets the concession dates; lodged by the business, the original dates.
  const agent = C.readClient(note('Agent Co', { type: 'client', lodges: 'Tax agent' }, TABLE(['| Agent Co | | Company | Registered | Quarterly | 15 May |'])));
  const self = C.readClient(note('Self Co', { type: 'client', lodges: 'Self' }, TABLE(['| Self Co | | Company | Registered | Quarterly | |'])));
  const bas = (c) => C.clientDeadlines(c, '2026-07-01', '2027-08-31').filter((d) => d.kind === 'bas-quarterly').map((d) => d.date);
  assert.deepEqual(bas(agent), ['2026-08-25', '2026-11-25', '2027-03-02', '2027-05-26', '2027-08-25']);
  assert.deepEqual(bas(self), ['2026-07-28', '2026-10-28', '2027-03-02', '2027-04-28', '2027-07-28']);
  // The company return by its lodgment program group; a company lodging itself gets none (not confirmed).
  assert.deepEqual(C.clientDeadlines(agent).filter((d) => d.kind === 'return-company').map((d) => d.listed), ['2027-05-15']);
  assert.equal(C.clientDeadlines(self).filter((d) => d.kind === 'return-company').length, 0);
  // Monthly BAS: twelve-plus monthly dates, December's on 21 February (moved to Monday 22 February).
  const monthly = C.readClient(note('Monthly Co', { lodges: 'Tax agent' }, TABLE(['| Monthly Co | | Company | Registered | Monthly | 31 March |'])));
  const m = C.clientDeadlines(monthly).filter((d) => d.kind === 'bas-monthly');
  assert.equal(m.length, 14);
  assert.ok(m.some((d) => d.listed === '2027-02-21' && d.date === '2027-02-22' && /December 2026/.test(d.what)));
  assert.ok(C.clientDeadlines(monthly).some((d) => d.id.startsWith('ret-co-over-2m')), 'a company in the 31 March group');
  // Payroll, IAS, PAYG by notice, FBT and TPAR switch their dates on.
  const busy = C.readClient(note('Busy Co', { lodges: 'Tax agent', payroll: 'Yes', ias: 'Monthly', payg: 'By notice', fbt: 'Yes', tpar: 'Yes' }, TABLE(['| Busy Co | | Company | Registered | Quarterly | 15 May |'])));
  const kinds = new Set(C.clientDeadlines(busy).map((d) => d.kind));
  for (const k of ['ias', 'payg-notice', 'stp', 'super', 'fbt', 'tpar']) assert.ok(kinds.has(k), `${k} from its setting`);
  assert.ok(C.clientDeadlines(busy).some((d) => d.kind === 'fbt' && d.listed === '2027-06-25'), 'FBT through an agent: 25 June');
  assert.ok(!new Set(C.clientDeadlines(agent).map((d) => d.kind)).has('stp'), 'no payroll, no STP');
  assert.match(C.paydaySuperWords(busy), /7 business days/);
  // A monthly BAS already covers withholding: no IAS beside it.
  const monthlyIas = C.readClient(note('Mixed', { ias: 'Monthly' }, TABLE(['| Mixed | | Company | Registered | Monthly | |'])));
  assert.ok(!C.clientDeadlines(monthlyIas).some((d) => d.kind === 'ias'));
  // Individuals: 31 March means a $20,000 tax liability; a trust's 31 January is the large trust date.
  const family = C.readClient(note('Family', { lodges: 'Tax agent' }, TABLE(['| Family Trust | | Trust | Registered | Quarterly | 31 January |', '| Sam Lee | | Individual | | None | 31 March |'])));
  const rets = C.clientDeadlines(family).filter((d) => d.kind === 'return-individual');
  assert.deepEqual(rets.map((d) => [d.entity, d.listed]), [['Family Trust', '2027-01-31'], ['Sam Lee', '2027-03-31']]);
  // Partnerships and SMSFs: no return date the kit could confirm.
  const p = C.readClient(note('Partners', {}, TABLE(['| Partners | | Partnership | Registered | Quarterly | |'])));
  assert.ok(!C.clientDeadlines(p).some((d) => d.kind.startsWith('return')));
  // An older client note (properties only) still reads as one entity.
  const old = C.readClient(note('Old Note Pty Ltd', { type: 'client', entity: 'Company', bas: 'Quarterly' }, '# Old Note Pty Ltd\n'));
  assert.equal(old.entities.length, 1);
  assert.equal(old.entities[0].name, 'Old Note Pty Ltd');
  assert.equal(C.nextDeadline(old, TODAY).date, '2027-03-02');
  // The range and the next one.
  assert.ok(C.clientDeadlines(busy, TODAY, '2026-12-31').every((d) => d.date >= TODAY && d.date <= '2026-12-31'));
  assert.equal(C.nextDeadline(busy, TODAY).what, 'IAS for November 2026');
  // Across clients, for Today.
  const across = C.deadlinesAcross([agent, busy, monthly], TODAY, 14);
  assert.ok(across.length >= 2 && across.every((d) => d.date >= TODAY && d.date <= '2026-12-28'));
  assert.ok(across.some((d) => d.client === 'Monthly Co'));
});

test('the document chase: asked, received, and a polite request to copy', () => {
  const body = '# Harbour\n\n## Documents\n\n| Document | Asked | Received |\n| --- | --- | --- |\n| Bank statement | 2026-12-01 | |\n| Supplier invoices | 2026-12-01 | 2026-12-05 |\n| Payroll summary | 2026-12-02 | yes |\n';
  const rows = C.readChase(body);
  assert.deepEqual(rows.map((r) => [r.name, r.asked, r.received, r.done]), [['Bank statement', '2026-12-01', '', false], ['Supplier invoices', '2026-12-01', '2026-12-05', true], ['Payroll summary', '2026-12-02', 'Yes', true]]);
  assert.equal(C.outstanding(rows).length, 1);
  // Ticking writes the day into that row's Received cell, and nothing else.
  const ticked = C.chaseWithReceived(body, rows[0], '2026-12-14');
  assert.equal(C.outstanding(C.readChase(ticked)).length, 0);
  assert.ok(ticked.includes('| Bank statement | 2026-12-01 | 2026-12-14 |'));
  assert.equal(ticked.replace('2026-12-14', ''), body.replace('| Bank statement | 2026-12-01 | |', '| Bank statement | 2026-12-01 |  |'));
  const unticked = C.chaseWithReceived(ticked, C.readChase(ticked)[0], null);
  assert.equal(C.outstanding(C.readChase(unticked)).length, 1);
  // A row changed under the page is never written over.
  assert.throws(() => C.chaseWithReceived(body, { ...rows[0], name: 'Something else' }, '2026-12-14'), /changed/);
  // Asking for a new one adds a row; on a note with no Documents section, the section is made.
  const added = C.chaseWithNew(body, 'Loan statement', '2026-12-14');
  assert.equal(C.readChase(added).at(-1).name, 'Loan statement');
  assert.equal(C.readChase(C.chaseWithNew('# Bare\n', 'Bank statement', TODAY)).length, 1);
  assert.throws(() => C.chaseWithNew(body, '  ', TODAY), /which document/);
  // The request: to the contact by first name, listing only what is still to come; never sent anywhere.
  const mail = C.chaseEmail({ name: 'Harbour Bakery Pty Ltd', contact: 'Jess Carter' }, rows, { today: TODAY, from: 'Alex', practice: 'Wattle Lane Accounting' });
  assert.match(mail.subject, /Harbour Bakery Pty Ltd: one document still to come/);
  assert.match(mail.body, /^Hi Jess,/);
  assert.match(mail.body, /- Bank statement \(asked 1 Dec\)/);
  assert.ok(!mail.body.includes('Supplier invoices'), 'what came in is not asked for again');
  assert.match(mail.body, /tax file numbers/);
  assert.match(mail.body, /Alex\nWattle Lane Accounting$/);
  const none = C.chaseEmail({ name: 'X', contact: '' }, [], { today: TODAY });
  assert.match(none.body, /^Hi there,/);
  assert.match(none.body, /Thank you\.$/, 'with no name to sign, a plain thank you');
  assert.equal(C.requestTo({ contact: 'Jess Carter', contacts: [{ name: 'Leo Marsh', email: 'leo@x.example' }, { name: 'Jess Carter', email: 'jess@x.example' }], email: 'office@x.example' }), 'jess@x.example', 'to the main contact');
  assert.equal(C.requestTo({ contact: '', contacts: [], email: 'office@x.example' }), 'office@x.example');
  // Nothing in the kit sends mail.
  for (const f of ['src/shared/client-practice.ts', 'src/renderer/src/views/client/ClientPanel.tsx']) assert.ok(!/sendMail|smtp|mail:send|nv\.mail/i.test(read(f)), `${f} sends nothing`);
});

test('tax file numbers are never asked for, and one typed in is noticed', () => {
  assert.ok(C.looksLikeTfn('TFN 123 456 782'));
  assert.ok(C.looksLikeTfn('tax file number: 123456782'));
  assert.ok(!C.looksLikeTfn('ABN 12 345 678 901'));
  assert.ok(!C.looksLikeTfn('Never write a tax file number here.'));
  assert.match(C.CLIENT_TEMPLATE, /Never write a tax file number/);
  const types = T.resolveTypes(T.emptyConfig(), { topFolders: [] });
  const client = types.find((t) => t.id === 'client');
  assert.ok(client, 'Client is a built-in note type');
  assert.match(client.hint, /tax file number/);
  assert.ok(!client.fields.some((f) => /tfn|tax file/i.test(f.key)), 'no field asks for one');
  assert.equal(T.typeNamed('client', types).id, 'client');
  assert.equal(T.typeNamed('Clients', types).id, 'client');
});

test('the Clients view: next due date, documents outstanding, open tasks, sortable', () => {
  const a = C.readClient(note('Alpha', { lodges: 'Tax agent', fee: 4800 }, TABLE(['| Alpha | | Company | Registered | Monthly | |']) + '\n## Documents\n\n| Document | Asked | Received |\n| --- | --- | --- |\n| Bank | 2026-12-01 | |\n| Loan | 2026-12-01 | |\n'));
  const b = C.readClient(note('Bravo', { lodges: 'Tax agent', fee: '$2,200' }, TABLE(['| Bravo | | Company | Registered | Quarterly | |'])));
  const c = C.readClient(note('Charlie', {}, TABLE(['| Charlie | | Partnership | | None | |'])));
  const rows = [C.clientRow(a, TODAY, 1), C.clientRow(b, TODAY, 3), C.clientRow(c, TODAY, 0)];
  assert.equal(rows[0].next.date, '2026-12-21');
  assert.equal(rows[0].outstanding, 2);
  assert.equal(rows[1].fee, 2200);
  assert.equal(rows[2].next, null);
  assert.equal(rows[0].entities, 'Company');
  const names = (list) => list.map((r) => r.name);
  assert.deepEqual(names(C.sortClientRows(rows, 'name')), ['Alpha', 'Bravo', 'Charlie']);
  assert.deepEqual(names(C.sortClientRows(rows, 'name', 'desc')), ['Charlie', 'Bravo', 'Alpha']);
  assert.deepEqual(names(C.sortClientRows(rows, 'next')), ['Alpha', 'Bravo', 'Charlie'], 'no date goes last');
  assert.deepEqual(names(C.sortClientRows(rows, 'next', 'desc')), ['Bravo', 'Alpha', 'Charlie'], 'no date goes last either way');
  assert.deepEqual(names(C.sortClientRows(rows, 'outstanding', 'desc')), ['Alpha', 'Bravo', 'Charlie']);
  assert.deepEqual(names(C.sortClientRows(rows, 'openTasks', 'desc')), ['Bravo', 'Alpha', 'Charlie']);
  assert.deepEqual(names(C.sortClientRows(rows, 'fee')), ['Bravo', 'Alpha', 'Charlie']);
  // Links to a client: by name, by path, written with brackets, an alias or a heading.
  const keys = C.clientKeys({ path: 'Accounts/Clients/Alpha.md', name: 'Alpha' });
  assert.ok(C.linksTo(['[[Alpha]]'], keys) && C.linksTo(['Accounts/Clients/Alpha'], keys) && C.linksTo(['Alpha|the client'], keys) && C.linksTo(['alpha#Documents'], keys));
  assert.ok(!C.linksTo(['Alphabet'], keys));
  // The page and the view are wired: the Client type's page is the Clients view; rows open the client.
  const typePage = read('src/renderer/src/views/TypePage.tsx');
  assert.match(typePage, /CLIENT_TYPE/);
  const view = read('src/renderer/src/views/client/ClientsView.tsx');
  assert.match(view, /aria-sort/);
  assert.match(view, /A\.openPath\(r\.path/);
  assert.match(read('src/renderer/src/views/NoteView.tsx'), /<ClientPanel /);
});

test('the assistant gets a client’s deadlines and documents with the page, and a Get ready starter', () => {
  const a = C.readClient(note('Alpha', { lodges: 'Tax agent', payroll: 'Yes' }, TABLE(['| Alpha | | Company | Registered | Quarterly | 15 May |']) + '\n## Documents\n\n| Document | Asked | Received |\n| --- | --- | --- |\n| Bank | 2026-12-01 | |\n'));
  const words = C.clientFactsWords(a, TODAY);
  assert.match(words, /Next deadlines: 2027-03-02: Quarterly BAS for October to December 2026 \(listed 2027-02-28/);
  assert.match(words, /Documents still to come: Bank \(asked 2026-12-01\)/);
  assert.match(words, /Payday Super/);
  assert.match(read('src/main/agent.ts'), /clientFactsWords/);
  assert.match(read('src/main/agent.ts'), /Get ready for/);
  assert.match(read('src/shared/search-ask-87.ts'), /getReadyPrompt/);
  assert.match(read('src/renderer/src/state/commands.ts'), /get-ready-client/);
});

test('the starter firm: a made-up practice with five made-up clients the accounting setup can make', () => {
  const plan = B.planBizSetup('accounting', 'Practice', TODAY, [], true);
  const clients = plan.files.filter((f) => f.path.startsWith('Practice/Examples/Clients/'));
  assert.equal(clients.length, 5);
  const W = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const realAbn = (s) => {
    const d = s.replace(/\s/g, '').split('').map(Number);
    if (d.length !== 11) return false;
    d[0] -= 1;
    return d.reduce((a, x, i) => a + x * W[i], 0) % 89 === 0;
  };
  for (const f of clients) {
    const props = F.readProps(f.text);
    assert.equal(props.type, 'client', `${f.path} is a client`);
    const c = C.readClient({ path: f.path, props, content: f.text });
    assert.ok(c.entities.length >= 1 && c.contact, `${f.path} has entities and a contact`);
    assert.ok(C.clientDeadlines(c, TODAY).length > 0, `${f.path} has deadlines`);
    for (const e of c.entities) if (e.abn) assert.ok(!realAbn(e.abn), `${f.path}: ${e.abn} fails the ABN check, so it is no real business`);
    assert.ok(!C.looksLikeTfn(f.text), `${f.path} holds no TFN`);
    assert.match(f.text, /example/, `${f.path} uses made-up addresses`);
  }
  const all = clients.map((f) => C.readClient({ path: f.path, props: F.readProps(f.text), content: f.text }));
  assert.ok(all.some((c) => C.outstanding(c.documents).length > 0), 'some documents are still to come');
  assert.ok(all.some((c) => c.fbt) && all.some((c) => c.tpar) && all.some((c) => c.entities.some((e) => e.bas === 'Monthly')), 'the five show FBT, TPAR and a monthly BAS');
  assert.ok(plan.files.some((f) => f.path.startsWith('Practice/Examples/Meetings/') && /client: "\[\[/.test(f.text)), 'meetings link their client');
  // Without the tick box, none of it arrives.
  assert.ok(!B.planBizSetup('accounting', 'Practice', TODAY, []).files.some((f) => f.path.includes('/Examples/')));
  assert.deepEqual(B.planBizSetup('accounting', 'Practice', TODAY, []).files.filter((f) => /^type: client$/m.test(f.text)).map((f) => f.path), ['Practice/Templates/Client template.md'], 'no made-up client among the person’s own');
});
