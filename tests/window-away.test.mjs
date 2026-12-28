// tools/wins.sh window-away — Going away, in a real window: the days are put in, what falls in them is laid out with what
// becomes of each, one press puts it all in place, and the note for the others says who has what.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let w;
const plan = () => readFileSync(path.join(w.h.vaultDir, 'Projects', 'Pier.md'), 'utf8');
before(async () => {
  w = await openWindow({ notes: (dir) => {
    for (const d of ['People', 'Projects']) mkdirSync(path.join(dir, d), { recursive: true });
    writeFileSync(path.join(dir, 'People/Dana Holt.md'), '---\ntype: person\n---\n# Dana Holt\n');
    writeFileSync(path.join(dir, 'Projects/Pier.md'), `---\ntype: project\nstatus: active\n---\n# Pier\n\n## What's next\n\n- [ ] Order the planks 📅 ${iso(8)}\n- [ ] Paint the rail 📅 ${iso(40)}\n- [ ] Send the drawings — Dana Holt 📅 ${iso(9)}\n`);
  } });
});
after(() => w?.close());
const front = `document.querySelector('.d-sheet[data-front]')`;
const set = (n, v) => w.ev(`(() => { const i = ${front}.querySelectorAll('input[type=date]')[${n}]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const words = () => w.ev(`${front}.innerText`);

test('what falls in the days is laid out, mine apart from what the others carry on with', async () => {
  await w.go('away');
  await w.until(`${front}?.querySelectorAll('input[type=date]').length === 2`, 'the page');
  await set(0, iso(6));
  await set(1, iso(14));
  await w.until(`/Order the planks/.test(${front}.innerText)`, 'what falls in it');
  const said = await words();
  assert.match(said, /Send the drawings/);
  assert.doesNotMatch(said, /Paint the rail/, 'nothing that can wait');
});

test('one press puts it in place as one change; Today says so; Undo takes it back', async () => {
  const was = plan();
  await w.ev(`[...${front}.querySelectorAll('button')].find((b) => /Put these in place/.test(b.innerText)).click()`);
  const t = Date.now();
  while (plan() === was && Date.now() - t < 5000) await new Promise((r) => setTimeout(r, 50));
  assert.notEqual(plan(), was);
  assert.match(plan(), /Send the drawings — Dana Holt/, 'what is somebody else’s is left with them');
  assert.match(plan(), new RegExp(`Paint the rail 📅 ${iso(40)}`));
  await w.key('Control+z');
  const u = Date.now();
  while (plan() !== was && Date.now() - u < 5000) await new Promise((r) => setTimeout(r, 50));
  assert.equal(plan(), was);
  await w.go('today');
  await w.until(`/You are away from/.test(${front}.innerText)`, 'the line on Today');
});

test('the note for the others says when, who has what, and opens', async () => {
  await w.go('away');
  await w.until(`/Write the note for the others/.test(${front}?.innerText ?? '')`, 'the page again');
  const had = new Set(readdirSync(w.h.vaultDir, { recursive: true }).map(String));
  await w.ev(`[...${front}.querySelectorAll('button')].find((b) => /Write the note for the others/.test(b.innerText)).click()`);
  let made;
  const t = Date.now();
  while (!made && Date.now() - t < 5000) { await new Promise((r) => setTimeout(r, 60)); made = readdirSync(w.h.vaultDir, { recursive: true }).map(String).find((f) => /\.md$/.test(f) && !had.has(f)); }
  assert.ok(made, 'a note is made');
  const text = readFileSync(path.join(w.h.vaultDir, made), 'utf8');
  assert.match(text, /Dana Holt/);
  assert.match(text, /Send the drawings/);
  assert.doesNotMatch(text, /Paint the rail/);
});
