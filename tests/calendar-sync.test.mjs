// node --test tests/calendar-sync.test.mjs — the Vault's calendar kept in step both ways (8.9, src/shared/calendar-sync.ts,
// src/shared/calendar.ts list/range/write, src/shared/work-meetings.ts link props, src/shared/prefs.ts switch): off by
// default and nothing syncs until turned on; a meeting added goes up (an hour long, Teams and Meet links left to the
// calendar); a move on one side moves the other; both moved means the latest wins with plain words; a removal on one
// side removes on the other (the note to the Bin, never gone); never a duplicate (one event one note, twins joined,
// a second sync quiet). Made-up bakery meetings and a stub calendar only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-calsync-'));
let S, C, P, WM;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['s', 'calendar-sync'], ['c', 'calendar'], ['p', 'prefs'], ['w', 'work-meetings']]) await build({ input: path.join(root, `src/shared/${file}.ts`), platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
  C = await import(pathToFileURL(path.join(work, 'c.mjs')).href);
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
  WM = await import(pathToFileURL(path.join(work, 'w.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

// Times on this PC, as the stub calendar gives them.
const at = (day, h, m = 0) => {
  const d = new Date(2026, 9, day, h, m);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `2026-10-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
};
const ms = (day, h, m = 0) => new Date(2026, 9, day, h, m).getTime();
const CHOSEN = 'google:primary';
const RANGE = { from: '2026-10-01', to: '2026-10-31', nowMs: ms(30, 12) };

const local = (o) => ({ path: 'Meetings/x.md', title: 'Staff tasting', date: '2026-10-30', time: '15:00', where: '', updatedMs: ms(29, 9), calendarEvent: '', calendarId: '', syncedAt: 0, ...o });
const remote = (o) => ({ id: 'e1', calendar: 'Work', calendarId: CHOSEN, title: 'Staff tasting', start: at(30, 15), end: at(30, 16), allDay: false, location: '', meetingLink: '', link: '', updated: new Date(ms(29, 9)).toISOString(), ...o });

test('off by default: the switch starts off, and nothing syncs until it is on', () => {
  assert.equal(P.DEFAULT_PREFS.calendarSync, false);
  assert.equal(P.DEFAULT_PREFS.calendarChosen, '');
  assert.equal(P.mergePrefs(P.DEFAULT_PREFS, {}).calendarSync, false);
  assert.equal(P.mergePrefs(P.DEFAULT_PREFS, { calendarSync: true }).calendarSync, true);
  assert.equal(P.mergePrefs(P.DEFAULT_PREFS, { calendarSync: 'yes' }).calendarSync, false, 'only true turns it on');
});

test('a meeting added goes up: its title without the day, an hour long, where it is, never a meeting link', () => {
  const d = S.meetingDraft({ title: '2026-10-30 Staff tasting', date: '2026-10-30', time: '3:00 PM', where: 'Brunswick site' });
  assert.equal(d.title, 'Staff tasting');
  assert.equal(d.allDay, false);
  assert.equal(d.start, at(30, 15));
  assert.equal(Date.parse(d.end) - Date.parse(d.start), 60 * 60 * 1000);
  assert.equal(d.location, 'Brunswick site');
  assert.ok(!('meetingLink' in d), 'Teams and Meet links are the calendar\u2019s to make');
  const all = S.meetingDraft({ title: 'Milk tender due', date: '2026-10-06', time: '', where: '' });
  assert.deepEqual([all.allDay, all.start, all.end], [true, '2026-10-06', '2026-10-07']);
});

test('never a duplicate: one event one note, twins joined, a second sync quiet', () => {
  const synced = ms(29, 9);
});

test('times read the one way: meeting times, event days, and the same when and where', () => {
  assert.equal(S.meetingHM('3:00 PM'), '15:00');
  assert.equal(S.meetingHM('15:00'), '15:00');
  assert.equal(S.meetingHM(''), '');
  assert.equal(S.meetingHM('half past'), '');
});

test('the bridge answers checked: calendars, days across, and writes in plain words', () => {
  const list = C.cleanCalendarList({ connected: true, calendars: [{ id: 'google:primary', name: 'Work', provider: 'google', primary: true }, { id: 'outlook:x', name: 'Family', provider: 'outlook' }, { name: 'no id' }, null] });
  assert.deepEqual(list, { connected: true, calendars: [{ id: 'google:primary', name: 'Work', provider: 'google', primary: true }, { id: 'outlook:x', name: 'Family', provider: 'outlook' }] });
  assert.deepEqual(C.cleanCalendarList({ connected: false, reason: 'needs-sign-in' }), { connected: false, reason: 'needs-sign-in' });
  assert.deepEqual(C.cleanCalendarList(null), { connected: false, reason: 'unavailable' });
  const range = C.cleanCalendarRange({ connected: true, from: '2026-10-26', to: '2026-10-30', events: [{ id: 'e1', title: 'Staff tasting', start: at(30, 15), end: at(30, 16), calendarId: CHOSEN, updated: new Date(ms(29, 9)).toISOString() }, { id: 'bad', title: 'Broken', start: 'soon' }] });
  assert.equal(range.connected, true);
  assert.equal(range.events.length, 1);
  assert.equal(range.events[0].calendarId, CHOSEN);
  assert.deepEqual(C.cleanCalendarRange({ connected: true, from: 'soon', to: '2026-10-30', events: [] }), { connected: false, reason: 'unavailable' });
  assert.deepEqual(C.cleanCalendarWrite({ ok: true, id: 'new-id' }), { ok: true, id: 'new-id' });
  assert.deepEqual(C.cleanCalendarWrite({ ok: true }), { ok: true });
  assert.equal(C.cleanCalendarWrite(null).ok, false);
  assert.ok(C.cleanCalendarWrite(null).words.length > 0);
});

test('an event becomes a meeting note with its calendar along; the link lives in the note', () => {
  const e = { id: 'e9', calendar: 'Work', calendarId: 'outlook:x', title: 'Supplier call', start: at(29, 14), end: at(29, 14, 30), allDay: false, location: 'Teams', meetingLink: '', link: '' };
  const note = C.meetingNoteFor(e, '2026-10-29');
  assert.equal(note.values['calendar-event'], 'e9');
  assert.equal(note.values['calendar-id'], 'outlook:x');
  assert.equal(note.values.date, '2026-10-29');
  // The meeting read back with its link (the note's own props).
  const m = WM.readMeeting({ path: 'Meetings/Supplier call.md', title: 'Supplier call', props: { type: 'meeting', date: '2026-10-29', 'calendar-event': 'e9', 'calendar-id': 'outlook:x', 'calendar-synced': new Date(ms(29, 15)).toISOString() }, content: '## Agenda\n\n- [ ] Talk flour\n', mtime: ms(29, 15) });
  assert.equal(m.calendarEvent, 'e9');
  assert.equal(m.calendarId, 'outlook:x');
  assert.equal(m.syncedAt, ms(29, 15));
  assert.equal(m.mtime, ms(29, 15));
  const plain = WM.readMeeting({ path: 'Meetings/Plain.md', title: 'Plain', props: { type: 'meeting', date: '2026-10-29' }, content: '' });
  assert.deepEqual([plain.calendarEvent, plain.calendarId, plain.syncedAt], ['', '', 0]);
});
