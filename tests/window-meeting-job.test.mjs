// node --test tests/window-meeting-job.test.mjs — a whole meeting finished in the real window: written up, what it
// changes looked over and corrected where it stands, kept with one press and taken back with one, each read from the
// plain files on the disk. Then the same on a long, messy one whose note doesn't say which project it is for.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { CAFE, DEPOT, jobAnswer, JOTTED, LIST, LONG, meetingNotes, minutesOf, WALK } from './meeting-job-notes.mjs';
import { openWindow, wait } from './window-kit.mjs';

let w;
let answer = jobAnswer;
before(async () => {
  w = await openWindow({ notes: meetingNotes, meetingMinutes: minutesOf, meetingAnswer: (words) => answer(words) });
  await w.size(1500, 950);
}, { timeout: 200000 });
after(() => w?.close());

const F = '.d-sheet[data-front]';
/** Everything it says, the lines you can change included. */
const region = () => w.ev(`(() => { const pa = document.querySelector('${F} .pa'); return pa ? [pa.innerText, ...[...pa.querySelectorAll('textarea')].map((t) => t.value)].join('\\n') : ''; })()`);
/** How many lines of the note are in pencil: read down the page, since only what is near is drawn. */
const inPencil = () => w.ev(`(async () => {
  const s = document.querySelector('${F} .cm-scroller');
  const seen = new Set();
  for (let y = 0; y <= s.scrollHeight; y += 350) {
    s.scrollTop = y;
    await new Promise((r) => setTimeout(r, 60));
    for (const l of s.querySelectorAll('.cm-line.pp-pencil')) seen.add(l.textContent);
  }
  s.scrollTop = 0;
  await new Promise((r) => setTimeout(r, 60));
  return seen.size;
})()`);
/** How far along the project gets is drawn once the project has been read, a moment after the rest. */
const COUNTED = `/from this meeting\\./.test(document.querySelector('${F} .pa')?.innerText ?? '')`;
/** Who it was with and which project it is for are filled in over it once looked up, and move the rest down: pressed when
 *  it has stood still for a second. */
const atRest = async (sel) => {
  let was = null;
  for (let same = 0, i = 0; same < 10 && i < 100; i++) {
    const now = await w.ev(`Math.round(document.querySelector('${F} ${sel}')?.getBoundingClientRect().top ?? -1)`);
    same = now === was ? same + 1 : 0;
    was = now;
    await wait(100);
  }
};
const writeUp = async (name) => {
  await w.go(name, 700);
  await w.press(`${F} .pp-do .d-btn`, /Write it up/);
  await w.until(`document.querySelector('${F} .pa')`, 'what it changes shows by itself after the write-up');
  await wait(250);
};

test('one Keep: the notes, the tasks, the project and the email, and one Undo', { timeout: 60000 }, async () => {
  const was = [w.file(CAFE), w.file(WALK)];
  await writeUp('Site walk');
  await w.until(COUNTED, 'how far along it brings the project');
  const says = await region();
  assert.match(says, /In pencil until you keep it: the notes, 3 tasks, 1 decision, 7 changes to the project and an email\./);
  assert.match(says, /70% done, from 50%\. 1 task finished and 3 new from this meeting\./);
  assert.match(says, /Paint the back wall/);
  assert.match(says, /\$1,800/, 'an amount said in words is one that was said');
  assert.doesNotMatch(says, /weekend roster/, 'nobody said that was finished');
  assert.doesNotMatch(says, /Opening day/, 'a day said to stay stays');
  assert.equal(w.file(CAFE), was[0], 'the project is as it was until Keep');
  const pencil = await inPencil();
  assert.ok(pencil > 3, 'the notes are in pencil too');

  // One left out, one day changed, the log's words changed, a word of the email changed.
  await w.press(`${F} .pa-change .d-tick`, /How far along/);
  // Five of eleven: one more is done, and the meeting made three new ones.
  await w.until(`/^45% done, from 50%/.test(document.querySelector('${F} .pa-far p').innerText)`, 'how far along is counted from the tasks again');
  await w.press(`${F} .pa-words[aria-label="For its log"]`);
  await w.key('Control+a');
  await w.type('Wall painted, inspection moved.');
  await w.press(`${F} .pa-words[aria-label="Subject"]`);
  await w.key('Control+End');
  await w.type(' on site');
  await w.press(`${F} .pa-bar .d-btn`, /Keep it all/);
  await w.until(`/Kept the notes, 3 tasks, 1 decision and 6 changes to Corner cafe fit-out/.test(document.querySelector('${F} .pa-kept')?.innerText ?? '')`, 'it says what it did');
  const project = w.file(CAFE);
  assert.match(project, /- \[x\] Paint the back wall/);
  assert.match(project, /Hang the menu boards — Priya Shah[^\n]*2026-12-19/);
  assert.match(project, /22 Dec 2026 \| Final council inspection/);
  assert.match(project, /health: at risk/);
  assert.doesNotMatch(project, /^progress:/m, 'left out');
  assert.match(project, /Wall painted, inspection moved\. \*From:\* \[\[Site walk\]\]/);
  assert.match(project, /\$1,800/);
  assert.equal(await inPencil(), 0, 'nothing is in pencil any more');
  assert.equal(await w.ev(`document.querySelector('${F} .pa') === null`), true);

  await w.press(`${F} .pa-kept .d-btn`, /Open the email/);
  await w.until(`document.querySelector('.d-slip input')`, 'the email opens');
  const email = await w.ev(`[...document.querySelectorAll('.d-slip :is(input, textarea)')].map((e) => e.value)`);
  assert.equal(email[0], 'Site walk: what we agreed on site');
  assert.match(email[1], /^Hi Tom, Sam, Priya and June,\n\nThanks for coming out to the site\. The back wall is painted, and the menu boards now go up on Saturday 19 December\.\n\nWhat we decided/);
  assert.match(email[1], /Tom\n- Confirm the joinery truck, by Tuesday 15 December/);
  assert.equal(email[2], 'tom.bradley@example.com, sam.okafor@example.com, priya.shah@example.com');
  assert.match(await w.ev(`document.querySelector('.d-slip').innerText`), /Your notes have no address for June Park\./);
  await w.key('Escape');

  await w.press(`${F} .pa-kept .d-btn`, /Undo/);
  await w.until(`document.querySelector('${F} .pa')`, 'it is all in pencil again');
  assert.equal(w.file(CAFE), was[0]);
  assert.equal(await inPencil(), pencil);
  assert.deepEqual(await w.errors(), []);
});

test('pressed before the page knows who the meeting is with, it still writes it up, and says so at once', { timeout: 60000 }, async () => {
  await w.press(`${F} .pa-bar .d-btn`, /Rub it out/);
  await w.until(`document.querySelector('${F} .pa') === null`, 'nothing waits');
  await w.go('Today', 400);
  await w.ev(`(() => { const m = window.nv.meetings; const real = m.context; window.__context = real; m.context = (...a) => new Promise((r) => setTimeout(r, 2500)).then(() => real.apply(m, a)); return m.context !== real; })()`);
  await w.go('Site walk', 500);
  await w.press(`${F} .pp-do .d-btn`, /Write it up/);
  await w.until(`/Writing it up/.test(document.querySelector('${F}').innerText)`, 'it says it is writing it up', 1500);
  await w.until(`document.querySelector('${F} .pa')`, 'and then it is written up');
  await w.ev('void (window.nv.meetings.context = window.__context)');
  assert.deepEqual(await w.errors(), []);
});

test('rubbed out, all of it goes, and Undo brings all of it back', { timeout: 60000 }, async () => {
  await w.press(`${F} .pa-bar .d-btn`, /Rub it out/);
  await w.until(`document.querySelector('${F} .pa') === null && !document.querySelector('${F} .pp-bar')`, 'nothing waits');
  await w.saved(WALK, (t) => !/## Decisions/.test(t), 'the notes are gone from the file');
  await w.press('.d-toast button', /Undo/);
  await w.until(`document.querySelector('${F} .pa')`, 'all of it is back');
  await w.saved(WALK, /## Decisions/, 'the notes are back in the file');
  assert.deepEqual(await w.errors(), []);
});

test('a long, messy meeting whose note doesn’t say which project it is for', { timeout: 60000 }, async () => {
  const was = [w.file(DEPOT), w.file(LIST)];
  await writeUp('Thursday catch-up, depot');
  await w.until(COUNTED, 'how far along it brings the project');
  const says = await region();
  assert.match(says, /The note doesn’t say which project it is for\. This one fits what was said\./);
  assert.match(says, /sign the old lease back/);
  assert.match(says, /Chase the racking quote\n+Fri 4 Dec Fri 18 Dec\n+Given out again at this meeting, for this day\./, 'still to do, whatever the assistant said, by the day it was given');
  assert.match(says, /2 tasks finished and 2 new from this meeting/, 'the one it had already isn’t new');
  assert.doesNotMatch(await w.ev(`document.querySelector('.d-toast')?.innerText ?? ''`), /Minutes made/, 'the page says it, so nothing covers it');
  assert.deepEqual((await w.lint()).filter((f) => /pa-|\.pa\b/.test(f)), [], 'nothing runs into anything');
  // Its top is taller than the window and its end is one drawn block: either is there however fast you get to it.
  assert.deepEqual(await w.ev(`(async () => {
    const s = document.querySelector('${F} .cm-scroller');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // By itself, with no other touch: at once as a rule, a little later on a computer that is busy.
    const comes = async (there) => { for (let n = 0; n < 25 && !there(); n++) await wait(20); return there(); };
    const gone = [];
    for (let i = 0; i < 12; i++) {
      s.scrollTop = s.scrollHeight;
      await wait([120, 30, 250][i % 3]);
      if (!(await comes(() => s.querySelector('.note-foot-host')?.getClientRects().length))) gone.push('end ' + i);
      s.scrollTop = 0;
      await wait(120);
      if (!(await comes(() => s.querySelector('.note-head-host .pa')))) gone.push('top ' + i);
    }
    return gone;
  })()`), [], 'the page is never blank');
  for (const [width, height, night] of [[1280, 800, false], [2000, 1169, true], [820, 1100, false]]) {
    await w.size(width, height);
    await w.dark(night);
    await wait(300);
    assert.deepEqual(await w.ev(`(() => { const pa = document.querySelector('${F} .pa'); const box = pa.getBoundingClientRect(); return [...pa.querySelectorAll('*')].filter((e) => e.checkVisibility() && (e.getBoundingClientRect().right > box.right + 9 || e.getBoundingClientRect().left < box.left - 9)).map((e) => e.className || e.tagName).slice(0, 6); })()`), [], `nothing sticks out at ${width}`);
    assert.deepEqual((await w.lint()).filter((f) => /pa-/.test(f)), [], `nothing runs into anything at ${width}`);
  }
  await w.dark(false);
  await w.size(1500, 950);
  await w.press(`${F} .pa-bar .d-btn`, /Keep it all/);
  await w.until(`document.querySelector('${F} .pa-kept')`, 'kept');
  assert.match(w.file(DEPOT), /- \[x\] get the 4 label printers/);
  assert.match(w.file(DEPOT), /2027-02-12/);
  assert.match(w.file(DEPOT), /- \[ \] Chase the racking quote — Marguerite van der Westhuizen[^\n]*2026-12-18/);
  assert.doesNotMatch(w.file(DEPOT).split('# Depot')[0], /project:/, 'no link back in the project’s properties');
  assert.match(w.file(LIST), /- \[x\] sign the old lease/);
  assert.match(w.file(LONG), /^project: /m);
  await atRest('.pa-kept');
  await w.press(`${F} .pa-kept .d-btn`, /Undo/);
  await w.until(`document.querySelector('${F} .pa')`, 'back in pencil');
  assert.deepEqual([w.file(DEPOT), w.file(LIST)], was);
  assert.deepEqual(await w.errors(), []);
});

test('the Meetings page says which are waiting to be kept', { timeout: 60000 }, async () => {
  await w.go('Meetings', 700);
  await w.until(`document.querySelector('${F} .d-lede .d-link')`, 'the page says some wait');
  assert.match(await w.ev(`document.querySelector('${F} .d-lede').innerText`), /2 are written up and waiting for you to keep them\. Open the latest$/);
  assert.equal(await w.ev(`document.querySelectorAll('${F} .pp-waits').length`), 2);
  await w.press(`${F} .d-row-main`, /^Thursday catch-up/);
  await w.until(`document.querySelector('${F} .pa')`, 'it opens with what waits');
});

test('with no answer, the notes still make the email, and it says why', { timeout: 60000 }, async () => {
  answer = () => null;
  await w.press(`${F} .pa .pp-change`, /Another project/);
  await w.press('[role^=menuitem]', /No project/);
  await w.until(`/For no project/.test(document.querySelector('${F} .pa')?.innerText ?? '')`, 'no project');
  const says = await region();
  assert.match(says, /The assistant couldn’t say what it changes\. No model is set up/);
  assert.match(says, /Follow-up email/);
  answer = jobAnswer;
  await w.press(`${F} .pa .d-link`, /Try again/);
  await w.until(`!/couldn’t say/.test(document.querySelector('${F} .pa')?.innerText ?? 'couldn’t say')`, 'asked again');
  assert.deepEqual(await w.errors(), []);
});

test('notes jotted down in a hurry can say what they change too', { timeout: 60000 }, async () => {
  const was = [w.file(CAFE), w.file(JOTTED)];
  await w.go('Cafe, jotted', 700);
  await w.press(`${F} .pp-do .d-btn`, /Work out what it changes/);
  await w.until(`document.querySelector('${F} .pa')`, 'what it changes shows');
  const says = await region();
  assert.match(says, /In pencil until you keep it: 3 changes to the project and an email\./, 'the notes are their own already');
  assert.match(says, /roster done, its on the wall/, 'in the words typed');
  assert.doesNotMatch(says, /0:01/, 'a line’s number is no time to show');
  assert.equal(await w.ev(`[...document.querySelectorAll('${F} .pp-do .d-btn')].some((b) => /Work out/.test(b.innerText))`), false, 'not offered while it waits');
  await w.press(`${F} .pa-bar .d-btn`, /Keep it all/);
  await w.until(`document.querySelector('${F} .pa-kept')`, 'kept');
  assert.match(w.file(CAFE), /- \[x\] Book the opening weekend roster|- \[x\][^\n]*roster/);
  assert.match(w.file(CAFE), /Hang the menu boards[^\n]*2026-12-19/);
  await w.press(`${F} .pa-kept .d-btn`, /Undo/);
  await w.until(`document.querySelector('${F} .pa')`, 'back in pencil');
  assert.deepEqual([w.file(CAFE), w.file(JOTTED)], was);
  assert.deepEqual(await w.errors(), []);
});
