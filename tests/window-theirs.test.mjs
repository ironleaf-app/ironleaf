// node --test tests/window-theirs.test.mjs — a message to somebody who is away, in the real window: what is known of them
// stands over it, one press keeps it until they are back, and it opens again from its note; and what they like, kept.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

let w;
const at = (rel) => path.join(w.h.vaultDir, rel);
const file = (rel) => readFileSync(at(rel), 'utf8');
const all = (dir = '') => readdirSync(at(dir), { recursive: true }).map(String);
const said = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getDate()} ${d.toLocaleString('en-AU', { month: 'long' })}`; };
const iso = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const PART = `[...document.querySelectorAll('.d-sheet[data-front] .d-part')].find((p) => /^You said you would/.test(p.innerText))`;
const write = async () => {
  await w.go('Today', 1200);
  await w.until(`!!(${PART})`, 'what was promised');
  await w.ev(`(${PART}).querySelector('button[aria-label=More]').click()`);
  await wait(300);
  await w.ev(`[...document.querySelectorAll('[role=menuitem]')].find((x) => x.textContent.startsWith('Write to')).click()`);
  await w.until(`document.querySelector('.d-slip textarea')`, 'the message');
  await wait(500);
};
const toast = (re) => w.until(`[...document.querySelectorAll('body *')].some((e) => !e.children.length && ${re}.test(e.textContent))`, String(re));
const undo = async () => { await wait(500); await w.press('button', /^Undo$/); };

before(async () => {
  w = await openWindow({
    clock: '10:00',
    notes: (dir) => {
      const make = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      make('People/Mia Tran.md', '---\ntype: person\nemail: mia@example.com\n---\n# Mia Tran\n\n## How they like it\n\n- The total first\n');
      make('Notes/Talk.md', `# Talk\n\nMia is away until ${said(12)}\n\nMia hates long emails\n`);
      make('Letters/Slipway drawings.md', `---\ndate: ${iso(-4)}\n---\n# Slipway drawings\n\nHi Mia,\n\nThanks for coming out. I’ll send you the slipway drawings tomorrow.\n`);
      make('Notes/Price for Mia.md', '---\nto: "[[Mia Tran]]"\n---\n# Price for Mia\n\nHi Mia,\n\nThe kitchen comes to $4,850 with the floor in it, and we would start in the second week.\n');
    },
  });
  // Where a task with no project goes is the rules' own work (src/main/rules.ts): here it goes in the Inbox.
  const { services } = w.h;
  const { invoke } = services;
  services.invoke = async (name, args) => {
    if (name !== 'rules:add-task') return invoke(name, args);
    await invoke('note:write', ['Inbox.md', `${existsSync(at('Inbox.md')) ? file('Inbox.md').trimEnd() : '# Inbox\n'}\n${args[0]}\n`]);
    return 'Inbox.md';
  };
  await w.size(1440, 900);
}, { timeout: 200000 });
after(() => w?.close());

test('what is known of them is over the message, and it can wait until they are back', { timeout: 90000 }, async () => {
  await write();
  const known = await w.ev(`document.querySelector('.d-slip .x-their').innerText`);
  assert.match(known, new RegExp(`Mia is away until \\w+ ${said(12)}\\.`));
  assert.match(known, /The total first/);
  assert.match(known, /Mia hates long emails Talk/);
  await w.ev(`(() => { const t = document.querySelector('.d-slip textarea'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); })()`);
  await w.type(' See you soon.');
  await w.press('.x-their a', /^Remind me/);
  await toast('/You will be reminded/');
  const kept = all().find((p) => /Message to Mia Tran/.test(p));
  assert.ok(kept, 'a note of its own');
  assert.match(file(kept), /- \[ \] Send this to Mia ⏰ \d{4}-\d\d-\d\d \d\d:\d\d\n[\s\S]*See you soon\./);
  await undo();
  await w.until(`true`, '');
  for (let i = 0; i < 40 && existsSync(at(kept)); i++) await wait(100);
  assert.equal(existsSync(at(kept)), false, 'one Undo takes it back');
});

test('kept, it opens again from its note with its words, and is ticked off when it goes', { timeout: 90000 }, async () => {
  await write();
  await w.press('.x-their a', /^Remind me/);
  await toast('/You will be reminded/');
  const kept = all().find((p) => /Message to Mia Tran/.test(p));
  await w.go(path.basename(kept, '.md'), 900);
  await w.press(`${w.FRONT} .n-bar button`, /^Read it and send it$/);
  await w.until(`document.querySelector('.d-slip textarea')?.value.includes('Hi Mia')`, 'its words');
  await wait(500);
  assert.doesNotMatch(await w.ev(`document.querySelector('.d-slip textarea').value`), /⏰|message_to/);
  await w.ev(`void (navigator.clipboard.writeText = async () => {})`);
  await w.press('.d-slip button', /^Copy it$/);
  for (let i = 0; i < 60 && !/- \[x\] Send this to Mia/.test(file(kept)); i++) await wait(100);
  assert.match(file(kept), /- \[x\] Send this to Mia/);
  await w.until(`!document.querySelector('.d-sheet[data-front] .n-bar.x-said')`, 'nothing left to send');
});

test('what they like goes on their page from there, once, with Undo', { timeout: 90000 }, async () => {
  await write();
  await w.press('.x-their button', /^Keep it on their page$/);
  await toast('/Kept on Mia’s page/');
  assert.match(file('People/Mia Tran.md'), /## How they like it\n\n- The total first\n- Hates long emails\n/);
  await w.until(`![...document.querySelectorAll('.x-their button')].some((b) => b.innerText === 'Keep it on their page')`, 'it is kept now');
  await undo();
  for (let i = 0; i < 40 && /Hates long/.test(file('People/Mia Tran.md')); i++) await wait(100);
  assert.doesNotMatch(file('People/Mia Tran.md'), /Hates long/);
  await w.press('.d-slip button', /^Close$/);
});

test('a page about to go to them says the same, and a task to send it later is one line', { timeout: 90000 }, async () => {
  await w.go('Price for Mia', 900);
  await w.go('Before it goes', 400);
  await w.until(`document.querySelector('.x-bf-slip .x-their')?.innerText.includes('Mia is away until')`, 'what is known');
  await wait(500);
  // Its words run over two lines, so it is pressed as the keys would.
  await w.ev(`[...document.querySelectorAll('.x-bf-slip .x-their a')].find((a) => /^Remind me/.test(a.innerText)).click()`);
  await toast('/You will be reminded to send it to Mia/');
  const day = all().filter((p) => p.endsWith('.md')).find((p) => /Send \[\[/.test(file(p)));
  assert.match(file(day), /- \[ \] Send \[\[Price for Mia\|?[^\]]*\]\] to Mia Tran ⏰ /);
  await undo();
  for (let i = 0; i < 40 && existsSync(at(day)) && /Send \[\[/.test(file(day)); i++) await wait(100);
  assert.doesNotMatch(existsSync(at(day)) ? file(day) : '', /Send \[\[/);
});

test('a message can be looked at before it goes, there and then', { timeout: 60000 }, async () => {
  await w.key('Escape');
  await write();
  await w.press('.d-slip button', /^Before it goes$/);
  await w.until(`document.querySelector('.d-slip .x-bf-under')?.innerText.length > 10`, 'what is worth a look');
  assert.ok(await w.ev(`!!document.querySelector('.d-slip textarea')`), 'with the message still in view');
  await w.press('.d-slip button', /^Close$/);
});
