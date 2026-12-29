// node --test tests/window-early.test.mjs — late, said early, in the real window: a thing for somebody that won't make its
// day stands on Today with the day it would really be done; the message to them is drafted with that day; once told it is
// not offered again, and its day is moved with one press.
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
    clock: '09:00',
    notes: (dir) => {
      mkdirSync(path.join(dir, 'People'), { recursive: true });
      writeFileSync(path.join(dir, 'People/Dana Reyes.md'), '---\ntype: person\nemail: dana@example.com\n---\n# Dana Reyes\n');
      // More than two days hold.
      writeFileSync(path.join(dir, 'Shop fit.md'), `# Shop fit\n\n- [ ] Send Dana the counter drawings ⏱ 20h 📅 ${iso(2)}\n- [ ] Paint the lane door ⏱ 20h 📅 ${iso(2)}\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
const PART = `[...document.querySelectorAll('${FRONT} .d-part')].find((p) => /^Going to be late/.test(p.innerText))`;
const press = (label, root) => w.ev(`(() => { const b = [...(${root}).querySelectorAll('button')].find((x) => x.textContent.trim() ${label instanceof RegExp ? `.match(${label})` : `=== ${JSON.stringify(label)}`}); b?.click(); return !!b; })()`);

test('what is for somebody and won’t make its day is said days before, with the day it would be done', async () => {
  await w.go('Today', 800);
  await w.until(`!!(${PART})`, 'what will be late');
  const said = await w.ev(`(${PART}).innerText`);
  assert.match(said, /Send Dana the counter drawings[\s\S]*Due [\s\S]*Done [\s\S]* at this pace[\s\S]*Tell Dana/);
  assert.doesNotMatch(said, /lane door/, 'nobody waits for that');
});

test('the message has the day it would really be, and once it is taken its day moves with a press', async () => {
  assert.ok(await press('Tell Dana', PART));
  await w.until(`!!document.querySelector('.d-slip textarea')`, 'the message');
  const words = await w.ev(`document.querySelector('.d-slip textarea').value`);
  assert.match(words, /^Hi Dana,\n\nI was going to send you the counter drawings by .+\. With what’s ahead of it that won’t happen, and I’d rather say so now than on the day\. I’ll have it done .+\./);
  await w.ev(`navigator.clipboard.writeText = async () => {}`);
  assert.ok(await press('Copy it', `document.querySelector('.d-slip')`));
  await w.until(`!(${PART}) || !/counter drawings/.test((${PART}).innerText)`, 'not offered again');
  await w.until(`[...document.querySelectorAll('button')].some((b) => /^Make it /.test(b.textContent))`, 'its day a press away');
  assert.ok(await press(/^Make it /, 'document.body'));
  for (let i = 0; i < 50 && readFileSync(path.join(w.h.vaultDir, 'Shop fit.md'), 'utf8').includes(`counter drawings ⏱ 20h 📅 ${iso(2)}`); i++) await new Promise((r) => setTimeout(r, 100));
  assert.doesNotMatch(readFileSync(path.join(w.h.vaultDir, 'Shop fit.md'), 'utf8'), new RegExp(`counter drawings.*${iso(2)}`));
});
