// node --test tests/window-decided.test.mjs — writing about something already settled, in the real window: what was settled
// stands under the page with its day and who was there, without the page moving; put in with a press, or sent away for good.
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
      mkdirSync(path.join(dir, 'Projects/Barn roof/Meetings'), { recursive: true });
      const put = (f, t) => writeFileSync(path.join(dir, 'Projects/Barn roof', f), t);
      put('Barn roof.md', '---\ntype: project\nstatus: active\n---\n# Barn roof\n\nA new roof.\n');
      put('Order list.md', `# Order list\n\n${'Nails, battens and felt.\n\n'.repeat(30)}\n`);
      put('Meetings/Slate samples.md', `---\ntype: meeting\ndate: ${iso(-9)}\nattendees: [Ola Finch, Dana Reyes]\n---\n# Slate samples\n\n## Decisions\n\n- Keep the grey slate on the north side\n- Copper flashing on both valleys\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
const BAR = `document.querySelector('${FRONT} .x-below')`;
const press = (label) => w.ev(`(() => { const b = [...${BAR}.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)} || x.getAttribute('aria-label') === ${JSON.stringify(label)}); b?.click(); return !!b; })()`);
const file = () => readFileSync(path.join(w.h.vaultDir, 'Projects/Barn roof/Order list.md'), 'utf8');
const soon = async (is, what) => { for (let i = 0; i < 80; i++) { if (is()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(what); };
const lineTop = () => w.ev(`(() => { const l = [...document.querySelectorAll('${FRONT} .cm-line')].find((x) => /red slate/.test(x.textContent)); return Math.round(l.getBoundingClientRect().top); })()`);

test('it comes while the paragraph is written, and what is written stays in sight', async () => {
  await w.go('Order list', 900);
  assert.equal(await w.ev(`!!${BAR}`), false, 'nothing on opening it');
  await w.atEnd();
  await w.type('What about a red slate for the north side?');
  const top = await lineTop();
  await w.until(`!!${BAR}`, 'what was settled');
  await new Promise((r) => setTimeout(r, 250));
  const now = await lineTop();
  assert.ok(now === top || now < top, 'the line never goes down');
  assert.ok(await w.ev(`(() => { const l = [...document.querySelectorAll('${FRONT} .cm-line')].find((x) => /red slate/.test(x.textContent)); return l.getBoundingClientRect().bottom <= ${BAR}.getBoundingClientRect().top; })()`), 'what is being written is still in sight');
  const said = await w.ev(`${BAR}.innerText`);
  assert.match(said, /You settled this (?:on )?.*with Ola Finch and Dana Reyes: “Keep the grey slate on the north side”, in Slate samples\./);
});

test('put in, it is written after the paragraph with a link, and is not said again', async () => {
  assert.ok(await press('Put it in'));
  await soon(() => /What about a red slate for the north side\? \(settled (?:on )?[^)]+ in \[\[Slate samples\]\]: keep the grey slate on the north side\)/.test(file()), 'written');
  await w.until(`!${BAR}`, 'gone');
});

test('sent away, it is never brought up again', async () => {
  await w.key('Enter');
  await w.key('Enter');
  await w.type('Copper flashing in the valleys costs more');
  await w.until(`!!${BAR}`, 'the other one');
  assert.match(await w.ev(`${BAR}.innerText`), /Copper flashing on both valleys/);
  assert.ok(await press('Not about this'));
  await w.until(`!${BAR}`, 'gone');
  await w.type(' than lead flashing');
  await new Promise((r) => setTimeout(r, 1800));
  assert.equal(await w.ev(`${BAR}?.innerText ?? ''`), '');
});
