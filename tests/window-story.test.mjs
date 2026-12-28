// node --test tests/window-story.test.mjs — every line has a story, and Rewind, in the real window: what a line said
// before is told beside it and put back; a day is gone to, two notes are put back together and brought forward again
// with one Undo; one that has gone comes back; and a private note is never spoken of. Read back from the disk each time.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const ago = (days, hour = 9) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.setHours(hour, 5, 0, 0);
};
const RENT = 'Notes/Shop rent.md';
const TILES = 'Notes/Tiles for the back wall.md';
const GONE = 'Notes/Old supplier list.md';
const PRIVATE = 'Private notes/Safe under the stairs.md';
const rent = (n) => `The rent is $${n} a month, water included.\n\nAsk Māia about the bond 🙂\n`;
const TILES_THEN = 'Tiles are white.\n\n- [ ] Ring the tiler\n';
const TILES_NOW = 'Tiles are green.\n\n- [x] Ring the tiler\n';

let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Notes'), { recursive: true });
      writeFileSync(path.join(dir, RENT), rent('4,800'));
      writeFileSync(path.join(dir, TILES), TILES_NOW);
    },
    copies: {
      [RENT]: [{ at: ago(30), by: 'you', text: rent('4,200') }, { at: ago(3), by: 'assistant', text: rent('4,800') }],
      [TILES]: [{ at: ago(30), by: 'you', text: TILES_THEN }, { at: ago(2), by: 'you', text: TILES_NOW }],
      [GONE]: [{ at: ago(30), by: 'you', text: 'Beans from the old roaster\n' }, { at: ago(22), by: 'you', text: 'Beans from the old roaster, no longer\n' }],
      [PRIVATE]: [{ at: ago(30), by: 'you', text: 'The number is 4417\n' }],
    },
  });
  await w.size(1440, 900);
}, { timeout: 200000 });
after(() => w?.close());

const SCALE = () => `document.querySelector('${w.FRONT} [role=slider]')`;
const row = (words) => `[...document.querySelectorAll('${w.FRONT} .g-ledger .d-row')].find((r) => r.textContent.includes(${JSON.stringify(words)}))`;
const rewindTo = async (day) => {
  await w.go('Rewind', 900);
  await w.press(`${w.FRONT} .x-story-go`);
  await w.type(day);
  await w.key('Enter');
  await w.until(`document.querySelector('${w.FRONT} .g-ledger .d-row')`, 'the notes of that day');
};

/** Presses Undo on the message that says this, once it is the one on show. */
const undo = async (said) => {
  await w.until(`document.querySelector('.d-toast:not([data-leaving])')?.innerText.includes(${JSON.stringify(said)})`, `a message says ${said}`);
  await w.press('.d-toast button', /^Undo$/);
};

test('a line says who changed it and what it said, and goes back to that', { timeout: 60000 }, async () => {
  const was = w.file(RENT);
  await w.go('Shop rent', 700);
  await w.press(`${w.FRONT} .cm-line`, /The rent is/);
  await w.key('Control+Alt+h');
  const said = await w.until(`document.querySelector('.x-story-slip')?.innerText.includes('$4,200') && document.querySelector('.x-story-slip').innerText`, 'the slip tells the line’s story');
  assert.match(said, /the assistant changed it/);
  assert.equal(w.file(RENT), was, 'looking changes nothing');
  await w.press('.x-story-slip button', /^Put this back$/);
  await w.saved(RENT, (t) => t === rent('4,200'), 'just that line is back');
  await w.press(`${w.FRONT} .cm-line`, /The rent is/);
  await w.key('Control+z');
  await w.saved(RENT, (t) => t === was, 'and Undo takes it forward again');
  assert.deepEqual(await w.errors(), []);
});

test('reading a note, a line goes back too, and its Undo brings it forward', { timeout: 60000 }, async () => {
  await w.go('Shop rent', 700);
  await w.key('Control+e');
  await w.until(`document.querySelector('${w.FRONT} .reading-body [data-line]')`, 'the note is for reading');
  await w.key('Control+Alt+h');
  await w.press('.x-story-slip button', /^Put this back$/);
  await w.saved(RENT, (t) => t === rent('4,200'), 'the line is back');
  await undo('That line reads as it did');
  await w.saved(RENT, (t) => t === rent('4,800'), 'and forward again');
  await w.key('Control+e');
  assert.deepEqual(await w.errors(), []);
});

test('a day is gone to by typing and by the keys, and two notes go back together with one Undo', { timeout: 60000 }, async () => {
  await rewindTo('10 days ago');
  const day = () => w.ev(`${SCALE()}.getAttribute('aria-valuetext')`);
  const ten = await day();
  await w.ev(`${SCALE()}.focus()`);
  await w.key('ArrowLeft');
  await w.until(`${SCALE()}.getAttribute('aria-valuetext') !== ${JSON.stringify(ten)}`, 'an arrow goes a day back');
  await w.key('ArrowRight');
  assert.equal(await day(), ten);
  await w.until(`document.querySelector('${w.FRONT}').innerText.includes('Ring the tiler')`, 'what was still to do then');
  for (const name of ['Shop rent', 'Tiles for the back wall']) await w.ev(`${row(name)}.querySelector('.d-tick').click()`);
  await w.press(`${w.FRONT} [data-picked] button`, /^Put back these 2$/);
  await w.saved(RENT, (t) => t === rent('4,200'), 'the rent as it was');
  await w.saved(TILES, (t) => t === TILES_THEN, 'the tiles as they were');
  await undo('2 notes read as they did');
  await w.saved(RENT, (t) => t === rent('4,800'), 'the rent as it is');
  await w.saved(TILES, (t) => t === TILES_NOW, 'the tiles as they are');
  assert.deepEqual(await w.errors(), []);
});

test('one note then and now, and one that has gone comes back and goes again', { timeout: 60000 }, async () => {
  await rewindTo('10 days ago');
  await w.ev(`${row('Shop rent')}.querySelector('.d-row-main').click()`);
  const two = `document.querySelector('${w.FRONT} .x-story-two')`;
  await w.until(`${two}?.querySelector('del')?.textContent.includes('4,200') && ${two}.querySelector('ins')?.textContent.includes('4,800')`, 'what changed is marked on both sides');
  assert.deepEqual(await w.lint(), []);
  await w.press(`${w.FRONT} button`, /^All the notes$/);
  await w.until(`document.activeElement?.classList.contains('d-row-main')`, 'back on the row it was opened from');
  await w.ev(`${SCALE()}.focus()`);
  await w.key('PageUp');
  await w.key('PageUp');
  await w.until(row('Old supplier list'), 'the one that has gone is there on its days');
  await w.ev(`${row('Old supplier list')}.querySelector('.d-row-main').click()`);
  await w.press(`${w.FRONT} button`, /^Put this back$/);
  await w.saved(GONE, /^Beans from the old roaster$/m, 'it is back');
  await undo('reads as it did');
  const end = Date.now() + 6000;
  while (w.file(GONE) !== null && Date.now() < end) await wait(80);
  assert.equal(w.file(GONE), null, 'and gone again');
  assert.deepEqual(await w.errors(), []);
});

test('a private note is never spoken of', { timeout: 60000 }, async () => {
  const said = await w.ev(`window.nv.story.library().then((l) => JSON.stringify(l))`);
  const paths = JSON.parse(said).notes.map((n) => n.path);
  assert.ok(paths.includes(RENT));
  assert.deepEqual(paths.filter((p) => /^private notes\//i.test(p)), []);
  assert.doesNotMatch(said, /4417|Safe under the stairs/);
  assert.equal(await w.ev(`window.nv.story.read(${JSON.stringify(PRIVATE)}, 1).then(() => 'told', () => 'refused')`), 'refused');
});
