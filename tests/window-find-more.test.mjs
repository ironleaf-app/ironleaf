// node --test tests/window-find-more.test.mjs — finding and catching in the real window: each one's press and its Undo, and a
// note that changes underneath.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { formPdf, HIRE } from './form-pdf.mjs';
import { openWindow, wait } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const say = (n) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + n).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
const FRONT = '.d-sheet[data-front]';
let w;
const put = (rel, words) => { const to = path.join(w ? w.h.vaultDir : dir, rel); mkdirSync(path.dirname(to), { recursive: true }); writeFileSync(to, words); };
let dir;
const has = (re, sel = FRONT) => `${re}.test(document.querySelector('${sel}')?.innerText ?? '')`;
const undo = async () => { await wait(400); await w.press('.d-toast button', /^\s*Undo$/); };
/** Changed on the disk by something else, and the window told. */
const change = async (rel, words) => { put(rel, words); await w.h.services.rescan(rel); await w.ev(`window.__nvVaultChanged([${JSON.stringify(rel)}])`); };
/** A paste, as the window gets one. */
const paste = (sel, text) => w.ev(`(() => { const d = new DataTransfer(); d.setData('text/plain', ${JSON.stringify(text)}); (${sel ? `document.querySelector(${JSON.stringify(sel)})` : 'document.body'}).dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })()`);

const ASKED = `Hi Sam,\n\nThe marquee people are holding ours, and the lane is dry again. ${'We walked around the yard and it looks well. '.repeat(6)}\n\nCould you send me the plan of the stalls by tomorrow? The band wants $600 for the night.\n\nThanks,\nMia`;

const WALK = `# Walk to the ramp

Okay, um, first thing is the marquee. The marquee people want to know whether we're having the big one. I need to ring Neil Carter about the marquee by Friday. The big one is forty dollars more but it covers the the urns as well. Um, next thing, the band. The band can only play until four. I haven't decided whether we have them at two or at three. We need we need to give them somewhere to park the van. What else. Oh, the road. The council said the road closes at eight, so everybody has to be set up by half past seven. I should email the council about the signs. And, uh, the marquee has to go up the night before, you know, I forgot that. I think that's it.
`;
before(async () => {
  w = await openWindow({
    clock: '09:30',
    prefs: { modules: { finance: { on: true } } },
    // What the pictures below say, as they would be read on this PC.
    pictures: {
      'Inbox/docket.png': ['TAX INVOICE', 'CORELLA HARDWARE', `${say(-1).replace(/ (\w{3})\w* /, ' $1 ')} 10:14`, 'Hinge 18.40', 'Marine ply 58.15', 'SUBTOTAL 76.55', 'TOTAL $84.20', 'EFTPOS 84.20'],
      'Attachments/plate.png': ['TIDEWAY PUMPS', 'MODEL: TP-220', 'SERIAL NO. 44871-B', 'Voltage 240V'],
    },
    notes: (to) => {
      dir = to;
      put('People/Mia Tran.md', '---\ntype: person\n---\n# Mia Tran\n');
      put('Projects/Hall fete/Hall fete.md', '---\ntype: project\nstatus: active\n---\n# Hall fete\n\n## Next steps\n\n- [ ] Book the band\n');
      put('Projects/Hall fete/Yard notes.md', '# Yard notes\n\nThe gate sticks.\n');
      put('Inbox/The stalls.md', `---\ntype: email\nsubject: The stalls\nemail_from: Mia Tran <mia@tran.example>\nemail_date: ${new Date(at.getTime() - 864e5).toUTCString()}\n---\n# The stalls\n\nFrom Mia Tran\n\nHi there,\n\nPlease ring the council about the road.\n\nThanks\nMia\n`);
      put('Notes/Pump.md', `# Pump\n\n- ${say(-70)}: the pump failed, borrowed one\n- ${say(-20)}: the pump failed again in the rain\n- ${say(-20)}: rang the shop, no help\n- ${say(-19)}: cleared the filter and swapped the fuse\n- ${say(-18)}: the pump is running again, it was the fuse\n`);
      ['The Corella Lane stalls want a plan', 'Walked to Corella Lane with Mia', 'Corella Lane is closed on Sundays', 'Asked the council for Corella Lane signs', 'Rang about the Corella Lane lights', 'Swept Corella Lane'].forEach((l, i) => put(`Daily/${iso(-6 * i - 40)}.md`, `# ${iso(-6 * i - 40)}\n\n${l}\n`));
      put('Notes/Benches.md', '# Benches\n\n- The rattling fan (EX-07) kept us awake\n');
      put('Notes/Safety.md', '# Safety\n\nEach crew signs the SWMS (safe work method statement) before they begin.\n');
      const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      put('Inbox/docket.png', dot);
      put('Attachments/plate.png', dot);
      put('Notes/Yard pump.md', '# Yard pump\n\nThe TP-220 by the back gate.\n');
      put('Notes/Walk to the ramp.md', WALK);
      put('Papers/Hire form.pdf', formPdf(HIRE));
      put('Papers/Old form.pdf', formPdf({ words: [['Hall key form', 50, 780, 18], ['Full name: ____________________', 50, 740], ['Policy number: ____________________', 50, 700]] }));
      put('Notes/Insurance.md', '# Insurance\n\nPublic liability policy number: HX-2231\nPolicy number: HX-2231\n');
      put('Notes/Loading.md', '# Loading\n\nAsk Tom where the SWMS is kept, and bring the ladder.\n\n## Later\n\nNothing yet.\n');
      put('Notes/Kitchen.md', '# Kitchen\n\n- Kitchen extractor (EX-07) was cleaned\n- Ordered a filter for the kitchen extractor\n');
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
// A slip left open by a test that failed is no reason for the next to.
afterEach(() => w.ev(`document.querySelectorAll('dialog[open]').forEach((d) => d.dispatchEvent(new Event('cancel', { cancelable: true })))`));

test('something large pasted into a note says what it holds, and a press puts each where it goes, with one Undo', async () => {
  await w.go('Yard notes', 600);
  await w.atEnd();
  await w.key('Enter');
  await paste(`${FRONT} .cm-content`, ASKED);
  await w.until(has(/holds an ask and an amount/), 'what it holds');
  await w.press(`${FRONT} .n-bar button`, /^\s*Take it apart/);
  await w.until(`document.querySelector('dialog .gf-pieces li textarea')?.value === 'Send Mia the plan of the stalls'`, 'the slip');
  await w.press('dialog button', /^\s*Put it away/);
  const wrote = await w.saved('Projects/Hall fete/Hall fete.md', /the plan of the stalls/, 'the step');
  assert.match(wrote, /“Could you send me the plan of the stalls by tomorrow\?” in \[\[Yard notes\]\]/);
  // The project's note is changed by somebody else meanwhile: Undo takes out only what was put in.
  await change('Projects/Hall fete/Hall fete.md', wrote.replace('Book the band', 'Book the brass band'));
  await undo();
  const now = await w.saved('Projects/Hall fete/Hall fete.md', (t) => !/plan of the stalls/.test(t), 'taken back');
  assert.match(now, /Book the brass band/);
});

test('what is copied in a note and pasted again is nobody’s news, and a short paste says nothing', async () => {
  await paste(`${FRONT} .cm-content`, 'Could you send me the plan by Friday?');
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await w.ev(`!!document.querySelector('${FRONT} .n-bar.x-below')`), false);
});

test('pasted on the Inbox, it can be kept whole or taken apart, and Undo leaves nothing', async () => {
  await w.go('Inbox', 700);
  await paste('', ASKED);
  await w.until(has(/This holds an ask and an amount/), 'what it holds');
  await w.press('.gf-here button', /^\s*Keep it as a note/);
  await w.until(`!!document.querySelector('.gf-here') === false`, 'the strip goes');
  await w.until(has(/Hi Sam/), 'it is in the Inbox');
  await undo();
  await w.until(`!${has(/Hi Sam/)}`, 'it is out of the Inbox');
});

test('an email says what it asks of you, one press makes it a task, and it is not asked again', async () => {
  await w.go('The stalls', 700);
  await w.until(has(/Mia asks one thing of you/), 'the ask', 12000);
  await w.press(`${FRONT} .n-bar button`, /^\s*Make it a task/);
  const inbox = await w.saved('Inbox.md', /Ring the council about the road/, 'the task');
  assert.match(inbox, /- \[ \] Ring the council about the road\n {2}“Please ring the council about the road\.” in \[\[The stalls\]\]/);
  await w.until(`!${has(/asks one thing of you/)}`, 'not asked twice', 12000);
  await undo();
  await w.saved('Inbox.md', (t) => !/Ring the council/.test(t), 'taken out').catch(() => assert.equal(w.file('Inbox.md'), null));
  await w.until(has(/Mia asks one thing of you/), 'asked again', 12000);
});

/** Looked for on the Find page. */
const find = async (words) => { await wait(400); await w.ev('document.activeElement?.blur()'); await w.go('Find', 500); await w.press(`${FRONT} textarea`); await w.key('Control+a'); await w.send('Input.insertText', { text: words }); };

test('asked what was done the last time, Find lays out the lines in order, and one opens where it stands', async () => {
  await find('what did we do last time the pump failed');
  await w.until(has(/Last time[\s\S]*right again[\s\S]*Before that/), 'the last time');
  const rows = await w.front('.d-part:first-of-type .d-row b');
  assert.deepEqual(rows.slice(0, 4), ['The pump failed again in the rain', 'Rang the shop, no help', 'Cleared the filter and swapped the fuse', 'The pump is running again, it was the fuse']);
  // Changed underneath: it is read again.
  await change('Notes/Pump.md', w.file('Notes/Pump.md').replace('rang the shop, no help', 'rang the hire shop, no help'));
  await w.until(has(/Rang the hire shop/), 'read again');
  await w.press(`${FRONT} .d-row-main`, /swapped the fuse/);
  await w.until(`document.querySelector('${FRONT}')?.getAttribute('aria-label')?.includes('Pump') || /Pump/.test(document.querySelector('${FRONT} .n-title')?.value ?? document.querySelector('${FRONT}')?.innerText ?? '')`, 'the note');
});

test('one thing under two names is asked once, and kept apart or together with Undo', async () => {
  await find('rattling fan');
  await w.until(has(/Also as “Kitchen extractor”[\s\S]*both have EX-07 on them/i), 'the other name');
  await w.press(`${FRONT} button`, /^\s*Not the same$/);
  await w.until(`!${has(/Also as/)}`, 'kept apart');
  await undo();
  await w.until(has(/Also as/), 'asked again');
  await w.press(`${FRONT} button`, /^\s*These are the same$/);
  await w.until(`!${has(/These are the same/)} && ${has(/Also as/)}`, 'not asked any more');
});

test('a subject with no page is listed from the map, its page made of their own lines but those left out, and Undo takes it away', async () => {
  await w.go('Map', 1500);
  await w.press(`${FRONT} button`, /^\s*More/);
  await w.press('[role=menuitem], .d-menu button', /Subjects with no page/);
  await w.until(has(/Corella Lane[\s\S]*What it is[\s\S]*closed on Sundays/, 'dialog'), 'the draft');
  await w.press('dialog .d-tick', /Swept Corella Lane/);
  await w.press('dialog button', /^\s*Make the page/);
  await w.until(`[...document.querySelectorAll('.d-toast')].some((t) => /Corella Lane has a page now/.test(t.innerText))`, 'made');
  const at = () => w.files().find((f) => !f.startsWith('.') && /(^|\/)Corella Lane\.md$/.test(f));
  assert.match(w.file(at()), /Corella Lane is closed on Sundays \(\[\[/);
  assert.doesNotMatch(w.file(at()), /Swept/);
  await undo();
  for (let i = 0; at() && i < 60; i++) await wait(100);
  assert.equal(at(), undefined);
});

test('a short form says what the notes say it stands for when the pointer rests on it, and marks nothing otherwise', async () => {
  await w.go('Loading', 1200);
  const word = (of) => w.ev(`(() => { for (const l of document.querySelectorAll('${FRONT} .cm-line')) { const t = document.createTreeWalker(l, 4); while (t.nextNode()) { const i = t.currentNode.data.indexOf(${JSON.stringify(of)}); if (i < 0) continue; const r = document.createRange(); r.setStart(t.currentNode, i); r.setEnd(t.currentNode, i + ${of.length}); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; } } })()`);
  const rest = async (at) => { for (const x of [at.x - 9, at.x]) await w.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: at.y }); await wait(900); };
  const card = `document.querySelector('.rd-look')?.innerText ?? ''`;
  await rest(await word('ladder'));
  assert.equal(await w.ev(card), '', 'an ordinary word says nothing');
  await rest(await word('SWMS'));
  await w.until(`/SWMS[\\s\\S]*Safe work method statement[\\s\\S]*Written in Safety/.test(${card})`, 'what it stands for');
  await rest(await word('Nothing yet'));
  await w.until(`!document.querySelector('.rd-look') && !CSS.highlights.has('gf-short')`, 'gone, and its dots with it');
  // Said another way since: it is what the notes say now.
  await change('Notes/Safety.md', '# Safety\n\nEach crew signs the SWMS (site work and method sheet) first.\n');
  await wait(600);
  await rest(await word('SWMS'));
  await w.until(`/Site work and method sheet/.test(${card})`, 'as it stands now');
  await rest(await word('Nothing yet'));
});

const box = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
/** Types over what a box says, as React hears it. */
const say_ = (sel, words) => w.ev(`(() => { const el = ${box(sel)}; Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(words)}); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);

test('a photo of a receipt in the Inbox is shown as a payment first, put right, and one Undo takes it out of Money', async () => {
  await w.go('Inbox', 900);
  await w.press('.pp-caught .d-row-main', /docket/);
  await w.press('.pp-caught[data-open] .pp-acts button', /What it says/);
  await w.until(`${box('dialog.gf-photo input.d-box')}?.value === 'Corella Hardware'`, 'who was paid');
  assert.deepEqual(await w.ev(`[...document.querySelectorAll('dialog.gf-photo input.d-box')].map((e) => e.value)`), ['Corella Hardware', '84.20', iso(-1)]);
  await say_('dialog.gf-photo input[inputmode=decimal]', '94.20');
  await w.press('dialog.gf-photo button', /^\s*Put it in Money/);
  const month = () => w.files().find((f) => new RegExp(`${iso(-1).slice(0, 7)}[^/]*\\.md$`).test(f) && /Corella Hardware/.test(w.file(f) ?? ''));
  for (let i = 0; !month() && i < 60; i++) await wait(100);
  assert.match(w.file(month()), /Corella Hardware.*94\.20?/);
  assert.equal(w.file('Inbox/docket.png'), null, 'its picture is kept with the month');
  const at = month();
  await undo();
  await w.saved(at, (t) => !/Corella Hardware/.test(t), 'out of Money');
  for (let i = 0; !w.file('Inbox/docket.png') && i < 60; i++) await wait(100);
  assert.notEqual(w.file('Inbox/docket.png'), null);
});

test('what a label says goes on the page of the thing it is on, under its picture, and Undo takes it off', async () => {
  await wait(700);
  await w.go('plate', 900);
  await w.until(has(/A label: model TP-220, serial number 44871-B and voltage 240V/), 'what it is');
  await w.press(`${FRONT} .n-bar button`, /Write it down/);
  await w.until(has(/Goes on\s*Yard pump/, 'dialog.gf-photo'), 'the page that names the model');
  await w.press('dialog.gf-photo button', /Leave out Voltage/);
  await w.press('dialog.gf-photo button', /^\s*Write it down/);
  const now = await w.saved('Notes/Yard pump.md', /Serial number: 44871-B/, 'written');
  assert.match(now, /back gate\.\n\n!\[\[Attachments\/plate\.png\]\]\n\n- Model: TP-220\n- Serial number: 44871-B\n$/);
  // The page goes on being written meanwhile: Undo takes only what was put in.
  await change('Notes/Yard pump.md', `${now}\nServiced in spring.\n`);
  await undo();
  const back = await w.saved('Notes/Yard pump.md', (t) => !/44871/.test(t), 'taken off');
  assert.match(back, /back gate[\s\S]*Serviced in spring/);
});

test('a form is filled from the notes in a copy beside it, the form itself untouched, and Undo takes the copy away', async () => {
  const was = w.file('Papers/Hire form.pdf');
  await w.go('Hire form', 1500);
  await w.until(has(/This is a form with \d+ empty boxes\. Your notes answer/), 'the strip', 15000);
  await w.press(`${FRONT} .n-bar button`, /Fill it in/);
  await w.until(`[...document.querySelectorAll('dialog.gf-form textarea')].some((t) => t.value === 'HX-2231')`, 'the policy number');
  assert.match(await w.ev(`document.querySelector('dialog.gf-form').innerText`), /From Insurance[\s\S]*Left for you: the signature, a box to tick and anything of a card, a bank or a password/);
  await say_('dialog.gf-form textarea[aria-label="Name of event"]', 'Hall fete');
  await w.press('dialog.gf-form button', /^\s*Make a copy with/);
  for (let i = 0; !w.file('Papers/Hire form filled.pdf') && i < 80; i++) await wait(100);
  const made = w.file('Papers/Hire form filled.pdf');
  assert.match(made, /Hall fete/);
  assert.match(made, /HX-2231/);
  assert.equal(w.file('Papers/Hire form.pdf'), was);
  await undo();
  for (let i = 0; w.file('Papers/Hire form filled.pdf') && i < 60; i++) await wait(100);
  assert.equal(w.file('Papers/Hire form filled.pdf'), null);
});

test('a form with no boxes says so, and gives its answers to copy', async () => {
  await w.go('Old form', 1200);
  await w.press(`${FRONT} button`, /^\s*More/);
  await w.press('.d-menu button', /Fill it in from your notes/);
  await w.until(has(/This PDF has no boxes of its own[\s\S]*Policy number/, 'dialog.gf-form'), 'the list');
  assert.equal(await w.ev(`[...document.querySelectorAll('dialog.gf-form textarea')].map((t) => t.value).join('|')`), 'Sam Rivers|HX-2231');
  await w.press('dialog.gf-form button', /^\s*Close/);
});

test('a note somebody talked into is put in order on a page of its own, what they said is untouched, and Undo takes the page away', async () => {
  await w.go('Walk to the ramp', 900);
  await w.until(has(/words said here, about the marquee, the band and the road, with three things to do and one question left open/), 'what is in it');
  await w.press(`${FRONT} .n-bar button`, /Put it in order/);
  await w.until(has(/The marquee[\s\S]*Ring Neil Carter about the marquee[\s\S]*What you left open[\s\S]*Left out/, 'dialog.gf-apart'), 'laid out');
  await w.press('dialog.gf-apart [role=checkbox], dialog.gf-apart input[type=checkbox], dialog.gf-apart button', /On the page: “I should email the council/);
  await w.press('dialog.gf-apart button', /^\s*Make the page/);
  const page = await w.saved('Notes/Walk to the ramp, in order.md', /## What I left open\n\n- I haven't decided/, 'the page');
  assert.match(page, /## The marquee\n\n[\s\S]*- \[ \] Ring Neil Carter about the marquee 📅 \d{4}-/);
  assert.doesNotMatch(page, /Email the council/);
  assert.equal(w.file('Notes/Walk to the ramp.md'), WALK);
  await undo();
  for (let i = 0; w.file('Notes/Walk to the ramp, in order.md') && i < 60; i++) await wait(100);
  assert.equal(w.file('Notes/Walk to the ramp, in order.md'), null);
  // Not laid out any more, so it is offered again; told to leave it, it says no more.
  await w.go('Walk to the ramp', 900);
  await w.press(`${FRONT} .n-bar button`, /Leave it as it is/);
  await w.until(`!${has(/words said here/)}`, 'left alone');
});

test('nothing went wrong while all that was done', async () => assert.deepEqual(await w.errors(), []));
