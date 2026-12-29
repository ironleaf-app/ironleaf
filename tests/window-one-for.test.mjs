// node --test tests/window-one-for.test.mjs — one page made for another reader in the real window: made beside it, told
// when the first one changes, each line taken or left with one Undo; and the same with no AI.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const KITCHEN = 'Notes/Kitchen for the café.md';
const MIA = 'Notes/Kitchen for the café, for Mia Tran.md';
let w;
const file = (rel) => readFileSync(path.join(w.h.vaultDir, rel), 'utf8');
const there = (rel) => existsSync(path.join(w.h.vaultDir, rel));
const soon = async (is, what) => { for (let i = 0; i < 60 && !is(); i++) await wait(100); assert.ok(is(), what); };
const put = (rel, text) => w.ev(`window.nv.notes.write(${JSON.stringify(rel)}, ${JSON.stringify(text)})`);
const toast = (re) => w.until(`[...document.querySelectorAll('body *')].some((e) => !e.children.length && ${re}.test(e.textContent))`, String(re));
const undo = async () => { await wait(500); await w.press('button', /^Undo$/); };
const open = async () => {
  await w.go('Make one for somebody', 400);
  await w.until(`document.querySelector('.d-slip .d-row-main')`, 'whom for');
  await wait(400);
};
const strip = () => w.ev(`document.querySelector('${w.FRONT} .x-moved')?.innerText ?? ''`);

const notes = (dir) => {
  const make = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
  make(KITCHEN, '# Kitchen for the café\n\n- $4,850 with the floor in it, half on the first day\n- Our cost is $3,100, so the margin is thin\n- The slab falls 14 mm to the door\n- The café is shut from 18 January to 29 January\n\n## Back of the page\n\nShe is worried about the lease\n');
  make('People/Mia Tran.md', '---\ntype: person\nrole: Owner\n---\n# Mia Tran\n');
};

before(async () => {
  w = await openWindow({
    clock: '09:30',
    notes,
  });
  await w.size(1440, 900);
}, { timeout: 200000 });
after(() => w?.close());

test('made beside the page for whoever is chosen, without the back or your own side’s lines; one Undo', { timeout: 90000 }, async () => {
  const { ai } = w.h.services;
  ai.says = (o) => [...o.words.matchAll(/^(\d+)\| (.*)$/gm)].map(([, n, l]) => (/4,850/.test(l) ? `${n}| yes: The total is $4,850 with the floor in it, half on the first day.` : /shut/.test(l) ? `${n}| yes: You are shut from 18 January to 29 January, so book a holiday.` : `${n}| no, ours`)).join('\n');
  await w.go('Kitchen for the café', 900);
  await open();
  await w.press('.d-slip .d-row-main', /Mia Tran/);
  await soon(() => there(MIA), 'the page for Mia');
  assert.equal(file(MIA).split('\n---\n\n')[1], '# Kitchen for the café, for Mia Tran\n\n- The total is $4,850 with the floor in it, half on the first day.\n- You are shut from 18 January to 29 January.\n');
  assert.doesNotMatch(ai.asked.at(-1).words, /3,100|lease/);
  await toast('/two of its four lines/');
  await undo();
  await soon(() => !there(MIA), 'taken back');
  await w.go('Kitchen for the café', 900);
  await open();
  await w.press('.d-slip .d-row-main', /Mia Tran/);
  await soon(() => there(MIA), 'and made again');
  await w.until(`!document.querySelector('.d-slip')`, 'the slip goes');
  await wait(900);
});

test('the page changes: theirs says which lines, and takes the figure into its own words', { timeout: 90000 }, async () => {
  await w.go('Kitchen for the café, for Mia Tran', 900);
  assert.equal(await strip(), '', 'nothing has changed yet');
  await put(KITCHEN, file(KITCHEN).replace('$4,850', '$5,100').replace('to 29 January', 'to 5 February').replace('14 mm', '16 mm'));
  await w.until(`document.querySelector('${w.FRONT} .x-moved')`, 'it says so');
  assert.match(await strip(), /The page this came from has changed: two lines\./);
  await w.press(`${w.FRONT} .x-moved button`, /^See them$/);
  await w.until(`document.querySelectorAll('${w.FRONT} .x-moved li').length === 2`, 'old and new');
  const said = await strip();
  assert.match(said, /It said\s+\$4,850 with the floor[\s\S]*Now\s+\$5,100 with the floor[\s\S]*Here\s+The total is \$5,100 with the floor in it/);
  await wait(300);
  await w.press(`${w.FRONT} .x-moved li button`, /^Take it$/);
  await soon(() => /The total is \$5,100 with the floor in it, half on the first day\./.test(file(MIA)), 'their words, the new figure');
  await w.until(`document.querySelectorAll('${w.FRONT} .x-moved li').length === 1`, 'one is left');
  await undo();
  await soon(() => /The total is \$4,850/.test(file(MIA)), 'one Undo');
  await w.until(`document.querySelectorAll('${w.FRONT} .x-moved li').length === 2`, 'and it is said again');
});

test('left as it is, it isn’t said again; what you write there meanwhile stays', { timeout: 90000 }, async () => {
  await put(MIA, file(MIA).replace('You are shut from', 'Mia, you are shut from'));
  await wait(900);
  await w.press(`${w.FRONT} .x-moved li button`, /^Leave it$/);
  await w.until(`document.querySelectorAll('${w.FRONT} .x-moved li').length === 1`, 'one is left');
  await wait(300);
  await w.press(`${w.FRONT} .x-moved li button`, /^Take it$/);
  await w.until(`!document.querySelector('${w.FRONT} .x-moved')`, 'nothing left to say');
  assert.match(file(MIA), /The total is \$4,850[\s\S]*Mia, you are shut from 18 January to 5 February\./);
  assert.deepEqual(w.h.services.ai.asked.length, 2, 'no AI is asked for any of it');
});

test('with no AI chosen it is still made, with every line as it stands but your own side’s; what needs an AI says so', { timeout: 200000 }, async () => {
  await w.close();
  w = await openWindow({ aiReady: false, clock: '09:30', notes });
  await w.size(1440, 900);
  await w.go('Kitchen for the café', 900);
  await open();
  assert.match(await w.ev(`document.querySelector('.d-slip').innerText`), /every line goes over as it stands/);
  await w.press('.d-slip .d-row-main', /Mia Tran/);
  await soon(() => there(MIA), 'the page for Mia');
  assert.equal(file(MIA).split('\n---\n\n')[1], '# Kitchen for the café, for Mia Tran\n\n- $4,850 with the floor in it, half on the first day\n- The slab falls 14 mm to the door\n- The café is shut from 18 January to 29 January\n');
  await w.until(`!document.querySelector('.d-slip')`, 'the slip goes');
  await wait(900);
  await w.go('Before it goes', 900);
  await w.press('.x-bf-slip button', /^Look closer with AI$/);
  await w.until(`[...document.querySelectorAll('.d-toast button')].some((b) => /Open Settings/.test(b.textContent))`, 'where to choose one');
  assert.equal(w.h.services.ai.asked.length, 0);
});
