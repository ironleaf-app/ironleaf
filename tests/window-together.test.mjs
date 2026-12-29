// tools/wins.sh window-together — the parts used together, the way a week of work uses them: what one writes is what the
// next reads, a project is changed from another PC in the middle of it, and each Undo takes back only its own.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const at = new Date();
const day = (n) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12);
const iso = (n) => { const d = day(n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FRONT = '.d-sheet[data-front]';
const FETE = 'Projects/Hall fete/Hall fete.md';
let w;
let dir;
const put = (rel, words) => { const to = path.join(w ? w.h.vaultDir : dir, rel); mkdirSync(path.dirname(to), { recursive: true }); writeFileSync(to, words); };
const says = (re, what, sel = FRONT, ms = 12000) => w.until(`${re}.test(document.querySelector(${JSON.stringify(sel)})?.innerText ?? '')`, what, ms);
const undo = async () => { await wait(400); await w.press('.d-toast button', /^\s*Undo$/); };
/** Written by another PC, and the window told, as the watcher would. */
const elsewhere = async (rel, change) => { put(rel, change(w.file(rel))); await w.h.services.rescan(rel); await w.ev(`window.__nvVaultChanged([${JSON.stringify(rel)}])`); };
const paste = (sel, text) => w.ev(`(() => { const d = new DataTransfer(); d.setData('text/plain', ${JSON.stringify(text)}); document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })()`);
const menuOn = (words) => w.ev(`[...document.querySelectorAll('${FRONT} .d-row')].find((r) => r.checkVisibility() && ${words}.test(r.querySelector('b')?.innerText ?? '')).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 400 }))`);
/** What a person would find wrong with the page, and what the window complained of. */
const sound = async (where) => { assert.deepEqual((await w.lint()).filter((f) => !/cm-nv-block-(?:add|handle)/.test(f)), [], where); assert.deepEqual(await w.errors(), [], where); };

const LETTER = `Hi Sam,\n\nThe hall is ours for the whole weekend, and the lane is dry again. ${'We walked around the yard and it looks well. '.repeat(6)}\n\nCould you send me the plan of the stalls by ${day(3).toLocaleDateString('en-AU', { weekday: 'long' })}? The band wants $600 for the night.\n\nKind regards,\nMia Tran\n`;

before(async () => {
  w = await openWindow({
    clock: '09:30',
    prefs: { modules: { finance: { on: true } } },
    notes: (to) => {
      dir = to;
      for (const name of ['Mia Tran', 'Tom Bell']) put(`People/${name}.md`, `---\ntype: person\nemail: ${name.split(' ')[0].toLowerCase()}@fete.example\n---\n# ${name}\n`);
      put(FETE, `---\ntype: project\nstatus: active\nowner: Sam Rivers\nstarted: ${iso(-30)}\ndue: ${iso(30)}\npeople:\n  - "[[Mia Tran]]"\n  - "[[Tom Bell]]"\n---\n# Hall fete\n\nA fete in the hall and the yard behind it.\n\n## What's next\n\n- [ ] Book the marquee — Tom Bell 📅 ${iso(4)} 🆔 tent\n- [ ] Lay out the stalls 📅 ${iso(9)} ⛔ tent 🆔 lay\n- [ ] Put up the signs 📅 ${iso(12)} ⛔ lay\n- [ ] Paint a banner if there is time 📅 ${iso(14)}\n- [x] Ask for the hall 📅 ${iso(-9)} ✅ ${iso(-9)}\n\n## Decisions\n\n- **${iso(-12)}** — Hire the big marquee. *Why:* the small one costs $900\n`);
      put('Projects/Hall fete/Yard notes.md', '# Yard notes\n\nThe gate sticks.\n');
      put('Inbox.md', `# Inbox\n\n- [ ] Post the keys back 📅 ${iso(0)}\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
afterEach(() => w.ev(`document.querySelectorAll('dialog[open]').forEach((d) => d.dispatchEvent(new Event('cancel', { cancelable: true })))`));

test('a letter pasted into a project’s note becomes a step of it, and the step is there for all that reads the plan', async () => {
  await w.go('Yard notes', 600);
  await w.atEnd();
  await w.key('Enter');
  await paste(`${FRONT} .cm-content`, LETTER);
  await says(/holds an ask, a day and an amount|holds an ask and an amount/, 'what it holds');
  await w.press(`${FRONT} .n-bar button`, /^\s*Take it apart/);
  await w.until(`document.querySelector('dialog .gf-pieces li textarea')`, 'the slip');
  await w.press('dialog button', /^\s*Put it away/);
  await w.saved(FETE, /plan of the stalls/, 'the step');
  await w.go('Hall fete', 900);
  await says(/Send Mia the plan of the stalls/, 'on the project');
  await sound('the project');
});

test('changed on another PC in the middle of it, both changes stand', async () => {
  await elsewhere(FETE, (t) => t.replace('- [ ] Put up the signs', '- [ ] Put up the lights — Tom Bell 📅 ' + iso(11) + '\n- [ ] Put up the signs'));
  await says(/Put up the lights/, 'what the other PC wrote');
  await menuOn('/Put up the lights/');
  await w.press('[role^=menuitem]', /^(?:Tick it|Done|Mark it done)/, { ms: 3000 }).catch(async () => { await w.key('Escape'); await w.press(`${FRONT} .d-tick`, /Put up the lights/); });
  const now = await w.saved(FETE, /- \[x\] Put up the lights/, 'ticked');
  assert.match(now, /plan of the stalls/);
  assert.match(now, /- \[ \] Put up the signs/);
});

test('a thread pulled, tried in pencil and kept writes only the days it moved', async () => {
  await menuOn('/Book the marquee/');
  await w.press('[role^=menuitem]', /^Pull this thread$/);
  await says(/Book the marquee[\s\S]*Lay out the stalls[\s\S]*Put up the signs/, 'what hangs from it', '.d-slip');
  await w.press('.d-slip button', /slips a week/);
  await w.press('.d-slip button', /^Try it in pencil$/);
  await says(/in pencil over Hall fete/, 'the try');
  // The other PC writes again while the plan is in pencil.
  await elsewhere(FETE, (t) => t.replace('Paint a banner if there is time', 'Paint a blue banner if there is time'));
  const before = w.file(FETE);
  // Kept while the other PC's change is still arriving, it writes nothing, says so and leaves the pencil: then it is kept again.
  for (let n = 0; n < 4 && w.file(FETE) === before; n++) {
    await w.press(`${FRONT} button`, /^Keep this$/);
    await w.press('.d-slip-acts button', /^Keep/);
    let told = false;
    for (let i = 0; i < 90 && !told && w.file(FETE) === before; i++) {
      told = await w.ev(`/The plan changed just now[^]*look again, then keep it/.test(document.body.innerText)`);
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(told || w.file(FETE) !== before, 'it is written, or the page says why not');
    if (told && w.file(FETE) === before) await says(/in pencil over Hall fete/, 'the pencil is still there');
  }
  const now = await w.saved(FETE, (t) => t !== before && /Book the marquee[^\n]*2\d{3}-/.test(t) && !new RegExp(`Book the marquee[^\n]*${iso(4)}`).test(t), 'the new day');
  assert.match(now, /Paint a blue banner if there is time/, 'and what the other PC wrote stands');
  assert.match(now, /- \[x\] Put up the lights/);
  assert.match(now, /plan of the stalls/);
});

test('a hand-over knows the new day and what is done, and what a tick set free is what went well', async () => {
  await w.go('Hall fete', 900);
  await w.press(`${FRONT} .d-tick`, /plan of the stalls/);
  await w.saved(FETE, /- \[x\].*plan of the stalls/, 'done');
  await w.go('Hand this project over', 900);
  await says(/Where it stands[\s\S]*What is next[\s\S]*Book the marquee/, 'the hand-over', '.d-slip');
  const text = await w.ev(`document.querySelector('.d-slip').innerText`);
  const next = text.slice(text.indexOf('What is next')).split(/\n(?=Who |What was |Decided|What is decided)/)[0];
  assert.ok(!/Put up the lights|plan of the stalls/.test(next), `what is done is not next: ${next}`);
  await w.key('Escape');
  await w.until(`!document.querySelector('.d-slip')`, 'shut');
  await w.press(`${FRONT} .d-tick`, /Book the marquee/);
  await w.saved(FETE, /- \[x\] Book the marquee/, 'ticked');
  // The day it was ticked, as the app's own record of the day has it.
  w.h.services.past.finished = [{ iso: iso(0), path: FETE, project: FETE, words: 'Book the marquee' }];
  await w.go('Weekly review', 900);
  await says(/What went well[\s\S]*ook\w* the marquee[\s\S]*Lay out the stalls[\s\S]*can begin/, 'what it set free');
});

test('two things taken back one after the other each take only their own', async () => {
  await w.go('Hall fete', 700);
  const was = w.file(FETE);
  await w.press(`${FRONT} .d-tick`, /blue banner/);
  await w.saved(FETE, /- \[x\] Paint a blue banner/, 'ticked');
  await elsewhere(FETE, (t) => t.replace('A fete in the hall', 'A summer fete in the hall'));
  await undo();
  const now = await w.saved(FETE, /- \[ \] Paint a blue banner/, 'taken back');
  assert.equal(now, was.replace('A fete in the hall', 'A summer fete in the hall'), 'and nothing else changed');
});

test('every page the parts reach is sound afterwards, in light and dark', async () => {
  for (const dark of [false, true]) {
    await w.dark(dark);
    for (const page of ['Today', 'Ahead', 'Hall fete', 'Yard notes', 'Inbox', 'Tasks', 'Mia Tran']) { await w.go(page, 900); await sound(`${page}, ${dark ? 'dark' : 'light'}`); }
  }
  await w.dark(false);
});
