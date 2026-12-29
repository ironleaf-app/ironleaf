// node --test tests/window-talk.test.mjs — next time you talk to them, in the real window: what there is to raise stands on
// their page and above today's note with them, is ticked where it was written, comes back, and one more is added in a line.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
      const put = (f, t) => writeFileSync(path.join(dir, f), t);
      put('People/Ola Finch.md', '---\ntype: person\n---\n# Ola Finch\n\n## To talk about\n\n- The skip on the lane\n\n## Notes\n\n- Likes tea\n');
      put('People/Tom Bradley.md', '---\ntype: person\n---\n# Tom Bradley\n');
      put('Shop fit.md', `# Shop fit\n\n- [ ] Ask Ola about the counter height 📅 ${iso(-1)}\n- [ ] Send Ola the drawings\n- [ ] Ask Tom for the key\n`);
      put('Letters/Slate.md', `---\ndate: ${iso(-3)}\n---\n# Slate\n\nHi Ola,\n\nThanks for the slates. I’ll send you the roof plan.\n\nSam\n`);
      put('Meetings/Old walk.md', `---\ntype: meeting\ndate: ${iso(-6)}\nattendees: [Ola Finch]\n---\n# Old walk\n\n## Questions\n\n- ? Who holds the lane permit? — for Ola Finch\n`);
      put('Meetings/Site walk.md', `---\ntype: meeting\ndate: ${iso(0)}\nattendees: [Ola Finch]\n---\n# Site walk\n\n## Notes\n\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
const BAR = `document.querySelector('${FRONT} .x-talk')`;
const file = (f) => readFileSync(path.join(w.h.vaultDir, f), 'utf8');
const soon = async (is, what) => { for (let i = 0; i < 60; i++) { if (is()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(what); };
const tick = (re, root) => w.ev(`(() => { const b = [...(${root}).querySelectorAll('.d-tick')].find((x) => ${re}.test(x.getAttribute('aria-label'))); b?.click(); return !!b; })()`);

test('above today’s meeting with them: from their card, your list, your letters and the question left with them', async () => {
  await w.go('Site walk', 900);
  await w.until(`!!${BAR}`, 'what to raise');
  const said = await w.ev(`${BAR}.innerText`);
  assert.match(said, /To raise with Ola\s+5 left|To raise with Ola\s+4 left/);
  for (const re of [/Ask Ola about the counter height\s+yesterday/, /The skip on the lane/, /Send Ola the roof plan\s+you said you would/, /Who holds the lane permit\?\s+asked/]) assert.match(said, re);
  assert.doesNotMatch(said, /Ask Tom|Send Ola the drawings/);
});

test('ticked as you talk, where it is written; a wrong tick is one press to take back', async () => {
  assert.ok(await tick('/counter height/', BAR));
  await soon(() => /- \[x\] Ask Ola about the counter height/.test(file('Shop fit.md')), 'ticked in the note');
  assert.ok(await tick('/skip on the lane/', BAR));
  await soon(() => /- \[x\] The skip on the lane/.test(file('People/Ola Finch.md')), 'a plain line gets its tick');
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await w.ev(`${BAR}.querySelectorAll('li[data-done]').length`), 2, 'still there, ticked');
  assert.ok(await tick('/^Not raised: Ask Ola about the counter/', BAR));
  await soon(() => /- \[ \] Ask Ola about the counter height/.test(file('Shop fit.md')), 'as it was');
});

test('a meeting gone by says nothing, and their own page has it with a line to add one', async () => {
  await w.go('Old walk', 900);
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(await w.ev(`!!${BAR}`), false);
  await w.go('People', 900);
  await w.press(`${FRONT} .d-row-main`, /^Ola Finch/);
  const PART = `[...document.querySelectorAll('${FRONT} .d-part')].find((p) => /^Next time you talk to Ola/.test(p.innerText))`;
  await w.until(`!!(${PART})`, 'their page has it');
  assert.match(await w.ev(`(${PART}).innerText`), /Ask Ola about the counter height[\s\S]*Who holds the lane permit/);
  await w.ev(`(${PART}).querySelector('input').focus()`);
  await w.type('the colour of the door');
  await w.key('Enter');
  await soon(() => /## To talk about[\s\S]*- \[ \] the colour of the door[\s\S]*## Notes/i.test(file('People/Ola Finch.md')), 'on their card');
  await w.until(`/colour of the door/i.test((${PART}).innerText)`, 'shown');
});
