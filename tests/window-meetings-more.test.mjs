// node --test tests/window-meetings-more.test.mjs — more for meetings and long notes, in the real window: each press does what
// it says in the file, one Undo takes it back, and a note changing underneath is seen.
import { three } from './three-subjects.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FRONT = '.d-sheet[data-front]';
const HALL = 'Projects/Town hall kitchen';
const crew = (n) => `Meetings/${iso(n)} Hall crew.md`;
const soonAgo = new Date(at.getTime() - 3 * 60_000);
const clockTime = `${String(soonAgo.getHours()).padStart(2, '0')}:${String(soonAgo.getMinutes()).padStart(2, '0')}`;
const PORCH = `Meetings/${iso(-9)} Porch talk.md`;
const PIECES = `${HALL}/Bits and pieces.md`;
const FERRY = `${HALL}/Before the ferry.md`;
const KITCHEN = `${HALL}/Kitchen news.md`;
const kitchen = (lamps) => `# Kitchen news\n\n> [!summary] In short, 10 December\n> The **lamps** in the kitchen cost $1,250 for all twelve. The sink is in.\n\n## Lamps\n\nThe lamps for the kitchen are ${lamps} for all twelve, fetched by us.\n\n## The rest\n\n${'The hall was last painted when the bell was hung and nobody can find the tin. '.repeat(14)}\n`;
const STAND = `Meetings/${iso(0)} Gate stand up.md`;
const COMING = `Meetings/${iso(3)} Paint crew.md`;
const top = (n) => `---\ntype: meeting\ndate: ${iso(n)}\ntime: "10:00"\nattendees: ["[[Mia Tran]]", "[[Tom Bell]]"]\nproject: "[[Town hall kitchen]]"\n---\n# Hall crew\n\n`;
const LUNCH = `# Lunch plan\n\n- Bread and soup from the cafe on the corner\n- The marquee goes by the north wall, away from the bins\n- The gate stays open until ten\n- Ana brings the long tables\n`;
const LATER = `# Lunch plan, second go\n\n- The gate stays open until ten\n- Bread and soup from the cafe on the corner\n- The marquee goes by the south wall, away from the bins\n- Ana brings the long tables\n- Cake after\n`;
let w;
before(async () => {
  w = await openWindow({
    copies: { [KITCHEN]: [{ at: at.getTime() - 3 * 864e5, by: 'you', text: '# Kitchen news\n\nBegun.\n' }, { at: at.getTime() - 2 * 864e5, by: 'you', text: kitchen('$1,250') }] },
    notes: (dir) => {
      const put = (f, t) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), t); };
      for (const n of ['Mia Tran', 'Tom Bell']) put(`People/${n}.md`, `---\ntype: person\n---\n# ${n}\n`);
      put(`${HALL}/Town hall kitchen.md`, '---\ntype: project\nstatus: active\n---\n# Town hall kitchen\n\nThe kitchen behind the hall.\n');
      put(`${HALL}/Lunch plan.md`, LUNCH);
      put(`${HALL}/Lunch plan, second go.md`, LATER);
      put(crew(-28), `${top(-28)}## Decisions\n\n- The lamps cost no more than $1,250 for all twelve\n`);
      put(crew(-7), `${top(-7)}## Agenda\n\n- [x] The gravel for the paths\n- [ ] Who holds the key to the back gate\n\n## Notes\n\nGravel comes on a small truck.\nTom will ask the neighbours about the dogs.\n`);
      put(crew(0), `${top(0)}## Agenda\n\n- [ ] What is left to buy\n\n## Notes\n\n`);
      put(COMING, `${top(3).replace('# Hall crew', '# Paint crew')}## Agenda\n\n- [ ] The colour of the back door\n- [ ] Who opens the gate for the painters\n\n## Notes\n\n`);
      put(`${HALL}/${iso(-200)} First thoughts.md`, '# First thoughts\n\nThe back door should be blue, I think.\n');
      put(`${HALL}/${iso(-2)} Walk round.md`, '# Walk round\n\nAgreed: the colour of the back door is dark green.\nDecided: Tom Bell opens the gate for the painters at seven.\n');
      put(KITCHEN, kitchen('$1,480'));
      put(PORCH, `---\ntype: meeting\ndate: ${iso(-9)}\nattendees: ["[[Mia Tran]]", "[[Tom Bell]]", "[[Ana Duarte]]"]\n---\n# Porch talk\n\n## Notes\n\nMia and Tom wanted the slate roof for the porch, but Ana wasn’t keen because it’s too heavy.\n\n## Decisions\n\n- The porch gets a slate roof ^d1\n`);
      put(PIECES, three());
      put(FERRY, '# Before the ferry\n\nThe tins are listed in [[Bits and pieces#Left over from last time]], and the rest in [[Bits and pieces]].\n');
      put(STAND, `---\ntype: meeting\ndate: ${iso(0)}\ntime: "${clockTime}"\n---\n# Gate stand up\n\n## Agenda\n\n- [ ] Safety on the ladder (10 min)\n- [ ] Paint for the back gate\n- [ ] What is left to buy\n\n## Notes\n\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());
const BAR = `document.querySelector('${FRONT} .n-bar.x-below')`;
const says = (of) => w.ev(`(${of})?.innerText ?? ''`);
const undo = () => w.press('button', /^Undo$/);
const still = (ms) => new Promise((r) => setTimeout(r, ms));

test('the next one opens on the line the last one ended on, and Start there puts it first', async () => {
  await w.go(`${iso(0)} Hall crew`, 900);
  await w.until(`/You stopped at/.test(document.querySelector('${FRONT}').innerText)`, 'where it stopped');
  assert.match(await says(`document.querySelector('${FRONT}')`), /You stopped at “Who holds the key to the back gate”/);
  const was = w.file(crew(0));
  await w.press(`${FRONT} button`, /^Start there$/);
  await w.saved(crew(0), /## Agenda\n\n- \[ \] Who holds the key to the back gate[^\n]*\n- \[ \] What is left to buy/, 'first on the agenda');
  await undo();
  await w.saved(crew(0), (t) => t === was, 'as it was');
});

test('a line that goes against what was settled is marked while it is written', async () => {
  await w.atEnd();
  await w.type('Mia says the lamps come to $1,480 for all twelve');
  await w.until(`/isn’t what you settled/.test((${BAR})?.innerText ?? '')`, 'the strip');
  assert.match(await says(BAR), /“\$1,480” isn’t what you settled .*with Mia Tran and Tom Bell: “The lamps cost no more than \$1,250 for all twelve”/);
  assert.equal(await w.ev(`document.querySelector('${FRONT} .cm-content .x-against')?.textContent`), '$1,480');
  // What there was to get ready goes from over the page when a decision is written: the line stays where it is.
  const top = () => w.ev(`Math.round(document.querySelector('${FRONT} .cm-content .x-against, ${FRONT} .cm-content .cm-line:has(.x-against)')?.getBoundingClientRect().top ?? [...document.querySelectorAll('${FRONT} .cm-line')].find((l) => /the lamps come to/.test(l.textContent))?.getBoundingClientRect().top ?? -1)`);
  const stood = await top();
  await w.press(`${FRONT} .n-bar.x-below button`, /^We changed our mind$/);
  await w.saved(crew(0), /\(instead of “The lamps cost no more than \$1,250 for all twelve”, settled on [^)]*\)/, 'written as taking its place');
  await w.until(`!(${BAR})`, 'and no longer marked');
  // Nearer the top only where there is no more page to scroll.
  const [now, tall] = [await top(), await w.ev('innerHeight')];
  assert.ok(now > 120 && now <= stood + 30 && now < tall - 60, `the line stays in sight: ${stood}, then ${now} of ${tall}`);
  await undo();
  await w.saved(crew(0), (t) => !/instead of/.test(t) && /\$1,480/.test(t), 'taken back');
  await w.until(`!!(${BAR})`, 'marked again');
  await w.press(`${FRONT} .n-bar.x-below button`, /^Not the same thing$/);
  await w.until(`!(${BAR})`, 'sent away');
  await still(1500);
  assert.equal(await says(BAR), '');
});

test('two notes side by side show only what differs, and This one puts it in the other', async () => {
  await w.go('Lunch plan', 700);
  await w.go('Two notes side by side', 300);
  await w.until(`document.activeElement?.tagName === 'INPUT'`, 'asks which');
  await w.type('Lunch plan, second');
  await still(300);
  await w.key('Enter');
  await w.until(`!!document.querySelector('.x-two-row')`, 'laid out');
  const page = `document.querySelector('.x-two')`;
  assert.match(await says(page), /1 thing said two ways, 4 lines the same|1 thing said two ways, 3 lines the same/);
  assert.deepEqual(await w.ev(`[...document.querySelectorAll('.x-two mark')].map((m) => m.textContent.trim())`), ['north', 'south']);
  assert.match(await says(page), /Cake after/);
  await w.press('.x-two-row:not([data-only]) > div:nth-child(2) button', /^This one$/);
  await w.saved(`${HALL}/Lunch plan.md`, (t) => t === LUNCH.replace('north', 'south'), 'put in the first');
  await w.until(`!document.querySelector('.x-two mark')`, 'nothing said two ways now');
  await undo();
  await w.saved(`${HALL}/Lunch plan.md`, (t) => t === LUNCH, 'as it was');
  await w.until(`document.querySelectorAll('.x-two mark').length === 2`, 'and there again');
  // Written in elsewhere: the page says how it stands now.
  writeFileSync(path.join(w.h.vaultDir, HALL, 'Lunch plan, second go.md'), LATER.replace('open until ten', 'shut at nine'));
  await w.ev(`window.__nvVaultChanged([${JSON.stringify(`${HALL}/Lunch plan, second go.md`)}])`);
  await w.until(`/shut at nine/.test(${page}.innerText)`, 'seen without asking', 15000);
  await w.press('.x-two-row[data-only] button', /^Put it in the other$/);
  await w.saved(`${HALL}/Lunch plan.md`, (t) => t === `${LUNCH}- Cake after\n`, 'put in after the line it follows');
  assert.deepEqual(await w.errors(), []);
});

test('the agenda says the minutes left while the meeting runs, and Next goes on to the one after', async () => {
  await w.go(`${iso(0)} Gate stand`, 900);
  const marks = `[...document.querySelectorAll('${FRONT} .x-clock')].map((x) => x.firstChild.textContent)`;
  await w.until(`(${marks}).length === 3`, 'minutes after each');
  const said = await w.ev(marks);
  assert.match(said[0], /^[67] minutes left$/);
  assert.deepEqual(said.slice(1), ['about 25 minutes', 'about 25 minutes']);
  await w.press(`${FRONT} .x-clock button`, /^Next$/);
  await w.saved(STAND, /- \[x\] Safety on the ladder \(10 min\)\n- \[ \] Paint/, 'ticked');
  await w.until(`/^took [34] minutes$/.test((${marks})[0]) && / left$/.test((${marks})[1])`, 'the next one is on');
  await w.atEnd();
  await w.key('Control+z');
  await w.saved(STAND, /- \[ \] Safety on the ladder/, 'one Undo takes it back');
  assert.deepEqual(await w.errors(), []);
});

const SLIP = `document.querySelector('dialog.d-slip[open]')`;
test('a meeting with nothing left to talk about says what settled it, and the note that replaces it is only a draft', async () => {
  await w.go(`${iso(3)} Paint crew`, 900);
  const bar = `[...document.querySelectorAll('${FRONT} .n-bar.x-said')].map((b) => b.innerText).join(' ')`;
  await w.until(`/may not need to happen/.test(${bar})`, 'said above the meeting', 15000);
  const was = w.file(COMING);
  await w.press(`${FRONT} .n-bar button`, /^See what settled it$/);
  await w.until(`/dark green/.test(${SLIP}?.innerText ?? '')`, 'what settled each');
  assert.match(await says(SLIP), /Who opens the gate for the painters\s+Decided .*“Tom Bell opens the gate for the painters at seven”/);
  await w.press('dialog.d-slip[open] button', /^Write the note instead$/);
  await w.until(`/^No need to meet/.test(${SLIP}?.querySelector('input')?.value ?? '')`, 'the letter');
  assert.match(await w.ev(`${SLIP}.querySelector('textarea').value`), /^Hi everyone,\n\nEverything we were going to talk about .* is settled/);
  assert.match(await says(SLIP), /Your notes have no address for Mia Tran and Tom Bell/);
  // It has come to rest.
  await still(400);
  await w.press('dialog.d-slip[open] button', /^Close$/);
  await w.until(`!${SLIP}`, 'put away');
  assert.equal(w.file(COMING), was, 'nothing written');
});

test('how something changed is told of the line it is asked of, with the note where it turned', async () => {
  await w.go(`${iso(-2)} Walk round`, 900);
  await w.press(`${FRONT} .cm-line`, /colour of the back door is dark green/);
  await w.go('How this changed', 100);
  await w.until(`/It turned once since/.test(${SLIP}?.innerText ?? '')`, 'the turn');
  assert.match(await says(SLIP), /The back door should be blue, I think[\s\S]*Here it turned: green, where it was blue[\s\S]*dark green/);
  await still(400);
  await w.press('dialog.d-slip[open] .d-row-main', /should be blue/);
  await w.until(`!${SLIP} && /First thoughts/.test(document.querySelector('${FRONT} .n-title')?.value ?? document.querySelector('${FRONT}').innerText)`, 'opened where it was written');
  assert.deepEqual(await w.errors(), []);
});

test('a summary says which line changed since it was written, and one press puts it right', async () => {
  await w.go('Kitchen news', 900);
  const bar = `[...document.querySelectorAll('${FRONT} .n-bar.x-said')].map((b) => b.innerText).join(' ')`;
  await w.until(`/The summary was written before/.test(${bar})`, 'said above the note', 15000);
  assert.match(await w.ev(bar), /before “The lamps for the kitchen are \$1,250 for all twelve, fetched by us” changed\. That line says \$1,480 now/);
  const was = w.file(KITCHEN);
  await w.press(`${FRONT} .n-bar button`, /Put it right/);
  await w.saved(KITCHEN, (t) => t === was.replace('cost $1,250', 'cost $1,480'), 'put right, its marks kept');
  await w.until(`!/The summary was written/.test(${bar})`, 'no longer said');
  await w.press('.d-toast button', /^Undo$/);
  await w.saved(KITCHEN, (t) => t === was, 'as it was');
  await w.until(`/The summary was written before/.test(${bar})`, 'said again');
  await w.press(`${FRONT} .n-bar button`, /^It still holds$/);
  await w.until(`!/The summary was written/.test(${bar})`, 'left alone');
  assert.equal(w.file(KITCHEN), was);
  assert.deepEqual(await w.errors(), []);
});

test('a note that has become three subjects lays itself out divided, and every link into it follows', async () => {
  await w.go('Bits and pieces', 900);
  const bar = `[...document.querySelectorAll('${FRONT} .n-bar.x-said')].map((b) => b.innerText).join(' ')`;
  await w.until(`/has become three subjects/.test(${bar})`, 'said above the note', 15000);
  assert.match(await w.ev(bar), /This note has become three subjects: The hall painters, School garden and Ravi’s boat/);
  const [was, ferry] = [w.file(PIECES), w.file(FERRY)];
  await w.press(`${FRONT} .n-bar button`, /^See it divided$/);
  const page = `document.querySelector('${FRONT}')?.innerText ?? ''`;
  await w.until(`/3 notes made, links in 1 other note following\\. Every word is still here\\./.test(${page})`, 'laid out divided', 12000);
  assert.equal(w.file(PIECES), was, 'nothing written yet');
  await w.press(`${FRONT} button`, /^Keep it$/);
  const boat = await w.saved(`${HALL}/Ravi’s boat.md`, (t) => /The engine coughs/.test(t), 'a note of its own');
  assert.match(boat, /^# Ravi’s boat\n/);
  await w.saved(FERRY, (t) => t === ferry.replace('Bits and pieces#Left', 'The hall painters#Left'), 'the link follows');
  await w.until(`/Kept\\./.test(${page})`, 'said to be kept');
  await w.press(`${FRONT} .dn-said a`, /^Undo it$/);
  await w.saved(PIECES, (t) => t === was, 'as it was');
  await w.saved(FERRY, (t) => t === ferry, 'its link too');
  assert.deepEqual(await w.errors(), []);
});

test('who spoke for a decision is offered from the minutes, kept beside it at a press, and can be changed', async () => {
  await w.go('Meetings', 900);
  await w.press(`${FRONT} [role=radio], ${FRONT} button`, /^Decisions/);
  const row = `[...document.querySelectorAll('${FRONT} .d-row')].find((r) => /slate roof/.test(r.innerText))`;
  await w.until(`/From the notes: Mia Tran and Tom Bell wanted it\\. Ana Duarte was against it: too heavy\\./.test((${row})?.innerText ?? '')`, 'offered', 15000);
  const was = w.file(PORCH);
  await w.press(`${FRONT} .d-row button`, /^Keep that$/);
  await w.saved(PORCH, (t) => t === was.replace(' ^d1', ' — for Mia Tran and Tom Bell; against Ana Duarte (too heavy) ^d1'), 'written after it');
  await w.until(`!/From the notes/.test((${row})?.innerText ?? '') && /Ana Duarte was against it/.test((${row})?.innerText ?? '')`, 'shown with it');
  await undo();
  await w.saved(PORCH, (t) => t === was, 'as it was');
  // By hand, from the line itself.
  await w.go('Porch talk', 900);
  await w.press(`${FRONT} .cm-line`, /gets a slate roof/);
  await w.go('Who spoke for this decision', 300);
  await w.until(`document.querySelectorAll('dialog.d-slip[open] .x-who > li').length === 3`, 'everybody who was there');
  await still(400);
  await w.press('dialog.d-slip[open] .x-who > li:nth-child(3) button', /^Didn’t say$/);
  await w.press('dialog.d-slip[open] button', /^Keep it$/);
  await w.saved(PORCH, (t) => t === was.replace(' ^d1', ' — wanted by Mia Tran and Tom Bell ^d1'), 'as it was put');
  assert.deepEqual(await w.errors(), []);
});
