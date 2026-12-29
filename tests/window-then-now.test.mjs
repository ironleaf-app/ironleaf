// node --test tests/window-then-now.test.mjs — then and now, in the real window: a project's page says how its plan has
// changed since it was first agreed, opens the meeting that agreed it at the line, and can be held against another day.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ms = (n) => Date.parse(`${iso(n)}T11:00:00`);
const P = 'Projects/Lane cafe/Lane cafe.md';
const plan = (steps, due) => `---\ntype: project\nstatus: active\ndue: ${due}\n---\n# Lane cafe\n\n## What's next\n${steps.map((s) => `- [ ] ${s}`).join('\n')}\n`;
const FIRST = ['Order the counter', 'Paint the front', 'Fit the sink', 'Print the menus'];
const FRONT = '.d-sheet[data-front]';
const PART = `[...document.querySelectorAll('${FRONT} .d-part')].find((p) => /^Then and now/.test(p.innerText))`;
let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Projects/Lane cafe'), { recursive: true });
      mkdirSync(path.join(dir, 'Meetings'), { recursive: true });
      writeFileSync(path.join(dir, P), plan(['Order the counter', 'Paint the front', 'Fit the sink', 'Put a ramp at the door', 'Hang the sign outside'], iso(30)));
      writeFileSync(path.join(dir, `Meetings/${iso(-10)} Site meeting.md`), `---\ntype: meeting\ndate: ${iso(-10)}\nproject: "[[Lane cafe]]"\n---\n# Site meeting\n\n## Decisions\n- Put a ramp at the front door before anybody opens.\n`);
    },
    copies: { [P]: [{ at: ms(-30), text: plan(FIRST, iso(14)) }, { at: ms(-9), text: plan([...FIRST, 'Put a ramp at the door'], iso(14)) }] },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());

test('the page says what has changed since the plan was first agreed, and which meeting agreed to it', async () => {
  await w.go('Lane cafe', 900);
  await w.until(`!!(${PART})`, 'then and now');
  const said = await w.ev(`(${PART}).innerText`);
  assert.match(said, /2 steps added and 1 taken out\. The last day is 16 days later\. No meeting note says who agreed to 3 of the 4\./);
  assert.match(said, /4 steps[\s\S]*5 steps/);
  assert.match(said, /Put a ramp at the door[\s\S]*Added [\s\S]*Agreed in \d+ \w+ Site meeting\n/);
  assert.match(said, /Hang the sign outside\nAdded today\n/);
  assert.match(said, /Print the menus\s+Taken out/);
});

test('it can be held against another day, and a change opens the meeting that agreed it', async () => {
  assert.ok(await w.ev(`(() => { const b = [...(${PART}).querySelectorAll('button')].find((x) => /^Since /.test(x.textContent.trim())); b?.click(); return !!b; })()`));
  await w.until(`document.querySelectorAll('[role^=menuitem]').length === 2`, 'the two days');
  await w.ev(`document.querySelectorAll('[role^=menuitem]')[1].click()`);
  await w.until(`(${PART}) && !/ramp/.test((${PART}).innerText)`, 'the later plan has the ramp in it');
  await w.ev(`[...(${PART}).querySelectorAll('button')].find((x) => /^Since /.test(x.textContent.trim())).click()`);
  await w.until(`document.querySelectorAll('[role^=menuitem]').length === 2`, 'the two days again');
  await w.ev(`document.querySelectorAll('[role^=menuitem]')[0].click()`);
  await w.until(`/ramp/.test((${PART})?.innerText ?? '')`, 'the first plan');
  await w.ev(`[...(${PART}).querySelectorAll('.d-row-main')].find((x) => /ramp/.test(x.textContent)).click()`);
  await w.until(`/before anybody opens/.test(document.querySelector('${FRONT} .cm-content')?.textContent ?? '')`, 'the meeting');
});
