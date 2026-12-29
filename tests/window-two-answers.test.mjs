// node --test tests/window-two-answers.test.mjs — one fact said two ways, in the real window: both stand on Today and above
// either note; saying which is right puts the other right in its file, one Undo takes it back, and a day's record is left.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FRONT = '.d-sheet[data-front]';
let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Projects/Slate party/Meetings'), { recursive: true });
      const put = (f, t) => writeFileSync(path.join(dir, 'Projects/Slate party', f), t);
      put('Slate party.md', '---\ntype: project\nstatus: active\n---\n# Slate party\n\nA party for the new roof.\n');
      put('Seating.md', '# Seating\n\nWe are having 60 guests in the long room.\n\nRound tables along the wall.\n');
      put('Hire.md', '# Hire\n\n- Deposit: $500\n- Collect the urns on the day\n');
      put('Quotes.md', '# Quotes\n\nThe deposit is $650.\n');
      put('Meetings/Food call.md', `---\ntype: meeting\ndate: ${iso(-1)}\nattendees: [Ola Finch]\n---\n# Food call\n\nOla rang. 65 guests now.\n`);
      const then = new Date(at.getTime() - 4 * 864e5);
      for (const f of ['Seating.md', 'Hire.md']) utimesSync(path.join(dir, 'Projects/Slate party', f), then, then);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
const PART = `[...document.querySelectorAll('${FRONT} .d-part')].find((p) => /^Said two ways/.test(p.innerText))`;
const BAR = `document.querySelector('${FRONT} .x-said')`;
const words = (of) => w.ev(`(${of})?.innerText ?? ''`);
const press = (label, root) => w.ev(`(() => { const b = [...(${root}).querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); b?.click(); return !!b; })()`);
const note = (f) => readFileSync(path.join(w.h.vaultDir, 'Projects/Slate party', f), 'utf8');
const undo = async () => {
  await w.until(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Undo')`, 'an Undo');
  await press('Undo', 'document.body');
};
const soon = async (is, what) => { for (let i = 0; i < 60; i++) { if (is()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(what); };

test('both are on Today with where they were said', async () => {
  await w.go('Today', 800);
  await w.until(`!!(${PART})`, 'what is said two ways');
  const said = await words(PART);
  assert.match(said, /Said two ways\s*2/);
  assert.match(said, /Guests: (?:65 or 60|60 or 65)\?/);
  assert.match(said, /“Food call” yesterday says 65 guests\./);
  assert.match(said, /“Seating” says 60 guests\./);
  assert.match(said, /Deposit: \$\d+ or \$\d+\?/i);
});

test('saying which is right puts the other note right, and Undo takes it back', async () => {
  const was = note('Seating.md');
  assert.ok(await press('65 is right', PART));
  await soon(() => /having 65 guests in the long room/.test(note('Seating.md')), 'put right');
  assert.equal(note('Seating.md'), was.replace('60 guests', '65 guests'));
  await w.until(`!/Guests/.test((${PART})?.innerText ?? '')`, 'no longer asked');
  await undo();
  await soon(() => note('Seating.md') === was, 'as it was');
  await w.until(`/Guests/.test((${PART})?.innerText ?? '')`, 'asked again');
});

test('above the note itself, with the other’s words a press away; a day’s record is never rewritten', async () => {
  await w.go('Seating', 900);
  await w.until(`!!(${BAR})`, 'the strip');
  assert.match(await words(BAR), /This note says 60 guests, and “Food call” yesterday says 65 guests\./i);
  const was = note('Meetings/Food call.md');
  assert.ok(await press('60 is right', BAR));
  await w.until(`!(${BAR})`, 'answered');
  assert.equal(note('Meetings/Food call.md'), was);
  assert.match(note('Seating.md'), /60 guests/);
  assert.deepEqual((await w.ev(`window.nv.said.twoAnswers()`)).map((t) => t.kind), ['money'], 'kept as answered');
  await w.go('Today', 800);
  await w.until(`!!(${PART})`, 'the other one');
  assert.doesNotMatch(await words(PART), /Guests/);
});
