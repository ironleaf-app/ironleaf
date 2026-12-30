// node --test tests/window-leads.test.mjs — the page a person opened has the desk. In 10.0 a person's page could stand in
// a corner with three thin columns beside it, tasks sixteen letters to a line and a full stop alone on its own. Here
// every page they work in is opened on long, messy notes at the sizes people have, on its own and with another open.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { messyWindow } from './messy-window.mjs';
import { wait } from './window-kit.mjs';

const PROJECT = 'Island and Coastal Lighthouse Refit Programme (Kelson)';
const PAGES = ['Today', 'Tasks', 'Projects', 'People', 'Meetings', 'All notes', 'Inbox', PROJECT, 'Dana Whitcombe-Okonkwo', 'Dana 1-2-1', 'Lighthouse refit plan', 'Tide desk move'];
const SIZES = [[1280, 800], [1740, 1015], [2000, 1169], [3440, 1400]];

/** What a person sees: how much of the desk each thing has, what runs off sideways, and words with no room to be read in. */
const LOOK = `(() => {
  const show = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 0;
  const wide = (e) => Math.round(e.getBoundingClientRect().width);
  const desk = document.querySelector('.d-desk');
  const front = desk.querySelector('.d-sheet[data-front]');
  const open = [...desk.querySelectorAll('.d-sheet')].filter((e) => show(e) && wide(e) > 60);
  const near = [...desk.querySelectorAll('.d-near')].filter(show);
  const across = near.flatMap((n) => [...new Set([...n.querySelectorAll('.n-near, .d-note, li')].filter((e) => show(e) && !e.parentElement.closest('li')).map((e) => Math.round(e.getBoundingClientRect().left / 24)))]);
  const sideways = [desk, front, ...front.querySelectorAll('.d-scroll'), ...near].filter((e) => e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)).map((e) => e.className);
  const thin = [];
  for (const root of [...open, ...near]) for (const e of root.querySelectorAll('li, li > *, p, b, td, .cm-line')) {
    if (!show(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) continue;
    const said = e.innerText.replace(/\\s+/g, ' ').trim();
    const r = document.createRange();
    r.selectNodeContents(e);
    const lines = [...r.getClientRects()].filter((q) => q.width > 2).map((q) => q.top).sort((a, b) => a - b).reduce((n, top) => (top > n.at + 11 ? { of: n.of + 1, at: top } : n), { of: 0, at: -1e6 }).of;
    if (said.length > 60 && lines > 3 && said.length / lines < 18) thin.push(said.slice(0, 40) + ' (' + Math.round(said.length / lines) + ' letters a line)');
  }
  // The others stand folded at the sides: at most this many edges, each 46 wide.
  const edges = desk.querySelectorAll('.d-sheet').length > 1 ? Math.max(2, Math.min(6, Math.floor(wide(desk) / 380))) : 0;
  return { desk: wide(desk), edges, front: wide(front), open: open.length, near: near.map(wide), across, sideways, thin };
})()`;

let w;
before(async () => ({ w } = await messyWindow()), { timeout: 90000 });
after(() => w?.close());

/** What is wrong with how the desk is shared out, in words. */
const wrongs = (at, s) => [
  s.open === 1 && s.near.length === 0 && s.front < s.desk * 0.72 ? `${at}: the page has only ${s.front} of ${s.desk}` : '',
  s.open === 1 && s.desk - s.front - (s.near[0] ?? 0) - s.edges * 50 > 40 ? `${at}: ${s.front} of ${s.desk}, with ${s.near[0] ?? 0} beside it and the rest left bare` : '',
  s.front < s.desk * 0.57 ? `${at}: the page in front doesn’t lead, ${s.front} of ${s.desk}` : '',
  s.open > 2 ? `${at}: ${s.open} pages are open at once` : '',
  s.near.length > 1 || (s.near.length && s.open > 1) ? `${at}: more than one thing lies beside the page` : '',
  s.near[0] > Math.min(600, s.desk * 0.28) ? `${at}: what is beside it has ${s.near[0]} of ${s.desk}` : '',
  s.sideways.length ? `${at}: slides sideways, ${s.sideways}` : '',
  ...s.thin.map((t) => `${at}: squeezed, ${t}`),
].filter(Boolean);

const everywhere = async (pages, alone) => {
  const wrong = [];
  const heard = [];
  for (const name of pages) {
    await w.size(2000, 1169);
    await w.go(name, 500);
    const is = await w.ev(`document.querySelector('.d-sheet[data-front]')?.getAttribute('aria-label')`);
    assert.equal(is, name, 'the page opened');
    for (const [width, height] of SIZES) {
      await w.size(width, height);
      await wait(180);
      const s = await w.ev(LOOK);
      heard.push(s);
      wrong.push(...wrongs(`${name} at ${width}`, s));
    }
    if (alone) await w.key('Control+w');
  }
  assert.deepEqual([...new Set(wrong)], []);
  return heard;
};

test('every page on its own has the desk, with one narrow column beside it at the most', async () => {
  const heard = await everywhere(PAGES, true);
  assert.ok(heard.some((s) => s.near.length), 'and something was beside one of them');
});

test('opened one after another, the one in front still leads and only one other lies open', async () => {
  const heard = await everywhere(['Tasks', 'Lighthouse refit plan', 'Dana Whitcombe-Okonkwo', PROJECT, 'Dana 1-2-1'], false);
  assert.ok(heard.some((s) => s.open === 2), 'and two were open on a wide window');
  for (let i = 0; i < 5; i++) await w.key('Control+w');
});

test('the column beside a page goes at a press and comes back at a press, and stays gone on the next page', async () => {
  await w.size(1740, 1015);
  await w.go('Lighthouse refit plan', 700);
  const before = await w.ev(LOOK);
  assert.equal(before.near.length, 1, 'one column beside the note');
  await w.press('.d-near-hide');
  await wait(400);
  const gone = await w.ev(LOOK);
  assert.equal(gone.near.length, 0);
  assert.ok(gone.front > before.front + 250, `the page took its room: ${before.front} to ${gone.front}`);
  await w.go('Dana 1-2-1', 700);
  assert.equal((await w.ev(LOOK)).near.length, 0, 'gone on the next page too');
  await w.press('.d-sheet[data-front] button[aria-label="Show what is beside this page"]');
  await wait(400);
  assert.equal((await w.ev(LOOK)).near.length, 1, 'and back again');
  await w.key('Control+w');
});

test('a link among words is reached and pressed with the keys, and never leaves its full stop behind', async () => {
  await w.size(1280, 800);
  await w.go('Dana Whitcombe-Okonkwo', 900);
  const lone = await w.ev(`[...document.querySelectorAll('.d-sheet[data-front] a.d-link[role=button]')].filter((a) => a.checkVisibility() && /^[.,;:]/.test(a.nextSibling?.nodeValue ?? '')).filter((a) => {
    const r = document.createRange(); r.setStart(a.nextSibling, 0); r.setEnd(a.nextSibling, 1);
    return r.getBoundingClientRect().top > [...a.getClientRects()].at(-1).bottom - 4;
  }).map((a) => a.innerText)`);
  assert.deepEqual(lone, []);
  assert.ok(await w.ev(`(() => { const a = [...document.querySelectorAll('.d-sheet[data-front] a.d-link[role=button]')].find((x) => /more/.test(x.innerText)); a?.focus(); return document.activeElement === a; })()`), 'it takes the keys');
  assert.ok(await w.ev(`!!document.querySelector('.d-sheet[data-front] .cm-editor')`), 'the note is in front');
  await w.key('Enter');
  await w.until(`!document.querySelector('.d-sheet[data-front] .cm-editor') && document.querySelectorAll('.d-sheet[data-front] li, .d-sheet[data-front] .d-row').length > 12`, 'everything about the person comes in front');
});
