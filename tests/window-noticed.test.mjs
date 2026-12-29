// node --test tests/window-noticed.test.mjs — what is noticed about projects and people, in the real window: each one's press
// and its Undo, and a note that changes underneath.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const day = (n) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12);
const iso = (n) => { const d = day(n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FRONT = '.d-sheet[data-front]';
const YARD = 'Projects/Lane yard/Lane yard.md';
const yard = (gas = -2) => `---\ntype: project\nstatus: active\nstarted: ${iso(-40)}\n---\n# Lane yard\n\nA yard behind the shop, with beds along the fence.\n\n## What's next\n\n${[[9, 40], [11, 50], [10, 60], [12, 70]].map(([d, a], i) => `- [x] ${['Price the oak', 'Send the drawings', 'Measure the beds', 'Cut the corner'][i]} — Tom Bell ➕ ${iso(-a)} ✅ ${iso(-a + d)}`).join('\n')}\n- [ ] Build the long bench in oak — Tom Bell 📅 ${iso(11)}\n- [ ] Order the splashback glass 📅 ${iso(5)}\n- [ ] Ring the gas fitter about the old pipe 📅 ${iso(gas)}\n- [ ] The finance team signs off the bench 📅 ${iso(6)}\n- [ ] Buy marine plywood — Tom Bell\n- [x] Clear the yard — Mia Tran 🆔 clear ✅ ${iso(-1)}\n- [ ] Lay the gravel ⛔ clear\n- [ ] Print the summer menu\n`;
let w;
const text = () => w.ev(`document.querySelector('${FRONT}').innerText`);
const says = (re, what) => w.until(`${re}.test(document.querySelector('${FRONT}').innerText)`, what);
const gone = (re, what) => w.until(`!${re}.test(document.querySelector('${FRONT}').innerText)`, what);
const row = (re) => `[...document.querySelectorAll('${FRONT} .d-rows[aria-label=Noticed] .d-row')].find((r) => ${re}.test(r.innerText))`;
/** Every line of Noticed on show, then the press that belongs to the one that says this. */
const act = async (re, label) => {
  if (await w.ev(`!!document.querySelector('${FRONT} .d-part [aria-expanded=false]') && !(${row(re)})`)) await w.press(`${FRONT} .d-part button[aria-expanded=false]`, /^All \d+$/);
  await w.until(`!!(${row(re)})`, `the line ${re}`);
  await w.ev(`document.querySelectorAll('[data-try]').forEach((x) => x.removeAttribute('data-try')), void (${row(re)}).setAttribute('data-try', '')`);
  await w.press('[data-try] button', label);
};
const slip = (re, what) => w.until(`${re}.test([...document.querySelectorAll('.d-slip textarea, .d-slip input')].map((x) => x.value).join('\\n') + '\\n' + (document.querySelector('.d-slip')?.innerText ?? ''))`, what);
const shut = async () => { await w.key('Escape'); await w.until(`!document.querySelector('.d-slip')`, 'the slip shut'); };
const undo = () => w.press('button', /^\s*Undo$/);

before(async () => {
  const meet = (title, n, body, who, props = '') => [`Meetings/${iso(n)} ${title}.md`, `---\ntype: meeting\ndate: ${iso(n)}\nattendees: [${who.join(', ')}]\n${props}---\n# ${title}\n\n${body}\n`];
  const project = (name, steps, props = 'status: active\n', more = '') => [`Projects/${name}/${name}.md`, `---\ntype: project\n${props}---\n# ${name}\n\n## What's next\n\n${steps.join('\n')}\n${more}`];
  const crew = ['Sam Rivers', 'Tom Bell', 'Mia Tran'];
  w = await openWindow({
    clock: '09:30',
    copies: { [YARD]: [-34, -26, -17, -10, -3].map((n, i, all) => ({ at: day(n).getTime(), by: 'you', text: yard(all[i + 1] ?? -2).replace('Print the summer menu', `Print the summer menu`) })) },
    notes: (dir) => {
      const put = ([rel, words]) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), words); };
      put([YARD, yard()]);
      for (const [name, props] of [['Tom Bell', 'email: tom@example.com\n'], ['Mia Tran', ''], ['Ines Carrow', 'team: Finance\n'], ['Hana Oyelaran', ''], ['Wren Abara', '']]) put([`People/${name}.md`, `---\ntype: person\n${props}---\n# ${name}\n`]);
      put(project('Harbour tea room', [`- [x] Open the doors ✅ ${iso(-190)}`], 'status: done\n', '\n## What we learned\n\n- Next time measure the splashback glass before the stove goes in\n'));
      put(project('Jetty steps', [`- [ ] Order the marine plywood sheets — Wren Abara 📅 ${iso(4)}`, '- [ ] Oil the rail']));
      put(project('Sauna', ['- [ ] Sweep up — Wren Abara']));
      put(project('Bath house', [`- [x] Choose the grout for the heated floor — Mia Tran ✅ ${iso(-80)}`], 'status: done\n'));
      put(meet('Sauna plans', -10, '## Questions\n\n- ? Which grout holds on a heated floor? — for Wren Abara', ['Sam Rivers', 'Wren Abara'], 'project: "[[Sauna]]"\n'));
      ['## Questions\n\n- ? Who has the keys?', '## Questions\n\n- ? Who fixes the lane door?', '## Agenda\n\n- The lane door', '## Actions\n\n- [ ] Get a price for the lane door'].forEach((b, i) => put(meet('Crew catch-up', -26 + i * 7, b, crew)));
      [-90, -76, -62, -48].forEach((n, i) => put(meet(`Lamp samples ${'abcd'[i]}`, n, i === 3 ? '## Actions\n\n- [ ] Send the lamp prices — Hana Oyelaran' : 'Good talk.', ['Sam Rivers', 'Hana Oyelaran'])));
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());

test('the last day to ask stands on the step and on its page, with a letter that is asked for once', async () => {
  await w.go('Lane yard', 600);
  await says(/Ask (?:by|today|now)/, 'the day on its step');
  await act(/^Ask Tom (?:by|today|now)/, /^Write to Tom$/);
  await slip(/Could you build the long bench in oak for Lane yard\?[\s\S]*tom@example\.com/, 'the letter');
  await shut();
  assert.ok(await w.ev(`!!(${row(/^Ask Tom/)})`), 'closed without a word sent, it is still to do');
});

test('a lesson comes back on the step it bears on, and goes in as a step, with Undo', async () => {
  await w.go('Lane yard', 600);
  await act(/You learned this on Harbour tea room/, /^Add it as a step$/);
  await w.saved(YARD, /- \[ \] Measure the splashback glass before the stove goes in/, 'the step');
  await undo();
  await w.saved(YARD, (t) => !/Measure the splashback/.test(t), 'the step taken out');
});

test('what keeps being put off is made smaller, or let go, and Undo has it back and asks again', async () => {
  const line = /“Ring the gas fitter about the old pipe” has been put off four times/;
  await w.go('Lane yard', 600);
  await act(line, /^Settle it$/);
  await w.until(`document.activeElement?.closest('.d-slip input') != null`, 'ready to write in');
  await w.type('Find his number'); await w.key('Tab'); await w.type('Ring him');
  await w.press('.d-slip button', /^Make it two$/);
  await w.saved(YARD, new RegExp(`- \\[ \\] Find his number.*${iso(0)}\\n- \\[ \\] Ring him\\n`), 'two smaller ones');
  await w.until(`!(${row(line)})`, 'and it isn’t asked again');
  await undo();
  await w.saved(YARD, /- \[ \] Ring the gas fitter about the old pipe 📅/, 'the one line back');
  await act(line, /^Settle it$/);
  await w.press('.d-slip button', /^Let it go$/);
  await w.press('.d-slip .d-slip-acts button', /^Let it go$/);
  await w.saved(YARD, /- \[-\] Ring the gas fitter/, 'let go');
  await undo();
  await w.saved(YARD, /- \[ \] Ring the gas fitter/, 'and back');
});

test('nobody from a team is in it: a letter, or a step to ask them from the menu', async () => {
  await w.go('Lane yard', 600);
  await act(/It counts on the finance team, and nobody from there is in it yet/, /^Write to Ines$/);
  await slip(/Hi Ines,[\s\S]*one part of it needs the finance team/, 'the letter');
  await shut();
  await w.press('[data-try] button', /More/);
  await w.press('.d-menu button', /^Add “Ask Ines”$/);
  await w.saved(YARD, /- \[ \] Ask Ines Carrow about/, 'the step');
  await gone(/counts on the finance team/, 'and it is seen to');
  await undo();
  await w.saved(YARD, (t) => !/Ask Ines/.test(t), 'taken out');
});

test('it says when it is done, written where it stands, and an AI points at what is for something else', async () => {
  await w.go('Lane yard', 600);
  await w.press(`${FRONT} button`, /^Say when it is done$/);
  await w.type('Done when: The gravel is down and the bench is in.');
  await w.key('Enter');
  await w.saved(YARD, /^done_when: the gravel is down and the bench is in$/m, 'the sentence');
  await says(/Done when the gravel is down and the bench is in\./, 'on its page');
  await undo();
  await w.saved(YARD, (t) => !/done_when/.test(t), 'taken off');
  await w.press(`${FRONT} button`, /^Say when it is done$/);
  await w.type('the gravel is down');
  await w.key('Enter');
  await w.saved(YARD, /^done_when: the gravel is down$/m, 'the sentence again');
  w.h.services.ai.says = (o) => { const n = /\[(\d+)\] Print the summer menu/.exec(o.words)[1]; return `The gravel has to go down.\nANSWER\n[${n}]: This is for the shop's menu, not the yard\n[99]: Not there`; };
  await w.press(`${FRONT} button`, /^Which steps don’t serve it\?$/);
  await slip(/Print the summer menu\s+This is for the shop’s menu, not the yard\./, 'the one it points at');
  await w.press('.d-slip button', /^It belongs$/);
  await slip(/Nothing stands out/, 'pressed away');
  await undo();
  await slip(/Print the summer menu/, 'and back');
  await w.press('.d-slip button', /^Let it go$/);
  await w.saved(YARD, /- \[-\] Print the summer menu/, 'let go');
  await shut();
  await undo();
  await w.saved(YARD, /- \[ \] Print the summer menu/, 'and back');
});

test('what a press answers is gone when the note changes underneath, and nothing else moves', async () => {
  await w.go('Lane yard', 600);
  await says(/You learned this on Harbour tea room/, 'the lesson');
  writeFileSync(path.join(w.h.vaultDir, YARD), w.file(YARD).replace('- [ ] Order the splashback glass', '- [x] Order the splashback glass'));
  await w.h.services.rescan(YARD);
  await gone(/You learned this on Harbour tea room/, 'the step is done, and the lesson with it');
  assert.match(await text(), /Ask Tom/);
});

test('three meetings running, said on the last of them, and given a day', async () => {
  await w.go('Crew catch-up', 600);
  await says(/“The lane door” has come up in three meetings running/, 'the strip');
  await w.press(`${FRONT} .n-bar button`, /^Give it a day$/);
  await gone(/three meetings running/, 'it has a day now');
  await undo();
  await says(/three meetings running/, 'and Undo has it back');
});

test('two people on one job stand side by side, with a letter to both', async () => {
  await w.go('Jetty steps', 600);
  await act(/may both be doing one job/, /^See both$/);
  await slip(/Jetty steps[\s\S]*Order the marine plywood sheets[\s\S]*Wren Abara[\s\S]*Lane yard[\s\S]*Buy marine plywood[\s\S]*Tom Bell/, 'the two');
  await w.press('.d-slip button', /^Tell them both$/);
  await slip(/Hi Wren and Tom,[\s\S]*tom@example\.com[\s\S]*no address for Wren Abara\./, 'the letter');
  await shut();
});

test('Today says who has gone quiet once, with what was last said, and whom to thank', async () => {
  await w.go('Today', 1500);
  await act(/Nothing from Hana Oyelaran for 7 weeks/, /^Write to Hana$/);
  await slip(/you were going to send the lamp prices\. How did that go\?/, 'the letter picks up from it');
  await shut();
  assert.doesNotMatch(await text(), /has gone quiet/);
  await act(/Mia Tran finished “Clear the yard” yesterday/, /^Thank Mia$/);
  await slip(/Thank you for getting “Clear the yard” done\. It means “Lay the gravel” can go ahead now\./, 'the thanks');
  await w.ev(`navigator.clipboard.writeText = async () => {}`);
  await w.press('.d-slip button', /^Copy it$/);
  await w.until(`!(${row(/Mia Tran finished/)})`, 'thanked, so it goes');
});
