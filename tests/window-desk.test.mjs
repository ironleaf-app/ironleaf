// node --test tests/window-desk.test.mjs — the desk itself in the real window: a page opened from another lies beside it,
// what doesn't fit folds to its edge and comes back, nothing is laid down twice, a sheet put away comes back, and all of
// it by the keys alone.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

let w;
before(async () => { w = await openWindow(); await w.size(1440, 900); }, { timeout: 200000 });
after(() => w?.close());

const sheets = () => w.ev(`[...document.querySelectorAll('.d-sheet')].map((s) => ({ name: s.getAttribute('aria-label'), front: 'front' in s.dataset, folded: 'folded' in s.dataset, left: Math.round(s.getBoundingClientRect().left), right: Math.round(s.getBoundingClientRect().right) }))`);
const inFront = () => w.ev(`document.querySelector('.d-sheet[data-front]').getAttribute('aria-label')`);

test('pages lie side by side in the order they were opened, and never twice', { timeout: 60000 }, async () => {
  await w.go('Tasks', 600);
  await w.go('Kickoff', 600);
  await w.go('Projects', 600);
  let list = await sheets();
  assert.equal(list.filter((s) => s.front).length, 1, 'one is in front');
  assert.equal(new Set(list.map((s) => s.name)).size, list.length, 'none is there twice');
  await w.go('Kickoff', 600);
  list = await sheets();
  assert.equal(await inFront(), 'Kickoff', 'asked for again, it comes forward');
  assert.equal(list.filter((s) => s.name === 'Kickoff').length, 1);
  for (const [a, b] of list.slice(1).map((s, i) => [list[i], s])) assert.ok(b.left >= a.left, `${b.name} lies after ${a.name}`);
  // Nothing is under another or past the desk.
  const open = list.filter((s) => !s.folded).sort((a, b) => a.left - b.left);
  for (let i = 1; i < open.length; i++) assert.ok(open[i].left >= open[i - 1].right - 1, `${open[i].name} doesn’t lie on ${open[i - 1].name}`);
  assert.ok(Math.max(...list.map((s) => s.right)) <= 1441, 'all of it is on the desk');
});

test('a folded page opens at a press on its edge', { timeout: 60000 }, async () => {
  await w.size(1000, 760);
  await wait(300);
  const folded = (await sheets()).find((s) => s.folded);
  assert.ok(folded, 'a small window folds what it has no room for');
  await w.press('.d-sheet[data-folded] .d-spine', new RegExp(folded.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  await w.until(`document.querySelector('.d-sheet[data-front]').getAttribute('aria-label') === ${JSON.stringify(folded.name)}`, 'it comes to the front');
  assert.equal((await sheets()).find((s) => s.name === folded.name).folded, false);
  await w.size(1440, 900);
});

test('a press in a page that isn’t in front does what it says and brings the page forward', { timeout: 60000 }, async () => {
  await w.size(2560, 1440);
  await w.go('Tasks', 700);
  await w.go('Kickoff', 700);
  const other = (await sheets()).find((s) => !s.front && !s.folded);
  assert.ok(other, 'another page is open beside it');
  const before = w.files('Projects').length;
  // A task's box in the page behind: one press ticks it, wherever the page moves to as it comes forward.
  const at = await w.ev(`(() => { const b = document.querySelector('.d-sheet:not([data-front]):not([data-folded]) .d-tick, .d-sheet:not([data-front]):not([data-folded]) [role=checkbox]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (at) {
    await w.point(at);
    await w.until(`/Undo/.test(document.querySelector('.d-toast, [role=status]')?.innerText ?? '') || document.querySelector('.d-sheet[data-front] [data-done]')`, 'the task is ticked by that one press');
    await w.until(`document.querySelector('.d-sheet[data-front]').getAttribute('aria-label') === ${JSON.stringify(other.name)}`, 'and its page is in front');
  }
  assert.equal(w.files('Projects').length, before);
  await w.size(1440, 900);
});

test('put away with the keys, brought back with the keys', { timeout: 60000 }, async () => {
  await w.go('Kickoff', 600);
  const count = (await sheets()).length;
  await w.key('Control+w');
  await w.until(`document.querySelectorAll('.d-sheet').length === ${count - 1}`, 'one fewer');
  assert.equal((await sheets()).some((s) => s.name === 'Kickoff'), false);
  await w.key('Control+Shift+t');
  await w.until(`document.querySelectorAll('.d-sheet').length === ${count}`, 'it is back');
  assert.equal(await inFront(), 'Kickoff');
});

test('Escape closes a menu and gives the keys back to what opened it', { timeout: 60000 }, async () => {
  await w.go('Kickoff', 600);
  await w.ev(`document.querySelector('.d-sheet[data-front] .d-head [aria-label*="More"], .d-sheet[data-front] [title*="More"]')?.focus()`);
  const from = await w.ev(`document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.title`);
  await w.key('Enter');
  await w.until(`document.querySelector('.d-menu')`, 'the menu opens');
  assert.ok(await w.ev(`!!document.querySelector('.d-menu [data-on]')`), 'opened by a key, its first line is chosen');
  const faults = (await w.lint()).filter((f) => /menu/.test(f));
  assert.deepEqual(faults, []);
  await w.key('Escape');
  await w.until(`!document.querySelector('.d-menu:not([data-leaving])')`, 'it closes');
  assert.equal(await w.ev(`document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.title`), from);
});

test('the contents go away and come back, and the page takes the room', { timeout: 60000 }, async () => {
  const wide = async () => (await sheets()).filter((s) => !s.folded).reduce((n, s) => n + s.right - s.left, 0);
  const before = await wide();
  await w.key('Control+\\');
  await wait(500);
  assert.equal(await w.ev(`document.querySelector('.d-contents')?.getBoundingClientRect().width ?? 0`), 0, 'gone');
  assert.ok((await wide()) >= before, 'nothing got smaller');
  await w.key('Control+\\');
  await w.until(`document.querySelector('.d-contents')?.getBoundingClientRect().width > 150`, 'back');
});

test('letters typed right behind Ctrl+K or Ctrl+O are all kept', { timeout: 30000 }, async () => {
  for (const k of ['k', 'o']) {
    const got = await w.ev(`new Promise((done) => {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', code: 'Key${k.toUpperCase()}', ctrlKey: true, bubbles: true, cancelable: true }));
      document.execCommand('insertText', false, 'Rec');
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.execCommand('insertText', false, 'eipts');
        done(document.querySelector('.d-line textarea').value);
      }));
    })`);
    assert.equal(got, 'Receipts', `after Ctrl+${k.toUpperCase()}`);
    await w.key('Escape');
    await w.key('Escape');
  }
  assert.deepEqual(await w.errors(), []);
});

test('over a chat plain words are asked, and Ctrl+O still opens what they name', { timeout: 60000 }, async () => {
  await w.key('Control+j');
  await w.until(`document.querySelector('.d-sheet[data-front] .a-page') != null`, 'the chat is in front');
  await w.key('Control+k');
  await w.type('Receipts spec');
  await w.until(`/ask/i.test(document.querySelector('.d-found-row')?.innerText ?? '')`, 'the line would ask it');
  await w.key('Escape');
  await w.key('Control+o');
  await w.type('Receipts spec');
  await w.until(`/open|Receipts spec/i.test(document.querySelector('.d-found-row')?.innerText ?? '') && !/ask/i.test(document.querySelector('.d-found-row').innerText)`, 'now it would open it');
  await w.key('Enter');
  await w.until(`document.querySelector('.d-sheet[data-front] .n-page') != null`, 'the note is in front');
  assert.equal(await w.title(), 'Receipts spec');
  await w.key('Control+k');
  await w.until(`document.activeElement?.closest('.d-line') != null`, 'the line has the keys');
  await w.key('Escape');
  assert.deepEqual(await w.errors(), []);
});
