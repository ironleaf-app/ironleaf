// node --test tests/window-half.test.mjs — the half-finished pile in the real window: where each note was left, what it waits
// for, what has turned up since, and one said to be finished stays out of it.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const SHEET = `document.querySelector('.d-sheet[data-front]')`;
const PART = `[...document.querySelectorAll('.d-sheet[data-front] section')].find((s) => /^Half finished/.test(s.innerText))`;
const TOP = 'The front room takes the long bench and six round tables along the wall.\n\n';
let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      const put = (rel, text, ago) => { const p = path.join(dir, rel); mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, text); const t = Date.now() / 1000 - ago * 86400; utimesSync(p, t, t); };
      put('Notes/Seating.md', `# Seating\n\n${TOP}We are waiting for the oven measurements from Ola. Once they are in, the tables will be\n`, 9);
      put('Notes/Signs.md', `# Signs\n\n${TOP}The lane sign is oak and hangs from the\n`, 20);
      put('Notes/Whole.md', `# Whole\n\n${TOP}The lane sign is oak and hangs from the beam.\n`, 20);
      put('Notes/Fresh.md', `# Fresh\n\n${TOP}The lane sign is oak and hangs from the\n`, 0);
      put('Notes/Call with Ola.md', '# Call with Ola\n\n- Ola sent the oven measurements: 92 cm wide and 70 deep\n', 2);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());

test('Put down has the notes left in the middle, where each stops, and none that is whole or still being written', async () => {
  await w.go('Put down', 800);
  await w.until(`!!${PART}`, 'the pile');
  const said = await w.ev(`${PART}.innerText`);
  assert.match(said, /Seating[\s\S]*Stops at “Once they are in, the tables will be”[\s\S]*Seems to be waiting for the oven measurements from Ola\./);
  assert.match(said, /Signs[\s\S]*Stops at “The lane sign is oak and hangs from the”/);
  assert.doesNotMatch(said, /Whole|Fresh/);
});

test('what it waited for has turned up: Today says so, and Carry on opens it where it stopped', async () => {
  await w.go('Today', 800);
  await w.until(`/You can finish this now/.test(${SHEET}.innerText)`, 'it on Today');
  const said = await w.ev(`${SHEET}.innerText`);
  assert.match(said, /It may be here now: “Ola sent the oven measurements: 92 cm wide and 70 deep” in Call with Ola\./);
  assert.doesNotMatch(said, /Stops at “The lane sign/, 'one that can’t go on yet isn’t brought up');
  await w.press('.d-sheet[data-front] button', /^\s*Carry on\s*$/);
  await w.until(`/the tables will be/.test(${SHEET}.querySelector('.cm-content')?.innerText ?? '')`, 'the note');
  await w.until(`/Once they are in/.test(document.getSelection().anchorNode?.parentElement?.closest('.cm-line')?.innerText ?? '')`, 'the caret on the line');
});

test('finished as it is: out of the pile, nothing written in the note, and Undo brings it back', async () => {
  const file = path.join(w.h.vaultDir, 'Notes/Signs.md');
  const was = readFileSync(file, 'utf8');
  await w.go('Put down', 800);
  await w.until(`/Signs/.test(${PART}?.innerText ?? '')`, 'the pile');
  await w.ev(`[...${PART}.querySelectorAll('button[aria-label^=More]')].at(-1).click()`);
  await w.until(`!!document.querySelector('[role=menuitem]')`, 'its menu');
  await w.press('[role=menuitem]', /It is finished as it is/);
  await w.until(`!/Signs/.test(${PART}?.innerText ?? '')`, 'it gone');
  assert.equal(readFileSync(file, 'utf8'), was);
  await w.press('.d-toast button', /Undo/);
  await w.until(`/Signs/.test(${PART}?.innerText ?? '')`, 'it back');
});
