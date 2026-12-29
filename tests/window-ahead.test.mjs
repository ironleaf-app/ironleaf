// node --test tests/window-ahead.test.mjs — Now on Today, and the Ahead page, in the real window: what is chosen to do next
// and why, another when asked, the weeks laid out, what won't fit said and decided, the week kept as planned days and all
// of it taken back to the letter, and a piece moved along with the keys.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const REL = 'Boat shed.md';
const TEXT = `# Boat shed

- [ ] Ring the slate supplier 📅 ${iso(-12)}
- [ ] Order the battens 📅 ${iso(-9)} ⏫ 🆔 bat1
- [ ] Clean the gutters 📅 ${iso(-3)}
- [ ] Fix the battens on 📅 ${iso(16)} ⛔ bat1
- [ ] Build the whole slipway ⏱ 24h 📅 ${iso(5)}
- [ ] Draft the handover 📅 ${iso(20)}
- [ ] Look into a second mooring
`;
const FRONT = '.d-sheet[data-front]';
let w;
before(async () => {
  // Late in the afternoon there is no room left to start on three days of work, and something short goes first.
  w = await openWindow({ clock: '09:30', notes: (dir) => writeFileSync(path.join(dir, REL), TEXT) });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
const read = () => readFileSync(path.join(w.h.vaultDir, REL), 'utf8');
const now = () => w.ev(`document.querySelector('.t-now-name')?.textContent ?? ''`);
const press = (words, root = FRONT) => w.ev(`(() => { const b = [...document.querySelectorAll('${root} button')].find((x) => x.textContent.trim() === ${JSON.stringify(words)}); b?.click(); return !!b; })()`);

test('Now says one thing to do and why, and another when asked', async () => {
  await w.go('Today', 800);
  await w.until(`!!document.querySelector('.t-now-name')`, 'the one thing to do');
  // Three days of work for a day soon to come goes before what is late already, which costs no more tomorrow.
  assert.equal(await now(), 'Build the whole slipway');
  assert.ok(await press('Something else'));
  await w.until(`document.querySelector('.t-now-name').textContent === 'Order the battens'`, 'another one');
  assert.match(await w.ev(`document.querySelector('.t-now-why').textContent`), /Something else waits on it\. It takes about 15 min\..*Boat shed/);
});

test('Ahead lays the weeks out and says what will not fit', async () => {
  assert.ok(await press('The weeks ahead'));
  await w.until(`document.querySelector('${FRONT} h1')?.textContent === 'Ahead' && document.querySelectorAll('.ah-day').length === 42`, 'six weeks of days');
  assert.match(await w.ev(`document.querySelector('${FRONT} .d-lede').textContent`), /One thing won’t be done by its day at this pace/);
  assert.match(await w.ev(`document.querySelector('${FRONT}').innerText`), /To decide[\s\S]*Build the whole slipway/);
  // The far ones are narrower than the near ones, and nothing runs off the page.
  const [near, far, over] = await w.ev(`(() => { const r = document.querySelector('.ah-road').getBoundingClientRect(); const d = [...document.querySelectorAll('.ah-day:not([data-off])')].map((x) => x.getBoundingClientRect()); return [d[0].width, d.at(-1).width, d.at(-1).right - r.right]; })()`);
  assert.ok(near > far * 3 && over <= 1, `${near} ${far} ${over}`);
  assert.equal(read(), TEXT, 'laying it out writes nothing');
});

test('keeping the week plans its days, leaves the days they are due, and one Undo takes it all back', async () => {
  assert.ok(await press('Keep this week'));
  await w.until(`/planned for the coming week/.test(document.body.innerText)`, 'said so');
  const kept = read();
  assert.match(kept, /Order the battens .*⏳ \d{4}-\d{2}-\d{2}/);
  assert.match(kept, new RegExp(`Order the battens .*📅 ${iso(-9)}`));
  assert.doesNotMatch(kept, /second mooring.*⏳/, 'what has no day is left alone');
  await wait(500);
  assert.ok(await press('Undo', 'body'));
  for (let i = 0; i < 40 && read() !== TEXT; i++) await wait(100);
  assert.equal(read(), TEXT);
});

test('a piece is moved along with the keys', async () => {
  await w.until(`!!document.querySelector('.ah-day .ah-bit')`, 'something laid');
  const from = await w.ev(`(() => { const d = [...document.querySelectorAll('.ah-day')].find((x) => x.querySelector('.ah-bit')); d.focus(); return d.dataset.day; })()`);
  await w.key('ArrowUp');
  await w.key('Alt+ArrowRight');
  for (let i = 0; i < 40 && read() === TEXT; i++) await wait(100);
  const said = /⏳ (\d{4}-\d{2}-\d{2})/.exec(read());
  assert.ok(said && said[1] > from, `${said?.[1]} after ${from}`);
});

test('done from Now is ticked in the note', async () => {
  await w.go('Today', 800);
  await w.until(`!!document.querySelector('.t-now-name')`, 'the one thing to do');
  const name = await now();
  assert.ok(TEXT.includes(name), name);
  assert.ok(await press('Done', '.t-now'));
  for (let i = 0; i < 40 && !/- \[x\]/.test(read()); i++) await wait(100);
  assert.match(read(), new RegExp(`- \\[x\\] ${name}`));
});
