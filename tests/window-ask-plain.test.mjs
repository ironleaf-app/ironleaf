// node --test tests/window-ask-plain.test.mjs — a conversation in the real window: what is typed goes to it and nothing comes
// up over the answer, a typed yes does what waits, and the answer keeps to the middle of its page at every width.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

let w;
const asked = [];
let reply = { text: 'An answer.', sources: [] };
const LINE = '.d-line textarea';
const rows = () => w.ev(`[...document.querySelectorAll('#d-found [role=option]')].filter((r) => r.checkVisibility()).length`);
const send = async (words) => {
  const n = await w.ev(`document.querySelectorAll('.a-turn').length`);
  await w.press(LINE);
  await w.type(words);
  await wait(450);
  const over = await rows();
  await w.key('Enter');
  await w.until(`document.querySelectorAll('.a-turn').length === ${n + 1} && !document.querySelector('.a-doing')`, `“${words}” is answered`);
  await wait(250);
  return over;
};
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Notes'), { recursive: true });
      writeFileSync(path.join(dir, 'Notes/Drill.md'), '# Drill\n\nLent to Sam.\n');
      writeFileSync(path.join(dir, 'Notes/Kitchen quote.md'), '# Kitchen quote\n\nMia agreed to $4,850.\n');
    },
  });
  await w.size(1440, 900);
  w.h.services.ai.chat = async (...given) => { asked.push(given.find((x) => Array.isArray(x))?.at(-1)?.content); return reply; };
  await w.key('Control+j');
  await w.until(`document.querySelector('.d-sheet[data-front] .a-page') != null`, 'the chat');
  await wait(500);
}, { timeout: 200000 });
after(() => w?.close());

test('what is typed in a conversation is asked, even when it is the name of a note, and no list comes up', { timeout: 60000 }, async () => {
  assert.equal(await send('What did Mia agree to?'), 0);
  for (const words of ['Drill', 'where is my drill', 'any others?', 'whats next', 'remind me to ring Sam']) assert.equal(await send(words), 0, words);
  assert.deepEqual(asked, ['What did Mia agree to?', 'Drill', 'where is my drill', 'any others?', 'whats next', 'remind me to ring Sam']);
});

test('a mark in front still brings up commands, and Ctrl+K still finds a note', { timeout: 60000 }, async () => {
  await w.press(LINE);
  await w.type('>');
  await w.type('theme');
  await w.until(`document.querySelectorAll('#d-found [role=option]').length > 0`, 'commands');
  await w.key('Escape');
  await w.key('Escape');
  await w.key('Control+k');
  await w.type('Drill');
  await w.until(`document.querySelectorAll('#d-found [role=option]').length > 0`, 'the note');
  await w.key('Escape');
  await w.key('Escape');
  await w.ev(`(() => { const t = document.querySelector('${LINE}'); t.blur(); return true; })()`);
  assert.equal(asked.length, 6, 'none of it was asked');
});

test('the answer is in the middle of a wide page with nothing beside it, and the sources stand in the margin when there are some', { timeout: 90000 }, async () => {
  const at = () => w.ev(`(() => { const p = document.querySelector('.d-sheet[data-front]').getBoundingClientRect(); const t = [...document.querySelectorAll('.a-turn')].at(-1); const b = t.querySelector('.a-body').getBoundingClientRect(); const f = t.querySelector('.a-from')?.getBoundingClientRect(); return { left: b.left - p.left, right: p.right - b.right, over: document.querySelector('.d-sheet[data-front] .d-page').scrollWidth - document.querySelector('.d-sheet[data-front] .d-page').clientWidth, from: f && { left: f.left - b.right, right: p.right - f.right } }; })()`);
  // On its own, without the note it was asked about beside it.
  await w.size(1919, 1000);
  if (await w.ev(`[...document.querySelectorAll('.d-sheet:not([data-folded])')].length`) > 1) for (let n = 0; n < 2; n++) (await w.press('.d-sheet[data-front] .d-push'), await new Promise((r) => setTimeout(r, 500)));
  for (const wide of [1280, 1919, 3440]) {
    await w.size(wide, 1000);
    reply = { text: 'Mia agreed to $4,850 for the kitchen, with the floor in it, and wants it done before the school holidays start.', sources: [] };
    await send('How much?');
    const alone = await at();
    assert.ok(Math.abs(alone.left - alone.right) < 60, `${wide}: ${JSON.stringify(alone)}`);
    reply = { text: 'Mia agreed to $4,850.[^1]', sources: [{ path: 'Notes/Kitchen quote.md', title: 'Kitchen quote', section: '', n: 1, line: 2, quote: 'Mia agreed to $4,850.' }] };
    await send('Says who?');
    const beside = await at();
    assert.ok(beside.from && beside.from.left >= 16 && beside.from.right >= 16, `${wide}: ${JSON.stringify(beside)}`);
    assert.ok(alone.over <= 0 && beside.over <= 0, `${wide}: nothing runs off the side`);
    if (wide > 1500) assert.ok(Math.abs(beside.left - alone.left) < 4, `${wide}: the words stay where they were: ${JSON.stringify([alone, beside])}`);
  }
  // Pushed out, it has the whole page, with the sources at the right of it.
  await w.size(1919, 1000);
  await w.press('.d-sheet[data-front] .d-push');
  await new Promise((r) => setTimeout(r, 500));
  const out = await at();
  assert.ok(out.left < 80 && out.over <= 0 && out.from.left >= 16 && out.from.right < 90, `pushed out: ${JSON.stringify(out)}`);
  await w.press('.d-sheet[data-front] .d-push');
  await w.size(1440, 900);
});

test('a source that is only a note that has gone is left out, and its name is not a link', { timeout: 60000 }, async () => {
  reply = { text: 'Moved [[Old menu]] to Recently deleted. [[Drill]] stays.', sources: [{ path: 'Notes/Old menu.md', title: 'Old menu', section: '', quote: 'Soup' }] };
  await send('Bin the old menu');
  const [links, from] = await w.ev(`(() => { const t = [...document.querySelectorAll('.a-turn')].at(-1); return [[...t.querySelectorAll('.a-words a')].map((a) => a.innerText), !!t.querySelector('.a-from')]; })()`);
  assert.deepEqual(links, ['Drill']);
  assert.equal(from, false);
});
