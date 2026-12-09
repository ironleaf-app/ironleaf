// node --test tests/t152-people.test.mjs — t152 (9 Nov 2026): every control on
// People and on a person page does what it says, on the 3,000-note vault.
// Real renderer, real input; each control is judged by what a person would
// see plus what landed in the files. T152_OUT=path writes the rows table.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { assertArea, bootT152, makeRows, openSidebar, PAGENAME, record, sleep, sweepPage, waitFor } from './t152-lib.mjs';

let H = null;
const rows = makeRows();
after(async () => {
  await H?.close().catch(() => {});
  H = null;
});

const PERSON_STAY = `(document.querySelector('main h1')?.innerText ?? '').includes('Alex Chen')`;

async function openPerson() {
  await openSidebar(H, 'People');
  await waitFor(H, PAGENAME('People'));
  // 3.1 (10 Dec 2026): the find words stand as left (t266), so the sweep's typed "harbour" still filters the list when
  // the test comes back for Alex Chen. Clear the find box first, as a person would.
  await H.browser.ev(`(() => { const el = document.querySelector('input[data-people-search]'); if (!el || !el.value) return; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(300);
  // The page stays mounted between visits, so the sweep's last People/Organisations and filter choice stand too:
  // go back to People, All.
  await H.browser.ev(`(() => { const tabs = [...document.querySelectorAll('.w2b-people button[role="tab"]')]; tabs.find((b) => b.textContent.trim() === 'People' && b.getAttribute('aria-selected') !== 'true')?.click(); })()`);
  await sleep(300);
  await H.browser.ev(`(() => { const tabs = [...document.querySelectorAll('.w2b-people button[role="tab"]')]; tabs.find((b) => /^All(\\d|$)/.test(b.textContent.trim()) && b.getAttribute('aria-selected') !== 'true')?.click(); })()`);
  await sleep(300);
  const row = `document.querySelector('.w2b-people button[title="Everything about Alex Chen"]')`;
  const found = await waitFor(H, `!!(${row})`);
  if (!found) console.log(`[t152-people] People list shows: ${await H.browser.ev(`JSON.stringify({ find: document.querySelector('input[data-people-search]')?.value, tabs: [...document.querySelectorAll('.w2b-people [aria-selected="true"]')].map((b) => b.textContent.trim()), rows: [...document.querySelectorAll('.w2b-people button[title^="Everything about"]')].length, h1: document.querySelector('main h1')?.innerText })`)}`);
  assert.ok(found, 'the People list has loaded the Alex Chen record');
  await H.browser.ev(`(${row}).click()`);
  await waitFor(H, PERSON_STAY);
  await sleep(800);
}

test('People: every control works, on the big vault', { timeout: 1200000 }, async () => {
  H = await bootT152((m) => console.log(`[t152-people] ${m}`));

  // A sidebar row leaves its own detail page (t152 fix: the People row
  // re-activated the person tab and nobody got back to the list).
  await openPerson();
  assert.ok(await waitFor(H, PERSON_STAY), 'the person page lands first');
  await openSidebar(H, 'People');
  assert.ok(await waitFor(H, PAGENAME('People')), 'the People row leaves a person page for the list');
  record(rows, 'people', 'person', 'People row', 'button', 'leaves the person page for the list', 'works');

  const open = async () => {
    await openSidebar(H, 'People');
    await waitFor(H, PAGENAME('People'));
    await sleep(800);
  };
  await open();
  assert.ok(await waitFor(H, PAGENAME('People')), 'People lands on the big vault');
  await sweepPage(H, rows, 'people', 'People', { open, stayJS: PAGENAME('People'), scope: 'main' });

  await openPerson();
  assert.ok(await waitFor(H, PERSON_STAY), 'the person page lands');
  await sweepPage(H, rows, 'people', 'person', { open: openPerson, stayJS: PERSON_STAY, scope: 'main' });

  const mine = assertArea(rows, 'people');
  console.log(`[t152-people] ${mine.length} controls pressed, all answered`);
});
