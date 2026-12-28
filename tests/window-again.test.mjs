// tools/wins.sh window-again — The next note, already started, in a real window: offered on Today, begun by a press, undone,
// and left alone when it isn't wanted.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const text = (d, open) => `# Crew meeting ${d}\n\n## Safety\n\nHats on past the gate.\n\n## Said\n\nOn ${d}.\n\n- [${open ? ' ' : 'x'}] Ring the painter\n`;
let w;
const there = (d) => path.join(w.h.vaultDir, `Crew/Crew meeting ${d}.md`);
before(async () => {
  w = await openWindow({ notes: (dir) => { mkdirSync(path.join(dir, 'Crew'), { recursive: true }); for (const n of [-20, -13, -6]) writeFileSync(path.join(dir, `Crew/Crew meeting ${iso(n)}.md`), text(iso(n), n === -6)); } });
  await w.go('Today');
});
after(() => w?.close());
const line = `[...document.querySelectorAll('.d-row')].find((r) => /The next Crew meeting is tomorrow/.test(r.innerText))`;

test('the next of a weekly note is offered the day before, and nothing is made until it is asked for', async () => {
  await w.until(line, 'it is offered on Today');
  assert.match(await w.ev(`${line}.innerText`), /You write one every week, on a \w+\. One thing is still open from the last\./);
  assert.equal(existsSync(there(iso(1))), false);
});

test('a press begins it with what they all have and what is still open, and Undo takes it away', async () => {
  await w.ev(`[...${line}.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Start it').click()`);
  await w.until(`/Begun from the last three/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'it is begun');
  assert.equal(readFileSync(there(iso(1)), 'utf8'), `# Crew meeting ${iso(1)}\n\n## Still open from last time\n\n- Ring the painter\n\nFrom [[Crew meeting ${iso(-6)}]].\n\n## Safety\n\nHats on past the gate.\n\n## Said\n`);
  await w.until(`[...document.querySelectorAll('.d-toast button')].find((b) => b.innerText.trim() === 'Undo')`, 'an undo');
  await w.ev(`[...document.querySelectorAll('.d-toast button')].find((b) => b.innerText.trim() === 'Undo').click()`);
  for (let i = 0; i < 40 && existsSync(there(iso(1))); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(existsSync(there(iso(1))), false);
});

test('not this time, and it is not offered again', async () => {
  await w.go('Today');
  await w.until(line, 'it is offered again');
  await w.ev(`[...${line}.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Not now').click()`);
  await w.until(`[...document.querySelectorAll('[role^="menuitem"]')].find((m) => /Not this time/.test(m.innerText))`, 'the ways to say no');
  await w.ev(`[...document.querySelectorAll('[role^="menuitem"]')].find((m) => /Not this time/.test(m.innerText)).click()`);
  await w.until(`!(${line})`, 'it is gone from Today');
});
