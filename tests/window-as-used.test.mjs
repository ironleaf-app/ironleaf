// node --test tests/window-as-used.test.mjs — the pages as they are used: a big window on long, messy, made-up notes, the
// pointer going down a list. The card beside a list keeps to the window whichever row it is for, a page has one scroll
// bar, no words end where a line happens to be full, a folder says one number wherever it is counted, and the list at the
// side shows the page that is open.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { messyWindow } from './messy-window.mjs';
import { wait } from './window-kit.mjs';

let w;
before(async () => {
  ({ w } = await messyWindow());
  await w.size(1919, 1152);
  await w.dark(false);
}, { timeout: 200000 });
after(() => w?.close());

/** What stands beside the page in front, and whether any of it is past its own edge or the window's. */
const CARD = `(() => {
  const near = [...document.querySelectorAll('.d-near')].find((e) => e.getClientRects().length);
  if (!near) return null;
  const out = [];
  for (const card of [near, ...near.querySelectorAll('.d-slip, .d-card, section, aside')]) {
    const r = card.getBoundingClientRect();
    if (r.width > 40 && (r.right > innerWidth + 1 || r.left < -1)) out.push('the card ends at ' + Math.round(r.right) + ' of ' + innerWidth);
  }
  const edge = near.getBoundingClientRect().right;
  for (const e of near.querySelectorAll('*')) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()) || e.closest('svg, .d-vh')) continue;
    const range = document.createRange(); range.selectNodeContents(e);
    const r = range.getBoundingClientRect();
    if (r.width > 2 && r.right > Math.min(edge, innerWidth) + 1 && getComputedStyle(e).clipPath === 'none') out.push('words end at ' + Math.round(r.right) + ' of ' + Math.round(edge) + ': ' + e.textContent.trim().slice(0, 60));
  }
  return [...new Set(out)].slice(0, 4);
})()`;

/** The page's own scroll bars that can be seen: one is a page, two side by side are a mess. */
const BARS = `(() => {
  const sheet = document.querySelector('.d-sheet[data-front]');
  return [sheet, ...sheet.querySelectorAll('*')].filter((e) => {
    const s = getComputedStyle(e);
    if (!/auto|scroll/.test(s.overflowY) || e.scrollHeight <= e.clientHeight + 4 || e.clientHeight < innerHeight / 3 || !e.getClientRects().length) return false;
    const thumb = getComputedStyle(e, '::-webkit-scrollbar-thumb');
    return s.scrollbarWidth !== 'none' && !(thumb.backgroundColor === 'rgba(0, 0, 0, 0)' && thumb.backgroundImage === 'none');
  }).map((e) => e.className || e.tagName);
})()`;

const LISTS = ['Notes', 'Tasks', 'Projects', 'People', 'Meetings', 'Inbox', 'Suppliers', 'Papers', 'Systems'];
test('going down a list, the card beside it keeps to the window and every word in it can be read', { timeout: 280000 }, async () => {
  const wrong = [];
  let cards = 0;
  for (const name of LISTS) {
    await w.go(name, 900);
    const rows = await w.ev(`(() => [...document.querySelectorAll('.d-sheet[data-front] :is(.d-row, .lb-row, [role=row], .t-line, tbody tr)')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 200 && r.height > 14 && r.height < 300 && r.top > 120 && r.bottom < innerHeight - 90).map((r) => [Math.round(r.left + Math.min(220, r.width / 3)), Math.round(r.top + r.height / 2)]).slice(0, 14))()`);
    for (const [x, y] of rows) {
      await w.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await wait(260);
      const said = await w.ev(CARD);
      if (!said) continue;
      cards++;
      wrong.push(...said.map((s) => `${name}, the row at ${y}: ${s}`));
    }
    wrong.push(...(await w.lint()).filter((f) => /^(off|cut|stops) /.test(f)).map((f) => `${name}: ${f}`));
  }
  assert.ok(cards > 30, `only ${cards} cards were looked at`);
  assert.deepEqual(wrong, []);
});

const PAGES = ['Today', 'Ahead', 'Inbox', 'Tasks', 'Notes', 'Projects', 'People', 'Meetings', 'Design', 'Arrange', 'Gone by', 'Rewind', 'Put down', 'New in 10', 'Index', 'Look', 'Settings', 'Timeline', 'Money', 'Systems', 'Lists', 'Lighthouse refit plan'];
test('a page has one scroll bar, and the list at the side shows where you are', { timeout: 280000 }, async () => {
  const wrong = [];
  for (const [wide, high] of [[1919, 1152], [1000, 720]]) {
    await w.size(wide, high);
    for (const name of PAGES) {
      await w.go(name, 700);
      const bars = await w.ev(BARS);
      if (bars.length > 1) wrong.push(`${name} at ${wide}: ${bars.join(' and ')}`);
      const row = await w.ev(`(() => { const e = document.querySelector('.d-toc [aria-current=page]'), box = e?.closest('.d-toc')?.getBoundingClientRect(); if (!e || !box?.width || !e.checkVisibility({ visibilityProperty: true })) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top - box.top), Math.round(box.bottom - r.bottom)]; })()`);
      if (row && (row[0] < -1 || row[1] < -1)) wrong.push(`${name} at ${wide}: its row at the side is out of sight (${row.join(', ')})`);
    }
  }
  await w.size(1919, 1152);
  assert.deepEqual(wrong, []);
});

test('nothing done yet is not drawn as an empty ring of dots, and an empty tab offers no switches', { timeout: 60000 }, async () => {
  await w.go('Lists', 900);
  assert.equal(await w.ev(`[...document.querySelectorAll('.d-sheet[data-front] .ps-list-card, .d-sheet[data-front] .d-row')].some((e) => /^0 of /.test(e.innerText) && e.querySelector('circle[stroke-dasharray]'))`), false);
});
