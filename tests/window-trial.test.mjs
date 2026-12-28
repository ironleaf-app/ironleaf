// node --test tests/window-trial.test.mjs — Try it in pencil and Put it down in the real window: a project's step pushed
// back in pencil with nothing written, kept with one Undo; then the desk put down with a line, a task ticked while it is
// away, and the desk picked up as it lay with what changed said over it.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const PROJECT = 'Projects/Back Room/Back Room.md';
const TEXT = `---
type: project
status: active
owner: Alex Chen
due: 2026-11-27
---
# Back Room

## What's next

- [ ] Wire the lights — Priya Nair 🛫 2026-11-09 📅 2026-11-11 🆔 wire
- [ ] Sheet the walls — Alex Chen 🛫 2026-11-12 📅 2026-11-13 ⛔ wire

## Key dates

- 2026-11-20: Inspection

## Budget

| Line | Budget | Spent |
| --- | ---: | ---: |
| Wiring | $2,600 | $1,900 |
| Walls | $1,400 | $0 |
`;
const NOTE = 'Notes/Quote for the back room.md';
const WORDS = '# Quote for the back room\n\n- [ ] Ring the tiler about the grout\n\nThe tiler wants to know\n';

let w;
before(async () => {
  w = await openWindow({ notes: (dir) => {
    for (const [rel, text] of [[PROJECT, TEXT], [NOTE, WORDS]]) {
      const at = path.join(dir, ...rel.split('/'));
      mkdirSync(path.dirname(at), { recursive: true });
      writeFileSync(at, text);
    }
  } });
  await w.size(1500, 900);
}, { timeout: 240000 });
after(() => w?.close());

/** Whether one line of a note has all of these in it. */
const line = (text, ...all) => text.split('\n').some((l) => all.every((x) => l.includes(x)));
const bar = (name) => `document.querySelector('.d-sheet[data-front] .x-trial-bar[aria-label^="${name}"]')`;

test('a step is pushed back in pencil, and nothing is written until it is kept', { timeout: 60000 }, async () => {
  await w.go('Back Room', 900);
  await w.press('.d-sheet[data-front] button', /Try it in pencil/);
  await w.until(bar('Wire the lights'), 'the plan is drawn');
  const was = w.file(PROJECT);
  await w.ev(`${bar('Wire the lights')}.focus()`);
  await w.key('Shift+ArrowRight');
  await w.until(`/Mon 16 Nov to Wed 18 Nov, 7 days later/.test(${bar('Wire the lights')}?.getAttribute('aria-label'))`, 'a week later in pencil');
  await w.until(`/7 days later/.test(${bar('Sheet the walls')}?.getAttribute('aria-label'))`, 'and what waits on it came too');
  await w.until(`/Fri 13 Nov/.test(document.querySelector('.x-trial-does')?.innerText) && /Fri 20 Nov/.test(document.querySelector('.x-trial-does')?.innerText)`, 'the finish is said as it was and as it would be');
  assert.equal(w.file(PROJECT), was, 'the note is as it was');
  for (const width of [1280, 760]) {
    await w.size(width, 900);
    assert.deepEqual(await w.lint(), [], `nothing lies over anything at ${width}`);
  }
  await w.size(1500, 900);

  await w.press('.d-sheet[data-front] .d-btn', /Keep this/);
  await w.until(`document.querySelectorAll('dialog[open] .x-trial-keep tbody tr').length === 2`, 'both changes are listed first');
  assert.equal(w.file(PROJECT), was, 'and still nothing is written');
  await w.key('Enter');
  const kept = await w.saved(PROJECT, (text) => line(text, 'Wire the lights', '🛫 2026-11-16', '2026-11-18'), 'kept');
  assert.ok(line(kept, 'Sheet the walls', 'Alex Chen', '🛫 2026-11-19', '2026-11-20'), 'with what waits on it');
  await w.press('.d-toast button', /Undo/);
  await w.saved(PROJECT, /🛫 2026-11-09 📅 2026-11-11[^]*🛫 2026-11-12 📅 2026-11-13/, 'one Undo takes both back');
  await w.until(`/7 days later/.test(${bar('Wire the lights')}?.getAttribute('aria-label'))`, 'and the try is there again');
  assert.deepEqual(await w.errors(), []);
});

test('the desk is put down with a line, and picked up as it lay with what changed', { timeout: 60000 }, async () => {
  await w.go('Quote for the back room', 900);
  await w.atEnd();
  await w.key('Control+Alt+p');
  await w.until(`document.querySelector('dialog[open] textarea')?.value`, 'a guess is offered');
  assert.match(await w.ev(`document.querySelector('dialog[open]').innerText`), /in Quote for the back room/, 'and says where it is from');
  await w.type('ring the tiler');
  await w.key('Enter');
  await w.until(`!document.querySelector('.d-sheet[aria-label="Quote for the back room"]')`, 'the desk clears');

  writeFileSync(path.join(w.h.vaultDir, ...NOTE.split('/')), WORDS.replace('- [ ]', '- [x]'));
  await w.h.services.rescan(NOTE);

  await w.go('What you put down', 700);
  await w.until(`/ring the tiler/.test(document.querySelector('.x-trial-down')?.innerText) && /ticked/.test(document.querySelector('.x-trial-down')?.innerText)`, 'the page says what was next and what changed');
  assert.deepEqual(await w.lint(), []);
  await w.press('.x-trial-down .d-btn', /Pick it up/);
  await w.until(`/You were about to: ring the tiler/.test(document.querySelector('.d-sheet[data-front] .x-trial-strip')?.innerText)`, 'the strip is over the sheet');
  assert.equal(await w.title(), 'Quote for the back room');
  await w.press('.x-trial-strip .d-btn', /Done with this/);
  await w.until(`!document.querySelector('.x-trial-strip')`, 'and goes when it is done with');
  await w.go('What you put down', 700);
  await w.until(`/Nothing is put down/.test(document.querySelector('.d-sheet[data-front]')?.innerText)`, 'nothing is left there');
  assert.deepEqual(await w.errors(), []);
});
