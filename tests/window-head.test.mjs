// tools/wins.sh window-head — Empty your head in a real window: typed, told, changed by a press, put away, and all taken back.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const NOTES = {
  'Projects/Winter blend/Winter blend.md': '---\ntype: project\nstatus: Active\n---\n# Winter blend\n\n## Next steps\n\n- [ ] Taste the samples\n',
  'People/Tom Becker.md': '---\ntype: person\n---\n# Tom Becker\n\nRoaster.\n',
  'Lists/Shop.md': '---\ntype: list\nkind: Shopping\n---\n# Shop\n\n| Title | Status |\n| --- | --- |\n| Milk | Got |\n',
};
let w;
const read = (rel) => (existsSync(path.join(w.h.vaultDir, rel)) ? readFileSync(path.join(w.h.vaultDir, rel), 'utf8') : null);
const lines = () => w.ev(`[...document.querySelectorAll('.hd-lines[aria-label] > li')].map((l) => l.querySelector('textarea').value + ' > ' + l.querySelector('.hd-goes').innerText.replace(/\\s*\\n\\s*/g, ' | '))`);
const type = async (text) => { for (const [i, t] of text.split('\n').entries()) { if (i) await w.key('Enter'); if (t) await w.type(t); } };

before(async () => {
  w = await openWindow({ notes: (dir) => { for (const [rel, text] of Object.entries(NOTES)) { mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); } } });
  await w.go('Empty your head');
  await w.until(`document.querySelector('.hd-lines textarea') === document.activeElement`, 'the page opens ready to type');
});
after(() => w?.close());

const TYPED = 'milk, eggs and rice\nwinter blend:\nchoose the label paper by Friday\n\nask tom about the drums\nwifi is slow';
test('each line says what it is and where it will go as it is typed, and nothing is written yet', async () => {
  await type(TYPED);
  await w.until(`document.querySelectorAll('.hd-goes button').length > 8`, 'the lines are told');
  const got = await lines();
  assert.match(got[0], /To buy \| Shop$/);
  assert.match(got[1], /Everything under it goes here/);
  assert.match(got[2], /Task \| Winter blend \| /);
  assert.match(got[4], /To ask \| Tom Becker’s card/);
  assert.match(got[5], /Note\?? \| /);
  for (const [rel, text] of Object.entries(NOTES)) assert.equal(read(rel), text);
});

test('a press says it is something else, and it goes there instead', async () => {
  await w.ev(`document.querySelectorAll('.hd-lines[aria-label] > li')[5].querySelector('button').click()`);
  await w.until(`[...document.querySelectorAll('[role^="menuitem"]')].some((m) => m.innerText.includes('An idea'))`, 'the kinds are offered');
  await w.ev(`[...document.querySelectorAll('[role^="menuitem"]')].find((m) => m.innerText.includes('An idea')).click()`);
  await w.until(`document.querySelectorAll('.hd-lines[aria-label] > li')[5].innerText.includes('Idea')`, 'it is an idea');
});

test('Ctrl+Enter puts it all away, and one Undo takes it all back onto the page', async () => {
  await w.ev(`document.querySelectorAll('.hd-lines textarea')[5].focus()`);
  await w.key('Control+Enter');
  await w.until(`document.body.innerText.includes('Put away just now')`, 'it is put away');
  assert.match(read('Lists/Shop.md'), /\| Milk \| Need \|\n\| Eggs \| Need \|\n\| Rice \| Need \|/);
  assert.match(read('Projects/Winter blend/Winter blend.md'), /- \[ \] Choose the label paper/);
  assert.match(read('People/Tom Becker.md'), /## To talk about\n\n- \[ \] Ask \[\[Tom Becker\|tom\]\] about the drums/);
  assert.match(read('Ideas.md'), /- Wifi is slow/);
  await w.ev(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Undo').click()`);
  await w.until(`document.querySelectorAll('.hd-lines textarea').length === 6`, 'the lines are back');
  for (const [rel, text] of Object.entries(NOTES)) assert.equal(read(rel), text, rel);
  assert.equal(read('Ideas.md'), null);
});

test('what was typed is still there after the page is left and opened again', async () => {
  await new Promise((r) => setTimeout(r, 400));
  await w.go('Today');
  await w.go('Empty your head');
  await w.until(`document.querySelectorAll('.hd-lines textarea').length === 6`, 'it was kept');
});

test('several lines at once from somewhere that doesn’t paste are a row each; the AI’s word changes only what it calls differently, with a way back', async () => {
  await w.go('head');
  await w.until(`!!document.querySelector('.d-sheet[data-front] textarea')`, 'the page');
  await w.ev(`(() => { const all = [...document.querySelectorAll('.d-sheet[data-front] textarea')]; const el = all.at(-1); el.focus(); el.select(); document.execCommand('insertText', false, 'ring the plumber\\noat milk, bin bags\\ntidy the shed one day'); })()`);
  await w.until(`document.querySelectorAll('.d-sheet[data-front] textarea').length >= 3`, 'three rows');
  const rows = () => w.ev(`[...document.querySelectorAll('.d-sheet[data-front] textarea')].map((t) => t.value)`);
  assert.deepEqual((await rows()).slice(-3), ['ring the plumber', 'oat milk, bin bags', 'tidy the shed one day']);
  const before = await w.ev(`document.querySelector('.d-sheet[data-front]').innerText`);
  w.h.services.ai.says = (o) => { const n = /(\d+)[^\n]*tidy the shed/.exec(o.words)?.[1]; return `[{"n": ${n}, "kind": "question"}]`; };
  await w.ev(`[...document.querySelectorAll('.d-sheet[data-front] button')].find((b) => /Have AI check it/.test(b.innerText)).click()`);
  await w.until(`/The AI called 1 line something else/.test(document.querySelector('.d-sheet[data-front]').innerText)`, 'its word');
  assert.notEqual(await w.ev(`document.querySelector('.d-sheet[data-front]').innerText`), before);
  assert.match(await w.ev(`document.querySelector('.d-sheet[data-front]').innerText`), /was Idea/);
  assert.equal(w.h.services.ai.asked.length, 1);
  assert.deepEqual((await rows()).slice(-3), ['ring the plumber', 'oat milk, bin bags', 'tidy the shed one day'], 'the words are never touched');
});
