// node --test tests/meeting-after.test.mjs — the meeting after-flow (10.0 item 19): meeting actions filed one tap
// into Tasks (their line becomes a tick box in the meeting note) and reminders (a ⏰ line in Reminders.md, the one home),
// each once, re-offers never duplicating; and Today nudging once after a meeting with what is left. Pure layer
// (src/shared/meeting-after.ts over src/shared/tasks.ts and src/shared/reminders.ts). Made-up meetings only; fixed today
// (Monday 2 November 2026).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-meeting-after-'));
let A, T, R;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    `\n` +
      `export * as tasks from ${JSON.stringify(path.join(root, 'src/shared/tasks.ts'))};\n` +
      `export * as reminders from ${JSON.stringify(path.join(root, 'src/shared/reminders.ts'))};\n`,
  );
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'a.mjs'), format: 'esm' }, logLevel: 'silent' });
  const M = await import(pathToFileURL(path.join(work, 'a.mjs')).href);
  A = M.after;
  T = M.tasks;
  R = M.reminders;
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-11-02'; // a Monday
const NOW = new Date(2026, 10, 2, 9, 0); // Monday 2 November 2026, 9:00 am

const meeting = (over = {}) => ({
  path: 'Meetings/2026-10-30 Harbour review.md',
  title: '2026-10-30 Harbour review',
  date: '2026-10-30',
  dated: true,
  actions: [
    { what: 'Send the quote to the mill', done: false },
    { what: 'Book the crane for Thursday', done: false },
  ],
  ...over,
});

// ── Into Tasks: the action's line becomes a tick box ────────────────────────────────────────────────────────────────

const NOTE = `---
type: meeting
date: 2026-10-30
---

## Actions

Sam to send the quote by Friday
- [ ] Book the crane for Thursday
- [x] Done already
`;

test('the task line reads the one plain way, with its day so Today reads it', () => {
  assert.equal(T.meetingTaskLine({ what: 'Send the quote', who: 'Sam Taylor', due: '2026-11-06' }), '- [ ] Send the quote — Sam Taylor · by 6 Nov 2026');
  assert.equal(T.meetingTaskLine({ what: 'Send the quote' }), '- [ ] Send the quote');
});

// ── Remind me: a ⏰ line in Reminders.md ──────────────────────────────────────────────────────────────────────────────

const pick = (over = {}) => ({ what: 'Send the quote', who: 'Sam', at: new Date(2026, 10, 6, 9, 0).getTime(), ...over });

test('appending follows the assistant: under the tasks, else a blank line; a missing home starts headed', () => {
  assert.equal(R.appendReminderLine(null, '- [ ] x ⏰ 2026-11-06 09:00'), '# Reminders\n\n- [ ] x ⏰ 2026-11-06 09:00\n');
  assert.equal(
    R.appendReminderLine('# Reminders\n\n- [ ] a ⏰ 2026-11-05 09:00\n', '- [ ] b ⏰ 2026-11-06 09:00'),
    '# Reminders\n\n- [ ] a ⏰ 2026-11-05 09:00\n- [ ] b ⏰ 2026-11-06 09:00\n',
  );
  assert.equal(R.appendReminderLine('# Reminders\n\nSome words.\n', '- [ ] b ⏰ 2026-11-06 09:00'), '# Reminders\n\nSome words.\n\n- [ ] b ⏰ 2026-11-06 09:00\n');
});
