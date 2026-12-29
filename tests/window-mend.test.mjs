// node --test tests/window-mend.test.mjs — a day that slips, in the real window: a job whose time went by is given another
// with one press and put back to the letter with one Undo; a meeting said to be still going pushes what it runs into, and
// whoever it keeps waiting has a message written; what moves to another day says who may want to know.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const T = iso(0);
const REL = 'Boat shed.md';
const TEXT = `# Boat shed

- [ ] Order the battens 📅 ${T} 09:00
- [ ] Ring the slate supplier 📅 ${T} 11:15
- [ ] Send Dana the slipway drawings ⏱ 2h 📅 ${T} 15:00 ⏫
- [ ] Sort the paint tins ⏱ 1h 📅 ${T} 17:00
`;
const FRONT = '.d-sheet[data-front]';
let w;
before(async () => {
  w = await openWindow({
    clock: '10:05',
    notes: (dir) => {
      for (const d of ['People', 'Meetings']) mkdirSync(path.join(dir, d), { recursive: true });
      writeFileSync(path.join(dir, REL), TEXT);
      writeFileSync(path.join(dir, 'People/Dana Reyes.md'), '---\ntype: person\nemail: dana@example.com\n---\n# Dana Reyes\n');
      writeFileSync(path.join(dir, 'People/Ola Finch.md'), '---\ntype: person\n---\n# Ola Finch\n');
      writeFileSync(path.join(dir, 'Meetings/Slipway walk.md'), `---\ntype: meeting\ndate: ${T}\ntime: "10:00"\nattendees: [Ola Finch]\n---\n# Slipway walk\n`);
      writeFileSync(path.join(dir, 'Meetings/Slate samples.md'), `---\ntype: meeting\ndate: ${T}\ntime: "11:00"\nattendees: [Dana Reyes, Ola Finch]\n---\n# Slate samples\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
const read = () => readFileSync(path.join(w.h.vaultDir, REL), 'utf8');
const mend = () => w.ev(`document.querySelector('.t-mend')?.innerText ?? ''`);
const press = (words, root = FRONT) => w.ev(`(() => { const b = [...document.querySelectorAll('${root} button')].find((x) => x.textContent.trim() === ${JSON.stringify(words)}); b?.click(); return !!b; })()`);
const clock = (hm) => w.ev(`window.__clock('${hm}')`);

test('a job whose time went by is offered the next room there is, kept with a press and taken back with Undo', async () => {
  await w.go('Today', 800);
  await w.until(`/One thing’s time has gone by/.test(document.querySelector('.t-mend')?.innerText ?? '')`, 'the day has slipped');
  assert.match(await mend(), /There is still room for it today\.[\s\S]*Order the battens[\s\S]*9 am 12:05 pm/);
  assert.equal(read(), TEXT, 'nothing is written until it is asked for');
  assert.ok(await press('Move it'));
  await w.until(`!document.querySelector('.t-mend')`, 'put right');
  assert.match(read(), new RegExp(`Order the battens .*${T}.*12:05`));
  assert.ok(await press('Undo', 'body'));
  await w.until(`!!document.querySelector('.t-mend')`, 'taken back');
  assert.equal(read(), TEXT);
  assert.ok(await press('Leave it'));
  await w.until(`!document.querySelector('.t-mend')`, 'left as it is');
});

test('a meeting still going pushes what it runs into, and the one kept waiting has a message written', async () => {
  await clock('10:57');
  await w.until(`[...document.querySelectorAll('${FRONT} .t-meets button')].some((b) => b.textContent === 'Still going')`, 'it can be said', 40000);
  assert.ok(await press('Still going'));
  await w.until(`/“Slipway walk” is still going/.test(document.querySelector('.t-mend')?.innerText ?? '')`, 'said so');
  const said = await mend();
  assert.match(said, /“Slate samples” at 11 am will start about 15 minutes late\./);
  assert.match(said, /Write to Dana/);
  assert.doesNotMatch(said, /Write to Ola/, 'Ola is in the meeting that is running over');
  assert.ok(await press('Write to Dana'));
  await w.until(`!!document.querySelector('dialog[open] textarea')`, 'the message');
  assert.match(await w.ev(`document.querySelector('dialog[open] textarea').value`), /^Hi Dana,\n\nI’m running about 15 minutes late, so “Slate samples” will start closer to 11:15 am than 11 am\./);
  assert.equal(await w.ev(`document.querySelector('dialog[open] input[type=email]').value`), 'dana@example.com');
  assert.ok(await press('Close', 'dialog[open]'));
});

test('late in the day, what has no room moves to a day that has it, and who it names may want to know', async () => {
  await clock('17:40');
  await w.until(`/There is no room left today/.test(document.querySelector('.t-mend')?.innerText ?? '')`, 'nothing fits', 40000);
  assert.ok(await w.ev(`[...document.querySelectorAll('.t-mend button')].find((b) => /^Move (all|both)/.test(b.textContent))?.click() ?? true`));
  await w.until(`/Dana Reyes may want to know/.test(document.querySelector('.t-mend')?.innerText ?? '')`, 'who to tell');
  const text = read();
  assert.match(text, /Send Dana the slipway drawings/);
  assert.ok(!new RegExp(`(battens|supplier|drawings).*${T}`).test(text), text);
  assert.match(text, new RegExp(`Sort the paint tins.*${T} 17:00`), 'its time is not over');
  assert.ok(await press('Write to Dana'));
  await w.until(`!!document.querySelector('dialog[open] textarea')`, 'the message');
  assert.match(await w.ev(`document.querySelector('dialog[open] textarea').value`), /“Send Dana the slipway drawings” will now be (on \w+|tomorrow)/);
  assert.ok(await press('Close', 'dialog[open]'));
  assert.ok(await press('No need'));
  await w.until(`!document.querySelector('.t-mend')`, 'done with');
});
