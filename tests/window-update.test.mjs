// node --test tests/window-update.test.mjs — the update, written on the day, in the real window: on its morning it stands on
// Today written from the week, opens in the shape of the last ones, and an AI may put it in the person's voice and no more.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FRONT = '.d-sheet[data-front]';
const PART = `[...document.querySelectorAll('${FRONT} .d-part')].find((p) => p.innerText.startsWith('Today’s update'))`;
const file = () => path.join(w.h.vaultDir, `Projects/Lane cafe/Updates/Lane cafe update ${iso(0)}.md`);
let w;
before(async () => {
  w = await openWindow({
    clock: '08:30',
    notes: (dir) => {
      const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      put('Projects/Lane cafe/Lane cafe.md', `---\ntype: project\nstatus: active\n---\n# Lane cafe\n\n## What's next\n- [x] Paint the front ✅ ${iso(-3)}\n- [x] Order the lamps ✅ ${iso(-1)}\n- [x] Clear the yard ✅ ${iso(-12)}\n- [ ] Hang the sign 📅 ${iso(3)}\n- [ ] Fit the sink 📅 ${iso(-2)}\n- [ ] Invite the street 📅 ${iso(40)}\n`);
      put('Projects/Lane cafe/Dana Reyes.md', `---\ntype: person\n---\n# Dana Reyes\n\n- [ ] Her late invoice 📅 ${iso(-3)}\n- [ ] Her raise 📅 ${iso(2)}\n`);
      put('Jobs.md', `# Jobs\n\n- [x] Pay the water ✅ ${iso(-2)}\n`);
      for (const n of [-21, -14, -7]) put(`Projects/Lane cafe/Updates/Lane cafe update ${iso(n)}.md`, `# Lane cafe update ${iso(n)}\n\nHi Dana,\n\n## Done\n\n- Cleared part ${-n} of the yard.\n- Swept it.\n\n## Next\n\n- Order more paint.\n\n## Risks\n\n- None that I know of ${-n}.\n`);
      put(`Projects/Lane cafe/Meetings/${iso(-4)} Walk.md`, `---\ntype: meeting\ndate: ${iso(-4)}\n---\n# Walk\n\n## Decisions\n\n- The bench goes under the window\n`);
    },
  });
  const cafe = 'Projects/Lane cafe/Lane cafe.md';
  w.h.services.past.finished = [[-12, cafe, 'Clear the yard'], [-3, cafe, 'Paint the front'], [-2, 'Jobs.md', 'Pay the water'], [-1, cafe, 'Order the lamps']].map(([n, p, words]) => ({ iso: iso(n), path: p, project: p === cafe ? cafe : null, words }));
  await w.size(1920, 1100);
  await w.go('Today', 600);
}, { timeout: 200000 });
after(() => w?.close());

test('on its morning it stands on Today, written from the week', async () => {
  await w.until(`!!(${PART})`, 'the update');
  const said = await w.ev(`(${PART}).innerText`);
  assert.match(said, /Lane cafe update \S+[\s\S]*Written from what has happened since [^:]+: 2 done, 1 settled, 1 late or waiting and 1 to come\./);
  assert.equal(await w.ev(`[...document.querySelectorAll('${FRONT} .d-row')].filter((r) => /The next Lane cafe update/.test(r.innerText)).length`), 0, 'and it is said once');
});

test('it comes in although the notes keep changing while it is read, as they do while a sync runs', async () => {
  await w.go('Notes', 300);
  // Reading the week takes longer than the time between two changes.
  await w.ev(`(() => {
    const was = window.fetch;
    window.fetch = async (url, o) => { if (String(o?.body).includes('said:week')) await new Promise((r) => setTimeout(r, 1300)); return was(url, o); };
    const n = setInterval(() => window.__nvVaultChanged(['Jobs.md']), 500);
    window.__calm = () => { clearInterval(n); window.fetch = was; };
  })()`);
  await w.go('Today', 0);
  await w.until(PART, 'the update, with the notes still changing');
  await w.ev('window.__calm()');
});

test('it opens in the shape and the tone of the last ones, with only what the notes hold', async () => {
  await w.press(`${FRONT} .d-row button`, /^Read it$/);
  await w.until(`/Written from your week: 2 done/.test(document.querySelector('${FRONT} .n-bar.x-said')?.innerText ?? '')`, 'the strip above it');
  const text = readFileSync(file(), 'utf8');
  assert.match(text, /^# Lane cafe update \S+\n[\s\S]*Hi Dana,\n\n## Done\n\n- Painted the front\.\n- Ordered the lamps\.\n- The bench goes under the window\.\n\n## Next\n\n- Hang the sign\.\n\n## Risks\n\n- Fit the sink, which was due /);
  assert.doesNotMatch(text, /water|Clear the yard|Invite|Swept|more paint|invoice|raise/);
});

test('an AI may put it in the person’s voice; a line that changes a fact is turned away, and the draft stays', async () => {
  const strip = `document.querySelector('${FRONT} .n-bar.x-said')`;
  const before = readFileSync(file(), 'utf8');
  w.h.services.ai.says = () => '2| Ordered 12 lamps.';
  await w.press(`${FRONT} .n-bar button`, /^Put it my way$/);
  await w.until(`/changed more than the way it is put/.test(document.body.innerText)`, 'turned away');
  assert.equal(readFileSync(file(), 'utf8'), before);
  w.h.services.ai.says = () => '1| The front is painted.\n2| Ordered 12 lamps.';
  await w.press(`${FRONT} .n-bar button`, /^Put it my way$/);
  await w.until(`/The front is painted/.test(document.querySelector('${FRONT} .cm-content').innerText)`, 'in their voice');
  await w.until(`/1 line put the way you put things\\. 1 line would have changed a fact, so it stays as drafted/.test(document.body.innerText)`, 'and it says which stayed');
  assert.ok(w.h.services.ai.asked.at(-1).words.includes('Earlier update 2'));
  await w.press(`${FRONT} .n-bar button`, /^It is right$/);
  await w.until(`!${strip}`, 'and the strip goes');
});
