// node --test tests/window-carry.test.mjs — a day moved in the real window, by a press and by typing: the message says
// what still says the old day, the box shows each line, one Keep changes them, one Undo takes it all back to the letter.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const at = new Date();
const dayOf = (n) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const long = (d) => d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const old = dayOf(30);
const NOTES = {
  'Boathouse.md': `# Boathouse\n\n- [ ] Slate floor laid 📅 ${iso(old)} 🆔 slate\n- [ ] Bring in the counter ⛔ slate 📅 ${iso(old)}\n\nSee [[Letter to the landlord]].\n`,
  'Letter to the landlord.md': `Dear Priya,\n\nThe slate floor is laid on ${long(old)}, and the keys are yours the week after.\n`,
  'Meetings/First walk.md': `---\ntype: meeting\ndate: ${iso(dayOf(-20))}\n---\nSlate floor laid by ${long(old)}, they said.\n`,
  'Other.md': `Lunch with Tom on ${long(old)}.\n`,
};
let w;
before(async () => {
  w = await openWindow({ notes: (dir) => { mkdirSync(path.join(dir, 'Meetings'), { recursive: true }); for (const [f, t] of Object.entries(NOTES)) writeFileSync(path.join(dir, f), t); } });
  await w.size(1500, 1000);
}, { timeout: 200000 });
after(() => w?.close());
const read = (rel) => readFileSync(path.join(w.h.vaultDir, rel), 'utf8');
const until = async (is, what) => { for (let i = 0; i < 60; i++) { if (is()) return; await wait(100); } assert.fail(what); };
const press = (words, root = 'body') => w.ev(`(() => { const b = [...document.querySelectorAll('${root} button')].find((x) => x.textContent.trim() === ${JSON.stringify(words)}); b?.click(); return !!b; })()`);
const said = () => w.ev(`document.querySelector('.d-toast')?.innerText ?? ''`);

test('a day typed into a note is seen to have moved, and the lines that say the old one are shown', async () => {
  await w.go('Boathouse', 900);
  // As a person does it: the day in the line put over with another.
  await w.ev(`window.nv.tasks.setDue('Boathouse.md', 2, ${JSON.stringify(NOTES['Boathouse.md'].split('\n')[2].replace('- [ ] ', ''))}, ${JSON.stringify(iso(dayOf(37)))}, null)`);
  await w.until(`(window.nv.carry.latest(), /still say/.test(document.querySelector('.d-toast')?.innerText ?? ''))`, 'the message');
  assert.match(await said(), /1 other place still says .*, and 1 task waiting on it is now too early\./);
  assert.ok(await press('See them', '.d-toast'));
  await w.until(`!!document.querySelector('.x-carry')`, 'the box');
  const box = await w.ev(`document.querySelector('.x-carry').innerText`);
  assert.match(box, /These say the same thing[\s\S]*The slate floor is laid on[\s\S]*These wait on it[\s\S]*Bring in the counter[\s\S]*Records of a day gone[\s\S]*First walk/);
  assert.doesNotMatch(box, /Lunch|⛔|🆔|📅/);
  assert.deepEqual(await w.ev(`[...document.querySelectorAll('.x-carry .d-tick')].map((t) => t.getAttribute('aria-checked'))`), ['true', 'true', 'false']);
});

test('one press changes them, each day in the way it was written, and one Undo takes it back', async () => {
  const was = Object.keys(NOTES).map(read);
  assert.ok(await press('Change 2 places', '.x-carry'));
  await until(() => read('Letter to the landlord.md') !== NOTES['Letter to the landlord.md'], 'the letter changed');
  assert.ok(read('Letter to the landlord.md').includes(`laid on ${long(dayOf(37))}, and the keys`));
  assert.equal(read('Meetings/First walk.md'), NOTES['Meetings/First walk.md'], 'what was said then is left');
  assert.equal(read('Other.md'), NOTES['Other.md']);
  await w.until(`/Changed in 2 places/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'said so');
  assert.ok(await press('Undo', '.d-toast'));
  await until(() => read('Letter to the landlord.md') === NOTES['Letter to the landlord.md'], 'taken back');
  assert.deepEqual(Object.keys(NOTES).map(read), was);
});

test('left for now, it waits in one line on Today', async () => {
  await w.go('Today', 900);
  await w.until(`/still say a day that has moved/.test(document.querySelector('.d-sheet[data-front]')?.innerText ?? '')`, 'the line on Today');
});
