// node --test tests/window-before.test.mjs — before a page goes, in the real window: each thing it finds has its own press and
// its Undo, and a page that changes meanwhile is never written over.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const NOTE = 'Notes/Fit-out for Mia.md';
const FILL = 'The new shelves went up along the back wall on the weekend and they hold the jars, the tins and the big flour tubs with room to spare. The painter finished the ceiling, so the smell has nearly gone, and the old lights came down without any trouble at all. We swept the yard, stacked the timber by the fence and moved the bikes under the lean-to where they stay dry.';
const PAGE = `# Fit-out for Mia\n\nHi Mia,\n\n${FILL}\n\n- Shelves $1,240\n- Paint $385.50\n- Skip $290\n\nThe sign writer rang. So, could you choose the floor colour by Friday? The tiler has the week after free.\n\nWe will send you the floor plan as soon as we can.\n\nThanks\n\n## Back of the page\n\nMia still owes us for the van.\n`;
const SLIP = '.x-bf-slip';
let w;
const file = (rel = NOTE) => readFileSync(path.join(w.h.vaultDir, rel), 'utf8');
const put = (rel, text) => { mkdirSync(path.dirname(path.join(w.h.vaultDir, rel)), { recursive: true }); writeFileSync(path.join(w.h.vaultDir, rel), text); };
const list = () => w.ev(`document.querySelector('${SLIP} .x-bf-list')?.innerText ?? ''`);
const until = async (is, what, ms = 6000) => { const end = Date.now() + ms; for (;;) { if (is()) return; if (Date.now() > end) assert.fail(`never: ${what}`); await wait(80); } };
before(async () => {
  w = await openWindow({
    clock: '09:30',
    notes: (dir) => {
      const make = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      make('People/Mia Tran.md', '---\ntype: person\nrole: Owner\norg: Lane Cafe\n---\n# Mia Tran\n');
      make('People/Tom Bell.md', '---\ntype: person\nrole: Electrician\n---\n# Tom Bell\n');
      make(NOTE, PAGE);
      make('Jobs.md', `# Jobs\n\n- [ ] Send Mia the floor plan 📅 ${iso(6)}\n`);
      make('Notes/Tiler.md', `# Tiler\n\nHe can do three floor colours: oak, slate and sand.\n\n## Back of the page\n\nThe floor colours are all old stock.\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
// It slides in: pressed on its way, the press would land beside it.
const undo = async () => { await wait(400); await w.press('.d-toast button', /^Undo$/); };
const open = async () => {
  await w.go('Fit-out for Mia', 800);
  await w.go('Before it goes', 400);
  await w.until(`!!document.querySelector('${SLIP} .x-bf')`, 'the slip');
};

test('it opens at once with what can be said without AI, and the back of the page is nowhere in it', async () => {
  await open();
  const said = await list();
  assert.match(said, /for Mia Tran/);
  assert.match(said, /Say this first\s+“Could you choose the floor colour by Friday\?”\s+What you ask for comes after \d+ words\./);
  assert.match(said, /What Mia will ask\s+How much is it altogether\?\s+Three amounts, and no total\. They come to \$1,915\.50\./);
  assert.match(said, /When will you send us the floor plan\?/);
  assert.doesNotMatch(await w.ev(`document.querySelector('${SLIP}').innerText`), /owes us|Back of the page/);
  assert.equal(w.h.services.ai.asked.length, 0);
});

test('the hard part is put first with one press, and one Undo puts it back', async () => {
  await w.press(`${SLIP} button`, /^Put it first$/);
  await until(() => file().startsWith('# Fit-out for Mia\n\nHi Mia,\n\nCould you choose the floor colour by Friday?\n\nThe new shelves'), 'the line at the top');
  assert.ok(file().endsWith('## Back of the page\n\nMia still owes us for the van.\n'), 'the back is as it was');
  assert.ok(file().includes('The sign writer rang. The tiler has the week after free.'));
  await undo();
  await until(() => file() === PAGE, 'the page as it was');
});

test('the total and the day go in where they belong', async () => {
  await w.press(`${SLIP} button`, /^Put the total in$/);
  await until(() => file().includes('- Skip $290\n\nThat is $1,915.50 altogether.\n\nThe sign writer'), 'the total');
  await undo();
  await until(() => file() === PAGE, 'the page as it was');
  await w.press(`${SLIP} button`, /^Put the day in$/);
  await until(() => /We will send you the floor plan by \w+day \d+ \w+( \d{4})?\.\n/.test(file()), 'the day');
  await undo();
  await until(() => file() === PAGE, 'the page as it was');
});

test('the AI reads it as they will: only its front, and an answer goes in from the notes with one press', async () => {
  const ai = w.h.services.ai;
  ai.says = (o) => {
    if (/You match open questions/.test(o.system)) {
      const n = /\[(\d+)\] [^\n]*three floor colours/.exec(o.words)?.[1];
      return `1: ${n}: oak, slate and sand\n2: 0`;
    }
    const line = /(\d+)\| So, could you choose/.exec(o.words)[1];
    return `They need: to choose.\nFirst: ${line}\nAfter ${line}: What floor colours are there to choose from?\nAfter ${line}: Can we see it first?`;
  };
  await w.press(`${SLIP} button`, /^Look closer with AI$/);
  await w.until(`/What floor colours are there/.test(document.querySelector('${SLIP} .x-bf-list').innerText)`, 'their questions');
  const said = await list();
  assert.match(said, /What floor colours are there to choose from\?\s+“He can do three floor colours: oak, slate and sand” Tiler/);
  assert.match(said, /Can we see it first\?\s+It’s not in your notes\./);
  // Neither the back of this page nor the back of the one that answers it was shown to it.
  assert.doesNotMatch(ai.asked.map((o) => o.words).join('\n'), /owes us|old stock/);
  await w.press(`${SLIP} button`, /^Put the answer in$/);
  await until(() => file().includes('by Friday? He can do three floor colours: oak, slate and sand. The tiler has'), 'the answer');
  await undo();
  await until(() => file() === PAGE, 'the page as it was');
});

test('a shorter page is seen first, with all that would go, and any of it is put back', async () => {
  const ai = w.h.services.ai;
  const n = (o, words) => new RegExp(`(\\d+)\\| ${words}`).exec(o.words)[1];
  ai.says = (o) => ['The new shelves', 'The painter', 'We swept', 'Shelves', 'The sign writer', 'We will send'].map((x) => `${n(o, x)}| drop`).join('\n');
  await w.press(`${SLIP} button`, /^Make it half as long$/);
  await w.until(`/words to/.test(document.querySelector('${SLIP} .x-bf-list').innerText)`, 'the list');
  const said = await list();
  assert.match(said, /1 line would take something with it/);
  assert.match(said, /What would go\s*1\s+Shelves \$1,240/);
  assert.equal(file(), PAGE, 'nothing is changed yet');
  // A promise is never dropped, whatever it is told.
  assert.match(await w.ev(`document.querySelector('${SLIP} .x-bf-page').innerText`), /We will send you the floor plan/);
  await w.press(`${SLIP} .x-bf-goes button`, /^Put it back$/);
  await w.until(`/\\$1,240/.test(document.querySelector('${SLIP} .x-bf-page').innerText)`, 'it is back on the page beside it');
  await w.press(`${SLIP} button`, /^Make this page shorter$/);
  await until(() => !file().includes('The painter') && file().includes('- Shelves $1,240'), 'the shorter page');
  assert.ok(file().endsWith('## Back of the page\n\nMia still owes us for the van.\n'));
  await undo();
  await until(() => file() === PAGE, 'the page as it was');
});

test('a shorter copy leaves the page alone, and has no back', async () => {
  await w.press(`${SLIP} button`, /^Make it half as long$/);
  await w.until(`/words to/.test(document.querySelector('${SLIP} .x-bf-list').innerText)`, 'the list');
  await w.press(`${SLIP} button`, /^Make a shorter copy$/);
  const copy = 'Notes/Fit-out for Mia, shorter.md';
  await until(() => existsSync(path.join(w.h.vaultDir, copy)), 'the copy');
  assert.doesNotMatch(file(copy), /owes us|The painter/);
  assert.equal(file(), PAGE);
  await w.until(`!document.querySelector('${SLIP}')`, 'the slip is put away');
  assert.equal(await w.title(), 'Fit-out for Mia, shorter');
});

test('a page that changes while it is looked at is drawn again, and Undo lets go of what has moved on', async () => {
  await open();
  await w.press(`${SLIP} button`, /^Put it first$/);
  await until(() => file().includes('Hi Mia,\n\nCould you choose'), 'the line at the top');
  const moved = file().replace('- Skip $290', '- Skip $290\n- Lamps $60');
  put(NOTE, moved);
  await w.ev(`window.__nvVaultChanged([${JSON.stringify(NOTE)}])`);
  await w.until(`/Four amounts, and no total/.test(document.querySelector('${SLIP} .x-bf-list').innerText)`, 'what it says now');
  await undo();
  await wait(500);
  assert.equal(file(), moved, 'what came in since is not lost');
  put(NOTE, PAGE);
  await w.key('Escape');
});
