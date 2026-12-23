// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phone-recordings.test.mjs — a meeting recorded on the phone app, written up on the PC (Ironleaf
// 4.0): the note the phone writes (src/shared/phone-meeting.ts), and the PC's watcher (src/main/phone-recordings.ts):
// nothing is handed on while speech can't be written down here (the plan's rules come from the models), a recording
// still on its way waits, one ready is taken (marked writing, so another PC leaves it), a stalled take is offered
// again, and a finished one is marked done with the phone's waiting line taken out. Then the whole way: the phone
// syncs a recording through the in-memory server, the PC's engine brings it down, and the watcher takes it.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.TZ = 'Australia/Melbourne';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phone-rec-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const lines = [
    `export * from ${JSON.stringify(path.join(root, 'src/main/phone-recordings.ts'))};`,
    `export * from ${JSON.stringify(path.join(root, 'src/shared/phone-meeting.ts'))};`,
    `export { JOB_ID } from ${JSON.stringify(path.join(root, 'src/shared/recorder.ts'))};`,
    `export * as S from ${JSON.stringify(path.join(work, 'pc-sync.ts'))};`,
    `export * as P from ${JSON.stringify(path.join(work, 'phone-sync.ts'))};`,
  ];
  writeFileSync(path.join(work, 'pc-sync.ts'), ['crypto.ts', 'protocol.ts', 'local.ts', 'engine.ts', 'memory-api.ts'].map((f) => `export * from ${JSON.stringify(path.join(root, 'src/main/sync', f))};`).join('\n'));
  writeFileSync(path.join(work, 'phone-sync.ts'), ['crypto.ts', 'engine.ts', 'store.ts'].map((f) => `export * from ${JSON.stringify(path.join(root, 'phone/src/sync', f))};`).join('\n'));
  writeFileSync(entry, lines.join('\n'));
  await build({ input: entry, platform: 'node', external: ['yaml', /^node:/], output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const began = new Date(2026, 11, 14, 9, 30);

test('the phone’s meeting note: a meeting, marked waiting, with its recording beside it in the note’s Files folder', () => {
  const m = M.phoneMeeting({ began, ms: 25 * 60_000, mime: 'audio/mp4' });
  assert.equal(m.note, 'Meetings/2026-12-14 Meeting 14 Dec 2026.md');
  assert.equal(m.audio, 'Meetings/Files/2026-12-14 Meeting 14 Dec 2026/Recording – Meeting 14 Dec 2026 2026-12-14 09.30.m4a');
  assert.match(m.text, /^---\ntype: meeting\ndate: 2026-12-14\ntime: "09:30"\nrecorded-on: phone\nwrite-up: waiting\n/);
  assert.match(m.text, /Ironleaf on your PC writes it up/);
  const r = M.readPhoneMeeting(m.note, m.text);
  assert.equal(r.state, 'waiting');
  assert.equal(r.audio, m.audio);
  assert.equal(r.mime, 'audio/mp4');
  assert.equal(r.ms, 25 * 60_000);
  assert.equal(r.date, '2026-12-14');
  assert.equal(M.recordingExt('audio/webm;codecs=opus'), 'webm');
  assert.equal(M.recordingExt('audio/mp4'), 'm4a');
  const named = M.phoneMeeting({ title: 'Budget: Q3 / review', began, ms: 1000, mime: 'audio/webm' });
  assert.equal(named.note, 'Meetings/2026-12-14 Budget Q3 review.md', 'no characters a file name can’t hold');
  assert.equal(M.readPhoneMeeting('x.md', '---\ntype: meeting\n---\n'), null, 'an ordinary meeting is not a phone recording');
});

/** A made-up library in memory: notes by path, the files present, what was handed on. */
function lib(plan = { ready: true, route: 'ironleaf' }) {
  const notes = new Map();
  const files = new Set();
  let t = Date.UTC(2026, 11, 14, 0, 0);
  const told = { n: 0 };
  const deps = {
    notes: async () => [...notes].map(([p, text]) => ({ path: p, text })),
    read: async (rel) => notes.get(rel) ?? null,
    exists: async (rel) => files.has(rel) || notes.has(rel),
    change: async (rel, fn) => notes.set(rel, fn(notes.get(rel))),
    plan: async () => plan,
    notify: () => told.n++,
    now: () => t,
  };
  return { notes, files, told, deps, plan, tick: (ms) => (t += ms), w: M.createPhoneRecordings(deps) };
}

test('nothing is handed on while speech can’t be written down here; the words say what to set up', async () => {
  const L = lib({ ready: false, route: '', error: 'No transcription connection is set up yet.' });
  const m = M.phoneMeeting({ began, ms: 60_000, mime: 'audio/webm' });
  L.notes.set(m.note, m.text);
  L.files.add(m.audio);
  assert.deepEqual(await L.w.take(), []);
  assert.equal(L.notes.get(m.note), m.text, 'the note is left as it was');
  assert.match(L.w.view().words, /A meeting recorded on your phone waits to be written up\. Set up speech in Settings › Capture › Voice and meetings \(No transcription connection is set up yet\)\./);
  // The plan gains speech (the account's hosted voice, or the person's own connection): now it goes.
  L.plan.ready = true;
  L.plan.route = 'ironleaf';
  assert.equal((await L.w.take()).length, 1);
});

test('a recording still on its way waits; one ready is taken once, and another PC leaves it until the take stalls', async () => {
  const L = lib();
  const m = M.phoneMeeting({ began, ms: 60_000, mime: 'audio/webm' });
  L.notes.set(m.note, m.text);
  assert.deepEqual(await L.w.take(), [], 'the note came before its recording');
  assert.match(L.w.view().words, /still on the way/);
  L.files.add(m.audio);
  const [r] = await L.w.take();
  assert.equal(r.note, m.note);
  assert.equal(r.audio, m.audio);
  assert.match(L.notes.get(m.note), /^write-up: writing 2026-12-14T00:00:00\.000Z$/m);
  assert.deepEqual(await L.w.take(), [], 'not handed twice');
  // Another PC (its own watcher over the same synced note).
  const other = M.createPhoneRecordings({ ...L.deps });
  assert.deepEqual(await other.take(), []);
  L.tick(3 * 60 * 60_000);
  assert.equal((await other.take()).length, 1, 'a take that stalled for hours is offered again');
});

test('finished: written up, the note is marked done and the phone’s waiting line, embed and recording marks go; not, it waits again', async () => {
  const L = lib();
  const m = M.phoneMeeting({ began, ms: 60_000, mime: 'audio/webm' });
  L.notes.set(m.note, m.text);
  L.files.add(m.audio);
  await L.w.take();
  await L.w.finished(m.note, false);
  assert.match(L.notes.get(m.note), /^write-up: waiting$/m);
  await L.w.take();
  // The recorder wrote its notes in (a summary and the transcript), then it is finished.
  L.notes.set(m.note, `${L.notes.get(m.note)}\n## Summary\n\nWe agreed the menu.\n`);
  await L.w.finished(m.note, true);
  const text = L.notes.get(m.note);
  assert.match(text, /^write-up: done$/m);
  assert.doesNotMatch(text, /writes it up/);
  assert.doesNotMatch(text, /^recording/m);
  assert.doesNotMatch(text, /^!\[\[/m);
  assert.doesNotMatch(text, /Length: about/);
  assert.match(text, /## Summary\n\nWe agreed the menu\./);
  assert.match(text, /^type: meeting$/m);
  assert.deepEqual(await L.w.take(), [], 'done is done');
  // A renamed note (the write-up gave it a better name): finished at its new place.
  L.w.seen(['Meetings/Files/x/Recording.webm']);
  L.w.seen(['Pictures/cat.png']);
  assert.equal(L.told.n, 1, 'a look when sync brings a note or a recording, not for anything else');
});

test('the window’s job id for a phone recording is a recorder job id', () => {
  assert.match(`phone-${'ab'.repeat(10)}`, M.JOB_ID);
  const src = readFileSync(path.join(root, 'src/renderer/src/state/phone-recordings.ts'), 'utf8');
  assert.match(src, /adoptJob/, 'written up by the recorder’s own steps');
  assert.match(src, /decodeAudioData/, 'decoded by Chromium (webm/opus and mp4/AAC)');
  const app = readFileSync(path.join(root, 'src/main/app.ts'), 'utf8');
  assert.match(app, /plan: async \(\) => \(testTranscript \? \{ ready: true, route: 'service' \} : \(models\.transcribeStatus\?\.\(\)/, 'the plan comes from the models’ own rules');
  assert.match(app, /phoneRecordings\?\.seen\(/, 'sync tells the watcher what it wrote');
});

test('the whole way: recorded on the phone, synced, brought down by the PC, taken by its watcher', async () => {
  const { S, P } = M;
  const server = new S.MemoryServer();
  const { vaultKey, envelope } = await S.createEnvelope('correct horse battery', { N: 1 << 14, r: 8, p: 1 });
  const { id } = await server.api().createVault(JSON.stringify(envelope));
  const dir = mkdtempSync(path.join(work, 'desk-'));
  const desk = new S.SyncEngine({ api: server.api(), keys: new S.VaultKeys(vaultKey, id), root: dir, device: { id: 'dev-desk', name: 'DESK' }, writer: new S.FsWriter(dir, { deviceName: 'DESK', trash: async (abs) => rmSync(abs) }), store: new S.FileStateStore(path.join(work, 'desk-state.json')), excluded: () => [], log: () => {} });
  const phone = new P.PhoneSync({ api: server.api(), keys: await P.VaultKeys.make(new Uint8Array(vaultKey), id), store: new P.MemoryStore(), device: 'phone-e2e-0001' });
  const m = M.phoneMeeting({ title: 'Supplier catch-up', began, ms: 90_000, mime: 'audio/webm;codecs=opus' });
  const audio = new Uint8Array(200_000).map((_, i) => (i * 7) % 256);
  await phone.create(m.audio, audio);
  await phone.create(m.note, new TextEncoder().encode(m.text));
  await phone.sync();
  await desk.sync();
  const abs = (rel) => path.join(dir, ...rel.split('/'));
  assert.ok(existsSync(abs(m.audio)));
  const w = M.createPhoneRecordings({
    notes: async () => [{ path: m.note, text: readFileSync(abs(m.note), 'utf8') }],
    read: async (rel) => (existsSync(abs(rel)) ? readFileSync(abs(rel), 'utf8') : null),
    exists: async (rel) => existsSync(abs(rel)),
    change: async (rel, fn) => writeFileSync(abs(rel), fn(readFileSync(abs(rel), 'utf8'))),
    plan: async () => ({ ready: true, route: 'openai' }),
    notify: () => {},
  });
  const [r] = await w.take();
  assert.equal(r.title, 'Supplier catch-up');
  assert.equal(r.mime, 'audio/webm');
  assert.deepEqual(new Uint8Array(readFileSync(abs(r.audio))), audio);
  // The take travels back to the phone, which shows the meeting as being written up.
  await desk.sync();
  await phone.sync();
  assert.match(await phone.text(m.note), /^write-up: writing /m);
});
