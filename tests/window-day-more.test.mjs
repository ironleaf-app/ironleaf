// node --test tests/window-day-more.test.mjs — the day, in the real window: what to take before you leave, the week read
// out and kept, what went well sent from the weekly review, a door that shuts, tomorrow walked through as the day is finished, and the family's week.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const weekday = (n) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12).toLocaleDateString('en-AU', { weekday: 'long' });
const FRONT = '.d-sheet[data-front]';
const CAL = 'Family/Family calendar.md';
let w;
const has = (words, what, ms) => w.until(`document.body.innerText.includes(${JSON.stringify(words)})`, what ?? words, ms);
const slip = () => w.ev(`document.querySelector('.d-slip')?.innerText ?? ''`);
before(async () => {
  w = await openWindow({
    clock: '09:40',
    prefs: { modules: { family: { on: true } } },
    notes: (dir) => {
      const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      const meet = (title, day, time, more, body = '') => put(`Meetings/${day} ${title}.md`, `---\ntype: meeting\ndate: ${day}\ntime: "${time}"\n${more}---\n# ${title}\n\n${body}`);
      for (const n of ['Ola Berg', 'Tom Bell']) put(`People/${n}.md`, `---\ntype: person\n---\n# ${n}\n`);
      meet('Tasting', iso(0), '11:00', 'attendees: [Ola Berg]\nwhere: The boatshed\n', '- Bring: samples, tape measure\n- [ ] Charge the camera\n');
      meet('First pour', iso(1), '10:00', 'attendees: [Tom Bell]\nwhere: The lane\n');
      meet('Council walk', iso(1), '10:15', 'attendees: [Ola Berg]\nwhere: The hall\n');
      put('Jobs.md', `# Jobs\n\n- [ ] Draft the opening plan 🔺 📅 ${iso(0)}\n- [ ] Water the ferns 📅 ${iso(1)}\n- [x] Fix the gate 📅 ${iso(-30)} ✅ ${iso(-1)}\n- [x] Clear the yard 📅 ${iso(-20)} ✅ ${iso(0)}\n- [x] Paint the front 📅 ${iso(-12)} ✅ ${iso(-1)}\n`);
      for (const n of ['Ana', 'Tom']) put(`Family/People/${n}.md`, `---\ntype: person\nfamily: true\n---\n# ${n}\n`);
      put(CAL, `---\ntype: family-calendar\n---\n# Family calendar\n\n## Who does what\n\n- Every ${weekday(2).slice(0, 3)}: Ana has the car\n- ${weekday(2)}: Tom has the car\n`);
    },
  });
  w.h.services.past.finished = [[-1, 'Fix the gate'], [-1, 'Paint the front'], [0, 'Clear the yard']].map(([n, words]) => ({ iso: iso(n), path: 'Jobs.md', project: null, words }));
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());

test('before the first thing of the day elsewhere, Today says what to take, ticked off as it is packed', async () => {
  await w.go('What to take with me today', 700);
  await has('Tape measure', 'the slip');
  assert.match(await slip(), /at the boatshed[\s\S]*Samples[\s\S]*Tape measure[\s\S]*The camera\nTo charge first/);
  await w.press('.d-slip .d-tick', /amples/);
  await w.until(`[...document.querySelectorAll('.d-slip .d-tick')].some((x) => x.getAttribute('aria-checked') === 'true' || x.checked || x.querySelector('input:checked'))`, 'ticked');
  await w.key('Escape');
  assert.deepEqual(await w.errors(), []);
});

test('the week is read out, or says why it can’t be, and is kept as a note either way', async () => {
  await w.go('Read me the week', 900);
  await has('This PC has no voice to read with. The words can be kept as a note.');
  await w.press('.pp-float button', /^Keep it as a note$/);
  await has('Open it', 'kept');
  const kept = w.files('').filter((f) => /week/i.test(f) && f.endsWith('.md'));
  assert.equal(kept.length, 1, kept.join());
  assert.match(w.file(kept[0]), /fixed the gate/i);
  assert.deepEqual(await w.errors(), []);
});

test('what went well stands in the weekly review, and only what is ticked is sent', async () => {
  await w.go('Weekly review', 900);
  await has('cleared the yard', 'the part');
  await w.press(`${FRONT} [aria-label="What went well"] button, ${FRONT} button`, /^Send it$/);
  await w.until(`!!document.querySelector('.d-slip .d-tick')`, 'the slip');
  await w.press('.d-slip .d-tick', /gate/);
  await w.press('.d-slip button', /^Send it$/);
  await w.until(`/I cleared the yard, which was due on /.test(document.querySelector('.d-slip textarea')?.value ?? '')`, 'the message');
  assert.doesNotMatch(await w.ev(`document.querySelector('.d-slip textarea').value`), /gate/);
  await w.key('Escape');
  await w.until(`!document.querySelector('.d-slip')`, 'shut');
  assert.deepEqual(await w.errors(), []);
});

test('a job is started from Now with the door shut, and it opens when the job stops', async () => {
  await w.go('Today', 900);
  await w.press('.t-now button', /^Start$/);
  await w.press('.pp-float button', /^Door shut$/);
  await w.until(`/Back to it/.test(document.querySelector('.d-slip')?.innerText ?? '')`, 'who may come in');
  await w.press('.d-slip button', /^Back to it$/);
  await w.until(`!document.querySelector('.d-slip') && !!document.querySelector('.pp-float')`, 'the bar');
  await w.press('.pp-float button', /^Stop$/);
  await w.until(`![...document.querySelectorAll('.pp-float button')].some((b) => /^Stop$/.test(b.innerText))`, 'stopped');
  assert.deepEqual(await w.errors(), []);
});

test('finishing the day ends in tomorrow, with the two things that can’t both be made', async () => {
  await w.go('Finish the day', 900);
  await w.press('.d-slip .d-btn[data-kind=main], [role=dialog] .d-btn[data-kind=main]');
  await w.until(`/Council walk/.test(document.querySelector('.dy-walk')?.innerText ?? '')`, 'tomorrow, walked through');
  assert.match(await w.ev(`document.querySelector('.dy-walk').innerText`), /First pour/);
  await w.key('Escape');
});

test('the family’s week by person: a clash said first, and a cell pressed writes one line, taken back with Undo', async () => {
  await w.go('Family', 900);
  await has(`${weekday(2)}: Ana and Tom both have the car.`, 'the clash');
  await w.press(`${FRONT} button`, /^By person$/);
  const before = w.file(CAL);
  await w.press('.fm-everyone [data-cell="Tom"]', new RegExp(`^Tom, ${weekday(1)}`));
  await w.press('.d-menu button', /^Cooking$/);
  await w.saved(CAL, (t) => /Tom is cooking/.test(t), 'the line');
  assert.equal(w.file(CAL).replace(/\n- [^\n]*Tom is cooking/, ''), before);
  await has(`Tom is cooking on ${weekday(1)}.`);
  await w.press('.d-toast button, [role=status] button', /^Undo$/);
  await w.saved(CAL, (t) => t === before, 'and back');
  assert.deepEqual(await w.errors(), []);
});
