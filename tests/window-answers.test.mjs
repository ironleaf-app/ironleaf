// tools/wins.sh window-answers — The questions still open, in a real window: Today offers to look, what a later note says
// stands under its question, and one press writes it there with where it came from. Nothing is asked before the press.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const KICK = `Meetings/${iso(-9)} Kick off.md`;
let w;
const note = (rel) => readFileSync(path.join(w.h.vaultDir, ...rel.split('/')), 'utf8');
before(async () => {
  w = await openWindow({ notes: (dir) => {
    for (const d of ['Meetings', 'People', 'Projects']) mkdirSync(path.join(dir, d), { recursive: true });
    writeFileSync(path.join(dir, 'People/Dana Holt.md'), '---\ntype: person\n---\n# Dana Holt\n');
    writeFileSync(path.join(dir, 'Projects/Pier.md'), '---\ntype: project\nstatus: active\n---\n# Pier\n\n## What\'s next\n\n- [ ] Order the planks\n');
    writeFileSync(path.join(dir, KICK), `---\ntype: meeting\ndate: ${iso(-9)}\nproject: "[[Pier]]"\n---\n# Kick off\n\n## Questions\n\n- ? When does the crane come — asked by Dana Holt\n- ? How much is the scaffold\n`);
    writeFileSync(path.join(dir, `Meetings/${iso(-3)} Site visit.md`), `---\ntype: meeting\ndate: ${iso(-3)}\n---\n# Site visit\n\n## Notes\n\n- Crane is booked for the 15th, first thing\n- The scaffold quote came back at $4,200\n`);
    writeFileSync(path.join(dir, 'Kept back.md'), `---\ndate: ${iso(-1)}\n---\nThe scaffold is $9,999 in this one.\n`);
  } });
  w.h.services.ai.keptFrom.push('Kept back.md');
});
after(() => w?.close());
const front = `document.querySelector('.d-sheet[data-front]')`;
const press = (label, n = 0) => w.ev(`[...${front}.querySelectorAll('button')].filter((b) => b.innerText.trim() === ${JSON.stringify(label)})[${n}].click()`);
/** What the AI would say: the line that holds these words. */
const says = (of) => (o) => of.map(([q, words, answer]) => {
  const i = o.words.split('\n').find((l) => l.includes(words))?.match(/\[(\d+)\]/)?.[1];
  return i ? `${q}: ${i}: ${answer}` : `${q}: 0`;
}).join('\n');

test('Today offers to look, and only a press asks: the lines that may say, and none from a note the AI may not read', async () => {
  await w.go('today');
  await w.until(`/Two questions from meetings are waiting/.test(${front}?.innerText ?? '')`, 'the line on Today');
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(w.h.services.ai.asked.length, 0);
  w.h.services.ai.says = says([[1, 'Crane is booked', 'the 15th, first thing'], [2, 'scaffold quote', '$4,200']]);
  await press('Look for answers');
  await w.until(`/Two questions from meetings may have their answers/.test(${front}.innerText)`, 'what was found');
  assert.equal(w.h.services.ai.asked.length, 1);
  assert.doesNotMatch(w.h.services.ai.asked[0].words, /9,999/);
  assert.ok(!w.h.services.ai.asked[0].of.includes('Kept back.md'));
  assert.doesNotMatch(note(KICK), /answer/, 'nothing is written until it is said');
});

test('on the questions page it stands under its question; one press writes it there, and Undo takes it out', async () => {
  await w.ev(`[...${front}.querySelectorAll('.d-row')].find((r) => /may have their answers/.test(r.innerText)).querySelector('button').click()`);
  await w.until(`/This may be the answer/.test(${front}.innerText) && /Not answered yet/.test(${front}.innerText)`, 'the questions');
  const words = await w.ev(`${front}.innerText`);
  assert.match(words, /This may be the answer: .?the 15th, first thing.?, in .*Site visit/);
  assert.match(words, /\$4,200/);
  await w.ev(`[...${front}.querySelectorAll('.d-row')].find((r) => /crane come/.test(r.innerText)).querySelectorAll('button').forEach((b) => b.innerText.trim() === 'That answers it' && b.click())`);
  await w.until(`!/This may be the answer: .?the 15th/.test(${front}.innerText)`, 'it to be answered');
  assert.match(note(KICK), new RegExp(`- \\? When does the crane come — asked by Dana Holt — answer: the 15th, first thing \\(\\[\\[${iso(-3)} Site visit\\]\\]\\)`));
  await w.ev(`[...document.querySelectorAll('.d-toast button')].find((b) => b.innerText.trim() === 'Undo').click()`);
  await w.until(`/This may be the answer: .?the 15th/.test(${front}.innerText)`, 'it to be open again');
  assert.doesNotMatch(note(KICK), /answer:/);
});

test('on the project page too; "Not it" is remembered, and the same line is not put to the AI for it again', async () => {
  await w.go('Pier');
  await w.until(`/Open questions/.test(${front}.innerText) && /This may be the answer/.test(${front}.innerText)`, 'the project');
  await w.ev(`[...${front}.querySelectorAll('.d-row')].find((r) => /scaffold/.test(r.innerText)).querySelectorAll('button').forEach((b) => b.innerText.trim() === 'Not it' && b.click())`);
  await w.until(`!/\\$4,200/.test(${front}.innerText)`, 'it to be gone');
  await press('Look for answers');
  const t = Date.now();
  while (w.h.services.ai.asked.length < 2 && Date.now() - t < 5000) await new Promise((r) => setTimeout(r, 50));
  const second = w.h.services.ai.asked[1].words;
  assert.doesNotMatch(second.slice(second.indexOf('How much is the scaffold')), /4,200/);
});
