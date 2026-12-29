// node --test tests/window-carrying.test.mjs — who is carrying too much, on the People page of the real window: everybody's
// weeks against the pace they finish at, and what could go to somebody with room, given with a press and taken back.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FRONT = '.d-sheet[data-front]';
const PART = `[...document.querySelectorAll('${FRONT} .d-part')].find((p) => p.innerText.startsWith('Who is carrying'))`;
const CAFE = 'Projects/Lane cafe/Lane cafe.md';
const cafe = () => readFileSync(path.join(w.h.vaultDir, CAFE), 'utf8');
let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      const done = (who, n) => Array.from({ length: 8 * n }, (_, i) => `- [x] ${who} did part ${i + 1} — ${who} ✅ ${iso(-(Math.floor(i / n) * 7 + (i % n)))}`);
      const todo = ['Tile the wall', 'Hang the doors', 'Wire the lamps', 'Fit the sink', 'Seal the bench', 'Paint the lane side', 'Lay the floor', 'Build the counter'];
      put(CAFE, `---\ntype: project\nstatus: active\n---\n# Lane cafe\n\n## What's next\n${[...done('Ola Finch', 1), ...done('Dana Reyes', 3), ...todo.map((t, i) => `- [ ] ${t} — Ola Finch 📅 ${iso(3 + i * 2)}`), `- [ ] Order the cups — Dana Reyes 📅 ${iso(5)}`].join('\n')}\n`);
      for (const n of ['Ola Finch', 'Dana Reyes', 'Mira Holt']) put(`People/${n}.md`, `---\ntype: person\n---\n# ${n}\n`);
    },
  });
  await w.size(1920, 1100);
  await w.go('People', 800);
  await w.press(`${FRONT} .g-tally button`, /1\s*carrying too much/);
}, { timeout: 200000 });
after(() => w?.close());

test('everybody’s weeks stand against what they really finish, and who has too much is said first', async () => {
  await w.until(`!!(${PART})`, 'who is carrying too much');
  const said = await w.ev(`(${PART}).innerText`);
  assert.match(said, /^Who is carrying too much/);
  assert.match(said, /Ola Finch[\s\S]*About \d too many by [\s\S]*8 due, finishes about one a week[\s\S]*Dana Reyes[\s\S]*Room for about \d+ more\s+1 due, finishes about 3 a week/);
  assert.equal(await w.ev(`(${PART}).querySelectorAll('[data-over]').length > 0`), true);
});

test('what could go to somebody with room is offered with a letter to ask first', async () => {
  assert.match(await w.ev(`(${PART}).querySelector('.pp-carry-hand').innerText`), /Build the counter\s+Ola Finch has it, due [^.]+\. Dana Reyes is on Lane cafe too and has room\./);
  await w.ev(`[...(${PART}).querySelectorAll('button')].find((b) => b.innerText.trim() === 'Ask first').click()`);
  await w.until(`/^Hi Dana,\\n\\nOla has more on Lane cafe than will fit in the next few weeks\\. Could you take “Build the counter”\\? It’s due /.test(document.querySelector('textarea')?.value ?? '')`, 'the letter');
  await w.key('Escape');
  await w.until(`!document.querySelector('textarea.d-box')`, 'closed');
});

test('given with a press, it is Dana’s in the project’s note; Undo gives it back', async () => {
  const was = cafe();
  await w.press(`${FRONT} .pp-carry-hand button`, /^Give it to Dana$/);
  await w.until(`/Dana Reyes has it\\./.test(document.body.innerText)`, 'said');
  assert.match(cafe(), /- \[ \] Build the counter — Dana Reyes 📅/);
  await w.until(`[...document.querySelectorAll('.d-toast button')].some((b) => b.innerText.trim() === 'Undo')`, 'an undo');
  await w.ev(`[...document.querySelectorAll('.d-toast button')].find((b) => b.innerText.trim() === 'Undo').click()`);
  for (let i = 0; i < 40 && cafe() !== was; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(cafe(), was);
});
