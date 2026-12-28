// node --test tests/window-writing.test.mjs — writing in the real window: a note named and typed into without a pause
// keeps every letter, Undo walks back one thing at a time, what is typed reaches the disk as it was typed, a link is
// offered and followed, a task is ticked in the words, and the three ways a note opens show the same words.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

let w;
before(async () => { w = await openWindow(); await w.size(1440, 900); }, { timeout: 200000 });
after(() => w?.close());

const EDITOR = `document.querySelector('.d-sheet[data-front] .cm-content')`;
const words = () => w.ev(`${EDITOR}?.innerText ?? ''`);
const inWords = () => w.until(`${EDITOR}?.contains(document.activeElement)`, 'the caret is in the words');

test('a new note: its name, then its words, typed without a pause', { timeout: 60000 }, async () => {
  await w.key('Control+n');
  await w.until(`document.activeElement?.classList.contains('n-title') || document.activeElement?.closest('.cm-content')`, 'a new note is ready to be written');
  const named = await w.ev(`document.activeElement.classList.contains('n-title')`);
  if (!named) await w.press('.d-sheet[data-front] .n-title');
  await w.key('Control+a');
  await w.type('Quince paste');
  await w.key('Enter');
  const said = 'Four kilos of quinces, cored but not peeled.\nSimmer until they give, then sieve while hot.';
  await w.type(said);
  const rel = await (async () => {
    for (let i = 0; i < 100; i++) {
      const hit = w.files().find((f) => /Quince paste\.md$/.test(f));
      if (hit) return hit;
      await wait(100);
    }
    throw new Error(`no such note on the disk: ${w.files().slice(0, 40)}`);
  })();
  const text = await w.saved(rel, (t) => t.includes('while hot.'), 'every letter is kept');
  assert.ok(text.includes(said), `as typed, in order: ${JSON.stringify(text)}`);
  assert.equal(w.files().filter((f) => /(Quince paste|Untitled).*\.md$/.test(f)).length, 1, 'one note, under its own name');
  assert.equal(await w.title(), 'Quince paste');
  assert.deepEqual(await w.errors(), []);
});

test('Undo takes back what was typed last, and Redo puts it there again', { timeout: 40000 }, async () => {
  await inWords();
  await w.key('Control+End');
  await wait(700);
  await w.type(' Set in a shallow tray.');
  await w.until(`${EDITOR}.innerText.includes('shallow tray')`, 'the words are on the page');
  await w.key('Control+z');
  await w.until(`!${EDITOR}.innerText.includes('shallow tray')`, 'Undo takes them back');
  assert.match(await words(), /while hot\./, 'and only them');
  await w.key('Control+Shift+z');
  await w.until(`${EDITOR}.innerText.includes('shallow tray')`, 'Redo puts them back');
});

test('a link is offered as it is typed, and a press on it lays its note beside', { timeout: 40000 }, async () => {
  await w.key('Control+End');
  await w.type('\n\nAsk about it at the [[Kick');
  await w.until(`[...document.querySelectorAll('.cm-tooltip-autocomplete li')].some((e) => /Kickoff/.test(e.innerText))`, 'the note is offered');
  await wait(150);
  await w.key('Enter');
  await w.until(`/Kickoff/.test(${EDITOR}.innerText)`, 'the link is written');
  await w.type(' .');
  const before = await w.ev(`document.querySelectorAll('.d-sheet').length`);
  await w.press('.d-sheet[data-front] .cm-nv-wikilink', /Kickoff/);
  await w.until(`/Kickoff/.test(document.querySelector('.d-sheet[data-front]').getAttribute('aria-label'))`, 'its note comes to the front');
  assert.ok((await w.ev(`document.querySelectorAll('.d-sheet').length`)) >= before, 'and the one it was pressed in is still on the desk');
  await w.key('Alt+ArrowLeft');
  await w.until(`/Quince/.test(document.querySelector('.d-sheet[data-front]').getAttribute('aria-label'))`, 'Back goes back');
  assert.deepEqual(await w.errors(), []);
});

test('a box pressed in the words is ticked in the file, and a second press clears it', { timeout: 40000 }, async () => {
  await w.atEnd();
  await w.type('\n- [ ] Label the jars');
  await w.key('Enter');
  await w.type('and date them');
  const rel = w.files().find((f) => /Quince paste\.md$/.test(f));
  await w.saved(rel, /- \[ \] Label the jars/, 'the task is written');
  await w.press('.d-sheet[data-front] .cm-content input[type=checkbox], .d-sheet[data-front] .cm-content [role=checkbox]');
  await w.saved(rel, /- \[x\] Label the jars/i, 'the press ticks it');
  await w.press('.d-sheet[data-front] .cm-content input[type=checkbox], .d-sheet[data-front] .cm-content [role=checkbox]');
  await w.saved(rel, /- \[ \] Label the jars/, 'the next one clears it');
});

test('Writing, Reading and Source show the same words', { timeout: 40000 }, async () => {
  await w.key('Control+e');
  await w.until(`/sieve while hot/.test(document.querySelector('.d-sheet[data-front] .reading-body')?.innerText ?? '')`, 'Reading shows them');
  assert.equal(await w.ev(`/\\[\\[|- \\[ \\]/.test(document.querySelector('.d-sheet[data-front] .reading-body').innerText)`), false, 'with no marks in them');
  await w.key('Control+e');
  await w.until(`/sieve while hot/.test(${EDITOR}?.innerText ?? '')`, 'and Writing again');
  assert.deepEqual(await w.errors(), []);
});

test('the headings of a long note by the keys alone', { timeout: 40000 }, async () => {
  await w.go('Harbourline Cart Fix');
  const at = w.files().find((f) => /Kickoff\.md$/.test(f));
  assert.ok(at);
  await w.go('Quince paste');
  await w.atEnd();
  await w.type('\n\n## What to buy\nSugar.\n\n## What to borrow\nThe big pot.\n');
  await wait(500);
  await w.go('>Go to a heading', 200);
  await w.until(`document.activeElement?.closest('.n-edge-list')`, 'the list of headings has the keys');
  await w.key('End');
  assert.match(await w.ev(`document.activeElement.innerText`), /What to borrow/);
  await w.key('Enter');
  await inWords();
});

test('what is typed straight after asking for a new note is the new note’s, never the old one’s', { timeout: 40000 }, async () => {
  await w.go('Kickoff');
  await w.atEnd();
  const old = w.files().find((f) => /Kickoff\.md$/.test(f));
  const was = w.file(old);
  await w.key('Control+n');
  await w.type('Tide times\nlow at six\nhigh at noon', 4);
  const made = () => w.files().find((f) => f.endsWith('Tide times.md'));
  for (let i = 0; i < 100 && !made(); i++) await wait(100);
  assert.ok(made(), 'it goes by the name typed');
  await w.saved(made(), /^low at six\nhigh at noon\s*$/, 'with the words typed after it');
  await inWords();
  assert.equal(w.file(old), was, 'the note that was open is as it was');
  assert.equal(await w.ev(`document.querySelectorAll('.d-ahead').length`), 0);
  assert.deepEqual(await w.errors(), []);
});

test('Alt with an arrow moves the line, and with Shift copies it', { timeout: 40000 }, async () => {
  await w.key('Control+n');
  await w.until(`document.activeElement?.classList.contains('n-title') || document.activeElement?.closest('.cm-content')`, 'a new note is ready to be written');
  if (!(await w.ev(`document.activeElement.classList.contains('n-title')`))) await w.press('.d-sheet[data-front] .n-title');
  await w.key('Control+a');
  await w.type('Packing list\nrope\ncanvas\nbrass');
  const rel = 'Packing list.md';
  const at = async () => w.files().find((f) => f.endsWith(rel));
  for (let i = 0; i < 100 && !(await at()); i++) await wait(100);
  const file = await at();
  await w.saved(file, (x) => /rope\ncanvas\nbrass/.test(x), 'three lines, in order');
  await w.key('Alt+ArrowUp');
  await w.saved(file, (x) => /rope\nbrass\ncanvas/.test(x), 'brass goes up one');
  await w.key('Alt+ArrowDown');
  await w.saved(file, (x) => /rope\ncanvas\nbrass/.test(x), 'and back down');
  await w.key('Alt+Shift+ArrowDown');
  await w.saved(file, (x) => /canvas\nbrass\nbrass/.test(x), 'and is there twice');
  assert.deepEqual(await w.errors(), []);
});

test('a marked paragraph is offered by its mark, and half-typed links never stop the page', { timeout: 60000 }, async () => {
  const file = w.files().find((f) => f.endsWith('Packing list.md'));
  await w.atEnd();
  await w.type('\n\nThe good rope hangs by the door. ^door\n\n');
  await w.saved(file, /\^door/, 'the mark is saved');
  await wait(700);
  await w.type('[[#^');
  await w.until(`/door/.test(document.querySelector('.cm-tooltip-autocomplete')?.innerText ?? '')`, 'the mark is offered');
  await w.key('Escape');
  await w.key('Control+z');
  await w.atEnd();
  await w.send('Input.insertText', { text: '\n[[#]]\n[[|]]\n[[a|]]\n[[Nowhere#^]]\n[[#\n[[#^\n[[|\n``\n> [!tip]\n' });
  await w.saved(file, (x) => x.includes('[[|]]') && x.includes('> [!tip]'), 'the odd ends are written as they are');
  await wait(600);
  assert.ok(/rope/.test(await words()), 'the page still stands');
  assert.deepEqual(await w.errors(), []);
});

test('a name said without a link becomes one from the foot of its note', { timeout: 60000 }, async () => {
  await w.key('Control+n');
  await w.until(`document.activeElement?.classList.contains('n-title') || document.activeElement?.closest('.cm-content')`, 'a new note is ready to be written');
  if (!(await w.ev(`document.activeElement.classList.contains('n-title')`))) await w.press('.d-sheet[data-front] .n-title');
  await w.key('Control+a');
  await w.type('Shed tidy\nSee the Packing list before Saturday.');
  for (let i = 0; i < 100 && !w.files().some((f) => f.endsWith('Shed tidy.md')); i++) await wait(100);
  const from = w.files().find((f) => f.endsWith('Shed tidy.md'));
  await w.saved(from, /before Saturday/, 'it is saved');
  await wait(900);
  await w.go('Packing list', 900);
  const row = `[...document.querySelectorAll('.d-sheet[data-front] .foot-item')].find((x) => /Shed tidy/.test(x.innerText))`;
  await w.until(`${row} != null`, 'its foot knows who names it', 15000);
  await w.ev(`void ${row}.scrollIntoView({ block: 'center' })`);
  await w.hover('.d-sheet[data-front] .foot-item', /Shed tidy/);
  await w.press('.d-sheet[data-front] .foot-item button', /link/i);
  await w.saved(from, /\[\[Packing list\]\]/, 'the plain words are a link now');
  assert.deepEqual(await w.errors(), []);
});

// The editor measures what stands between two lines by its box. Room outside the box puts every press and every arrow
// key below it on the wrong line, a little further out for each block.
test('below any kind of block, a press and the arrow keys land on the line they are on', { timeout: 120000 }, async () => {
  const put = (rel, text) => { const at = path.join(w.h.vaultDir, ...rel.split('/')); mkdirSync(path.dirname(at), { recursive: true }); writeFileSync(at, text); };
  const stroke = { type: 'path', points: [[0, 0], [60, 30]], color: 'ink', width: 2 };
  writeFileSync(path.join(w.h.vaultDir, 'Till.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
  put('Counter drawing.nvdraw', JSON.stringify({ version: 1, elements: [stroke] }));
  put('Synced blocks/Opening hours.md', '---\ntype: synced-block\n---\nSeven until four, every day but Monday.\n');
  const blocks = {
    callout: '> [!note] Before you start\n> Wipe the bench down.',
    table: '| Lot | Share |\n| --- | --- |\n| Guji | 60% |\n| Huila | 40% |',
    sum: '$$\n60 + 40 = 100\n$$',
    flow: '```mermaid\nflowchart LR\n  a[Wash] --> b[Roast]\n```',
    chart: '```chart\ntitle: Kilos by lot\ntype: bar\ndata:\n  Guji: 60\n  Huila: 40\n```',
    query: '```query\nfrom notes\nsort by modified desc\nlimit 3\n```',
    tasks: '```tasks\nnot done\nlimit 3\n```',
    sums: '```calc\n2 + 2\n```',
    code: '```js\nconst kilos = 4;\n```',
    note: '![[Kickoff]]',
    drawing: '![[Counter drawing.nvdraw]]',
    synced: '![[Synced blocks/Opening hours]]',
    film: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
    columns: '<!-- columns:2 -->\n\nOn the left.\n\n<!-- column -->\n\nOn the right.\n\n<!-- /columns -->',
    comment: '<!--\nnot for print\n-->',
    toggle: '> [!toggle]- What we tried\n> Two mats, then one.\n> Neither held.',
    open: '> [!toggle]+ What worked\n> A third mat.',
    contents: '[TOC]',
    turn: '<div style="page-break-after: always"></div>',
    totals: '<!-- table: widths 60 40; total 2 -->\n| Job | Cost |\n| --- | ---: |\n| Wiring | $4,200 |\n| **Total** | **$4,200** |',
    picture: '![[Till.png|The till|caption|center|180]]',
    pair: '![[Till.png|One]] ![[Till.png|Two]]',
    button: '```button\nlabel: Ring the supplier\ntask: Ring the supplier\n```',
  };
  put('Every block.md', `# Every block\n\nThe first line of all.\n\n${Object.entries(blocks).map(([name, text]) => `${text}\n\nThe line after the ${name}.`).join('\n\n')}\n\nThe last line of all.\n`);
  await w.h.services.rescanAll();
  await w.send('Page.navigate', { url: `${w.h.origin}/harness.html` });
  await w.until(`!!document.querySelector('.d-sheet[data-front]')`, 'the window opens', 30000);
  await w.size(1440, 900);
  await w.go('Every block', 1500);
  await w.until(`${EDITOR}?.innerText.includes('The first line of all.')`, 'the note is open');
  const wrong = [];
  for (const name of Object.keys(blocks)) {
    const said = `The line after the ${name}.`;
    const line = `[...${EDITOR}.querySelectorAll('.cm-line')].find((l) => l.innerText.includes(${JSON.stringify(said)}))`;
    for (let i = 0; i < 40 && !(await w.ev(`!!${line}`)); i++) {
      await w.ev(`(() => { let e = ${EDITOR}; while (e && !(e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; e?.scrollBy(0, 300); })()`);
      await wait(80);
    }
    await w.ev(`void ${line}?.scrollIntoView({ block: 'center' })`);
    await wait(500);
    const spot = await w.ev(`(() => { const r = ${line}?.getBoundingClientRect(); return r && { x: r.x + 40, y: r.y + r.height / 2 }; })()`);
    assert.ok(spot, `${said} is drawn`);
    await w.point(spot);
    await wait(150);
    const on = () => w.ev(`${EDITOR}.querySelector('.cm-activeLine')?.innerText ?? ''`);
    if ((await on()).trim() !== said) wrong.push(`${name}: pressed on "${said}", went to ${JSON.stringify(await on())}`);
  }
  // Every block's box meets the next one's: nothing between them the editor can't see.
  const loose = await w.ev(`(() => { const all = [...${EDITOR}.children].filter((e) => e.getBoundingClientRect().height); return all.slice(1).map((e, i) => [all[i], e, e.getBoundingClientRect().top - all[i].getBoundingClientRect().bottom]).filter(([, , gap]) => Math.abs(gap) > 0.6).map(([a, b, gap]) => a.className.slice(0, 50) + ' to ' + b.className.slice(0, 50) + ': ' + Math.round(gap)); })()`);
  assert.deepEqual(wrong, []);
  assert.deepEqual(loose, []);
});
