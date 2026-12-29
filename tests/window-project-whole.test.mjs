// tools/wins.sh window-project-whole — seeing a project whole, in the real window: a first plan from finished ones, a thread
// pulled, how sure a day is, a hand-over, a plan cut down, its film, and the ways not taken. Each one's press and its Undo.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const day = (n) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12);
const iso = (n) => { const d = day(n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FRONT = '.d-sheet[data-front]';
const SHED = 'Projects/Ferry shed/Ferry shed.md';
const shed = ({ due = 60, tent = false, mural = true } = {}) => `---\ntype: project\nstatus: active\nowner: Sam Rivers\nstarted: ${iso(-60)}\ndue: ${iso(due)}\ndone_when: "the café is open"\n---\n# Ferry shed\n\nThe old shed, mended.\n\n## What's next\n\n- [ ] Hear about the permit — Tobias Penhallow 🆔 permit 📅 ${iso(6)}\n- [ ] Book the scaffold — Mara Quill 🆔 sc ⛔ permit 📅 ${iso(8)}\n- [ ] Lay the new roof — Tobias Penhallow 🆔 roof ⛔ sc 📅 ${iso(24)}\n${mural ? `- [ ] Paint a mural if there is time 📅 ${iso(40)}\n` : ''}${tent ? `- [ ] Hire a tent 📅 ${iso(44)}\n` : ''}- [ ] Choose the cups and plates 📅 ${iso(45)}\n- [ ] Print the menu 📅 ${iso(50)}\n- [x] Measure the shed ✅ ${iso(-20)}\n\n## Key dates\n\n| Date | What |\n| --- | --- |\n| ${iso(27)} | Roof on and dry |\n\n## Decisions\n\n- **${iso(-34)}** — New iron for the roof, not slates. *Why:* the slates would cost $9,400\n`;
const out = mkdtempSync(path.join(tmpdir(), 'film-'));
let w;
const says = (re, what, sel = FRONT) => w.until(`${re}.test(document.querySelector(${JSON.stringify(sel)})?.innerText ?? '')`, what);
const shut = async () => { await w.key('Escape'); await w.until(`!document.querySelector('.d-slip')`, 'the slip shut'); };
const undo = () => w.press('button', /^\s*Undo$/);
const part = (name) => `[...document.querySelectorAll('${FRONT} .d-part')].find((p) => new RegExp('^${name}').test(p.innerText))`;

before(async () => {
  process.env.NV_TEST_EXPORT_DIR = out;
  w = await openWindow({
    clock: '09:30',
    copies: { [SHED]: [{ at: day(-40).getTime(), by: 'you', text: shed({ due: 50, tent: true, mural: false }) }, { at: day(-8).getTime(), by: 'you', text: shed() }] },
    notes: (dir) => {
      const put = (rel, words) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), words); };
      put(SHED, shed());
      for (const name of ['Mara Quill', 'Tobias Penhallow', 'Oona Birdsall']) put(`People/${name}.md`, `---\ntype: person\n---\n# ${name}\n`);
      const done = (name, started, steps, more = '') => put(`Projects/${name}/${name}.md`, `---\ntype: project\nstatus: done\nstarted: ${iso(started)}\n---\n# ${name}\n\n## What's next\n\n${steps.map(([s, n, late = 0]) => `- [x] ${s} 📅 ${iso(n - late)} ✅ ${iso(n)}`).join('\n')}\n${more}`);
      done('Repaint the long hall', -120, [['Measure the long hall', -100], ['Book the staging — Mara Quill', -90], ['Order the paint', -84], ['First coat', -72]]);
      done('Repaint the reading room', -220, [['Measure the reading room', -210], ['Book the staging — Mara Quill', -200], ['Order the paint', -190], ['First coat', -170]]);
      done('The landing', -200, Array.from({ length: 6 }, (_, i) => [`Set post number ${i + 1} — Tobias Penhallow`, -180 + i * 9, 8]), `\n## Decisions\n\n- **${iso(-160)}** — Oak for the posts. *Why:* it lasts in salt water\n`);
      put('Projects/Ferry shed/Things tried.md', '# Things tried\n\nWe tried lime wash on the walls and it came off on coats.\n');
      put('Projects/Ferry shed/The slater rang.md', `---\ndate: ${iso(-2)}\n---\n# The slater rang\n\nThe slates are $5,200 now, delivered.\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());

test('a new project begins with the steps of the finished ones like it, and they can be taken out again', async () => {
  await w.go('New project', 500);
  await w.type('Repaint the library');
  await w.press('.x-ways-job button', /^Start from/);
  await says(/Measure the[\s\S]*Book the staging[\s\S]*Order the paint[\s\S]*First coat/, 'their steps, in the order they were done', '.d-slip');
  await w.press('.d-slip .d-tick', /Leave out First coat/);
  await w.press('.d-slip button[type=submit]', /^Make it with 3 steps$/);
  const file = 'Projects/Repaint the library/Repaint the library.md';
  await w.until(`!document.querySelector('.d-slip')`, 'made');
  const where = w.files('Projects').find((f) => f.endsWith('Repaint the library.md'));
  assert.ok(where, `no ${file}`);
  const text = await w.saved(`Projects/${where}`, /- \[ \] .*Book the staging/, 'its steps are in the note');
  assert.ok(!text.includes('First coat'), 'the one left out isn’t');
  await w.press('button', /^\s*Take them out$/);
  await w.saved(`Projects/${where}`, (t) => !t.includes('Book the staging'), 'and out again');
});

test('a thread is pulled from a step’s own menu, slipped a week, and laid on the plan in pencil', async () => {
  await w.go('Ferry shed', 900);
  await says(/Hear about the permit/, 'the project');
  await w.ev(`[...document.querySelectorAll('${FRONT} .d-row')].find((r) => /Hear about the permit/.test(r.innerText)).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 400 }))`);
  await w.press('[role^=menuitem]', /^Pull this thread$/);
  await says(/Hear about the permit[\s\S]*Book the scaffold[\s\S]*Lay the new roof/, 'what hangs from it', '.d-slip');
  assert.ok(!(await w.ev(`document.querySelector('.d-slip .x-thread').innerText`)).includes('Choose the cups'));
  await w.press('.d-slip button', /slips a week/);
  // A note that changes underneath: the drawing is of the plan as it is.
  writeFileSync(path.join(w.h.vaultDir, SHED), w.file(SHED).replace('Lay the new roof', 'Lay the new tin roof'));
  await w.h.services.rescan(SHED);
  await says(/Lay the new tin roof/, 'the step by its new words', '.d-slip');
  await w.press('.d-slip button', /^Try it in pencil$/);
  await says(/in pencil over Ferry shed/, 'the try');
  assert.match(w.file(SHED), new RegExp(`Hear about the permit.*${iso(6)}`), 'nothing is written');
});

test('a decision whose reason has changed is said on the project, and opens where it is said', async () => {
  await w.go('Ferry shed', 900);
  await says(/The reason for “New iron for the roof, not slates” has changed[\s\S]*\$9,400[\s\S]*\$5,200/, 'said once');
  await w.press(`${FRONT} button`, /^Open the new price$/);
  await says(/The slates are \$5,200 now/, 'the note that says so');
});

test('how sure a key date is stands beside it, with why', async () => {
  await w.go('Ferry shed', 900);
  await w.until(`/Doubtful|Likely/.test((${part('Key dates')})?.innerText ?? '')`, 'how sure');
  assert.match(await w.ev(`(${part('Key dates')}).innerText`), /Tobias[\s\S]*usually 8 days late/);
});

test('a plan is cut down in pencil, and nothing goes from the note', async () => {
  const was = w.file(SHED);
  await w.go('Cut this project down', 900);
  await says(/Paint a mural if there is time[\s\S]*It says “if there is time” itself/, 'what nobody would miss', '.d-slip');
  await w.press('.d-slip-acts button', /^Try it in pencil$/);
  await says(/in pencil over Ferry shed/, 'the try');
  assert.equal(w.file(SHED), was);
  await w.press(`${FRONT} button`, /^Rub it out$/);
});

test('a hand-over is a note in the project, and one Undo takes back the note and the owner', async () => {
  await w.go('Ferry shed', 900);
  await w.go('Hand this project over', 700);
  await says(/Where it stands[\s\S]*lime wash/, 'what is known', '.d-slip');
  await w.press('.d-slip button', /^Who is it going to\?/);
  await w.press('[role^=menuitem]', /^Oona Birdsall$/);
  await w.ev(`document.querySelector('.d-slip textarea').focus()`);
  await w.type('Mara likes a call first.');
  await w.press('.d-slip-acts button', /^Make the page$|^Make/);
  const note = 'Projects/Ferry shed/Handing over Ferry shed to Oona Birdsall.md';
  await w.saved(note, /## What is touchy\n\nMara likes a call first\./, 'the page');
  await w.saved(SHED, /owner: "?(?:\[\[)?Oona Birdsall/, 'hers now');
  // The project's own page is folded behind it as the files change: it must still be there afterwards.
  await undo();
  await w.saved(SHED, /owner: "?(?:\[\[)?Sam Rivers/, 'and back');
  for (let i = 0; i < 60 && w.file(note) !== null; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(w.file(note), null, 'the page went with it');
  assert.ok(await w.title(), 'and the window is still there');
});

test('a finished project is played from its page, stopped and moved about in with keys, and saved as one page', async () => {
  await w.go('The landing', 900);
  await w.press(`${FRONT} button`, /^Watch it built$/);
  await w.until(`!!document.querySelector('.x-film[data-playing]')`, 'it plays');
  await w.key(' ');
  await w.until(`!document.querySelector('.x-film[data-playing]')`, 'stopped');
  const on = `document.querySelector('.x-film [data-on]')?.innerText`;
  const first = await w.ev(on);
  await w.key('ArrowRight');
  await w.until(`${on} !== ${JSON.stringify(first)}`, 'the next one');
  await w.key('End');
  await says(/steps[\s\S]*Tobias Penhallow/, 'how it ended', '.x-film [data-on]');
  await w.press('.x-film-acts button', /^Save as a web page$/);
  await w.until(`/aved/.test(document.body.innerText)`, 'said it is saved');
  const page = readFileSync(path.join(out, readdirSync(out).find((f) => f.endsWith('.html'))), 'utf8');
  assert.ok(page.includes('Oak for the posts') && !/https?:\/\/(?!www\.w3\.org)/.test(page), 'nothing in it reaches outside');
  assert.ok(!page.includes(w.h.vaultDir), 'nor says where the notes are kept');
  await shut();
  assert.deepEqual(await w.errors(), []);
});
