// tools/wins.sh window-ends — What decides a project's finish, on its page in a real window: the step that holds the
// rest, who has it and how late theirs usually are, and what is left out.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const done = Array.from({ length: 5 }, (_, i) => `- [x] Send set ${i + 1} — Dana Holt 📅 ${iso(-60 + i * 7)} ✅ ${iso(-50 + i * 7)}`).join('\n');
const project = (steps, due) => `---\ntype: project\nstatus: active\ndue: ${iso(due)}\n---\n# Hut\n\n## What's next\n\n${steps}\n`;
let w;
before(async () => {
  w = await openWindow({ notes: (dir) => {
    mkdirSync(path.join(dir, 'Projects'), { recursive: true });
    mkdirSync(path.join(dir, 'People'), { recursive: true });
    writeFileSync(path.join(dir, 'People/Dana Holt.md'), '---\ntype: person\n---\n# Dana Holt\n');
    writeFileSync(path.join(dir, 'Projects/Hill hut.md'), project(`- [ ] Final drawings — Dana Holt 📅 ${iso(16)} 🆔 dr\n- [ ] Order the panels 📅 ${iso(18)} 🆔 pa ⛔ dr\n- [ ] Fit the roof 📅 ${iso(20)} ⛔ pa\n- [ ] Paint the door 📅 ${iso(6)}\n- [ ] Write the handover\n${done}`, 22).replace('# Hut', '# Hill hut'));
    writeFileSync(path.join(dir, 'Projects/Thin plan.md'), project(`- [ ] One thing 📅 ${iso(4)}\n- [ ] Another\n- [ ] A third\n- [ ] A fourth`, 22).replace('# Hut', '# Thin plan'));
  } });
});
after(() => w?.close());
const box = `document.querySelector('.d-sheet[data-front] .pj-ends')`;

test('it follows the steps that hold each other up, says whose are late, and names the one to press', async () => {
  await w.go('Hill hut');
  await w.until(box, 'what decides it');
  const says = await w.ev(`${box}.innerText`);
  const rows = await w.ev(`[...${box}.querySelectorAll('li b')].map((b) => b.innerText)`);
  assert.deepEqual(rows, ['Final drawings', 'Order the panels', 'Fit the roof', 'All of it']);
  assert.match(says, /Dana Holt has it, due .+\. Their things are usually 10 days late\./);
  assert.match(says, /The one to press: done today, it all ends/);
  assert.match(says, /after it is due\./);
  assert.match(says, /One step has no day, so it isn’t counted/);
  assert.equal(await w.ev(`[...${box}.querySelectorAll('i')].some((i) => i.hasAttribute('data-over') && i.offsetWidth > 2)`), true, 'what runs past the day it is due is marked');
});

test('with most of its steps on no day it says nothing about its end', async () => {
  await w.go('Thin plan');
  await w.until(`/A fourth/.test(document.querySelector('.d-sheet[data-front]')?.innerText ?? '')`, 'the project');
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(await w.ev(`!!${box}`), false);
});
