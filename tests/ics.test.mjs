// node --test tests/ics.test.mjs — calendar links in the standalone app (3.1, 9 Dec 2026; src/shared/ics.ts,
// src/main/ics-calendars.ts): an iCal file read (folded lines, all-day, UTC, zoned, repeats, exceptions, moved
// occurrences), its events between two days in calendar.ts's shape, links tidied, fetched with no cookies and a short
// wait, the last copy kept when a read fails, and the private address never shown or kept in the vault.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.TZ = 'Australia/Melbourne';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-ics-'));
let I;
let C;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['i', 'src/shared/ics.ts'], ['c', 'src/main/ics-calendars.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  I = await import(pathToFileURL(path.join(work, 'i.mjs')).href);
  C = await import(pathToFileURL(path.join(work, 'c.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const ICS = [
  'BEGIN:VCALENDAR',
  'X-WR-CALNAME:Work',
  'BEGIN:VEVENT',
  'UID:standup',
  'SUMMARY:Stand-up',
  'DTSTART;TZID=Australia/Melbourne:20261201T091500',
  'DTEND;TZID=Australia/Melbourne:20261201T093000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20261231T000000Z',
  'EXDATE;TZID=Australia/Melbourne:20261211T091500',
  'LOCATION:https://meet.google.com/abc-defg-hij',
  'BEGIN:VALARM',
  'TRIGGER:-PT10M',
  'SUMMARY:alarm words',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:standup',
  'RECURRENCE-ID;TZID=Australia/Melbourne:20261209T091500',
  'SUMMARY:Stand-up (moved)',
  'DTSTART;TZID=Australia/Melbourne:20261209T100000',
  'DTEND;TZID=Australia/Melbourne:20261209T101500',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:leave',
  'SUMMARY:Leave\\, mostly',
  'DTSTART;VALUE=DATE:20261209',
  'DTEND;VALUE=DATE:20261211',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:call',
  'SUMMARY:Call with a very long title that is folded',
  '  across two lines',
  'DTSTART:20261208T230000Z',
  'DURATION:PT45M',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:gone',
  'SUMMARY:Cancelled',
  'STATUS:CANCELLED',
  'DTSTART:20261209T010000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:board',
  'SUMMARY:Board',
  'DTSTART;TZID=Australia/Melbourne:20261208T140000',
  'DTEND;TZID=Australia/Melbourne:20261208T150000',
  'RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=3',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

test('read: the name, the events, folded and escaped words, alarms left out', () => {
  const { name, events } = I.parseIcs(ICS);
  assert.equal(name, 'Work');
  assert.equal(events.length, 6);
  assert.equal(events.find((e) => e.uid === 'leave').summary, 'Leave, mostly');
  assert.equal(events.find((e) => e.uid === 'call').summary, 'Call with a very long title that is folded across two lines');
  assert.equal(events.find((e) => e.uid === 'standup' && e.recurrenceId === null).summary, 'Stand-up');
});

test('one day: repeats expanded, the moved one in its place, all-day kept, UTC shown in local time, cancelled left out', () => {
  const { events } = I.parseIcs(ICS);
  const day = I.icsEventsBetween(events, '2026-12-09', '2026-12-09', 'Work');
  const titles = day.map((e) => e.title).sort();
  assert.deepEqual(titles, ['Call with a very long title that is folded across two lines', 'Leave, mostly', 'Stand-up (moved)']);
  const call = day.find((e) => e.title.startsWith('Call'));
  assert.equal(call.start, '2026-12-09T10:00:00+11:00', '23:00 UTC is 10 am in Melbourne in summer');
  assert.equal(call.end, '2026-12-09T10:45:00+11:00');
  const leave = day.find((e) => e.title === 'Leave, mostly');
  assert.equal(leave.allDay, true);
  assert.equal(leave.start, '2026-12-09');
});

test('across a month: weekly by day with an exception, monthly on the 2nd Tuesday, meeting links found', () => {
  const { events } = I.parseIcs(ICS);
  const dec = I.icsEventsBetween(events, '2026-12-01', '2026-12-31', 'Work');
  const stand = dec.filter((e) => e.title === 'Stand-up').map((e) => e.start.slice(0, 10));
  assert.ok(stand.includes('2026-12-07') && stand.includes('2026-12-04'));
  assert.ok(!stand.includes('2026-12-11'), 'the exception is left out');
  assert.ok(!stand.includes('2026-12-09'), 'the moved one stands in for it');
  assert.equal(stand.filter((d) => d > '2026-12-30').length, 0, 'not past UNTIL');
  assert.equal(dec.find((e) => e.title === 'Stand-up').meetingLink, 'https://meet.google.com/abc-defg-hij');
  const board = I.icsEventsBetween(events, '2026-12-01', '2027-06-30', 'Work').filter((e) => e.title === 'Board').map((e) => e.start.slice(0, 10));
  assert.deepEqual(board, ['2026-12-08', '2027-01-12', '2027-02-09'], 'the 2nd Tuesday, three times');
});

test('links: https and webcal kept, .ics files kept, anything else refused', () => {
  assert.deepEqual(I.cleanIcsAddress('webcal://example.org/cal.ics'), { kind: 'url', address: 'https://example.org/cal.ics' });
  assert.equal(I.cleanIcsAddress('https://example.org/basic.ics').kind, 'url');
  assert.equal(I.cleanIcsAddress('/home/me/work.ics').kind, 'file');
  assert.equal(I.cleanIcsAddress('javascript:alert(1)'), null);
  assert.equal(I.cleanIcsAddress('not a link'), null);
});

test('the store: fetched with no cookies and a short wait, the last copy kept, the private address never shown', async () => {
  let asked = null;
  let up = true;
  const fake = async (url, init) => {
    asked = init;
    if (!up) throw new Error('offline');
    return { ok: true, status: 200, text: async () => ICS };
  };
  // Names are looked up by a stand-in (every one on the open web), so nothing here asks the real DNS.
  const store = new C.IcsCalendars(path.join(work, 'data', 'ics-calendars.json'), fake, undefined, async () => ['203.0.113.5']);
  const views = await store.add('https://calendar.example.org/private-abc123/basic.ics');
  assert.equal(asked.credentials, 'omit');
  assert.ok(asked.signal);
  assert.equal(views[0].where, 'calendar.example.org');
  assert.ok(!JSON.stringify(views).includes('private-abc123'), 'the secret part never reaches the window');
  assert.equal(views[0].name, 'Work');
  assert.ok((await store.between('2026-12-09', '2026-12-09')).length >= 3);
  up = false;
  await store.refreshAll();
  assert.ok((await store.between('2026-12-09', '2026-12-09')).length >= 3, 'a failed read keeps the last copy');
  assert.ok((await store.views())[0].problem);
  await assert.rejects(store.add('nope'));
  await store.set(views[0].id, { on: false });
  assert.equal((await store.between('2026-12-09', '2026-12-09')).length, 0, 'a calendar switched off shows nothing');
});

test('wired: kept in Ironleaf’s data (never the vault), Today and the strip show them, Settings adds them', () => {
  const app = read('src/main/app.ts');
  assert.ok(app.includes("new IcsCalendars(path.join(host.dataDir, 'ics-calendars.json')"));
  for (const h of ["handle('ics:add'", "handle('ics:add-file'", "handle('ics:remove'", "handle('ics:refresh'"]) assert.ok(app.includes(h), h);
  assert.ok(read('src/renderer/src/views/TodayView.tsx').includes('<CalendarDayEvents day={selected} />'));
  assert.ok(read('src/renderer/src/views/today/WeekStrip.tsx').includes('th-dot cal'));
  assert.ok(read('src/renderer/src/components/Settings.tsx').includes('<CalendarLinksSettings />'));
  assert.ok(read('src/renderer/src/lib/settingsSearch.ts').includes("title: 'Calendar links'"));
});
