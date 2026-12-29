// node --test tests/window-full-pages.test.mjs — no page is mostly empty. On a made-up vault of eighty untidy notes, every
// page is opened at the sizes people have and the biggest empty rectangle on it is measured: a page whose words stand in
// a corner, with the rest of the window blank, fails.
import assert from 'node:assert/strict';
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { EMPTY } from './empty-share.mjs';
import { openWindow, wait } from './window-kit.mjs';

const TOPICS = ['Oven fitting', 'Flour order', 'Shop lease', 'Window sign', 'Opening day', 'Staff roster', 'Coffee supplier', 'Till and card reader', 'Council permit', 'Winter menu'];
const FOLDERS = ['Shop', 'Shop/Fit out', 'Home', 'Reading'];
const note = (i) => {
  const t = TOPICS[i % TOPICS.length];
  return `# ${t} ${Math.floor(i / TOPICS.length) + 1}\n\nWhat was said about the ${t.toLowerCase()}, and what is still to be settled. See [[${TOPICS[(i + 3) % 10]} 1]] and [the maker's page](https://example.com/made/${t.toLowerCase().replaceAll(' ', '-')}-guide-${i}).\n\n- [ ] Ring back about it\n- [x] Send the drawing\n- [ ] Check the price before Friday\n\n## Later\n\n${'It has to be done before the doors open, and somebody has to be there when it is. '.repeat(3 + (i % 7))}\n`;
};
let w;
before(async () => {
  w = await openWindow();
  for (let i = 0; i < 80; i++) {
    const dir = path.join(w.h.vaultDir, FOLDERS[i % 4]);
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${TOPICS[i % 10]} ${Math.floor(i / 10) + 1}.md`);
    writeFileSync(file, note(i));
    const when = Date.now() / 1000 - i * 40_000;
    utimesSync(file, when, when);
  }
  await w.h.services.rescanAll();
  await w.ev(`localStorage.clear()`);
  await w.send('Page.reload');
  await wait(1200);
  await w.until(`!!document.querySelector('.d-sheet[data-front] h1')`, 'the window opens again', 30000);
}, { timeout: 200000 });
after(() => w?.close());

const CUT = `(async () => {
  const kinds = [...document.querySelectorAll('.x-newest .d-pickone button')], cut = kinds.length ? [] : ['nothing new is offered'];
  for (const b of kinds) {
    b.click();
    await new Promise((r) => setTimeout(r, 150));
    for (const e of document.querySelectorAll('.x-newest .d-row-main > *')) if (e.scrollHeight > e.clientHeight + 3) cut.push('cut: ' + e.innerText.slice(0, 80));
  }
  return cut;
})()`;

// The most of each page that may be one empty block, in per cent. A list of two people or one meeting ends where it ends.
const MOST = { default: 40, People: 55, Meetings: 58, Inbox: 50 };
const PAGES = ['Today', 'Tasks', 'Notes', 'Projects', 'People', 'Meetings', 'Inbox', 'Bookmarks', 'Reading list', 'Changes', 'Put down', 'Rewind', 'Gone by', 'Index', 'Look', 'Settings', 'Design', 'Ask AI', 'Templates', 'Files', 'Recently deleted', 'New in 10'];
for (const [wide, high] of [[2000, 1173], [3440, 1300], [1366, 800]]) {
  test(`no page is mostly empty at ${wide} by ${high}`, { timeout: 240000 }, async () => {
    await w.size(wide, high);
    const faults = [], said = [];
    for (const name of PAGES) {
      // On Ask AI whatever is typed is a question, so that page is reached and left by the list at the side.
      const asking = name === 'Ask AI';
      if (asking) (await w.press('nav button', /^Ask AI/), await wait(900));
      else (await w.go(name, 800), await w.go('Put the other sheets away', 500));
      const got = await w.ev(EMPTY);
      said.push(`${name} ${got?.empty}`);
      if (!got || got.empty > (MOST[name] ?? MOST.default + (wide > 3000 ? 5 : 0))) faults.push(`${name} (${await w.title()}): ${JSON.stringify(got)}`);
      if (asking) (await w.press('nav button', /^Today/), await wait(700));
      // What is new is said in our own words, so all of every line is shown.
      if (name === 'New in 10') faults.push(...await w.ev(CUT));
      faults.push(...(await w.errors()).map((e) => `${name}: ${e}`));
    }
    console.log(`# ${wide}: ${said.join(', ')}`);
    assert.deepEqual(faults, []);
  });
}
