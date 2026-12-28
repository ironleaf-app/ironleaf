// node --test tests/window-outside.test.mjs — another program goes through the notes, in the real window: the Inbox says
// so, Changes shows which notes and what they lost, the lines come back, and a report left every morning is one row in
// the notes and the folders. Read back from the disk each time.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const MIN = 60_000;
const NOW = Date.now();
const COSTS = 'Money/Renewals.md';
const costsWas = '# Renewals\n\n- **Fog Plus** £149 a month. Cancel before the renewal, Dana agreed.\n- **Lamp Saver** £22 a month, keep it.\n- Oil for the North Point stairwell, ordered every spring.\n';
const costsNow = '# Renewals\n\n| Service | Cost |\n| --- | --- |\n| **Fog Plus** | £149 a month |\n| **Lamp Saver** | £22 a month, keep |\n| Oil, North Point stairwell | every spring, ordered |\n';
const LOST = 'Cancel before the renewal';
const others = ['Ferry times', 'Paint for the gallery', 'Spare lamps', 'Tide tables', 'Stairwell', 'Keys', 'Radio check', 'Fog horn'];
const LOUD = 'Station/Lamp log.md';
const loud = `# Lamp log\n\nThe keeper writes here.\n\n${Array.from({ length: 8 }, (_, i) => `- **Lamp ${i + 1}:** **£${i + 1}2.00** paid on \`${i + 1} Jan\``).join('\n')}\n`;
const plain = loud.replace(/\*\*(£[\d.]+)\*\*/g, '$1').replace(/`/g, '');
const reports = [9, 8, 7, 6, 5].map((d) => `Reports/2026-12-0${d} Evening oil check.md`);

let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      for (const d of ['Money', 'Station', 'Reports']) mkdirSync(path.join(dir, d), { recursive: true });
      writeFileSync(path.join(dir, COSTS), costsNow);
      for (const n of others) writeFileSync(path.join(dir, `Station/${n}.md`), `# ${n}\n\nThe keeper looks after this every week.\n\nChecked by the helper.\n`);
      writeFileSync(path.join(dir, LOUD), loud);
      for (const r of reports) writeFileSync(path.join(dir, r), '# Evening oil check\n\nNothing new today.\n');
    },
    copies: {
      [LOUD]: [{ at: NOW - 9000 * MIN, by: 'you', text: '# Lamp log\n\nThe keeper writes here.\n' }, { at: NOW - 58 * MIN, by: 'sync:OneDrive', text: loud }],
      [COSTS]: [{ at: NOW - 9000 * MIN, by: 'you', text: costsWas }, { at: NOW - 60 * MIN, by: 'sync:OneDrive', text: costsNow }],
      ...Object.fromEntries(others.map((n, i) => [`Station/${n}.md`, [{ at: NOW - 9000 * MIN, by: 'you', text: `# ${n}\n\nThe keeper looks after this every week.\n` }, { at: NOW - (59 - i) * MIN, by: 'sync:OneDrive', text: `# ${n}\n\nThe keeper looks after this every week.\n\nChecked by the helper.\n` }]])),
    },
  });
  await w.size(1440, 900);
}, { timeout: 200000 });
after(() => w?.close());

const textOf = (sel) => `document.querySelector('${w.FRONT} ${sel}')?.innerText ?? ''`;

test('the Inbox says another program went through the notes, and what it took out comes back', { timeout: 90000 }, async () => {
  await w.go('Inbox', 900);
  await w.until(`${textOf('.pp-outside')}.includes('10 notes were changed outside Ironleaf')`, 'the Inbox says so');
  // Nothing may come in above a button once it is there to be pressed: the press would land on something else.
  await w.ev(`window.__late = 0; new MutationObserver(() => { if (document.querySelector('.pl-change button') && !document.querySelector('.pl-plainer')) window.__late++; }).observe(document.body, { childList: true, subtree: true })`);
  await w.press(`${w.FRONT} .pp-outside .d-row-main`);
  await w.until(`${textOf('.pl-gone')}.includes(${JSON.stringify(LOST)})`, 'the line that is gone is shown');
  assert.equal(await w.ev('window.__late'), 0, 'all of it stands from the start');
  const said = await w.ev(`document.querySelector('${w.FRONT}').innerText`);
  assert.match(said, /Changed, with nothing lost\s*9/);
  assert.doesNotMatch(await w.ev(textOf('.pl-gone')), /Lamp Saver|North Point/, 'what was only put another way is not called lost');
  assert.equal(w.file(COSTS), costsNow, 'looking changes nothing');
  await w.press(`${w.FRONT} .pl-change button`, /^Bring this line back$/);
  await w.saved(COSTS, (t) => t.startsWith(costsNow.trimEnd()) && t.includes(LOST) && /## From before \w+ \d+ \w+ \d{4}|## From before \d+ \w+ \d{4}/.test(t), 'the line is at the foot of the note');
  await w.until(`!document.querySelector('${w.FRONT} .pl-gone')`, 'and is not called lost any more');
  await w.press('.d-toast button', /^Undo$/);
  await w.saved(COSTS, (t) => t === costsNow, 'Undo takes it out again');
  await w.press('.d-toast .d-toast-x, .d-toast [aria-label="Close"], .d-toast [aria-label="Dismiss"]').catch(() => {});
  // One of them came in full of marks: one press sets it plain, and every mark comes back.
  assert.match(await w.ev(textOf('.pl-plainer')), /One note is hard to read/);
  await w.press(`${w.FRONT} .pl-plainer button`, /^Set it plain$/);
  await w.saved(LOUD, (t) => t === plain, 'set plain, with every word kept');
  await w.until(`!document.querySelector('${w.FRONT} .pl-plainer')`, 'and it is not brought up again');
  await w.press('.d-toast button', /^Undo$/);
  await w.saved(LOUD, (t) => t === loud, 'Undo puts every mark back');
  await w.go('Inbox', 900);
  assert.equal(await w.ev(`!!document.querySelector('${w.FRONT} .pp-outside')`), false, 'said once');
  assert.deepEqual(await w.errors(), []);
});

test('a report left every morning is one row, and opens into all of them', { timeout: 60000 }, async () => {
  await w.go('Notes', 900);
  const rows = `[...document.querySelectorAll('${w.FRONT} .lb-list .d-row')].filter((r) => r.textContent.includes('Evening oil check')).length`;
  await w.until(`${rows} === 1`, 'one row stands for the five');
  await w.press(`${w.FRONT} .lb-run-of button`, /^Show the 4 before it$/);
  await w.until(`${rows} === 5`, 'all five');
  await w.press(`${w.FRONT} .lb-run-of button`, /^Show only the newest$/);
  await w.until(`${rows} === 1`, 'one again');
  assert.deepEqual(await w.errors(), []);
});
