// node --test tests/window-said.test.mjs — what the notes already say, on Today in the real window: a word given in a letter
// and one in minutes are shown with where they were said, written about, ticked and brought back with
// Undo, and put on the list with a press.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FRONT = '.d-sheet[data-front]';
let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      for (const d of ['People', 'Meetings', 'Letters']) mkdirSync(path.join(dir, d), { recursive: true });
      writeFileSync(path.join(dir, 'People/Dana Reyes.md'), '---\ntype: person\nemail: dana@example.com\n---\n# Dana Reyes\n');
      writeFileSync(path.join(dir, 'People/Ola Finch.md'), '---\ntype: person\n---\n# Ola Finch\n');
      writeFileSync(path.join(dir, 'Letters/Slipway drawings.md'), `---\ndate: ${iso(-4)}\n---\n# Slipway drawings\n\nHi Dana,\n\nThanks for coming out. I’ll send you the slipway drawings tomorrow.\n\nIf it rains I’ll cancel the crane.\n`);
      writeFileSync(path.join(dir, 'Meetings/Slate samples.md'), `---\ntype: meeting\ndate: ${iso(-2)}\nattendees: [Ola Finch]\n---\n# Slate samples\n\n## Notes\n\nOla: I’ll bring the grey ones.\nMe: I’ll measure the north wall.\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
const PART = `[...document.querySelectorAll('${FRONT} .d-part')].find((p) => /^You said you would/.test(p.innerText))`;
const words = () => w.ev(`(${PART})?.innerText ?? ''`);
const press = (label, root = `(${PART})`) => w.ev(`(() => { const b = [...${root}.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); b?.click(); return !!b; })()`);

test('words given are shown, late first, with where they were said; what others said is not', async () => {
  await w.go('Today', 800);
  await w.until(`!!(${PART})`, 'what was promised');
  const said = await words();
  assert.match(said, /You said you would\s*2/);
  assert.match(said, /Send Dana the slipway drawings[\s\S]*“I’ll send you the slipway drawings tomorrow\.”[\s\S]*Slipway drawings[\s\S]*3 days late/);
  assert.match(said, /Measure the north wall[\s\S]*To Ola Finch/);
  assert.doesNotMatch(said, /grey ones|crane/);
});

test('one is written about, ticked, and brought back', async () => {
  const menu = async (label) => {
    await w.ev(`(() => { const r = [...(${PART}).querySelectorAll('li')].find((x) => /north wall/.test(x.innerText)); r.querySelector('button[aria-label=More]').click(); })()`);
    await w.until(`[...document.querySelectorAll('[role=menuitem]')].some((x) => x.textContent.startsWith(${JSON.stringify(label)}))`, label);
    await w.ev(`[...document.querySelectorAll('[role=menuitem]')].find((x) => x.textContent.startsWith(${JSON.stringify(label)})).click()`);
  };
  await menu('Write to Ola Finch');
  await w.until(`!!document.querySelector('dialog[open] textarea')`, 'the message');
  assert.match(await w.ev(`document.querySelector('dialog[open] textarea').value`), /^Hi Ola,\n\nI said on \w+ that I’d measure the north wall\. It isn’t done yet, and I haven’t forgotten\. I’ll have it done (on \w+|tomorrow)/);
  assert.ok(await press('Close', `document.querySelector('dialog[open]')`));
  await w.ev(`[...(${PART}).querySelectorAll('[aria-label^="Done: Measure"]')][0].click()`);
  await w.until(`!/north wall/.test((${PART})?.innerText ?? '')`, 'ticked');
  await w.until(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Undo')`, 'an Undo');
  assert.ok(await press('Undo', 'document.body'));
  await w.until(`/north wall/.test((${PART})?.innerText ?? '')`, 'back');
});

test('one press puts them on the list, each for its day, and they leave the promises', async () => {
  assert.ok(await press('Put them on my list'));
  await w.until(`!(${PART})`, 'on the list');
  await w.until(`[...document.querySelectorAll('${FRONT} .d-part')].some((p) => /^For today/.test(p.innerText) && /Send Dana the slipway drawings/.test(p.innerText) && /Measure the north wall/.test(p.innerText))`, 'tasks for today');
});
