// node --test tests/window-gap.test.mjs — the ten-minute gap in the real window: minutes before a meeting the band offers the
// one thing that truly fits, with what there is to raise beside it; earlier in the day it is as it always was.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const BAND = `document.querySelector('.d-sheet[data-front] .t-now')`;
const press = (re) => w.press('.d-sheet[data-front] .t-now button', re);
let w;
before(async () => {
  w = await openWindow({
    clock: '10:05',
    notes: (dir) => {
      const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      put('People/Ola Finch.md', '---\ntype: person\n---\n# Ola Finch\n\n## To talk about\n\n- The skip on the lane\n');
      put('Projects/Lane cafe/Lane cafe.md', `---\ntype: project\nstatus: active\n---\n# Lane cafe\n\n## What's next\n- [ ] Paint the front ⏱ 4h 📅 ${iso(0)}\n- [ ] Send Ola the wiring plan\n- [ ] Ask Ola about the counter height\n`);
      put('Jobs.md', `# Jobs\n\n- [ ] Pay the water 📅 ${iso(-3)}\n- [ ] Write the menu 📅 ${iso(0)}\n`);
      put('Meetings/Shop walk.md', `---\ntype: meeting\ndate: ${iso(0)}\ntime: "11:00"\nattendees: [Ola Finch]\n---\n# Shop walk\n\n## Notes\n\n`);
    },
  });
  await w.size(1920, 1100);
  await w.go('Today', 800);
}, { timeout: 200000 });
after(() => w?.close());

test('with most of an hour to go it is the day’s work, as ever', async () => {
  await w.until(`!!${BAND}`, 'the band');
  assert.doesNotMatch(await w.ev(`${BAND}.innerText`), /minutes before/);
});

test('twelve minutes before, it is the one thing that fits: for who will be there, and what to ask them stands beside it', async () => {
  await w.ev(`window.__clock('10:48')`);
  await w.until(`/12 minutes before “Shop walk”/.test(${BAND}?.innerText ?? '')`, 'the gap');
  const said = await w.ev(`${BAND}.innerText`);
  assert.match(said, /Send Ola the wiring plan\s+It is for Ola Finch, who will be there\. That sort of thing is usually about 5 min\./);
  await w.until(`/To raise with Ola/.test(${BAND}.innerText)`, 'what to raise');
  assert.match(await w.ev(`${BAND}.querySelector('.t-now-then').innerText`), /The skip on the lane|Ask Ola about the counter height/);
});

test('something else is the next that fits, never the four-hour one; then it says so', async () => {
  const offered = [];
  const name = () => w.ev(`${BAND}.querySelector('.t-now-name').innerText.trim()`);
  for (let i = 0, was = await name(); i < 12 && !/^Nothing else fits in that$/.test(was); i++) {
    offered.push(was);
    await press(/^Something else$/);
    await w.until(`${BAND}.querySelector('.t-now-name').innerText.trim() !== ${JSON.stringify(was)}`, 'another one');
    was = await name();
  }
  assert.ok(offered.includes('Send Ola the wiring plan') && offered.includes('Pay the water'), offered.join(' | '));
  assert.ok(!offered.some((x) => /Paint the front|Write the menu|Ask Ola/.test(x)), offered.join(' | '));
  assert.match(await w.ev(`${BAND}.innerText`), /Nothing else fits in that/);
  await press(/^Offer them all again$/);
  await w.until(`/Send Ola the wiring plan/.test(${BAND}.innerText)`, 'back again');
});

test('done with a press, and at the last it is time to go in, with the note one press away', async () => {
  await press(/^Done$/);
  for (let i = 0; i < 40 && !/- \[x\] Send Ola/.test(readFileSync(path.join(w.h.vaultDir, 'Projects/Lane cafe/Lane cafe.md'), 'utf8')); i++) await new Promise((r) => setTimeout(r, 100));
  assert.match(readFileSync(path.join(w.h.vaultDir, 'Projects/Lane cafe/Lane cafe.md'), 'utf8'), /- \[x\] Send Ola the wiring plan/);
  await w.ev(`window.__clock('10:58')`);
  await w.until(`/“Shop walk” is about to begin\\s+Time to go in/.test(${BAND}?.innerText ?? '')`, 'time to go in');
  await press(/^The meeting’s note$/);
  await w.until(`!!document.querySelector('.d-sheet[data-front] .cm-content') && !${BAND}`, 'its note');
});
