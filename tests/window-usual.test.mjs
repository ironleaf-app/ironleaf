// tools/wins.sh window-usual — What usually happens, in a real window: Today says what comes round and adds it at a press,
// and a project says which steps the finished ones like it had, with the day they fall on here.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const past = (name, start, ...steps) => `---\ntype: project\nstatus: done\n---\n# ${name}\n\n## What's next\n\n${steps.map((s, i) => `- [x] ${s} 📅 ${iso(start + i * 5)} ✅ ${iso(start + i * 5)}`).join('\n')}\n`;
let w;
const file = (rel) => readFileSync(path.join(w.h.vaultDir, ...rel.split('/')), 'utf8');
before(async () => {
  w = await openWindow({ notes: (dir) => {
    mkdirSync(path.join(dir, 'Projects'), { recursive: true });
    writeFileSync(path.join(dir, 'Projects/Pier kiosk.md'), past('Pier kiosk', -200, 'Sign the lease', 'Order the coffee machine', 'Book the health inspection', 'Paint the front', 'Print the menus'));
    writeFileSync(path.join(dir, 'Projects/Station kiosk.md'), past('Station kiosk', -120, 'Order coffee machine', 'Sign lease', 'Pass the food safety check', 'Fix the awning', 'Menus printed'));
    writeFileSync(path.join(dir, 'Projects/Harbour kiosk.md'), `---\ntype: project\nstatus: active\ndue: ${iso(40)}\n---\n# Harbour kiosk\n\n## What's next\n\n- [ ] Sign the lease 📅 ${iso(4)}\n- [ ] Order the coffee machine 📅 ${iso(9)}\n`);
    writeFileSync(path.join(dir, 'Jobs.md'), `# Jobs\n\n${[-84, -63, -42, -21].map((n) => `- [x] Clean the grinder ✅ ${iso(n)}`).join('\n')}\n- [ ] Something else 📅 ${iso(3)}\n`);
  } });
  w.h.services.past.finished = [-84, -63, -42, -21].map((n) => ({ iso: iso(n), path: 'Jobs.md', project: null, words: 'Clean the grinder' }));
});
after(() => w?.close());
const front = `document.querySelector('.d-sheet[data-front]')`;
const inRow = (row, label) => w.ev(`(() => { const r = [...${front}.querySelectorAll('.d-row')].find((x) => ${row}.test(x.innerText)); const b = [...(r?.querySelectorAll('button') ?? [])].find((x) => x.innerText.trim() === ${JSON.stringify(label)}); b?.click(); return !!b; })()`);

test('Today says what comes round, and one press puts it on today; then it says no more of it', async () => {
  await w.go('today');
  await w.until(`/Clean the grinder: it comes round about now/.test(${front}?.innerText ?? '')`, 'what comes round');
  assert.match(await w.ev(`${front}.innerText`), /You do it about every three weeks, and last did 3 weeks ago/);
  assert.ok(await inRow('/comes round/', 'Add it for today'));
  await w.until(`!/it comes round about now/.test(${front}.innerText) && /Clean the grinder/.test(${front}.innerText)`, 'it to be on today');
});

test('a project says the step both finished ones had, with its day here; "Not here" is kept', async () => {
  await w.go('Harbour kiosk');
  await w.until(`/Your finished ones had these too/.test(${front}?.innerText ?? '')`, 'what is missing');
  const says = await w.ev(`${front}.innerText`);
  assert.match(says, /Menus printed/);
  assert.match(says, /Next to (?:Pier|Station) kiosk and (?:Pier|Station) kiosk\.[^]*Both had it, right at the end/);
  assert.doesNotMatch(says, /Paint the front|Fix the awning/);
  assert.ok(await inRow('/Menus printed/', 'Not here'));
  await w.until(`!/Your finished ones had these too/.test(${front}.innerText)`, 'it to go');
});

test('asked, the AI finds the one that was put differently; "Add it" makes it a step with its day', async () => {
  w.h.services.ai.says = (o) => { const n = (s) => /\[(\d+)\]/.exec(o.words.split('\n').find((l) => l.includes(s)))[1]; return `ANSWER\n[${n('health inspection')}] [${n('food safety')}]: Book the food safety inspection\n[${n('Paint the front')}]: Paint the front`; };
  await w.ev(`[...${front}.querySelectorAll('button')].find((b) => b.innerText.trim() === 'What is missing?').click()`);
  await w.until(`/Book the food safety inspection/.test(${front}.innerText)`, 'what the AI found');
  assert.doesNotMatch(await w.ev(`${front}.innerText`), /Paint the front/, 'only one had it');
  assert.ok(await inRow('/food safety/', 'Add it'));
  await w.until(`!/Your finished ones had these too/.test(${front}.innerText)`, 'it to be a step');
  assert.match(file('Projects/Harbour kiosk.md'), new RegExp(`- \\[ \\] Book the food safety inspection — by ${iso(30)}`));
});
