// node --test tests/window-big.test.mjs — the real window over 3,000 made-up notes, on an ordinary processor: a page is
// there within a third of a second of being asked for, a letter typed in a long note is on the screen before the next
// one, and the line finds as it is typed.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const WORDS = 'harbour kettle roster invoice timber garden ledger supplier window counter canvas lantern cedar paddock ferry orchard'.split(' ');
const word = (n) => WORDS[n % WORDS.length];
let w;
before(async () => {
  w = await openWindow();
  for (let i = 0; i < 3000; i++) {
    const folder = path.join(w.h.vaultDir, 'Work', `Area ${i % 12}`);
    mkdirSync(folder, { recursive: true });
    const links = [1, 7, 31].map((n) => `[[${word(i + n)} ${(i + n) % 3000}]]`).join(', ');
    writeFileSync(path.join(folder, `${word(i)} ${i}.md`), `---\ntags: [${word(i + 3)}]\n---\n# ${word(i)} ${i}\n\nThe ${word(i + 1)} by the ${word(i + 5)}. See ${links}.\n\n- [${i % 3 ? ' ' : 'x'}] Check the ${word(i + 2)} ${i}\n`);
  }
  writeFileSync(path.join(w.h.vaultDir, 'Long one.md'), `# Long one\n\n${Array.from({ length: 900 }, (_, i) => `The ${word(i)} stood by the ${word(i + 4)}, and nobody had moved the ${word(i + 9)} since the ${word(i + 2)} came. Line ${i}.`).join('\n\n')}\n`);
  await w.h.services.rescanAll();
  await w.send('Page.reload');
  await wait(1500);
  await w.until(`!!document.querySelector('.d-sheet[data-front] h1, .d-sheet[data-front] .n-title')`, 'the window opens again', 30000);
  await w.size(1440, 900);
  await wait(2500);
}, { timeout: 280000 });
after(() => w?.close());

const middle = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)];

/** How long after a press the page named is in front with its rows on it, measured in the window itself. */
const pressed = (name, title = name === 'Notebooks' ? 'All notes' : name) => w.ev(`(async () => {
  const row = [...document.querySelectorAll('.d-contents .d-toc-row')].find((e) => e.innerText.trim().startsWith(${JSON.stringify(name)}));
  const t = performance.now();
  row.click();
  for (;;) {
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    const s = document.querySelector('.d-sheet[data-front]');
    if (s?.getAttribute('aria-label')?.startsWith(${JSON.stringify(title)}) && s.querySelector('h1') && !s.querySelector('.d-wait') && s.querySelector('.d-row, .pj-row, li')) break;
    if (performance.now() - t > 9000) break;
  }
  return Math.round(performance.now() - t);
})()`);

test('a page is there soon after it is asked for', { timeout: 120000 }, async () => {
  const first = {}, again = {};
  for (const name of ['Notebooks', 'Tasks', 'Projects', 'People']) {
    first[name] = await pressed(name);
    await wait(700);
  }
  for (const name of ['Notebooks', 'Tasks', 'Projects', 'People']) {
    again[name] = await pressed(name);
    await wait(250);
  }
  console.log('# opened for the first time, ms:', JSON.stringify(first), 'gone back to, ms:', JSON.stringify(again));
  for (const [name, ms] of Object.entries(first)) assert.ok(ms < 1500, `${name} took ${ms} ms to open`);
  for (const [name, ms] of Object.entries(again)) assert.ok(ms < 300, `${name} took ${ms} ms to come back`);
  await pressed('Tasks');
  const drawn = await w.ev(`document.querySelectorAll('.d-sheet[data-front] .d-row').length`);
  assert.ok(drawn > 20 && drawn < 200, `2,000 tasks with no day are drawn as ${drawn} rows, the rest a press away`);
});

/** From here every letter is timed in the window: from the key to the picture that shows it. */
const timeKeys = () => w.ev(`window.__keys ??= (document.addEventListener('beforeinput', () => { const t = performance.now(); requestAnimationFrame(() => setTimeout(() => window.__keys.push(performance.now() - t))); }, true), []); window.__keys.length = 0;`);
const timed = async () => (await w.ev(`window.__keys`)).map(Math.round).toSorted((a, b) => a - b);

test('typing in a long note keeps up', { timeout: 120000 }, async () => {
  await w.go('Long one', 1500);
  await w.atEnd();
  await timeKeys();
  await w.type(' and the ferry left without them, as it always had before the winter roster changed', 25);
  await wait(500);
  const keys = await timed();
  console.log(`# a letter in a long note, ms: middle ${middle(keys)}, slowest in twenty ${keys[Math.floor(keys.length * 0.95)]}`);
  assert.ok(keys.length > 60, `${keys.length} letters were seen`);
  assert.ok(middle(keys) < 50, `the middle letter took ${middle(keys)} ms`);
});

test('the line finds as it is typed', { timeout: 60000 }, async () => {
  await w.key('Control+k');
  await w.until(`document.activeElement?.closest('.d-line') != null`, 'the line has the keys');
  await timeKeys();
  await w.type('lantern 1339', 90);
  await wait(300);
  const keys = await timed();
  console.log(`# a letter in the line, ms: middle ${middle(keys)}, slowest ${keys.at(-1)}`);
  assert.ok(middle(keys) < 50, `the middle letter took ${middle(keys)} ms`);
  assert.ok(keys.at(-1) < 250, `the slowest letter took ${keys.at(-1)} ms`);
  await w.until(`/lantern 1339/i.test(document.querySelector('.d-found-row')?.innerText ?? '')`, 'the note named is the first thing offered');
  await w.key('Escape');
});
