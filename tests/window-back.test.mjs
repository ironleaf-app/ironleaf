// node --test tests/window-back.test.mjs — a page turned over, in the real window: what is typed on the back is kept in the
// page's own file, is nowhere on its front, and nothing done to one side changes the other.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const NOTE = 'Notes/Shed price for Mia.md';
const FRONT = '# Shed price for Mia\n\nHi Mia,\n\nThe shed comes to $4,850 with the floor.\n\nWe only make $300 on it, so no less than that.\n\nThanks\n';
let w;
const file = (rel = NOTE) => readFileSync(path.join(w.h.vaultDir, rel), 'utf8');
const put = (rel, text) => { mkdirSync(path.dirname(path.join(w.h.vaultDir, rel)), { recursive: true }); writeFileSync(path.join(w.h.vaultDir, rel), text); };
const until = async (is, what, ms = 6000) => { const end = Date.now() + ms; for (;;) { if (is()) return; if (Date.now() > end) assert.fail(`never: ${what}. The file: ${JSON.stringify(file())}`); await wait(80); } };
const undo = async () => { await wait(400); await w.press('.d-toast button', /^Undo$/); };
const seen = (sel) => w.ev(`document.querySelector('.d-sheet[data-front] ' + ${JSON.stringify(sel)})?.innerText ?? ''`);
const caretIn = (words) => w.ev(`(() => { const l = [...document.querySelectorAll('.d-sheet[data-front] .n-page > .note-editor .cm-line')].find((e) => e.textContent.includes(${JSON.stringify(words)})); const r = l.getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; })()`);
before(async () => {
  w = await openWindow({
    clock: '09:30',
    notes: (dir) => {
      const make = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      make(NOTE, FRONT);
      make('Notes/Paint for the boats.md', '# Paint for the boats\n\nTwo coats.\n\n## Back of the page\n\nThe varnish was a mistake.\n');
      make('Team/Harbour list.md', '# Harbour list\n\nRopes.\n\n## Back of the page\n\nA heading others wrote.\n');
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());

test('the page turns over, and what is typed there is kept in its file and shown nowhere on its front', async () => {
  await w.go('Shed price for Mia', 800);
  assert.equal(await seen('.x-back-door'), '', 'nothing is on the back yet, so nothing says so');
  await w.go('Turn the page over', 500);
  await w.until(`!!document.querySelector('.x-back .cm-content')`, 'the back');
  await w.type('She would take $4,500.');
  await until(() => file() === `${FRONT}\n## Back of the page\n\nShe would take $4,500.\n`, 'the back in the file');
  await w.press('.x-back-door', /^Turn it back$/);
  await w.until(`!document.querySelector('.x-back')`, 'the front');
  assert.match(await seen('.n-page'), /The shed comes to/);
  assert.doesNotMatch(await seen('.n-page'), /4,500|Back of the page/);
  assert.equal(await seen('.x-back-door'), 'On the back');
});

test('the keys for bold write on the side that shows', async () => {
  await w.press('.x-back-door', /^On the back$/);
  await w.until(`!!document.querySelector('.x-back .cm-content')`, 'the back');
  await wait(300);
  await w.key('Control+a');
  await w.key('Control+b');
  await until(() => file() === `${FRONT}\n## Back of the page\n\n**She would take $4,500.**\n`, 'bold on the back, and the front as it was');
  await w.key('Control+z');
  await until(() => file() === `${FRONT}\n## Back of the page\n\nShe would take $4,500.\n`, 'and taken back');
});

test('changed on another PC, the open back shows it and keeps the front', async () => {
  put(NOTE, `${FRONT.replace('Thanks', 'Thanks, Ana')}\n## Back of the page\n\nShe would take $4,400.\n`);
  await w.ev(`window.__nvVaultChanged(['${NOTE}'])`);
  await w.until(`document.querySelector('.x-back .cm-content').innerText.includes('4,400')`, 'the other words');
  await w.key('Escape');
  await w.until(`!document.querySelector('.x-back')`, 'the front');
  assert.match(await seen('.n-page'), /Thanks, Ana/);
});

test('a line of the front goes to the back with one press, and one Undo puts it back', async () => {
  const was = file();
  await w.point(await caretIn('We only make'));
  await w.go('Move these lines to the back of the page', 300);
  await until(() => file().endsWith('## Back of the page\n\nShe would take $4,400.\n\nWe only make $300 on it, so no less than that.\n'), 'the line on the back');
  assert.doesNotMatch(await seen('.n-page'), /We only make/);
  await undo();
  await until(() => file() === was, 'the page as it was');
});

test('Find says what is on a back as what it is, and opens it there', async () => {
  await w.key('Control+k');
  await wait(300);
  await w.send('Input.insertText', { text: 'varnish mistake' });
  await w.press('.d-found-row', /Find every mention/);
  await w.until(`/On the back of a page/.test(document.querySelector('.f-page')?.innerText ?? '')`, 'the part for backs');
  assert.match(await seen('.f-page'), /The varnish was a mistake\./);
  assert.match(await seen('.f-page'), /Found (?:on|in .+ and) the back of a page(?: so far)?\./);
  await w.press('.f-hit .d-row-main', /Paint for the boats/);
  await w.until(`document.querySelector('.x-back .cm-content')?.innerText.includes('varnish')`, 'the back, open');
  assert.doesNotMatch(await seen('.n-page > .note-editor'), /varnish/);
});

test('a page other people have too is never turned over, and keeps its heading', async () => {
  w.h.services.othersHave.add('Team/Harbour list.md');
  await w.go('Harbour list', 800);
  assert.match(await seen('.n-page'), /A heading others wrote/);
  await w.go('Turn the page over', 400);
  await w.until(`/no back/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'why not');
  assert.equal(await w.ev(`!!document.querySelector('.d-sheet[data-front] .x-back')`), false);
});
